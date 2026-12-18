/**
 * 题库解析（桌面端 I/O 层）：读文件 → 交给 parse-core 处理。
 * docx 用自写 ZIP 目录解析 + zlib.inflateRaw，无需第三方库。
 * 解析规则全部在 parse-core.js 中，安卓端共用同一份。
 */
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const Core = require("./parse-core");

/** 读取 ZIP 中的指定条目（DOCX 本质是 ZIP） */
function readZipEntry(buf, name) {
  let eocd = -1;
  const min = Math.max(0, buf.length - 66000);
  for (let i = buf.length - 22; i >= min; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("文件不是有效的 ZIP/DOCX 容器");
  const count = buf.readUInt16LE(eocd + 10);
  let off = buf.readUInt32LE(eocd + 16);
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(off) !== 0x02014b50) break;
    const method = buf.readUInt16LE(off + 10);
    const compSize = buf.readUInt32LE(off + 20);
    const nameLen = buf.readUInt16LE(off + 28);
    const extraLen = buf.readUInt16LE(off + 30);
    const commentLen = buf.readUInt16LE(off + 32);
    const localOff = buf.readUInt32LE(off + 42);
    const fn = buf.toString("utf8", off + 46, off + 46 + nameLen);
    if (fn === name) {
      const lnameLen = buf.readUInt16LE(localOff + 26);
      const lextraLen = buf.readUInt16LE(localOff + 28);
      const start = localOff + 30 + lnameLen + lextraLen;
      const data = buf.subarray(start, start + compSize);
      return method === 0 ? data : zlib.inflateRawSync(data);
    }
    off += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error("DOCX 中缺少 " + name);
}

function docxToText(file) {
  const buf = fs.readFileSync(file);
  const xml = readZipEntry(buf, "word/document.xml").toString("utf8");
  return Core.docxXmlToText(xml);
}

const utf16 = (enc) => {
  const TD = require("util").TextDecoder;
  return { decode: (b) => new TD(enc).decode(b) };
};

function readTextFile(file) {
  const buf = fs.readFileSync(file);
  if (buf.length > 3 && buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF) return buf.toString("utf8", 3);
  if (buf.length > 2 && buf[0] === 0xFF && buf[1] === 0xFE) return utf16("utf-16le").decode(buf);
  if (buf.length > 2 && buf[0] === 0xFE && buf[1] === 0xFF) return utf16("utf-16be").decode(buf);
  const asUtf8 = buf.toString("utf8");
  // 出现替换符说明不是 UTF-8，Windows 记事本多为 GBK
  const bad = (asUtf8.match(/\uFFFD/g) || []).length;
  if (bad > 0 && bad / Math.max(1, asUtf8.length) > 0.002) {
    try { return utf16("gbk").decode(buf); } catch (e) { /* 忽略 */ }
  }
  return asUtf8;
}

function finish(b, file) {
  if (!b.questions.length) throw new Error("未能从文件中识别出题目");
  return { title: b.title || path.basename(file), questions: b.questions, file };
}

/** 解析单个文件 → [{title, questions}] */
function parseFile(file) {
  const ext = path.extname(file).toLowerCase();
  const base = path.basename(file, ext);

  if (ext === ".json") {
    const raw = JSON.parse(readTextFile(file));
    const banks = Core.jsonToBanks(raw).map(b => ({ title: b.title || base, questions: b.questions }));
    if (!banks.length) throw new Error("JSON 中未找到题库");
    return banks.map(b => finish(b, file));
  }

  let text;
  if (ext === ".docx") text = docxToText(file);
  else if (ext === ".doc") throw new Error("不支持旧版 .doc，请用 Word 另存为 .docx");
  else if ([".txt", ".md", ".text", ".csv"].includes(ext)) text = readTextFile(file);
  else throw new Error("不支持的文件类型：" + ext);

  return [finish({ title: base, questions: Core.textToQuestions(text) }, file)];
}

module.exports = { parseFile, docxToText, readTextFile, TYPE_NAME: Core.TYPE_NAME, TYPE_ALIAS: Core.TYPE_ALIAS };
