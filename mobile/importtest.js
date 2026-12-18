/**
 * 导入回归测试（开发用）：在手机尺寸窗口里模拟"选文件 → change → 导入"，
 * 不使用系统文件选择器，直接构造 File 塞进 input，验证前端导入链路。
 * 运行：env -u ELECTRON_RUN_AS_NODE electron mobile/importtest.js
 */
const { app, BrowserWindow } = require("electron");
const path = require("path");
const fs = require("fs");

const wait = ms => new Promise(r => setTimeout(r, ms));

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 412, height: 892, useContentSize: true, show: false,
    webPreferences: { contextIsolation: false, nodeIntegration: false }
  });
  const js = code => win.webContents.executeJavaScript(code, true);
  const www = process.env.WWW_DIR || path.join(__dirname, "www");
  const url = "file://" + path.join(www, "index.html").replace(/\\/g, "/");

  await win.loadURL(url);
  await wait(400);
  await js(`localStorage.clear(); 1`);
  await win.loadURL(url);
  await wait(600);
  await js(`window.alert = function (m) { (window.__alerts = window.__alerts || []).push(String(m)); }; 1`);

  const cases = [
    { name: "示例题库.json", file: path.join(__dirname, "..", "samples", "示例题库.json") },
    { name: "没有扩展名的题库", file: path.join(__dirname, "..", "samples", "示例题库.json") }
  ];

  for (const c of cases) {
    const b64 = fs.readFileSync(c.file).toString("base64");
    const res = await js(`(async () => {
      window.__alerts = [];
      const bin = atob(${JSON.stringify(b64)});
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      const file = new File([u8], ${JSON.stringify(c.name)}, { type: "application/json" });
      const dt = new DataTransfer();
      dt.items.add(file);
      const inp = document.querySelector("#filePick");
      inp.files = dt.files;
      inp.dispatchEvent(new Event("change", { bubbles: true }));
      await new Promise(r => setTimeout(r, 1200));
      const st = (function(){ try { return JSON.parse(localStorage.getItem("banks.v1") || "[]"); } catch (e) { return []; } })();
      return {
        banks: BANKS.map(b => b.title + "(" + b.questions.length + ")"),
        stored: st.map(b => b.title + "(" + (b.questions || []).length + ")"),
        alerts: window.__alerts,
        msg: (document.querySelector("#msgBanks") || {}).textContent || "",
        inputReset: document.querySelector("#filePick").value === ""
      };
    })()`);
    console.log(c.name, "=>", JSON.stringify(res));
  }
  process.exit(0);
}).catch(e => {
  console.error("[importtest] fail", e);
  process.exit(1);
});
