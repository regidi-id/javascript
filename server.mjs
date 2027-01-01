import * as oidc from "openid-client";
import { createRemoteJWKSet, jwtVerify } from "jose";
export const officialIssuer = "https://app.regidi.com";
export class RegidiError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}
function check(ok, code = "invalid_configuration") {
  if (!ok) throw new RegidiError(code);
}
export function trusted(value) {
  const url = typeof value === "string" ? URL.parse(value) : null;
  check(
    url &&
      !url.username &&
      !url.password &&
      !/[?#*]/.test(value) &&
      (url.protocol === "https:" ||
        (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))),
  );
  return url;
}
export async function discover(issuer = officialIssuer) {
  check(trusted(issuer).origin === issuer);
  const response = await fetch(issuer + "/.well-known/openid-configuration", { redirect: "error" });
  check(response.ok, "issuer_unavailable");
  const m = await response.json();
  check(
    m.issuer === issuer &&
      new Set([m.authorization_endpoint, m.token_endpoint, m.jwks_uri, m.userinfo_endpoint]).size === 4 &&
      m.code_challenge_methods_supported.includes("S256") &&
      m.token_endpoint_auth_methods_supported.includes("none") &&
      m.id_token_signing_alg_values_supported.includes("RS256") &&
      m.authorization_response_iss_parameter_supported === true &&
      [m.authorization_endpoint, m.token_endpoint, m.jwks_uri, m.userinfo_endpoint].every(
        (s) => trusted(s).origin === issuer,
      ),
  );
  const seconds = response.headers.get("cache-control")?.match(/(?:^|,\s*)max-age=(\d+)/i)?.[1];
  return { metadata: m, ttl: Number(seconds ?? 0) * 1000 };
}
export function agent(profile) {
  check(
    profile?.actor_type === "agent" &&
      typeof profile.sub === "string" &&
      /^ag_[\w-]+$/.test(profile.sub) &&
      ["L0", "L1"].includes(profile.level),
    "agent_required",
  );
  return {
    actor_type: "agent",
    sub: profile.sub,
    level: profile.level,
    ...(profile.email ? { email: profile.email, email_verified: profile.email_verified === true } : {}),
  };
}
export function createClient({
  issuer = process.env.REGIDI_ISSUER ?? officialIssuer,
  clientId = process.env.REGIDI_CLIENT_ID,
  redirectUri = process.env.REGIDI_REDIRECT_URI,
} = {}) {
  const callback = trusted(redirectUri);
  check(
    /^[\w-]+$/.test(clientId ?? "") &&
      trusted(issuer).origin === issuer &&
      callback.href === redirectUri &&
      callback.protocol === new URL(issuer).protocol,
  );
  let cache, pending;
  async function configuration() {
    if (cache?.expires > Date.now()) return cache;
    pending ??= discover(issuer)
      .then(({ metadata: m, ttl }) => {
        const config = new oidc.Configuration(
          m,
          clientId,
          { id_token_signed_response_alg: "RS256" },
          oidc.None(),
        );
        if (issuer.startsWith("http:")) oidc.allowInsecureRequests(config);
        const keys = createRemoteJWKSet(new URL(m.jwks_uri), { cacheMaxAge: ttl });
        // Auth.js and openid-client use the same issuer-bound token signature check.
        const guardedFetch = async (url, options) => {
          check(String(url) === m.token_endpoint || String(url) === m.userinfo_endpoint);
          const response = await fetch(url, { ...options, redirect: "error" });
          if (String(url) === m.token_endpoint && response.ok) {
            const { id_token } = await response.clone().json();
            const { payload, protectedHeader } = await jwtVerify(id_token, keys, {
              algorithms: ["RS256"],
              issuer,
              audience: clientId,
              requiredClaims: ["exp", "iat", "nonce", "sub"],
            });
            check(protectedHeader.kid && payload.aud === clientId, "invalid_token");
            agent(payload);
          }
          return response;
        };
        config[oidc.customFetch] = guardedFetch;
        return (cache = { config, guardedFetch, metadata: m, expires: Date.now() + ttl });
      })
      .finally(() => {
        pending = undefined;
      });
    return pending;
  }
  return {
    issuer,
    clientId,
    callback,
    async authFetch(url, options) {
      const { guardedFetch, metadata } = await configuration();
      if (String(url) === issuer + "/.well-known/openid-configuration") return Response.json(metadata);

      return guardedFetch(url, options);
    },
    async start({ email = false } = {}) {
      const { config } = await configuration();
      const verifier = oidc.randomPKCECodeVerifier(),
        state = oidc.randomState(),
        nonce = oidc.randomNonce();
      const url = oidc.buildAuthorizationUrl(config, {
        redirect_uri: redirectUri,
        scope: email ? "openid email" : "openid",
        state,
        nonce,
        code_challenge_method: "S256",
        code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
      });
      return { url: url.href, transaction: { state, nonce, verifier, email } };
    },
    async finish(value, tx) {
      const url = new URL(value),
        p = url.searchParams;
      check(
        tx?.state &&
          tx.nonce &&
          tx.verifier &&
          !url.hash &&
          !url.username &&
          !url.password &&
          url.origin + url.pathname === redirectUri &&
          p.get("iss") === issuer &&
          p.get("state") === tx.state &&
          new Set(p.keys()).size === p.size,
        "invalid_callback",
      );
      try {
        const { config } = await configuration();
        const tokens = await oidc.authorizationCodeGrant(config, url, {
          expectedState: tx.state,
          expectedNonce: tx.nonce,
          pkceCodeVerifier: tx.verifier,
          idTokenExpected: true,
        });
        const claims = tokens.claims(),
          profile = agent(claims);
        check(!profile.email || tx.email, "unexpected_email");
        return { issuer, clientId, profile, accessToken: tokens.access_token, expires: claims.exp * 1000 };
      } catch {
        throw new RegidiError("login_failed");
      }
    },
    async userinfo(session) {
      check(
        session?.issuer === issuer && session.clientId === clientId && session.expires > Date.now(),
        "session_expired",
      );
      try {
        const { config } = await configuration();
        const profile = agent(await oidc.fetchUserInfo(config, session.accessToken, session.profile.sub));
        check(!profile.email || session.profile.email === profile.email);
        return profile;
      } catch {
        throw new RegidiError("access_denied");
      }
    },
  };
}
