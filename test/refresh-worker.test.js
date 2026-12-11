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
      get: async key => {
        if (key === "refresh-state") return { feeds: { en: { lastModified }, fr: { lastModified } } };
        return JSON.parse(writes.findLast(write => write.key === key)?.value ?? "null");
      },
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
  assert.equal(JSON.parse(writes.at(-1).value).issue, "pending");

  failed = true;
  headSucceeds = true;
  await invoke("2026-12-11T15:05:00Z");
  assert.equal(fetchMock.mock.callCount(), 8);
  assert.equal(fetchMock.mock.calls.at(-1).arguments[1].method, "HEAD");
  assert.equal(writes.at(-2).key, "last-checked");

  headSucceeds = false;
  await invoke("2026-12-11T15:10:00Z");
  assert.equal(fetchMock.mock.callCount(), 12);
  assert.equal(fetchMock.mock.calls.at(-1).arguments[0], hook);
  assert.equal(JSON.parse(writes.at(-1).value).consecutiveFailures, 1);

  await invoke("2026-12-11T15:15:00Z");
  assert.equal(fetchMock.mock.callCount(), 15);
  assert.equal(JSON.parse(writes.at(-1).value).consecutiveFailures, 2);

  await invoke("2026-12-11T15:25:00Z");
  assert.equal(fetchMock.mock.callCount(), 19);
  assert.equal(JSON.parse(writes.at(-1).value).consecutiveFailures, 3);
});

test("changed feeds retry rejected hooks and suppress repeated builds per version", async t => {
  const hook = "https://example.test/hook";
  let record;
  let version = "a";
  let requests = 0;
  const env = { REFRESH_BUILD_HOOK: hook, DRAW_DATA: {
    get: async key => key === "refresh-probe" ? record : null,
    put: async (_, value) => { record = JSON.parse(value); },
  } };
  t.mock.method(globalThis, "fetch", async url => {
    if (url !== hook) return new Response(null, { headers: { etag: version } });
    if (++requests === 1) return Response.json({ success: false }, { status: 500 });
    return Response.json({ success: true, result: { build_uuid: "id" } });
  });
  const invoke = minute => scheduler.scheduled({ scheduledTime: Date.UTC(2026, 11, 11, 15, minute) }, env);
  await assert.rejects(invoke(0), /500/);
  assert.equal(record.issue, "hook");
  await invoke(1);
  await invoke(2);
  assert.equal(requests, 2);
  version = "b";
  await invoke(3);
  assert.equal(requests, 3);
  await invoke(8);
  assert.equal(requests, 4);
});
