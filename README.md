# 稳核 WenHe · 居家三件套 + 视频陪练（本机服务架构）

稳核是一个面向家庭场景的居家训练应用：**手机/浏览器只是屏幕和摄像头，家里这台电脑是唯一的服务端与算力中心**。

- 📱 **纯 HTML 访问**：手机或电脑浏览器打开 `https://<电脑 Tailscale 地址>:8787` 即可使用（无需装任何 App）
- 🌐 **跨网络访问（Tailscale）**：电脑在校园网 / 家里宽带后面，手机用蜂窝网络也能连——手机和电脑都装 Tailscale 并登录同一账号，通过 `100.x.y.z:8787`（或 MagicDNS 域名）直连，**不需要在同一局域网**
- 🧩 **APK 只是套壳**：Capacitor WebView 直接加载上面的地址，不含业务逻辑，服务端升级后 App 不用重新发版
- 👤 **手机号登录**：输入手机号即可进入，无需验证码/密码，手机号只作为唯一 ID 区分用户，数据按用户存本机 SQLite
- 🎥 **视频陪练进三件套**：居家三件套（俯卧撑 / 靠墙仰卧摸腿 / 平板支撑）支持摄像头实时识别——**自动计数、姿势纠正、打气鼓励、里程碑报时**；所有提示音都来自统一语音包（默认 `local-sapi` 本地合成，77 条固定台词，后续可整包替换为显卡生成的真人语音）

> 详细设计、原项目分析与实测数据见 [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)；APK 打包见 [`ANDROID_BUILD_GUIDE.md`](ANDROID_BUILD_GUIDE.md)。

---

## 快速开始

### 1. 启动本机服务（Windows 一键）

双击项目根目录的 **`start-wenhe.bat`**，或在终端执行：

```bash
# 需要 Python 3.11（已装 mediapipe / fastapi / opencv 等，见 server/requirements.txt）
python -m server
```

启动后终端会打印可用地址，例如：

```
【手机 / APK 访问 · 跨网络可用】
  1) 手机安装 Tailscale 并登录同一账号、打开连接开关（无需与电脑同一 Wi-Fi）
  2) 手机浏览器 / APK 打开:  https://100.125.195.65:8787
     MagicDNS 域名 (备用):  https://xxz.taild7b688.ts.net:8787
  3) 首次使用安装根证书:    server/certs/wenhe-ca.crt

【同一局域网兜底】
  同一 Wi-Fi 访问:  https://183.173.111.179:8787
本机浏览器调试 (localhost):  http://localhost:8788
```

### 2. 手机/电脑打开

| 场景 | 地址 | 说明 |
|---|---|---|
| 手机浏览器 / APK（任意网络） | `https://<Tailscale IP>:8787` 或 `https://<MagicDNS 域名>:8787` | **推荐**。手机打开 Tailscale 后跨网络可达；HTTPS 安全上下文，摄像头可用 |
| 手机浏览器 / APK（同一 Wi-Fi） | `https://<电脑局域网 IP>:8787` | 兜底：Tailscale 未开时同 Wi-Fi 可用 |
| 电脑本机调试 | `http://localhost:8788` | localhost 属于安全上下文，摄像头也可用 |
| 手机纯 HTTP 兜底 | `http://<Tailscale IP>:8788` | 能登录、能语音跟练，但浏览器禁止摄像头（可切「语音节奏」） |

**手机端一次性准备（Tailscale + 根证书）**

0. 手机安装 **Tailscale**，登录与电脑**同一个账号**，打开 Tailscale 连接开关（手机顶部出现 VPN 钥匙图标）。电脑端 Tailscale 保持运行即可。
1. 手机浏览器打开 `https://<Tailscale IP>:8787/api/certs/wenhe-ca.crt` 下载 `wenhe-ca.crt`（或在电脑上把 `server/certs/wenhe-ca.crt` 传到手机）
2. 系统设置 → 安全/隐私 → 加密与凭据 → **安装证书 → CA 证书** → 选择 `wenhe-ca.crt`
3. 重新打开 `https://<Tailscale IP>:8787`，输入手机号 → 进入训练

