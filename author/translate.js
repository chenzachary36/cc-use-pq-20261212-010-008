import { Desk } from "./languages.js";
import { node, field, button, note } from "../common/ui.js";
export function editor({ desk, area, row, kind, locale, apply }) {
  let box = node("article");
  let current = desk.lookup(kind, row.id, locale);
  const state = desk.state(kind, row.id, locale);
  box.append(node("h2", row.id + " · " + state), node("p", row.text));
  if (kind === "step") {
    for (let word of new Set(row.terms)) {
      box.append(
        node(
          "small",
          word + " → " + (desk.word(word, locale) || "未审定") + "　",
        ),
      );
    }
  }
  const author = field(box, "译员姓名");
  const text = field(box, "译文", current?.text || "", true);
  box.append(
    button("送审", async () => {
      let copy = new Desk(desk.card, desk.log);
      copy.propose({
        kind,
        id: row.id,
        locale,
        text: text.value,
        author: author.value,
        prior: current?.seq,
      });
      await apply(copy);
      note("已提交新稿");
    }),
  );
  if (current) {
    box.append(
      node(
        "p",
        current.author +
          " · 流水 " +
          current.seq +
          " · " +
          (current.reviewer || "等待复核"),
      ),
    );
    if (state === "待审") {
      const reviewer = field(box, "复核人");
      box.append(
        button("确认译文", async () => {
          let copy = new Desk(desk.card, desk.log);
          copy.approve(current.seq, reviewer.value);
          await apply(copy);
          note("已审定");
        }),
      );
    }
  }
  const records = node("details");
  records.append(node("summary", "本条译审记录"));
  for (let r of desk.log.filter(
    (r) => r.kind === kind && r.id === row.id && r.locale === locale,
  )) {
    records.append(
      node("p", [r.seq, r.author, r.text, r.reviewer || "送审"].join(" · ")),
    );
  }
  box.append(records);
  area.append(box);
}
