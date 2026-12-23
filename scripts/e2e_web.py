# -*- coding: utf-8 -*-
"""E2E test of the WenHe home server + video-coached 居家三件套 via Playwright."""
import os, sys, time, json
from playwright.sync_api import sync_playwright

BASE = "http://localhost:8788"
VIDEO = r"C:/Users/lizhu/Desktop/新建文件夹/369a934a91b2f346af7e68dcf0c75c54.mp4"
SHOTS = r"C:/Users/lizhu/Desktop/wenhe/docs/shots"
os.makedirs(SHOTS, exist_ok=True)
PHONE = "13700003333"

def shot(page, name):
    page.screenshot(path=os.path.join(SHOTS, name), full_page=False)
    print("  shot:", name)

def group_stepper(page, title):
    # innermost rounded card that contains the title and the 组数 label
    cards = page.locator("div.rounded-2xl", has_text=title)
    n = cards.count()
    for i in range(n - 1, -1, -1):
        c = cards.nth(i)
        try:
            if c.locator("span", has_text="组数").count() > 0 and c.locator("button").count() == 4:
                return c
        except Exception:
            pass
    return None

def set_stepper(page, title, sets=None, reps=None):
    card = group_stepper(page, title)
    if card is None:
        print("  !! stepper card not found for", title)
        return False
    btns = card.locator("button")
    vals = card.locator("span.tabular-nums")
    def val(idx):
        try:
            return int(vals.nth(idx).inner_text().strip())
        except Exception:
            return None
    if sets is not None:
        for _ in range(12):
            v = val(0)
            if v is None or v <= sets:
                break
            btns.nth(0).click()
            page.wait_for_timeout(60)
    if reps is not None:
        for _ in range(40):
            v = val(1)
            if v is None or v <= reps:
                break
            btns.nth(2).click()
            page.wait_for_timeout(60)
    print("  stepper", title, "=>", val(0), val(1))
    return True

def wait_text(page, text, timeout=20000):
    page.get_by_text(text, exact=False).first.wait_for(state="visible", timeout=timeout)

