const { app, BrowserWindow } = require("electron"), http = require("http"), fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", ".."), type = { ".js": "text/javascript", ".mjs": "text/javascript", ".html": "text/html", ".wasm": "application/wasm", ".json": "application/json" };
app.on("window-all-closed", () => {});
app.whenReady().then(async () => {
  const s = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404), r.end(); r.writeHead(200, { "content-type": type[path.extname(f)] || "application/octet-stream", "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "credentialless" }); fs.createReadStream(f).pipe(r); }).listen(0, "127.0.0.1");
  await new Promise((r) => s.once("listening", r));
  for (const [v, t] of [["q8", 2], ["q8", 1], ["int8", 2], ["uint8", 2], ["q4+q8", 2], ["q8+q4", 2], ["fp32+q8", 2], ["q8+fp32", 2], ["q4", 2], ["fp32", 2]]) {
    const w = new BrowserWindow({ show: false });
    try {
      await w.loadURL(`http://127.0.0.1:${s.address().port}/tools/diag/index.html?v=${encodeURIComponent(v)}&t=${t}`);
      const r = await w.webContents.executeJavaScript("new Promise((ok) => { const i = setInterval(() => window.ready && (clearInterval(i), ok(window.go())), 100); })");
      console.log(`RESULT ${process.arch} ${v} threads ${t}: right ${r.out.filter((x) => /^(ada|aida),? what time is it/i.test(x)).length}/${r.out.length}, ${r.ms} ms each | ${[...new Set(r.out)].join(" | ")}`);
    } catch (e) { console.log(`RESULT ${process.arch} ${v} failed ${String(e).slice(0, 200)}`); }
    w.destroy();
  }
  console.log("ALLDONE"); app.quit();
});
