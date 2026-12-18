# 刷题库（ShuaTiKu）

离线刷题软件，包含 Windows 桌面版（Electron）与安卓版（WebView 壳）。支持导入外部题库文件（`.docx` / `.txt` / `.md` / `.json`），不内置任何题库。

## 功能

### 通用

- **题库解析**：一个文件 = 一个题库；支持 Word（.docx）、纯文本（.txt / .md）、JSON，自动识别填空 / 单选 / 多选 / 简答及多选答案
- **练习方式**：顺序练习、随机测试、错题重做、收藏重做；可按题型分类筛选、限定每次题量
- **答题交互**：选择题点击选项即判分；填空、简答题先写再看参考答案并自评对错，点错可随时改判
- **错题本 / 收藏夹**（按题库独立）：关键词搜索、单题备注、手动移出、清空、「练习这些」
- **错题连对移出**：错题连续答对 3 次自动移出错题本（中途答错清零重来），错题卡片显示「连对 n/3」进度
- **结果与重练**：结果页显示正确率、题量、对错与用时；「练本次错题」只重练本场答错的题
- **答题记录**：按次保存开始 / 结束时间、用时、题量、正确率、结算前错题本与收藏夹题数、本次增减与命中情况，支持单条删除与清空

### 桌面版

- 启动时扫描题库文件夹（默认 `文档\刷题库题库`），可在设置中切换路径、重新扫描、打开文件夹
- 右上角「导入题库」直接选择文件复制进题库文件夹
- 关闭窗口可选退出或隐藏到系统托盘（双击托盘图标恢复）
- 自定义答题快捷键（确认 / 下一题、显示参考答案、自评答错、选项起始键）
- 「题库格式」一键复制格式说明到剪贴板

### 安卓版

- 通过系统文件选择器导入题库，同名题库会更新并重置该题库的错题与收藏
- 设置内可查看已导入题库并删除（同时清除对应记录）
- 返回键分级处理：答题中确认退出、设置页返回首页、首页连按两次退出
- 题库、错题、收藏、笔记、答题记录全部保存在本机

## 项目结构

```
main.js / preload.js          Electron 主进程与预加载脚本
renderer/                     桌面版界面（HTML / CSS / JS）
lib/parse-core.js             题库解析规则（桌面版与安卓版共用）
lib/parse.js                  桌面版文件读取（docx 解包、编码识别）
lib/smoke.js 等               开发期自检脚本
assets/                       应用图标与托盘图标
samples/示例题库.json          简易示例题库（JSON 格式）
docs/                         使用说明（桌面版）与安装说明（安卓版）
mobile/www/                   安卓版前端页面
mobile/android/               安卓工程（WebView 壳，Java）
mobile/build.js               安卓端构建脚本
scripts/patch-electron.js     桌面版打包前改写 Electron 主程序资源
build.ps1 / 一键打包.bat       桌面版一键打包脚本
```

## 环境要求

- Windows 10 / 11
- Node.js 18+（开发与桌面版打包）
- 安卓端打包需要 JDK 17 与 Gradle（`mobile/build.js` 会自动在 `~/.jdks` 与 `~/.gradle/wrapper/dists` 中查找）

## 运行

```bash
npm install
npm start
```

## 打包

### 桌面版

```bash
npm run dist
```

或直接运行 `一键打包.bat`（调用 `build.ps1`）。打包脚本会：

1. 确认 `刷题库` 进程未在运行
2. 清理旧的 `dist/`，执行 `npm run dist` 生成便携版 exe
3. 把旧的 `D:\_自制软件\输出区\刷题库\刷题库.exe` 归档到 `D:\_自制软件\完成区\旧版本\刷题库\刷题库_<时间戳>.exe`
4. 输出新版本到 `D:\_自制软件\输出区\刷题库\刷题库.exe`
5. 清理 `dist/` 构建产物

### 安卓版

```bash
node mobile/build.js
```

脚本会先把 `lib/parse-core.js` 同步到 `mobile/www/`，再调用 Gradle 执行 `assembleRelease`，输出 `mobile/dist/刷题库.apk`；发布时复制到 `D:\_自制软件\输出区\刷题库\刷题库.apk`。

签名文件与口令不入库，需要在本地 `mobile/android/local.properties` 中填写（可参考以下项）：

```properties
sdk.dir=<Android SDK 路径>
shuatiku.storeFile=keystore/shuatiku.jks
shuatiku.storePassword=<keystore 口令>
shuatiku.keyAlias=<别名>
shuatiku.keyPassword=<密钥口令>
```

## 使用说明与题库格式

- 桌面版使用说明：[docs/使用说明.txt](docs/使用说明.txt)
- 安卓版安装说明：[docs/安装说明.txt](docs/安装说明.txt)
- 示例题库：[samples/示例题库.json](samples/示例题库.json)

题库支持三种写法：

1. **Word / 记事本按题号分段**：`一、填空题` 等小标题决定后续题型；`1.` 开头是题干，`A.` 开头是选项，`答案：` / `解析：` 单独成行
2. **一行一题（txt）**：`题型 | 题干 | 选项;选项 | 答案 | 解析`
3. **JSON**：`{ "title": "题库名", "questions": [ { "t": "single", "q": "题干", "o": ["选项1", "选项2"], "a": [1], "e": "解析" } ] }`

题型 `t`：`single` 单选 / `multi` 多选 / `fill` 填空 / `essay` 简答；`a` 为选项下标（从 0 开始，也可用字母 `"A"`）。

## 数据位置

- 桌面版：`%LOCALAPPDATA%\刷题库\`（设置、错题、收藏、笔记、错题连对计数、答题记录）。旧版本数据在 `%APPDATA%\刷题库\`，首次启动会自动复制过去
- 安卓版：本机应用数据（SharedPreferences / localStorage）
- 题库文件：桌面版默认读取 `文档\刷题库题库`（可在设置中修改）；安卓版由用户导入
- 仓库不包含题库数据、用户记录、签名文件与可执行文件

## License

[MIT](LICENSE)
