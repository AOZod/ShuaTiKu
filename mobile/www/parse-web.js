/**
 * 安卓端解析入口：ArrayBuffer → 题库。
 * 规则复用 parse-core.js，解压复用 inflate.js，只负责文件层面的字节处理。
 */
(function (root) {
  const Core = root.ParseCore;
  const Inflate = root.Inflate;

  function extOf(name) {
    const i = String(name).lastIndexOf(".");
    return i < 0 ? "" : String(name).slice(i).toLowerCase();
  }
  function baseOf(name) {
    const s = String(name).split(/[\\/]/).pop();
    const i = s.lastIndexOf(".");
    return i <= 0 ? s : s.slice(0, i);
  }

  function decodeUtf8(u8) {
    return new TextDecoder("utf-8").decode(u8);
  }

  /** 文本解码：认 BOM，UTF-8 失败时按 GBK（国产 Android 常见于记事本转存） */
  function readText(u8) {
    if (u8.length > 3 && u8[0] === 0xef && u8[1] === 0xbb && u8[2] === 0xbf) return decodeUtf8(u8.subarray(3));
    if (u8.length > 2 && u8[0] === 0xff && u8[1] === 0xfe) return new TextDecoder("utf-16le").decode(u8.subarray(2));
    if (u8.length > 2 && u8[0] === 0xfe && u8[1] === 0xff) return new TextDecoder("utf-16be").decode(u8.subarray(2));

    const utf8 = decodeUtf8(u8);
    const bad = (utf8.match(/\uFFFD/g) || []).length;
    if (bad > 0 && bad / Math.max(1, utf8.length) > 0.002) {
      try { return new TextDecoder("gbk").decode(u8); } catch (e) { /* 内核不支持 gbk 时保留 utf8 结果 */ }
    }
    return utf8;
  }

  /** 在 ZIP 中央目录中定位条目，返回 {method, data} */
  function findEntry(u8, want) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let eocd = -1;
    const min = Math.max(0, u8.length - 66000);
    for (let i = u8.length - 22; i >= min; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error("不是有效的 Word 文档（ZIP 结构缺失）");
    const count = dv.getUint16(eocd + 10, true);
    let off = dv.getUint32(eocd + 16, true);
    for (let i = 0; i < count; i++) {
      if (dv.getUint32(off, true) !== 0x02014b50) break;
      const method = dv.getUint16(off + 10, true);
      const compSize = dv.getUint32(off + 20, true);
      const nameLen = dv.getUint16(off + 28, true);
      const extraLen = dv.getUint16(off + 30, true);
      const cmtLen = dv.getUint16(off + 32, true);
      const localOff = dv.getUint32(off + 42, true);
      const name = decodeUtf8(u8.subarray(off + 46, off + 46 + nameLen));
      if (name === want) {
        const lname = dv.getUint16(localOff + 26, true);
        const lextra = dv.getUint16(localOff + 28, true);
        const start = localOff + 30 + lname + lextra;
        const data = u8.subarray(start, start + compSize);
        return { method, data };
      }
      off += 46 + nameLen + extraLen + cmtLen;
    }
    return null;
  }

  function docxText(u8) {
    const e = findEntry(u8, "word/document.xml");
    if (!e) throw new Error("Word 文档里没有正文（可能是旧版 .doc 改了后缀）");
    let xmlBytes = e.data;
    if (e.method === 8) xmlBytes = Inflate.inflateRaw(e.data);
    else if (e.method !== 0) throw new Error("不支持的 Word 压缩方式");
    return Core.docxXmlToText(decodeUtf8(xmlBytes));
  }

  /**
   * 文件名不可用时按内容猜类型：ZIP 头是 docx，开头是 { 或 [ 是 JSON，其余按文本。
   * 安卓的文档选择器有时拿不到扩展名（content:// 只给 display name），这里兜底。
   */
  function sniffExt(u8) {
    if (u8.length >= 4 && u8[0] === 0x50 && u8[1] === 0x4b &&
      (u8[2] === 0x03 || u8[2] === 0x05) && (u8[3] === 0x04 || u8[3] === 0x06)) return ".docx";
    let i = 0;
    if (u8.length >= 3 && u8[0] === 0xef && u8[1] === 0xbb && u8[2] === 0xbf) i = 3;
    else if (u8.length >= 2 && ((u8[0] === 0xff && u8[1] === 0xfe) || (u8[0] === 0xfe && u8[1] === 0xff))) i = 2;
    while (i < u8.length && (u8[i] === 0x20 || u8[i] === 0x0a || u8[i] === 0x0d || u8[i] === 0x09)) i++;
    if (u8[i] === 0x7b || u8[i] === 0x5b) return ".json";
    return ".txt";
  }

  /**
   * @param {string} name 文件名（决定类型与题库名）
   * @param {ArrayBuffer|Uint8Array} buf 文件字节
   * @returns {Array<{title, questions}>}
   */
  function parseBuffer(name, buf) {
    const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    let ext = extOf(name);
    let base = baseOf(name);
    const known = [".docx", ".json", ".txt", ".md", ".text", ".csv", ".doc"];
    if (known.indexOf(ext) < 0) {
      ext = sniffExt(u8);
      if (!base) base = "导入的题库";
    }

    if (ext === ".docx") return [{ title: base, questions: Core.textToQuestions(docxText(u8)) }];
    if (ext === ".doc") throw new Error("不支持旧版 .doc，请用 Word 另存为 .docx");
    if (ext === ".json") {
      const raw = JSON.parse(readText(u8));
      const banks = Core.jsonToBanks(raw).map(b => ({ title: b.title || base, questions: b.questions }));
      if (!banks.length) throw new Error("JSON 中未找到题库");
      return banks;
    }
    if ([".txt", ".md", ".text", ".csv"].indexOf(ext) >= 0) {
      return [{ title: base, questions: Core.textToQuestions(readText(u8)) }];
    }
    throw new Error("不支持的文件类型：" + (ext || "无扩展名"));
  }

  const API = { parseBuffer, readText, docxText, extOf, baseOf };
  if (typeof module === "object" && module.exports) module.exports = API;
  if (root) root.ParseWeb = API;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
