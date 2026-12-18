/**
 * 打包前置步骤：把 Electron 原始主程序的资源（图标、产品名、版本信息）
 * 改写成「刷题库」。
 *
 * 为什么需要：本机没有管理员权限 / 开发者模式，electron-builder 在准备
 * winCodeSign 工具时会因 macOS 符号链接解压失败而中止，只能关闭
 * signAndEditExecutable。关掉之后 electron-builder 不再改写 exe 资源，
 * 内层 exe 就保留 Electron 官方的 ProductName = "Electron"，
 * 于是任务管理器、属性、安全提示、通知里都会显示 Electron。
 *
 * 这里用 rcedit 直接改 node_modules/electron/dist/electron.exe，
 * 再配合 package.json 的 build.electronDist 指向该目录，
 * 打包时就复制这份已改好的文件。
 */
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.join(__dirname, "..");
const EXE = path.join(ROOT, "node_modules", "electron", "dist", "electron.exe");
const ICO = path.join(ROOT, "assets", "icon.ico");
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));

function findRcedit() {
  const candidates = [];
  if (process.env.RCEDIT) candidates.push(process.env.RCEDIT);
  candidates.push(path.join(ROOT, "node_modules", "rcedit", "bin", "rcedit-x64.exe"));
  candidates.push(path.join(ROOT, "node_modules", "rcedit", "bin", "rcedit.exe"));

  const cache = path.join(process.env.LOCALAPPDATA || "", "electron-builder", "Cache", "winCodeSign");
  if (fs.existsSync(cache)) {
    for (const d of fs.readdirSync(cache)) {
      const dir = path.join(cache, d);
      if (!fs.statSync(dir).isDirectory()) continue;
      for (const f of ["rcedit-x64.exe", "rcedit-ia32.exe"]) {
        const p = path.join(dir, f);
        if (fs.existsSync(p)) candidates.push(p);
      }
    }
  }
  return candidates.find((p) => p && fs.existsSync(p)) || null;
}

function main() {
  if (process.platform !== "win32") {
    console.log("[patch-electron] 非 Windows，跳过");
    return;
  }
  if (!fs.existsSync(EXE)) {
    console.error("[patch-electron] 找不到 " + EXE + "，请先 npm install");
    process.exit(1);
  }
  const rcedit = findRcedit();
  if (!rcedit) {
    console.warn("[patch-electron] 未找到 rcedit，跳过资源改写（打包后仍会显示 Electron）");
    return;
  }

  const version = PKG.version || "1.0.0";
  const args = [
    EXE,
    "--set-icon", ICO,
    "--set-file-version", version.includes(".") && version.split(".").length >= 4 ? version : version + ".0",
    "--set-product-version", version,
    "--set-version-string", "CompanyName", "local",
    "--set-version-string", "FileDescription", PKG.description || "刷题库",
    "--set-version-string", "ProductName", PKG.productName || "刷题库",
    "--set-version-string", "LegalCopyright", "Copyright (C) 2026",
    "--set-version-string", "OriginalFilename", (PKG.productName || "刷题库") + ".exe"
  ];

  console.log("[patch-electron] 使用 " + path.basename(rcedit) + " 改写 exe 资源");
  execFileSync(rcedit, args, { stdio: "inherit" });
  console.log("[patch-electron] 完成：" + (PKG.productName || "刷题库") + " " + version);
}

main();
