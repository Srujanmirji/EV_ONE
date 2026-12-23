#!/usr/bin/env node
// Prints new random secrets for a staging environment. It writes no file: paste
// the lines into the Railway and Vercel settings, then close the terminal.
// Usage: node scripts/staging-secrets.mjs
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

// 32 random bytes are 43 base64url characters, the shortest form the API takes
// (apps/api/src/identity/local-email-config.ts).
const names = ["AUTH_SECRET", "AUTH_PROXY_SECRET"];
const values = names.map(() => randomBytes(32).toString("base64url"));

for (const value of values) assert.match(value, /^[A-Za-z0-9_-]{43,128}$/);
assert.equal(new Set(values).size, names.length);

console.log(`# AUTH_SECRET: API only.
# AUTH_PROXY_SECRET: the same value on the API and on the web.
# Never paste these into the repository, an issue, a PR or a chat.`);
names.forEach((name, i) => console.log(`${name}=${values[i]}`));
