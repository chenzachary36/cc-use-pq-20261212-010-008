import test from "node:test";
import assert from "node:assert/strict";
import { Card, tokens, localized, lang, code, revision } from "./source.js";
import { initial, sample } from "./sample.js";
import { Desk } from "./languages.js";
import { workload } from "./audit.js";
test("原稿前序只能引用已经出现的步骤", () => {
  let c = initial();
  assert.equal(c.steps.length, 148);
  assert.equal(c.text("A"), "对齐底板的定位线。");
  assert.deepEqual(c.basis("C"), {
    step: 1,
    words: [
      ["BASE", 1],
      ["TRAY", 1],
    ],
  });
  assert.equal(c.affected(["A"]).length, 98);
  assert.ok(!c.affected(["B"]).includes("A"));
  assert.throws(() => c.amend({ id: "A", rev: 1, after: ["C"] }), /前序/);
  assert.throws(() => c.amend({ id: "C", rev: 1, after: ["B", "B"] }), /重复/);
  assert.throws(() => c.amend({ id: "A", rev: 1, kind: "skip" }), /类别/);
  assert.throws(() => c.amend({ id: "A", rev: 1, text: "{UNKNOWN}" }), /未登记/);
  assert.equal(c.version, 1);
});
test("修改副本不污染原始术语和工序", () => {
  let c = initial();
  let step = c.get("A");
  step.text = "换掉";
  let term = c.term("BASE");
  term.text = "别名";
  assert.equal(c.text("A"), "对齐底板的定位线。");
  const n = c.amend({ id: "BASE", scope: "term", rev: 1, text: "支架底板" });
  assert.equal(n.text("A"), "对齐支架底板的定位线。");
  assert.equal(n.get("A").rev, 1);
  assert.equal(n.term("BASE").rev, 2);
  assert.equal(c.term("BASE").rev, 1);
  assert.throws(
    () => n.amend({ id: "BASE", scope: "term", rev: 1, text: "支座" }),
    /改动/,
  );
  assert.throws(
    () => c.amend({ id: "B", rev: 1, text: c.get("B").text }),
    /没有/,
  );
});
test("多次引用术语时保留完整次数", () => {
  assert.deepEqual(tokens("{TRAY} {BASE} {TRAY}"), ["BASE", "TRAY", "TRAY"]);
  assert.throws(() => tokens("{TRAY"), /括号/);
  assert.throws(() => tokens("{bad}"), /括号/);
  assert.throws(() => localized("{TRAY}", new Map()), /用词/);
  let c = initial();
  c.steps.push(c.get("A"));
  assert.throws(() => new Card(c), /重复/);
  assert.throws(() => lang("pt-BR-2"), /语种/);
  assert.equal(lang("pt-BR"), "pt-BR");
  assert.throws(() => code("汉字"), /代号/);
  assert.throws(() => revision(0), /版本/);
});
test("替换术语后只重核直接使用该词的表达", () => {
  let d = sample();
  let changed = d.change({ scope: "term", id: "BASE", rev: 1, text: "底板支座" });
  assert.equal(changed.state("step", "A", "pt"), "缺术语");
  assert.equal(changed.state("step", "B", "pt"), "已审");
  assert.equal(changed.state("step", "C", "pt"), "缺术语");
  assert.equal(changed.state("step", "P1", "pt"), "已审");
  assert.equal(changed.render("A", "pt"), null);
  assert.equal(changed.word("BASE", "pt"), null);
  assert.equal(changed.word("BASE", "zh"), "底板支座");
  let item = changed.propose({
    kind: "term",
    id: "BASE",
    locale: "pt",
    text: "suporte",
    author: "甲",
    prior: changed.lookup("term", "BASE", "pt").seq,
  });
  changed.approve(item.seq, "乙");
  assert.equal(changed.state("step", "A", "pt"), "待复核");
  assert.equal(changed.state("step", "C", "pt"), "待复核");
  assert.equal(changed.word("BASE", "pt"), "suporte");
  assert.equal(d.word("BASE", "pt"), "base");
});
test("个人不能复核自己，不能审批旧稿或二次确认", () => {
  let d = new Desk(initial());
  let info = {
    kind: "term",
    id: "TRAY",
    text: "tray",
    locale: "en",
    author: "Kim",
  };
  let first = d.propose(info);
  assert.equal(first.seq, 1);
  assert.throws(() => d.approve(1, " Kim "), /另一位/);
  assert.equal(d.log.length, 1);
  assert.throws(() => d.propose(info), /更新/);
  let next = d.propose({ ...info, text: "container", prior: 1 });
  assert.equal(next.seq, 2);
  assert.throws(() => d.approve(1, "李"), /替代/);
  d.approve(2, "李");
  assert.throws(() => d.approve(3, "王"), /已经审定/);
  assert.equal(d.word("TRAY", "en"), "container");
  assert.equal(d.word("TRAY", "pt"), null);
  assert.equal(d.log.length, 3);
});
test("部分译稿和原文改动跨越送审", () => {
  const d = new Desk(initial());
  let data = {
    id: "A",
    kind: "step",
    locale: "en",
    text: "Align {BASE}",
    author: "A",
  };
  assert.throws(() => d.propose(data), /术语尚未/);
  assert.throws(() => d.propose({ ...data, kind: "term", id: "BASE" }), /套用/);
  d.propose({ ...data, kind: "term", id: "BASE", text: "base" });
  d.approve(1, "B");
  assert.throws(() => d.propose({ ...data, text: "Plain" }), /保留/);
  assert.throws(() => d.propose({ ...data, text: "{BASE}{BASE}" }), /次数/);
  let draft = d.propose(data);
  assert.equal(d.state("step", "A", "en"), "待审");
  let newer = d.change({ id: "A", text: "改用{BASE}", rev: 1 });
  assert.throws(() => newer.approve(draft.seq, "B"), /失效/);
  assert.equal(newer.state("step", "A", "en"), "待复核");
  d.approve(draft.seq, "B");
  assert.equal(d.render("A", "en").text, "Align base");
  assert.equal(newer.render("A", "en"), null);
  assert.equal(newer.render("A", "zh").text, "改用底板");
});
test("待办区分直接翻译与后续签认的范围", () => {
  let d = sample();
  let rows = workload(d, "pt");
  assert.equal(rows.length, 150);
  let part = rows.find((row) => row.id === "BASE");
  assert.deepEqual(part.used, ["A", "C"]);
  assert.ok(part.affected.includes("V48"));
  assert.ok(!part.affected.includes("B"));
  assert.equal(part.must, true);
  let note = rows.find((row) => row.id === "INTRO");
  assert.equal(note.must, false);
  assert.equal(note.status, "未译");
  assert.equal(rows.filter((r) => r.status === "已审").length, 101);
  assert.ok(workload(d, "en").every((r) => r.status === "未译"));
});
