import { mkdirSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import { brotliCompressSync } from "node:zlib";
import { createHash } from "node:crypto";
import { sample } from "./author/sample.js";
import { assemble } from "./parcel/issue.js";
const files = ["offline.js"];
for (let folder of ["author", "parcel", "common", "station"]) {
  for (let file of readdirSync(folder)) {
    if (file.endsWith(".test.js")) continue;
    if (/\.(html|css|js)$/.test(file)) files.push(folder + "/" + file);
  }
}
if (!assemble(sample(), "pt", 1).packet) throw Error("样本资料不齐");
const table = {};
mkdirSync("dist", { recursive: true });
for (let file of files) {
  let raw = readFileSync(file);
  for (let [, href] of raw
    .toString()
    .matchAll(/["'](\.{1,2}\/[^"']+\.js)["']/g)) {
    let target = new URL(href, "http://localhost/" + file).pathname.slice(1);
    if (!files.includes(target)) throw Error("缺少 " + target);
  }
  let compressed = brotliCompressSync(raw);
  let digest = createHash("sha256").update(raw).digest("hex");
  const type = file.endsWith(".js")
    ? "text/javascript"
    : file.endsWith(".css")
      ? "text/css"
      : "text/html";
  table["/" + file] = { digest, type, size: compressed.length };
  writeFileSync("dist/" + digest, compressed);
}
writeFileSync("dist/files.json", JSON.stringify(table));
console.table(
  Object.entries(table).map(([path, row]) => ({ path, br: row.size })),
);
