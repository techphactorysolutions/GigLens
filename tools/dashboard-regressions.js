#!/usr/bin/env node
const assert = require("node:assert/strict");
const { test } = require("node:test");
const vm = require("node:vm");
const { createHarness, callFirst, appCode, stored } = require("./smoke-startup");

process.env.TZ = "America/Chicago";
const STORE = "giglens.deliveries.v1";
const SHIFT = "giglens.shift.v1";
const SETTINGS = "giglens.settings.v1";
const DECISIONS = "giglens.decisions.v1";
const KEY = "giglens.state.v2";

function launch(seed = {}, options = {}) {
  const h = createHarness(Object.fromEntries(Object.entries(seed).map(([key, value]) => [key, JSON.stringify(value)])), options);
  const at = Date.parse("2026-11-01T15:43:37-06:00"); // Fall-back Sunday in Chicago.
  h.context.Date = class extends Date {
    constructor(...args) { super(...(args.length ? args : [at])); }
    static now() { return at; }
  };
  vm.runInNewContext(appCode, h.context);
  const field = id => h.elements.get(id);
  const fire = (id, type = "click", event = {}) => callFirst(field(id), type, { preventDefault() {}, ...event });
  const set = values => Object.entries(values).forEach(([key, value]) => { field(key).value = value; });
  const get = key => JSON.parse(stored(h, key));
  const importData = payload => fire("importInput", "change", { target: { files: [{ text: async () => JSON.stringify(payload) }] } });
  return { h, field, fire, set, get, importData };
}

const row = { id: "one", company: "Uber Eats", merchant: "Café Central", zone: "Downtown", earnings: 40, miles: 10, minutes: 15,
  createdAt: "2026-11-01T10:30:27-06:00", tags: ["lunch"] };

test("weekly totals use seven local dates, exclude future/deleted rows, and switch to estimated profit", async () => {
  const { field, fire } = launch({ [STORE]: [row,
    { ...row, id: "boundary", date: "2026-10-26", createdAt: undefined },
    { ...row, id: "earlier", createdAt: "2026-10-25T23:59:59-05:00" },
    { ...row, id: "later", createdAt: "2026-11-02T00:00:00-06:00" },
    { ...row, id: "gone", deleted: true }
  ] });
  assert.equal(field("weekTotal").textContent, "$80.00");
  assert.equal(field("todayEarned").textContent, "$40.00");
  assert.equal(field("goalPercent").textContent, "20%");
  assert.equal(field("goalBar")["stroke-dashoffset"], "80");
  assert.equal((field("weekChart").innerHTML.match(/data-week-day=/g) || []).length, 7);
  await fire("weekProfitBtn");
  assert.equal(field("weekTotal").textContent, "$74.80");
  assert.equal(field("weekProfitBtn")["aria-pressed"], "true");
  await fire("weekChart", "click", { target: { closest: () => ({ dataset: { weekDay: "2026-10-26" } }) } });
  assert.match(field("calendarSelectedLabel").textContent, /October 26/);
  await fire("calendarNextBtn");
  await fire("calendarAddBtn");
  assert.equal(field("deliveryDateInput").value, "2026-11-26");
});

test("History combines search and platform without changing exported records", async () => {
  const { field, fire, set, h } = launch({ [STORE]: [row, { ...row, id: "two", company: "DoorDash", notes: "<tag>" }] });
  set({ historySearch: "cafe downtown", historyCompany: "DoorDash" });
  await fire("historySearch", "input");
  assert.match(field("historyResult").textContent, /1 delivery · \$40.00/);
  assert.doesNotMatch(field("historyList").innerHTML, /Uber Eats|<tag>|gross\/hour/);
  assert.match(field("historyList").innerHTML, /&lt;tag&gt;/);
  await fire("exportBtn");
  assert.match(await h.downloads.at(-1).text(), /Uber Eats/);
  set({ historySearch: "absent" });
  await fire("historySearch", "input");
  assert.match(field("historyList").textContent, /No matches/);
  await fire("clearFiltersBtn");
  assert.match(field("historyResult").textContent, /2 deliveries/);
});

