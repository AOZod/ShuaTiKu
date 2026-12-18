/* ===================== 基础 ===================== */
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const TYPE_NAME = { fill: "填空题", single: "单选题", multi: "多选题", essay: "简答题" };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const K = {
  banks: "banks.v1",
  cur: "cur.bank.v1",
  wrong: id => "wrong." + id,
  star: id => "star." + id,
  note: id => "note." + id,
  streak: id => "wstreak." + id,   // 错题连对计数
  hist: "practice.history.v1"      // 答题记录（全局，按次追加）
};
const WRONG_MASTER_N = 3;          // 连续答对多少次后移出错题本
const MODE_NAME = { order: "顺序练习", random: "随机测试", wrong: "错题重做", star: "收藏重做" };

const db = {
  get(k, d) {
    const s = Platform.get(k);
    if (s === null || s === undefined || s === "") return d;
    try { return JSON.parse(s); } catch (e) { return d; }
  },
  set(k, v) { Platform.set(k, JSON.stringify(v)); },
  del(k) { Platform.del(k); }
};

let BANKS = [];
let curBankId = null;
let cfg = { mode: "order", sections: new Set(), count: 0 };
let ses = null;
let answered = false;
let lastN = 10;

const bank = () => BANKS.find(b => b.id === curBankId) || BANKS[0] || null;
const sectionsOf = b => [...new Set(b.questions.map(q => q.s))];
const indexId = (b, q) => b.id + "#" + b.questions.indexOf(q);
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[a[i], a[j]] = [a[j], a[i]]; } return a; };

function prep(list) {
  return (list || []).map(b => ({
    ...b,
    questions: (b.questions || []).map(q => ({ ...q, s: q.s || TYPE_NAME[q.t] }))
  }));
}

/* ===================== 收藏 / 错题 数据（按题库独立） ===================== */
const KEY_WRONG = "wrong", KEY_STAR = "star";

function bucket(kind, id) {
  const bid = id || (bank() ? bank().id : null);
  if (!bid) return [];
  return db.get(kind === KEY_STAR ? K.star(bid) : K.wrong(bid), []);
}
function setBucket(kind, id, arr) {
  db.set(kind === KEY_STAR ? K.star(id) : K.wrong(id), arr);
}
const qKey = q => { const b = bank(); return b ? indexId(b, q) : null; };
function isStarred(q) { const k = qKey(q); return !!k && bucket(KEY_STAR).includes(k); }

function paintStar(btn, on) {
  if (!btn) return;
  btn.textContent = on ? "★" : "☆";
  btn.classList.toggle("on", on);
  btn.title = on ? "取消收藏" : "收藏本题";
}

/* 切换收藏，返回切换后的状态（true = 已收藏） */
function toggleStar(q) {
  const b = bank(); if (!b) return false;
  const key = indexId(b, q);
  const arr = bucket(KEY_STAR);
  const i = arr.indexOf(key);
  if (i >= 0) arr.splice(i, 1); else arr.push(key);
  setBucket(KEY_STAR, b.id, arr);
  return i < 0;
}
function removeFromWrong(q) {
  const b = bank(); if (!b) return;
  const key = indexId(b, q);
  setBucket(KEY_WRONG, b.id, bucket(KEY_WRONG).filter(x => x !== key));
  clearStreak(b.id, key);
}

/* ===================== 错题连对计数 ===================== */
/* 错题在错题本中的连对次数：连续答对 WRONG_MASTER_N 次即移出错题本；答错清零 */
function streakMap(bid) { return db.get(K.streak(bid), {}); }
function clearStreak(bid, key) {
  const m = streakMap(bid);
  if (m[key] === undefined) return;
  delete m[key];
  db.set(K.streak(bid), m);
}
function clearAllStreak(bid) { db.del(K.streak(bid)); }

/** 单题判定结果落到错题本：答错入本并清零，答对累加连对次数 */
function applyResult(q, ok) {
  const bid = (ses && ses.bankId) || (bank() ? bank().id : null);
  const b = bid ? BANKS.find(x => x.id === bid) : null;
  if (!b) return;
  const key = b.id + "#" + b.questions.indexOf(q);
  const w = bucket(KEY_WRONG, b.id);
  const inWrong = w.includes(key);
  const m = streakMap(b.id);

  if (ok) {
    if (!inWrong) return;
    const n = Number(m[key] || 0) + 1;
    if (n >= WRONG_MASTER_N) {
      setBucket(KEY_WRONG, b.id, w.filter(x => x !== key));
      delete m[key];
      db.set(K.streak(b.id), m);
      toast(`连对 ${WRONG_MASTER_N} 次，已移出错题本`);
    } else {
      m[key] = n;
      db.set(K.streak(b.id), m);
    }
  } else {
    if (!inWrong) { w.push(key); setBucket(KEY_WRONG, b.id, w); }
    m[key] = 0;
    db.set(K.streak(b.id), m);
  }
}

/* ===================== 启动 ===================== */
/* 注意：必须在文件末尾调用。同步在顶部执行会撞上后面 const 声明的暂时性死区。 */
function boot() {
  BANKS = prep(db.get(K.banks, []));
  const saved = db.get(K.cur, null);
  curBankId = (BANKS.find(b => b.id === saved) ? saved : (BANKS[0] ? BANKS[0].id : null));
  $("#aboutLine").textContent = `刷题库 ${Platform.version()} · 安卓版`;
  renderBanks();
  renderSections();
  updateHint();
  setView("home");
}

/* ===================== 提示 ===================== */
let toastTimer = null;
function toast(text) {
  const t = $("#toast");
  t.textContent = text;
  t.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("on"), 2400);
}

function setView(v) {
  document.body.dataset.view = v;
  Platform.setView(v);
}

/* ===================== 题库列表 ===================== */
function saveBanks() { db.set(K.banks, BANKS); }

