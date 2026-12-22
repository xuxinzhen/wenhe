# 稳核 Plank — 小米 14 Pro 安卓 APK 打包与安装指南

本工程已完成 **Capacitor Android 原生套壳配置**（`android/` 目录），并专门针对小米 14 Pro 做了以下原生适配：
- 全程沉浸暗黑状态栏与底部导航栏（`#0B0D10`），启动无白屏闪烁、无任何浏览器地址栏
- 自动保持训练期间屏幕常亮（`FLAG_KEEP_SCREEN_ON`）与竖屏锁定
- WebView 免阻断播放呼吸节奏音效与中文语音提醒
- 已替换全套暗黑荧光绿原生桌面图标，应用内自动隐藏多余的“下载/全屏”按钮

---

## 方式一：免装 Android Studio，云端一键出 APK（最推荐）

项目已内置 `.github/workflows/build-android-apk.yml` 自动打包工作流：
1. 在 AI Studio 右上角点击 **Export / Download**（或 **Save to GitHub**）将项目推送到你的 GitHub 仓库（公开或私有仓库均可）。
2. 打开仓库的 **Actions** 标签页，点击 **Build Android APK (Xiaomi 14 Pro)** → 点右侧 **Run workflow**（首次推送后也会自动触发）。
3. 等待约 2 分钟编译完成，在底部 **Artifacts** 点击下载 **WenHePlank-Android-APK**，解压得到 `app-debug.apk`。
4. 把 `app-debug.apk` 传到小米 14 Pro 点击安装（或在电脑连 USB 后执行 `adb install -r app-debug.apk`）。

---

## 方式二：在本机电脑直接通过 USB 装到小米 14 Pro

如果电脑已安装 **Node.js + JDK 21 + Android Studio / Android SDK**，并且小米 14 Pro 已连接 USB 并开启「USB 调试」和「USB 安装」：

```bash
# 1. 安装依赖并同步最新前端资源到安卓工程
npm install
npm run android:sync

# 2. 编译 Debug APK
cd android
./gradlew assembleDebug

# 3. 直接通过 USB 安装到小米 14 Pro
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

也可以直接用 **Android Studio** 打开 `android/` 文件夹，左上角选中你的 **Xiaomi 14 Pro** 设备后点击绿色 **Run (▶)** 按钮即可自动编译并安装启动。
