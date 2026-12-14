import json
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(r'C:\Users\jld03\.gemini\antigravity\scratch\WisdomCampus')
OUT_DIR = ROOT / 'tests' / 'v92-screenshots'
OUT_DIR.mkdir(parents=True, exist_ok=True)
REPORT_PATH = ROOT / 'tests' / 'v92-e2e-report.json'
PORT = 4179
BASE_URL = f'http://127.0.0.1:{PORT}/'


def wait_server(url, timeout=20):
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            with urllib.request.urlopen(url, timeout=2) as r:
                if r.status == 200:
                    return True
        except Exception:
            time.sleep(0.3)
    return False


def main():
    proc = subprocess.Popen(
        ['npx.cmd', 'vite', 'preview', '--port', str(PORT), '--strictPort', '--host', '127.0.0.1'],
        cwd=str(ROOT),
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True
    )
    report = {'checks': {}, 'console_errors': [], 'page_errors': []}
    try:
        assert wait_server(BASE_URL), 'vite preview server did not start'
        with sync_playwright() as p:
            browser = p.chromium.launch(channel='msedge', headless=True)
            context = browser.new_context(viewport={'width': 1440, 'height': 900})

            # 保护线上 Supabase public.community_posts：放行真实 GET，拦截所有写请求到内存 mock，零脏数据入库
            mock_created_posts = []

            def intercept_community(route):
                req = route.request
                method = req.method.upper()
                url = req.url
                if method == 'GET' and '/rest/v1/community_posts' in url:
                    try:
                        resp = route.fetch()
                        body_txt = resp.text()
                        rows = json.loads(body_txt) if body_txt else []
                        if not isinstance(rows, list):
                            rows = []
                        extra = []
                        is_plaza_q = 'channel.eq.plaza' in url or 'channel=eq.plaza' in url
                        for mp in mock_created_posts:
                            if is_plaza_q:
                                if mp.get('channel') == 'plaza' or mp.get('post_type') == 'help':
                                    extra.append(mp)
                            elif mp.get('channel') == 'forum':
                                extra.append(mp)
                        merged = extra + rows
                        route.fulfill(
                            status=resp.status,
                            content_type='application/json; charset=utf-8',
                            body=json.dumps(merged, ensure_ascii=False)
                        )
                    except Exception:
                        route.continue_()
                    return
                if method in ('POST', 'PATCH', 'PUT', 'DELETE') and '/rest/v1/community_posts' in url:
                    try:
                        payload = json.loads(req.post_data or '{}')
                    except Exception:
                        payload = {}
                    row = {
                        'id': f'e2e-mock-{len(mock_created_posts) + 1:04d}',
                        'channel': payload.get('channel') or 'forum',
                        'post_type': payload.get('post_type') or 'help',
                        'school': payload.get('school') or '全国高校通用',
                        'title': payload.get('title') or '',
                        'body': payload.get('body') or '',
                        'author_name': payload.get('author_name') or '匿名同学',
                        'source_note': payload.get('source_note') or '',
                        'year_label': payload.get('year_label') or '2026',
                        'is_demo': False,
                        'verified_count': 0,
                        'likes': 0,
                        'reply_count': 0,
                        'replies': [],
                        'created_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
                    }
                    mock_created_posts.insert(0, row)
                    route.fulfill(
                        status=201,
                        content_type='application/json; charset=utf-8',
                        body=json.dumps([row], ensure_ascii=False)
                    )
                    return
                if method in ('POST', 'PATCH', 'PUT', 'DELETE') and '/rest/v1/rpc/' in url:
                    route.fulfill(status=200, content_type='application/json', body='[]')
                    return
                route.continue_()

            context.route('**/rest/v1/community_posts*', intercept_community)
            context.route('**/rest/v1/rpc/add_community_reply*', intercept_community)
            context.route('**/rest/v1/rpc/bump_community_counter*', intercept_community)

            page = context.new_page()
            is_offline_sim = {'active': False}
            report['offline_expected_console_errors'] = []

            def on_console(m):
                if m.type != 'error':
                    return
                if is_offline_sim['active'] and 'ERR_INTERNET_DISCONNECTED' in m.text:
                    report['offline_expected_console_errors'].append(m.text)
                else:
                    report['console_errors'].append(m.text)

            page.on('console', on_console)
            page.on('pageerror', lambda e: report['page_errors'].append(str(e)))

            # 0. 测试 N-06 robots.txt 返回 200 且内容有效
            with urllib.request.urlopen(BASE_URL + 'robots.txt', timeout=5) as r_rob:
                rob_status = r_rob.status
                rob_body = r_rob.read().decode('utf-8', errors='replace')
            report['checks']['N_06_robots_txt'] = {
                'status': rob_status,
                'has_rules': ('User-agent: *' in rob_body and 'Allow: /' in rob_body),
                'pass': rob_status == 200 and 'User-agent: *' in rob_body and 'Allow: /' in rob_body
            }

            # 1. 打开首页并等待全量数据同步完成
            page.goto(BASE_URL, wait_until='domcontentloaded')
            page.wait_for_function(
                "() => { const t = document.getElementById('statAnswers')?.textContent || ''; return /\\d/.test(t); }",
                timeout=45000
            )
            # 等全量行完全加载并写入 IndexedDB（#statAbRatio 出现 % 才算全量就绪）
            page.wait_for_function(
                "() => { const t = document.getElementById('statAbRatio')?.textContent || ''; return /\\d+%/.test(t); }",
                timeout=60000
            )
            page.wait_for_timeout(1200)
            page.screenshot(path=str(OUT_DIR / '01_home_1440.png'), full_page=False)

            # 检查 N-04：首页 meta description / og:description 不含过时硬编码 15,532
            meta_desc = page.evaluate("""() => ({
                desc: document.querySelector('meta[name="description"]')?.getAttribute('content') || '',
                og: document.querySelector('meta[property="og:description"]')?.getAttribute('content') || ''
            })""")
            report['checks']['N_04_meta_no_stale_count'] = {
                **meta_desc,
                'pass': ('15,532' not in meta_desc['desc']) and ('15,532' not in meta_desc['og']) and bool(meta_desc['desc'])
            }

            # 读取首页显微镜 Q044 实时校数，供后续与洞察页交叉校验（N-03）
            page.wait_for_function(
                "() => /已覆盖\\s*\\d+\\s*所/.test(document.getElementById('heroWorkbench')?.innerText || '')",
                timeout=30000
            )
            home_q44_count = page.evaluate("""() => {
                const text = document.getElementById('heroWorkbench')?.innerText || '';
                const m = text.match(/已覆盖\\s*(\\d+)\\s*所/);
                return m ? Number(m[1]) : 0;
            }""")

            # 检查 P2-03：首页五步演示不把西藏大学和 jwc.scau.edu.cn 同屏混配
            choreo_text = page.locator('#choreoSectionHost').inner_text()
            report['checks']['P2_03_home_domain_consistent'] = {
                'has_scau_domain': 'jwc.scau.edu.cn' in choreo_text,
                'has_scau_name': '华南农业大学' in choreo_text,
                'has_tibet_in_choreo': '西藏大学' in choreo_text,
                'pass': ('jwc.scau.edu.cn' in choreo_text and '华南农业大学' in choreo_text and '西藏大学' not in choreo_text)
            }

            # 2. 设置顶栏学校为「清华大学」，测试 P0-02 拒答后发帖求助（西藏大学 宿舍能不能养猫）
            page.evaluate("() => { localStorage.setItem('wc-v8-school', '清华大学'); }")
            page.reload(wait_until='domcontentloaded')
            page.wait_for_function("() => document.getElementById('navSchoolBtn')?.textContent.includes('清华大学')", timeout=20000)
            page.wait_for_timeout(1000)

            page.fill('#heroSearchInput', '西藏大学 宿舍能不能养猫')
            page.click('#heroAskBtn')
            page.wait_for_selector('#askRefusalCard', timeout=30000)
            page.wait_for_timeout(400)
            refusal_text = page.locator('#askRefusalCard').inner_text()
            has_help_btn = page.locator('#askRefusalCard #askSettleForumBtn').count() > 0
            page.screenshot(path=str(OUT_DIR / '02_refusal_help_cta_1440.png'), full_page=False)

            # 点击拒答卡「发帖求助」按钮 -> 弹窗自动预填问题 + 学校=西藏大学 + 类型=help
            page.click('#askRefusalCard #askSettleForumBtn')
            page.wait_for_selector('#wcForumPostDlg[open]', timeout=10000)
            dlg_title = page.input_value('#fpTitle')
            dlg_school = page.input_value('#fpSchool')
            dlg_type = page.input_value('#fpType')
            dlg_text = page.locator('#wcForumPostDlg').inner_text()
            page.screenshot(path=str(OUT_DIR / '03_refusal_help_dialog.png'), full_page=False)

            # 提交求助帖（POST 已被 E2E 拦截至内存 mock，零写入线上 Supabase）
            page.click('#fpSubmitBtn')
            page.wait_for_selector('#forumBodySlot article.ev-card', timeout=15000)
            page.wait_for_timeout(300)
            forum_text_after_post = page.locator('#forumBodySlot').inner_text()
            forum_has_literal_backslash_n = ('\\n' in forum_text_after_post)
            forum_cards_count = page.locator('#forumBodySlot article.ev-card').count()
            page.screenshot(path=str(OUT_DIR / '19_forum_cloud_newlines.png'), full_page=False)

            # 去广场按「求助提问」筛选
            page.evaluate("() => { location.hash = '#plaza'; }")
            page.wait_for_selector('[data-pkind="help"]', timeout=10000)
            page.click('[data-pkind="help"]')
            page.wait_for_selector('#plazaListSlot[data-active-kind="help"] article.ev-card', timeout=15000)
            page.wait_for_timeout(300)
            plaza_help_text = page.locator('#plazaListSlot').inner_text()
            plaza_notice_text = page.locator('#plazaNoticeSlot').inner_text()
            page.screenshot(path=str(OUT_DIR / '04_plaza_help_filter.png'), full_page=False)

            has_mode_notice_dlg = ('共享存储已连通' in dlg_text) or ('当前为本机演示模式' in dlg_text)
            has_mode_notice_plaza = ('共享存储已连通' in plaza_notice_text) or ('当前为本机演示模式' in plaza_notice_text)

            report['checks']['P0_02_refusal_help_flow'] = {
                'has_help_btn': has_help_btn,
                'has_school_diff_header': '本次查询：西藏大学' in refusal_text and '当前学校：清华大学' in refusal_text,
                'dlg_title': dlg_title,
                'dlg_school': dlg_school,
                'dlg_type': dlg_type,
                'dlg_has_mode_notice': has_mode_notice_dlg,
                'forum_shows_help_unsolved': '求助 · 未解决' in forum_text_after_post and '西藏大学' in forum_text_after_post,
                'plaza_help_filter_finds_post': '西藏大学 宿舍能不能养猫' in plaza_help_text,
                'plaza_has_mode_notice': has_mode_notice_plaza,
                'pass': (
                    has_help_btn
                    and dlg_school == '西藏大学'
                    and dlg_type == 'help'
                    and has_mode_notice_dlg
                    and ('求助 · 未解决' in forum_text_after_post and '西藏大学' in forum_text_after_post)
                    and '西藏大学 宿舍能不能养猫' in plaza_help_text
                    and has_mode_notice_plaza
                )
            }
            report['checks']['N_01_cloud_forum_newlines_and_scope'] = {
                'forum_cards_count': forum_cards_count,
                'has_literal_backslash_n': forum_has_literal_backslash_n,
                'has_scope_all_label': '学校范围：全部高校' in forum_text_after_post,
                'has_scau_seed': '华南农业大学' in forum_text_after_post,
                'pass': (
                    forum_cards_count >= 5
                    and not forum_has_literal_backslash_n
                    and '学校范围：全部高校' in forum_text_after_post
                    and '华南农业大学' in forum_text_after_post
                )
            }

            # 3. 测试 P1-03（顶栏清华，问「浙江大学 转专业」-> 跳过反问 -> 沉淀发帖弹窗适用学校=浙江大学）+ P2-01 + P1-08
            page.evaluate("() => { location.hash = '#ask'; }")
            page.wait_for_selector('#heroSearchInput', timeout=10000)
            page.fill('#heroSearchInput', '浙江大学 转专业')
            page.click('#heroAskBtn')
            page.wait_for_selector('#revSkipBtn', timeout=15000)
            page.click('#revSkipBtn')
            page.wait_for_selector('#askResultPanel[data-route="answered"]', timeout=30000)
            page.wait_for_timeout(500)
            zju_res_text = page.locator('#askResultPanel').inner_text()
            zju_hash = page.evaluate("() => location.hash")
            page.screenshot(path=str(OUT_DIR / '05_zju_result_header_diff.png'), full_page=False)

            # 点「沉淀为传承经验帖」检查适用学校
            page.click('#askSettleForumBtn')
            page.wait_for_selector('#wcForumPostDlg[open]', timeout=10000)
            settle_school = page.input_value('#fpSchool')
            settle_origin_hint = page.locator('#wcForumPostDlg').inner_text()
            page.screenshot(path=str(OUT_DIR / '06_settle_school_zju.png'), full_page=False)
            page.keyboard.press('Escape')
            page.wait_for_timeout(300)

            report['checks']['P1_03_P2_01_zju_settle_and_header'] = {
                'header_shows_query_vs_current': '本次查询：浙江大学' in zju_res_text and '当前学校：清华大学' in zju_res_text,
                'settle_school': settle_school,
                'has_origin_hint': '来自问题中的学校：浙江大学' in settle_origin_hint,
                'archive_hash': zju_hash,
                'pass': (
                    '本次查询：浙江大学' in zju_res_text
                    and settle_school == '浙江大学'
                    and '来自问题中的学校：浙江大学' in settle_origin_hint
                    and zju_hash.startswith('#ask?q=pa-')
                )
            }

            # 4. 测试 P1-08：档案数据结构 + 阻断全部外部云端/AI 请求下打开 #ask?q=<archiveId> 深链与刷新 + 真断网下「我的档案」查看原回答
            archive_data = page.evaluate("() => JSON.parse(localStorage.getItem('wc-problem-archive-v7') || '[]')")
            zju_rec = next((x for x in archive_data if '浙江大学' in (x.get('q') or '')), None)
            replay_page = context.new_page()
            replay_page.route('**/*supabase.co/**', lambda r: r.abort())
            replay_page.goto(BASE_URL + zju_hash, wait_until='domcontentloaded')
            replay_page.wait_for_selector('#askResultPanel[data-route="archive-replay"]', timeout=15000)
            # 再次刷新确认仍完整恢复
            replay_page.reload(wait_until='domcontentloaded')
            replay_page.wait_for_selector('#askResultPanel[data-route="archive-replay"]', timeout=15000)
            replay_text = replay_page.locator('#askResultPanel').inner_text()
            replay_page.screenshot(path=str(OUT_DIR / '07_offline_archive_replay.png'), full_page=False)
            replay_page.close()

            # 真断网（navigator.onLine === false）下在原 SPA 切「我的档案」点击「查看原回答」
            is_offline_sim['active'] = True
            context.set_offline(True)
            page.click('[data-nav="me"]')
            page.wait_for_selector('[data-view-snap]', timeout=10000)
            me_text = page.locator('#wcMain').inner_text()
            page.locator('[data-view-snap]').first.click()
            page.wait_for_selector('#wcArchiveSnapDlg[open]', timeout=10000)
            snap_dlg_text = page.locator('#wcArchiveSnapDlg').inner_text()
            page.screenshot(path=str(OUT_DIR / '08_me_archive_snapshot_offline.png'), full_page=False)
            page.keyboard.press('Escape')

            # 测试 P2-06：断网点跳过反问应立即显示网络错误卡而不是无限骨架
            page.click('[data-nav="ask"]')
            page.wait_for_selector('#heroSearchInput', timeout=10000)
            page.fill('#heroSearchInput', '北京大学 缓考')
            page.click('#heroAskBtn')
            page.wait_for_selector('#revSkipBtn, #askResultPanel[data-route="network-error"]', timeout=10000)
            if page.locator('#revSkipBtn').count() > 0:
                page.click('#revSkipBtn')
                page.wait_for_selector('#askResultPanel[data-route="network-error"]', timeout=10000)
            offline_err_text = page.locator('#askResultPanel').inner_text()
            page.screenshot(path=str(OUT_DIR / '09_offline_skip_reverse_err.png'), full_page=False)
            context.set_offline(False)
            is_offline_sim['active'] = False

            report['checks']['P1_08_archive_and_replay'] = {
                'record_has_fields': bool(zju_rec and zju_rec.get('answer') and isinstance(zju_rec.get('evidence'), list) and len(zju_rec.get('evidence')) > 0 and zju_rec.get('createdAt')),
                'offline_deeplink_restored': '历史回答快照' in replay_text and '浙江大学' in replay_text,
                'me_shows_local_only_and_export': '仅保存在本机浏览器，换设备不同步' in me_text and '导出 JSON' in me_text,
                'offline_snap_dialog_works': '回答生成于' in snap_dlg_text and '政策可能变化' in snap_dlg_text,
                'pass': bool(
                    zju_rec and zju_rec.get('answer') and zju_rec.get('evidence')
                    and '历史回答快照' in replay_text
                    and '回答生成于' in snap_dlg_text
                    and '仅保存在本机浏览器，换设备不同步' in me_text
                )
            }
            report['checks']['P2_06_offline_skip_error'] = {
                'shows_error_not_skeleton': '网络连接异常' in offline_err_text or '离线状态' in offline_err_text,
                'pass': '网络连接异常' in offline_err_text or '离线状态' in offline_err_text
            }

            # 5. 测试 P0-03：传承馆 5 大服务时刻表（切华南农大 vs 清华大学对比 + 零假社会证明 + 演示种子标注）
            page.evaluate("() => { localStorage.setItem('wc-v8-school', '华南农业大学'); }")
            page.goto(BASE_URL + '#forum', wait_until='domcontentloaded')
            page.reload(wait_until='domcontentloaded')
            page.wait_for_selector('[data-fmode="schedules"]', timeout=15000)
            page.click('[data-fmode="schedules"]')
            page.wait_for_selector('#scheduleRealHeading', timeout=15000)
            page.wait_for_timeout(1200)
            sched_scau_text = page.locator('#forumBodySlot').inner_text()
            page.screenshot(path=str(OUT_DIR / '10_schedules_scau.png'), full_page=False)

            page.evaluate("() => { localStorage.setItem('wc-v8-school', '清华大学'); }")
            page.reload(wait_until='domcontentloaded')
            page.wait_for_selector('[data-fmode="schedules"]', timeout=15000)
            page.click('[data-fmode="schedules"]')
            page.wait_for_selector('#scheduleRealHeading', timeout=15000)
            page.wait_for_timeout(1200)
            sched_thu_text = page.locator('#forumBodySlot').inner_text()
            page.screenshot(path=str(OUT_DIR / '11_schedules_tsinghua.png'), full_page=False)

            report['checks']['P0_03_schedules_honest_and_dynamic'] = {
                'scau_diff_from_thu': sched_scau_text != sched_thu_text and ('华南农业大学' in sched_scau_text) and ('清华大学' in sched_thu_text),
                'has_demo_seed_badge': '演示种子 · 通用模板' in sched_scau_text,
                'no_fake_social_proof': ('累计核验' not in sched_scau_text) and ('2024级同学' not in sched_scau_text) and ('南大门站点' not in sched_scau_text),
                'pass': (
                    sched_scau_text != sched_thu_text
                    and '演示种子 · 通用模板' in sched_scau_text
                    and '累计核验' not in sched_scau_text
                    and '2024级同学' not in sched_scau_text
                    and '南大门站点' not in sched_scau_text
                )
            }

            # 6. 测试 N-03（洞察页地图与时间轴同题校数 == 首页 Q044 实时校数）+ P0-04（真实年份轴 1440）+ P0-06（Diff 零 66 项）+ P1-07（Diff 锚点 top >= 60）
            page.goto(BASE_URL + '#discover', wait_until='domcontentloaded')
            page.wait_for_selector('[data-preset-q="44"]', timeout=20000)
            page.wait_for_function(
                "() => /\\(\\d+校\\)/.test(document.querySelector('[data-preset-q=\"44\"]')?.textContent || '')",
                timeout=20000
            )
            page.wait_for_timeout(400)
            map_q44_text = page.locator('[data-preset-q="44"]').inner_text()
            map_meta_text = page.locator('#cmapCountBadge').inner_text()
            page.screenshot(path=str(OUT_DIR / '21_discover_map_topic_counts.png'), full_page=False)

            page.wait_for_selector('[data-dtab="timeline"]', timeout=15000)
            page.click('[data-dtab="timeline"]')
            page.wait_for_selector('.timeline-track .timeline-node', timeout=20000)
            page.wait_for_function(
                "() => /\\(\\d+校\\)/.test(document.querySelector('[data-tl-no=\"44\"]')?.textContent || '')",
                timeout=20000
            )
            page.wait_for_timeout(500)
            tl_q44_text = page.locator('[data-tl-no="44"]').inner_text()
            import re as _re_n03
            m_map_btn = _re_n03.search(r'\((\d+)校\)', map_q44_text)
            m_tl_btn = _re_n03.search(r'\((\d+)校\)', tl_q44_text)
            map_btn_n = int(m_map_btn.group(1)) if m_map_btn else 0
            tl_btn_n = int(m_tl_btn.group(1)) if m_tl_btn else 0
            report['checks']['N_03_topic_counts_consistent'] = {
                'home_q44_count': home_q44_count,
                'map_q44_btn': map_q44_text.strip(),
                'map_q44_count': map_btn_n,
                'timeline_q44_btn': tl_q44_text.strip(),
                'timeline_q44_count': tl_btn_n,
                'map_badge': map_meta_text.strip()[:120],
                'pass': (
                    home_q44_count > 139
                    and map_btn_n == home_q44_count
                    and tl_btn_n == home_q44_count
                )
            }
            tl_1440 = page.evaluate("""() => {
                const track = document.querySelector('.timeline-track');
                const nodes = Array.from(document.querySelectorAll('.timeline-track .timeline-node'));
                const tr = track.getBoundingClientRect();
                const lastR = nodes[nodes.length - 1].getBoundingClientRect();
                const totalItems = nodes.reduce((s, n) => {
                    const m = (n.textContent || '').match(/(\\d+)\\s*校实录/);
                    return s + (m ? Number(m[1]) : 0);
                }, 0);
                return {
                    display: getComputedStyle(track).display,
                    trackW: Math.round(tr.width),
                    nodeCount: nodes.length,
                    totalItems,
                    rightBlank: Math.max(0, Math.round(tr.right - lastR.right)),
                    scrollW: track.scrollWidth
                };
            }""")
            page.screenshot(path=str(OUT_DIR / '12_timeline_1440.png'), full_page=False)

            # 切 Diff 检查 P0-06 & P1-07
            page.click('[data-dtab="diff"]')
            page.wait_for_selector('#policyDiffHeading', timeout=15000)
            page.wait_for_timeout(500)
            diff_text = page.locator('#discoverTabBody').inner_text()
            diff_anchor_top = page.evaluate("""() => {
                const h = document.getElementById('policyDiffHeading');
                h.scrollIntoView({ block: 'start' });
                return Math.round(h.getBoundingClientRect().top);
            }""")
            page.screenshot(path=str(OUT_DIR / '13_diff_anchor_1440.png'), full_page=False)

            report['checks']['P0_04_timeline_1440'] = {
                **tl_1440,
                'pass': tl_1440['display'] == 'flex' and tl_1440['rightBlank'] <= 200 and tl_1440['nodeCount'] >= 6
            }
            report['checks']['P0_06_P1_07_diff'] = {
                'no_66_topics': '66 项议题' not in diff_text,
                'anchor_top_px': diff_anchor_top,
                'pass': ('66 项议题' not in diff_text) and diff_anchor_top >= 60
            }

            # 7. 测试 P0-06（手册分类 pills 合计精确等于总数）+ P1-06（#Q001 无「已超 552 天」且口径不矛盾）+ P0-07 / P2-04（PDF 导出）
            page.evaluate("() => { localStorage.setItem('wc-v8-school', '华南农业大学'); }")
            page.goto(BASE_URL + '#handbook', wait_until='domcontentloaded')
            page.reload(wait_until='domcontentloaded')
            page.wait_for_selector('#hbCatRow .wc-filter-chip', timeout=25000)
            page.wait_for_selector('#hbListSlot .ev-card', timeout=25000)
            page.wait_for_timeout(800)
            hb_audit = page.evaluate("""() => {
                const chips = Array.from(document.querySelectorAll('#hbCatRow .wc-filter-chip')).map(el => ({
                    cat: el.getAttribute('data-hb-cat'),
                    text: el.textContent.trim()
                }));
                const numOf = s => Number((s.match(/\\((\\d+)\\)/) || [])[1] || 0);
                const total = numOf(chips.find(c => c.cat === 'ALL')?.text || '');
                const sumSubs = chips.filter(c => c.cat !== 'ALL').reduce((a, c) => a + numOf(c.text), 0);
                const firstCard = document.querySelector('#hbListSlot .ev-card')?.textContent || '';
                const allCardsText = document.querySelector('#hbListSlot')?.textContent || '';
                return {
                    total,
                    sumSubs,
                    hasOtherPill: chips.some(c => c.cat === '__OTHER__'),
                    has552Days: allCardsText.includes('已超 552 天') || allCardsText.includes('已超552天'),
                    firstCardHasHistorical: firstCard.includes('历史版本'),
                    firstCardHasFutureReview: firstCard.includes('预计 2027-08-01'),
                    firstCardSample: firstCard.slice(0, 180)
                };
            }""")
            page.screenshot(path=str(OUT_DIR / '14_handbook_scau_q001.png'), full_page=False)

            report['checks']['P0_06_P1_06_handbook_scau'] = {
                **hb_audit,
                'pass': (
                    hb_audit['total'] > 0
                    and hb_audit['total'] == hb_audit['sumSubs']
                    and not hb_audit['has552Days']
                    and not (hb_audit['firstCardHasHistorical'] and hb_audit['firstCardHasFutureReview'])
                )
            }

            # 实测导出华南农业大学 PDF（捕获真实 Blob、元信息与关键页 PNG 用于目视验收）
            pdf_res = page.evaluate("""async () => {
                window.__WC_CAPTURE_PDF_SAMPLES__ = true;
                return new Promise((resolve) => {
                    const origSave = URL.createObjectURL;
                    let capturedBlob = null;
                    URL.createObjectURL = function(b) {
                        if (b && b.type === 'application/pdf') capturedBlob = b;
                        return origSave.call(this, b);
                    };
                    const btn = document.getElementById('hbExportPdfBtn');
                    btn.click();
                    const timer = setInterval(() => {
                        const toast = document.querySelector('.wc-toast.success')?.textContent || '';
                        if (toast.includes('已成功导出')) {
                            clearInterval(timer);
                            URL.createObjectURL = origSave;
                            const meta = window.__WC_LAST_PDF_META__ || {};
                            if (capturedBlob) {
                                const reader = new FileReader();
                                reader.onload = () => resolve({ toast, bytes: capturedBlob.size, b64: reader.result.split(',')[1], meta });
                                reader.readAsDataURL(capturedBlob);
                            } else {
                                resolve({ toast, bytes: 0, b64: '', meta });
                            }
                        }
                    }, 300);
                    setTimeout(() => { clearInterval(timer); resolve({ toast: 'TIMEOUT', bytes: 0, b64: '', meta: {} }); }, 45000);
                });
            }""")
            pdf_path = OUT_DIR / 'sample-scau-v92.pdf'
            import base64
            if pdf_res.get('b64'):
                pdf_bytes = base64.b64decode(pdf_res['b64'])
                pdf_path.write_bytes(pdf_bytes)
                actual_size = len(pdf_bytes)
            else:
                actual_size = pdf_res.get('bytes', 0)

            meta = pdf_res.get('meta') or {}
            sample_pages = meta.get('samplePages') or {}
            for key_name, durl in sample_pages.items():
                if durl and ',' in durl:
                    (OUT_DIR / f'pdf_scau_{key_name}.png').write_bytes(base64.b64decode(durl.split(',', 1)[1]))

            import re as _re
            m_pages = _re.search(r'共\s*(\d+)\s*页', pdf_res.get('toast', ''))
            pdf_pages = int(m_pages.group(1)) if m_pages else 0
            last_page_cards = int(meta.get('lastPageCardCount') or 0)
            report['checks']['P0_07_P2_04_pdf_scau'] = {
                'toast': pdf_res.get('toast', '').strip(),
                'pages': pdf_pages,
                'lastPageCardCount': last_page_cards,
                'bytes': actual_size,
                'mb': round(actual_size / (1024 * 1024), 2),
                'under_5mb': 0 < actual_size < 5 * 1024 * 1024,
                'pass': (22 <= pdf_pages <= 23) and (last_page_cards >= 2) and (0 < actual_size < 5 * 1024 * 1024) and ('华南农业大学' in pdf_res.get('toast', '')) and ('整理为 48 条指南' in pdf_res.get('toast', ''))
            }

            # 8. 测试 P2-05：评测页 /eval/ 公开 cases.json 与失败样例 + N-02 透明账本 /transparency/ 四层保鲜非零求和 247
            page.goto(BASE_URL + 'transparency/', wait_until='domcontentloaded')
            page.wait_for_selector('#decayBars .subpage-bar-fill', timeout=15000)
            page.wait_for_timeout(600)
            tp_decay = page.evaluate("""() => {
                const el = document.getElementById('decayBars');
                const txt = el ? el.innerText : '';
                const nums = Array.from(txt.matchAll(/(\\d+)\\s*篇目录/g)).map(m => Number(m[1]));
                return {
                    layerCounts: nums,
                    sum: nums.reduce((a, b) => a + b, 0),
                    text: txt.slice(0, 420),
                    overflow: document.documentElement.scrollWidth > window.innerWidth
                };
            }""")
            page.locator('#decayBars').scroll_into_view_if_needed()
            page.wait_for_timeout(200)
            page.screenshot(path=str(OUT_DIR / '20_transparency_decay_1440.png'), full_page=False)
            report['checks']['N_02_transparency_decay_layers'] = {
                **tp_decay,
                'pass': (
                    len(tp_decay['layerCounts']) == 4
                    and all(n > 0 for n in tp_decay['layerCounts'])
                    and tp_decay['sum'] == 247
                    and not tp_decay['overflow']
                )
            }

            page.goto(BASE_URL + 'eval/', wait_until='domcontentloaded')
            page.wait_for_selector('#casesTableSlot tbody tr', timeout=15000)
            page.wait_for_timeout(400)
            eval_audit = page.evaluate("""() => {
                const body = document.body.innerText;
                return {
                    casesRows: document.querySelectorAll('#casesTableSlot tbody tr').length,
                    failureCards: document.querySelectorAll('#failure-list article').length,
                    boundaryCards: document.querySelectorAll('#boundary-failures-slot article').length,
                    hasDownloadLink: Boolean(document.querySelector('a[href="./cases.json"][download]')),
                    hasInternalNote: body.includes('内部构造评测集') || body.includes('内部抽测集'),
                    overflow: document.documentElement.scrollWidth > window.innerWidth
                };
            }""")
            page.screenshot(path=str(OUT_DIR / '15_eval_1440.png'), full_page=False)
            report['checks']['P2_05_eval_transparency'] = {
                **eval_audit,
                'pass': (
                    eval_audit['casesRows'] == 20
                    and eval_audit['failureCards'] >= 3
                    and eval_audit['boundaryCards'] >= 3
                    and eval_audit['hasDownloadLink']
                    and not eval_audit['overflow']
                )
            }

            # 9. 平板 768×1024 回归检查（验收项 14）
            page.set_viewport_size({'width': 768, 'height': 1024})
            page.goto(BASE_URL, wait_until='domcontentloaded')
            page.wait_for_timeout(800)
            tab768 = page.evaluate("""() => ({
                navLinksDisplay: getComputedStyle(document.querySelector('.wc-nav-links')).display,
                tabbarDisplay: getComputedStyle(document.getElementById('wcTabbar')).display,
                scrollW: document.documentElement.scrollWidth,
                innerW: window.innerWidth
            })""")
            page.screenshot(path=str(OUT_DIR / '16_tablet_768.png'), full_page=False)
            report['checks']['R14_tablet_768_nav'] = {
                **tab768,
                'pass': tab768['navLinksDisplay'] == 'flex' and tab768['tabbarDisplay'] == 'none' and tab768['scrollW'] <= tab768['innerW']
            }

            # 10. 移动端 375×812 检查：时间轴单列≥90%宽（P0-04）+ 结果页五阶段折叠首屏见答案（P1-10）+ 零横向溢出（验收项 13）
            page.set_viewport_size({'width': 375, 'height': 812})
            page.goto(BASE_URL + '#discover', wait_until='domcontentloaded')
            page.wait_for_selector('[data-dtab="timeline"]', timeout=15000)
            page.click('[data-dtab="timeline"]')
            page.wait_for_selector('.timeline-track .timeline-node', timeout=20000)
            page.wait_for_timeout(400)
            tl_375 = page.evaluate("""() => {
                const track = document.querySelector('.timeline-track');
                const node = document.querySelector('.timeline-track .timeline-node');
                const tr = track.getBoundingClientRect();
                const nr = node.getBoundingClientRect();
                return {
                    flexDir: getComputedStyle(track).flexDirection,
                    ratio: Number((nr.width / Math.max(1, tr.width)).toFixed(2)),
                    scrollW: document.documentElement.scrollWidth,
                    innerW: window.innerWidth
                };
            }""")
            page.screenshot(path=str(OUT_DIR / '17_timeline_375.png'), full_page=False)
            report['checks']['P0_04_timeline_375'] = {
                **tl_375,
                'pass': tl_375['flexDir'] == 'column' and tl_375['ratio'] >= 0.90 and tl_375['scrollW'] <= tl_375['innerW']
            }

            # 375 结果页 P1-10
            page.goto(BASE_URL, wait_until='domcontentloaded')
            page.wait_for_selector('#heroSearchInput', timeout=15000)
            page.fill('#heroSearchInput', '华南农业大学 转专业')
            page.click('#heroAskBtn')
            page.wait_for_selector('#revSkipBtn', timeout=15000)
            page.click('#revSkipBtn')
            page.wait_for_selector('#askResultPanel[data-route="answered"]', timeout=25000)
            page.wait_for_timeout(500)
            res_375 = page.evaluate("""() => {
                const disc = document.getElementById('aiStepsDisclosure');
                const lead = document.getElementById('aiTypewriterLead');
                const evHead = document.querySelector('#askEvidenceGrid .ev-card');
                const panel = document.getElementById('askResultPanel');
                panel.scrollIntoView({ block: 'start' });
                return {
                    stepsCollapsedByDefault: disc ? !disc.open : false,
                    stepsBoxHeight: disc ? Math.round(disc.getBoundingClientRect().height) : 0,
                    leadVisibleInViewport: lead ? (lead.getBoundingClientRect().bottom < 812) : false,
                    firstCardTop: evHead ? Math.round(evHead.getBoundingClientRect().top) : 9999,
                    scrollW: document.documentElement.scrollWidth,
                    innerW: window.innerWidth
                };
            }""")
            page.screenshot(path=str(OUT_DIR / '18_result_375_collapsed.png'), full_page=False)
            report['checks']['P1_10_mobile_375_result'] = {
                **res_375,
                'pass': res_375['stepsCollapsedByDefault'] and res_375['stepsBoxHeight'] <= 80 and res_375['leadVisibleInViewport'] and res_375['scrollW'] <= res_375['innerW']
            }

            browser.close()
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()

    all_passed = all(v.get('pass') for v in report['checks'].values()) and len(report['page_errors']) == 0
    report['summary'] = {
        'passed_checks': sum(1 for v in report['checks'].values() if v.get('pass')),
        'total_checks': len(report['checks']),
        'page_errors': len(report['page_errors']),
        'console_errors': len(report['console_errors']),
        'all_passed': all_passed
    }
    REPORT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(report['summary'], ensure_ascii=False))
    for k, v in report['checks'].items():
        print(f"  [{'PASS' if v.get('pass') else 'FAIL'}] {k}: {json.dumps(v, ensure_ascii=False)}")
    if report['page_errors']:
        print('PAGE ERRORS:', report['page_errors'])
    sys.exit(0 if all_passed else 1)


if __name__ == '__main__':
    main()
