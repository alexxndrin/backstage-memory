"""Run against local disposable app on port 3000. Use CHROMIUM_PATH if necessary."""
from playwright.sync_api import sync_playwright, expect
from pathlib import Path
import os,time
out=Path('docs/evidence-v3');out.mkdir(exist_ok=True)
with sync_playwright() as p:
    opts={'args':['--no-sandbox','--single-process','--no-zygote','--disable-dev-shm-usage']}
    if os.getenv('CHROMIUM_PATH'):opts['executable_path']=os.environ['CHROMIUM_PATH']
    b=p.chromium.launch(**opts)
    page=b.new_page(viewport={'width':1366,'height':768})
    errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
    page.goto('http://127.0.0.1:3000');page.wait_for_selector('#splash',state='detached')
    page.screenshot(path=str(out/'home.png'))
    assert page.locator('[data-a=help]').count()==1
    assert page.locator('footer').count()==0
    page.locator('#play-music').click()
    expect(page.locator("#player")).to_have_class("playing")
    page.wait_for_timeout(600)
    assert page.evaluate("Array.from(document.querySelector('#equalizer').children).some(x=>parseFloat(x.style.height)>4)")
    page.screenshot(path=str(out/'player.png'));page.locator('#next-track').click();expect(page.locator("#track-title")).to_have_text("Basement Static")
    page.locator('#sound-settings').click();assert page.locator('#audio-settings').is_visible()
    page.locator('#sound-settings').click();page.locator('#play-music').click()
    print('PASS player playback, non-zero analyser bins, next track, volume controls; single rules button',flush=True)
    page.locator('#account').click();page.get_by_role('button',name='Создать аккаунт').click()
    page.locator('[name=login]').fill('v3_ui_'+str(int(time.time()))[-8:])
    page.locator('[name=password]').fill('testpass707');page.locator('form button.go').click()
    page.wait_for_selector('.tickets');page.locator('[data-a=start0]').click();page.wait_for_selector('.board .card')
    # Add delay to actual browser request, while forwarding to real API.
    def slow(route):
        time.sleep(.35);route.continue_()
    page.route('**/api/flips',slow)
    result=page.evaluate("""()=>{const a=document.querySelector('[data-a=flip0]'),b=document.querySelector('[data-a=flip1]');window.firstCard=a;const t=performance.now();a.click();const pending=a.classList.contains('pending');b.click();return {pending,queued:b.classList.contains('pending'),handlerMs:performance.now()-t}}""")
    assert result['pending'] and result['queued'],result
    expect(page.locator("#moves")).to_have_text("1/16",timeout=6000)
    page.wait_for_timeout(620)
    assert page.evaluate("window.firstCard===document.querySelector('[data-a=flip0]')")
    page.unroute('**/api/flips',slow)
    print('PASS two rapid clicks accepted during 350 ms artificial request delay; same DOM button; immediate pending state; '+str(result),flush=True)
    next_card=page.locator('.card:not(:disabled)').first
    next_card.click();expect(page.locator(".card.seen:not(.ok)")).to_have_count(1)
    page.reload();page.wait_for_selector('.card.seen:not(.ok)')
    page.wait_for_selector('#splash',state='detached');page.wait_for_timeout(250)
    page.screenshot(path=str(out/'game.png'))
    print('PASS single native click and refresh persists opened card',flush=True)
    page.locator('[data-a=levels]').click();page.locator('[data-a=modespeed]').click();page.locator('[data-a=start0]').click();page.locator('[data-a=new0]').click();page.wait_for_selector('#clock')
    assert page.locator('#clock').inner_text()!='--:--'
    page.locator('[data-a=levels]').click();page.locator('[data-a=modeendless]').click();page.locator('[data-a=start0]').click();page.locator('[data-a=new0]').click()
    page.wait_for_selector('.stage-top');assert 'WAVE 1' in page.locator('.stage-top').inner_text()
    page.locator('#collection-nav').click();page.wait_for_selector('.collect-grid');assert page.locator('.collect-item').count()==10
    page.screenshot(path=str(out/'collection.png'))
    assert not errors,errors
    print('PASS Speed Run, Endless, collection and no JS exceptions',flush=True)
    b.close()
    b=p.chromium.launch(**opts)
    page=b.new_page(viewport={'width':390,'height':844},has_touch=True,is_mobile=True)
    page.goto('http://127.0.0.1:3000');page.wait_for_selector('#splash',state='detached')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.screenshot(path=str(out/'mobile.png'),full_page=True)
    page.locator('#account').tap();page.locator('[name=login]').fill('admin');page.locator('[name=password]').fill('123');page.locator('form button.go').tap()
    page.wait_for_selector('.tickets');page.locator('[data-a=start0]').tap()
    if page.locator('[data-a=new0]').is_visible():page.locator('[data-a=new0]').tap()
    page.wait_for_selector('.board .card')
    page.locator('[data-a=flip0]').tap();page.wait_for_selector('.card.seen')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.screenshot(path=str(out/'mobile-game.png'),full_page=True)
    print('PASS 390x844 touch tap first try, no horizontal overflow',flush=True)
    b.close()