> 证书 SAN 已包含电脑的 Tailscale IP、MagicDNS 域名和所有网卡 IP；局域网 IP 变化会自动重签服务器证书（CA 不变，手机无需重装）。Tailscale 开启时 `tailscale ip -4` 就是那串 `100.x.y.z`。

### 3. 开始视频陪练

首页「今日训练」→ 晚间**居家三件套**卡片：

- 点 **「开始视频陪练（三件套 · 摄像头计数）」**：倒计时结束后自动开启摄像头，画面实时送到电脑识别，逐次报数、纠姿、打气，平板支撑按识别到的保持时间计时
  - 进入计数阶段后**摄像头画面铺满整个屏幕**（竖屏流按高度铺满、只裁左右两侧），顶栏、计数、纠姿气泡、暂停/完成按钮都悬浮在画面上，不占预览空间；
  - 右上角 **「对焦 / 画面」** 浮层抽屉：支持自动连续对焦、单次对焦（也可直接轻点画面）、手动焦距滑块、视野缩放滑块和一键重置——近距离对不上焦或拍不全全身时直接调；电脑摄像头不支持网页调焦时会给出提示，把手机放远一点即可
  - **视角对齐系统相机**：摄像头按竖屏 3:4（960×1280）采集；手机开放 0.6x 超广角时自动默认拉到最广（等同系统相机 0.6x），面板里可切「0.6x 广角 / 1x」、切换多个后置镜头、旋转画面；如果预览仍是横屏小条，按提示把手机**竖起来竖放**即可
  - **视角对齐系统相机**：摄像头按竖屏 3:4（960×1280）采集；手机开放 0.6x 超广角时自动默认拉到最广（等同系统相机 0.6x），面板里可切「0.6x 广角 / 1x」、切换多个后置镜头、旋转画面；如果预览仍是横屏小条，按提示把手机**竖起来竖放**即可
- 点 **「免看屏语音跟练（不用摄像头）」**：保留原来的纯语音节奏模式
- 没有摄像头 / 想演示：视频陪练页里切到 **「视频文件模拟」**，选一段本地视频并设置起始秒，即可走同一套识别链路

### 4. 语音体系（先体验本地合成 → 再换真人语音）

- **统一台词清单**：[`docs/VOICE_SCRIPT.md`](docs/VOICE_SCRIPT.md)（可读版）/ `src/data/voice_scripts.json`（唯一事实来源，共 **77 条**）：
  - 核心流程 23 条（开场、倒数、转场、过半、平板倒数、休息、通关等，语音跟练模式用）
  - 视频陪练固定提示 29 条（开始、纠姿、表扬、平板 5/10/15/20/30/45/60 秒里程碑、完成、摄像头就绪、未检测到人）——原带「第 N 个」的语句已拆成固定短句 + 报数 `rep_N`，方便真人一次性录完
  - 报数 1–25 共 25 条
- **默认语音包 `local-sapi`（体验版）**：已用 Windows 本地 SAPI 合成好全部 77 条 wav，位于 `public/voices/local-sapi/`（约 9 MB，22050Hz 单声道）。登录后直接进「视频陪练」即可体验整套语音；在「语音资源包」里可逐条试听视频陪练提示、或切回原来的知夏 / 小核语音包（它们缺的 `coach_*` 提示会自动用 `local-sapi` 补齐）。
- **重新生成 / 调整语速**：
  ```bash
  python scripts/build_voice_pack.py              # 只补缺失条目
  python scripts/build_voice_pack.py --force      # 全部重合成（约 12 秒）
  python scripts/build_voice_pack.py --only coach_plank_10s,coach_plank_15s --force
  python scripts/build_voice_pack.py --rate 190   # 更慢更稳
  ```
- **之后换显卡真人语音**：按 `docs/VOICE_SCRIPT.md` 的 `id` 批量生成 `<id>.wav`（或 `.mp3`），二选一：
  1. 覆盖 `public/voices/local-sapi/` 同名文件后 `npm run build`（若用 mp3，把 `src/data/voicePacks.ts` 中 `local-sapi` 的 `ext` 改为 `'mp3'`）；
  2. 在 App「语音资源包 → 导入自定义语音包」多选导入，按文件名自动匹配 77 条并即时切换，缺失条目自动用内置语音补齐。

