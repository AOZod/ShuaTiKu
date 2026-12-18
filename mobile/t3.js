const { app, BrowserWindow } = require("electron");
const path = require("path");
const wait = ms => new Promise(r => setTimeout(r, ms));

const PAGE = `(async () => {
  try {
    window.__alerts = [];
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array([0xde, 0xad, 0xbe, 0xef, 0x00, 0x01])], "坏文件.bin"));
    dt.items.add(new File(["题库标题\\n1. 题干：测试题\\n答案：测试"], "第二个题库.txt"));
    const inp = document.querySelector("#filePick");
    inp.files = dt.files;
    inp.dispatchEvent(new Event("change", { bubbles: true }));
    await new Promise(r => setTimeout(r, 1200));
    return {
      banks: BANKS.map(b => b.title + "(" + b.questions.length + ")"),
      alerts: window.__alerts,
      msg: (document.querySelector("#msgBanks") || {}).textContent || ""
    };
  } catch (e) { return { error: String((e && e.stack) || e) }; }
})()`;

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 412, height: 892, show: false, webPreferences: { contextIsolation: false } });
  const js = c => win.webContents.executeJavaScript(c, true);
  const url = "file://" + path.join(__dirname, "www/index.html").replace(/\\/g, "/");
  await win.loadURL(url); await wait(300);
  await js("localStorage.clear(); 1");
  await win.loadURL(url); await wait(600);
  await js("window.alert = function (m) { (window.__alerts = window.__alerts || []).push(String(m)); }; 1");
  const r = await js(PAGE);
  console.log("RESULT " + JSON.stringify(r, null, 2));
  process.exit(0);
}).catch(e => { console.error("FAIL", (e && e.stack) || e); process.exit(1); });
