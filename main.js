const { app, BrowserWindow, Tray, Menu, ipcMain, dialog, shell, clipboard, nativeImage } = require("electron");
const path = require("path");
const fs = require("fs");
const { parseFile } = require("./lib/parse");

const SUPPORTED = [".json", ".txt", ".md", ".docx"];
const ASSETS = path.join(__dirname, "assets");

/* 让系统各处（任务管理器、通知、托盘气泡、Alt+Tab）显示应用名而非 Electron */
app.setName("刷题库");
if (process.platform === "win32") app.setAppUserModelId("local.shuatiku");

/* 用户数据统一放在 %LOCALAPPDATA%\刷题库；旧版本存在 %APPDATA%\刷题库，首次启动自动复制过去 */
function setupUserData() {
  if (process.platform !== "win32") return;
  const localBase = process.env.LOCALAPPDATA || path.join(app.getPath("home"), "AppData", "Local");
  const roamingBase = process.env.APPDATA || app.getPath("appData");
  const dataDir = path.join(localBase, "刷题库");
  const oldDir = path.join(roamingBase, "刷题库");
  try {
    if (!fs.existsSync(dataDir) && fs.existsSync(oldDir)) {
      fs.cpSync(oldDir, dataDir, { recursive: true });   // 保留旧目录，只复制不删除
    }
    fs.mkdirSync(dataDir, { recursive: true });
    app.setPath("userData", dataDir);
  } catch (e) { /* 迁移或创建失败时沿用默认目录，不影响启动 */ }
}
setupUserData();

let win = null;
let tray = null;
let quitting = false;
let settings = null;

/* ---------------- 设置读写 ---------------- */

const settingsFile = () => path.join(app.getPath("userData"), "settings.json");

function defaultSettings() {
  return {
    closeAction: "quit",                                  // quit | tray
    bankDir: path.join(app.getPath("documents"), "刷题库题库"),
    shortcuts: { confirm: "Enter", reveal: "Space", wrong: "Backspace", option1: "1" }
  };
}

function loadSettings() {
  let saved = null;
  try { saved = JSON.parse(fs.readFileSync(settingsFile(), "utf8")); } catch (e) { /* 首次运行 */ }
  const d = defaultSettings();
  const out = Object.assign(d, saved || {});
  out.shortcuts = Object.assign({}, d.shortcuts, (saved && saved.shortcuts) || {});
  if (!out.bankDir) out.bankDir = d.bankDir;
  return out;
}

function saveSettings() {
  try {
    fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
    fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2), "utf8");
  } catch (e) { /* 忽略写入失败 */ }
}

/* ---------------- 扫描题库文件夹 ---------------- */

function scanBanks() {
  const dir = settings.bankDir;
  const result = { dir, banks: [], error: null };
  let files;
  try {
    files = fs.readdirSync(dir).filter(f => SUPPORTED.includes(path.extname(f).toLowerCase()));
  } catch (e) {
    result.error = "题库文件夹不可访问：" + dir;
    return result;
  }
  for (const f of files.sort((a, b) => a.localeCompare(b, "zh-CN"))) {
    const full = path.join(dir, f);
    try {
      const list = parseFile(full);
      list.forEach((b, i) => {
        result.banks.push({
          id: full + (list.length > 1 ? "#" + i : ""),
          title: b.title,
          file: full,
          questions: b.questions,
          count: b.questions.length,
          error: null
        });
      });
    } catch (err) {
      result.banks.push({
        id: full,
        title: path.basename(f, path.extname(f)),
        file: full,
        questions: [],
        count: 0,
        error: err.message
      });
    }
  }
  return result;
}

/* ---------------- 窗口 / 托盘 ---------------- */

function createWindow() {
  win = new BrowserWindow({
    width: 1000,
    height: 780,
    minWidth: 760,
    minHeight: 560,
    show: false,
    backgroundColor: "#f4f6f9",
    autoHideMenuBar: true,
    title: "刷题库",
    icon: path.join(ASSETS, "icon.ico"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false
    }
  });
  win.loadFile(path.join(__dirname, "renderer", "index.html"));
  win.once("ready-to-show", () => win.show());
  if (process.env.SHOT_DIR) {
    win.once("ready-to-show", () => require("./lib/shot")(win, process.env.SHOT_DIR).catch(e => {
      console.error("[shot] fail", e);
      process.exit(1);
    }));
  }
  if (process.env.SMOKE) {
    win.once("ready-to-show", () => require("./lib/smoke")(win, app, {
      setCloseTray: () => { settings.closeAction = "tray"; },
      clipboardText: () => clipboard.readText(),
      setCloseQuit: () => { settings.closeAction = "quit"; }
    }).catch(e => { console.error("[smoke] fail", e); process.exit(1); }));
  }
  if (process.env.PROBE) {
    win.once("ready-to-show", () => require("./lib/probe")(win, app).catch(e => {
      console.error("[probe] fail", e); process.exit(1);
    }));
  }
  if (process.env.PROBE2) {
    win.once("ready-to-show", () => require("./lib/probe2")(win, app).catch(e => {
      try { require("fs").appendFileSync(require("os").tmpdir() + "/shuatiku_probe.log", "ERR " + (e && e.stack || e) + "\n"); } catch (_) {}
      console.error("[probe2] fail", e); process.exit(1);
    }));
  }
  if (process.env.PROBE3) {
    win.once("ready-to-show", () => require("./lib/probe3")(win, app).catch(e => {
      try { require("fs").appendFileSync(require("os").tmpdir() + "/shuatiku_probe3.log", "ERR " + (e && e.stack || e) + "\n"); } catch (_) {}
      console.error("[probe3] fail", e); process.exit(1);
    }));
  }



  win.on("close", e => {
    if (quitting) return;
    if (settings.closeAction === "tray") {
      e.preventDefault();
      win.hide();
      if (tray && tray.displayBalloon) {
        tray.displayBalloon({ title: "刷题库", content: "已隐藏到托盘，双击图标可再次打开。" });
      }
    }
  });
}

