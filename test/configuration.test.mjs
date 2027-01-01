import assert from "node:assert/strict";
import test from "node:test";
import { createClient, RegidiError, trusted } from "../server.mjs";

const options = {
  issuer: "https://issuer.example",
  clientId: "test-client",
  redirectUri: "https://app.example/callback",
};

function invalidConfiguration(error) {
  return error instanceof RegidiError && error.code === "invalid_configuration";
}

test("missing and malformed URLs use the SDK configuration error", () => {
  assert.throws(() => trusted(undefined), invalidConfiguration);
  assert.throws(() => createClient({ ...options, redirectUri: "invalid" }), invalidConfiguration);
  assert.throws(() => createClient({ ...options, issuer: "/issuer" }), invalidConfiguration);
});

test("continue to reject untrusted URLs and accept HTTPS and local callbacks", () => {
  for (const url of [
    "http://app.example/callback",
    "https://user@app.example/callback",
    "https://app.example/callback?next=/",
    "https://app.example/callback#state",
    "https://app.example/*",
  ]) {
    assert.throws(() => createClient({ ...options, redirectUri: url }), invalidConfiguration);
  }
  assert.equal(createClient(options).callback.href, options.redirectUri);
  assert.equal(trusted("http://localhost:8080/callback").hostname, "localhost");
});
