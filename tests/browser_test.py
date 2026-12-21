"""Interaktive Regressionstests mit eigenem lokalem Webserver und flüchtigem Browserprofil."""
from datetime import date
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import sys
from threading import Thread

from playwright.sync_api import sync_playwright, expect


ROOT = Path(__file__).resolve().parents[1]
PW = " Testprofil!2122 "
SHEET = ".sheet-wrap.on:not([inert]) "
OK = SHEET + '[data-sheet="right"]'
CANCEL = SHEET + '[data-sheet="left"]'


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def check(page, url):
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.set_default_timeout(6000)
    page.goto(url)
    find = page.locator
    click = lambda sel: find(sel).first.click()
    act = lambda name: click('[data-act="' + name + '"]:not([inert] *)')
    field = lambda key: find(SHEET + '[data-k="' + key + '"]')
    rows = lambda kind: page.evaluate("k => [...__SB.M.values()].filter(r=>r.t===k && !r.del)", kind)
    stock = lambda: page.evaluate("__SB.ammoStock([...__SB.M.values()].find(x=>x.t==='ammo'))")
    def tab(name):
        click('a[data-tab="' + name + '"]')
        expect(find("body")).to_have_attribute("data-tab", name)

    def check_layout(label):
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1"), label
        for area in find(".sheet-wrap.on:not([inert]) .sheet-bd").all():
            assert area.evaluate("el=>el.scrollWidth <= el.clientWidth+1"), label
        assert not errors, (label, errors)

    a, b = find('[data-p="a"]'), find('[data-p="b"]')
    a.fill(PW)
    click('[data-reveal="a"]')
    expect(a).to_have_attribute("type", "text")
    click('[data-reveal="a"]')
    b.fill("falsch")
    click("[data-setup] button[type=submit]")
    expect(find("[data-err]")).to_contain_text("nicht gleich")
    b.fill(PW)
    click("[data-ok]")
    click("[data-setup] button[type=submit]")
    click('[data-o="next"]')
    click('[data-o="back"]')
    click('[data-o="skip"]')
    page.wait_for_timeout(1000)
    if find(".alert-wrap [data-x]").count():
        click(".alert-wrap [data-x]")
    expect(find("#view")).not_to_have_attribute("inert", "")
    print("Einrichten und Einführung OK")

    for width in (320, 390, 768, 1040, 1440):
        page.set_viewport_size(dict(width=width, height=800))
        check_layout(width)
    page.set_viewport_size(dict(width=360, height=800))
    segments = {"training": ["list", "perf", "groups", "nw", "lib"],
                "waffen": ["guns", "kits"], "lager": ["ammo", "comp"],
                "laden": ["loads", "calc", "chrono", "brass"]}
    for name, items in segments.items():
        tab(name)
        for seg in items:
            key = "train" if name == "training" else name
            act("seg:" + key + "Seg:" + seg)
            print("  ", name, seg, flush=True)
            check_layout(seg)
            expect(find('#view [aria-selected="true"]').first).to_be_visible()
            assert find("#view").inner_text().strip()
    find('.band [aria-selected="true"]').focus()
    page.keyboard.press("Home")
    expect(find(".band [aria-selected=true]")).to_contain_text("Ladungen")
    print("Alle Bereiche und 13 Unteransichten OK")

    tab("start")
    act("newAmmo")
    click(OK)
    expect(find(SHEET + '[data-k="name"]')).to_have_attribute("aria-invalid", "true")
    field("name").fill("Testbestand")
    field("qty").fill("200")
    field("price").fill("46,50")
    page.keyboard.press("Escape")
    expect(find(".alert-wrap.on")).to_contain_text("verwerfen")
    click('.alert-wrap.on [data-r="0"]')
    expect(field("qty")).to_have_value("200")
    click(OK)
    expect(find(".sheet-wrap.on")).to_have_count(0)
    assert stock() == 200 and rows("ammo")[0]["buys"][0]["price"] == 46.5
    aid = rows("ammo")[0]["id"]
    print("Validierung, Abbruchschutz und Bestand OK")

    act("newSes")
    field("place").fill("Nordhalle")
    field("notes").fill("Testnotiz")
    find(SHEET + "[data-ra]").select_option(aid)
    click(SHEET + '[data-addr="25"]')
    expect(find(SHEET + "[data-sh]")).to_contain_text("175")
    click(OK)
    expect(find(".sheet-wrap.on")).to_have_count(0)
    assert stock() == 175
    sid = rows("ses")[0]["id"]
    act("chart:0")
    expect(find('[data-act="chart:0"]')).to_have_attribute("aria-pressed", "true")
    expect(find(".summary-chart .chart-read small")).to_have_text(find('[data-act="chart:0"]').get_attribute("data-month"))
    assert len(rows("ses")) == 1
    page.evaluate("""async () => {
      await __SB.save({t:'ses', id:'prev', date:(new Date().getFullYear()-1)+'-03-01',
        place:'Südhalle', kind:'Training', guns:[{rounds:15}]});
      __SB.UI.trainSeg='lib';
    }""")
    act("allSessions")
    search = find("[data-training-filter]")
    search.fill("nord testnotiz")
    expect(find('.train-month:not([hidden])')).to_have_count(1)
    find("[data-training-year]").select_option(str(date.today().year - 1))
    expect(find("[data-no-matches]")).to_be_visible()
    act("clearTraining")
    expect(find('.train-month:not([hidden])')).to_have_count(2)
    act("showSes:" + sid)
    click(OK)
    expect(find(SHEET + "[data-rr]")).to_have_value("25")
    find(SHEET + "[data-rr]").fill("40")
    expect(find(SHEET + "[data-sh]")).to_contain_text("160")
    click(OK)
    expect(find(".sheet-wrap.on")).to_have_count(1)
    assert stock() == 160
    click(CANCEL)
    tab("lager")
    act("seg:lagerSeg:ammo")
    act("showAmmo:" + aid)
    act("offAmmo:" + aid)
    field("qty").fill("10")
    click(OK)
    expect(find(".sheet-wrap.on")).to_have_count(1)
    assert stock() == 150
    click(CANCEL)
    print("Termine, Jahr, Suche, Korrektur und Verbrauch OK")

    tab("start")
    page.keyboard.press("Control+k")
    find(SHEET + "[data-q]").fill("Nordhalle")
    expect(find(SHEET + '[data-act="showSes:' + sid + '"]')).to_be_visible()
    page.keyboard.press("Escape")
    page.set_viewport_size(dict(width=320, height=700))
    act("newGrp")
    expect(find(SHEET + "h2")).to_be_visible()
    check_layout("Trefferbild bei 320 Pixeln")
    with page.expect_file_chooser() as picker:
        click(SHEET + "[data-plib]")
    picker.value.set_files(ROOT / "icons" / "icon-180.png")
    expect(find(SHEET + ".thumb img")).to_be_visible()
    field("size").fill("38")
    click(OK)
    click(SHEET + ".hero-img")
    expect(find(".viewer.on img")).to_be_visible()
    page.keyboard.press("Escape")
    click(CANCEL)
    assert len(rows("grp")) == 1 and len(rows("photo")) == 1
    print("Fotoimport, Vorschau und Vollbild OK")
    page.set_viewport_size(dict(width=360, height=800))
    for action in ("history", "analytics", "newGrp", "newChr", "newGun"):
        if action == "newGun":
            tab("waffen")
            act("seg:waffenSeg:guns")
        act(action)
        expect(find(SHEET + "h2")).to_be_visible()
        check_layout(action)
        click(CANCEL)
    tab("start")
    act("settings")
    click('[data-theme-choice="light"]')
    expect(find("html")).to_have_attribute("data-theme","light")
    click('[data-theme-choice="auto"]')
    page.emulate_media(color_scheme="dark")
    expect(find("html")).to_have_attribute("data-theme","dark")
    act("toggleReload")
    expect(find("a[data-tab=laden]")).to_be_hidden()
    click(CANCEL)
    tab("lager")
    act("seg:lagerSeg:chrono")
    tab("start")
    act("settings")
    act("toggleReload")
    expect(find("a[data-tab=laden]")).to_be_visible()
    for action in ("expenses", "gallery", "gunCat", "optCat:A", "pwCat", "news", "changePw"):
        act(action)
        expect(find(SHEET + "h2")).to_be_visible()
        check_layout(action)
        click(CANCEL)
    print("Suche, Verlauf, Auswertung, Kataloge, Einstellungen und Dialoge OK")
    act("expenses")
    act("expNew")
    field("title").fill("Testbeitrag")
    field("amt").fill("9,90")
    click(OK)
    expect(find(SHEET + ".sheet-bd")).to_contain_text("Testbeitrag")
    act("expEdit:" + rows("exp")[0]["id"])
    click(SHEET + "[data-formdel]")
    click('.alert-wrap.on [data-r="1"]')
    click("#toast.on #toast-btn")
    expect(find(SHEET + ".sheet-bd")).to_contain_text("Testbeitrag")
    assert rows("exp")[0]["amt"] == 9.9
    click(CANCEL)
    page.evaluate("""async () => {
      const cn=document.createElement('canvas');
      const data=cn.toDataURL("image/jpeg");
      await __SB.save({t:'gun',id:'demo',name:'Testgerät',kind:'Kurzwaffe',parts:[]});
      await __SB.save({id:'demoimage',t:'photo',owner:'demo',data,thumb:data,kind:'Foto'});
    }""")
    act("insurance")
    expect(find(".alert-wrap.on")).to_contain_text("Versicherungsliste fertig")
    with page.expect_download() as pdf:
        click('.alert-wrap.on [data-r="1"]')
    assert pdf.value.path().read_bytes().startswith(b"%PDF-")
    print("Ausgaben, Rückgängig und PDF-Export OK")
    with page.expect_download() as download:
        act("exportData")
    data = download.value.path().read_text(encoding="utf-8")
    assert json.loads(data)["enc"] and "Nordhalle" not in data
    assert "Nordhalle" in page.evaluate("text => __SB.openSyncText(text)", data)
    click(CANCEL)
    assert page.evaluate("!!navigator.serviceWorker.controller")
    assert page.evaluate("async () => !!(await caches.match('./icons/glass.webp'))")
    page.context.set_offline(True)
    page.reload()
    expect(find("[data-unlock]")).to_be_visible()
    find("[data-p=a]").fill(PW)
    click("[data-unlock] button[type=submit]")
    expect(find("body")).to_have_attribute("data-tab", "start")
    assert stock() == 150
    page.context.set_offline(False)
    print("Verschlüsselter Export, Offline-Start und erneutes Entsperren OK")
    changed = " Neues Testpasswort 456 "
    act("settings")
    act("changePw")
    field("old").fill(PW)
    field("n1").fill(changed)
    field("n2").fill(changed)
    click(OK)
    expect(find(".sheet-wrap.on")).to_have_count(1)
    click(CANCEL)
    act("lockNow")
    expect(find("[data-unlock]")).to_be_visible()
    find("[data-p=a]").fill(changed)
    click("[data-unlock] button[type=submit]")
    expect(find("body")).to_have_attribute("data-tab", "start")
    assert stock() == 150
    print("Passwortwechsel mit Leerzeichen und manuelle Sperre OK")

    other = page.context.browser.new_page()
    other.on("pageerror", lambda e: errors.append(str(e)))
    other.set_default_timeout(7000)
    other.goto(url)
    with other.expect_file_chooser() as picker:
        other.locator("[data-from]").click()
    picker.value.set_files(dict(name="sync.json", mimeType="application/json", buffer=data.encode()))
    other.locator(".alert-wrap.on input").fill(PW)
    other.keyboard.press("Enter")
    expect(other.locator("body")).to_have_attribute("data-tab", "start")
    expect(other.locator(".hero-big")).to_contain_text("40")
    assert other.evaluate("__SB.ammoStock([...__SB.M.values()].find(x=>x.t==='ammo'))") == 150
    assert other.evaluate("""async()=> {
      const photos = (await __SB.syncPayload()).records.filter(r=>r.t==='photo');
      return photos.length===2 && photos.every(r=>r.data.startsWith('data:image/'));
    }""")
    other.close()
    assert not errors, errors
    print("Einrichtung aus Sicherung inklusive Foto OK")


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=str(ROOT))) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        with sync_playwright() as pw:
            for engine in sys.argv[1:] or ["chromium", "webkit"]:
                browser = getattr(pw, engine).launch()
                print(engine, browser.version)
                try:
                    check(browser.new_page(locale="de-DE", reduced_motion="reduce"),
                          f"http://127.0.0.1:{server.server_port}/")
                except Exception as exc:
                    import traceback
                    traceback.print_exc(file=sys.stdout)
                    raise
                finally:
                    browser.close()
        server.shutdown()

