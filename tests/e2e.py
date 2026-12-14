# -*- coding: utf-8 -*-
"""WisdomCampus E2E 测试套件（Playwright，真实浏览器、真实时间、真实网络）。
覆盖：查库优先链路、星轨、步骤级证据徽章、沉浸式刷、模块网格与表单校验、
hash 路由、移动端、reduced-motion 降级、课表、手册搜索、eval 自测入口、隐私弹窗。
运行：python tests/e2e.py   （需先 python -m http.server 3000）
结果：终端输出 + tests/e2e-results.json
"""
import json, time, sys, os
from urllib.parse import quote
from playwright.sync_api import sync_playwright

BASE = os.environ.get("WC_BASE_URL", "http://localhost:3000")
OUT = {}
results = []

def run(name, fn):
    start = time.time()
    try:
        fn()
        results.append({"name": name, "pass": True, "ms": int((time.time() - start) * 1000)})
        print(f"PASS  {name}")
    except Exception as e:
        results.append({"name": name, "pass": False, "error": str(e)[:200], "ms": int((time.time() - start) * 1000)})
        print(f"FAIL  {name}: {str(e)[:160]}")

with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge", headless=True)

    # ---------- 桌面上下文 ----------
    ctx = browser.new_context(viewport={"width": 1440, "height": 960})
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)[:150]))

    def fresh(url):
        page.goto(url, wait_until="domcontentloaded")

    # 1. 首页加载无 JS 错误
    def t01():
        fresh(BASE + "/")
        page.wait_for_selector(".welcome, #welcome", timeout=10000)
        page.wait_for_timeout(1500)
        assert not errors, f"JS errors: {errors[:2]}"
    run("01 首页加载无 JS 错误", t01)

    # 2. 查库优先：手册里有的问题先出库内答案卡 + 三选项
    def t02():
        fresh(BASE + "/?q=" + quote("挂科了怎么办"))
        page.wait_for_selector(".orbit", timeout=15000)
        page.wait_for_selector(".library-first", timeout=25000)
        for sel in ["[data-act=resolved]", "[data-act=want-ai]", "[data-act=publish]"]:
            assert page.locator(f".library-first {sel}").count() > 0, f"缺少选项: {sel}"
    run("02 查库优先：库内答案卡 + 三选项", t02)

    # 3. 星轨：候选卡出现；点「换 AI 学长说说看」后收缩成统计行
    def t03():
        fresh(BASE + "/?q=" + quote("怎么开在读证明"))
        page.wait_for_selector(".orbit", timeout=15000)
        page.wait_for_selector(".orbit-cand", timeout=25000)
        want_ai = page.locator(".library-first [data-act=want-ai]")
        if want_ai.count():
            want_ai.first.click()
        page.wait_for_selector(".orbit.settle", timeout=60000)
        s = page.locator(".orbit-sum").inner_text()
        assert "已比对" in s and "命中" in s, f"摘要异常: {s[:60]}"
    run("03 星轨：候选卡 + 收缩统计", t03)

    # 4. 步骤级证据徽章：AI 回答完成后每步有「手册依据/AI 推测」标注
    def t04():
        fresh(BASE + "/?q=" + quote("想换宿舍"))
        page.wait_for_selector(".library-first, .reply", timeout=25000)
        want_ai = page.locator(".library-first [data-act=want-ai]")
        if want_ai.count():
            want_ai.first.click()
        page.wait_for_selector(".step-ev:not([hidden])", timeout=60000)
        n = page.locator(".step-ev:not([hidden])").count()
        assert n >= 1, "没有步骤徽章"
        note = page.locator(".refs-note").inner_text()
        assert "步有手册依据" in note, f"refsNote 缺统计: {note}"
    run("04 步骤级证据徽章（手册依据/AI 推测）", t04)

    # 5. 沉浸式刷：进入 → 翻页 → 退出
    def t05():
        fresh(BASE + "/#plaza")
        page.wait_for_selector("#flowOpen", timeout=15000)
        page.locator("#flowOpen").click()
        page.wait_for_selector(".flow-feed:not([hidden])", timeout=10000)
        page.mouse.wheel(0, 900)
        page.wait_for_timeout(900)
        page.keyboard.press("Escape")
        page.wait_for_timeout(600)
        assert page.locator("#flowFeed").is_hidden(), "Esc 未退出"
    run("05 沉浸式刷：进入/滚轮翻页/Esc 退出", t05)

    # 6. 沉浸式刷翻页引导
    def t06():
        fresh(BASE + "/#plaza")
        page.wait_for_selector("#flowOpen", timeout=15000)
        page.locator("#flowOpen").click()
        page.wait_for_selector(".flow-next-hint", timeout=10000)
        assert "下一题" in page.locator(".flow-next-hint").first.inner_text(), "缺翻页引导"
    run("06 沉浸式刷翻页引导", t06)

    # 7. 模块网格 30 个工具
    def t07():
        fresh(BASE + "/#toolbox")
        page.wait_for_selector("#moduleGrid .module-card", timeout=15000)
        n = page.locator("#moduleGrid .module-card").count()
        assert n >= 30, f"工具数不足: {n}"
    run("07 模块网格 30 个工具", t07)

    # 8. 模块表单真实校验：填超范围值（99 人）提交，显示 solutions.js 抛出的真实错误
    def t08():
        fresh(BASE + "/#toolbox")
        page.wait_for_selector("#moduleGrid .module-card", timeout=15000)
        card = page.locator("#moduleGrid .module-card", has_text="小组作业").first
        card.scroll_into_view_if_needed()
        card.evaluate("el => el.click()")
        page.wait_for_selector(".standard-field-form input", timeout=15000)
        page.fill(".standard-field-form input", "99")   # 超出 1–12 范围
        page.locator(".standard-field-form button").first.evaluate("el => el.click()")
        page.wait_for_selector(".field-error:not(:empty)", timeout=8000)
        err = page.locator(".field-error").inner_text()
        assert "1–12" in err or "整数" in err, f"错误文案异常: {err}"
    run("08 模块表单真实校验", t08)

    # 9. hash 路由直达
    def t09():
        for h in ["#plaza", "#toolbox", "#me"]:
            fresh(BASE + "/" + h)
            page.wait_for_timeout(1200)
            active = page.locator(f".rail-nav [data-view={h[1:]}].on, .rail-nav [data-toolbox].on")
            assert active.count() >= 1, f"{h} 未激活"
    run("09 hash 路由 #plaza/#toolbox/#me", t09)

    # 10. 课表 demo 加载
    def t10():
        fresh(BASE + "/?demo=1#timetable")
        page.wait_for_timeout(3000)
        assert page.locator(".tt-card .tt-course, .tt-card [class*=course], .tt-card table, .tt-grid").count() > 0 or "高数" in page.locator("#ttCard").inner_text(), "示例课表未加载"
    run("10 课表示例加载", t10)

    # 11. 手册搜索过滤
    def t11():
        fresh(BASE + "/#toolbox")
        page.wait_for_selector("#toolList .hb-item", timeout=20000)
        before = page.locator("#toolList .hb-item").count()
        assert before >= 50, f"手册条目过少: {before}"
        page.fill("#handbookSearch", "转专业")
        page.wait_for_timeout(900)
        after = page.locator("#toolList .hb-item").count()
        assert 0 < after < before, f"过滤异常: {before} -> {after}"
    run("11 手册搜索过滤", t11)

    # 12. eval 页自测入口
    def t12():
        fresh(BASE + "/eval/")
        page.wait_for_selector("#try-btn", timeout=10000)
        page.fill("#try-input", "奖学金评定流程")
        with ctx.expect_page() as newp:
            page.click("#try-btn")
        np = newp.value
        assert "q=" in np.url, "自测未跳转到真实产品"
        np.close()
    run("12 eval 页评委自测入口", t12)

    # 13. 隐私弹窗
    def t13():
        fresh(BASE + "/")
        page.wait_for_timeout(1200)
        page.click("#privacyBtn")
        page.wait_for_selector("#privacyModal:not([hidden])", timeout=5000)
        page.click("#privacyClose")
        page.wait_for_timeout(400)
        assert page.locator("#privacyModal").is_hidden(), "隐私弹窗未关闭"
    run("13 隐私弹窗开关", t13)

    # 14. 发帖 AI 润色入口（查库优先卡 → 发到广场 → 润色预览或诚实降级）
    def t14():
        fresh(BASE + "/?q=" + quote("食堂吃出头发"))
        page.wait_for_selector(".library-first, .reply", timeout=25000)
        pub = page.locator("[data-act=publish]").first
        pub.evaluate("el => el.click()")
        # 发帖表单挂在 thread-foot（可能在视口外），用 attached 判断；AI 润色预览则要真实调代理
        page.wait_for_selector(".publish, #pubSubmit", timeout=25000, state="attached")
    run("14 发帖 AI 润色/降级链路", t14)

    ctx.close()

    # ---------- 移动端上下文 ----------
    mctx = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True)
    mpage = mctx.new_page()

    # 15. 移动端 390px 无横向溢出 + 底部导航
    def t15():
        mpage.goto(BASE + "/", wait_until="domcontentloaded")
        mpage.wait_for_timeout(2000)
        overflow = mpage.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        assert overflow <= 1, f"横向溢出 {overflow}px"
        assert mpage.locator("#tabbar button").count() >= 4, "底部导航缺失"
    run("15 移动端 390px 无溢出 + Tab 导航", t15)

    # ---------- reduced-motion 上下文 ----------
    rctx = browser.new_context(viewport={"width": 1440, "height": 960}, reduced_motion="reduce")
    rpage = rctx.new_page()

    # 16. reduced-motion：星轨 Canvas 隐藏，直接静态候选卡
    def t16():
        rpage.goto(BASE + "/?q=" + quote("四六级怎么报名"), wait_until="domcontentloaded")
        rpage.wait_for_selector(".orbit", timeout=15000)
        rpage.wait_for_timeout(2500)
        vis = rpage.locator(".orbit-canvas").is_visible()
        assert not vis, "reduced-motion 下 Canvas 应隐藏"
    run("16 reduced-motion 星轨降级", t16)

    mctx.close(); rctx.close()
    browser.close()

passed = sum(1 for r in results if r["pass"])
total = len(results)
OUT = {"passed": passed, "failed": total - passed, "total": total, "results": results, "base": BASE}
with open(os.path.join(os.path.dirname(__file__), "e2e-results.json"), "w", encoding="utf-8") as f:
    json.dump(OUT, f, ensure_ascii=False, indent=1)
print(f"\nE2E: {passed}/{total} passed")
sys.exit(0 if passed == total else 1)
