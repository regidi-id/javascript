import type { IncomingMessage, ServerResponse } from "node:http";
import type { Client, AgentSession, Transaction } from "./server.mjs";
export type RecordValue = { expires: number } & (
  { name: "tx"; data: Transaction } | { name: "agent"; data: AgentSession }
);
type Result<T> = T | Promise<T>;
export interface SessionStore {
  put(id: string, value: RecordValue, expiresAtMs: number): Result<void>;
  get(id: string): Result<RecordValue | undefined | null>;
  /** Return and remove the record atomically. */
  take(id: string): Result<RecordValue | undefined | null>;
}
export declare function agentRoutes(options: {
  store: SessionStore;
  transactionSeconds: number;
  client?: Client;
}): (req: IncomingMessage, res: ServerResponse) => Promise<boolean>;