---

## 目录结构

```
wenhe/
├─ server/                    # 本机服务端（Python FastAPI，单进程）
│  ├─ app.py                  # 静态站点 + REST + WebSocket + TTS
│  ├─ auth.py                 # 手机号唯一 ID + HMAC token
│  ├─ store.py                # SQLite：users / user_states / coach_sessions / kv
│  ├─ certs.py                # 本地 CA + 服务器证书自动签发（SAN 含 Tailscale IP/MagicDNS + 局域网 IP）
│  ├─ netinfo.py              # 网络探测：Tailscale 优先（CLI / 网卡 100.x 回退），其余局域网 IP
│  ├─ tts.py                  # 离线 SAPI 语音合成（wav 缓存）
│  ├─ coach/                  # 实时动作识别（复用 wenhe-coach 姿态引擎）
│  │  ├─ pose_engine.py       # MediaPipe Pose Landmarker (BlazePose full, CPU)
│  │  ├─ features.py          # 33 点 → 视角鲁棒特征 + EMA 平滑
│  │  ├─ analyzer.py          # 规则状态机：俯卧撑 / 仰卧起坐 / 平板支撑
│  │  └─ session.py           # 单次 WebSocket 会话：推帧 → 状态/事件
│  ├─ models/pose_landmarker_full.task
│  ├─ data/                   # 运行期生成：wenhe.db（已 gitignore）
│  ├─ certs/                  # 运行期生成：CA 与服务器证书（已 gitignore）
│  └─ requirements.txt
├─ src/                       # 前端（React 19 + Vite + Tailwind 4）
│  ├─ api/server.ts           # 登录 / 状态同步 / WS / TTS 客户端
│  ├─ components/LoginView.tsx
│  ├─ components/VideoCoachStage.tsx   # 视频陪练舞台（预览 + 计数 + 纠姿气泡）
│  ├─ hooks/useVideoCoach.ts  # 摄像头采集 → JPEG → WebSocket → 状态/事件
│  ├─ components/HomeGuidedWorkoutOverlay.tsx  # 三件套（video / voice 双模式）
│  └─ …（其余原有训练、日历、姿势模块保持不变）
├─ android/                   # Capacitor 安卓套壳工程
├─ scripts/e2e_web.py         # Playwright 端到端测试（登录 → 视频陪练 → 同步）
├─ scripts/build_voice_pack.py # 本地 SAPI 合成完整语音包（读取 voice_scripts.json）
├─ src/data/voice_scripts.json # 统一语音台词清单（77 条，唯一事实来源）
├─ docs/VOICE_SCRIPT.md       # 台词清单可读版（给显卡生成真人语音用）
├─ docs/ARCHITECTURE.md       # 架构与设计说明
├─ capacitor.config.ts        # 套壳指向本机服务地址（WENHE_SERVER_URL）
├─ start-wenhe.bat            # Windows 一键启动服务
└─ dist/                      # 前端构建产物（由 server 静态托管）
```

## 常用命令

```bash
npm install --legacy-peer-deps      # 安装前端依赖
npm run build                       # 构建 dist/（服务端直接托管，无需重启）
python -m server                    # 启动本机服务（HTTPS 8787 + HTTP 8788）
python -m server --no-https         # 只开 HTTP（8787），摄像头不可用
python -m server --no-tts           # 关闭服务端 TTS
python -m server --reset-certs      # 重新生成本地 CA 与服务器证书
```

## 数据与隐私

- 所有数据（训练记录、30 天挑战、语音设置、视频陪练会话记录）只保存在**这台电脑**的 `server/data/wenhe.db` 与浏览器本地缓存里，不上传任何云端。
- 摄像头画面只在 Tailscale 加密隧道（WireGuard）/ 局域网内传到这台电脑做姿态识别，**不落盘、不录像**。
- 同一台服务器可以给全家每个人用各自手机号登录，数据互不干扰。
