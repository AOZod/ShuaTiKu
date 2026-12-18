/**
 * 题库解析核心：纯字符串处理，无任何 Node / 浏览器 API 依赖。
 * 桌面端（lib/parse.js）与安卓端（www）共用这一份规则，避免两处逻辑分叉。
 * 导出：CJS module.exports 与浏览器 window.ParseCore 同时可用。
 */
(function (root, factory) {
  const API = factory();
  if (typeof module === "object" && module.exports) module.exports = API;
  if (root) root.ParseCore = API;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this), function () {

  const TYPE_NAME = { fill: "填空题", single: "单选题", multi: "多选题", essay: "简答题" };
  const TYPE_ALIAS = {
    "填空": "fill", "填空题": "fill", "fill": "fill",
    "单选": "single", "单选题": "single", "选择题": "single", "single": "single",
    "多选": "multi", "多选题": "multi", "多项选择": "multi", "multi": "multi",
    "简答": "essay", "简答题": "essay", "问答": "essay", "问答题": "essay", "essay": "essay",
    "判断": "single", "判断题": "single"
  };

  const RE_QSTART = /^\s*(?:第\s*)?[（(]?(\d{1,3})[)）]?\s*[.、．:：)）]?\s*(?![\d])(.*)$/;
  const RE_OPT = /^\s*([A-Ha-h])\s*[.、．:：)）]\s*(.*)$/;
  const RE_ANSW = /^\s*(?:参考)?答案\s*[:：]\s*(.*)$/;
  const RE_EXPL = /^\s*(?:解析|分析|说明)\s*[:：]\s*(.*)$/;
  const RE_SECTION = /^\s*[一二三四五六七八九十]+[、.]\s*(.*)$|^\s*(填空题|单选题|多选题|简答题|判断题|选择题|问答题)\s*$/;

  const clean = (s) => String(s || "").replace(/​/g, "").replace(/\s+$/g, "").trim();

  function sectionType(line) {
    const m = line.match(RE_SECTION);
    if (!m) return null;
    const label = (m[1] || m[2] || "").trim();
    for (const k of Object.keys(TYPE_ALIAS)) {
      if (label.includes(k)) return TYPE_ALIAS[k];
    }
    return null;
  }

  /* ---------------- docx 文本还原 ---------------- */

  function decodeEntities(s) {
    return s
      .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
      .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
      .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&");
  }

  /** word/document.xml → 纯文本（按段落换行） */
  function docxXmlToText(xml) {
    let s = xml
      .replace(/<w:tab[^>]*\/>/g, "\t")
      .replace(/<w:br[^>]*\/>/g, "\n")
      .replace(/<w:cr[^>]*\/>/g, "\n")
      .replace(/<\/w:p>/g, "\n")
      .replace(/<w:p\b[^>]*\/>/g, "\n");
    s = s.replace(/<[^>]+>/g, "");
    s = decodeEntities(s).replace(/\u00a0/g, " ");
    return s.split("\n").map(l => l.replace(/[\s\u3000]+$/g, "").trim()).join("\n");
  }

  /* ---------------- 文本 → 题目 ---------------- */

  /** 结构化行：题型 | 题干 | 选项;选项 | 答案 | 解析 */
  function parsePiped(lines) {
    const qs = [];
    lines.forEach((line, n) => {
      const parts = line.split("|").map(s => s.trim());
      if (parts.length < 2) return;
      let type = TYPE_ALIAS[parts[0]];
      if (!type) return;
      const q = { t: type, q: clean(parts[1]) };
      if (!q.q) throw new Error(`第 ${n + 1} 行题干为空`);
      if (type === "single" || type === "multi") {
        const opts = String(parts[2] || "").split(/[;；]/).map(s => s.trim()).filter(Boolean);
        if (opts.length < 2) throw new Error(`第 ${n + 1} 行选项不足 2 个`);
        q.o = opts;
        const letters = String(parts[3] || "").toUpperCase().replace(/[^A-H]/g, "");
        if (!letters) throw new Error(`第 ${n + 1} 行缺少答案`);
        q.a = letters.split("").map(c => c.charCodeAt(0) - 65);
        if (type === "single" && q.a.length !== 1) q.t = type = "multi";
      } else {
        q.a = clean(parts[3] || parts[2] || "");
        if (!q.a) throw new Error(`第 ${n + 1} 行缺少答案`);
      }
      if (parts[4]) q.e = parts[4];
      qs.push(q);
    });
    return qs;
  }

  /** 自然文本：题号开头分段 + 选项/答案/解析行 */
  function parseNatural(text) {
    const lines = text.split(/\r?\n/).map(l => l.replace(/\u3000/g, " ").trim());
    const qs = [];
    let cur = null;
    let section = null;
    let mode = "";   // stem | option | answer | explain

    const push = () => {
      if (!cur) return;
      const t = cur.q.join(" ").trim();
      if (!t) { cur = null; return; }
      const opts = cur.o;
      const ans = cur.a.join("\n").trim();
      let type = cur.forcedType || section;
      if (opts.length >= 2) {
        const letters = ans.toUpperCase().replace(/[^A-H]/g, "");
        type = letters.length > 1 ? "multi" : "single";
        if (letters.length === 0) {
          const idx = opts.findIndex(o => clean(o) === ans);
          if (idx >= 0) { cur.aIdx = [idx]; type = "single"; }
        } else {
          cur.aIdx = letters.split("").map(c => c.charCodeAt(0) - 65).filter(i => i < opts.length);
          if (!cur.aIdx.length) type = "essay";
        }
      } else {
        if (!type) type = /[＿_]{2,}/.test(t) ? "fill" : (ans.length > 60 ? "essay" : (ans ? "fill" : "essay"));
      }
      const item = { t: type, q: t };
      if (opts.length >= 2) { item.o = opts; item.a = cur.aIdx || []; }
      else item.a = ans;
      if (cur.e.length) item.e = cur.e.join("\n").trim();
      if ((item.t === "single" || item.t === "multi") && (!item.a || !item.a.length)) {
        item.t = "essay";
        item.a = ans || "（原文未给出答案）";
        delete item.o;
      }
      qs.push(item);
      cur = null;
    };

    for (const raw of lines) {
      const line = clean(raw);
      if (!line) continue;

      const st = sectionType(line);
      if (st && line.length < 30 && !RE_QSTART.test(line)) { push(); section = st; mode = ""; continue; }

      const qm = line.match(RE_QSTART);
      const isStart = qm && qm[2] && qm[2].length > 0;
      if (isStart) {
        push();
        cur = { q: [qm[2]], o: [], a: [], e: [], forcedType: null };
        mode = "stem";
        continue;
      }
      if (!cur) continue;

      const om = line.match(RE_OPT);
      if (om) { cur.o.push(om[2]); mode = "option"; continue; }

      const am = line.match(RE_ANSW);
      if (am) { cur.a.push(am[1]); mode = "answer"; continue; }

      const em = line.match(RE_EXPL);
      if (em) { cur.e.push(em[1]); mode = "explain"; continue; }

      if (mode === "answer") cur.a.push(line);
      else if (mode === "explain") cur.e.push(line);
      else if (mode === "option" && cur.o.length) cur.o[cur.o.length - 1] += " " + line;
      else cur.q.push(line);
    }
    push();
    return qs;
  }

  /* ---------------- JSON ---------------- */

  function normalizeJsonQ(x, i) {
    const type = TYPE_ALIAS[x.t || x.type];
    if (!type) throw new Error(`第 ${i + 1} 题题型无效：${x.t || x.type}`);
    const q = { t: type, q: clean(x.q || x.stem || "") };
    if (!q.q) throw new Error(`第 ${i + 1} 题题干为空`);
    if (x.s || x.section) q.s = String(x.s || x.section);
    if (type === "single" || type === "multi") {
      const opts = x.o || x.options;
      if (!Array.isArray(opts) || opts.length < 2) throw new Error(`第 ${i + 1} 题缺少选项`);
      q.o = opts.map(String);
      let a = x.a !== undefined ? x.a : (x.answer || []);
      if (!Array.isArray(a)) a = [a];
      q.a = a.map(v => typeof v === "string" && /^[A-Za-z]$/.test(v) ? v.toUpperCase().charCodeAt(0) - 65 : Number(v))
             .filter(n => Number.isInteger(n) && n >= 0 && n < q.o.length);
      if (type === "single" && q.a.length !== 1) throw new Error(`第 ${i + 1} 题（单选）答案必须唯一`);
    } else {
      q.a = clean(x.a !== undefined ? x.a : (x.answer || ""));
    }
    if (x.e || x.explain) q.e = String(x.e || x.explain);
    return q;
  }

  function jsonToBanks(raw) {
    const arr = Array.isArray(raw) ? raw : [raw];
    const out = [];
    for (const item of arr) {
      if (!item) continue;
      const qlist = Array.isArray(item.questions) ? item.questions : (Array.isArray(item) ? item : null);
      if (!qlist) throw new Error("JSON 中未找到 questions 数组");
      out.push({ title: item.title || "", questions: qlist.map(normalizeJsonQ) });
    }
    return out;
  }

  /* ---------------- 统一入口 ---------------- */

  /**
   * 文本 → 题目。先尝试竖线格式，识别不到再按自然文本解析。
   * @param {string} text 纯文本
   * @returns {Array} 题目数组
   */
  function textToQuestions(text) {
    if (/^\s*[\[{]/.test(text)) {
      const raw = JSON.parse(text);
      const banks = jsonToBanks(raw);
      if (!banks.length) throw new Error("JSON 中未找到题库");
      if (banks.length > 1) throw new Error("一个 JSON 文件只能放一个题库（检测到多个）");
      if (!banks[0].questions.length) throw new Error("未能从文件中识别出题目");
      return banks[0].questions;
    }
    const lines = text.split(/\r?\n/).filter(l => l.trim());
    const piped = parsePiped(lines);
    const qs = piped.length ? piped : parseNatural(text);
    if (!qs.length) throw new Error("未能从文件中识别出题目");
    return qs;
  }

  return {
    TYPE_NAME, TYPE_ALIAS,
    clean, sectionType, decodeEntities, docxXmlToText,
    parsePiped, parseNatural, normalizeJsonQ, jsonToBanks, textToQuestions
  };
});
