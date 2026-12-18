/**
 * 平台适配层。
 * 运行在安卓 WebView 时走 Java 注入的 Android 对象（SharedPreferences 持久化、系统剪贴板）；
 * 直接用浏览器打开调试时回退到 localStorage / navigator.clipboard。
 */
(function (root) {
  const A = root.Android || null;
  const hasBridge = !!(A && typeof A.getKv === "function");

  function lsGet(k) { try { return root.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { root.localStorage.setItem(k, v); } catch (e) { /* 忽略 */ } }
  function lsDel(k) { try { root.localStorage.removeItem(k); } catch (e) { /* 忽略 */ } }

  const Platform = {
    native: hasBridge,

    get(k) {
      if (hasBridge) { try { return A.getKv(k); } catch (e) { return null; } }
      return lsGet(k);
    },
    set(k, v) {
      if (hasBridge) { try { A.setKv(k, String(v)); return; } catch (e) { /* 落到 localStorage */ } }
      lsSet(k, v);
    },
    del(k) {
      if (hasBridge) { try { A.delKv(k); return; } catch (e) { /* 忽略 */ } }
      lsDel(k);
    },

    /** 复制文本：优先系统剪贴板 */
    copy(text) {
      if (hasBridge) {
        try { A.copy(text); return true; } catch (e) { /* 继续尝试 */ }
      }
      if (root.navigator && root.navigator.clipboard && root.navigator.clipboard.writeText) {
        root.navigator.clipboard.writeText(text).catch(() => {});
        return true;
      }
      try {
        const ta = root.document.createElement("textarea");
        ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
        root.document.body.appendChild(ta); ta.select();
        root.document.execCommand("copy");
        root.document.body.removeChild(ta);
        return true;
      } catch (e) { return false; }
    },

    /** 让 Java 侧知道当前视图，用于返回键判断 */
    setView(v) { if (hasBridge) { try { A.setView(v); } catch (e) { /* 忽略 */ } } },

    version() {
      if (hasBridge) { try { return A.appVersion(); } catch (e) { return "?"; } }
      return "网页调试";
    }
  };

  root.Platform = Platform;
})(typeof window !== "undefined" ? window : this);
