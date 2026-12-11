const PROCESSOR_PATH = "/functions/v1/process-paystack-webhook";

function getProcessorUrl(env) {
  const projectRef = String(env.SUPABASE_PROJECT_REF || "").trim();
  const baseUrl = String(env.SUPABASE_URL || "").trim();
  if (!/^[a-z0-9]{20}$/.test(projectRef)) {
    throw new Error("SUPABASE_PROJECT_REF is missing or invalid");
  }
  const url = new URL(baseUrl);
  if (
    url.protocol !== "https:" ||
    url.hostname !== projectRef + ".supabase.co" ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    url.port
  ) {
    throw new Error("SUPABASE_URL must be the HTTPS URL for the configured Supabase project");
  }
  return url.origin + PROCESSOR_PATH;
}

export async function runRetrySweep(env, fetchImpl = fetch) {
  const secret = String(env.SUPABASE_SECRET_KEY || "");
  if (!secret.startsWith("sb_secret_")) {
    throw new Error("SUPABASE_SECRET_KEY must be a Supabase secret API key");
  }

  const endpoint = getProcessorUrl(env);
  const response = await fetchImpl(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      // Supabase secret API keys are not JWTs: send apikey only.
      "apikey": secret
    },
    body: JSON.stringify({ batch: true }),
    signal: AbortSignal.timeout(15000)
  });

  if (!response.ok) {
    throw new Error("Sandbox webhook retry processor returned HTTP " + response.status);
  }

  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error("Sandbox webhook retry processor returned invalid JSON");
  }

  return {
    ok: true,
    status: response.status,
    processed: Number.isInteger(result?.processed) ? result.processed : 0
  };
}

export default {
  async fetch() {
    return new Response("Not found", { status: 404 });
  },

  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(
      runRetrySweep(env)
        .then(result => console.log("sandbox_webhook_retry_sweep_complete", result.processed))
        .catch(error => console.error("sandbox_webhook_retry_sweep_failed", error.message))
    );
  }
};
