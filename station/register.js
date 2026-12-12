import { node, field, button, get } from "../common/ui.js";
export function ledger(reader, jump) {
  const view = node("section");
  view.append(node("h2", "本机办理历史"));
  let text = field(view, "按工步或操作人筛选");
  let rows = node("div");
  function refresh() {
    rows.replaceChildren();
    const match = text.value.trim().toUpperCase();
    for (let event of reader.history.slice().reverse()) {
      const entries = event.records || [];
      const keys = [
        event.operator,
        event.id,
        ...entries.flatMap((e) => [e.id, e.operator]),
        ...(event.removed || []),
      ];
      if (match && !keys.some((key) => key?.toUpperCase().includes(match)))
        continue;
      const card = node("article");
      card.append(node("b", "第 " + event.number + " 包 · " + event.event));
      if (event.id) card.append(button(event.id, () => jump(event.id)));
      if (event.operator)
        card.append(
          node("p", event.operator + " / " + event.locale + " · " + event.text),
        );
      if (event.result) card.append(node("p", event.result));
      if (event.reason)
        card.append(node("p", event.reason + " · " + event.removed.join("、")));
      for (let r of entries)
        card.append(
          node("p", "重开 " + r.id + " / " + r.operator + " / " + r.text),
        );
      rows.append(card);
    }
    if (!rows.childElementCount) rows.append(node("p", "没有相符记录"));
  }
  text.oninput = refresh;
  view.append(rows);
  refresh();
  return view;
}