function renderBanks() {
  const strip = $("#bankStrip");
  strip.innerHTML = "";
  const has = BANKS.length > 0;
  $("#emptyState").style.display = has ? "none" : "block";
  $("#practiceSection").style.display = has ? "block" : "none";
  refreshReviewCounts();
  if (!has) { renderManage(); return; }

  BANKS.forEach(b => {
    const el = document.createElement("div");
    el.className = "bankchip" + (b.id === curBankId ? " on" : "");
    const secs = sectionsOf(b).length;
    el.innerHTML = `<div class="bn">${esc(b.title)}</div><div class="bm">${b.questions.length} 题 · ${secs} 类</div>`;
    el.onclick = () => {
      curBankId = b.id;
      db.set(K.cur, curBankId);
      renderBanks(); renderSections(); updateHint();
    };
    strip.appendChild(el);
  });
  renderManage();
}

function renderManage() {
  const box = $("#manageList");
  box.innerHTML = "";
  if (!BANKS.length) {
    box.innerHTML = `<p class="muted small" style="margin:6px 0">还没有导入题库。</p>`;
    return;
  }
  BANKS.forEach(b => {
    const row = document.createElement("div");
    row.className = "mgitem";
    row.innerHTML = `<div class="mi"><div class="mn">${esc(b.title)}</div>
      <div class="mm">${b.questions.length} 题 · ${sectionsOf(b).length} 个分类</div></div>`;
    const del = document.createElement("button");
    del.className = "btn ghost sm";
    del.style.color = "var(--bad)";
    del.textContent = "删除";
    del.onclick = () => removeBank(b.id);
    row.appendChild(del);
    box.appendChild(row);
  });
}

function removeBank(id) {
  const b = BANKS.find(x => x.id === id);
  if (!b) return;
  if (!confirm(`删除题库「${b.title}」？\n该题库的错题与收藏记录会一并清除。`)) return;
  BANKS = BANKS.filter(x => x.id !== id);
  db.del(K.wrong(id)); db.del(K.star(id)); db.del(K.streak(id));
  if (curBankId === id) {
    curBankId = BANKS[0] ? BANKS[0].id : null;
    db.set(K.cur, curBankId);
  }
  saveBanks();
  renderBanks(); renderSections(); updateHint();
  $("#msgBanks").className = "msg ok";
  $("#msgBanks").textContent = `已删除「${b.title}」。`;
}

/* ===================== 导入 ===================== */
function upsertBank(b) {
  const exist = BANKS.find(x => x.title === b.title);
  if (exist) {
    exist.questions = b.questions.map(q => ({ ...q, s: q.s || TYPE_NAME[q.t] }));
    db.del(K.wrong(exist.id));
    db.del(K.star(exist.id));
    db.del(K.streak(exist.id));
    return "updated";
  }
  BANKS.push({
    id: "b" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    title: b.title,
    questions: b.questions.map(q => ({ ...q, s: q.s || TYPE_NAME[q.t] })),
    at: Date.now()
  });
  return "added";
}

/** 读取文件字节：旧 WebView 没有 File.arrayBuffer，回退到 FileReader */
function readFileBuffer(file) {
  if (file && typeof file.arrayBuffer === "function") return file.arrayBuffer();
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = () => reject(fr.error || new Error("读取文件失败"));
    fr.readAsArrayBuffer(file);
  });
}

async function importFiles(files) {
  const list = Array.from(files || []);
  if (!list.length) return;
  const okNames = [], bad = [], updated = [];
  for (const f of list) {
    try {
      const buf = await readFileBuffer(f);
      if (!buf || !buf.byteLength) throw new Error("文件是空的，可能没有读取权限");
      const parsed = ParseWeb.parseBuffer(f.name, new Uint8Array(buf));
      if (!parsed.length) throw new Error("未识别出题库");
      parsed.forEach(b => {
        if (!b.questions || !b.questions.length) throw new Error("未识别出题目");
        const r = upsertBank(b);
        if (r === "updated") updated.push(b.title); else okNames.push(b.title);
      });
    } catch (err) {
      bad.push(f.name + "：" + (err && err.message ? err.message : err));
    }
  }
  if (okNames.length || updated.length) {
    saveBanks();
    if (!curBankId && BANKS.length) { curBankId = BANKS[0].id; db.set(K.cur, curBankId); }
    renderBanks(); renderSections(); updateHint();
  }
  if (bad.length) {
    const text = "以下文件导入失败：\n\n" + bad.join("\n");
    // 安卓 WebView 若未接管 alert 会静默丢弃，因此同时写到页面与 Toast 上
    try { alert(text); } catch (e) { /* 忽略 */ }
    toast("导入失败：" + bad[0].replace(/^.*?：/, ""));
    const m = $("#msgBanks");
    if (m) { m.className = "msg bad"; m.textContent = "导入失败：" + bad.join("；"); }
  } else if (okNames.length || updated.length) {
    const parts = [];
    if (okNames.length) parts.push(`新增 ${okNames.length} 个：${okNames.join("、")}`);
    if (updated.length) parts.push(`更新 ${updated.length} 个：${updated.join("、")}（错题记录已重置）`);
    toast(parts.join("；"));
    $("#msgBanks").className = "msg ok";
    $("#msgBanks").textContent = parts.join("；");
  }
}

/**
 * 注意：input.value 一清空，e.target.files 这个 FileList 会被就地清空（是活的集合）。
 * 必须先把文件快照成数组，再清空，否则导入拿到空列表、表现为"选完没反应"。
 * 清空动作放到读取结束之后，避免抢先释放 content:// 句柄导致读取失败。
 */
$("#filePick").addEventListener("change", e => {
  const files = Array.from(e.target.files || []);
  const input = e.target;
  if (!files.length) return;
  importFiles(files).then(() => { input.value = ""; }, () => { input.value = ""; });
});
const pickFiles = () => $("#filePick").click();

$("#btnImport").onclick = pickFiles;
$("#btnImport2").onclick = pickFiles;
$("#btnEmptyImport").onclick = pickFiles;

/* ===================== 题型筛选 ===================== */
const secState = {};

function sectionSet(b) {
  const secs = sectionsOf(b);
  let set = secState[b.id];
  if (!set) { set = new Set(secs); secState[b.id] = set; return set; }
  [...set].forEach(s => { if (!secs.includes(s)) set.delete(s); });
  return set;
}

