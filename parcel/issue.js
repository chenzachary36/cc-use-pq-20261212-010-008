import { check, lang, code, clean, revision, unique } from "../author/source.js";
export function assemble(desk, locale, number) {
  const card = desk.card;
  lang(locale);
  revision(number);
  const steps = [];
  const blocked = [];
  const fallback = [];
  for (let row of card.steps) {
    let result = desk.render(row.id, locale);
    let actual = locale;
    if (!result) {
      if (row.kind !== "hint") {
        blocked.push({ id: row.id, why: desk.state("step", row.id, locale) });
        continue;
      }
      actual = card.locale;
      result = desk.render(row.id, actual);
      fallback.push(row.id);
    }
    steps.push({
      id: row.id,
      kind: row.kind,
      after: row.after.slice(),
      rev: row.rev,
      basis: card.basis(row.id),
      locale: actual,
      ...result,
    });
  }
  const packet = blocked.length
    ? null
    : {
        schema: "card-1",
        id: card.id,
        name: card.name,
        source: card.locale,
        locale,
        version: card.version,
        number,
        steps,
      };
  return { blocked, fallback, packet };
}
export async function hash(data) {
  let bytes = new TextEncoder().encode(JSON.stringify(data));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("");
}
export async function seal(packet) {
  check(packet, "尚有工步不能发行");
  let payload = structuredClone(packet);
  return { payload, hash: await hash(payload) };
}
export async function unpack(file) {
  let data = structuredClone(file);
  check(data?.payload?.schema === "card-1", "资料格式错误");
  const p = data.payload;
  check(data.hash === (await hash(p)), "资料不完整");
  code(p.id);
  clean(p.name, 70);
  lang(p.source);
  lang(p.locale);
  revision(p.version);
  revision(p.number);
  unique(p.steps, "id");
  check(p.steps.length && p.steps.length <= 1000, "工步数量异常");
  let seen = new Set();
  for (let s of p.steps) {
    code(s.id);
    revision(s.rev);
    clean(s.text, 60000);
    check(["work", "verify", "hint"].includes(s.kind), "意外类别");
    check(
      s.locale === p.locale || (s.locale === p.source && s.kind === "hint"),
      "不允许回退原文",
    );
    check(s.locale === p.source ? s.seq === 0 : revision(s.seq), "译文依据不符");
    check(
      Array.isArray(s.after) && s.after.every((id) => seen.has(id)),
      "缺少前序步骤",
    );
    check(s.basis.step === s.rev && Array.isArray(s.basis.words), "来源不符");
    for (let [key, rev] of s.basis.words) {
      code(key);
      revision(rev);
    }
    seen.add(s.id);
  }
  return p;
}
export class Press {
  constructor(records = []) {
    this.history = structuredClone(records);
  }
  last(id, locale) {
    return this.history.findLast(
      (r) => r.payload.id === id && r.payload.locale === locale,
    );
  }
  async issue(desk, locale) {
    const prior = this.last(desk.card.id, locale);
    const result = assemble(desk, locale, (prior?.payload.number || 0) + 1);
    const file = await seal(result.packet);
    await unpack(file);
    check(this.last(desk.card.id, locale) === prior, "已有更新发行");
    this.history.push(file);
    return structuredClone(file);
  }
}
