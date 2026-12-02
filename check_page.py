#!/usr/bin/env python3
"""Open index.html in a headless browser, go through every example and report the status line and any script error.

Needs Playwright for Python (pip install playwright; playwright install chromium).
Set CHROME=/path/to/chrome to use an installed browser instead of Playwright's own.
"""
import asyncio, os, pathlib
from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parent
URL = (ROOT / "index.html").as_uri()


async def main():
    async with async_playwright() as p:
        chrome = os.environ.get("CHROME")
        browser = await p.chromium.launch(executable_path=chrome, args=["--no-sandbox"]) if chrome else await p.chromium.launch()
        errors = []
        page = await browser.new_page(viewport={"width": 1440, "height": 900})
        page.on("pageerror", lambda e: errors.append(str(e)))
        await page.goto(URL)
        await page.wait_for_timeout(600)
        count = await page.locator("#example option:not([hidden])").count()
        (ROOT / "shots").mkdir(exist_ok=True)
        for i in range(count):
            await page.select_option("#example", str(i))
            await page.wait_for_timeout(300)
            label = await page.evaluate("() => document.getElementById('example').selectedOptions[0].textContent")
            status = await page.inner_text("#pill")
            placeholders = await page.locator("#rs-out .l.todo").count()
            cargo = not await page.evaluate("() => document.getElementById('tab-cargo').hidden")
            print(f"{i}  {label}: {status}; placeholder lines: {placeholders}; Cargo.toml tab: {cargo}")
            await page.screenshot(path=str(ROOT / "shots" / f"example_{i}.png"), full_page=True)
        print("script errors:", errors or "none")
        await browser.close()


asyncio.run(main())
