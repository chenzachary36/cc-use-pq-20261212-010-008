import { assemble, Press } from "../parcel/issue.js";
import { node, button, download, note } from "../common/ui.js";
export function publish({ desk, press, area, locale, apply }) {
  const number = (press.last(desk.card.id, locale)?.payload.number || 0) + 1;
  const draft = assemble(desk, locale, number);
  let review = node("article");
  review.append(node("h2", locale + " / 待发 " + number));
  if (draft.fallback.length)
    review.append(node("p", "使用中文提示 " + draft.fallback.join("、")));
  if (draft.blocked.length) {
    review.append(node("strong", "尚缺 " + draft.blocked.length + " 步"));
    for (let row of draft.blocked)
      review.append(node("div", row.id + " " + row.why));
  } else {
    review.append(
      button("发行并下载", async () => {
        const candidate = new Press(press.history);
        let file = await candidate.issue(desk, locale);
        await apply(desk, candidate);
        download(locale + "-" + number, file);
        note("发布包已保存");
      }),
    );
  }
  area.append(review);
  let prior = node("article");
  prior.append(node("h2", "已发行"));
  for (let record of press.history
    .filter((r) => r.payload.locale === locale)
    .reverse()) {
    let name = locale + "-" + record.payload.number;
    prior.append(button("重取 " + name, () => download(name, record)));
  }
  area.append(prior);
}