test("break-adjusted hourly pay agrees across Today, Calendar, History and daily CSV", async () => {
  const startedAt = "2026-11-01T09:00:00-06:00";
  const endedAt = "2026-11-01T11:30:00-06:00";
  const breaks = [{ startedAt: "2026-11-01T09:30:00-06:00", endedAt: "2026-11-01T10:00:00-06:00" }];
  const { field, fire, h } = launch({ [STORE]: [row], [SHIFT]: { startedAt, endedAt, breaks, shiftHistory: [{ startedAt, endedAt, breaks }] } });
  assert.equal(field("statHourly").textContent, "$20.00");
  assert.match(field("historyList").innerHTML, /\$20\.00<\/strong><small>gross\/hour/);
  assert.match(field("calendarDaySummary").innerHTML, /\$20\.00<\/strong><small>gross\/hour/);
  await fire("exportDailyBtn");
  assert.match(await h.downloads.at(-1).text(), /"2026-11-01","40","37.4","10","1","4","20","18.7"/);
});

test("a first-minute order belongs to the shift and edits retain seconds, tags, and explicit clears", async () => {
  const { get, set, fire } = launch({ [STORE]: [row], [SETTINGS]: { defaultZone: "Home" } });
  await fire("shiftBtn");
  set({ earningsInput: "8,25", milesInput: "0" });
  await fire("deliveryForm", "submit");
  await fire("shiftBtn");
  assert.equal(get(SHIFT).shiftHistory.at(-1).metrics.earnings, 8.25);
  await fire("recentList", "click", { target: { closest: () => ({ dataset: { edit: "one" } }) } });
  set({ merchantInput: "", zoneInput: "" });
  await fire("deliveryForm", "submit");
  const first = get(STORE).find(d => d.id === "one");
  assert.equal(first.merchant, "");
  assert.equal(first.zone, "");
  assert.deepEqual(first.tags, ["lunch"]);
  assert.equal(first.createdAt, new Date(row.createdAt).toISOString());
});

test("invalid manual, quick, calculator and settings values leave the last good state alone", async () => {
  const { h, set, fire } = launch();
  set({ earningsInput: "12.50", milesInput: "3" });
  await fire("deliveryForm", "submit");
  const saved = h.storage.get(KEY);
  for (const extra of [{ milesInput: "unknown" }, { minutesInput: "-1" }, { earningsInput: "10..99" },
    { deliveryDateInput: "2026-03-08", deliveryTimeInput: "02:30" }, { deliveryDateInput: "" }]) {
    set({ earningsInput: "10.00", milesInput: "1", minutesInput: "", deliveryDateInput: "2026-11-01", deliveryTimeInput: "11:00", ...extra });
    await fire("deliveryForm", "submit");
    assert.equal(h.storage.get(KEY), saved);
  }
  await fire("quickAddOpenBtn");
  set({ quickEarningsInput: "25", quickMilesInput: "unknown" });
  await fire("quickAddForm", "submit");
  await fire("quickCancelBtn");
  set({ offerPayInput: "12-24", offerMilesInput: "1", offerMinutesInput: "10" });
  await fire("saveOfferAsDeliveryBtn");
  set({ goalInput: "oops" });
  await fire("saveSettingsBtn");
  assert.equal(h.storage.get(KEY), saved);
});

test("invalid or duplicate-ID backups are rejected and partial replacements keep omitted sections", async () => {
  const { get, set, fire, h, field, importData } = launch({ [STORE]: [row], [DECISIONS]: [{ id: "keep", outcome: "ACCEPT" }] });
  for (const deliveries of [[row, { id: "incomplete" }], [row, row], "invalid"]) {
    await importData({ deliveries, settings: { dailyGoal: 50 } });
    assert.ok(field("importPreview").classList.contains("hidden"));
    assert.equal(h.storage.has(KEY), false);
  }
  await importData({ settings: { dailyGoal: 420 } });
  set({ importModeInput: "replace" });
  await fire("confirmImportBtn");
  assert.equal(get(STORE)[0].id, "one");
  assert.equal(get(DECISIONS)[0].id, "keep");
  assert.equal(get(SETTINGS).dailyGoal, 420);
  await importData({ deliveries: [] });
  assert.equal(field("importModeInput").value, "merge");
  set({ importModeInput: "replace" });
  await fire("confirmImportBtn");
  assert.deepEqual(get(STORE), []);
  assert.equal(get(DECISIONS).length, 1);
  await fire("restoreRollbackBtn");
  assert.equal(get(STORE)[0].id, "one");
});

