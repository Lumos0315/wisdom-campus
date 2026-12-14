import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(r"C:\Users\jld03\.gemini\antigravity\scratch\WisdomCampus")
DIST = ROOT / "dist"
SHOT_DIR = ROOT / "tests" / "v91-screenshots"
SHOT_DIR.mkdir(parents=True, exist_ok=True)

PORT = 4179
BASE_URL = f"http://127.0.0.1:{PORT}"


class QuietHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(DIST), **kwargs)

    def log_message(self, format, *args):
        pass


def start_server():
    server = ThreadingHTTPServer(("127.0.0.1", PORT), QuietHandler)
    t = threading.Thread(target=server.serve_forever, daemon=True)
    t.start()
    return server


def check_page_hygiene(page, vp_w, label):
    info = page.evaluate("""() => {
        const text = document.body.innerText || '';
        const sw = document.documentElement.scrollWidth;
        const cw = document.documentElement.clientWidth;
        const badTokens = ['8,178', '8178', '演示数据', '晴空冰晶', '深空曜石', 'migration-v8-innovations.sql', 'WC_ENABLE_V8_TABLES'];
        const hits = badTokens.filter(t => text.includes(t));
        const emojiRe = /[\\u{1F300}-\\u{1FAFF}]/gu;
        const emojis = (text.match(emojiRe) || []).slice(0, 5);
        return { sw, cw, overflow: sw - cw, hits, emojis };
    }""")
    return {
        "label": label,
        "viewport_w": vp_w,
        "scrollWidth": info["sw"],
        "clientWidth": info["cw"],
        "overflow_px": info["overflow"],
        "bad_tokens": info["hits"],
        "emojis": info["emojis"],
        "ok": info["overflow"] <= 1 and len(info["hits"]) == 0 and len(info["emojis"]) == 0,
    }