function renderSections() {
  const row = $("#secRow");
  row.innerHTML = "";
  const b = bank();
  if (!b) { cfg.sections = new Set(); return; }
  const secs = sectionsOf(b);

  const all = document.createElement("button");
  all.type = "button";
  all.className = "chip";
  all.dataset.all = "1";
  all.textContent = "全部";
  all.onclick = () => {
    const cur = secState[b.id] || new Set(secs);
    const isAll = secs.length > 0 && cur.size === secs.length;
    secState[b.id] = isAll ? new Set() : new Set(secs);
    cfg.sections = secState[b.id];
    paintSections(); updateHint();
  };
  row.appendChild(all);

  secs.forEach(s => {
    const n = b.questions.filter(q => q.s === s).length;
    const c = document.createElement("button");
    c.type = "button";
    c.className = "chip";
    c.dataset.sec = s;
    c.innerHTML = `${esc(s)}<span class="cnt">${n}</span>`;
    c.onclick = () => {
      const set = secState[b.id] || new Set(secs);
      if (set.has(s)) set.delete(s); else set.add(s);
      secState[b.id] = set;
      cfg.sections = set;
      paintSections(); updateHint();
    };
    row.appendChild(c);
  });

  cfg.sections = sectionSet(b);
  paintSections();
}

function paintSections() {
  const b = bank();
  if (!b) return;
  const secs = sectionsOf(b);
  const set = secState[b.id] || new Set(secs);
  $$("#secRow .chip").forEach(c => {
    if (c.dataset.all !== undefined) c.classList.toggle("on", secs.length > 0 && set.size === secs.length);
    else c.classList.toggle("on", set.has(c.dataset.sec));
  });
}

/* ===================== 题目池 / 提示 ===================== */
function poolOf() {
  const b = bank();
  if (!b) return [];
  if (cfg.mode === "wrong") {
    const w = db.get(K.wrong(b.id), []);
    return b.questions.filter(q => w.includes(indexId(b, q)));
  }
  if (cfg.mode === "star") {
    const st = db.get(K.star(b.id), []);
    return b.questions.filter(q => st.includes(indexId(b, q)));
  }
  return b.questions.filter(q => cfg.sections.has(q.s));
}

function updateHint() {
  const mode = cfg.mode;
  const needSec = (mode === "order" || mode === "random");
  const n = poolOf().length;
  const take = cfg.count > 0 ? Math.min(cfg.count, n) : n;
  let txt;
  if (needSec && cfg.sections.size === 0) txt = "请至少选择一个题型";
  else if (!n) txt = mode === "wrong" ? "当前题库还没有错题" : (mode === "star" ? "还没有收藏题目" : "没有符合条件的题目");
  else if (cfg.count > 0) txt = `本次将练 ${take} 题（可选 ${n} 题）`;
  else txt = `本次可练 ${n} 题`;

  $("#btnStart").disabled = (needSec && cfg.sections.size === 0) || !n;
  $("#startHint").textContent = bank() ? txt : "";
  paintCount(false);
}

/* ===================== 题量 ===================== */
const clampN = v => Math.max(1, Math.min(999, Math.floor(Number(v) || 0)));

function paintCount(canon) {
  const all = cfg.count === 0;
  $("#cntAll").classList.toggle("on", all);
  $("#numStep").classList.toggle("off", all);
  if (canon) $("#cntInput").value = all ? lastN : cfg.count;
}

function setCount(n, canon) {
  n = Math.max(0, Math.min(999, Math.floor(Number(n) || 0)));
  if (n > 0) lastN = n;
  cfg.count = n;
  paintCount(canon !== false);
  updateHint();
}

$("#cntAll").onclick = () => setCount(0);
$("#cntMinus").onclick = () => setCount(clampN((cfg.count > 0 ? cfg.count : lastN) - 1));
$("#cntPlus").onclick = () => setCount(clampN((cfg.count > 0 ? cfg.count : lastN) + 1));
$("#cntInput").addEventListener("input", e => {
  const raw = e.target.value.replace(/\D/g, "");
  if (raw !== e.target.value) e.target.value = raw;
  if (raw === "") return;
  setCount(clampN(raw), false);
});
$("#cntInput").addEventListener("blur", e => {
  if (!e.target.value) { if (cfg.count === 0) paintCount(true); else setCount(cfg.count); return; }
  setCount(clampN(e.target.value));
});
$("#cntInput").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); e.target.blur(); } });

$("#modeRow").onclick = e => {
  const b = e.target.closest(".chip"); if (!b) return;
  $$("#modeRow .chip").forEach(c => c.classList.remove("on"));
  b.classList.add("on"); cfg.mode = b.dataset.mode; updateHint();
};

/* ===================== 开始练习 ===================== */
$("#btnStart").onclick = startSession;

function startSession(poolArg, tag) {
  const b = bank();
  const fixed = Array.isArray(poolArg);
  let pool = fixed ? poolArg.slice() : poolOf();
  if (!pool.length) { toast("没有符合条件的题目"); return; }
  if (fixed || cfg.mode !== "order") pool = shuffle(pool);
  if (!fixed && cfg.count > 0) pool = pool.slice(0, cfg.count);
  ses = {
    list: pool, idx: 0, marks: {}, picks: {}, texts: {}, right: 0, wrong: 0,
    t0: Date.now(), timer: null, mode: cfg.mode,
    bankId: b ? b.id : null, bankTitle: b ? b.title : "",
    tag: tag || MODE_NAME[cfg.mode] || "练习",
    /* 结算前快照：用于统计本次增减与命中错题本/收藏的数量 */
    baseWrong: new Set(b ? bucket(KEY_WRONG, b.id) : []),
    baseStar: new Set(b ? bucket(KEY_STAR, b.id) : [])
  };
  $("#view-home").style.display = "none";
  $("#view-result").style.display = "none";
  $("#view-review").style.display = "none";
  $("#view-quiz").style.display = "block";
  $("#topActions").style.display = "none";
  ses.timer = setInterval(tick, 1000);
  renderQuestion();
  setView("quiz");
  window.scrollTo(0, 0);
}

