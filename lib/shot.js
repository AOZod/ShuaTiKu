/**
 * 仅开发期使用的界面快照工具：设置环境变量 SHOT_DIR 后启动，会自动遍历界面截图并退出。
 * 打包产物不包含本文件的调用入口（仅当 SHOT_DIR 存在时加载）。
 */
const fs = require("fs");
const path = require("path");

module.exports = async function shot(win, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const snap = async name => {
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(dir, name), img.toPNG());
    console.log("[shot]", name);
  };
  const run = js => win.webContents.executeJavaScript(js, true);

  await wait(1200);
  await snap("01-home.png");

  await run(`document.querySelector("#btnSettings").click()`);
  await wait(400); await snap("02-settings-general.png");

  await run(`document.querySelector('#setTabs button[data-pane="folder"]').click()`);
  await wait(300); await snap("03-settings-folder.png");

  await run(`document.querySelector('#setTabs button[data-pane="keys"]').click()`);
  await wait(300); await snap("04-settings-keys.png");

  await run(`document.querySelector("#btnBackHome").click()`);
  await wait(400); await snap("05-home-again.png");

  await run(`document.querySelector("#btnStart").click()`);
  await wait(600); await snap("06-quiz.png");

  await run(`document.querySelector("#btnMain").click()`);
  await wait(500); await snap("07-answer.png");

  await run(`document.querySelector("#btnSelfOk").click()`);
  await wait(300); await snap("08-self-ok.png");

  await run(`document.querySelector("#btnSelfBad").click()`);
  await wait(300); await snap("09-self-bad.png");

  console.log("[shot] done");
  process.exit(0);
};
