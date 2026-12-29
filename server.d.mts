export declare const officialIssuer: string;
export declare class RegidiError extends Error {
  readonly code: string;
  constructor(code: string);
}
export interface ClientOptions {
  issuer?: string;
  clientId?: string;
  redirectUri?: string;
}
export interface Agent {
  actor_type: "agent";
  sub: string;
  level: "L0" | "L1";
  email?: string;
  email_verified?: boolean;
}
/** Private to the initiating server session. Consume exactly once. */
export interface Transaction {
  state: string;
  nonce: string;
  verifier: string;
  email: boolean;
}
/** Keep server-side. Only share the authorized profile. */
export interface AgentSession {
  issuer: string;
  clientId: string;
  profile: Agent;
  accessToken: string;
  expires: number;
}
export interface Client {
  issuer: string;
  clientId: string;
  callback: URL;
  start(options?: { email?: boolean }): Promise<{ url: string; transaction: Transaction }>;
  finish(value: string | URL, tx: Transaction): Promise<AgentSession>;
  userinfo(session: AgentSession): Promise<Agent>;
  authFetch(url: string | URL, options?: RequestInit): Promise<Response>;
}
export declare function trusted(value: string): URL;
export declare function discover(
  issuer?: string,
): Promise<{ metadata: import("openid-client").ServerMetadata; ttl: number }>;
export declare function agent(profile: unknown): Agent;
export declare function createClient(options?: ClientOptions): Client;