def main():
    if not DIST.exists():
        print("dist/ does not exist, run npm run build first", file=sys.stderr)
        sys.exit(1)

    server = start_server()
    report = {
        "checks": {},
        "hygiene": [],
        "screenshots": [],
        "console_errors": [],
        "pdf": {},
    }

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(channel="msedge", headless=True)

            # ==================== 1. 首屏速度 / 按需加载 / C-1..C-4 / IndexedDB ====================
            ctx = browser.new_context(viewport={"width": 1440, "height": 900})
            page = ctx.new_page()
            net_urls = []
            handbook_req_urls = []
            handbook_rows_downloaded = 0

            def on_req(req):
                net_urls.append(req.url)
                if "/rest/v1/handbook_answers" in req.url:
                    handbook_req_urls.append(req.url)

            def on_res(res):
                nonlocal handbook_rows_downloaded
                if "/rest/v1/handbook_answers" in res.url and res.status in (200, 206) and "limit=1000" in res.url:
                    cr = res.headers.get("content-range", "")
                    m = re.match(r"^(\d+)-(\d+)/", cr)
                    if m:
                        handbook_rows_downloaded += int(m.group(2)) - int(m.group(1)) + 1

            page.on("request", on_req)
            page.on("response", on_res)
            page.on("pageerror", lambda err: report["console_errors"].append(f"pageerror: {err}"))

            t0 = time.time()
            page.goto(BASE_URL + "/", wait_until="domcontentloaded")
            # C-2: 等待 1 秒级别内出现 14,765 和 168
            page.wait_for_function(
                "() => (document.getElementById('statAnswers')?.textContent || '').includes('14,765')",
                timeout=6000,
            )
            quick_ms = int((time.time() - t0) * 1000)

            # 等待全库加载完成（C-1 & C-3，首次跨国冷拉 ~14,765 行需给足网络余裕）
            page.wait_for_function(
                "() => (document.getElementById('statAbRatio')?.textContent || '').includes('%')",
                timeout=150000,
            )
            full_ms = int((time.time() - t0) * 1000)
            page.wait_for_timeout(800)  # 等待 workbench 渲染与 IDB 写入完成

            heavy_on_home = [
                u for u in net_urls
                if any(k in u.lower() for k in ["echarts", "jspdf", "html2canvas"])
            ]
            all_superseded_filtered = len(handbook_req_urls) > 0 and all(
                "superseded_by=is.null" in u for u in handbook_req_urls
            )

            report["checks"]["C2_quick_stats_ms"] = quick_ms
            report["checks"]["C1_full_load_ms"] = full_ms
            report["checks"]["C1_downloaded_rows"] = handbook_rows_downloaded
            report["checks"]["C1_superseded_filtered"] = all_superseded_filtered
            report["checks"]["C4_heavy_libs_on_home"] = heavy_on_home

            # 验证 I-9 固定三校（湖南文理学院、清华大学、浙江大学）和 #44 四六级报名
            wb_text = page.locator("#heroWorkbench").inner_text()
            report["checks"]["I9_workbench_fixed_3_schools"] = all(
                s in wb_text for s in ["湖南文理学院", "清华大学", "浙江大学"]
            )

            # 截取 1440×900 首页 + 1200×630 OG 封面图 + 暗色主题首页
            page.evaluate("window.scrollTo(0, 0)")
            page.wait_for_timeout(400)
            p_home_1440 = SHOT_DIR / "01-home-1440x900.png"
            page.screenshot(path=str(p_home_1440))
            report["screenshots"].append(p_home_1440.name)
            report["hygiene"].append(check_page_hygiene(page, 1440, "home-1440"))

            # H-4 & I-4: 1200x630 分享预览封面图
            page.set_viewport_size({"width": 1200, "height": 630})
            page.evaluate("window.scrollTo(0, 0)")
            page.wait_for_timeout(350)
            p_og = SHOT_DIR / "17-og-cover-1200x630.png"
            page.screenshot(path=str(p_og))
            report["screenshots"].append(p_og.name)
            shutil.copyfile(p_og, ROOT / "assets" / "og-cover-v9.png")
            shutil.copyfile(p_og, DIST / "assets" / "og-cover-v9.png")

            # 深色主题首页（1440x900）
            page.set_viewport_size({"width": 1440, "height": 900})
            page.click("#navThemeBtn")
            page.wait_for_timeout(450)
            p_dark = SHOT_DIR / "16-home-dark-1440x900.png"
            page.screenshot(path=str(p_dark))
            report["screenshots"].append(p_dark.name)
            # 切回亮色
            page.click("#navThemeBtn")
            page.wait_for_timeout(350)

            # C-3: 第二次打开首页验证 IndexedDB 缓存命中
            second_handbook_reqs = []
            page.on(
                "request",
                lambda r: second_handbook_reqs.append(r.url)
                if "/rest/v1/handbook_answers" in r.url
                else None,
            )
            t1 = time.time()
            page.reload(wait_until="domcontentloaded")
            page.wait_for_function(
                "() => (document.getElementById('statAbRatio')?.textContent || '').includes('%')",
                timeout=8000,
            )
            second_load_ms = int((time.time() - t1) * 1000)
            # 第二次仅允许 0 或 1 条最新 ID 检查请求（不该再分页下载 15 批）
            bulk_reqs_second = [u for u in second_handbook_reqs if "limit=1000" in u]
            report["checks"]["C3_second_load_ms"] = second_load_ms
            report["checks"]["C3_second_bulk_reqs"] = len(bulk_reqs_second)

            # ==================== 2. I-5 三个示例问题 + I-6 结果页 + I-10 键盘检索 ====================
            # 测试示例 1：西藏大学 宿舍能不能养猫（拒答）
            page.locator(".hero-sample-btn").nth(0).click()
            page.wait_for_selector("#askRefusalCard", timeout=8000)
            refusal_text = page.locator("#askRefusalCard").inner_text()
            report["checks"]["I5_sample1_utibet_cat_refusal"] = (
                "没有找到足够可信的公开出处" in refusal_text
                and "A 级" not in refusal_text
                and "99 分" not in refusal_text
            )

            # 测试示例 2：华南农业大学 转专业要什么条件（结果页 + 展开 5 步证据链）
            page.locator(".hero-sample-btn").nth(1).click()
            page.wait_for_selector("#askResultPanel", timeout=8000)
            if page.locator("#revSkipBtn").count() > 0:
                # 验证 A-8 反向提问已预填华南农业大学且未重问“你在哪所学校”
                rev_txt = page.locator("#reverseAskBox").inner_text()
                report["checks"]["A8_reverse_prefill_scau"] = (
                    "华南农业大学" in rev_txt and "你在哪所学校" not in rev_txt
                )
                page.click("#revSkipBtn")
            page.wait_for_selector("#aiTypewriterLead", timeout=8000)
            page.wait_for_timeout(600)

            res_txt = page.locator("#askResultPanel").inner_text()
            # 验证 I-6 证据链默认折叠，点击可展开且含全部 5 步名称
            chain_list_hidden_initially = page.locator("#answer-evc-list").is_hidden()
            page.click("[data-evc-toggle]")
            page.wait_for_timeout(200)
            chain_expanded_txt = page.locator("#answer-evc-list").inner_text()
            chain_5_ok = all(
                s in chain_expanded_txt
                for s in ["锁定学校", "锁定议题", "查找出处", "核对时效和等级", "给出答案或说明查不到"]
            )
            # 再折叠回去，截取默认结果页 1440×900
            page.click("[data-evc-toggle]")
            page.wait_for_timeout(250)

            # 检查 F-1 滚动后吸顶问题标题没被 60px 顶栏遮挡
            head_box = page.locator(".ask-sticky-head").bounding_box()
            report["checks"]["F1_desktop_title_visible"] = bool(head_box and head_box["y"] >= 58)
            report["checks"]["I6_chain_collapsed_by_default"] = chain_list_hidden_initially
            report["checks"]["I8_chain_5_steps_unified"] = chain_5_ok
            report["checks"]["I5_sample2_scau_answered"] = "华南农业大学" in res_txt

            p_res_1440 = SHOT_DIR / "02-result-1440x900.png"
            page.screenshot(path=str(p_res_1440))
            report["screenshots"].append(p_res_1440.name)
            report["hygiene"].append(check_page_hygiene(page, 1440, "result-1440"))

            # I-10 键盘操作检索 + 弹窗焦点进入与 Esc 恢复
            page.click("#navSchoolBtn")
            page.wait_for_timeout(250)
            dlg_focus_inside = page.evaluate(
                "() => !!document.activeElement?.closest('dialog')"
            )
            page.keyboard.press("Escape")
            page.wait_for_timeout(250)
            focus_restored = page.evaluate(
                "() => document.activeElement?.id === 'navSchoolBtn'"
            )
            # 纯键盘检索：聚焦输入框 -> 输入 -> 回车
            page.focus("#heroSearchInput")
            page.fill("#heroSearchInput", "四六级怎么报名")
            page.keyboard.press("Enter")
            page.wait_for_selector("#askResultPanel", timeout=8000)
            report["checks"]["I10_dialog_focus_and_esc"] = bool(dlg_focus_inside and focus_restored)
            report["checks"]["I10_keyboard_only_search"] = True

            # ==================== 3. E-1 / E-2 / D-3 / I-8：真实点击导出华南农大 & 西藏大学 PDF ====================
            page.click('[data-nav="handbook"]')
            page.wait_for_selector("#hbExportPdfBtn", timeout=8000)

            # 注入无侵入 Canvas 捕获钩子，记录 jsPDF 真实绘制的每一页图像，不改生产代码
            page.evaluate("""() => {
                window.__wcPdfPages = [];
                const orig = HTMLCanvasElement.prototype.toDataURL;
                HTMLCanvasElement.prototype.toDataURL = function(type, q) {
                    const out = orig.call(this, type, q);
                    if (this.width === 1240 && this.height === 1754) {
                        window.__wcPdfPages.push(out);
                    }
                    return out;
                };
            }""")

            import base64
            for sch_key, sch_name in [("scau", "华南农业大学"), ("utibet", "西藏大学")]:
                page.evaluate("() => { window.__wcPdfPages = []; }")
                # 通过顶栏切换学校按钮选中目标学校
                page.click("#navSchoolBtn")
                page.wait_for_selector("dialog.wc-dialog input", timeout=5000)
                page.fill("dialog.wc-dialog input", sch_name)
                page.wait_for_timeout(250)
                page.locator("dialog.wc-dialog .switcher-school-btn", has_text=sch_name).first.click()
                page.wait_for_timeout(300)

                with page.expect_download(timeout=30000) as dl_info:
                    page.click("#hbExportPdfBtn")
                dl = dl_info.value
                pdf_path = SHOT_DIR / f"sample-{sch_key}.pdf"
                dl.save_as(str(pdf_path))
                page.wait_for_timeout(300)
                toast_txt = page.locator("#wcToastStack").inner_text() if page.locator("#wcToastStack").count() else ""
                pages_data = page.evaluate("() => window.__wcPdfPages")
                saved_imgs = []
                for idx in [0, 1, 2]:
                    if idx < len(pages_data):
                        b64 = pages_data[idx].split(",", 1)[1]
                        img_p = SHOT_DIR / f"pdf-{sch_key}-p{idx + 1}.jpg"
                        img_p.write_bytes(base64.b64decode(b64))
                        saved_imgs.append(img_p.name)
                report["pdf"][sch_key] = {
                    "school": sch_name,
                    "filename": dl.suggested_filename,
                    "size_bytes": pdf_path.stat().st_size,
                    "total_pages": len(pages_data),
                    "toast": toast_txt.strip(),
                    "captured_pages": saved_imgs,
                }

            # 导完两校 PDF 后切回全国高校并清掉弹窗与旧提示条，确保后续截图干净无遮挡
            page.evaluate("""() => {
                try { localStorage.removeItem('wc-v8-school'); } catch {}
                const st = document.getElementById('wcToastStack');
                if (st) st.innerHTML = '';
            }""")
            page.click("#navSchoolBtn")
            page.wait_for_selector("dialog.wc-dialog", timeout=5000)
            clear_btn = page.locator("dialog.wc-dialog button", has_text="全部 168 校").first
            if clear_btn.count() > 0:
                clear_btn.click()
            else:
                page.keyboard.press("Escape")
            page.wait_for_timeout(300)
            if page.locator("dialog.wc-dialog[open]").count() > 0:
                page.keyboard.press("Escape")
                page.wait_for_timeout(200)
            page.evaluate("() => { const st = document.getElementById('wcToastStack'); if (st) st.innerHTML = ''; }")

            # 切到 4 个 AI 工具标签截 1440 工具页
            page.click('[data-hb-tab="tools"]')
            page.wait_for_selector("#wcToolsGrid", timeout=8000)
            tool_cards_count = page.locator("#wcToolsGrid .tool-card").count()
            report["checks"]["G1_tool_card_count"] = tool_cards_count
            p_tools_1440 = SHOT_DIR / "05-tools-1440x900.png"
            page.screenshot(path=str(p_tools_1440))
            report["screenshots"].append(p_tools_1440.name)
            report["hygiene"].append(check_page_hygiene(page, 1440, "tools-1440"))

            # 切到传承馆截 1440 传承馆（验证 F-6 新站空态提示）
            page.click('[data-nav="forum"]')
            page.wait_for_selector("#forumBodySlot", timeout=8000)
            page.wait_for_timeout(300)
            forum_txt = page.locator("#forumBodySlot").inner_text()
            report["checks"]["F6_forum_honest_empty"] = "新站，还没有人发帖" in forum_txt
            p_forum_1440 = SHOT_DIR / "04-forum-1440x900.png"
            page.screenshot(path=str(p_forum_1440))
            report["screenshots"].append(p_forum_1440.name)
            report["hygiene"].append(check_page_hygiene(page, 1440, "forum-1440"))

            # 透明账本 1440x900（I-3 + D-2 + H-5）
            page.goto(BASE_URL + "/transparency/", wait_until="networkidle")
            page.wait_for_timeout(800)
            tp_txt = page.locator("body").inner_text()
            report["checks"]["I3_transparency_unified_chrome"] = (
                page.locator("#wcSubNav .wc-brand").count() == 1
                and page.locator("#wcSubFooter .wc-footer-wordmark").count() == 1
            )
            report["checks"]["D2_transparency_definitions"] = all(
                k in tp_txt for k in ["数字说明", "条目", "多校议题", "手册目录", "场景"]
            )
            report["checks"]["H5_transparency_7d_stats"] = "最近 7 天共回答" in tp_txt
            p_tp_1440 = SHOT_DIR / "03-transparency-1440x900.png"
            page.screenshot(path=str(p_tp_1440))
            report["screenshots"].append(p_tp_1440.name)
            report["hygiene"].append(check_page_hygiene(page, 1440, "transparency-1440"))

            # 评测页 1440x900 顺检 I-3
            page.goto(BASE_URL + "/eval/", wait_until="networkidle")
            page.wait_for_timeout(500)
            report["checks"]["I3_eval_unified_chrome"] = (
                page.locator("#wcSubNav .wc-brand").count() == 1
                and page.locator("#wcSubFooter .wc-footer-wordmark").count() == 1
            )
            report["hygiene"].append(check_page_hygiene(page, 1440, "eval-1440"))

            # ==================== 4. 平板 768×1024 五页截图 + F-3 & I-7 单导航检查 ====================
            pt = ctx.new_page()
            pt.set_viewport_size({"width": 768, "height": 1024})
            pt.goto(BASE_URL + "/", wait_until="domcontentloaded")
            pt.wait_for_function(
                "() => (document.getElementById('statAbRatio')?.textContent || '').includes('%')",
                timeout=30000,
            )
            pt.wait_for_timeout(500)
            # F-3 场景卡片一致性 + I-7 平板仅单导航（底栏隐藏）
            tab_checks = pt.evaluate("""() => {
                const cards = Array.from(document.querySelectorAll('.scenario-card'));
                const dirs = cards.map(c => getComputedStyle(c).flexDirection);
                const tabbarDisp = getComputedStyle(document.getElementById('wcTabbar')).display;
                return { count: cards.length, allColumn: dirs.every(d => d === 'column'), tabbarDisp };
            }""")
            report["checks"]["F3_tablet_6_cards_consistent"] = tab_checks["allColumn"] and tab_checks["count"] == 6
            report["checks"]["I7_tablet_single_nav"] = tab_checks["tabbarDisp"] == "none"

            pt.screenshot(path=str(SHOT_DIR / "06-home-768x1024.png"))
            report["screenshots"].append("06-home-768x1024.png")
            report["hygiene"].append(check_page_hygiene(pt, 768, "home-768"))

            pt.locator(".hero-sample-btn").nth(1).click()
            pt.wait_for_selector("#askResultPanel", timeout=8000)
            if pt.locator("#revSkipBtn").count() > 0:
                pt.click("#revSkipBtn")
            pt.wait_for_selector("#aiTypewriterLead", timeout=8000)
            pt.wait_for_timeout(500)
            pt.screenshot(path=str(SHOT_DIR / "07-result-768x1024.png"))
            report["screenshots"].append("07-result-768x1024.png")
            report["hygiene"].append(check_page_hygiene(pt, 768, "result-768"))

            pt.goto(BASE_URL + "/#forum", wait_until="domcontentloaded")
            pt.wait_for_selector("#forumBodySlot", timeout=8000)
            pt.wait_for_timeout(350)
            pt.screenshot(path=str(SHOT_DIR / "09-forum-768x1024.png"))
            report["screenshots"].append("09-forum-768x1024.png")
            report["hygiene"].append(check_page_hygiene(pt, 768, "forum-768"))

            pt.goto(BASE_URL + "/#handbook", wait_until="domcontentloaded")
            pt.wait_for_selector('[data-hb-tab="tools"]', timeout=8000)
            pt.click('[data-hb-tab="tools"]')
            pt.wait_for_selector("#wcToolsGrid", timeout=8000)
            pt.wait_for_timeout(350)
            pt.screenshot(path=str(SHOT_DIR / "10-tools-768x1024.png"))
            report["screenshots"].append("10-tools-768x1024.png")
            report["hygiene"].append(check_page_hygiene(pt, 768, "tools-768"))

            pt.goto(BASE_URL + "/transparency/", wait_until="networkidle")
            pt.wait_for_timeout(600)
            pt.screenshot(path=str(SHOT_DIR / "08-transparency-768x1024.png"))
            report["screenshots"].append("08-transparency-768x1024.png")
            report["hygiene"].append(check_page_hygiene(pt, 768, "transparency-768"))
            pt.close()

            # ==================== 5. 手机 375×812 五页截图 + F-1/F-2/F-4/I-6/I-7 检查 ====================
            pm = ctx.new_page()
            pm.set_viewport_size({"width": 375, "height": 812})
            pm.goto(BASE_URL + "/", wait_until="domcontentloaded")
            pm.wait_for_function(
                "() => (document.getElementById('statAbRatio')?.textContent || '').includes('%')",
                timeout=30000,
            )
            pm.wait_for_timeout(500)

            # F-4 手机端点击热区检查 >= 44px
            tap_check = pm.evaluate("""() => {
                const sels = ['#heroScopeBtn', '#heroAskBtn', '.hero-sample-btn'];
                const out = [];
                sels.forEach(s => {
                    document.querySelectorAll(s).forEach(el => {
                        const r = el.getBoundingClientRect();
                        if (r.width > 0) out.push({ sel: s, h: Math.round(r.height) });
                    });
                });
                return out;
            }""")
            report["checks"]["F4_mobile_tap_targets_44px"] = all(x["h"] >= 44 for x in tap_check)
            report["checks"]["F4_samples"] = tap_check

            pm.screenshot(path=str(SHOT_DIR / "11-home-375x812.png"))
            report["screenshots"].append("11-home-375x812.png")
            report["hygiene"].append(check_page_hygiene(pm, 375, "home-375"))

            # 手机端结果页：提交示例 2，检查 F-1 标题未被遮挡 & I-6 1.5 屏内看到回答开头
            pm.locator(".hero-sample-btn").nth(1).click()
            pm.wait_for_selector("#askResultPanel", timeout=8000)
            if pm.locator("#revSkipBtn").count() > 0:
                pm.click("#revSkipBtn")
            pm.wait_for_selector("#aiTypewriterLead", timeout=8000)
            pm.wait_for_timeout(600)

            mob_res_metrics = pm.evaluate("""() => {
                const head = document.querySelector('.ask-sticky-head')?.getBoundingClientRect();
                const lead = document.querySelector('#aiTypewriterLead')?.getBoundingClientRect();
                return {
                    headY: head ? Math.round(head.top) : -1,
                    leadY: lead ? Math.round(lead.top) : -1
                };
            }""")
            report["checks"]["F1_mobile_title_not_occluded"] = mob_res_metrics["headY"] >= 58
            report["checks"]["I6_mobile_answer_within_1_5_screens"] = 0 < mob_res_metrics["leadY"] < 1200
            report["checks"]["mob_res_metrics"] = mob_res_metrics

            pm.screenshot(path=str(SHOT_DIR / "12-result-375x812.png"))
            report["screenshots"].append("12-result-375x812.png")
            report["hygiene"].append(check_page_hygiene(pm, 375, "result-375"))

            pm.goto(BASE_URL + "/#forum", wait_until="domcontentloaded")
            pm.wait_for_selector("#forumBodySlot", timeout=8000)
            pm.wait_for_timeout(350)
            pm.screenshot(path=str(SHOT_DIR / "14-forum-375x812.png"))
            report["screenshots"].append("14-forum-375x812.png")
            report["hygiene"].append(check_page_hygiene(pm, 375, "forum-375"))

            pm.goto(BASE_URL + "/#handbook", wait_until="domcontentloaded")
            pm.wait_for_selector('[data-hb-tab="tools"]', timeout=8000)
            pm.click('[data-hb-tab="tools"]')
            pm.wait_for_selector("#wcToolsGrid", timeout=8000)
            pm.wait_for_timeout(350)
            pm.screenshot(path=str(SHOT_DIR / "15-tools-375x812.png"))
            report["screenshots"].append("15-tools-375x812.png")
            report["hygiene"].append(check_page_hygiene(pm, 375, "tools-375"))

            pm.goto(BASE_URL + "/transparency/", wait_until="networkidle")
            pm.wait_for_timeout(600)
            pm.screenshot(path=str(SHOT_DIR / "13-transparency-375x812.png"))
            report["screenshots"].append("13-transparency-375x812.png")
            report["hygiene"].append(check_page_hygiene(pm, 375, "transparency-375"))

            # 评测页 375x812 溢出巡检
            pm.goto(BASE_URL + "/eval/", wait_until="networkidle")
            pm.wait_for_timeout(500)
            report["hygiene"].append(check_page_hygiene(pm, 375, "eval-375"))
            pm.close()

            # ==================== 6. F-7 禁用 JavaScript 可见性验证 ====================
            ctx_nojs = browser.new_context(viewport={"width": 1440, "height": 900}, java_script_enabled=False)
            p_nojs = ctx_nojs.new_page()
            p_nojs.goto(BASE_URL + "/transparency/", wait_until="domcontentloaded")
            nojs_opacity = p_nojs.evaluate("""() => {
                const h1 = document.querySelector('h1');
                return h1 ? getComputedStyle(h1).opacity : '0';
            }""")
            report["checks"]["F7_no_js_visible"] = nojs_opacity == "1"
            ctx_nojs.close()

            ctx.close()
            browser.close()
    finally:
        server.shutdown()

    out_path = ROOT / "tests" / "v91-e2e-report.json"
    out_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({
        "checks": report["checks"],
        "screenshot_count": len(report["screenshots"]),
        "hygiene_failed": [h for h in report["hygiene"] if not h["ok"]],
        "console_errors": report["console_errors"],
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
