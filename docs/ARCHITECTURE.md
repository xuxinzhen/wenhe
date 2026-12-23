# 稳核 WenHe 架构改造说明

> 从「单机离线 PWA + 整套前端打进 APK」改造为「**本机作为 server，App 只是套壳，纯 HTML 也能访问，手机号即用户 ID，视频陪练进入居家三件套**」。

---

## 1. 原项目分析

### 1.1 技术栈

| 层 | 技术 |
|---|---|
| 前端 | React 19 + TypeScript + Vite 8 + Tailwind CSS 4 + lucide-react + motion |
| 状态 | 全部在 `localStorage`（`wenhe_plank_state_v1`），单用户；身材照片在 IndexedDB |
| 音频 | `audioCoach.ts`（WebAudio 节拍/呼吸音）+ `voicePackPlayer.ts`（播放 `public/voices/<pack>/` 下 48 条真人语音 mp3，Web Speech 兜底） |
| 离线 | `vite-plugin-pwa` service worker + `dist-single/wenhe-plank-standalone.html` 单文件版 |
| 安卓 | Capacitor 7，`android/` 工程把 `dist/` 整体打进 WebView；CI 用 GitHub Actions 出 debug APK |
| 数据 | `plankData.ts`（30 天挑战/计划）、`parkWorkoutData.ts`（公园动作库）、`dailyCoach.ts`（每日处方）、`voicePacks.ts`（两套语音包文案） |

`src/` 约 1.5 万行，核心模块：

| 文件 | 行数 | 职责 |
|---|---|---|
| `App.tsx` | 919 | 顶层状态、训练完成结算、三 Tab 路由 |
| `components/TrainView.tsx` | 1172 | 今日训练：公园处方、**晚间居家三件套入口**、目标微调面板 |
| `components/HomeGuidedWorkoutOverlay.tsx` | 1345 | **三件套跟练**：按 `repCycleMs` 节拍计时计数 + 语音包 cue + 组间休息 + 结算 |
| `components/CalendarHubView.tsx` | 1985 | 日历打卡、身材照片、备份导入导出 |
| `components/ActiveWorkoutOverlay.tsx` | 913 | 平板支撑计时器（自由/倒计时/挑战） |
| `components/GuideView.tsx` | 665 | 动作姿势库与视频教程 |
| `utils/storage.ts` | 431 | `StoredAppState` 读写与统计（PB、连续天数、7 天曲线） |

### 1.2 原有三件套跟练方式

`HomeGuidedWorkoutOverlay` 用**固定节拍计时**驱动：俯卧撑 3.2 s/次、靠墙摸腿 2.9 s/次（可慢/标准/快三档），到点就 +1 并播报 `rep_N`，平板支撑用 `setInterval` 每秒倒计时；结束后把组数/次数/平板秒数写回 `App` 并落到 localStorage。它没有任何视觉识别——动作是否标准、次数是否真实全靠用户自己。

### 1.3 原有架构的痛点

1. **单机单用户**：一个浏览器 localStorage 只存一个人，换手机/清缓存就丢，家人共用一部手机数据混在一起。
2. **APK 重**：前端整包打进 APK，每次改页面/加功能都要重新构建、安装 APK；无法利用家里电脑的算力。
3. **无实时动作解析**：只有预设语音和节拍，不能根据真实动作计数、纠姿。
4. **能力无法扩展**：所有逻辑在浏览器里，Python 生态的姿态估计模型（MediaPipe 等）用不上。

---

## 2. 新架构总览

```
                        ┌──────────────────────────── 家里这台电脑（唯一服务端）────────────────────────────┐
                        │  python -m server  (FastAPI + uvicorn, 单进程)                                   │
  手机 Chrome (纯HTML) ──┼─► :8787 HTTPS ── StaticFiles 托管 dist/ (React SPA)                              │
  手机 APK (Capacitor  ──┼─►            ── /api/auth/login   手机号 → HMAC token（30 天）                    │
  WebView 套壳，仅加载   │              ── /api/state        GET/PUT 用户 StoredAppState（SQLite）          │
   https://<Tailscale>:8787) │              ── /ws/coach        二进制 JPEG 帧 → MediaPipe Pose → 状态/事件       │
                        │              ── /api/tts?text=   离线 SAPI 合成 wav（缓存）                       │
  电脑浏览器 localhost ──┼─► :8788 HTTP  ── 同一套 API（localhost 属安全上下文，摄像头可用）                  │
                        │  server/data/wenhe.db（users / user_states / coach_sessions / kv）                │
                        │  server/certs/（本地 CA + 服务器证书，自动按局域网 IP 签发）                        │
                        └──────────────────────────────────────────────────────────────────────────────────┘
```

