/**
 * 移动端界面预览（仅开发用）：用 Electron 以手机尺寸渲染 www/index.html 并截图。
 * 运行：env -u ELECTRON_RUN_AS_NODE SHOT_M=<目录> electron mobile/preview.js
 */
const { app, BrowserWindow } = require("electron");
const path = require("path");
const fs = require("fs");
const os = require("os");

const SHOT = process.env.SHOT_M || path.join(os.tmpdir(), "mshots");
const wait = ms => new Promise(r => setTimeout(r, ms));

app.whenReady().then(async () => {
  fs.mkdirSync(SHOT, { recursive: true });
  const win = new BrowserWindow({
    width: 412, height: 892, useContentSize: true, show: true,
    webPreferences: { contextIsolation: false, nodeIntegration: false }
  });
  const www = path.join(__dirname, "www");
  const js = code => win.webContents.executeJavaScript(code, true);
  const log = (...a) => console.log("[preview]", ...a);

  async function snap(name) {
    await wait(420);
    win.webContents.invalidate();
    await wait(200);
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(SHOT, name + ".png"), img.toPNG());
    const state = await js(`(function(){
      var v=["view-home","view-quiz","view-result","view-settings","view-review"];
      var shown=v.filter(function(id){var e=document.getElementById(id);return e&&e.style.display!=="none";});
      return shown.join(",")+" | idx="+(document.getElementById("qIndex")||{}).textContent;
    })()`);
    log("snap", name, "|", state);
  }

  // 首次进入：空题库状态
  await win.loadFile(path.join(www, "index.html"));
  await wait(600);
  await snap("01-empty");

  // 注入示例题库
  const bank = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "samples", "示例题库.json"), "utf8"));
  const payload = JSON.stringify([{ id: "demo", title: bank.title, questions: bank.questions }]);
  await js(`localStorage.setItem("banks.v1", ${JSON.stringify(payload)}); localStorage.removeItem("cur.bank.v1"); 1`);
  await win.loadFile(path.join(www, "index.html"));
  await wait(600);
  await snap("02-home");

  // 开始练习
  log("start disabled?", await js(`document.querySelector("#btnStart").disabled`));
  await js(`document.querySelector("#btnStart").click(); 1`);
  await wait(400);
  log("after start:", await js(`document.querySelector("#view-quiz").style.display + " | " + document.querySelector("#qType").textContent + " | " + document.querySelector("#qIndex").textContent`));
  await snap("03-quiz");
  await js(`document.querySelector("#btnStar").click(); 1`);
  await wait(250);
  log("star:", await js(`document.querySelector("#btnStar").textContent`));

  // 客观题先选项，主观题直接看答案
  const isObj = await js(`document.querySelectorAll("#qOpts .opt").length > 0`);
  if (isObj) {
    await js(`document.querySelector("#qOpts .opt").click(); 1`);
    await wait(200);
    await snap("04-picked");
  } else {
    await js(`document.querySelector("#qInput").value = "电荷经 RC 回路泄漏，静态力下无法保持"; 1`);
  }
  await js(`document.querySelector("#btnMain").click(); 1`);
  await wait(300);
  log("self visible?", await js(`document.querySelector("#qSelf").style.display`));
  await snap("05-answer");

  await js(`document.querySelector("#btnSelfOk").click(); 1`);
  await snap("06-self-ok");
  await js(`document.querySelector("#btnSelfBad").click(); 1`);
  await snap("07-self-bad");
  log("counts", await js(`document.querySelector("#qRight").textContent + "/" + document.querySelector("#qWrong").textContent`));

  await js(`clearInterval(ses.timer); backHome(); 1`);
  await wait(300);
  await snap("07b-home-rv");
  await js(`document.querySelector("#rvGoWrong").click(); 1`);
  await snap("07c-review-wrong");
  await js(`document.querySelector("#rvList .rvfoot button").click(); 1`);
  await snap("07d-review-note");
  await js(`document.querySelector("#btnReviewBack").click(); 1`);
  await wait(250);
  await js(`document.querySelector("#rvGoStar").click(); 1`);
  await snap("07e-review-star");
  await js(`document.querySelector("#btnReviewBack").click(); 1`);
  await wait(250);

  // 走完全程到结果页
  for (let i = 0; i < 60; i++) {
    const done = await js(`document.querySelector("#view-result").style.display !== "none"`);
    if (done) break;
    const isObj2 = await js(`document.querySelectorAll("#qOpts .opt").length > 0`);
    if (isObj2) await js(`document.querySelector("#qOpts .opt").click(); 1`);
    await js(`document.querySelector("#btnMain").click(); 1`);
    await wait(90);
    const needSelf = await js(`document.querySelector("#qSelf").style.display === "flex" && !document.querySelector("#btnSelfOk").classList.contains("picked") && !document.querySelector("#btnSelfBad").classList.contains("picked")`);
    if (needSelf) await js(`document.querySelector("#btnSelfOk").click(); 1`);
    await js(`document.querySelector("#btnMain").click(); 1`);
    await wait(90);
  }
  await snap("08-result");
  log("result rate", await js(`document.querySelector("#rRate").textContent + " total " + document.querySelector("#rTotal").textContent`));

  // 设置页
  await js(`document.querySelector("#btnHome").click(); 1`);
  await wait(300);
  await js(`document.querySelector("#btnSettings").click(); 1`);
  await snap("09-settings-banks");
  await js(`document.querySelector('#setTabs button[data-pane="about"]').click(); 1`);
  await snap("10-settings-about");
  await js(`document.querySelector("#btnFormat").click(); 1`);
  await snap("11-format-sheet");
  log("format len", await js(`document.querySelector("#fmtText").textContent.length`));

  log("done");
  process.exit(0);
}).catch(e => {
  console.error("[preview] fail", e);
  process.exit(1);
});
