import { ledger } from "./register.js";
import { Reader } from "./reader.js";
import { unpack } from "../parcel/issue.js";
import {
  get,
  node,
  button,
  field,
  upload,
  note,
  download,
  commit,
} from "../common/ui.js";
const key = "shelf:station";
let cached = localStorage.getItem(key);
let reader = new Reader(JSON.parse(cached));
let selected = null;
let version = 0;
async function update(change) {
  const prior = cached;
  let next = new Reader(reader.export());
  let result = await change(next);
  await navigator.locks.request(key, () => {
    cached = commit(key, prior, next.export());
    reader = next;
  });
  draw();
  return result;
}
function draw() {
  const page = get("page");
  const p = reader.packet;
  page.replaceChildren();
  if (!p) {
    page.append(node("h1", "请接收第一份资料"));
    return;
  }
  const info = reader.summary();
  if (!selected || !p.steps.some((s) => s.id === selected))
    selected = info.available[0] || p.steps[0].id;
  page.append(
    node("h1", p.name + " · " + p.locale + " · 第 " + p.number + " 包"),
  );
  const bar = node("progress");
  bar.max = p.steps.length;
  bar.value = info.signed.length;
  page.append(bar, node("b", "已办 " + bar.value + " / " + bar.max));
  let nav = node("div", undefined, "row");
  nav.append(
    button("下一项可办", () => {
      selected = info.available[0] || selected;
      draw();
    }),
  );
  let select = node("select");
  select.setAttribute("aria-label", "定位步骤");
  for (let s of p.steps) {
    let status = info.signed.includes(s.id)
      ? "已办"
      : info.waiting.includes(s.id)
        ? "等待"
        : "可办";
    select.add(new Option(s.id + " · " + status, s.id));
  }
  select.value = selected;
  select.onchange = () => {
    selected = select.value;
    draw();
  };
  nav.append(select);
  page.append(nav);
  const { row, missing, receipt } = reader.status(selected);
  let box = node("article");
  box.dataset.id = selected;
  box.append(
    node(
      "h2",
      row.id + " / " + { hint: "提示", work: "操作", verify: "复核" }[row.kind],
    ),
  );
  if (row.locale !== p.locale)
    box.append(node("strong", "此提示沿用原文 " + row.locale));
  let content = node("p", row.text);
  content.lang = row.locale;
  box.append(content);
  if (missing.length) {
    let links = node("aside", "等待前序 ");
    for (let key of missing)
      links.append(
        button(key, () => {
          selected = key;
          draw();
        }),
      );
    box.append(links);
  } else if (receipt) {
    box.append(
      node("b", receipt.operator + " 确认于第 " + receipt.number + " 包"),
    );
    if (receipt.result) box.append(node("p", receipt.result));
    const why = field(box, "退回原因");
    box.append(
      button("退回本步", async () => {
        let affected = await update((r) => r.withdraw(row.id, why.value));
        note("需重办 " + affected.join("、"));
      }),
    );
  } else {
    const operator = field(box, "操作人");
    let result = row.kind === "verify" ? field(box, "核对结果") : null;
    box.append(
      button("确认完成", async () => {
        await update((r) =>
          r.sign({
            id: row.id,
            operator: operator.value,
            result: result?.value,
            number: p.number,
          }),
        );
        note("已办 " + row.id);
      }),
    );
  }
  page.append(box);
  const history = node("details");
  history.append(node("summary", "查看经办记录"));
  history.addEventListener("toggle", () => {
    if (history.open && history.childElementCount === 1)
      history.append(
        ledger(reader, (id) => {
          if (p.steps.some((r) => r.id === id)) {
            selected = id;
            draw();
          }
        }),
      );
  });
  page.append(history);
  if (info.complete) page.append(node("strong", "本卡已全部办结"));
}
upload(get("packet"), async (file) => {
  let ticket = ++version;
  let area = get("proposal");
  area.replaceChildren();
  let payload = await unpack(file);
  if (ticket !== version) return;
  let expected = reader.packet?.number || 0;
  if (
    expected === payload.number &&
    JSON.stringify(reader.packet) === JSON.stringify(payload)
  ) {
    note("本包已经接收");
    return;
  }
  let plan = reader.preview(payload);
  let confirm = node("aside");
  confirm.append(
    node(
      "h2",
      "接收 " + payload.id + " / " + payload.locale + " / " + payload.number,
    ),
  );
  confirm.append(node("p", "保留 " + plan.keep.length + " 项"));
  confirm.append(node("p", "重开 " + (plan.reopen.join("、") || "无")));
  confirm.append(
    button("确认接版", async () => {
      if (ticket !== version) return;
      let now = reader.preview(payload);
      if (JSON.stringify(now) !== JSON.stringify(plan))
        throw Error("签认情况已变化，请重新选包");
      await update((r) => r.receive(file, expected));
      area.replaceChildren();
      note("已切换到第 " + payload.number + " 包");
    }),
  );
  area.append(confirm);
});
get("log").onclick = () => download("工序办理", reader.export());
draw();
try {
  await navigator.serviceWorker.register("/offline.js");
  await navigator.serviceWorker.ready;
  get("offline").textContent = "已备好离线读卡";
} catch (error) {
  get("offline").textContent = "离线准备失败 " + error.message;
}
