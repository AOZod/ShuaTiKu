/**
 * 开发期诊断：收藏星标 / 错题本 / 收藏夹查看与编辑 / 题库间独立。
 */
const fs = require("fs");
const os = require("os");
const pathMod = require("path");
const LOG = process.env.PROBE_LOG || pathMod.join(os.tmpdir(), "shuatiku_probe3.log");

module.exports = async function probe3(win, app) {
  try { fs.writeFileSync(LOG, "start\n"); } catch (e) { }
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const run = js => win.webContents.executeJavaScript(js, true);
  const log = (...a) => {
    const line = a.map(x => (typeof x === "string" ? x : JSON.stringify(x))).join(" ");
    console.log("[probe3]", line);
    try { fs.appendFileSync(LOG, line + "\n"); } catch (e) { }
  };

  win.webContents.on("console-message", (e, level, msg) => {
    if (level >= 2) log("CONSOLE-ERR", msg);
  });

  await wait(1500);

  // 备份并清空练习记录，避免影响真实数据
  const backup = await run(`(() => { const o={}; for (let i=0;i<localStorage.length;i++){const k=localStorage.key(i); if(/^qz\\.(wrong|star|note)\\./.test(k)) o[k]=localStorage.getItem(k);} return o; })()`);
  await run(`(() => { const ks=[]; for (let i=0;i<localStorage.length;i++){const k=localStorage.key(i); if(/^qz\\.(wrong|star|note)\\./.test(k)) ks.push(k);} ks.forEach(k=>localStorage.removeItem(k)); renderBanks(); renderSections(); updateHint(); })()`);
  await wait(200);
  log("清空后首页：", await run(`[document.querySelector("#rvHomeWrong").textContent, document.querySelector("#rvHomeStar").textContent].join(" | ")`));

  // 开始练习并收藏第一题
  await run(`document.querySelector("#btnStart").click()`);
  await wait(300);
  const g0 = await run(`document.querySelector("#btnStar").textContent`);
  await run(`document.querySelector("#btnStar").click()`);
  await wait(150);
  log("收藏前/后：", JSON.stringify([g0,
    await run(`document.querySelector("#btnStar").textContent`),
    await run(`document.querySelector("#btnStar").classList.contains("on")`),
    await run(`getComputedStyle(document.querySelector("#btnStar")).color`)]));
  log("收藏无提示残留：", await run(`document.querySelector("#toast").textContent`));

  // 判错一题，进入错题本
  await run(`(() => { let g=0; while(!["single","multi"].includes(ses.list[ses.idx].t) && g++<80){ ses.idx++; renderQuestion(); } })()`);
  await wait(150);
  await run(`(() => { const q=ses.list[ses.idx]; const bad=q.o.map((_,i)=>i).find(i=>!q.a.includes(i)); judge([bad]); })()`);
  await wait(150);
  log("判错后计数：", JSON.stringify(await run(`({right:ses.right,wrong:ses.wrong})`)));
  await run(`backHome()`);
  await wait(300);
  log("返回首页：", await run(`[document.querySelector("#rvHomeWrong").textContent, document.querySelector("#rvHomeStar").textContent].join(" | ")`));

  // 打开错题本
  await run(`document.querySelector("#rvGoWrong").click()`);
  await wait(250);
  log("错题本：", JSON.stringify(await run(`({
    shown: document.querySelector("#view-review").style.display,
    title: document.querySelector("#rvTitle").textContent,
    sub: document.querySelector("#rvSub").textContent,
    items: document.querySelectorAll("#rvList .rvitem").length,
    stem: (document.querySelector("#rvList .rvstem")||{}).textContent,
    ans: (document.querySelector("#rvList .rvans")||{}).textContent,
    opts: document.querySelectorAll("#rvList .rvopt.ok").length,
    hint: document.querySelector("#rvHint").textContent
  })`)));

  // 写备注并保存
  await run(`document.querySelector("#rvList .rvfoot button").click()`);
  await wait(200);
  await run(`(() => { const t=document.querySelector(".noteedit textarea"); t.value="这是我自己写的备注"; document.querySelector(".noteedit .btn.primary").click(); })()`);
  await wait(250);
  log("备注保存：", JSON.stringify(await run(`({
    note: (document.querySelector("#rvList .rvnote")||{}).textContent,
    stored: localStorage.getItem("qz.note." + bank().id)
  })`)));

  // 搜索
  await run(`(() => { const s=document.querySelector("#rvSearch"); s.value="不存在的关键词xyz"; s.dispatchEvent(new Event("input")); })()`);
  await wait(250);
  log("搜索无结果：", JSON.stringify(await run(`({
    empty: !!document.querySelector("#rvList .rvempty"),
    practiceDisabled: document.querySelector("#rvPractice").disabled
  })`)));
  await run(`(() => { const s=document.querySelector("#rvSearch"); s.value=""; s.dispatchEvent(new Event("input")); })()`);
  await wait(200);

  // 切到收藏夹，取消收藏后条目应立即消失
  await run(`document.querySelector('#rvTabs button[data-tab="star"]').click()`);
  await wait(250);
  log("收藏夹：", JSON.stringify(await run(`({
    title: document.querySelector("#rvTitle").textContent,
    items: document.querySelectorAll("#rvList .rvitem").length,
    starOn: (document.querySelector("#rvList .star")||{}).textContent
  })`)));
  await run(`document.querySelector("#rvList .star").click()`);
  await wait(300);
  log("取消收藏后：", JSON.stringify(await run(`({
    items: document.querySelectorAll("#rvList .rvitem").length,
    empty: !!document.querySelector("#rvList .rvempty"),
    cntStar: document.querySelector("#rvCntStar").textContent,
    home: document.querySelector("#rvHomeStar").textContent
  })`)));

  // 回错题本移出错题
  await run(`document.querySelector('#rvTabs button[data-tab="wrong"]').click()`);
  await wait(200);
  await run(`document.querySelector("#rvList .rvfoot button:last-child").click()`);
  await wait(250);
  log("移出错题后：", JSON.stringify(await run(`({
    items: document.querySelectorAll("#rvList .rvitem").length,
    empty: !!document.querySelector("#rvList .rvempty"),
    hint: document.querySelector("#rvHint").textContent
  })`)));

  // 从收藏夹列表直接开练（先重新收藏一题）
  await run(`document.querySelector("#btnReviewBack").click()`);
  await wait(250);
  await run(`document.querySelector("#btnStart").click()`);
  await wait(250);
  await run(`document.querySelector("#btnStar").click()`);
  await wait(150);
  await run(`document.querySelector("#btnQuit").click()`);
  await wait(250);
  await run(`(() => { window.confirm = () => true; })()`);
  await run(`document.querySelector("#rvGoStar").click()`);
  await wait(250);
  await run(`document.querySelector("#rvPractice").click()`);
  await wait(400);
  log("从收藏开练：", JSON.stringify(await run(`({
    quiz: document.querySelector("#view-quiz").style.display,
    review: document.querySelector("#view-review").style.display,
    total: ses.list.length,
    mode: ses.mode
  })`)));

  // 题库之间独立
  await run(`backHome()`);
  await wait(200);
  log("独立测试：", JSON.stringify(await run(`(() => {
    const real = bank();
    const starA = document.querySelector("#rvHomeStar").textContent;
    BANKS.push({ ...real, id: "FAKE-BANK", title: "另一个题库" });
    curBankId = "FAKE-BANK"; renderBanks(); renderSections(); updateHint();
    const starB = document.querySelector("#rvHomeStar").textContent;
    curBankId = real.id; BANKS = BANKS.filter(b => b.id !== "FAKE-BANK");
    renderBanks(); renderSections(); updateHint();
    return { starA, starB };
  })()`)));

  // 还原现场
  await run(`(() => { const ks=[]; for (let i=0;i<localStorage.length;i++){const k=localStorage.key(i); if(/^qz\\.(wrong|star|note)\\./.test(k)) ks.push(k);} ks.forEach(k=>localStorage.removeItem(k)); const o=${JSON.stringify(backup)}; Object.keys(o).forEach(k=>localStorage.setItem(k,o[k])); renderBanks(); })()`);
  log("done");
  app.quit();
};
