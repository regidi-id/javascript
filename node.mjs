import { randomBytes } from "node:crypto";
import { createClient } from "./server.mjs";
// store.take must atomically retrieve and delete. The host supplies a bounded TTL store.
export function agentRoutes({ store, transactionSeconds, client = createClient() }) {
  if (!Number.isSafeInteger(transactionSeconds) || transactionSeconds <= 0) throw Error("transactionSeconds");
  const site = client.callback,
    secure = site.protocol === "https:",
    prefix = secure ? "__Host-regidi-" : "regidi-";
  const routes = ["/auth/regidi/start", "/auth/regidi/me", "/auth/regidi/logout"];
  if (site.pathname === "/" || routes.includes(site.pathname)) throw Error("callback");
  return async function handle(req, res) {
    if (!req.url?.startsWith("/") || req.url.startsWith("//")) return false;
    const url = new URL(site.origin + req.url);
    if (url.pathname !== site.pathname && !routes.includes(url.pathname)) return false;
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    const end = (status) => {
      res.writeHead(status).end();
      return true;
    };
    if (req.headers.host !== site.host || url.origin !== site.origin) return end(400);
    const read = (name) => {
      const id = (req.headers.cookie ?? "")
        .split(/;\s*/)
        .find((s) => s.startsWith(prefix + name + "="))
        ?.split("=")[1];
      if (/^[a-zA-Z0-9_-]{43}$/.test(id ?? "")) return prefix + name + ":" + id;
    };
    const discard = async (name) => {
      const key = read(name);
      if (key) await store.take(key);
    };
    const cookie = (name, id = "", expires = 0) =>
      prefix +
      name +
      "=" +
      id +
      "; HttpOnly; Path=/; SameSite=Lax; Max-Age=" +
      Math.max(0, Math.floor((expires - Date.now()) / 1000)) +
      (secure ? "; Secure" : "");
    const save = async (name, data, expires) => {
      const id = randomBytes(32).toString("base64url");
      await discard(name);
      await store.put(prefix + name + ":" + id, { name, data, expires }, expires);
      res.setHeader(
        "Set-Cookie",
        name === "agent" ? [cookie(name, id, expires), cookie("tx")] : cookie(name, id, expires),
      );
    };
    const json = (data) =>
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(data));
    try {
      if (url.pathname === "/auth/regidi/start" || url.pathname === "/auth/regidi/logout") {
        if (
          req.method !== "POST" ||
          req.headers.origin !== site.origin ||
          req.headers["content-type"] !== "application/json"
        )
          return end(403);
        if (url.pathname === "/auth/regidi/logout") {
          await Promise.all([discard("tx"), discard("agent")]);
          res.setHeader("Set-Cookie", [cookie("agent"), cookie("tx")]);
          return end(204);
        }
        let raw = "";
        for await (const chunk of req) {
          raw += chunk;
          if (raw.length > JSON.stringify({ email: false }).length) return end(400);
        }
        const { url: destination, transaction } = await client.start({ email: JSON.parse(raw).email === true });
        await save("tx", transaction, Date.now() + transactionSeconds * 1000);
        json({ url: destination });
      } else if (req.method !== "GET") return end(405);
      else if (url.pathname === site.pathname) {
        const id = read("tx");
        const pending = id && (await store.get(id));
        if (
          pending?.name !== "tx" ||
          pending.data.state !== url.searchParams.get("state") ||
          url.searchParams.getAll("state").length !== 1
        )
          return end(400);
        const tx = await store.take(id);
        if (tx?.name !== "tx" || tx.expires <= Date.now()) return end(400);
        const session = await client.finish(url, tx.data);
        await save("agent", session, session.expires);
        res.writeHead(303, { Location: "/" }).end();
      } else {
        const id = read("agent"),
          session = id && (await store.get(id));
        if (session?.name !== "agent" || session.expires <= Date.now()) return end(401);
        json(await client.userinfo(session.data));
      }
    } catch {
      return end(403);
    }
    return true;
  };
}