### 2.1 职责边界

| 组件 | 负责 | 不负责 |
|---|---|---|
| **本机 server** | 托管前端页面、手机号身份、按用户存状态、**实时姿态识别与动作状态机**、离线 TTS 合成 | 不存摄像头画面、不依赖公网 |
| **前端 SPA** | UI、录音播放、摄像头采集与 JPEG 编码、登录态与状态同步 | 不做姿态推理（全部在服务端） |
| **APK 套壳** | 一个 WebView 加载 `WENHE_SERVER_URL`（HTTPS） | 不打包业务逻辑，服务端更新即生效 |
| **纯 HTML** | 浏览器直接访问同一地址 | 无需安装任何东西 |

### 2.2 新增目录

```
server/
├─ __main__.py        # 入口：HTTPS 8787 + 后台 HTTP 8788，打印访问地址与证书路径
├─ app.py             # FastAPI：REST + WebSocket + 静态托管 + 启动预热
├─ auth.py            # 手机号归一化、HMAC token 签发/校验
├─ store.py           # SQLite（WAL 级锁，线程安全）
├─ certs.py           # cryptography 生成本地 CA + 带 Tailscale/LAN SAN 的服务器证书
├─ netinfo.py         # Tailscale 地址探测（CLI/网卡回退）+ 其他局域网 IP
├─ tts.py             # pyttsx3(SAPI Huihui) 单工作线程合成、裁静音、wav 缓存、预热常用句
└─ coach/             # 从 wenhe-coach 原型迁移的姿态引擎
   ├─ pose_engine.py  # MediaPipe Pose Landmarker (BlazePose full, VIDEO 模式, CPU)
   ├─ features.py     # 33 关键点 → 躯干投影长度/肘角/手臂伸展/手腕可见度 + EMA(0.45)
   ├─ analyzer.py     # 规则状态机（俯卧撑 / 仰卧起坐 / 平板），新增单动作过滤与实时阈值
   └─ session.py      # 一次 WS 会话 = 一组动作：推帧 → 状态 + 事件
```

---

## 3. 手机号登录与多用户数据

### 3.1 身份模型

- `POST /api/auth/login { phone }`：正则归一化（去空格/横线/`+86`），6–15 位数字；**不发短信、无密码**。
- 首次出现自动建 `users` 行（`created_at`、`last_login_at`、`login_count`），手机号就是主键/唯一 ID。
- 返回 `token = base64(phone.exp.sig)`，`sig = HMAC-SHA256(secret, phone.exp)[:32]`，密钥持久化在 SQLite `kv` 表，重启不失效，有效期 30 天。
- 所有 `/api/state`、`/api/me`、`/ws/coach` 都要求 token；无效返回 401 / WS close 4401。

### 3.2 状态同步策略

```
登录 ──► 先读本地缓存 wenhe_plank_state_v2:<phone> 立即渲染
      └─► GET /api/state
            ├─ 服务端有：hydrateStoredState() 归一化后覆盖本地（服务端为准）
            └─ 服务端无（该手机号首次登录）：把本地缓存/默认状态 PUT 上去做初始化
每次 appState 变化 ──► 立即写本地缓存 + 650ms 防抖 PUT /api/state
页面隐藏/关闭       ──► pagehide / visibilitychange 时 keepalive PUT 兜底
服务不可达          ──► 标记「离线 · 仅本机缓存」，本地功能照常，恢复后再同步
```

- 退出登录会先 flush 一次状态，再清 token 与内存状态，回到登录页。
- 同一手机号换设备登录，数据从服务端恢复；不同手机号互不可见。
- 身材照片仍存本机浏览器 IndexedDB（体积大，未上服务端），这是当前已知边界。

### 3.3 数据库表

| 表 | 字段 | 说明 |
|---|---|---|
| `users` | phone PK, created_at, last_login_at, login_count | 手机号唯一 ID |
| `user_states` | phone PK, state_json, updated_at | 每个用户的 `StoredAppState` 整包 JSON |
| `coach_sessions` | id, phone, exercise, reps, hold_sec, frames, started_at, ended_at, summary_json | 每次视频陪练一组的记录（可查历史/复盘） |
| `kv` | key, value | token_secret 等 |

