/**
 * 开发期功能自检：快捷键改绑 / ESC 清空 / 空格看答案 / 托盘关闭。设置 SMOKE=1 后启动。
 */
module.exports = async function smoke(win, app, ctx) {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const run = js => win.webContents.executeJavaScript(js, true);
  const key = (keyCode) => {
    win.webContents.sendInputEvent({ type: "keyDown", keyCode });
    win.webContents.sendInputEvent({ type: "keyUp", keyCode });
  };
  const log = (...a) => console.log("[smoke]", ...a);
  const firstKeyText = () => run(`document.querySelector('#keyTable .krow .kkeys').textContent.trim()`);

  await wait(1300);

  await run(`document.querySelector("#btnSettings").click()`);
  await wait(300);
  await run(`document.querySelector('#setTabs button[data-pane="keys"]').click()`);
  await wait(200);
  await run(`document.querySelectorAll("#keyTable .kbtn")[0].click()`);
  await wait(150);
  key("F2");
  await wait(600);
  log("改绑 F2 后显示：", JSON.stringify(await firstKeyText()));

  await run(`document.querySelectorAll("#keyTable .kbtn")[0].click()`);
  await wait(150);
  key("Escape");
  await wait(600);
  log("按 ESC 后显示：", JSON.stringify(await firstKeyText()));

  await run(`document.querySelectorAll("#keyTable .kbtn")[0].click()`);
  await wait(150);
  key("Enter");
  await wait(600);
  log("重新绑定后显示：", JSON.stringify(await firstKeyText()));

  await run(`document.querySelector("#btnBackHome").click()`);
  await wait(400);
  await run(`document.querySelector("#btnStart").click()`);
  await wait(700);
  key("Space");
  await wait(500);
  log("Space 显示参考答案：", await run(`document.querySelector("#qRefWrap").style.display`));
  log("顶栏隐藏：", await run(`document.querySelector("#topActions").style.display`));

  // 6. 题库格式复制到剪贴板
  await run(`document.querySelector("#btnQuit").click()`);
  await wait(300);
  await run(`(()=>{ window.confirm=()=>true; document.querySelector("#btnQuit")?.click(); })()`);
  await wait(300);
  await run(`document.querySelector("#btnFormat").click()`);
  await wait(500);
  log("剪贴板前 24 字：", JSON.stringify(ctx.clipboardText().slice(0, 24)));

  ctx.setCloseTray();
  win.close();
  await wait(600);
  log("关闭动作=tray 时：visible =", win.isVisible(), "destroyed =", win.isDestroyed());
  win.show();
  ctx.setCloseQuit();

  console.log("[smoke] done");
  app.exit(0);
};
