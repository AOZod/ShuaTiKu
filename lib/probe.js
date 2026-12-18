/**
 * 开发期诊断：检查答题框（textarea）是否可聚焦、可输入。
 */
module.exports = async function probe(win, app) {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const run = js => win.webContents.executeJavaScript(js, true);
  const log = (...a) => console.log("[probe]", ...a);

  await wait(1400);

  await run(`document.querySelector("#btnStart").click()`);
  await wait(300);

  // 跳到第一道主观题
  const info = await run(`(() => {
    let guard = 0;
    while (!["fill","essay"].includes(ses.list[ses.idx].t) && guard++ < 60) { ses.idx++; renderQuestion(); }
    const el = document.querySelector("#qInput");
    const cs = getComputedStyle(el);
    return {
      type: ses.list[ses.idx].t,
      display: el.style.display,
      computedDisplay: cs.display,
      visibility: cs.visibility,
      pointerEvents: cs.pointerEvents,
      readOnly: el.readOnly,
      disabled: el.disabled,
      rect: (r => ({w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top)}))(el.getBoundingClientRect()),
      activeBefore: document.activeElement.tagName
    };
  })()`);
  log("输入框状态：", JSON.stringify(info));

  // 点击 + 聚焦
  const afterClick = await run(`(() => {
    const el = document.querySelector("#qInput");
    el.focus();
    el.click();
    return { active: document.activeElement.id || document.activeElement.tagName };
  })()`);
  log("点击后焦点：", JSON.stringify(afterClick));

  // 发送字符
  win.webContents.sendInputEvent({ type: "char", keyCode: "a" });
  await wait(120);
  win.webContents.sendInputEvent({ type: "char", keyCode: "b" });
  await wait(120);
  log("输入 ab 后 value：", JSON.stringify(await run(`document.querySelector("#qInput").value`)));

  // 检查是否有元素遮挡
  const hit = await run(`(() => {
    const el = document.querySelector("#qInput");
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width/2, r.top + r.height/2);
    return { top: top ? (top.id || top.className || top.tagName) : null, isSelf: top === el };
  })()`);
  log("中心点命中元素：", JSON.stringify(hit));

  await wait(200);
  app.quit();
};