---

## 4. 接口一览

| 方法 | 路径 | 鉴权 | 说明 |
|---|---|---|---|
| GET | `/api/health` | 否 | 版本、模型、Tailscale 状态、访问地址（Tailscale 优先）、用户数、dist 是否就绪 |
| POST | `/api/auth/login` | 否 | `{phone}` → `{token, phone, masked, is_new, user}` |
| GET | `/api/me` | Bearer | 用户信息 + 是否已有状态 + 最近视频陪练记录 |
| GET | `/api/state` | Bearer | `{state, updated_at}`（无则 state=null） |
| PUT | `/api/state` | Bearer | `{state}`，>4MB 拒绝；返回 `updated_at` |
| GET | `/api/coach/sessions` | Bearer | 视频陪练历史 |
| GET | `/api/certs/wenhe-ca.crt` | 否 | 下载本机根证书 |
| GET | `/api/tts?text=` | 否 | 返回 wav（按文本哈希缓存，`immutable`） |
| WS | `/ws/coach?token=&exercise=&target=` | query token | 实时视频陪练 |
| GET | `/` | 否 | 托管 `dist/` 的 React SPA |

### 4.1 WebSocket 协议

```
客户端 ──► 文本 {"action":"finish"} | {"action":"ping"}
客户端 ──► 二进制 JPEG 帧（约 12 fps，长边 640，quality 0.62）
服务端 ──► {"type":"ready", exercise, label, kind, fps_hint}
服务端 ──► {"type":"state", t, exercise, kind, ok, ready, phase, reps, hold, form,
            metrics, events[], fps, pose_ms, frames}
服务端 ──► {"type":"summary", reps, hold, frames, events[], segments[]}   (收到 finish 后)
服务端 ──► {"type":"error", message}
```

`events[]` 沿用原型的教练事件：`rep`（带 `rep_total` 全局计数）、`form`（纠姿，`speak` 为短口语）、`praise`、`milestone`、`segment_start`、`segment_end`。

---

## 5. 视频陪练（居家三件套）

### 5.1 前端交互（`HomeGuidedWorkoutOverlay`）

