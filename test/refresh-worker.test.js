import assert from "node:assert/strict";
import { test } from "node:test";
import scheduler from "../cloudflare/refresh/worker.js";
import { irccFeeds } from "../src/utils/ircc-feeds.js";

test("scheduler checks Toronto hours, retries probe failures, and limits fallback builds", async t => {
  const hook = "https://example.test/hook";
  const lastModified = "Wed, 09 Dec 2026 14:34:37 GMT";
  const writes = [];
  const env = {
    REFRESH_BUILD_HOOK: hook,
    DRAW_DATA: {
      get: async key => key === "refresh-state"
        ? { feeds: { en: { lastModified }, fr: { lastModified } } }
        : writes.findLast(write => write.key === key)?.value ?? null,
      put: async (key, value) => writes.push({ key, value }),
    },
  };
  let feedChanged = false;
  let failed = false;
  let headSucceeds = false;
  const fetchMock = t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url === hook) {
      assert.equal(options.method, "POST");
      return Response.json({ success: true, result: { build_uuid: "preview-build" } });
    }
    assert.equal(options.headers["User-Agent"], "curl/8.7.1");
    assert.equal(options.headers["If-Modified-Since"], lastModified);
    if (url === irccFeeds.en) return new Response(null, { status: 304 });
    if (failed) {
      const succeeded = options.method === "HEAD" && headSucceeds;
      return new Response(null, { status: succeeded ? 304 : 520 });
    }
    return new Response("feed", {
      headers: { "Last-Modified": feedChanged ? "Fri, 11 Dec 2026 15:00:00 GMT" : lastModified },
    });
  });
  const invoke = time => scheduler.scheduled({ scheduledTime: Date.parse(time) }, env);

  await invoke("2026-12-11T14:55:00Z");
  await invoke("2026-07-10T21:05:00Z");
  assert.equal(fetchMock.mock.callCount(), 0);

  await invoke("2026-12-11T15:00:00Z");
  assert.equal(fetchMock.mock.callCount(), 2);
  assert.equal(writes[0].key, "last-checked");

  feedChanged = true;
  await invoke("2026-07-10T14:00:00Z");
  assert.equal(fetchMock.mock.callCount(), 5);
  assert.equal(fetchMock.mock.calls.at(-1).arguments[0], hook);
  assert.equal(writes.length, 1);

  failed = true;
  headSucceeds = true;
  await invoke("2026-12-11T15:05:00Z");
  assert.equal(fetchMock.mock.callCount(), 8);
  assert.equal(fetchMock.mock.calls.at(-1).arguments[1].method, "HEAD");
  assert.equal(writes.at(-1).key, "last-checked");

  headSucceeds = false;
  await invoke("2026-12-11T15:10:00Z");
  assert.equal(fetchMock.mock.callCount(), 12);
  assert.equal(fetchMock.mock.calls.at(-1).arguments[0], hook);
  assert.equal(writes.at(-1).key, "fallback-build-at");

  await invoke("2026-12-11T15:15:00Z");
  assert.equal(fetchMock.mock.callCount(), 15);
  assert.equal(writes.length, 3);

  await invoke("2026-12-11T15:25:00Z");
  assert.equal(fetchMock.mock.callCount(), 19);
  assert.equal(writes.length, 4);
});
