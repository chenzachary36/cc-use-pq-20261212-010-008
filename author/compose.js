import { Card, check } from "./source.js";
import { Desk } from "./languages.js";
import { Press } from "../parcel/issue.js";
import {
  action,
  button,
  field,
  get,
  commit,
  node,
  note,
  choose,
  download,
  upload,
} from "../common/ui.js";
const key = "shelf:author";
let cached = localStorage.getItem(key);
let desk,
  press,
  mode = "draft",
  focus = "A",
  epoch = 0;
function read(raw) {
  let card = new Card(raw.card);
  let current = new Desk(card, raw.log);
  check(Array.isArray(raw.history), "发行历史缺失");
  let publications = new Press(raw.history);
  return { desk: current, press: publications };
}
if (!cached) {
  desk = (await import("./sample.js")).sample();
  press = new Press();
} else {
  ({ desk, press } = read(JSON.parse(cached)));
}
const locale = choose(get("tools"), "现场语种", [
  ["pt", "葡萄牙语"],
  ["en", "英语"],
]);
locale.onchange = () => render();
function serialize(d, p) {
  return { card: d.card, log: d.log, history: p.history };
}
async function apply(d, p = press) {
  const updated = serialize(d, p);
  await navigator.locks.request(key, () => {
    cached = commit(key, cached, updated);
  });
  desk = d;
  press = p;
  await render();
}
function draft(area, row, scope) {
  let panel = node("article");
  panel.append(node("b", row.id + " · 原稿第 " + row.rev + " 版"));
  if (scope === "step") panel.append(node("p", desk.card.text(row.id)));
  let text = field(panel, "原文", row.text, true);
  if (scope === "step")
    panel.append(
      node("small", "前序 " + (row.after.join("、") || "无") + " · " + row.kind),
    );
  panel.append(
    button("修订原稿", async () => {
      const next = desk.change({
        id: row.id,
        scope,
        rev: row.rev,
        text: text.value,
      });
      await apply(next);
      note("修订已保存");
    }),
  );
  area.append(panel);
}
async function render() {
  let ticket = ++epoch;
  for (let b of document.querySelectorAll("nav button"))
    b.setAttribute("aria-pressed", b.id === mode);
  let area = node("div");
  area.dataset.page = mode;
  get("name").textContent = desk.card.name + " / 版 " + desk.card.version;
  const current = locale.value;
  if (mode === "queue") {
    const { queue } = await import("./audit.js");
    queue({
      desk,
      area,
      locale: current,
      node,
      choose,
      field,
      button,
      jump: (r) => {
        focus = r.id;
        mode = r.kind === "term" ? "words" : "translate";
        return render();
      },
    });
  } else if (mode === "send") {
    let { publish } = await import("./publish.js");
    publish({ desk, press, area, locale: current, apply });
  } else {
    const scope = mode === "words" ? "term" : "step";
    const items = scope === "term" ? desk.card.terms : desk.card.steps;
    if (!items.some((r) => r.id === focus)) focus = items[0].id;
    let picker = choose(
      area,
      "选择条目",
      items.map((r) => [r.id, r.id + " / " + r.text.slice(0, 25)]),
    );
    picker.value = focus;
    picker.onchange = () => {
      focus = picker.value;
      render();
    };
    const row = items.find((x) => x.id === focus);
    if (mode === "draft" || mode === "words") draft(area, row, scope);
    if (mode !== "draft") {
      const { editor } = await import("./translate.js");
      editor({ desk, area, row, kind: scope, locale: current, apply });
    }
  }
  if (ticket === epoch) get("sheet").replaceChildren(area);
}
for (let b of document.querySelectorAll("nav button"))
  b.onclick = action(() => {
    mode = b.id;
    return render();
  });
get("backup").onclick = () => download("工作稿", serialize(desk, press));
upload(get("restore"), async (raw) => {
  let next = read(raw);
  const { inspectBackup } = await import("./audit.js");
  await inspectBackup(next.desk, next.press.history);
  check(
    JSON.stringify(next.desk.log.slice(0, desk.log.length)) ===
      JSON.stringify(desk.log),
    "译审记录不一致",
  );
  check(next.desk.card.locale === "zh", "需要中文原稿");
  check(next.desk.card.id === desk.card.id, "卡号不同");
  check(
    JSON.stringify(next.press.history.slice(0, press.history.length)) ===
      JSON.stringify(press.history),
    "已发行资料不能回退",
  );
  check(next.desk.card.version >= desk.card.version, "不能回退工作稿");
  await apply(next.desk, next.press);
  note("已读回");
});
await render();