- `HomeGuidedConfig.coachMode: 'voice' | 'video'`，由 `TrainView` 两个按钮决定（视频陪练为主 CTA，免看屏语音为次按钮）。
- 三件套的步骤、组间休息、结算、写入日历全部沿用原流程；**仅把「计数来源」从节拍定时器换成服务端状态**：
  - `videoMode` 时跳过 reps 节拍 `useEffect` 与 plank 倒计时 `useEffect`；
  - `useVideoCoach` 在 `phase==='active' && !isPaused && !waitingLeadIn` 时开启：`getUserMedia({facingMode:'environment', 720×1280, 15fps})` → 离屏 canvas 缩放/JPEG → WS 发送；同一 canvas 同步绘制到可见 `<canvas>` 做预览；
  - **全屏摄像头**：`videoMode && phase==='active'` 时整个 overlay 改为沉浸布局——`<canvas>` `absolute inset-0` **铺满整屏**（390×844 手机上 390×844），竖屏流用 `object-cover`（保留完整纵向视野、只裁左右两侧），横屏流先用 `object-contain` 并提示竖放；顶栏（退出/标题/节奏/静音）、左上阶段与指标、底部计数/纠姿气泡/「手动计 1 次」、底部暂停/完成按钮全部改为悬浮叠层；对焦/画面/镜头/视频模拟收进右上角「对焦 / 画面」浮层抽屉；重复的大号遥测区与语音字幕条在该阶段隐藏；
  - **对焦 / 视野控制**：`useVideoCoach.camera` 读取 `track.getCapabilities()` 的 `focusMode / focusDistance / zoom`，支持「自动 / 单次 / 手动」对焦（单次也可轻点画面触发）、手动焦距滑块、视野缩放滑块、一键重置；桌面摄像头等不支持的设备会显示提示。近距离对不上焦或拍不全全身时，可单次对焦 / 拉广角 / 把手机放远；
  - **系统相机级广角视野（竖屏 3:4 + 0.6x 超广角）**：`getUserMedia` 请求 `960×1280 + aspectRatio 0.75`（竖屏 3:4，用满传感器纵向视野，接近系统相机拍照模式）；若浏览器仍返回横屏流，会尝试 `applyConstraints` 纠正并在手机端提示「请竖放手机」，面板里还有「旋转 90°」兜底；若 `zoom` 能力支持 `min < 1`（如 0.6x 超广角），默认把倍率拉到最广（等同系统相机 0.6x），面板提供 `0.6x 广角 / 1x` 快捷按钮与滑块；多后置镜头机型会列出「镜头」按钮可切换；
  - **系统相机级广角视野（竖屏 3:4 + 0.6x 超广角）**：`getUserMedia` 请求 `960×1280 + aspectRatio 0.75`（竖屏 3:4，用满传感器纵向视野，接近系统相机拍照模式）；若浏览器仍返回横屏流，会尝试 `applyConstraints` 纠正并在手机端提示「请竖放手机」，面板里还有「旋转 90°」兜底；若 `zoom` 能力支持 `min < 1`（如 0.6x 超广角），默认把倍率拉到最广（等同系统相机 0.6x），面板提供 `0.6x 广角 / 1x` 快捷按钮与滑块；多后置镜头机型会列出「镜头」按钮可切换；
  - 背压：每帧 `inFlight`，收到 state 才发下一帧；服务端落后 >2.5 s 自动丢弃在途标记；
  - 收到 `rep` 事件：用语音包 `rep_N` 报数（沿用最后 3 个/最后 1 个/过半提示的优先级逻辑）+ 节拍音；
  - 收到 `form / praise / milestone / segment_start`：优先按事件里的 `voice_key`（`coach_*`）播放**语音包固定音频**（`local-sapi` 本地合成包 / 后续替换为真人语音）；若 `voice_key` 缺失（如未覆盖的语句）才回退 `new Audio('/api/tts?text=...')` 服务端动态合成。若语音包正在报数则顺延 650ms 再播纠姿提示；舞台气泡同时展示长句；
  - 视频专属提示：视频流 `live` 后播 `coach_camera_ready`；连续 4 s 未检测到人（12 s 冷却）播 `coach_no_person`；平板保持阶段在 7 s / 17 s / 27 s 播 `plank_breath` / `plank_posture` 陪伴语音（错开 5/10/15/20 s 里程碑）；
  - `state.reps` 达到目标 → 900ms 后自动 `finishRepStep`；平板 `state.hold >= target` → 600ms 后 `finishPlankStep`；
  - 兜底：**「手动计 1 次」**（本地偏移量叠加，避免与服务端计数互相覆盖）、**「改用语音节奏」**（摄像头失败时无缝降级）、**「视频文件模拟」**（选本地视频 + 起始秒，桌面演示/无摄像头测试走同一条识别链路）；
  - 非 HTTPS 页面（手机 HTTP 访问）会明确提示原因并引导改用 `https://<Tailscale IP>:8787` 或视频模拟。
- 退出/切步骤时 hook 清理：发送 `finish`、停止 MediaStream、关闭 WS；服务端把该组写入 `coach_sessions`。

### 5.2 服务端会话（`server/coach/session.py`）

- 每个 WS 连接一个 `CoachSession(exercise, target)`，独立 `PoseEngine`（MediaPipe Pose Landmarker full，VIDEO 模式，CPU 单线程约 15–19 ms/帧）。
- 动作映射：`pushup → pushup`、`crunch → situp`、`plank → plank`；`Analyzer(expected=...)` 忽略其它动作族帧，避免误开段。
- **实时自适应**：
  - `fps_ema` 实时估计，`VOTE_WINDOW / OPEN_FRAMES / SWITCH_FRAMES / GAP_FRAMES` 按 30fps 基准等比缩放；
  - `situp` 的 GAP 放宽到 1.7 s（低帧率下躺姿/卷起帧会间歇低于阈值），`plank` GAP 放宽到 1.2 s（防止一次姿态丢失把一组平板切成两段）；
  - 俯卧撑深度/锁肘/对称/节奏、起坐幅度/借力、平板前滑斜率/晃动等纠姿规则与阈值仍在 `analyzer.py` 的 `CFG` 中，可按现场调。
