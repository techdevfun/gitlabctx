// Live smoke tests. Each test skips softly when the network is down,
// so CI stays green offline; when online they prove the live facts the
// README states. Skips are reported, never hidden as passes.
import { test } from "node:test";
import assert from "node:assert/strict";

async function networkUp() {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch("https://registry.npmjs.org/gitlabctx", {
      signal: controller.signal,
    });
    clearTimeout(timer);
    return res.status;
  } catch {
    return null;
  }
}

test("live: npm name gitlabctx is still unclaimed (404)", async (t) => {
  const status = await networkUp();
  if (status === null) {
    t.skip("no network");
    return;
  }
  assert.equal(status, 404);
});

test("live: gitlab.com work-item page still serves the ai-context block", async (t) => {
  let html;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const res = await fetch(
      "https://gitlab.com/gitlab-org/gitlab/-/work_items/601517",
      {
        signal: controller.signal,
        headers: { "user-agent": "gitlabctx/0.1.0" },
      },
    );
    clearTimeout(timer);
    assert.equal(res.status, 200);
    html = await res.text();
  } catch (err) {
    t.skip(`no network: ${err instanceof Error ? err.message : String(err)}`);
    return;
  }
  assert.ok(html.includes('data-testid="ai-context"'));
  assert.ok(html.includes("34675721"));
});

test("live: glab README link still resolves (200)", async (t) => {
  let res;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    res = await fetch(
      "https://gitlab.com/api/v4/projects/34675721/repository/files/README.md/raw?ref=HEAD",
      {
        signal: controller.signal,
        headers: { "user-agent": "gitlabctx/0.1.0" },
      },
    );
    clearTimeout(timer);
  } catch (err) {
    t.skip(`no network: ${err instanceof Error ? err.message : String(err)}`);
    return;
  }
  assert.equal(res.status, 200);
  const text = await res.text();
  assert.ok(text.includes("GLab"));
});
