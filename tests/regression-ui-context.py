# -*- coding: utf-8 -*-
"""WisdomCampus UI/连续对话专项回归。运行前：python -m http.server 3000。"""
import json
import os
import sys
from playwright.sync_api import sync_playwright

BASE = os.environ.get("WC_BASE_URL", "http://localhost:3000")
results = []

def run(name, fn):
    try:
        fn()
        results.append({"name": name, "pass": True})
        print("PASS ", name)
    except Exception as exc:
        results.append({"name": name, "pass": False, "error": str(exc)[:300]})
        print("FAIL ", name, str(exc)[:180])

def local_only(page):
    def handler(route):
        if route.request.url.startswith(BASE):
            route.continue_()
        else:
            route.abort()
    page.route("**/*", handler)

with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge", headless=True)

    def layout():
        for width in [320, 390, 768, 1440]:
            ctx = browser.new_context(viewport={"width": width, "height": 900})
            page = ctx.new_page()
            local_only(page)
            for suffix, expected in [("", "view-ask"), ("#plaza", "view-plaza"), ("#forum", "view-forum"), ("#toolbox", "view-toolbox"), ("?demo=1#timetable", "view-timetable")]:
                page.goto(BASE + "/" + suffix, wait_until="domcontentloaded")
                page.wait_for_timeout(500)
                metrics = page.evaluate("""expected => {
                  const view = document.querySelector('.view:not([hidden])');
                  const main = document.querySelector('.main').getBoundingClientRect();
                  return {id:view && view.id, overflow:view ? view.scrollWidth-view.clientWidth : 999,
                    docOverflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,
                    mainBottom:main.bottom, height:innerHeight,
                    wide:[...view.querySelectorAll('*')].filter(el=>el.scrollWidth>el.clientWidth+2 && !['auto','scroll'].includes(getComputedStyle(el).overflowX)).slice(0,8).map(el=>({tag:el.tagName,cls:el.className,sw:el.scrollWidth,cw:el.clientWidth,text:(el.innerText||'').slice(0,50)}))};
                }""", expected)
                assert metrics["id"] == expected, f"{width}px {suffix}: 视图错误 {metrics['id']}"
                assert metrics["overflow"] <= 1, f"{width}px {suffix}: 内部横向溢出 {metrics['overflow']}px"
                assert metrics["docOverflow"] <= 1, f"{width}px {suffix}: 根节点横向溢出"
                assert metrics["mainBottom"] <= metrics["height"] + 1, f"{width}px {suffix}: 主栏超出视口"
            if width in (390, 1440):
                page.goto(BASE + "/#plaza", wait_until="domcontentloaded")
                page.wait_for_timeout(700)
                page.screenshot(path=f"ui-after-plaza-{width}.png")
            ctx.close()
    run("01 多尺寸五视图无内部横向溢出且 #forum 可直达", layout)

    def context_chain():
        ctx = browser.new_context(viewport={"width": 1280, "height": 900})
        page = ctx.new_page()
        local_only(page)
        page.goto(BASE + "/", wait_until="domcontentloaded")
        page.wait_for_selector("#input")
        page.evaluate("""() => {
          window.__sent = []; window.__queries = [];
          window.WCOrbit = null;
          window.collectCandidates = async text => { window.__queries.push(text); return []; };
          WCAI.isConfigured = () => true;
          WCAI.chatStream = async messages => {
            window.__sent.push(JSON.parse(JSON.stringify(messages)));
            const n = window.__sent.length;
            return JSON.stringify({type:'通用建议',found:false,opening:`第 ${n} 次回答`,
              steps:[{title:`第 ${n} 轮关键步骤`,detail:`第 ${n} 轮不可丢失的详细说明`,where:'测试服务台'}],
              pitfalls:[],who:'测试负责人',boundary:'仅用于自动化测试',followups:[],references:[]});
          };
        }""")
        q1 = "一个完全自定义的校园安排问题甲"
        q2 = "那第二步具体怎么做"
        q3 = "再接着上一个细节说明"
        page.evaluate("q => window.send(q)", q1)
        page.wait_for_function("window.__sent.length === 1")
        page.fill("#input", q2)
        page.click("#send")
        page.wait_for_function("window.__sent.length === 2")
        page.fill("#input", q3)
        page.click("#send")
        page.wait_for_function("window.__sent.length === 3")
        sent = page.evaluate("window.__sent")
        user2 = sent[1][1]["content"]
        user3 = sent[2][1]["content"]
        assert q1 in user2 and "不可丢失的详细说明" in user2 and "测试服务台" in user2
        assert q1 in user3 and q2 in user3 and f"当前追问：{q3}" in user3
        notes = page.locator(".context-note").all_inner_texts()
        assert any("1 轮上文" in x for x in notes) and any("2 轮上文" in x for x in notes)
        queries = page.evaluate("window.__queries")
        assert q1 in queries[1] and q2 in queries[1]
        assert q1 in queries[2] and q2 in queries[2] and q3 in queries[2]
        assert page.locator(".step-ev:not([hidden])").count() >= 3, "模拟模型返回后步骤证据徽章未显示"
        page.screenshot(path="ui-after-context.png")

        page.evaluate("""() => restoreHistory({
          q:'恢复补办校园卡的问题，联系电话13800138000',
          reply:{type:'流程办理',found:true,opening:'先挂失再补办',steps:[{title:'带身份证明',detail:'去服务台核验',where:'校园卡中心'}],pitfalls:[],who:'校园卡中心',boundary:'以学校通知为准',followups:[],references:[]},
          basis:[],context:{turns:[{question:'更早的上文',summary:'更早的回答'}]}
        })""")
        page.fill("#input", "恢复的这条继续问")
        page.click("#send")
        page.wait_for_function("window.__sent.length === 4")
        restored = page.evaluate("window.__sent[3][1].content")
        assert "更早的上文" in restored and "先挂失再补办" in restored and "去服务台核验" in restored
        assert "13800138000" not in restored and "[手机号已隐藏]" in restored
        assert q3 not in restored, "恢复旧历史后错误接到了当前窗口的上一轮"

        page.evaluate("() => window.send('我想自杀')")
        page.wait_for_selector(".thread[data-state=safety]")
        before = page.evaluate("window.__sent.length")
        page.fill("#input", "换一个完全独立的学习安排问题")
        page.click("#send")
        page.wait_for_function(f"window.__sent.length === {before + 1}")
        after_safety = page.evaluate("window.__sent[window.__sent.length-1][1].content")
        last_query = page.evaluate("window.__queries[window.__queries.length-1]")
        assert "我想自杀" not in after_safety and "我想自杀" not in last_query
        ctx.close()
    run("02 同窗口多轮、历史恢复、上下文脱敏与私密隔离", context_chain)

    def controls():
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        local_only(page)
        page.goto(BASE + "/#plaza", wait_until="domcontentloaded")
        page.wait_for_timeout(1300)
        text = page.locator("#context").inner_text()
        assert "广场最新提问" not in text and "怎样的问题容易被回答" in text, "广场右栏被问答异步回调覆盖"
        page.goto(BASE + "/#toolbox", wait_until="domcontentloaded")
        page.wait_for_selector("#moduleGrid .module-card")
        page.locator("#moduleGrid .module-card", has_text="闲时捡漏").first.evaluate("el => el.click()")
        page.wait_for_selector(".standard-field-form select.field")
        style_light = page.locator(".standard-field-form select.field").evaluate("""el => {
          const s=getComputedStyle(el),o=getComputedStyle(el.querySelector('option'));
          return {theme:document.documentElement.dataset.theme,scheme:s.colorScheme,appearance:s.appearance,image:s.backgroundImage,bg:s.backgroundColor,optionBg:o.backgroundColor};
        }""")
        assert style_light["theme"] == "light" and style_light["scheme"] == "light" and style_light["appearance"] == "none", f"浅色水晶下拉异常: {style_light}"
        assert style_light["image"] != "none" and style_light["bg"] == "rgb(255, 255, 255)", f"浅色下拉背景异常: {style_light}"
        # 一键切换到深空曜石水晶暗色主题，验证暗色下拉同套适配
        page.click("#themeToggle")
        page.wait_for_timeout(120)
        style_dark = page.locator(".standard-field-form select.field").evaluate("""el => {
          const s=getComputedStyle(el),o=getComputedStyle(el.querySelector('option'));
          return {theme:document.documentElement.dataset.theme,scheme:s.colorScheme,appearance:s.appearance,image:s.backgroundImage,bg:s.backgroundColor,optionBg:o.backgroundColor};
        }""")
        assert style_dark["theme"] == "dark" and style_dark["scheme"] == "dark" and style_dark["appearance"] == "none", f"暗色水晶下拉异常: {style_dark}"
        assert style_dark["image"] != "none" and style_dark["bg"] == "rgb(15, 21, 39)" and style_dark["optionBg"] == "rgb(20, 27, 49)", f"暗色下拉配色异常: {style_dark}"
        page.screenshot(path="ui-after-select.png")
        ctx.close()
    run("03 广场右栏不被覆盖且原生下拉支持晴空/深空双水晶主题", controls)

    def mobile_composer():
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, reduced_motion="reduce")
        page = ctx.new_page()
        local_only(page)
        page.goto(BASE + "/", wait_until="domcontentloaded")
        page.wait_for_selector("#input")
        page.evaluate("() => createThread('测试对话')")
        page.wait_for_timeout(200)
        boxes = page.evaluate("""() => {
          const c=document.querySelector('.hero-composer').getBoundingClientRect();
          const t=document.querySelector('#tabbar').getBoundingClientRect();
          const v=document.querySelector('#view-ask');
          return {composerBottom:c.bottom,tabTop:t.top,overflow:v.scrollWidth-v.clientWidth};
        }""")
        assert boxes["composerBottom"] < boxes["tabTop"], f"输入框被底部导航遮挡: {boxes}"
        assert boxes["overflow"] <= 1
        page.screenshot(path="ui-after-mobile-chat.png")
        ctx.close()
    run("04 移动端对话输入框不被底部导航遮挡", mobile_composer)

    browser.close()

payload = {"passed": sum(1 for x in results if x["pass"]), "failed": sum(1 for x in results if not x["pass"]), "total": len(results), "results": results}
with open(os.path.join(os.path.dirname(__file__), "regression-ui-context-results.json"), "w", encoding="utf-8") as f:
    json.dump(payload, f, ensure_ascii=False, indent=2)
print(json.dumps({"passed":payload["passed"],"failed":payload["failed"],"total":payload["total"]}))
sys.exit(1 if payload["failed"] else 0)
