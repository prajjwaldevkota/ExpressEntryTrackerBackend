export default {
  async scheduled(_event, env) {
    if (!env.REFRESH_BUILD_HOOK) {
      throw new Error("REFRESH_BUILD_HOOK is missing from the scheduler Worker");
    }
    const response = await fetch(env.REFRESH_BUILD_HOOK, {
      method: "POST",
      signal: AbortSignal.timeout(15_000),
    });
    const payload = await response.json();
    if (!response.ok || !payload.success || !payload.result?.build_uuid) {
      throw new Error(`Refresh build hook failed with HTTP ${response.status}`);
    }
    console.log("Queued KV refresh build", payload.result.build_uuid);
  },
};
