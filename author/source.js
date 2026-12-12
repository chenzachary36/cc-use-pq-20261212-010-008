export function check(condition, message) {
  if (!condition) throw Error(message);
  return condition;
}
export function clean(value, limit = 600) {
  check(
    typeof value === "string" && value.trim().length && value.length <= limit,
    "文字为空或过长",
  );
  return value.trim();
}
export function code(id) {
  check(
    typeof id === "string" && /^[A-Z][A-Z0-9_-]{0,29}$/.test(id),
    "代号不合法",
  );
  return id;
}
export function lang(id) {
  check(typeof id === "string" && /^[a-z]{2}(-[A-Z]{2})?$/.test(id), "语种无效");
  return id;
}
export function revision(value) {
  check(Number.isSafeInteger(value) && value >= 1, "版本无效");
  return value;
}
export function unique(rows, key) {
  check(Array.isArray(rows), "缺少条目");
  let all = new Set(rows.map((x) => x[key]));
  check(all.size === rows.length, "重复条目");
  return all;
}
export function tokens(text) {
  const keys = [...text.matchAll(/\{([A-Z][A-Z0-9_-]*)\}/g)].map((m) => m[1]);
  const stripped = text.replace(/\{([A-Z][A-Z0-9_-]*)\}/g, "");
  check(!/[{}]/.test(stripped), "括号中的代号不完整");
  return keys.sort();
}
export function localized(text, terms) {
  return text.replace(/\{([A-Z][A-Z0-9_-]*)\}/g, (_, key) =>
    check(terms.get(key), "缺少用词 " + key),
  );
}
function unit(raw) {
  const id = code(raw.id);
  const text = clean(raw.text);
  const terms = tokens(text);
  const kind = raw.kind;
  check(["hint", "work", "verify"].includes(kind), "工步类别错误");
  check(
    Array.isArray(raw.after) && raw.after.every((id) => code(id)),
    "缺少前序列表",
  );
  check(new Set(raw.after).size === raw.after.length, "前序重复");
  return {
    id,
    kind,
    text,
    terms,
    after: raw.after.slice(),
    rev: revision(raw.rev),
  };
}
export class Card {
  constructor(raw) {
    this.id = code(raw.id);
    this.name = clean(raw.name, 70);
    this.locale = lang(raw.locale);
    this.version = revision(raw.version);
    this.steps = raw.steps.map(unit);
    check(this.steps.length && this.steps.length <= 1000, "工步数量异常");
    this.terms = raw.terms.map((t) => ({
      id: code(t.id),
      text: clean(t.text, 80),
      rev: revision(t.rev),
    }));
    const vocabulary = unique(this.terms, "id");
    unique(this.steps, "id");
    const prior = new Set();
    for (let item of this.steps) {
      for (let key of item.terms) check(vocabulary.has(key), "未登记术语 " + key);
      for (let predecessor of item.after)
        check(prior.has(predecessor), "前序必须在本步之前 " + predecessor);
      prior.add(item.id);
    }
  }
  get(id) {
    return structuredClone(
      check(
        this.steps.find((x) => x.id === id),
        "未知工步",
      ),
    );
  }
  term(id) {
    return structuredClone(
      check(
        this.terms.find((x) => x.id === id),
        "未知术语",
      ),
    );
  }
  text(id) {
    return localized(
      this.get(id).text,
      new Map(this.terms.map((t) => [t.id, t.text])),
    );
  }
  affected(ids) {
    let set = new Set(ids);
    for (let item of this.steps) {
      if (item.after.some((id) => set.has(id))) set.add(item.id);
    }
    return [...set];
  }
  amend({ id, rev, scope = "step", text, kind, after }) {
    const next = structuredClone(this);
    check(scope === "step" || scope === "term", "未知修订类别");
    const list = scope === "term" ? next.terms : next.steps;
    const row = check(
      list.find((x) => x.id === id),
      "找不到修订项",
    );
    check(row.rev === rev, "原文另有改动");
    let prior = JSON.stringify(row);
    if (text !== undefined) row.text = clean(text);
    if (scope === "step") {
      if (kind !== undefined) row.kind = kind;
      if (after !== undefined) row.after = after;
    }
    check(JSON.stringify(row) !== prior, "没有改动");
    row.rev++;
    next.version++;
    return new Card(next);
  }
  basis(id) {
    const row = this.get(id);
    return {
      step: row.rev,
      words: [...new Set(row.terms)].map((key) => [key, this.term(key).rev]),
    };
  }
}
