import assert from "node:assert/strict";

async function checkReporterBrowser({ base, cookie, location, setMode }) {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "chrome" });
  try {
    const context = await browser.newContext();
    await context.addCookies(cookie.split("; ").map(pair => {
      const separator = pair.indexOf("=");
      return { name: pair.slice(0, separator), value: pair.slice(separator + 1), url: base };
    }));
    const page = await context.newPage();
    const observe = (path, action) => Promise.all([
      page.waitForResponse(response => new URL(response.url()).pathname === `/api/${path}` && response.request().method() === "POST"),
      action(),
    ]).then(([response]) => response);
    async function chooseLocation() {
      for (const id of [location.buildingId, location.floorId, location.areaId]) {
        await page.locator("select").filter({ has: page.locator(`option[value="${id}"]`) }).selectOption(id);
      }
      await page.locator("#location-detail").fill(location.detail);
    }
    for (const [locale, button, checkButton, description] of [
      ["vi", "Gợi ý loại sự cố", "Kiểm tra gợi ý", "Bóng đèn kiểm thử CP5 VF-A bị hỏng"],
      ["en", "Suggest a category", "Check suggestions", "Test light bulb CP5 VF-A is broken"],
    ]) {
      await page.goto(`${base}/${locale}/reports/new`);
      await page.locator("#description").fill(description);
      const response = await observe("category-suggestions", () => page.getByRole("button", { name: button }).click());
      assert.equal((await response.json()).aiStatus, "ok");
      await chooseLocation();
      const ranking = await observe("duplicate-suggestions", () => page.getByRole("button", { name: checkButton }).click());
      assert.equal((await ranking.json()).aiStatus, "ok");
      await page.locator(".vf-suggestion-list .vf-reason-list li").first().waitFor();
    }
    setMode("missing");
    await page.goto(`${base}/vi/reports/new`);
    await page.locator("#description").fill("Phiếu CP5 gửi từ trình duyệt khi thiếu model");
    const unavailable = await observe("category-suggestions", () => page.getByRole("button", { name: "Gợi ý loại" }).click());
    assert.equal((await unavailable.json()).aiStatus, "unavailable");
    await chooseLocation();
    await page.locator("select").filter({ has: page.locator('option[value="ELECTRICAL"]') }).selectOption("ELECTRICAL");
    const submitted = await observe("reports", () => page.getByRole("button", { name: "Gửi báo cáo mới" }).click());
    assert.equal(submitted.status(), 201, await submitted.text());
    await page.getByRole("heading", { name: "Cảm ơn bạn đã lên tiếng." }).waitFor();
  } finally {
    await browser.close();
    setMode("real");
  }
}

export async function checkCp5Ai({ call, make, merge, reverse, act, location, pass, getPayload, setMode, realAi, missingAi, db, base, cookie, browser }) {
  const running = await fetch(new URL("/ready", realAi), { signal: AbortSignal.timeout(5000) });
  assert.equal(running.status, 200);
  assert.equal((await running.json()).model_version, "multilingual-e5-small-q8-v1");
  assert.equal((await fetch(new URL("/ready", missingAi), { signal: AbortSignal.timeout(5000) })).status, 503);
  setMode("real");
  const suggest = description => call("follower", "duplicate-suggestions", { description, location });
  const classify = description => call("follower", "category-suggestions", { description });
  const reportCount = async () => (await db.query('SELECT count(*)::int AS n FROM "Report"')).rows[0].n;
  const descriptionVi = "Bóng đèn kiểm thử CP5 VF-A bị hỏng";
  const descriptionEn = "Test light bulb CP5 VF-A is broken";
  const expected = await make("owner", descriptionVi, location);
  const paraphrase = await make("sourceOwner", descriptionEn, location);
  const other = await make("owner", "Quạt kiểm thử CP5 VF-B bị hỏng", location);
  const merged = await merge(paraphrase.issue.id, expected.issue.id);
  for (const description of [descriptionVi, descriptionEn]) {
    const result = await suggest(description);
    assert.equal(result.aiStatus, "ok");
    assert.ok(result.suggestions.length <= 5);
    assert.equal(new Set(result.suggestions.map(item => item.effectiveIssueId)).size, result.suggestions.length);
    const match = result.suggestions.find(item => item.effectiveIssueId === expected.issue.id);
    assert.ok(match?.reasonCodes.includes("SIMILAR_DESCRIPTION"));
    assert.ok(getPayload().candidates.some(item => item.report_id === other.report.id && item.issue_id === other.issue.id));
    assert.ok(getPayload().candidates.some(item => item.report_id === paraphrase.report.id && item.issue_id === expected.issue.id));
    const category = await classify(description);
    assert.equal(category.aiStatus, "ok");
    assert.match(category.modelVersion, /^multilingual-e5-small-q8-v1:/);
    assert.ok(category.categoryCode === null ? category.confidence === null :
      getPayload().allowed_categories.some(item => item.code === category.categoryCode));
  }
  const result = await suggest(descriptionVi);
  const match = result.suggestions.find(item => item.effectiveIssueId === expected.issue.id);
  const before = await reportCount();
  await call("follower", `issues/${match.issueId}/follow`, { followToken: match.followToken });
  assert.equal(await reportCount(), before);
  await reverse(paraphrase.issue.id, expected.issue.id, merged);
  await suggest(descriptionEn);
  assert.ok(getPayload().candidates.some(item => item.report_id === paraphrase.report.id && item.issue_id === paraphrase.issue.id));
  pass("CP5 T04 real E5 VI/EN, classification or abstain, distinct Issue, follow without Report, and refreshed snapshot after reverse");

  // The DB contains synthetic workflow data only. The real manager action reopens this fixture.
  const closed = await make("owner", "Đèn CP5 VF-C đã sửa, ca riêng", location);
  await db.query('UPDATE "Issue" SET status=\'CLOSED\', "closedAt"=now() WHERE id=$1', [closed.issue.id]);
  await suggest(descriptionVi);
  assert.ok(!getPayload().candidates.some(item => item.report_id === closed.report.id));
  await act("manager", closed.issue.id, "reopen", { reason: "CP5 fixture reopened" });
  await suggest(descriptionVi);
  assert.ok(getPayload().candidates.some(item => item.report_id === closed.report.id && item.issue_id === closed.issue.id));
  pass("CP5 candidate removed while closed and eligible after web reopen; separate equipment and occurrence keep their Issue IDs");

  for (const mode of ["off", "missing", "timeout"]) {
    setMode(mode);
    const ranking = await suggest(descriptionVi);
    assert.equal(ranking.aiStatus, "unavailable");
    assert.deepEqual(ranking.suggestions, []);
    const category = await classify(descriptionVi);
    assert.equal(category.aiStatus, "unavailable");
    assert.equal(category.categoryCode, null);
    await make("follower", `CP5 submission after ${mode}`, location, { proposedCategoryCode: "ELECTRICAL" });
    pass(`CP5 T04 ${mode}: both AI proxies fail open and report creation accepts manual category`);
  }
  setMode("real");
  pass("CP5 T12 E5 model version reported ready; separate missing-model runtime returns 503");
  if (browser) {
    await checkReporterBrowser({ base, cookie, location, setMode });
    pass("CP5 T04 real Chrome VI/EN category and duplicate reasons, manual selection and report receipt after missing-model response");
  }
}