def run_step_video(page, exercise_label, start_sec, wait_reps=None, wait_hold=None, extra_manual=0, max_wait=30):
    """Drive one active set in video-file simulation mode."""
    print(f"[step] {exercise_label} start={start_sec}s")
    wait_text(page, "视频文件模拟", 15000)
    page.get_by_role("button", name="视频文件模拟").click()
    page.wait_for_timeout(200)
    # set start second first (before picking file so the session starts at that offset)
    start_input = page.locator('input[type="number"]').first
    start_input.fill(str(start_sec))
    page.wait_for_timeout(200)
    page.locator('input[type="file"]').set_input_files(VIDEO)
    # wait for live
    wait_text(page, "视频陪练 · 实时识别", 15000)
    print("  live at", time.strftime("%H:%M:%S"))
    t0 = time.time()
    last = None
    while time.time() - t0 < max_wait:
        txt = page.locator("canvas").first.evaluate("el => el.parentElement.innerText")
        if txt != last:
            last = txt
            print("  overlay:", " | ".join(x.strip() for x in txt.split("\n") if x.strip())[:160])
        if wait_reps is not None and f"{wait_reps:02d}" in txt:
            print("  reached reps", wait_reps)
            break
        if wait_hold is not None and wait_hold in txt:
            print("  reached hold", wait_hold)
            break
        page.wait_for_timeout(500)
    # parse current / target from the overlay and top up with manual clicks
    import re
    txt = page.locator("canvas").first.evaluate("el => el.parentElement.innerText")
    m = re.search(r"(\d{2})\s*/\s*(\d+)", txt)
    if m and wait_reps is not None:
        cur, tgt = int(m.group(1)), int(m.group(2))
        print("  parsed", cur, "/", tgt)
        while cur < tgt:
            page.get_by_role("button", name="手动计 1 次").click()
            page.wait_for_timeout(140)
            cur += 1
        print("  manual topped up to", cur)

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, args=[
        "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream",
        "--autoplay-policy=no-user-gesture-required",
    ])
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                              is_mobile=True, has_touch=True, locale="zh-CN")
    page = ctx.new_page()
    console_errors = []
    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: console_errors.append("PAGEERROR: " + str(e)))
    tts_requests = []
    page.on("request", lambda r: tts_requests.append(r.url) if "/api/tts" in r.url else None)

    print("[1] open login page")
    page.goto(BASE, wait_until="domcontentloaded")
    wait_text(page, "手机号登录", 15000)
    page.wait_for_timeout(600)
    shot(page, "01_login.png")

    print("[2] login with phone", PHONE)
    page.fill("#login-phone", PHONE)
    page.get_by_role("button", name="进入训练").click()
    wait_text(page, "今日训练", 20000)
    page.wait_for_timeout(1200)
    shot(page, "02_home.png")
    token = page.evaluate("() => JSON.parse(localStorage.getItem('wenhe_auth_v2')||'{}').token")
    print("  token?", bool(token), "| user chip visible:", page.get_by_text("137****3333").count())
    # verify state synced to server
    page.wait_for_timeout(1500)
    st = page.evaluate("""async () => { const a = JSON.parse(localStorage.getItem('wenhe_auth_v2')); const r = await fetch('/api/state', {headers:{Authorization:'Bearer '+a.token}}); return await r.json(); }""")
    print("  server state exists:", bool(st.get("state")), "version:", (st.get("state") or {}).get("version"))

    print("[3] open 微调目标与音效 to shrink targets (1 set, 5 reps)")
    page.get_by_role("button", name="微调目标与音效").click()
    page.wait_for_timeout(500)
    ok1 = set_stepper(page, "1. 标准俯卧撑", sets=1, reps=5)
    ok2 = set_stepper(page, "2. 靠墙仰卧摸腿", sets=1, reps=5)
    shot(page, "03_settings_sheet.png")
    page.get_by_role("button", name="完成设置").click()
    page.wait_for_timeout(500)

    print("[4] launch video-coached trio")
    page.get_by_role("button", name="开始视频陪练（三件套 · 摄像头计数）").click()
    wait_text(page, "晚间居家三件套", 10000)
    page.wait_for_timeout(400)
    shot(page, "04_overlay_prep.png")
    page.get_by_role("button", name="立即开始").click()
    page.wait_for_timeout(600)
    shot(page, "05_pushup_starting.png")

    # ---- pushup: real video frames from 4.5s => 3 reps, then 2 manual => 5
    run_step_video(page, "标准俯卧撑", 4.5, wait_reps=3, extra_manual=2, max_wait=26)
    shot(page, "06_pushup_live.png")
    print("  waiting for auto finish after reaching target...")
    wait_text(page, "组间休息", 8000)
    shot(page, "07_rest.png")
    page.get_by_role("button", name="跳过休息开始").click()
    page.wait_for_timeout(700)

    # ---- crunch: video from 31s => 3 reps (situp segment), then 2 manual
    run_step_video(page, "靠墙仰卧摸腿", 31.0, wait_reps=3, extra_manual=2, max_wait=28)
    shot(page, "08_crunch_live.png")
    wait_text(page, "组间休息", 8000)
    page.get_by_role("button", name="跳过休息开始").click()
    page.wait_for_timeout(700)

    # ---- plank: video from 49s => hold; finish early via button
    run_step_video(page, "标准平板支撑", 49.0, wait_hold="00:08", max_wait=24)
    shot(page, "09_plank_live.png")
    page.get_by_role("button", name="结束平板并结算").click()
    wait_text(page, "今晚三件套全部完成", 10000)
    page.wait_for_timeout(500)
    shot(page, "10_summary.png")

    print("[5] confirm & save to calendar")
    page.get_by_role("button", name="确认并自动写入今日日历").click()
    page.wait_for_timeout(2500)
    shot(page, "11_after_save.png")
    toast = page.get_by_text("已自动写入今日日历", exact=False).count()
    print("  toast visible:", toast > 0)
    st2 = page.evaluate("""async () => { const a = JSON.parse(localStorage.getItem('wenhe_auth_v2')); const r = await fetch('/api/state', {headers:{Authorization:'Bearer '+a.token}}); return await r.json(); }""")
    s = st2.get("state") or {}
    print("  server state: records=", len(s.get("records", [])), "strengthLogs=", len(s.get("strengthLogs", [])))
    for l in s.get("strengthLogs", []):
        print("    log", l.get("exerciseId"), [x.get("reps") for x in l.get("sets", [])])
    print("  tts requests:", len(tts_requests), tts_requests[:3])
    print("  console errors:", console_errors[:8])

    print("[6] reload: session + server state persist")
    page.reload(wait_until="domcontentloaded")
    wait_text(page, "今日训练", 15000)
    page.wait_for_timeout(1500)
    print("  logged in after reload:", page.get_by_text("137****3333").count() > 0)
    shot(page, "12_after_reload.png")

    print("[7] logout -> back to login")
    page.once("dialog", lambda d: d.accept())
    page.get_by_role("button", name="当前用户 137****3333，点击退出").click()
    page.wait_for_timeout(1000)
    print("  login page shown:", page.get_by_text("手机号登录").count() > 0)
    shot(page, "13_logged_out.png")
    browser.close()
print("DONE")
