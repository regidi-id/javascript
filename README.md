# @regidi-id/sdk

JavaScript and TypeScript client for Regidi-ID. Release candidate. Node 22.14+ LTS or 24+. Keep the server entry points on the server.

```ts
import { createClient, type AgentSession } from "@regidi-id/sdk/server"
const client = createClient() // load .env.regidi.local first
async function currentAgent(session: AgentSession) {
  return client.userinfo(session)
}
```

Use agentRoutes from @regidi-id/sdk/node with a bounded TTL store supporting put, get and atomic take. Only import startLogin and logout from @regidi-id/sdk/browser in client code. Never merge human and agent accounts by email. [Integration guide](https://github.com/regidi-id/docs) · [Examples](https://github.com/regidi-id/examples).

[Candidate archive and checksums](https://github.com/regidi-id/javascript/releases/tag/v0.1.0-rc.3) · [Setup instructions](https://github.com/regidi-id/docs#quickstart)

`transactionSeconds` is a duration in seconds. `AgentSession.expires`, store record `expires` and `expiresAtMs` use Unix milliseconds. JWT `exp` and `iat` use Unix seconds. ID token `aud` is the client ID. For agent-side request JWT verification and application discovery, see the [wire protocol](https://github.com/regidi-id/docs#oidc-wire-protocol).
