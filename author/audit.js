import { check, tokens, clean } from "./source.js";
import { unpack } from "../parcel/issue.js";
export async function inspectBackup(desk, history) {
  const last = new Map();
  const previous = new Map();
  for (let entry of desk.log) {
    const { kind, id, seq, locale, basis, reviewer, text, author } = entry;
    let key = desk.key(kind, id, locale);
    let draft = previous.get(key);
    if (reviewer) {
      check(
        draft &&
          !draft.reviewer &&
          draft.author === author &&
          draft.text === text &&
          JSON.stringify(draft.basis) === JSON.stringify(basis),
        "复核与送审记录不符 " + seq,
      );
    }
    if (kind === "term") {
      clean(text, 80);
      check(tokens(text).length === 0, "译名含术语");
      check(
        Number.isSafeInteger(basis) &&
          basis > 0 &&
          basis <= desk.card.term(id).rev,
        "术语来源不符",
      );
    } else {
      const step = desk.card.get(id);
      check(
        Number.isSafeInteger(basis.step) &&
          basis.step > 0 &&
          basis.step <= step.rev,
        "步骤来源不符",
      );
      const names = [...new Set(tokens(text))];
      check(
        JSON.stringify(names) === JSON.stringify(basis.words.map((x) => x[0])),
        "词表与译文不符",
      );
      if (basis.step === step.rev)
        check(
          JSON.stringify(tokens(text)) === JSON.stringify(step.terms),
          "当前原稿术语不符",
        );
      check(basis.chosen.length === names.length, "缺少用词依据");
      for (let i = 0; i < names.length; i++) {
        const [word, source] = basis.words[i];
        let [name, reference] = basis.chosen[i];
        const used = desk.log[reference - 1];
        check(
          name === word &&
            reference < seq &&
            used?.id === word &&
            used.locale === locale &&
            used.kind === "term" &&
            used.reviewer &&
            used.basis === source,
          "译名依据有误",
        );
      }
    }
    previous.set(key, entry);
  }
  for (let file of history) {
    const p = await unpack(file);
    const before = last.get(p.locale);
    check(
      p.id === desk.card.id && p.source === desk.card.locale,
      "发行记录不属于原稿",
    );
    check(
      p.version <= desk.card.version && p.version >= (before?.version || 1),
      "发行来源倒退",
    );
    check(p.number === (before?.number || 0) + 1, "发行包序号不连续");
    for (let row of p.steps) {
      if (row.seq) {
        let used = desk.log[row.seq - 1];
        check(
          used?.reviewer &&
            used.kind === "step" &&
            used.id === row.id &&
            used.locale === row.locale,
          "发行译稿无依据",
        );
      }
    }
    last.set(p.locale, p);
  }
}
export function workload(desk, locale) {
  let summary = desk.overview(locale);
  let rows = [];
  for (let [kind, items] of [
    ["term", summary.terms],
    ["step", summary.items],
  ])
    for (let entry of items) {
      const row =
        kind === "term" ? desk.card.term(entry.id) : desk.card.get(entry.id);
      const used =
        kind === "term"
          ? desk.card.steps
              .filter((s) => s.terms.includes(row.id))
              .map((s) => s.id)
          : [entry.id];
      const target = desk.lookup(kind, entry.id, locale);
      const affected = desk.card.affected(used);
      const must = used.some((id) => desk.card.get(id).kind !== "hint");
      rows.push({
        ...entry,
        kind,
        source: row.text,
        used,
        affected,
        must,
        author: target?.author || "",
        reviewer: target?.reviewer || "",
      });
    }
  return rows;
}
export function queue({ area, desk, locale, node, choose, field, button, jump }) {
  const rows = workload(desk, locale);
  let tools = node("div", undefined, "row");
  let status = choose(tools, "按状态", [
    ["全部", "全部"],
    ...["未译", "待审", "已审", "缺术语", "待复核"].map((v) => [v, v]),
  ]);
  let term = field(tools, "按代号、原文或人员查找");
  let priority = choose(tools, "类别", [
    ["all", "不限"],
    ["must", "影响操作或复核"],
    ["term", "术语"],
  ]);
  let list = node("section");
  let offset = 0;
  function draw() {
    let query = term.value.trim().toLowerCase();
    let filtered = rows.filter((r) => {
      if (priority.value === "term" && r.kind !== "term") return false;
      if (priority.value === "must" && !r.must) return false;
      if (status.value !== "全部" && r.status !== status.value) return false;
      return [r.id, r.source, r.author, r.reviewer].some((s) =>
        s.toLowerCase().includes(query),
      );
    });
    list.replaceChildren(node("h2", "符合 " + filtered.length + " 项"));
    for (let r of filtered.slice(offset, offset + 10)) {
      let block = node("article");
      block.append(node("b", r.id + " · " + r.status), node("p", r.source));
      let details = node("details");
      details.append(
        node("summary", "涉及 " + r.affected.length + " 步"),
        node("p", "直接使用 " + r.used.join("、")),
        node("p", "连同后续 " + r.affected.join("、")),
      );
      block.append(
        details,
        button("办理 " + r.id, () => jump(r)),
      );
      list.append(block);
    }
    if (offset > 0)
      list.append(
        button("上一页", () => {
          offset -= 10;
          draw();
        }),
      );
    if (offset + 10 < filtered.length)
      list.append(
        button("下一页", () => {
          offset += 10;
          draw();
        }),
      );
  }
  tools.oninput = () => {
    offset = 0;
    draw();
  };
  area.append(tools, list);
  draw();
}
