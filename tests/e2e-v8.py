"""
WisdomCampus v9.0 · 典藏学术编辑馆 + 6 大复杂工艺 + 零假数据 全量 E2E 验收套件 (12 项)
"""
import json
import os
import sys
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE = os.environ.get("WC_BASE_URL", "http://localhost:4173").rstrip("/")
OUT_DIR = Path(__file__).resolve().parent / "v8-screenshots"
OUT_DIR.mkdir(parents=True, exist_ok=True)

results = []


def record(name, fn):
    t0 = time.time()
    try:
        detail = fn()
        ms = round((time.time() - t0) * 1000)
        results.append({"name": name, "pass": True, "ms": ms, "detail": detail})
        print(f"PASS  [{ms:5d}ms] {name} - {detail}")
    except Exception as e:
        ms = round((time.time() - t0) * 1000)
        results.append({"name": name, "pass": False, "ms": ms, "error": str(e)})
        print(f"FAIL  [{ms:5d}ms] {name}: {e}")


with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge", headless=True)
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True)
    page = ctx.new_page()

    console_errors = []
    page_errors = []
    page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
    page.on("pageerror", lambda err: page_errors.append(str(err)))

    desktop_stats = {}

    # 01. 典藏亮色首屏 + 三校条款显微镜 + 真实三指标 + Sticky 滚动舞台
    def t01():
        t_start = time.time()
        page.goto(BASE + "/", wait_until="domcontentloaded")
        page.wait_for_selector("h1.heading-1", timeout=10000)
        first_ms = round((time.time() - t_start) * 1000)
        assert page.evaluate("() => document.documentElement.getAttribute('data-theme')") == "light", "默认应为典藏亮色主题"

        # 等待 Supabase 真库加载完成并驱动三校显微镜 + 数据碑（兼容 23,000+ 条全库实时拉取）
        page.wait_for_selector(".wb-school-col", timeout=15000)
        page.wait_for_function("() => document.getElementById('statAnswers')?.textContent?.includes(',')", timeout=45000)
        page.wait_for_timeout(500)

        ans = page.locator("#statAnswers").inner_text().strip()
        sch = page.locator("#statSchools").inner_text().strip()
        top = page.locator("#statTopics").inner_text().strip()
        desktop_stats["answers"] = ans
        desktop_stats["schools"] = sch
        desktop_stats["topics"] = top

        ans_num = int(ans.replace(",", ""))
        sch_num = int(sch.replace(",", ""))
        top_num = int(top.replace(",", ""))
        assert ans_num >= 8000, f"桌面答案数异常: {ans}"
        assert sch_num >= 160, f"桌面学校数异常: {sch}"
        assert top_num >= 60, f"桌面真实议题数异常: {top}"
        assert page.locator(".wb-school-col").count() == 3, "首屏三校显微镜应并排呈现 3 所真实高校"

        page.screenshot(path=str(OUT_DIR / "01-desktop-home-light.png"), full_page=False)

        # 验证显微镜点击切换议题（转专业门槛）
        page.locator("[data-wb-topic='14']").click()
        page.wait_for_timeout(350)
        assert "转专业" in page.locator("#heroWorkbench").inner_text()

        # 滚动到第 2 幕 Sticky 叙事舞台并点击步骤 2，截第 2 张图
        page.locator("#choreoSectionHost").scroll_into_view_if_needed()
        page.wait_for_timeout(400)
        page.locator("[data-choreo-step='1']").click()
        page.wait_for_timeout(350)
        assert "3 源交叉验真" in page.locator("#choreoVisualSlot").inner_text()
        page.screenshot(path=str(OUT_DIR / "02-desktop-scroll-choreo.png"), full_page=False)

        return f"首屏 {first_ms}ms，亮色典藏主题 + 三校显微镜 + Sticky 舞台，真库 {ans}/{sch}/{top}"
    record("01 典藏亮色首屏 + 三校显微镜 + Sticky 滚动舞台", t01)

    # 02. 一键圆形扩散切精密暗色 + 右侧 560px 分层毛玻璃检验抽屉
    def t02():
        page.evaluate("window.scrollTo(0, 0)")
        page.wait_for_timeout(200)
        page.locator("#navThemeBtn").click()
        page.wait_for_timeout(620)
        assert page.evaluate("() => document.documentElement.getAttribute('data-theme')") == "dark", "主题应切为深石墨暗色"

        # 点击显微镜第一列呼出右侧 560px 分层检验抽屉
        page.locator(".wb-school-col").first.click()
        page.wait_for_selector("#wcInspectorDrawer", timeout=6000)
        page.wait_for_timeout(350)
        assert "4 维可信度拆解" in page.locator("#wcInspectorDrawer").inner_text()

        # 切换抽屉 Tab 2（同题全国光谱与即时对比）
        page.locator("[data-insp-tab='spectrum']").click()
        page.wait_for_timeout(350)
        assert page.locator("[data-cmp-peer]").count() >= 5, "抽屉应展示同题全国高校光谱"
        page.locator("[data-cmp-peer]").first.click()
        page.wait_for_timeout(250)
        assert "抽屉内即时对比" in page.locator("#wcInspectorDrawer").inner_text()

        page.screenshot(path=str(OUT_DIR / "03-desktop-dark-inspector.png"), full_page=False)

        # 关闭抽屉并切回典藏亮色
        page.locator("#inspCloseBtn").click()
        page.wait_for_timeout(250)
        assert page.locator("#wcInspectorDrawer").count() == 0
        page.locator("#navThemeBtn").click()
        page.wait_for_timeout(600)
        assert page.evaluate("() => document.documentElement.getAttribute('data-theme')") == "light"
        return "圆形扩散深石墨暗色 + 560px 检验抽屉三栏与即时对比通过"
    record("02 圆形扩散切暗色 + 右侧 560px 分层检验抽屉", t02)

    # 03. 排雷 1：真实模拟断网（拦截 Supabase REST），严禁出现假学校与假 URL
    def t03():
        off_ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        op = off_ctx.new_page()
        op.route("**/rest/v1/handbook_answers**", lambda route: route.abort())
        op.goto(BASE + "/", wait_until="domcontentloaded")
        op.wait_for_selector("#heroOfflineBanner:not([hidden])", timeout=10000)
        body_txt = op.locator("body").inner_text()
        assert "离线" in body_txt, "断网应显示诚实离线提示"
        assert "edu.cn/campus/" not in op.content(), "严禁存在虚假 edu.cn/campus 链接"
        assert op.locator("#statAnswers").inner_text().strip() == "离线"
        assert "拒绝展示虚构样例" in op.locator("#heroWorkbench").inner_text()
        off_ctx.close()
        return "断网触发诚实离线诊断条与显微镜保护，零假学校/零假 URL"
    record("03 排雷 1：断网零假数据保护", t03)

    # 04. 反向提问 + 五阶段溯源脉络 + 清华补考精准命中 + 单行 Facet 筛选条
    def t04():
        page.evaluate("window.scrollTo(0, 0)")
        page.locator("#heroSearchInput").fill("能不能补考")
        page.locator("#heroAskBtn").click()
        page.wait_for_selector("#reverseAskBox", timeout=6000)
        page.locator("[data-rev-school='清华大学']").click()
        page.locator("[data-rev-key='grade'][data-rev-val='大二']").click()
        page.locator("#revConfirmBtn").click()
        page.wait_for_selector("#askResultPanel", timeout=15000)
        page.wait_for_selector(".trace-bus", timeout=8000)
        page.wait_for_selector("#askEvidenceGrid .ev-card", timeout=12000)
        page.wait_for_selector(".wc-filter-bar", timeout=6000)

        first_title = page.locator("#askEvidenceGrid .ev-card .title-2").first.inner_text()
        assert "补考" in first_title or "重修" in first_title, f"补考匹配跑题: {first_title}"
        page.locator("[data-trace-toggle]").click()
        page.wait_for_timeout(150)
        assert "继续" in page.locator("[data-trace-toggle]").inner_text()
        page.locator("[data-trace-replay]").click()
        page.wait_for_timeout(350)
        page.screenshot(path=str(OUT_DIR / "04-desktop-ask-trace.png"), full_page=False)
        return f"五阶段溯源与单行 Facet 筛选正常，首条精准命中「{first_title}」"
    record("04 反向提问 + 五阶段溯源 + 精准命中 + Facet 筛选", t04)

    # 05. 高精度 34 省界冲突地图 + 蜂群光谱双视图 + 跨城飞线 + 搜宿舍断电零跑题
    def t05():
        page.locator("header [data-nav='discover']").click()
        page.wait_for_selector("#cmapChartEl canvas", timeout=15000)
        page.wait_for_function("() => (document.getElementById('cmapCountBadge')?.textContent || '').includes('实录')", timeout=20000)
        badge_default = page.locator("#cmapCountBadge").inner_text()
        page.wait_for_timeout(500)
        page.screenshot(path=str(OUT_DIR / "05-desktop-map-provinces.png"), full_page=False)

        # 切换到蜂群光谱双视图
        page.locator("[data-cmap-mode='beeswarm']").click()
        page.wait_for_timeout(450)
        assert page.locator("#cmapChartEl canvas").count() >= 1, "蜂群光谱视图渲染失败"
        page.locator("[data-cmap-mode='geo']").click()
        page.wait_for_timeout(300)

        # 测试顶部 Data Studio 全局筛选联动（仅京津）
        page.locator("#sfRegion").select_option("京津")
        page.wait_for_timeout(350)
        bj_badge = page.locator("#cmapCountBadge").inner_text()
        assert bj_badge != badge_default, f"区域联动筛选未生效: {bj_badge}"
        page.locator("#sfResetBtn").click()
        page.wait_for_timeout(350)

        # 搜宿舍断电严防跑题成「想换宿舍」
        page.locator("#cmapInput").fill("宿舍断电")
        page.locator("#cmapSearchForm button[type='submit']").click()
        page.wait_for_timeout(600)
        detail_txt = page.locator("#cmapDetailPane").inner_text()
        note_txt = page.locator("#cmapCoverageNote").inner_text()
        assert "想换宿舍怎么申请" not in detail_txt, "搜宿舍断电绝不可再跑题成想换宿舍"
        assert ("断电" in note_txt or "熄灯" in note_txt or "断电" in detail_txt or "熄灯" in detail_txt), f"应精准命中断电或诚实说明覆盖度: note={note_txt}"
        return f"34 省界地图 {badge_default} + 蜂群双视图 + 联动筛选 + 搜断电零跑题"
    record("05 高精度 34 省界冲突地图 + 蜂群光谱 + 搜断电零跑题", t05)

    # 06. 多校政策逐句 Diff 对比器 + 全局 Ctrl+K 命令操作系统
    def t06():
        page.locator("[data-dtab='diff']").click()
        page.wait_for_selector(".diff-col-card", timeout=10000)
        assert page.locator(".diff-col-card").count() == 3, "多校 Diff 应并排展示 3 列高校"
        page.wait_for_timeout(300)

        # 用 Ctrl+K 唤起 Raycast 级命令面板并输入 /diff 清华 浙大
        page.keyboard.press("Control+k")
        page.wait_for_selector("#wcCmdkDialog[open]", timeout=5000)
        page.locator("#cmdkInput").fill("/diff 清华 浙大")
        page.wait_for_timeout(250)
        assert "逐句对比" in page.locator("#cmdkResults").inner_text()
        page.screenshot(path=str(OUT_DIR / "06-desktop-policy-diff.png"), full_page=False)
        page.keyboard.press("Escape")
        page.wait_for_timeout(200)
        return "多校逐句 Diff 三栏 + Ctrl+K 命令面板（/diff 指令）验证通过"
    record("06 多校逐句 Diff + Ctrl+K 全局命令操作系统", t06)

    # 07. 排雷 2：真库时间轴 + 真库热力图 + 168 校粘性表头可排序数据表 + 零假共建榜
    def t07():
        page.locator("[data-dtab='timeline']").click()
        page.wait_for_selector(".timeline-node", timeout=10000)
        tl_text = page.locator("#discoverTabBody").inner_text()
        assert "2021-03-18" not in tl_text and "2022-09-20" not in tl_text and "2024-03-15" not in tl_text, "时间轴仍含假日期！"
        tl_cnt = page.locator(".timeline-node").count()

        page.locator("[data-dtab='heatmap']").click()
        page.wait_for_selector("#wcHeatmapCanvas canvas", timeout=10000)

        page.locator("[data-dtab='scores']").click()
        page.wait_for_selector(".wc-data-table tbody tr", timeout=10000)
        assert page.locator(".wc-data-table tbody tr").count() >= 20, "168 校数据表行数不足"
        page.locator("[data-sort-col='total']").click()
        page.wait_for_timeout(200)

        page.locator("[data-dtab='crowd']").click()
        page.wait_for_selector(".rank-row", timeout=10000)
        crowd_txt = page.locator("#discoverTabBody").inner_text()
        assert "林清晏" not in crowd_txt and "陈序" not in crowd_txt, "共建榜不得再有编造人名"
        return f"真实年份轴({tl_cnt}年) + 热力图 + 可排序数据表 + 零假人名共建榜"
    record("07 排雷 2：真库年份轴 + 热力图 + 可排序数据表 + 零假榜", t07)

    # 08. 场景化非对称 Bento 分步向导
    def t08():
        page.locator("header .wc-nav-link[data-nav='ask']").click()
        page.wait_for_selector("#scenarioSectionHost", timeout=8000)
        page.locator("#scenarioSectionHost").scroll_into_view_if_needed()
        page.wait_for_timeout(300)
        page.locator("[data-open-scenario='freshman-checkin']").click()
        page.wait_for_selector(".scenario-runner", timeout=8000)
        page.locator("#scNextBtn").click()
        page.wait_for_timeout(250)
        assert "步骤 2/" in page.locator(".scenario-runner").inner_text()
        return "非对称 Bento 新生报到分步向导切换正常"
    record("08 非对称 Bento 场景分步向导", t08)

    # 09. 手册真实 0->1 学长认证 + PDF 导出 + 30 工具
    def t09():
        page.locator("header [data-nav='handbook']").click()
        page.wait_for_selector("#hbListSlot .ev-card", timeout=12000)
        before_vote = int(page.locator("#hbListSlot .ev-card [data-up-num]").first.inner_text().strip())
        assert before_vote == 0, f"真实零假种子起步应为 0，实测 {before_vote}"
        page.locator("#hbListSlot .ev-card [data-vote-up]").first.click()
        page.wait_for_timeout(350)
        after_vote = int(page.locator("#hbListSlot .ev-card [data-up-num]").first.inner_text().strip())
        assert after_vote == 1, f"认证后应真实变为 1，实测 {after_vote}"

        with page.expect_download(timeout=25000) as dl_info:
            page.locator("#hbExportPdfBtn").click()
        dl = dl_info.value
        pdf_path = OUT_DIR / dl.suggested_filename
        dl.save_as(str(pdf_path))
        size_kb = round(pdf_path.stat().st_size / 1024)
        assert size_kb > 20, f"PDF 异常过小: {size_kb}KB"

        page.locator("[data-hb-tab='tools']").click()
        page.wait_for_selector(".tool-card", timeout=8000)
        tcnt = page.locator(".tool-card").count()
        assert tcnt == 30, f"专项工具应为 30 个，实测 {tcnt}"
        return f"真实 0->1 认证 + 典藏 PDF({size_kb}KB) + 30 工具完整"
    record("09 真实认证(0->1) + PDF 导出 + 30 专项工具", t09)

    # 10. 原有 6 大模块 + 公开透明账本 & AI 评测子页
    def t10():
        for v in ["forum", "plaza", "timetable", "me"]:
            page.goto(f"{BASE}/#{v}", wait_until="domcontentloaded")
            page.wait_for_selector(".wc-page", timeout=10000)
        for sub in ["/transparency/", "/eval/"]:
            sub_p = ctx.new_page()
            sub_p.goto(BASE + sub, wait_until="domcontentloaded")
            sub_p.wait_for_selector("h1", timeout=10000)
            sub_p.close()
        assert not page_errors, f"页面未捕获 JS 异常: {page_errors}"
        assert not console_errors, f"Console Error: {console_errors}"
        return "6 大模块及账本/评测子页零错误"
    record("10 原有 6 大模块与账本/评测子页", t10)

    # 11. 排雷 3：390px 移动端与 1440px 桌面数字 100% 一致 + 390px/320px 零横向溢出
    def t11():
        m_ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True)
        mp = m_ctx.new_page()
        m_errors = []
        mp.on("pageerror", lambda err: m_errors.append(str(err)))

        mp.goto(BASE + "/", wait_until="domcontentloaded")
        mp.wait_for_selector(".wb-school-col", timeout=15000)
        mp.wait_for_function("() => document.getElementById('statAnswers')?.textContent?.includes(',')", timeout=45000)
        mp.wait_for_timeout(450)

        m_ans = mp.locator("#statAnswers").inner_text().strip()
        m_sch = mp.locator("#statSchools").inner_text().strip()
        m_top = mp.locator("#statTopics").inner_text().strip()
        assert m_ans == desktop_stats["answers"], f"双端答案数不一致! 桌面={desktop_stats['answers']} 手机={m_ans}"
        assert m_sch == desktop_stats["schools"], f"双端学校数不一致! 桌面={desktop_stats['schools']} 手机={m_sch}"
        assert m_top == desktop_stats["topics"], f"双端议题数不一致! 桌面={desktop_stats['topics']} 手机={m_top}"
        mp.screenshot(path=str(OUT_DIR / "07-mobile-390-home.png"), full_page=False)

        for route in ["/", "/#discover", "/#handbook", "/#me"]:
            mp.goto(BASE + route, wait_until="domcontentloaded")
            mp.wait_for_selector(".wc-page", timeout=10000)
            mp.wait_for_timeout(400)
            ov = mp.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
            assert ov <= 1, f"390px 在 {route} 横向溢出 {ov}px"

        tab_h = mp.locator("#wcTabbar .wc-tab-btn").first.bounding_box()["height"]
        assert mp.locator("#wcTabbar .wc-tab-btn").count() == 4 and tab_h >= 44

        mp.set_viewport_size({"width": 320, "height": 680})
        mp.goto(BASE + "/", wait_until="domcontentloaded")
        mp.wait_for_selector("h1.heading-1", timeout=10000)
        ov320 = mp.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
        assert ov320 <= 1, f"320px 横向溢出 {ov320}px"
        assert not m_errors, f"手机端 JS 报错: {m_errors}"
        m_ctx.close()
        return f"双端数字 100% 一致 ({m_ans}/{m_sch}/{m_top})，390px/320px 零横向溢出"
    record("11 排雷 3：双端数字绝对一致 + 移动端零溢出", t11)

    # 12. prefers-reduced-motion 无障碍降级
    def t12():
        rm_ctx = browser.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
        rp = rm_ctx.new_page()
        rp.goto(BASE + "/", wait_until="domcontentloaded")
        rp.wait_for_selector("h1.heading-1", timeout=10000)
        op = rp.evaluate("() => getComputedStyle(document.querySelector('.line-mask > span')).opacity")
        assert float(op) >= 0.99
        rm_ctx.close()
        return "reduced-motion 瞬态清晰可见，光标与循环动效自动静音"
    record("12 prefers-reduced-motion 无障碍降级", t12)

    browser.close()

summary = {
    "total": len(results),
    "passed": sum(1 for r in results if r["pass"]),
    "failed": sum(1 for r in results if not r["pass"]),
    "results": results
}
(Path(__file__).resolve().parent / "e2e-v8-results.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
print(f"\nSUMMARY: {summary['passed']}/{summary['total']} PASSED")
sys.exit(0 if summary["failed"] == 0 else 1)