- 计数累计：`total_reps` 跨段累计，段被关闭重开不会把组内计数清零；`hold_total` 同理。
- **镜头倍率自适应**：客户端在摄像头就绪后通过 WS 文本消息 `{"action":"scale","value":<zoom>}` 告知当前镜头倍率（0.6 = 超广角、1.0 = 主摄）；`Analyzer._rescale` 以画面中心为基准把 `tl / dy / sh_y / hip_y / sh_dy_lr` 等归一化特征乘以 `1/scale` 映射回 1x 参考空间，阈值保持不变。实测（参考视频缩小到 0.6x 模拟超广角）：不发 `scale` 时俯卧撑 0 次，发 `scale=0.6` 后恢复 3 次（与 1x 一致）。
- **镜头倍率自适应**：客户端在摄像头就绪后通过 WS 文本消息 `{"action":"scale","value":<zoom>}` 告知当前镜头倍率（0.6 = 超广角、1.0 = 主摄）；`Analyzer._rescale` 以画面中心为基准把 `tl / dy / sh_y / hip_y / sh_dy_lr` 等归一化特征乘以 `1/scale` 映射回 1x 参考空间，阈值保持不变。实测（参考视频缩小到 0.6x 模拟超广角）：不发 `scale` 时俯卧撑 0 次，发 `scale=0.6` 后恢复 3 次（与 1x 一致）。
- 每帧回传 `metrics`（深度/肘角/节奏/幅度/前滑/晃动）供舞台小标签实时显示。

### 5.4 语音体系（固定语音包 + 本地合成 → 真人语音替换）

- **唯一台词清单**：`src/data/voice_scripts.json`（77 条 = 核心流程 23 + 视频陪练固定提示 29 + 报数 25），前端 `voicePacks.ts` 与合成脚本 `scripts/build_voice_pack.py` 共用；可读版见 [`docs/VOICE_SCRIPT.md`](VOICE_SCRIPT.md)。
- **视频陪练的提示全部固定化**：`analyzer.py` 的事件带 `voice_key="coach_*"`，`speak` 为固定短句（去掉「第 N 个」变量），HUD `text` 仍可带数字；这样真人语音只需按 29 条固定短句 + 25 条报数录制，不用逐次重录。
- **本地合成包 `local-sapi`**（默认语音包）：`python scripts/build_voice_pack.py` 读取 JSON，用 Windows SAPI Huihui（rate=205，逐句新建 engine，裁静音 + 峰值归一化）合成到 `public/voices/local-sapi/<id>.wav`，并写 `manifest.json`；`/voices/` 静态托管，PWA 运行时缓存 mp3/wav/json。
- **回退规则**（`voicePackPlayer.resolveClipUrl`）：旧的内置 48 条 mp3 包（知夏 / 小核）没有 `coach_*` 文件，遇到 `coach_*` 自动回退到 `local-sapi` 的同名 wav；自定义导入包缺条同理；`system-tts` 走 Web Speech；`/api/tts` 仅作动态兜底。
- **后续显卡生成真人语音**：按 `VOICE_SCRIPT.md` 的 id 批量生成 `<id>.wav|mp3`（推荐 24kHz 单声道），可覆盖 `public/voices/local-sapi/`（`ext` 改 mp3 若用 mp3）重新 `npm run build`，或在 App「语音资源包 → 导入自定义语音包」多选导入即时切换（按文件名自动匹配，缺失自动补齐）。

### 5.3 实测（Ryzen 7 6800H，CPU，参考视频 720×1280）

| 项目 | 结果 |
|---|---|
| 姿态推理 | 12–19 ms/帧（12 FPS 流下 `pose_ms` 12–17 ms） |
| 俯卧撑（4.5–15.5 s，12 fps 流） | 3 次（3.34 / 5.58 / 7.66 s），首帧纠姿 praise、深度/肘角/对称/节奏指标齐全 |
| 仰卧起坐（31–45 s，12 fps 流） | 3 次（4.5 / 7.34 / 9.16 s），第 3 次触发「起身再高一点」 |
| 平板支撑（49–61.5 s，12 fps 流） | 保持 10.3 s，3 s 时检出前滑并提示，5 s / 10 s 里程碑触发，离姿后自动结算 |
| 过渡段（24–32 s、45–50 s） | 0 次误计 |
| 浏览器端到端（Playwright，390×844 移动视口） | 登录 → 三件套视频模式 → 视频模拟推流 → 俯卧撑识别 3 次 + 手动补计 → 自动进组间休息 → 下一项 → 仰卧起坐识别 3 次 + 纠姿气泡 → 状态 PUT 到服务端；`12 FPS`、`16 ms` 实时显示正常 |
| 登录/同步 | 新手机号自动建用户；状态 PUT/GET 正常；错误 token 401；非法手机号 400；TTS 返回 60 KB wav |
| 语音事件 | 视频流回放验证：`segment_start→coach_pushup_start/crunch/plank`、`praise→coach_praise_*`、`form→coach_situp_amp / coach_plank_slide`、`milestone→coach_plank_5s`、`segment_end→coach_*_done`、`session_end→coach_session_end`，`speak` 与 77 条清单文本一致 |

