/**
 * 开发期诊断：自评改判 / 计数一致性 / 回看还原 / 输入框自动聚焦。
 */
const fs = require("fs");
const os = require("os");
const pathMod = require("path");
// 固定落到临时目录，避免环境变量在便携版中丢失
const LOG = process.env.PROBE_LOG || pathMod.join(os.tmpdir(), "shuatiku_probe.log");

module.exports = async function probe2(win, app) {
  try { fs.writeFileSync(LOG, "start\n"); } catch (e) {}
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const run = js => win.webContents.executeJavaScript(js, true);
  const log = (...a) => {
    const line = a.map(x => (typeof x === "string" ? x : JSON.stringify(x))).join(" ");
    console.log("[probe]", line);
    if (LOG) { try { fs.appendFileSync(LOG, line + "\n"); } catch (e) {} }
  };
  const snap = () => run(`(() => ({
    right: ses.right, wrong: ses.wrong,
    uiRight: document.querySelector("#qRight").textContent,
    uiWrong: document.querySelector("#qWrong").textContent,
    self: document.querySelector("#qSelf").style.display,
    ok: document.querySelector("#btnSelfOk").classList.contains("picked"),
    bad: document.querySelector("#btnSelfBad").classList.contains("picked"),
    main: document.querySelector("#btnMain").textContent,
    mainDisabled: document.querySelector("#btnMain").disabled,
    okBg: getComputedStyle(document.querySelector("#btnSelfOk")).backgroundColor,
    badBg: getComputedStyle(document.querySelector("#btnSelfBad")).backgroundColor,
    gradeMark: ses.marks[ses.idx],
    active: document.activeElement.id
  }))()`);

  await wait(1400);
  await run(`document.querySelector("#btnStart").click()`);
  await wait(300);

  // 定位到第一道主观题
  await run(`(() => { let g=0; while(!["fill","essay"].includes(ses.list[ses.idx].t) && g++<60){ ses.idx++; renderQuestion(); } })()`);
  await wait(200);
  log("主观题自动聚焦 ->", JSON.stringify(await snap()));

  // 输入内容
  win.webContents.sendInputEvent({ type: "char", keyCode: "答" });
  await wait(100);
  log("输入后 value =", JSON.stringify(await run(`document.querySelector("#qInput").value`)));

  await run(`reveal()`);
  await wait(150);
  log("显示答案 ->", JSON.stringify(await snap()));

  await run(`document.querySelector("#btnSelfOk").click()`);
  await wait(150);
  log("判对 ->", JSON.stringify(await snap()));

  await run(`document.querySelector("#btnSelfOk").click()`);
  await wait(150);
  log("重复判对（不应累加）->", JSON.stringify(await snap()));

  await run(`document.querySelector("#btnSelfBad").click()`);
  await wait(150);
  log("改判错 ->", JSON.stringify(await snap()));

  await run(`document.querySelector("#btnSelfOk").click()`);
  await wait(150);
  log("再改回对 ->", JSON.stringify(await snap()));

  // 下一题再回来，检查还原
  await run(`next()`);
  await wait(200);
  await run(`prev()`);
  await wait(200);
  log("回看已判定题 ->", JSON.stringify(await snap()));
  log("回看时答案区可见 =", await run(`document.querySelector("#qRefWrap").style.display`));
  log("回看时文本保留 =", JSON.stringify(await run(`document.querySelector("#qInput").value`)));

  // 直接点下一题，计数不应被改成错
  await run(`document.querySelector("#btnMain").click()`);
  await wait(200);
  log("回看后前进 ->", JSON.stringify(await snap()));

  // 客观题：判错再改判对
  await run(`(() => { let g=0; while(!["single","multi"].includes(ses.list[ses.idx].t) && g++<60){ ses.idx++; renderQuestion(); } })()`);
  await wait(200);
  const qa = await run(`(() => { const q=ses.list[ses.idx]; return {a:q.a, wrong:[0].filter(i=>!q.a.includes(i))[0], type:q.t}; })()`);
  log("当前客观题 =", JSON.stringify(qa), "选项数 =", await run(`ses.list[ses.idx].o.length`));
  if (qa.type === "single" && qa.wrong !== undefined) {
    await run(`judge([${qa.wrong}])`);
    await wait(150);
    log("客观题判错 ->", JSON.stringify(await snap()));
    await run(`judge([${qa.a[0]}])`);
    await wait(150);
    log("客观题改判对 ->", JSON.stringify(await snap()));
  }

  // 键盘：已判定后 Enter 应进入下一题
  const before = await run(`ses.idx`);
  win.webContents.sendInputEvent({ type: "keyDown", keyCode: "Return" });
  win.webContents.sendInputEvent({ type: "keyUp", keyCode: "Return" });
  await wait(300);
  log("已判定后按 Enter：idx", before, "->", await run(`ses.idx`));

  await wait(300);
  app.quit();
};
