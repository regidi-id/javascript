// This module has no server imports or credentials.
export async function startLogin({ endpoint = "/auth/regidi/start", email = false } = {}) {
  const url = new URL(endpoint, location.origin);
  if (url.origin !== location.origin) throw Error("invalid_endpoint");
  const result = await fetch(url, {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
  if (!result.ok) throw Error("login_unavailable");
  const next = new URL((await result.json()).url);
  if (
    next.protocol !== "https:" &&
    !(
      location.protocol === "http:" &&
      next.protocol === "http:" &&
      ["localhost", "127.0.0.1"].includes(next.hostname)
    )
  )
    throw Error("invalid_provider");
  location.assign(next.href);
}

export async function logout() {
  const response = await fetch("/auth/regidi/logout", {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  if (response.status !== 204) throw Error("logout_failed");
}