---

## 6. 网络访问（Tailscale 优先）、HTTPS 与 APK 套壳

### 6.0 为什么是 Tailscale

实际使用场景：电脑在清华校园网（NAT 后面，`183.173.x.x` 这类地址手机用蜂窝网络不可达），手机和电脑不在同一局域网；两端都装了 Tailscale。因此网络层采用 **Tailscale 优先**：

- `server/netinfo.py`：`tailscale_info()` 先调 `tailscale ip -4` / `tailscale status --json`（取 `TailscaleIPs` 与 `DNSName`，即 MagicDNS 名 `xxz.taild7b688.ts.net`），CLI 不可用时回退到 psutil 扫网卡找 `100.64.0.0/10` 地址；`other_lan_ips()` 取其余局域网地址；`all_ips()` 把 Tailscale IP 排第一。
- 服务监听 `0.0.0.0`，天然覆盖 Tailscale 虚拟网卡，无需额外端口转发或公网 IP。
- 手机端安装 Tailscale、登录同一账号并打开连接开关后，直接用 `https://100.125.195.65:8787`（或 MagicDNS 域名）访问；校园网 Wi-Fi 切换、手机切 4G/5G 都不影响。
- Tailscale 隧道本身是 WireGuard 加密，但**应用层仍用 HTTPS**：因为浏览器/WebView 只在安全上下文暴露摄像头 API（见 6.1）。

### 6.1 为什么必须 HTTPS

浏览器/WebView 只在**安全上下文**（`https://` 或 `localhost`）暴露 `navigator.mediaDevices.getUserMedia`。手机通过 `http://<IP>:8787` 打开页面时摄像头 API 不存在，所以服务端默认同时开：

- `https://<Tailscale IP / MagicDNS / 局域网 IP>:8787`（摄像头可用，主入口）
- `http://<IP>:8788`（HTTP 兜底 / 本机 localhost 调试）

`server/certs.py` 首次启动自动生成：本地 CA（`wenhe-ca.crt`，10 年）+ 由 CA 签发的服务器证书（SAN 含 `localhost`、Tailscale IP、MagicDNS 域名、`127.0.0.1`、所有局域网网卡 IP）。地址变化时自动重签服务器证书，CA 不变；若某次启动时 Tailscale 暂时未运行，会保留 `san.txt` 里上一次的 Tailscale SAN，避免证书来回重签。`/api/health` 返回 `tailscale` 状态、`primary_url`、`tailscale_urls` 与按 Tailscale 优先排序的 `https_urls`。

### 6.2 APK 套壳

- `capacitor.config.ts`：`server.url = process.env.WENHE_SERVER_URL || 'https://100.125.195.65:8787'`（本机 Tailscale IP）、`cleartext: true`、`allowMixedContent: true`。APK 启动后 WebView 直接加载本机服务地址，页面、接口、WebSocket 全部来自电脑。
- `AndroidManifest.xml`：新增 `CAMERA` 权限、`usesCleartextTraffic="true"`、`networkSecurityConfig`。
- `res/xml/network_security_config.xml`：信任 `system` + `user` 证书（手机安装 `wenhe-ca.crt` 后 WebView 即信任本机 HTTPS）。
- 构建：
  ```bash
  npm run build
  # Windows PowerShell: $env:WENHE_SERVER_URL="https://100.125.195.65:8787"
  npx cap sync android
  cd android && ./gradlew assembleDebug
  ```
  或在 GitHub Actions 手动触发 `Build Android APK Shell (WenHe)`，在输入框填你的服务地址。
- 因为 APK 不含业务代码，之后改页面/改识别规则只需要更新电脑上的服务（`npm run build` 或直接改 `server/`），**手机端无需重装**。

### 6.3 手机端一次性准备

