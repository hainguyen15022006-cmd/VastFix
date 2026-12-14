import { expect, test } from "@playwright/test";

const id = "22222222-2222-4222-8222-222222222222";
const closeId = "33333333-3333-4333-8333-333333333333";
const target = "44444444-4444-4444-8444-444444444444";
const summary = { issueId:id, effectiveIssueId:target, merged:true, summary:"Đèn hành lang", locationLabel:"A21",
  status:"CLOSED", following:false, closeEventId:closeId, canGiveFeedback:true, hasFeedback:false };

test("feedback uses the effective issue and revalidates a stale closure", async ({page}) => {
  let reopened = false;
  await page.route("**/summary?locale=*", r => r.fulfill({json:{item:reopened ? {...summary,status:"TRIAGED",closeEventId:null,canGiveFeedback:false} : summary}}));
  await page.route("**/outcome-feedback", r => {
    expect(r.request().url()).toContain(target);
    expect(r.request().postDataJSON()).toMatchObject({closeEventId:closeId,outcome:"UNSATISFACTORY",note:"Still broken"});
    reopened = true;
    return r.fulfill({status:409,json:{}});
  });
  await page.goto("/en/issues/" + id + "/summary");
  await page.getByRole("radio",{name:"Unsatisfied",exact:true}).check();
  await page.getByLabel("Note or reason").fill("Still broken");
  await page.getByRole("button",{name:"Send feedback"}).click();
  await expect(page.locator("main").getByRole("alert")).toBeVisible();
  await page.locator(".vf-cp2-card").getByRole("button",{name:"Reload",exact:true}).click();
  await expect(page.getByRole("button",{name:"Send feedback"})).toHaveCount(0);
  await expect(page.getByText("Triaged",{exact:true})).toBeVisible();
});

test("category response for old description cannot overwrite a current manual choice", async ({page}) => {
  await page.route("**/api/report-options", r => r.fulfill({json:{requestId:id,buildings:[],categories:[
    {code:"ELECTRICAL",nameVi:"Điện",nameEn:"Electrical"},{code:"CIVIL",nameVi:"Xây dựng",nameEn:"Civil"},
  ]}}));
  let release!: () => void;
  let started!: () => void;
  const pending = new Promise<void>(r => { release = r; });
  const received = new Promise<void>(r => { started = r; });
  await page.route("**/api/category-suggestions", async r => {
    started();
    await pending;
    await r.fulfill({json:{aiStatus:"ok",categoryCode:"ELECTRICAL"}});
  });
  await page.goto("/en/reports/new");
  await page.locator("#description").fill("Old faulty lamp");
  await page.getByRole("button",{name:"Suggest a category"}).click();
  await received;
  await page.locator("#description").fill("Damaged floor");
  const category = page.locator("select").filter({has:page.getByRole("option",{name:"Civil",exact:true})});
  await category.selectOption("CIVIL");
  release();
  await expect(category).toHaveValue("CIVIL");
  await expect(page.getByRole("button",{name:"Use suggestion"})).toHaveCount(0);
});

test("tile failure preserves the keyboard-accessible list and server total", async ({page}) => {
  await page.route("https://tile.openstreetmap.org/**", r => r.abort());
  await page.route("**/api/issue-map?*", r => r.fulfill({json:{
    items:[{issueId:id,summary:"Hall light",locationLabel:"A21",status:"SUBMITTED",createdAt:"2026-12-14T05:00:00Z",dueAt:null,latitude:21,longitude:105,coordinateKind:"BUILDING"}],
    buildings:[],total:1,nextCursor:null,asOf:"2026-12-14T06:00:00Z",unpinnedCount:0
  }}));
  await page.setViewportSize({width:390,height:844});
  await page.goto("/en/issues/map");
  await page.getByRole("button",{name:"Show map"}).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Map tiles could not be loaded.",{exact:false})).toBeVisible();
  await expect(page.getByRole("link",{name:"Hall light"})).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
