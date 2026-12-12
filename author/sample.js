import { Card } from "./source.js";
import { Desk } from "./languages.js";
export function initial() {
  let terms = [
    { id: "BASE", text: "底板", rev: 1 },
    { id: "TRAY", text: "料盘", rev: 1 },
  ];
  let steps = [];
  const add = (id, kind, text, after) =>
    steps.push({ id, kind, text, rev: 1, after });
  add("INTRO", "hint", "按工位领取{TRAY}。", []);
  add("A", "work", "对齐{BASE}的定位线。", []);
  add("B", "work", "查看{TRAY}标签。", []);
  add("C", "verify", "核实{BASE}和{TRAY}的配对编号。", ["A", "B"]);
  for (let i = 1; i <= 48; i++) {
    add("T" + i, "hint", "样件 " + i + " 的颜色标注在外盒。", []);
    add("P" + i, "work", "将样件 " + i + " 放入{TRAY}的对应位置。", ["C"]);
    add("V" + i, "verify", "核对样件 " + i + " 位置。", ["P" + i]);
  }
  return new Card({
    name: "展示架配套核对",
    id: "SHELF",
    locale: "zh",
    version: 1,
    steps,
    terms,
  });
}
export function sample() {
  let desk = new Desk(initial());
  function prepare(kind, id, text) {
    let r = desk.propose({ kind, id, text, locale: "pt", author: "林工" });
    desk.approve(r.seq, "安娜");
  }
  prepare("term", "TRAY", "bandeja");
  prepare("term", "BASE", "base");
  prepare("step", "A", "Alinhe a linha da {BASE}.");
  prepare("step", "B", "Confira a etiqueta da {TRAY}.");
  prepare("step", "C", "Confira os números da {BASE} e da {TRAY}.");
  for (let i = 1; i <= 48; i++) {
    prepare("step", "P" + i, "Coloque a amostra " + i + " na posição da {TRAY}.");
    prepare("step", "V" + i, "Verifique a posição da amostra " + i + ".");
  }
  return desk;
}
