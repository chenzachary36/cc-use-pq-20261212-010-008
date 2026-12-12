import test from "node:test";
import assert from "node:assert/strict";
import { Reader } from "./reader.js";
import { sample } from "../author/sample.js";
import { Press, seal } from "../parcel/issue.js";
function sign(reader, id, result) {
  return reader.sign({
    id,
    operator: "工位甲",
    number: reader.packet.number,
    result,
  });
}
async function fixture() {
  const desk = sample();
  const press = new Press();
  const file = await press.issue(desk, "pt");
  const reader = new Reader();
  await reader.receive(file, 0);
  return { desk, reader, press, file };
}
function revised(desk, id, text, translated) {
  const updated = desk.change({ id, text, rev: desk.card.get(id).rev });
  const old = updated.lookup("step", id, "pt");
  let entry = updated.propose({ ...old, text: translated, prior: old.seq });
  updated.approve(entry.seq, "复读");
  return updated;
}
test("多前序不能越过，核对步骤需要实际结果", async () => {
  const { reader } = await fixture();
  assert.deepEqual(reader.summary().signed, []);
  assert.ok(reader.summary().available.includes("INTRO"));
  assert.ok(reader.summary().waiting.includes("C"));
  assert.deepEqual(reader.status("C").missing, ["A", "B"]);
  assert.throws(() => sign(reader, "C", "无"), /请先完成/);
  sign(reader, "A");
  assert.deepEqual(reader.status("C").missing, ["B"]);
  assert.throws(() => sign(reader, "A"), /已经确认/);
  sign(reader, "B");
  assert.throws(() => sign(reader, "C", " "), /文字/);
  const receipt = sign(reader, "C", "右侧一致");
  assert.equal(receipt.locale, "pt");
  assert.equal(receipt.result, "右侧一致");
  assert.equal(receipt.number, 1);
  receipt.result = "换掉";
  assert.equal(reader.status("C").receipt.result, "右侧一致");
  assert.deepEqual(reader.summary().signed, ["A", "B", "C"]);
  assert.ok(reader.summary().available.includes("P1"));
  assert.ok(!reader.summary().available.includes("V1"));
});
test("换稿后直接步骤与已办的后继重开，无关提示和旁支仍能查原包", async () => {
  const { reader, desk, press } = await fixture();
  sign(reader, "INTRO");
  sign(reader, "A");
  sign(reader, "B");
  sign(reader, "C", "合格");
  sign(reader, "P1");
  sign(reader, "V1", "一致");
  let next = revised(desk, "A", "再次对齐{BASE}。", "Verifique a {BASE}.");
  let file = await press.issue(next, "pt");
  const plan = reader.preview(file.payload);
  assert.deepEqual(plan.keep, ["INTRO", "B"]);
  assert.deepEqual(plan.reopen, ["A", "C", "P1", "V1"]);
  assert.equal(reader.receipts.size, 6);
  let done = await reader.receive(file, 1);
  assert.deepEqual(done, plan);
  assert.equal(reader.packet.number, 2);
  assert.equal(reader.status("INTRO").receipt.locale, "zh");
  assert.equal(reader.status("B").receipt.number, 1);
  assert.deepEqual(reader.status("C").missing, ["A"]);
  assert.equal(reader.history.at(-1).records.length, 4);
  assert.throws(
    () => reader.sign({ id: "A", number: 1, operator: "旧页" }),
    /换版/,
  );
  sign(reader, "A");
  assert.equal(reader.status("A").receipt.number, 2);
  assert.equal(reader.status("A").receipt.text, "Verifique a base.");
  assert.equal(reader.summary().signed.length, 3);
});
test("回退一处不会抹掉旁支，下一轮签认有独立记录", async () => {
  let { reader } = await fixture();
  sign(reader, "A");
  sign(reader, "B");
  sign(reader, "C", "一致");
  sign(reader, "P1");
  sign(reader, "V1", "左");
  sign(reader, "P2");
  sign(reader, "V2", "右");
  assert.throws(() => reader.withdraw("P1", " "), /文字/);
  let removed = reader.withdraw("P1", "看错格");
  assert.deepEqual(removed, ["P1", "V1"]);
  assert.equal(reader.history.at(-1).reason, "看错格");
  assert.equal(reader.status("V2").receipt.result, "右");
  assert.equal(reader.status("V1").receipt, undefined);
  assert.throws(() => reader.withdraw("P1", "再退"), /还未/);
  assert.throws(() => sign(reader, "V1", "左"), /先完成/);
  sign(reader, "P1");
  sign(reader, "V1", "已纠正");
  let entries = reader.history.filter((e) => e.id === "V1");
  assert.deepEqual(
    entries.map((e) => e.result),
    ["左", "已纠正"],
  );
});
test("离线重开后可接续，迟到旧文件不会清空当前签认", async () => {
  let { reader, press, desk, file } = await fixture();
  sign(reader, "A");
  let restored = new Reader(JSON.parse(JSON.stringify(reader.export())));
  assert.equal(restored.status("A").receipt.operator, "工位甲");
  sign(restored, "B");
  let update = await press.issue(desk, "pt");
  let diff = await restored.receive(update, 1);
  assert.deepEqual(diff.keep, ["A", "B"]);
  assert.deepEqual(diff.reopen, []);
  const prior = restored.export();
  await assert.rejects(restored.receive(file, 2), /旧版/);
  assert.deepEqual(await restored.receive(update, 1), { retry: true });
  assert.deepEqual(restored.export(), prior);
  assert.equal(reader.receipts.size, 1);
});
test("内容校验与版本预期都要通过才替换", async () => {
  let { reader, press, desk } = await fixture();
  const file = await press.issue(desk, "pt");
  const original = reader.export();
  await assert.rejects(reader.receive(file, 0), /换版/);
  let copy = structuredClone(file);
  copy.payload.id = "OTHER";
  await assert.rejects(reader.receive(copy, 1), /不完整/);
  await assert.rejects(reader.receive(await seal(copy.payload), 1), /卡号/);
  let source = await press.issue(desk, "zh");
  await assert.rejects(reader.receive(source, 1), /语种/);
  assert.deepEqual(reader.export(), original);
  await reader.receive(file, 1);
  assert.equal(reader.packet.number, 2);
});
test("把一整张卡逐项办结，再改一处提示，仅重开该提示", async () => {
  let { reader, press, desk } = await fixture();
  for (let row of reader.packet.steps) {
    assert.deepEqual(reader.status(row.id).missing, []);
    sign(reader, row.id, "一致");
  }
  assert.equal(reader.summary().complete, true);
  const next = desk.change({ id: "INTRO", rev: 1, text: "核对{TRAY}。" });
  const update = await press.issue(next, "pt");
  const report = await reader.receive(update, 1);
  assert.deepEqual(report.reopen, ["INTRO"]);
  assert.equal(report.keep.length, 147);
  assert.equal(reader.summary().complete, false);
  sign(reader, "INTRO");
  assert.equal(reader.summary().complete, true);
  assert.equal(reader.status("V48").receipt.number, 1);
  assert.equal(reader.status("INTRO").receipt.number, 2);
});