1. 手机安装 **Tailscale**，登录与电脑相同的账号，打开连接开关；电脑端 Tailscale 保持运行，启动 `start-wenhe.bat`，记下打印的 `https://<Tailscale IP>:8787`（MagicDNS 域名也可用）。
2. 手机浏览器打开 `https://<Tailscale IP>:8787/api/certs/wenhe-ca.crt` → 下载并安装 `wenhe-ca.crt`（设置 → 安全 → 安装 CA 证书）。
3. 重新打开 `https://<Tailscale IP>:8787` → 输入手机号 → 进入 → 三件套「开始视频陪练」。登录页底部会显示 `Tailscale 已连接 · 100.x` 或未连接提示。
4. 想用 APK：把 CI 产出的 APK 装上即可（APK 里的地址在打包时由 `WENHE_SERVER_URL` 决定，默认即本机 Tailscale IP）。
5. 同一 Wi-Fi 下也可用局域网地址兜底（Tailscale 未开时），但跨网络必须开 Tailscale。

---

## 7. 局限与后续

1. **识别阈值来源**：规则阈值来自参考视频（头端俯拍、单人、瑜伽垫）标定；「靠墙仰卧摸腿」与原型的「仰卧起坐」姿态接近但并非完全一致，真实使用若漏计/多计，可在 `server/coach/analyzer.py` 的 `CFG` 调 `SITUP_*` / `PUSH_*` / `PLANK_*`，或先用手动补计兜底。
2. **机位敏感**：头端沿身体纵轴俯拍时看不到矢状面（塌腰/撅臀无法判断），建议侧前方 45° 机位可显著提升纠姿覆盖面（需相应重标阈值）。
3. **单机算力**：CPU 上 MediaPipe full 约 15–19 ms/帧，单路 12 fps 很轻松；多手机同时视频陪练会排队，必要时可换 `pose_landmarker_lite` 或加会话队列。
4. **APK 未在本机编译验证**：当前机器没有 JDK / Android SDK，APK 的构建由仓库内的 GitHub Actions 工作流完成；Android 侧改动为配置级（清单权限、网络安全配置、Capacitor 远程地址）。
5. **HTTPS 证书**：手机必须安装并信任本地 CA；不装 CA 时浏览器可手动「继续访问」，但 APK WebView 会拒绝加载。
6. **身材照片**仍只存在浏览器 IndexedDB，未随手机号同步到服务端。
7. **TTS 音色**：默认 `local-sapi` 语音包是 Windows SAPI Huihui 本地合成（机械感明显，用于先确认台词内容与节奏）；确定台词后按 `docs/VOICE_SCRIPT.md` 用显卡 TTS 生成真人语音整包替换即可，`/api/tts` 仅作未覆盖语句的动态兜底。

---

## 8. 本次改动文件清单

| 文件 | 类型 | 说明 |
|---|---|---|
| `server/**` | 新增 | 本机服务端：认证、存储、证书、TTS、姿态分析会话、WebSocket |
| `src/api/server.ts` | 新增 | 前端 API/WS/TTS 客户端与 token 存储 |
| `src/components/LoginView.tsx` | 新增 | 手机号登录页 |
| `src/components/VideoCoachStage.tsx` | 新增 | 视频陪练舞台（沉浸式预览/计数/纠姿气泡/对焦与视野控制/视频模拟/降级） |
| `src/hooks/useVideoCoach.ts` | 新增 | 摄像头采集 → JPEG → WS 的实时链路 + 对焦/缩放控制 |
| `src/components/HomeGuidedWorkoutOverlay.tsx` | 修改 | 三件套接入 `coachMode`，视频模式替换节拍计数 |
| `src/components/TrainView.tsx` | 修改 | 三件套入口：视频陪练主按钮 + 免看屏语音次按钮 |
| `src/App.tsx` | 修改 | 登录门禁、按用户本地缓存、服务端状态同步、用户信息/退出 |
| `src/utils/storage.ts` | 修改 | `stateKeyFor(phone)`、`hydrateStoredState()` 归一化 |
| `vite.config.ts` | 修改 | 开发代理 `/api`、`/ws` → 本机 8788 |
| `capacitor.config.ts` / `android/**` | 修改 | APK 改为远程套壳，相机权限、网络安全配置 |
| `.github/workflows/*.yml` | 修改 | 支持传入 `server_url` 构建套壳 APK |
| `start-wenhe.bat`、`README.md`、`docs/ARCHITECTURE.md`、`scripts/e2e_web.py` | 新增 | 启动脚本、文档、端到端测试 |
