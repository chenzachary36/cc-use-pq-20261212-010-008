import test from "node:test";
import assert from "node:assert/strict";
import { Reader } from "./reader.js";
import { sample } from "../author/sample.js";
import { Press, seal } from "../parcel/issue.js";
import { commit } from "../common/ui.js";
test("同一个预览发出两次更新，实际接收者只认当时正在用的版", async () => {
  let reader = new Reader();
  let press = new Press();
  let d = sample();
  await reader.receive(await press.issue(d, "pt"), 0);
  let two = await press.issue(d, "pt");
  let three = await press.issue(d, "pt");
  let results = await Promise.allSettled([
    reader.receive(two, 1),
    reader.receive(three, 1),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.match(
    results.find((r) => r.status === "rejected").reason.message,
    /换版/,
  );
  assert.equal(reader.history.length, 2);
  assert.ok([2, 3].includes(reader.packet.number));
  await reader.receive(three, reader.packet.number);
  assert.equal(reader.packet.number, 3);
});
test("本机旧窗口不能覆盖另一份确认资料", (t) => {
  let records = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else delete globalThis.localStorage;
  });
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key) => records.get(key) ?? null,
      setItem: (key, value) => records.set(key, value),
    },
  });
  let saved = commit("台甲", null, { number: 1 });
  assert.equal(saved, JSON.stringify({ number: 1 }));
  let next = commit("台甲", saved, { number: 2 });
  assert.throws(() => commit("台甲", saved, { number: 3 }), /过期/);
  assert.equal(records.get("台甲"), next);
  assert.equal(records.size, 1);
});
test("包里前序结构改变，保留未受牵连的记录", async () => {
  let reader = new Reader();
  let press = new Press();
  let d = sample();
  let first = await press.issue(d, "pt");
  await reader.receive(first, 0);
  for (let id of ["INTRO", "A", "B", "C"])
    reader.sign({ id, number: 1, operator: "甲", result: "好" });
  let packet = structuredClone(first.payload);
  packet.number++;
  packet.version++;
  packet.steps[1].after = ["INTRO"];
  let updated = await seal(packet);
  let result = await reader.receive(updated, 1);
  assert.deepEqual(result.keep, ["INTRO", "B"]);
  assert.deepEqual(result.reopen, ["A", "C"]);
  assert.equal(reader.status("A").missing.length, 0);
  assert.deepEqual(reader.status("C").missing, ["A"]);
});
