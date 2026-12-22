"""End-to-end checks of user flows, standalone HTML and offline caching."""

import argparse
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("--base", default="http://127.0.0.1:3000/")
parser.add_argument("--binary", default="/usr/bin/chromium")
args = parser.parse_args()
errors = []


def watch(page):
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.set_default_timeout(10000)
    page.set_default_navigation_timeout(30000)


def fits(page, label):
    widths = page.evaluate("[document.documentElement.clientWidth,document.body.scrollWidth]")
    assert widths[0] >= widths[1], (label, widths)
    assert not errors, errors


def use(page, width, height, url, standalone=False):
    requests = []
    watch(page)
    page.on("request", lambda r: requests.append((r.method, r.url)))
    page.goto(url)
    page.wait_for_selector(".trip-main")
    expect(page.locator(".trip-card")).to_have_count(8)
    fits(page, "home")
    if width < 761:
        page.locator("[data-do=menu]").click()
        page.locator("dialog [data-do=about]").click()
        expect(page.locator("dialog")).to_contain_text("TasteAtlas")
        page.locator(".close-modal").click()
        expect(page.locator("dialog")).not_to_be_visible()
    assert page.locator(".brand img").first.evaluate("(el)=>el.complete && el.naturalWidth>0")
    page.locator("[data-do=next]").click()
    page.wait_for_function("document.querySelector('.carousel').scrollLeft>0")
    page.locator("[data-do=prev]").click()
    page.locator(".submit").click()
    expect(page.locator(".error")).to_contain_text("starting city")
    page.locator("#from").fill("Nonexistentcity")
    expect(page.locator(".menu-empty")).to_have_count(1)
    page.locator("#from").fill("Bangalore")
    page.locator("#from").press("ArrowDown")
    page.locator("#from").press("Enter")
    expect(page.locator("#from")).to_have_value("Bengaluru")
    page.locator("#to").fill("Bengaluru")
    page.locator(".submit").click()
    expect(page.locator(".error")).to_contain_text("different cities")
    page.locator("#to").fill("Mysor")
    page.locator("#to-list [role=option]").first.click()
    expect(page.locator("#to")).to_have_value("Mysuru")
    page.locator(".swap button").click()
    expect(page.locator("#from")).to_have_value("Mysuru")
    page.locator(".swap button").click()
    page.locator(".submit").click()
    expect(page.locator(".result-heading")).to_contain_text("Mysuru")
    expect(page.locator("#map canvas")).to_have_count(1)
    expect(page.locator(".places-list")).to_contain_text("Maddur")
    fits(page, "results")
    page.locator(".radius select").select_option("5")
    page.locator(".place-card").filter(has_text="Maddur Tiffany").locator("button.add").click()
    page.locator(".place-card").filter(has_text="Kamat Lokaruchi").locator("button.add").click()
    waypoints = parse_qs(urlparse(page.locator(".summary a.btn").get_attribute("href")).query)[
        "waypoints"
    ][0]
    assert waypoints.index("Kamat") < waypoints.index("Maddur")
    assert not page.evaluate("localStorage.length")
    page.locator(".tabs button").nth(1).click()
    page.locator(".place-content").first.click()
    expect(page.locator("#modal-title")).to_contain_text("Vinayaka Mylari")
    expect(page.locator(".dish-list")).to_contain_text("Masala dosa")
    assert (
        page.locator(".cite a")
        .first.get_attribute("href")
        .startswith("https://www.tasteatlas.com/")
    )
    page.locator("dialog .heart").click()
    page.locator(".close-modal").click()
    page.locator(".tabs button").nth(2).click()
    expect(page.locator(".places-list")).to_contain_text("Mysuru Palace")
    page.locator(".back-row .heart").click()
    page.locator(".nav-actions [data-do=saved]").click()
    expect(page.locator(".trip-card")).to_have_count(1)
    expect(page.locator(".place-card")).to_have_count(1)
    page.reload()
    page.locator(".nav-actions [data-do=saved]").click()
    expect(page.locator(".place-card")).to_have_count(1)
    page.locator(".trip-main").click()
    expect(page.locator(".summary .caption")).to_have_text("2/3 stops")
    expect(page.locator(".itinerary .via")).to_have_count(2)
    page.locator(".itinerary .via button").first.click()
    page.reload()
    page.locator(".nav-actions [data-do=saved]").click()
    page.locator(".trip-main").click()
    expect(page.locator(".summary .caption")).to_have_text("1/3 stops")
    expect(page.locator(".itinerary .via")).to_contain_text("Maddur")
    page.locator(".nav-actions [data-do=saved]").click()
    page.locator("[data-do=clear]").click()
    page.locator("[data-do=confirm-clear]").click()
    assert not page.evaluate("localStorage.length")
    page.locator("footer [data-do=explore]").click()
    page.locator(".search-field input").fill("Pondicherry")
    page.locator(".guide-button").first.click()
    expect(page.locator("h1")).to_contain_text("Puducherry")
    page.locator(".back-row [data-do=use-guide]").click()
    expect(page.locator("#to")).to_have_value("Puducherry")
    page.locator("#from").fill("New Delhi to Jaipur")
    page.locator(".submit").click()
    expect(page.locator(".result-heading h1")).to_contain_text("Jaipur")
    page.locator("[data-do=choose-via]").click()
    expect(page.locator(".via-options")).to_contain_text("Behror")
    page.locator(".via-picker input").fill("Behr")
    page.locator(".via-picker input").press("Enter")
    expect(page.locator(".route-options")).to_contain_text("Via Behror")
    expect(page.locator(".itinerary .town")).to_contain_text("Behror")
    expect(page.locator(".summary .caption")).to_have_text("1/3 stops")
    page.locator(".place-card").filter(has_text="Old Rao Hotel").locator("button.add").click()
    waypoints = parse_qs(urlparse(page.locator(".summary a.btn").get_attribute("href")).query)[
        "waypoints"
    ][0]
    assert waypoints.startswith("Old Rao Hotel") and waypoints.endswith("|27.89007,76.28582")
    page.locator(".place-card button.add[aria-pressed=false]").first.click()
    page.locator(".place-card button.add[aria-pressed=false]").first.click()
    expect(page.locator(".summary .caption")).to_have_text("3/3 stops")
    expect(page.locator(".toast")).to_contain_text("Remove a stop")
    page.locator(".back-row .heart").click()
    page.reload()
    page.locator(".nav-actions [data-do=saved]").click()
    expect(page.locator(".trip-card")).to_contain_text("Via Behror")
    page.locator(".trip-main").click()
    expect(page.locator(".summary .caption")).to_have_text("3/3 stops")
    expect(page.locator(".itinerary .town")).to_contain_text("Behror")
    page.locator(".back-row .heart").click()
    assert not page.evaluate("localStorage.length")
    page.locator(".itinerary [data-do=via-reset]").click()
    expect(page.locator(".summary .caption")).to_have_text("0/3 stops")
    page.locator("[data-do=edit]").click()
    expect(page.locator("#to")).to_have_value("Jaipur")
    page.locator("footer [data-do=about]").click()
    expect(page.locator("dialog")).to_contain_text("TasteAtlas")
    page.keyboard.press("Escape")
    expect(page.locator("dialog")).not_to_be_visible()
    fits(page, "guide")
    assert all(
        (u.startswith("data:") or u.startswith(url)) and method == "GET" for method, u in requests
    ), [a for a in requests if not a[1].startswith("data:")][:16]
    assert not any(
        "Bengaluru" in u or "Mysuru" in u for _, u in requests if not u.startswith("data:")
    )
    print("PASS", width, height, "standalone" if standalone else "web", flush=True)