function showWin() {
  if (!win) return createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function createTray() {
  const p = path.join(ASSETS, "tray.png");
  let img = nativeImage.createFromPath(p);
  if (img.isEmpty()) img = nativeImage.createFromPath(path.join(ASSETS, "icon.png"));
  tray = new Tray(img);
  tray.setToolTip("刷题库");
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "打开主界面", click: showWin },
    { type: "separator" },
    { label: "退出", click: () => { quitting = true; app.quit(); } }
  ]));
  tray.on("double-click", showWin);
  tray.on("click", showWin);
}

/* ---------------- 启动 ---------------- */

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", showWin);

  app.whenReady().then(() => {
    settings = loadSettings();
    try { fs.mkdirSync(settings.bankDir, { recursive: true }); } catch (e) { /* 忽略 */ }
    createWindow();
    createTray();
  });

  app.on("before-quit", () => { quitting = true; });
  app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
}

/* ---------------- IPC ---------------- */

ipcMain.handle("boot", () => ({
  settings,
  scan: scanBanks(),
  version: app.getVersion(),
  platform: process.platform
}));

ipcMain.handle("settings:save", (e, patch) => {
  if (patch && typeof patch === "object") {
    if (patch.closeAction === "quit" || patch.closeAction === "tray") settings.closeAction = patch.closeAction;
    if (typeof patch.bankDir === "string" && patch.bankDir.trim()) settings.bankDir = patch.bankDir.trim();
    if (patch.shortcuts && typeof patch.shortcuts === "object") {
      for (const k of ["confirm", "reveal", "wrong", "option1"]) {
        if (typeof patch.shortcuts[k] === "string") settings.shortcuts[k] = patch.shortcuts[k];
      }
    }
    saveSettings();
  }
  return settings;
});

ipcMain.handle("banks:scan", () => scanBanks());

ipcMain.handle("banks:pickDir", async () => {  const r = await dialog.showOpenDialog(win, {
    title: "选择题库文件夹",
    properties: ["openDirectory", "createDirectory"],
    defaultPath: settings.bankDir
  });
  if (r.canceled || !r.filePaths.length) return null;
  settings.bankDir = r.filePaths[0];
  saveSettings();
  try { fs.mkdirSync(settings.bankDir, { recursive: true }); } catch (e) { /* 忽略 */ }
  return settings.bankDir;
});

/* 校验手动输入的目录；存在则直接切换并重扫 */
ipcMain.handle("banks:checkDir", async (e, dir) => {
  const p = String(dir || "").trim();
  if (!p) return { ok: false, msg: "路径为空" };
  try {
    if (!fs.statSync(p).isDirectory()) return { ok: false, msg: "不是文件夹" };
  } catch (err) {
    return { ok: false, msg: "路径不存在" };
  }
  settings.bankDir = p;
  saveSettings();
  return { ok: true, dir: p };
});

ipcMain.handle("banks:openFolder", async () => {
  try { fs.mkdirSync(settings.bankDir, { recursive: true }); } catch (e) { /* 忽略 */ }
  const err = await shell.openPath(settings.bankDir);
  return err || null;
});

ipcMain.handle("banks:import", async () => {
  const r = await dialog.showOpenDialog(win, {
    title: "导入题库文件",
    properties: ["openFile", "multiSelections"],
    defaultPath: settings.bankDir,
    filters: [
      { name: "题库文件", extensions: ["json", "txt", "md", "docx"] },
      { name: "所有文件", extensions: ["*"] }
    ]
  });
  if (r.canceled || !r.filePaths.length) return { canceled: true };
  try { fs.mkdirSync(settings.bankDir, { recursive: true }); } catch (e) { /* 忽略 */ }

  const added = [], failed = [];
  for (const src of r.filePaths) {
    try {
      parseFile(src);                                     // 先验证能否解析
      const dest = path.join(settings.bankDir, path.basename(src));
      if (path.resolve(src) !== path.resolve(dest)) fs.copyFileSync(src, dest);
      added.push(path.basename(src));
    } catch (err) {
      failed.push(`${path.basename(src)}：${err.message}`);
    }
  }
  return { added, failed, scan: scanBanks() };
});

ipcMain.handle("clipboard:write", (e, text) => {
  clipboard.writeText(String(text || ""));
  return true;
});

ipcMain.handle("app:quit", () => { quitting = true; app.quit(); });
