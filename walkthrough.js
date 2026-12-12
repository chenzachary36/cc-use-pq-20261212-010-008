import { createRequire } from "node:module";
import { once } from "node:events";
import { serve } from "./serve.js";
import { readFile } from "node:fs/promises";
import { unpack } from "./parcel/issue.js";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)(
  process.env.CARD_PLAYWRIGHT ||
    "/opt/ccusr/browser-runtime/node_modules/playwright",
);
const wire = [];
let server = serve((path, bytes) => {
  if (path.endsWith(".js")) wire.push({ path, bytes, at: Date.now() });
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
let address = "http://127.0.0.1:" + server.address().port;
const browser = await chromium.launch({ args: ["--no-sandbox"] });
function click(p, label) {
  return p.getByRole("button", { name: label, exact: true }).click();
}
function see(p, label) {
  return p.getByText(label, { exact: true }).first().waitFor();
}
async function getFile(page, label) {
  let wait = page.waitForEvent("download");
  await click(page, label);
  let download = await wait;
  let path = await download.path();
  let data = JSON.parse(await readFile(path, "utf8"));
  return { data, path };
}
async function open(width) {
  let context = await browser.newContext({ viewport: { width, height: 830 } });
  let page = await context.newPage();
  let errors = [];
  page.setDefaultTimeout(5000);
  page.on("pageerror", (e) => errors.push(e.message));
  let events = [],
    groups = [];
  let session = await context.newCDPSession(page);
  await session.send("Emulation.setCPUThrottlingRate", { rate: 3 });
  await page.addInitScript(() => {
    window.marks = { long: [], shift: [] };
    for (let type of ["longtask", "layout-shift"]) {
      new PerformanceObserver((list) => {
        for (let entry of list.getEntries()) {
          if (type === "longtask")
            marks.long.push([entry.startTime, entry.duration]);
          else
            marks.shift.push([
              entry.startTime,
              entry.value,
              entry.hadRecentInput,
            ]);
        }
      }).observe({ type, buffered: true });
    }
  });
  let seen = 0;
  let start = Date.now();
  context.on("response", (r) => {
    if (!r.url().startsWith(address) || r.fromServiceWorker()) return;
    const key = new URL(r.url()).pathname;
    const headers = r.headers();
    events.push([
      key,
      Number(headers["content-length"]),
      headers["content-encoding"],
      Date.now() - start,
    ]);
  });
  async function record(name, limit) {
    await page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(() => r())),
        ),
    );
    let rows = events.slice(seen);
    seen = events.length;
    const scripts = rows.filter(([url]) => url.endsWith(".js"));
    assert.ok(scripts.every((s) => s[2] === "br"));
    let bytes = scripts.reduce((a, s) => a + s[1], 0);
    let metrics = await page.evaluate(() => ({
      marks: window.marks,
      overflow: document.documentElement.scrollWidth > innerWidth,
    }));
    groups.push({ name, bytes, rows, elapsed: Date.now() - start, metrics });
    assert.ok(bytes <= limit * 1024, name + " " + bytes);
    assert.equal(metrics.overflow, false, name);
    assert.deepEqual(errors, []);
    start = Date.now();
  }
  return { page, context, events, groups, record };
}
async function run(width) {
  let editor = await open(width),
    station = await open(width);
  try {
    const a = editor.page;
    await a.goto(address);
    await a.waitForSelector("[data-page=draft]");
    assert.ok(!editor.events.some((r) => r[0].endsWith("/translate.js")));
    await editor.record("原稿", 11);
    await click(a, "发行");
    const first = await getFile(a, "发行并下载");
    const p = await unpack(first.data);
    assert.equal(p.steps.length, 148);
    assert.equal(p.number, 1);
    assert.equal(p.steps[0].locale, "zh");
    await editor.record("首次发行", 2);
    const s = station.page;
    const startWire = wire.length;
    await s.goto(address + "/station/index.html");
    await see(s, "已备好离线读卡");
    await s.evaluate(async () => {
      if (!navigator.serviceWorker.controller)
        await new Promise((r) =>
          navigator.serviceWorker.addEventListener("controllerchange", r, {
            once: true,
          }),
        );
    });
    const take = (path) => s.locator("#packet").setInputFiles(path);
    await take(first.path);
    await click(s, "确认接版");
    await see(s, "此提示沿用原文 zh");
    assert.ok(!station.events.some((r) => r[0].includes("sample.js")));
    await station.record("现场接包", 19);
    let firstFetch = wire.slice(startWire);
    let total = firstFetch.reduce((sum, r) => sum + r.bytes, 0);
    assert.ok(firstFetch.some((r) => r.path === "/offline.js"));
    assert.ok(total <= 19 * 1024, "现场首访含离线预装 " + total);
    console.log("现场完整传输", JSON.stringify({ total, firstFetch }));
    await station.context.setOffline(true);
    const step = (id) => s.getByLabel("定位步骤").selectOption(id);
    const sign = async (id, result) => {
      await step(id);
      await s.getByLabel("操作人").fill("林");
      if (result) await s.getByLabel("核对结果").fill(result);
      await click(s, "确认完成");
      await see(s, "已办 " + id);
    };
    await step("C");
    assert.equal(await s.getByText("确认完成").count(), 0);
    await sign("A");
    await sign("B");
    await sign("C", "一致");
    await s.reload();
    await see(s, "已办 3 / 148");
    await station.record("离线签认与重开", 0);
    await click(a, "中文原稿");
    await a.getByLabel("原文", { exact: true }).fill("对准{BASE}的右侧定位线。");
    await click(a, "修订原稿");
    await see(a, "修订已保存");
    await click(a, "发行");
    await see(a, "尚缺 1 步");
    await click(a, "待办");
    await a.getByLabel("按状态").selectOption("待复核");
    await see(a, "符合 1 项");
    await click(a, "办理 A");
    await see(a, "A · 待复核");
    await a.getByLabel("译员姓名").fill("Ana");
    await a
      .getByLabel("译文", { exact: true })
      .fill("Alinhe a linha direita da {BASE}.");
    await click(a, "送审");
    await see(a, "A · 待审");
    await a.getByLabel("复核人").fill("Ana");
    await click(a, "确认译文");
    await see(a, "请另一位同事审定");
    await a.getByLabel("复核人").fill("林");
    await click(a, "确认译文");
    await see(a, "A · 已审");
    await editor.record("修订与译审", 4);
    await click(a, "发行");
    const second = await getFile(a, "发行并下载");
    assert.equal(second.data.payload.number, 2);
    await take(second.path);
    await see(s, "重开 A、C");
    await click(s, "确认接版");
    await see(s, "已办 1 / 148");
    await step("B");
    await see(s, "林 确认于第 1 包");
    await take(first.path);
    await see(s, "旧版或已接收");
    await sign("A");
    await sign("C", "再核一致");
    const log = await getFile(s, "下载办理记录");
    assert.equal(log.data.receipts.length, 3);
    assert.equal(log.data.packet.number, 2);
    assert.equal(log.data.history.filter((e) => e.event === "接版").length, 2);
    await station.record("断网换版", 0);
    await editor.record("补发", 0);
    console.log(
      JSON.stringify({ width, editor: editor.groups, station: station.groups }),
    );
  } finally {
    await editor.context.close();
    await station.context.close();
  }
}
try {
  console.log(browser.version());
  for (let width of [390, 1200, 390]) await run(width);
} finally {
  server.close();
  await browser.close();
}
