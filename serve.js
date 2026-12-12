import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
export function serve(observe) {
  const files = JSON.parse(readFileSync("dist/files.json"));
  return createServer((req, res) => {
    let key = req.url === "/" ? "/author/index.html" : req.url;
    if (req.method !== "GET" || !Object.hasOwn(files, key)) {
      res.writeHead(404);
      return res.end("无此页面");
    }
    let { digest, type, size } = files[key];
    observe?.(key, size);
    res.writeHead(200, {
      "Content-Type": type + "; charset=utf-8",
      "Content-Encoding": "br",
      "Content-Length": size,
      "Cache-Control": "no-store",
    });
    res.end(readFileSync("dist/" + digest));
  });
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const port = Number(process.env.PORT || 8165);
  serve().listen(port, "127.0.0.1", () =>
    console.log("工序卡 http://127.0.0.1:" + port),
  );
}
