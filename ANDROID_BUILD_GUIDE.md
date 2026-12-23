# 稳核 Plank — 安卓 APK 套壳打包与安装指南

> 新架构下 **APK 只是套壳**：WebView 启动后直接加载家里电脑上的本机服务地址（`https://<电脑 Tailscale 地址>:8787`），
> 页面、接口、视频识别、TTS 全部由电脑提供。APK 内不再包含业务逻辑，电脑端更新后 App 无需重装。
> 电脑在校园网 / 宽带 NAT 后，手机用蜂窝网络时也能访问：手机安装 **Tailscale** 并登录同一账号、打开连接开关即可。

## 0. 先启动电脑端服务

```bash
# 项目根目录（Windows 可双击 start-wenhe.bat）
python -m server
```

终端会打印 `【手机 / APK 访问 · 跨网络可用】` 下的 HTTPS 地址，例如 `https://100.125.195.65:8787`（MagicDNS 域名 `https://xxz.taild7b688.ts.net:8787` 也可用），记下这个地址。
首次在手机上使用前，请按 `README.md` 的「手机端一次性准备」安装 `server/certs/wenhe-ca.crt`
（APK 的 WebView 通过 `network_security_config.xml` 信任用户 CA；不装 CA 会白屏/拒绝加载）。

套壳已配置的原生能力：
- 沉浸暗黑状态栏/导航栏（`#0B0D10`）、竖屏锁定、训练期间屏幕常亮
- `CAMERA` 权限 + WebView `getUserMedia`（视频陪练采集摄像头）
- `usesCleartextTraffic` + 用户 CA 信任（`res/xml/network_security_config.xml`）
- 应用内隐藏多余的「下载/全屏」入口

---

## 方式一：GitHub Actions 云端出 APK（推荐，无需本机装 Android 环境）

1. 把项目推送到 GitHub 仓库（公开或私有均可）。
2. 打开仓库 **Actions** → 选择 **Build Android APK Shell (WenHe)** → **Run workflow**。
3. 在 `server_url` 输入框填入你的电脑服务地址，例如 `https://100.125.195.65:8787`（Tailscale IP 或 MagicDNS 域名，必须是 HTTPS 地址，否则摄像头不可用；该地址需与电脑启动时终端打印的一致）。
4. 约 2 分钟编译完成，在 **Artifacts** 下载 **WenHePlank-Android-APK**，解压得到 `app-debug.apk`。
5. 传到手机安装（或 `adb install -r app-debug.apk`）。手机安装 Tailscale 并打开连接后即可打开 App；首次打开前先装好 `wenhe-ca.crt`。

> 地址变了怎么办？重新跑一次 workflow 填新地址即可；或者手机浏览器直接访问新地址（纯 HTML 无需 APK）。Tailscale IP 在同一台电脑上是固定的，一般不需要重打 APK。

---

## 方式二：本机编译（需要 Node.js 22 + JDK 21 + Android SDK）

```bash
npm install --legacy-peer-deps
npm run build

# 指定电脑服务地址（二选一）
# PowerShell:
$env:WENHE_SERVER_URL="https://100.125.195.65:8787"; npx cap sync android
# bash:
WENHE_SERVER_URL="https://100.125.195.65:8787" npx cap sync android

cd android
./gradlew assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

也可以直接用 Android Studio 打开 `android/` 目录，选设备后点 Run。

配置说明：
- 地址来自 `capacitor.config.ts` 的 `server.url`（环境变量 `WENHE_SERVER_URL`，未设置时默认 `https://100.125.195.65:8787`，即本机 Tailscale IP）。
- `npx cap sync android` 会按当前配置重写 `android/app/src/main/assets/capacitor.config.json`，并保留 `AndroidManifest.xml` 与 `res/xml/network_security_config.xml` 中的原生改动。
- 真机排查：若 WebView 打不开页面，先用手机浏览器打开同一 `https://<IP>:8787` 确认证书已信任；若摄像头无画面，到系统设置里给「稳核Plank」授予相机权限。
