/**
 * 安卓端构建：同步前端资源 → 调 Gradle 打包 → 输出 apk。
 * 用法：node mobile/build.js
 */
const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFileSync } = require("child_process");

const MOBILE = __dirname;
const ROOT = path.join(MOBILE, "..");
const WWW = path.join(MOBILE, "www");
const ANDROID = path.join(MOBILE, "android");
const ASSETS = path.join(ANDROID, "app", "src", "main", "assets", "www");

function findGradle() {
  if (process.env.GRADLE_BIN) return process.env.GRADLE_BIN;
  const base = path.join(os.homedir(), ".gradle", "wrapper", "dists");
  if (!fs.existsSync(base)) return null;
  for (const d of fs.readdirSync(base)) {
    if (!d.startsWith("gradle-")) continue;
    const distName = d.replace(/-bin$/, "");       // 解压后的目录名不带 -bin
    const hdir = path.join(base, d);
    for (const h of fs.readdirSync(hdir)) {
      const exe = path.join(hdir, h, distName, "bin", process.platform === "win32" ? "gradle.bat" : "gradle");
      if (fs.existsSync(exe)) return exe;
    }
  }
  return null;
}

function findJdk17() {
  if (process.env.JAVA_HOME && fs.existsSync(path.join(process.env.JAVA_HOME, "bin", "java.exe"))) {
    return process.env.JAVA_HOME;
  }
  const jdks = path.join(os.homedir(), ".jdks");
  if (fs.existsSync(jdks)) {
    for (const d of fs.readdirSync(jdks)) {
      if (/17|21/.test(d)) {
        const home = path.join(jdks, d);
        if (fs.existsSync(path.join(home, "bin", "java.exe"))) return home;
      }
    }
  }
  return null;
}

// 1. 解析规则单一来源：从 lib 同步到 www
fs.copyFileSync(path.join(ROOT, "lib", "parse-core.js"), path.join(WWW, "parse-core.js"));

// 2. 复制前端到 assets
fs.rmSync(ASSETS, { recursive: true, force: true });
fs.mkdirSync(ASSETS, { recursive: true });
let count = 0;
for (const f of fs.readdirSync(WWW)) {
  if (!/\.(html|css|js)$/.test(f)) continue;
  fs.copyFileSync(path.join(WWW, f), path.join(ASSETS, f));
  count++;
}
console.log(`[build] 已同步 ${count} 个前端文件到 assets/www`);

// 3. 定位 gradle 与 jdk
const gradle = findGradle();
if (!gradle) {
  console.error("[build] 未找到 gradle，请先安装或在环境变量 GRADLE_BIN 指定路径");
  process.exit(1);
}
const jdk = findJdk17();
console.log("[build] gradle:", gradle);
console.log("[build] jdk   :", jdk || "(使用系统默认)");

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
if (jdk) { env.JAVA_HOME = jdk; env.PATH = path.join(jdk, "bin") + path.delimiter + env.PATH; }

// 4. 打包
const args = ["-p", ANDROID, "assembleRelease", "--no-daemon", "--console=plain"];
try {
  execFileSync(gradle, args, { stdio: "inherit", env, shell: process.platform === "win32" });
} catch (e) {
  console.error("[build] Gradle 构建失败");
  process.exit(1);
}

// 5. 收集产物
const apk = path.join(ANDROID, "app", "build", "outputs", "apk", "release", "app-release.apk");
if (!fs.existsSync(apk)) {
  console.error("[build] 未找到 apk：", apk);
  process.exit(1);
}
const outDir = path.join(MOBILE, "dist");
fs.mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, "刷题库.apk");
fs.copyFileSync(apk, out);
const mb = (fs.statSync(out).size / 1024 / 1024).toFixed(2);
console.log(`[build] 完成：${out}（${mb} MB）`);