function tick() {
  const s = Math.floor((Date.now() - ses.t0) / 1000);
  $("#qTimer").textContent = String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
}

/* ===================== 渲染题目 ===================== */
function renderQuestion() {
  const q = ses.list[ses.idx];
  const mark = ses.marks[ses.idx];
  answered = mark !== undefined;
  $("#qIndex").textContent = `${ses.idx + 1} / ${ses.list.length}`;
  $("#qProg").style.width = (ses.idx / ses.list.length * 100) + "%";
  $("#qRight").textContent = ses.right;
  $("#qWrong").textContent = ses.wrong;
  $("#qType").textContent = TYPE_NAME[q.t] + (q.s && q.s !== TYPE_NAME[q.t] ? " · " + q.s : "");
  $("#qStem").textContent = q.q;

  paintStar($("#btnStar"), isStarred(q));

  const opts = $("#qOpts"); opts.innerHTML = "";
  $("#qInput").style.display = "none";
  $("#qInput").value = "";
  $("#qRefWrap").style.display = "none";
  $("#qSelf").style.display = "none";
  $("#qExplain").style.display = "none";

  const lastOne = ses.idx === ses.list.length - 1;

  if (q.t === "single" || q.t === "multi") {
    q.o.forEach((text, i) => {
      const d = document.createElement("div");
      d.className = "opt"; d.dataset.i = i;
      d.innerHTML = `<span class="k">${String.fromCharCode(65 + i)}</span><span>${esc(text)}</span>`;
      d.onclick = () => onPick(i);
      opts.appendChild(d);
    });
    if (mark !== undefined) paintOpts(q, ses.picks[ses.idx] || []);
    $("#btnMain").textContent = mark !== undefined ? (lastOne ? "查看结果" : "下一题") : "提交答案";
  } else {
    $("#qInput").style.display = "block";
    $("#qInput").value = ses.texts[ses.idx] || "";
    if (mark !== undefined) {
      $("#qRef").innerHTML = "<b>参考答案</b>" + esc(q.a);
      $("#qRefWrap").style.display = "block";
      $("#qSelf").style.display = "flex";
      paintSelf();
      if (q.e) { $("#qExplain").textContent = "解析：" + q.e; $("#qExplain").style.display = "block"; }
      $("#btnMain").textContent = lastOne ? "查看结果" : "下一题";
    } else {
      $("#btnMain").textContent = "显示参考答案";
    }
  }
  $("#btnMain").disabled = false;
  $("#btnPrev").disabled = ses.idx === 0;
  window.scrollTo(0, 0);
}

function paintOpts(q, picked) {
  q.o.forEach((_, i) => {
    const el = $(`.opt[data-i="${i}"]`);
    if (!el) return;
    el.classList.add("locked");
    el.classList.remove("sel");
    el.classList.toggle("ok", q.a.includes(i));
    el.classList.toggle("bad", !q.a.includes(i) && picked.includes(i));
  });
}

function paintSelf() {
  const m = ses.marks[ses.idx];
  $("#btnSelfOk").classList.toggle("picked", m === 1);
  $("#btnSelfBad").classList.toggle("picked", m === 0);
}

function onPick(i) {
  if (answered) return;
  const q = ses.list[ses.idx];
  if (q.t === "single") judge([i]);
  else {
    const el = $(`.opt[data-i="${i}"]`);
    if (el) el.classList.toggle("sel");
  }
}

function judge(picked) {
  const q = ses.list[ses.idx];
  answered = true;
  ses.picks[ses.idx] = picked.slice();
  const ok = picked.length === q.a.length && picked.every(v => q.a.includes(v));
  paintOpts(q, picked);
  countQ(ok);
  if (q.e) { $("#qExplain").textContent = "解析：" + q.e; $("#qExplain").style.display = "block"; }
  $("#btnMain").textContent = ses.idx === ses.list.length - 1 ? "查看结果" : "下一题";
}

function updateCounts() {
  $("#qRight").textContent = ses.right;
  $("#qWrong").textContent = ses.wrong;
}

/* 判定/改判：同一题只保留最后一次结果，计数随之回滚 */
function countQ(ok) {
  const i = ses.idx;
  const cur = ok ? 1 : 0;
  const prev = ses.marks[i];
  if (prev === cur) return;
  if (prev === 1) ses.right--;
  else if (prev === 0) ses.wrong--;
  ses.marks[i] = cur;
  if (cur) ses.right++; else ses.wrong++;
  applyResult(ses.list[i], !!cur);
  updateCounts();
}

function reveal() {
  const q = ses.list[ses.idx];
  ses.texts[ses.idx] = $("#qInput").value;
  $("#qRef").innerHTML = "<b>参考答案</b>" + esc(q.a);
  $("#qRefWrap").style.display = "block";
  $("#qSelf").style.display = "flex";
  paintSelf();
  $("#btnMain").disabled = true;
  $("#btnMain").textContent = ses.idx === ses.list.length - 1 ? "查看结果" : "下一题";
  answered = true;
}

function selfGrade(ok) {
  const q = ses.list[ses.idx];
  if (q && (q.t === "fill" || q.t === "essay")) ses.texts[ses.idx] = $("#qInput").value;
  countQ(ok);
  $("#qSelf").style.display = "flex";    // 常驻，便于点错后改判
  paintSelf();
  $("#btnMain").disabled = false;
  $("#btnMain").textContent = ses.idx === ses.list.length - 1 ? "查看结果" : "下一题";
  $("#qInput").blur();
}

function saveText() {
  const q = ses.list[ses.idx];
  if (q && (q.t === "fill" || q.t === "essay")) ses.texts[ses.idx] = $("#qInput").value;
}

function next() {
  saveText();
  if (ses.marks[ses.idx] === undefined) countQ(false);
  if (ses.idx === ses.list.length - 1) { finish(); return; }
  ses.idx++; renderQuestion();
}
function prev() { saveText(); if (ses.idx > 0) { ses.idx--; renderQuestion(); } }

