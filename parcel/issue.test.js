import test from "node:test";
import assert from "node:assert/strict";
import { initial, sample } from "../author/sample.js";
import { Desk } from "../author/languages.js";
import { inspectBackup } from "../author/audit.js";
import { assemble, seal, unpack, Press } from "./issue.js";
test("操作缺译阻断整包，提示可带原文", async () => {
  const desk = sample();
  const raw = assemble(desk, "pt", 1);
  assert.equal(raw.fallback.length, 49);
  assert.equal(raw.blocked.length, 0);
  assert.equal(raw.packet.steps[0].locale, "zh");
  assert.equal(raw.packet.steps[0].text, "按工位领取料盘。");
  assert.equal(raw.packet.steps[1].locale, "pt");
  assert.equal(raw.packet.steps[1].text, "Alinhe a linha da base.");
  const absent = assemble(desk, "en", 1);
  assert.equal(absent.packet, null);
  assert.equal(absent.blocked.length, 99);
  assert.deepEqual(absent.blocked[0], { id: "A", why: "未译" });
  await assert.rejects(seal(absent.packet), /不能发行/);
  const source = assemble(desk, "zh", 1);
  assert.ok(source.packet.steps.every((s) => s.locale === "zh" && !s.seq));
  assert.equal(source.fallback.length, 0);
});
test("历史按卡与语种连续，失败不消耗号", async () => {
  let p = new Press();
  let d = sample();
  let first = await p.issue(d, "pt");
  await assert.rejects(p.issue(d, "en"), /工步/);
  let source = await p.issue(d, "zh");
  let second = await p.issue(d, "pt");
  assert.equal(first.payload.number, 1);
  assert.equal(source.payload.number, 1);
  assert.equal(second.payload.number, 2);
  assert.equal(p.history.length, 3);
  assert.notEqual(first.hash, second.hash);
  first.payload.steps[0].text = "修改副本";
  assert.notEqual(p.history[0].payload.steps[0].text, "修改副本");
  await inspectBackup(d, p.history);
});
test("同一版两个并发发行只能提交一份", async () => {
  let p = new Press();
  let d = sample();
  let both = await Promise.allSettled([p.issue(d, "pt"), p.issue(d, "pt")]);
  assert.equal(both.filter((r) => r.status === "fulfilled").length, 1);
  assert.match(
    both.find((r) => r.status === "rejected").reason.message,
    /更新发行/,
  );
  assert.equal(p.history.length, 1);
  assert.equal((await p.issue(d, "pt")).payload.number, 2);
});
test("内容损坏和内部工步失序各自被拒绝", async () => {
  const file = await new Press().issue(sample(), "pt");
  let copy = structuredClone(file);
  copy.payload.steps[1].text = "更改";
  await assert.rejects(unpack(copy), /不完整/);
  let packet = structuredClone(file.payload);
  packet.steps[1].after = ["B"];
  await assert.rejects(unpack(await seal(packet)), /前序/);
  packet.steps[1].after = [];
  packet.steps[1].locale = "zh";
  await assert.rejects(unpack(await seal(packet)), /回退/);
  packet.steps[1].locale = "pt";
  packet.steps[1].basis.step = 0;
  await assert.rejects(unpack(await seal(packet)), /来源/);
  await assert.rejects(unpack({}), /格式/);
  assert.deepEqual(await unpack(file), file.payload);
});
test("重新审定同名词也改变原来的用词依据", async () => {
  let d = sample();
  let p = new Press();
  await p.issue(d, "pt");
  let last = d.lookup("term", "BASE", "pt");
  let a = d.propose({ ...last, prior: last.seq });
  d.approve(a.seq, "复核人");
  assert.equal(d.state("step", "A", "pt"), "待复核");
  let next = assemble(d, "pt", 2);
  assert.deepEqual(
    next.blocked.map((row) => row.id),
    ["A", "C"],
  );
  await assert.rejects(p.issue(d, "pt"), /尚有/);
  for (let id of ["A", "C"]) {
    let old = d.lookup("step", id, "pt");
    let sent = d.propose({ ...old, prior: old.seq });
    d.approve(sent.seq, "复核人");
  }
  let update = await p.issue(d, "pt");
  assert.equal(update.payload.number, 2);
  assert.notEqual(p.history[0].payload.steps[1].seq, update.payload.steps[1].seq);
  assert.equal(p.history[0].payload.steps[2].seq, update.payload.steps[2].seq);
  await inspectBackup(d, p.history);
});
test("恢复工作稿时复核必须对应本次送审，包序不可跳", async () => {
  let desk = sample();
  let p = new Press();
  let one = await p.issue(desk, "pt");
  let two = await p.issue(desk, "pt");
  await assert.rejects(inspectBackup(desk, [two]), /不连续/);
  let changed = structuredClone(desk.log);
  changed[1].text = "altered";
  let other = new Desk(initial(), changed);
  await assert.rejects(inspectBackup(other, [one]), /复核与送审/);
  let item = desk.lookup("step", "A", "pt");
  for (let row of [desk.log[item.seq - 1], desk.log[item.seq - 2]])
    row.basis.chosen[0][1] = 1;
  await assert.rejects(inspectBackup(desk, []), /依据有误/);
});
test("旧工作稿补回一段译文，审定前仍以中文提示，审定后包内只留现场文字", async () => {
  let d = sample();
  let press = new Press();
  const first = await press.issue(d, "pt");
  let hint = {
    kind: "step",
    locale: "pt",
    id: "INTRO",
    author: "译员",
    text: "Pegue a {TRAY}.",
  };
  let item = d.propose(hint);
  let pending = await press.issue(d, "pt");
  assert.equal(pending.payload.steps[0].locale, "zh");
  assert.equal(pending.payload.steps[0].seq, 0);
  assert.equal(pending.payload.steps[0].text, first.payload.steps[0].text);
  assert.equal(d.state("step", "INTRO", "pt"), "待审");
  d.approve(item.seq, "审稿");
  let ready = await press.issue(d, "pt");
  assert.equal(ready.payload.steps[0].locale, "pt");
  assert.equal(ready.payload.steps[0].text, "Pegue a bandeja.");
  assert.ok(ready.payload.steps[0].seq > 0);
  assert.equal(ready.payload.number, 3);
  assert.equal(ready.payload.steps[1].seq, first.payload.steps[1].seq);
  assert.equal(ready.payload.steps[0].author, undefined);
  assert.equal(ready.payload.log, undefined);
  assert.equal(ready.payload.steps[0].reviewer, undefined);
  assert.equal(ready.payload.steps[0].text.includes("{"), false);
  assert.equal(press.history[0].payload.steps[0].locale, "zh");
  assert.equal(press.history[1].payload.steps[0].locale, "zh");
  assert.equal(press.history[2].payload.steps[0].locale, "pt");
  await inspectBackup(d, press.history);
});