test("large ledgers stay writable past 2000 decisions and keep older shifts", async () => {
  const decisions = Array.from({ length: 2001 }, (_, i) => ({ id: String(i), outcome: "ACCEPT", createdAt: row.createdAt }));
  const shiftHistory = Array.from({ length: 101 }, (_, i) => ({
    id: String(i), startedAt: new Date(2026, 0, i + 1, 8), endedAt: new Date(2026, 0, i + 1, 10)
  }));
  const { get, set, fire } = launch({ [DECISIONS]: decisions, [SHIFT]: { shiftHistory } });
  set({ earningsInput: "12.00", milesInput: "3.1" });
  await fire("deliveryForm", "submit");
  assert.equal(get(STORE).length, 1);
  assert.equal(get(DECISIONS).length, 2001);
  assert.equal(get(SHIFT).shiftHistory.length, 101);
});

test("full scan blocks form submission, then Use in Form preserves reviewed OCR data", async () => {
  const { h, set, fire, get, field } = launch({}, {
    Tesseract: { recognize: async () => ({ data: { text: "Uber Eats\nExclusive\nPickup Starbucks\n$18.00\n4.0 miles\n20 min" } }) }
  });
  set({ earningsInput: "9", milesInput: "2" });
  const scanning = fire("screenshotInput", "change", { target: { files: [{ name: "test.png" }] } });
  assert.equal(field("saveDeliveryBtn").disabled, true);
  await fire("deliveryForm", "submit");
  assert.equal(h.storage.has(KEY), false);
  await scanning;
  await fire("applyOcrBtn");
  await fire("deliveryForm", "submit");
  assert.equal(get(STORE)[0].source, "ocr");
  assert.equal(get(STORE)[0].earnings, 18);
  assert.equal(get(STORE)[0].merchant, "Starbucks");
});


test("legacy delivery IDs stay distinct through a locked edit, even with collisions", async () => {
  const { field, fire, get, set } = launch({ [STORE]: [row, { ...row, earnings: 60 }, { ...row, id: "legacy-delivery-1" }, { ...row, id: undefined }] });
  const ids = [...field("historyList").innerHTML.matchAll(/data-delivery-id="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, 4);
  await fire("recentList", "click", { target: { closest: () => ({ dataset: { edit: ids[1] } }) } });
  set({ earningsInput: "45" });
  await fire("deliveryForm", "submit");
  assert.deepEqual(get(STORE).map(delivery => delivery.earnings), [40, 45, 40, 40]);
  assert.equal(get(STORE)[2].id, "legacy-delivery-1");
});

test("older rollback and emergency settings snapshots keep current delivery and decision data", async () => {
  for (const [key, action] of [["giglens.rollback.v1", "restoreRollbackBtn"], ["giglens.lastBackup.v1", "privacyRestoreSafetyBtn"]]) {
    const { get, fire } = launch({ [STORE]: [row], [DECISIONS]: [{ id: "keep", outcome: "DECLINE" }], [key]: { settings: { dailyGoal: 115 } } });
    await fire(action);
    assert.equal(get(SETTINGS).dailyGoal, 115);
    assert.equal(get(STORE)[0].id, "one");
    assert.equal(get(DECISIONS)[0].id, "keep");
  }
});

test("overnight shifts and breaks split at local midnight during the fall clock change", async () => {
  const overnight = { startedAt: "2026-10-31T22:00:00-05:00", endedAt: "2026-11-01T02:30:00-06:00",
    breaks: [{ startedAt: "2026-10-31T23:30:00-05:00", endedAt: "2026-11-01T00:30:00-05:00" }] };
  const { h, fire, field } = launch({ [STORE]: [
    { ...row, createdAt: "2026-10-31T22:30:00-05:00", earnings: 30 },
    { ...row, id: "fall", createdAt: "2026-11-01T01:55:00-06:00", earnings: 90 }
  ], [SHIFT]: { ...overnight, shiftHistory: [overnight] } });
  assert.equal(field("statHourly").textContent, "$30.00");
  await fire("exportDailyBtn");
  const csv = await h.downloads.at(-1).text();
  assert.match(csv, /"2026-10-31","30","27.4","10","1","3","20"/);
  assert.match(csv, /"2026-11-01","90","87.4","10","1","9","30"/);
});

test("a malformed section blocks the entire import before creating a rollback", async () => {
  const { h, importData, field } = launch({ [STORE]: [row] });
  for (const section of [{ settings: [] }, { shift: { shiftHistory: [{}] } }, { decisions: [{}] },
    { deliveries: [{ ...row, miles: "4..2" }] }, { deliveries: [{ ...row, earnings: [50] }] }]) {
    await importData({ deliveries: [], ...section });
    assert.ok(field("importPreview").classList.contains("hidden"));
    assert.equal(h.storage.has(KEY), false);
  }
});