function finish() {
  clearInterval(ses.timer);
  const endAt = Date.now();
  const durSec = Math.max(0, Math.round((endAt - ses.t0) / 1000));
  const judged = ses.right + ses.wrong;
  const rate = judged ? Math.round(ses.right / judged * 100) : 0;
  $("#rRate").innerHTML = rate + "<small>%</small>";
  $("#rTotal").textContent = ses.list.length;
  $("#rRight").textContent = ses.right;
  $("#rWrong").textContent = ses.wrong;
  $("#rTime").textContent = `用时 ${fmtDur(durSec)} · ${ses.bankTitle || ""}`;
  $("#btnRedoWrong").textContent = ses.wrong ? `练本次错题 (${ses.wrong})` : "本次无错题";
  $("#btnRedoWrong").disabled = ses.wrong === 0;
  saveHistory(buildRecord(endAt, durSec, rate));
  $("#view-quiz").style.display = "none";
  $("#view-result").style.display = "block";
  $("#topActions").style.display = "flex";
  setView("result");
  window.scrollTo(0, 0);
}

/* ===================== 答题记录 ===================== */
function fmtDur(sec) {
  sec = Math.max(0, Math.round(Number(sec) || 0));
  const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
  const mm = String(m).padStart(2, "0"), ss = String(s).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
function fmtDT(ts) {
  const d = new Date(Number(ts) || 0);
  const p = n => String(n).padStart(2, "0");
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function fmtT(ts) {
  const d = new Date(Number(ts) || 0);
  const p = n => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}
/* 同一天只显示一次日期 */
function fmtRange(a, b) {
  const sameDay = new Date(Number(a) || 0).toDateString() === new Date(Number(b) || 0).toDateString();
  return `${fmtDT(a)} → ${sameDay ? fmtT(b) : fmtDT(b)}`;
}

/** 汇总本次练习的结算数据（错题本 / 收藏 以开始答题前的快照为基准） */
function buildRecord(endAt, durSec, rate) {
  const bid = ses.bankId;
  const b = bid ? BANKS.find(x => x.id === bid) : null;
  const baseW = ses.baseWrong || new Set();
  const baseS = ses.baseStar || new Set();
  const endW = new Set(bid ? bucket(KEY_WRONG, bid) : []);
  const endS = new Set(bid ? bucket(KEY_STAR, bid) : []);

  let wrongHit = 0, wrongHitRight = 0, starHit = 0, starHitRight = 0;
  ses.list.forEach((q, i) => {
    if (!b) return;
    const key = bid + "#" + b.questions.indexOf(q);
    const ok = ses.marks[i] === 1;
    if (baseW.has(key)) { wrongHit++; if (ok) wrongHitRight++; }
    if (baseS.has(key)) { starHit++; if (ok) starHitRight++; }
  });

  let wrongAdded = 0, wrongRemoved = 0, starAdded = 0, starRemoved = 0;
  endW.forEach(k => { if (!baseW.has(k)) wrongAdded++; });
  baseW.forEach(k => { if (!endW.has(k)) wrongRemoved++; });
  endS.forEach(k => { if (!baseS.has(k)) starAdded++; });
  baseS.forEach(k => { if (!endS.has(k)) starRemoved++; });

  return {
    id: "h" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    bankId: bid, bankTitle: ses.bankTitle || "", tag: ses.tag || "练习",
    startAt: ses.t0, endAt, durSec,
    total: ses.list.length, right: ses.right, wrong: ses.wrong, rate,
    wrongBefore: baseW.size, starBefore: baseS.size,
    wrongAdded, wrongRemoved, starAdded, starRemoved,
    wrongHit, wrongHitRight, starHit, starHitRight
  };
}

function saveHistory(rec) {
  const list = db.get(K.hist, []);
  list.unshift(rec);
  if (list.length > 300) list.length = 300;
  db.set(K.hist, list);
}

function renderHistory() {
  const box = $("#histList");
  if (!box) return;
  const list = db.get(K.hist, []);
  box.innerHTML = "";
  $("#histClear").disabled = !list.length;
  $("#histHint").textContent = list.length ? `共 ${list.length} 条记录，仅保存在本机` : "还没有答题记录";
  if (!list.length) {
    const e = document.createElement("div");
    e.className = "card pad rvempty";
    e.textContent = "完成一次练习后会在这里留下记录。";
    box.appendChild(e);
    return;
  }
  list.forEach(r => box.appendChild(historyCard(r)));
}

function historyCard(r) {
  const el = document.createElement("div");
  el.className = "hitem";

  const head = document.createElement("div");
  head.className = "hhead";
  head.innerHTML = `<div class="htime">${fmtRange(r.startAt, r.endAt)}</div>
    <span class="hdur">${fmtDur(r.durSec)}</span>`;
  el.appendChild(head);

  const sub = document.createElement("div");
  sub.className = "hsub";
  sub.textContent = `${r.bankTitle || "未知题库"} · ${r.tag || "练习"}`;
  el.appendChild(sub);

  const grid = document.createElement("div");
  grid.className = "hgrid";
  grid.innerHTML = `
    <div><i>题量</i><b>${r.total}</b></div>
    <div><i>答对</i><b class="ok">${r.right}</b></div>
    <div><i>答错</i><b class="bad">${r.wrong}</b></div>
    <div><i>正确率</i><b>${r.rate}%</b></div>`;
  el.appendChild(grid);

  const l1 = document.createElement("div");
  l1.className = "hline";
  l1.innerHTML = `<span>错题本 <b>${r.wrongBefore}</b> 题，答对 <b class="ok">${r.wrongHitRight}</b> / 涉及 ${r.wrongHit}</span>
    <span>收藏夹 <b>${r.starBefore}</b> 题，答对 <b class="ok">${r.starHitRight}</b> / 涉及 ${r.starHit}</span>`;
  el.appendChild(l1);

  const l2 = document.createElement("div");
  l2.className = "hline";
  l2.innerHTML = `<span>错题 ${delta(r.wrongAdded, r.wrongRemoved)}</span><span>收藏 ${delta(r.starAdded, r.starRemoved)}</span>`;
  el.appendChild(l2);

  const foot = document.createElement("div");
  foot.className = "hfoot";
  const del = document.createElement("button");
  del.type = "button";
  del.className = "btn ghost sm";
  del.style.color = "var(--bad)";
  del.textContent = "删除";
  del.onclick = () => {
    if (!confirm("删除这条答题记录？")) return;
    db.set(K.hist, db.get(K.hist, []).filter(x => x.id !== r.id));
    renderHistory();
    toast("记录已删除");
  };
  foot.appendChild(del);
  el.appendChild(foot);
  return el;
}

function delta(add, rem) {
  const out = [];
  if (add) out.push("+" + add);
  if (rem) out.push("−" + rem);
  return out.length ? out.join(" / ") : "无变化";
}

function backHome() {
  if (ses && ses.timer) clearInterval(ses.timer);
  $("#view-quiz").style.display = "none";
  $("#view-result").style.display = "none";
  $("#view-settings").style.display = "none";
  $("#view-review").style.display = "none";
  $("#view-home").style.display = "block";
  $("#topActions").style.display = "flex";
  renderBanks(); renderSections(); updateHint();
  setView("home");
  window.scrollTo(0, 0);
}

/* ===================== 错题本 / 收藏夹 ===================== */
let rvTab = "wrong";
let rvQuery = "";

/* 题库重新导入后旧下标会失效，这里顺手清理 */
function reviewEntries(kind) {
  const b = bank();
  if (!b || !b.questions || !b.questions.length) return [];   // 空题库/坏题库不要清空记录
  const keys = bucket(kind, b.id);
  const out = [];
  b.questions.forEach((q, i) => {
    const key = b.id + "#" + i;
    if (keys.includes(key)) out.push({ q, i, key });
  });
  if (out.length !== keys.length) setBucket(kind, b.id, out.map(x => x.key));
  return out;
}

function refreshReviewCounts() {
  const b = bank();
  const nw = b ? reviewEntries("wrong").length : 0;
  const ns = b ? reviewEntries("star").length : 0;
  $("#rvHomeWrong").textContent = nw + " 题";
  $("#rvHomeStar").textContent = ns + " 题";
  $("#rvCntWrong").textContent = nw;
  $("#rvCntStar").textContent = ns;
}

function mkBtn(text, cls) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "btn sm " + (cls || "ghost");
  b.textContent = text;
  return b;
}

function answerText(q) {
  if (Array.isArray(q.a)) {
    const idx = q.a.slice().sort((x, y) => x - y);
    const letters = idx.map(i => String.fromCharCode(65 + i)).join("");
    const texts = idx.map(i => (q.o && q.o[i]) || "").filter(Boolean);
    return letters + (texts.length ? "　" + texts.join("；") : "");
  }
  return String(q.a == null ? "" : q.a);
}

function searchText(q) {
  const parts = [q.q, q.s, TYPE_NAME[q.t] || "", q.e || ""];
  if (Array.isArray(q.a)) q.a.forEach(i => parts.push(String.fromCharCode(65 + i), (q.o && q.o[i]) || ""));
  else if (q.a != null) parts.push(String(q.a));
  if (Array.isArray(q.o)) parts.push(q.o.join(" "));
  return parts.join(" ").toLowerCase();
}

function saveNote(id, key, text) {
  const all = db.get(K.note(id), {});
  const v = String(text || "").trim();
  if (v) all[key] = v; else delete all[key];
  db.set(K.note(id), all);
}

function openReview(tab) {
  if (!bank()) { toast("请先导入题库"); return; }
  rvTab = tab === "star" ? "star" : "wrong";
  rvQuery = "";
  $("#rvSearch").value = "";
  $("#view-home").style.display = "none";
  $("#view-quiz").style.display = "none";
  $("#view-result").style.display = "none";
  $("#view-settings").style.display = "none";
  $("#view-review").style.display = "block";
  $("#topActions").style.display = "none";
  renderReview();
  setView("review");
  window.scrollTo(0, 0);
}

function renderReview(keepScroll) {
  const b = bank();
  if (!b) return;
  const y = window.scrollY;
  const isStar = rvTab === "star";
  $("#rvTitle").textContent = isStar ? "收藏夹" : "错题本";
  $("#rvSub").textContent = b.title;
  $$("#rvTabs button").forEach(btn => btn.classList.toggle("on", btn.dataset.tab === rvTab));

  const all = reviewEntries(rvTab);
  const kw = rvQuery.trim().toLowerCase();
  const list = kw ? all.filter(e => searchText(e.q).includes(kw)) : all.slice();

  $("#rvCntWrong").textContent = isStar ? reviewEntries("wrong").length : all.length;
  $("#rvCntStar").textContent = isStar ? all.length : reviewEntries("star").length;

  const box = $("#rvList");
  box.innerHTML = "";
  $("#rvPractice").disabled = !list.length;
  $("#rvClear").disabled = !all.length;
  $("#rvHint").textContent = all.length
    ? `共 ${all.length} 题${isStar ? "收藏" : "错题"}${kw ? `，匹配 ${list.length} 题` : ""}`
    : "";

  if (!list.length) {
    const e = document.createElement("div");
    e.className = "card pad rvempty";
    e.textContent = kw
      ? "没有匹配的题目，换个关键词试试。"
      : (isStar ? "还没有收藏题目。答题时点题目右上角的 ☆ 就能收藏。" : "错题本是空的。答错的题会自动收进这里。");
    box.appendChild(e);
  } else {
    list.forEach(e => box.appendChild(reviewCard(e, rvTab)));
  }
  if (keepScroll) window.scrollTo(0, y);
}

function reviewCard(e, kind) {
  const q = e.q;
  const el = document.createElement("div");
  el.className = "rvitem";

  const type = TYPE_NAME[q.t] || "";
  const head = document.createElement("div");
  head.className = "rvhead";
  head.innerHTML = `<span class="qtype">${esc(type)}${q.s && q.s !== type ? " · " + esc(q.s) : ""}</span>
    <span class="rvno">第 ${e.i + 1} 题</span>`;
  const star = document.createElement("button");
  star.type = "button";
  star.className = "star rvstar";
  paintStar(star, isStarred(q));
  star.onclick = () => {
    const on = toggleStar(q);
    paintStar(star, on);
    refreshReviewCounts();
    toast(on ? "已加入收藏" : "已取消收藏");
    if (kind === "star" && !on) renderReview(true);
  };
  const bId = bank().id;
  if (bucket(KEY_WRONG, bId).includes(e.key)) {
    const n = Number(streakMap(bId)[e.key] || 0);
    const badge = document.createElement("span");
    badge.className = "wbadge";
    badge.title = `在错题本中 · 已连续答对 ${n} 次，连对 ${WRONG_MASTER_N} 次自动移出`;
    badge.innerHTML = `<b>错</b><em>连对 ${n}/${WRONG_MASTER_N}</em>`;
    head.appendChild(badge);
  }
  head.appendChild(star);
  el.appendChild(head);

  const stem = document.createElement("div");
  stem.className = "rvstem";
  stem.textContent = q.q;
  el.appendChild(stem);

  if ((q.t === "single" || q.t === "multi") && Array.isArray(q.o)) {
    const opts = document.createElement("div");
    opts.className = "rvopts";
    q.o.forEach((text, i) => {
      const row = document.createElement("div");
      row.className = "rvopt" + ((q.a || []).includes(i) ? " ok" : "");
      row.innerHTML = `<span class="k">${String.fromCharCode(65 + i)}</span><span>${esc(text)}</span>`;
      opts.appendChild(row);
    });
    el.appendChild(opts);
  }

  const ans = document.createElement("div");
  ans.className = "rvans";
  ans.innerHTML = `<b>答案</b>${esc(answerText(q))}`;
  el.appendChild(ans);

  if (q.e) {
    const exp = document.createElement("div");
    exp.className = "rvexp";
    exp.textContent = "解析：" + q.e;
    el.appendChild(exp);
  }

  const note = db.get(K.note(bank().id), {})[e.key];
  if (note) {
    const n = document.createElement("div");
    n.className = "rvnote";
    n.innerHTML = `<b>我的笔记</b>${esc(note)}`;
    el.appendChild(n);
  }

  const foot = document.createElement("div");
  foot.className = "rvfoot";
  const noteBtn = mkBtn(note ? "改备注" : "写备注");
  noteBtn.onclick = () => openNoteEditor(el, e.key);
  foot.appendChild(noteBtn);

  if (kind === "wrong") {
    const rm = mkBtn("移出错题");
    rm.onclick = () => {
      removeFromWrong(q);
      refreshReviewCounts();
      toast("已移出错题本");
      renderReview(true);
    };
    foot.appendChild(rm);
  }
  el.appendChild(foot);
  return el;
}

function openNoteEditor(card, key) {
  const old = card.querySelector(".noteedit");
  if (old) { old.querySelector("textarea").focus(); return; }
  const b = bank();
  const notes = db.get(K.note(b.id), {});
  const box = document.createElement("div");
  box.className = "noteedit";
  const ta = document.createElement("textarea");
  ta.value = notes[key] || "";
  ta.placeholder = "记下易错点、口诀或自己的理解（只保存在本机）";
  const row = document.createElement("div");
  row.className = "noterow";
  const save = mkBtn("保存", "primary");
  const del = mkBtn("删除");
  const cancel = mkBtn("取消");
  save.onclick = () => {
    saveNote(b.id, key, ta.value);
    toast(ta.value.trim() ? "备注已保存" : "备注已清空");
    renderReview(true);
  };
  del.onclick = () => {
    saveNote(b.id, key, "");
    toast("备注已删除");
    renderReview(true);
  };
  cancel.onclick = () => box.remove();
  row.append(save, del, cancel);
  box.append(ta, row);
  card.appendChild(box);
  setTimeout(() => ta.focus({ preventScroll: true }), 0);
}

$("#rvGoWrong").onclick = () => openReview("wrong");
$("#rvGoStar").onclick = () => openReview("star");
$("#btnReviewBack").onclick = backHome;
$("#rvTabs").onclick = e => {
  const btn = e.target.closest("button"); if (!btn) return;
  rvTab = btn.dataset.tab;
  renderReview();
};
$("#rvSearch").addEventListener("input", e => { rvQuery = e.target.value; renderReview(true); });
$("#rvPractice").onclick = () => {
  const all = reviewEntries(rvTab);
  const kw = rvQuery.trim().toLowerCase();
  const list = (kw ? all.filter(e => searchText(e.q).includes(kw)) : all).map(e => e.q);
  if (!list.length) { toast("这里还没有题目"); return; }
  startSession(list, rvTab === "star" ? "收藏夹练习" : "错题本练习");
};
$("#rvClear").onclick = () => {
  const isStar = rvTab === "star";
  const n = reviewEntries(rvTab).length;
  if (!n) return;
  if (!confirm(`清空当前题库的${isStar ? "收藏" : "错题"}？共 ${n} 题，清空后无法恢复。`)) return;
  setBucket(rvTab, bank().id, []);
  if (!isStar) clearAllStreak(bank().id);
  refreshReviewCounts();
  renderReview();
  toast(isStar ? "收藏夹已清空" : "错题本已清空");
};

/* ===================== 答题事件 ===================== */
$("#btnMain").onclick = () => {
  const q = ses.list[ses.idx];
  if (q.t === "single" || q.t === "multi") {
    if (!answered) {
      if (q.t === "multi") {
        const picked = $$(".opt.sel").map(el => Number(el.dataset.i));
        if (!picked.length) { toast("请先选择选项"); return; }
        judge(picked);
      } else {
        toast("请先选择选项");
      }
      return;
    }
    next();
  } else {
    if (!answered) reveal(); else next();
  }
};

$("#btnPrev").onclick = prev;
$("#btnQuit").onclick = () => { if (confirm("退出本次练习？本次进度不计入结果。")) { clearInterval(ses.timer); backHome(); } };
$("#btnHome").onclick = backHome;
/* 只重练本次练习中答错的题目，不再拉整个错题本 */
$("#btnRedoWrong").onclick = () => {
  if (!ses) return;
  const list = ses.list.filter((q, i) => ses.marks[i] === 0);
  if (!list.length) { toast("本次没有错题"); return; }
  startSession(list, "本次错题重练");
};
$("#btnStar").onclick = () => {
  const on = toggleStar(ses.list[ses.idx]);
  paintStar($("#btnStar"), on);
  refreshReviewCounts();
  toast(on ? "已收藏本题" : "已取消收藏");
};
$("#btnSelfOk").onclick = () => selfGrade(true);
$("#btnSelfBad").onclick = () => selfGrade(false);

/* 手机上答题框内回车 = 换行，不拦截；提交靠按钮 */

/* ===================== 设置 ===================== */
function showSettings(pane) {
  $("#view-home").style.display = "none";
  $("#view-quiz").style.display = "none";
  $("#view-result").style.display = "none";
  $("#view-settings").style.display = "block";
  $("#topActions").style.display = "none";
  if (pane) switchPane(pane);
  setView("settings");
  window.scrollTo(0, 0);
}
$("#btnSettings").onclick = () => showSettings("banks");
$("#btnBackHome").onclick = backHome;

function switchPane(name) {
  $$("#setTabs button").forEach(b => b.classList.toggle("on", b.dataset.pane === name));
  $$(".pane").forEach(p => p.style.display = (p.dataset.pane === name) ? "block" : "none");
  if (name === "history") renderHistory();
}
$("#setTabs").onclick = e => {
  const b = e.target.closest("button"); if (!b) return;
  switchPane(b.dataset.pane);
};

/* ===================== 题库格式 ===================== */
const FORMAT_TEXT = `【刷题库 · 题库文件格式】

支持 .docx / .txt / .md / .json，导入后一个文件就是一个题库。

一、Word 或 txt 直接写（推荐）

一、填空题
1. 传感器按构成分为＿＿＿＿。
答案：结构型、物性型

二、单选题
1. 金属电阻应变片的工作原理是（　）
A. 压阻效应
B. 应变效应
C. 压电效应
答案：B
解析：以应变效应为主。

三、多选题
1. 属于温度测量传感器的是（　）
A. 热电偶
B. 铂电阻
C. 应变片
答案：AB

四、简答题
1. 压电传感器为什么不能测量静态恒定载荷？
答案：电荷经 RC 回路泄漏，静态力下电荷无法保持。

识别规则：
1) 「一、填空题 / 单选题 / 多选题 / 简答题」这类小标题决定该段题型；
2) 以 1. 1、（1） 开头的行是题干；
3) 以 A. A、A) 开头的行是选项；
4) 「答案：」「解析：」开头的行是答案与解析；
5) 有选项且答案含多个字母 → 自动识别为多选题。

二、一行一题（txt，最省事）

题型 | 题干 | 选项;选项 | 答案 | 解析（可省）
单选 | 金属应变片的工作原理 | 压阻效应;应变效应;压电效应 | B
多选 | 属于温度测量传感器的是 | 热电偶;铂电阻;应变片 | AB
填空 | 电容式传感器分为三类：____ | 变极距型、变面积型、变介质型
简答 | 压电传感器为什么不能测静态载荷 | 电荷经 RC 回路泄漏

三、JSON

{
  "title": "题库名",
  "questions": [
    { "t": "single", "s": "第一章", "q": "题干", "o": ["选项1", "选项2"], "a": [1], "e": "解析" },
    { "t": "multi",  "q": "题干", "o": ["A", "B", "C"], "a": [0, 2] },
    { "t": "fill",   "q": "填空＿＿＿＿", "a": "答案" },
    { "t": "essay",  "q": "简答题干", "a": "参考答案" }
  ]
}

t：single 单选 / multi 多选 / fill 填空 / essay 简答
o：选项数组；a：选项下标（从 0 开始，也可写字母 "A"）；e：解析（可选）`;

function openFmt() {
  $("#fmtText").textContent = FORMAT_TEXT;
  $("#fmtSheet").style.display = "flex";
  setView("format");
}
function closeFmt() {
  $("#fmtSheet").style.display = "none";
  setView($("#view-settings").style.display === "none" ? "home" : "settings");
}
$("#btnFormat").onclick = openFmt;
$("#btnEmptyFormat").onclick = openFmt;
$("#fmtClose").onclick = closeFmt;
$("#fmtMask").onclick = closeFmt;
$("#fmtCopy").onclick = () => { toast(Platform.copy(FORMAT_TEXT) ? "已复制到剪贴板" : "复制失败，可手动选择文本"); };

/* ===================== 清除记录 ===================== */
$("#btnClearRec").onclick = () => {
  if (!confirm("清除所有题库的错题、收藏与连对计数？题库本身与答题记录不受影响。")) return;
  BANKS.forEach(b => { db.del(K.wrong(b.id)); db.del(K.star(b.id)); db.del(K.streak(b.id)); });
  toast("练习记录已清除");
};
$("#histClear").onclick = () => {
  if (!db.get(K.hist, []).length) return;
  if (!confirm("清空全部答题记录？此操作无法恢复。")) return;
  db.del(K.hist);
  renderHistory();
  toast("答题记录已清空");
};

/* ===================== 安卓返回键 ===================== */
window.__androidBack = function () {
  if ($("#fmtSheet").style.display !== "none") { closeFmt(); return; }
  if ($("#view-quiz").style.display !== "none") {
    if (confirm("退出本次练习？本次进度不计入结果。")) { clearInterval(ses.timer); backHome(); }
    return;
  }
  if ($("#view-review").style.display !== "none") { backHome(); return; }
  if ($("#view-result").style.display !== "none") { backHome(); return; }
  if ($("#view-settings").style.display !== "none") { backHome(); return; }
  backHome();
};

/* 启动 */
boot();
