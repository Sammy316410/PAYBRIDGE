import test from "node:test";
import assert from "node:assert/strict";
import { runRetrySweep } from "./retry-scheduler.js";

const env = {
  SUPABASE_PROJECT_REF: "rlksruiwklwgrekcsngx",
  SUPABASE_URL: "https://rlksruiwklwgrekcsngx.supabase.co",
  SUPABASE_SECRET_KEY: "sb_secret_test-only-secret"
};

test("invokes only the configured Supabase processor in batch mode", async () => {
  let captured;
  const result = await runRetrySweep(env, async (url, options) => {
    captured = { url, options };
    return new Response(JSON.stringify({ processed: 3 }), { status: 200 });
  });

  assert.equal(captured.url, "https://rlksruiwklwgrekcsngx.supabase.co/functions/v1/process-paystack-webhook");
  assert.equal(captured.options.method, "POST");
  assert.equal(captured.options.headers.apikey, "sb_secret_test-only-secret");
  assert.equal(captured.options.headers.Authorization, undefined);
  assert.deepEqual(JSON.parse(captured.options.body), { batch: true });
  assert.deepEqual(result, { ok: true, status: 200, processed: 3 });
});

test("rejects a Supabase URL for a different project", async () => {
  await assert.rejects(
    () => runRetrySweep({ ...env, SUPABASE_URL: "https://attacker.supabase.co" }, async () => {
      throw new Error("fetch must not run");
    }),
    /configured Supabase project/
  );
});

test("rejects non-HTTPS or non-Supabase endpoints", async () => {
  await assert.rejects(
    () => runRetrySweep({ ...env, SUPABASE_URL: "http://rlksruiwklwgrekcsngx.supabase.co" }),
    /HTTPS URL/
  );
});

test("fails safely when the processor returns a non-success status", async () => {
  await assert.rejects(
    () => runRetrySweep(env, async () => new Response("unavailable", { status: 503 })),
    /HTTP 503/
  );
});

test("fails when the secret is missing", async () => {
  await assert.rejects(
    () => runRetrySweep({ ...env, SUPABASE_SECRET_KEY: "" }),
    /Supabase secret API key/
  );
});

test("rejects legacy or publishable keys for the privileged scheduler", async () => {
  await assert.rejects(
    () => runRetrySweep({ ...env, SUPABASE_SECRET_KEY: "service_role_or_publishable_key" }),
    /Supabase secret API key/
  );
});
