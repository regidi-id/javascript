export declare function startLogin(options?: { endpoint?: string; email?: boolean }): Promise<void>;
/** Close only this site's agent session and pending transaction. */
export declare function logout(): Promise<void>;
