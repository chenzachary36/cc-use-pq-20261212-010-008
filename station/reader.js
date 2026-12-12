import { check, clean } from "../author/source.js";
import { unpack } from "../parcel/issue.js";
function same(a, b) {
  return a && JSON.stringify(a) === JSON.stringify(b);
}
export class Reader {
  constructor(state = null) {
    this.packet = state?.packet ? structuredClone(state.packet) : null;
    this.receipts = new Map(state?.receipts || []);
    this.history = structuredClone(state?.history || []);
  }
  export() {
    return structuredClone({
      packet: this.packet,
      receipts: [...this.receipts],
      history: this.history,
    });
  }
  preview(next) {
    if (!this.packet)
      return { keep: [], reopen: [], added: next.steps.map((s) => s.id) };
    const prior = this.packet;
    check(
      next.id === prior.id &&
        next.locale === prior.locale &&
        next.source === prior.source,
      "工位卡号或语种不符",
    );
    check(
      next.number > prior.number && next.version >= prior.version,
      "旧版或已接收",
    );
    let keep = [],
      reopen = [],
      added = [];
    let old = new Map(prior.steps.map((row) => [row.id, row]));
    for (let step of next.steps) {
      const previous = old.get(step.id);
      if (!previous) added.push(step.id);
      if (!this.receipts.has(step.id)) continue;
      if (same(previous, step) && step.after.every((id) => keep.includes(id)))
        keep.push(step.id);
      else reopen.push(step.id);
    }
    for (let id of this.receipts.keys())
      if (!next.steps.some((s) => s.id === id)) reopen.push(id);
    return { keep, reopen, added };
  }
  async receive(file, expected) {
    const next = await unpack(file);
    if (this.packet?.number === next.number && same(this.packet, next))
      return { retry: true };
    check((this.packet?.number || 0) === expected, "工位已换版");
    let changes = this.preview(next);
    const records = [];
    for (let id of changes.reopen) {
      records.push(this.receipts.get(id));
      this.receipts.delete(id);
    }
    this.history.push({ event: "接版", number: next.number, records });
    this.packet = next;
    return changes;
  }
  status(id) {
    const row = check(
      this.packet?.steps.find((s) => s.id === id),
      "未知工步",
    );
    const missing = row.after.filter((key) => !this.receipts.has(key));
    return {
      row: structuredClone(row),
      missing,
      receipt: structuredClone(this.receipts.get(id)),
    };
  }
  sign({ id, operator, number, result }) {
    const { row, missing, receipt } = this.status(id);
    check(number === this.packet.number, "工位已换版");
    check(!missing.length, "请先完成 " + missing.join("、"));
    check(!receipt, "已经确认");
    const record = {
      id,
      operator: clean(operator, 40),
      number,
      rev: row.rev,
      seq: row.seq,
      locale: row.locale,
      text: row.text,
    };
    if (row.kind === "verify") record.result = clean(result, 200);
    this.receipts.set(id, record);
    this.history.push({ event: "确认", ...record });
    return structuredClone(record);
  }
  withdraw(id, why) {
    check(this.receipts.has(id), "该步还未办理");
    const reason = clean(why, 200);
    let removed = [];
    for (let step of this.packet.steps) {
      if (step.id === id || step.after.some((k) => removed.includes(k))) {
        removed.push(step.id);
        this.receipts.delete(step.id);
      }
    }
    this.history.push({
      event: "退回",
      id,
      reason,
      number: this.packet.number,
      removed,
    });
    return removed;
  }
  summary() {
    let signed = [],
      waiting = [],
      available = [];
    for (let s of this.packet?.steps || []) {
      if (this.receipts.has(s.id)) signed.push(s.id);
      else if (s.after.some((key) => !this.receipts.has(key))) waiting.push(s.id);
      else available.push(s.id);
    }
    return {
      signed,
      waiting,
      available,
      complete: !!this.packet && !waiting.length && !available.length,
    };
  }
}
