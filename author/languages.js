import { clean, check, lang, tokens, localized, revision } from "./source.js";
function equal(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}
export class Desk {
  constructor(card, history = []) {
    this.card = card;
    this.log = [];
    this.latest = new Map();
    for (let record of history) this.append(record);
  }
  key(kind, id, locale) {
    return kind + "|" + id + "|" + locale;
  }
  lookup(kind, id, locale) {
    return structuredClone(this.latest.get(this.key(kind, id, locale)));
  }
  append(record) {
    const { id, kind, locale, basis, text, author, reviewer, seq } = record;
    check(lang(locale) !== this.card.locale, "不可替换原语");
    if (kind === "step") this.card.get(id);
    else if (kind === "term") this.card.term(id);
    else throw Error("未知译审对象");
    check(revision(seq) === this.log.length + 1, "译稿顺序不连续");
    const item = {
      id,
      kind,
      locale,
      seq,
      basis: structuredClone(basis),
      text: clean(text),
      author: clean(author, 40),
      reviewer: reviewer ? clean(reviewer, 40) : null,
    };
    if (item.reviewer) check(item.reviewer !== item.author, "请另一位同事审定");
    this.log.push(item);
    this.latest.set(this.key(kind, id, locale), item);
    return structuredClone(item);
  }
  word(id, locale) {
    const term = this.card.term(id);
    if (locale === this.card.locale) return term.text;
    let row = this.lookup("term", id, locale);
    if (!row?.reviewer || row.basis !== term.rev) return null;
    return row.text;
  }
  basis(kind, id, locale) {
    if (kind === "term") return this.card.term(id).rev;
    const step = this.card.get(id);
    return {
      ...this.card.basis(id),
      chosen: [...new Set(step.terms)].map((key) => {
        check(this.word(key, locale), "术语尚未审定 " + key);
        return [key, this.lookup("term", key, locale).seq];
      }),
    };
  }
  propose({ kind, id, locale, text, author, prior = 0 }) {
    check((this.lookup(kind, id, locale)?.seq || 0) === prior, "译稿已更新");
    const basis = this.basis(kind, id, locale);
    if (kind === "term") {
      clean(text, 80);
      check(!tokens(text).length, "译名不能套用其他术语");
    } else
      check(equal(tokens(text), this.card.get(id).terms), "请保留所有术语及次数");
    return this.append({
      kind,
      id,
      locale,
      basis,
      text,
      author,
      seq: this.log.length + 1,
    });
  }
  approve(seq, reviewer) {
    const item = check(this.log[seq - 1], "找不到待审稿");
    const { kind, id, locale, basis } = item;
    check(this.lookup(kind, id, locale)?.seq === seq, "已被替代");
    check(!item.reviewer, "已经审定");
    check(equal(this.basis(kind, id, locale), basis), "审定依据已失效");
    return this.append({
      ...item,
      reviewer: clean(reviewer, 40),
      seq: this.log.length + 1,
    });
  }
  state(kind, id, locale) {
    const item = this.lookup(kind, id, locale);
    if (!item) return "未译";
    if (kind === "step") {
      const row = this.card.get(id);
      if (row.terms.some((key) => !this.word(key, locale))) return "缺术语";
    }
    if (!equal(item.basis, this.basis(kind, id, locale))) return "待复核";
    return item.reviewer ? "已审" : "待审";
  }
  render(id, locale) {
    if (locale === this.card.locale) return { text: this.card.text(id), seq: 0 };
    if (this.state("step", id, locale) !== "已审") return null;
    const item = this.lookup("step", id, locale);
    const words = new Map(
      item.basis.chosen.map(([key]) => [key, this.word(key, locale)]),
    );
    check(equal(tokens(item.text), this.card.get(id).terms), "术语不完整");
    return { text: localized(item.text, words), seq: item.seq };
  }
  change(patch) {
    const card = this.card.amend(patch);
    return new Desk(card, this.log);
  }
  overview(locale) {
    const items = this.card.steps.map((row) => ({
      id: row.id,
      status: this.state("step", row.id, locale),
    }));
    const terms = this.card.terms.map((row) => ({
      id: row.id,
      status: this.state("term", row.id, locale),
    }));
    return {
      items,
      terms,
      complete: items.every((row) => row.status === "已审"),
    };
  }
}