with sync_playwright() as ab:
    b = ab.chromium.launch(executable_path=args.binary)
    for width, height, standalone in [(1366, 880, False), (390, 844, False), (360, 780, True)]:
        url = "http://127.0.0.1:39001/Raasta.html" if standalone else args.base
        page = b.new_page(
            viewport={"width": width, "height": height},
            service_workers="block",
            is_mobile=width < 760,
            has_touch=width < 760,
            reduced_motion="reduce",
        )
        if standalone:
            # Isolate the file in memory. No resource besides this HTML is available.
            page.route(
                "**/*",
                lambda r: (
                    r.fulfill(path=ROOT / "out/Raasta.html", content_type="text/html")
                    if r.request.url == url
                    else r.abort()
                ),
            )
        else:
            page.route(
                "**/routing.js",
                lambda r: r.fulfill(
                    body='window.RAASTA_ROUTING="";', content_type="text/javascript"
                ),
            )
        try:
            use(page, width, height, url, standalone)
        except Exception:
            page.screenshot(path=str(ROOT / ".cache/failure.png"))
            print("Page errors:", errors)
            raise
        page.close()
    # Exercise real route geometry and separate menu/branch sources.
    page = b.new_page(service_workers="block", viewport={"width": 360, "height": 760})
    watch(page)
    page.route(
        "**/routing.js",
        lambda r: r.fulfill(body='window.RAASTA_ROUTING="";', content_type="text/javascript"),
    )
    page.goto(args.base)
    page.locator("#from").fill("Chennai to Madurai")
    page.locator(".submit").click()
    page.locator(".place-card").filter(has_text="Ulundurpettai").locator(
        ".place-content"
    ).first.click()
    expect(page.locator("dialog .cite a").first).to_have_attribute(
        "href",
        "https://thalappakatti.com/store-locator/pondicherry/dindigul-thalappakatti-ulundurpet-pondicherry",
    )
    expect(page.locator("dialog .cite a.sub-link")).to_have_attribute(
        "href", "https://thalappakatti.com/"
    )
    expect(page.locator("dialog .dish-list")).to_contain_text("Naidu mutton biryani")
    page.locator(".close-modal").click()
    page.locator("[data-do=edit]").click()
    page.locator("#from").fill("Lucknow to Varanasi")
    page.locator(".submit").click()
    expect(page.locator(".places-list")).to_contain_text("Dahi jalebi")
    page.locator(".places-list [data-do=choose-via]").click()
    expect(page.locator(".via-options")).to_contain_text("Dahi jalebi at Maurya Misthan Bhandar")
    expect(page.locator(".via-options")).to_contain_text("44 km from route")
    fits(page, "optional food town")
    page.locator(".via-options button").filter(has_text="Ayodhya").click()
    expect(page.locator(".route-options")).to_contain_text("Via Ayodhya")
    expect(page.locator(".place-card").first).to_be_visible()
    expect(page.locator(".places-list")).to_contain_text("Maurya Misthan Bhandar")
    assert not page.evaluate("localStorage.length")
    page.locator("[data-do=edit]").click()
    page.locator("#from").fill("Indore to Dewas")
    page.locator(".submit").click()
    expect(page.locator(".destination-link")).to_contain_text("Browse nearby guides")
    page.locator(".destination-link").click()
    expect(page.locator(".nearby").first).to_be_visible()
    fits(page, "nearby destinations")
    print("PASS menu sources, optional food towns and nearby guides")
    page.close()
    # Private tabs and local file viewers can deny all persistent state.
    page = b.new_page(service_workers="block", viewport={"width": 320, "height": 740})
    watch(page)
    page.add_init_script("""(() => {
        const blocked=()=>{ throw new DOMException("Unavailable", "SecurityError") };
        Object.defineProperty(window,'localStorage',{get:blocked});
        history.replaceState=history.pushState=blocked;
    })();""")
    page.route(
        "**/routing.js",
        lambda r: r.fulfill(body='window.RAASTA_ROUTING="";', content_type="text/javascript"),
    )
    page.goto(args.base)
    page.locator("footer [data-do=explore]").click()
    page.locator(".search-field input").fill("Udupi")
    page.locator(".guide-button").first.click()
    expect(page.locator(".places-list")).to_contain_text("Gadbad ice cream")
    page.locator(".place-content").first.click()
    expect(page.locator("dialog")).to_contain_text("location is approximate")
    page.locator("dialog .heart").click()
    expect(page.locator("dialog .heart")).to_have_attribute("aria-pressed", "true")
    page.locator(".close-modal").click()
    page.locator(".back-row [data-do=back]").click()
    expect(page.locator(".guide-button").first).to_contain_text("Udupi")
    page.locator(".nav-actions [data-do=saved]").click()
    expect(page.locator(".place-card")).to_have_count(1)
    page.reload()
    page.locator(".nav-actions [data-do=saved]").click()
    expect(page.locator(".place-card")).to_have_count(0)
    fits(page, "restricted browser")
    print("PASS 320px layout with no local storage or history")
    page.close()
    page = b.new_page()
    watch(page)
    page.goto(args.base)
    page.evaluate("navigator.serviceWorker.ready.then(()=>true)")
    page.reload(wait_until="networkidle")
    page.context.set_offline(True)
    page.reload()
    page.locator(".trip-main").first.click()
    expect(page.locator("h1")).to_contain_text("Jaipur")
    expect(page.locator("#map canvas")).to_have_count(1)
    print("PASS offline service worker")
    fits(page, "offline")
    page.close()
    # A simulated India polyline exercises the real client path without a key
    # or a billable Google request. The proxy shape is tested in server.test.mjs.
    page = b.new_page(service_workers="block")
    watch(page)
    requests = []
    page.route(
        "**/routing.js",
        lambda r: r.fulfill(body='window.RAASTA_ROUTING="/route";', content_type="text/javascript"),
    )

    def encode(points):
        last = [0, 0]
        result = ""
        for pt in points:
            for idx, value in enumerate(pt):
                d = round(value * 1e5) - last[idx]
                last[idx] += d
                code = d << 1 if d >= 0 else ~(d << 1)
                while code >= 32:
                    result += chr(63 + ((code & 31) | 32))
                    code >>= 5
                result += chr(63 + code)
        return result

    def service(r):
        req = r.request
        assert req.method == "POST" and "cookie" not in req.headers
        data = req.post_data_json
        requests.append(data)
        if len(requests) > 1:
            r.fulfill(status=503)
            return
        line = encode([data["from"], [28.245, 76.814], [27.89, 76.29], data["to"]])
        r.fulfill(
            json={
                "duration": "17280s",
                "distanceMeters": 281300,
                "polyline": {"encodedPolyline": line},
            }
        )

    page.route("**/route", service)
    page.goto(args.base)
    page.locator(".trip-main").first.click()
    expect(page.locator(".route-source")).to_have_text("Route from Google Maps")
    expect(page.locator(".result-heading")).to_contain_text("281 km")
    expect(page.locator("#map")).to_have_count(0)
    expect(page.locator(".places-list")).to_contain_text("Old Rao Hotel")
    assert requests == [{"from": [28.6139, 77.20901], "to": [26.91546, 75.81898]}]
    page.locator("[data-do=choose-via]").click()
    page.locator("[data-do=via-town]").filter(has_text="Behror").click()
    expect(page.locator(".route-source")).to_contain_text("Google Maps unavailable")
    expect(page.locator("#map canvas")).to_have_count(1)
    assert requests[1] == {**requests[0], "via": [27.89007, 76.28582]} and len(requests) == 2
    assert not page.evaluate("localStorage.length")
    fits(page, "online and fallback")
    print("PASS simulated Google routing and service outage")
    b.close()
