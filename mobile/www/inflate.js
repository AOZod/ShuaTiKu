/**
 * 纯 JavaScript 的 raw DEFLATE 解压（RFC 1951）。
 * 安卓 WebView 版本差异大，DecompressionStream('deflate-raw') 在旧内核上不存在，
 * 所以这里不依赖任何平台 API，纯位运算实现，任何 WebView 都能跑。
 * 算法参照 zlib/puff：Huffman 表 + 长度/距离基表。
 */
(function (root) {
  const LEN_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
  const LEN_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
  const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
  const CL_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

  function inflateRaw(input) {
    const src = input instanceof Uint8Array ? input : new Uint8Array(input);
    const n = src.length;
    let pos = 0, bitBuf = 0, bitCnt = 0;

    let out = new Uint8Array(Math.max(1024, n * 4));
    let outLen = 0;

    function reserve(k) {
      if (outLen + k <= out.length) return;
      let cap = out.length;
      while (cap < outLen + k) cap *= 2;
      const nb = new Uint8Array(cap);
      nb.set(out.subarray(0, outLen));
      out = nb;
    }
    function bits(k) {
      while (bitCnt < k) {
        if (pos >= n) throw new Error("压缩数据不完整");
        bitBuf |= src[pos++] << bitCnt;
        bitCnt += 8;
      }
      const v = bitBuf & ((1 << k) - 1);
      bitBuf >>>= k;
      bitCnt -= k;
      return v;
    }
    function buildHuff(lengths, count) {
      const counts = new Uint16Array(16);
      const symbols = new Uint16Array(count);
      for (let i = 0; i < count; i++) counts[lengths[i]]++;
      counts[0] = 0;
      const offs = new Uint16Array(16);
      for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + counts[i - 1];
      for (let i = 0; i < count; i++) if (lengths[i]) symbols[offs[lengths[i]]++] = i;
      return { counts, symbols };
    }
    function decode(h) {
      let code = 0, first = 0, index = 0;
      for (let len = 1; len < 16; len++) {
        code |= bits(1);
        const c = h.counts[len];
        if (code - first < c) return h.symbols[index + (code - first)];
        index += c;
        first = (first + c) << 1;
        code <<= 1;
      }
      throw new Error("无效的 Huffman 编码");
    }

    let fixedLit = null, fixedDist = null;
    function fixedTables() {
      if (fixedLit) return;
      const l = new Uint8Array(288);
      for (let i = 0; i < 144; i++) l[i] = 8;
      for (let i = 144; i < 256; i++) l[i] = 9;
      for (let i = 256; i < 280; i++) l[i] = 7;
      for (let i = 280; i < 288; i++) l[i] = 8;
      fixedLit = buildHuff(l, 288);
      const d = new Uint8Array(30);
      for (let i = 0; i < 30; i++) d[i] = 5;
      fixedDist = buildHuff(d, 30);
    }

    let last = 0;
    while (!last) {
      last = bits(1);
      const type = bits(2);

      if (type === 0) {
        // 存储块：丢弃位缓冲中剩余的位，对齐到字节
        bitBuf = 0; bitCnt = 0;
        const len = src[pos] | (src[pos + 1] << 8);
        const nlen = src[pos + 2] | (src[pos + 3] << 8);
        pos += 4;
        if ((len ^ 0xffff) !== nlen) throw new Error("存储块长度校验失败");
        reserve(len);
        out.set(src.subarray(pos, pos + len), outLen);
        outLen += len; pos += len;
        continue;
      }

      let litH, distH;
      if (type === 1) {
        fixedTables();
        litH = fixedLit; distH = fixedDist;
      } else if (type === 2) {
        const hlit = bits(5) + 257;
        const hdist = bits(5) + 1;
        const hclen = bits(4) + 4;
        const cl = new Uint8Array(19);
        for (let i = 0; i < hclen; i++) cl[CL_ORDER[i]] = bits(3);
        const clH = buildHuff(cl, 19);

        const lens = new Uint8Array(hlit + hdist);
        let i = 0;
        while (i < hlit + hdist) {
          const sym = decode(clH);
          if (sym < 16) { lens[i++] = sym; continue; }
          let rep = 0, val = 0;
          if (sym === 16) {
            if (i === 0) throw new Error("长度码重复引用越界");
            val = lens[i - 1]; rep = 3 + bits(2);
          } else if (sym === 17) { rep = 3 + bits(3); }
          else { rep = 11 + bits(7); }
          if (i + rep > hlit + hdist) throw new Error("长度码重复超出范围");
          while (rep--) lens[i++] = val;
        }
        litH = buildHuff(lens.subarray(0, hlit), hlit);
        distH = buildHuff(lens.subarray(hlit), hdist);
      } else {
        throw new Error("无效的压缩块类型");
      }

      for (;;) {
        const sym = decode(litH);
        if (sym < 256) {
          reserve(1);
          out[outLen++] = sym;
          continue;
        }
        if (sym === 256) break;

        const li = sym - 257;
        if (li >= 29) throw new Error("无效的长度码");
        const len = LEN_BASE[li] + bits(LEN_EXTRA[li]);
        const di = decode(distH);
        if (di >= 30) throw new Error("无效的距离码");
        const dist = DIST_BASE[di] + bits(DIST_EXTRA[di]);
        if (dist > outLen) throw new Error("距离超出已解压数据");

        reserve(len);
        for (let k = 0; k < len; k++) {
          out[outLen] = out[outLen - dist];
          outLen++;
        }
      }
    }

    return out.subarray(0, outLen);
  }

  const API = { inflateRaw };
  if (typeof module === "object" && module.exports) module.exports = API;
  if (root) root.Inflate = API;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
