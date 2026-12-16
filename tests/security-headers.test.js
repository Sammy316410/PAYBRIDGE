import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Cloudflare static assets include baseline security response headers", async () => {
  const headers = await readFile(new URL("../public/_headers", import.meta.url), "utf8");
  for (const directive of [
    "Content-Security-Policy:",
    "frame-ancestors 'none'",
    "X-Frame-Options: DENY",
    "X-Content-Type-Options: nosniff",
    "Referrer-Policy: strict-origin-when-cross-origin",
    "Permissions-Policy: camera=(), microphone=(), geolocation=()",
    "Strict-Transport-Security: max-age=31536000"
  ]) assert.ok(headers.includes(directive), "missing security header directive: " + directive);
});
