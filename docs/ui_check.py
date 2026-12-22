from playwright.sync_api import sync_playwright
import time, json, os
from pathlib import Path
out=Path('docs/evidence')
def nooverflow(page):
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'horizontal overflow'
with sync_playwright() as p:
    print('Chromium',flush=True)
    for w,h in [(1440,900),(1366,768),(390,844)]:
        b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None, args=['--no-sandbox','--single-process','--no-zygote','--disable-dev-shm-usage'])
        page=b.new_page(viewport={'width':w,'height':h})
        errors=[]
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.goto('http://127.0.0.1:3000'); page.wait_for_selector('h1')
        page.evaluate('document.fonts.ready'); nooverflow(page)
        page.wait_for_timeout(250); page.screenshot(path=str(out/f'home-{w}.png'),full_page=True)
        page.get_by_role('button',name='Начать игру').click()
        page.get_by_role('button',name='Создать аккаунт').click()
        page.locator('[name=login]').fill('ui_'+str(w)+'_'+str(int(time.time()))[-6:])
        page.locator('[name=password]').fill('test_pass_707')
        page.locator('form button.go').click()
        page.wait_for_selector('.tickets')
        nooverflow(page); page.wait_for_timeout(250); page.screenshot(path=str(out/f'levels-{w}.png'),full_page=True)
        page.locator('[data-a=start0]').click()
        page.wait_for_selector('.board .card')
        assert page.locator('.card').count()==12
        page.locator('[data-a=flip0]').click()
        page.wait_for_selector('.card.seen')
        page.reload(); page.wait_for_selector('.card.seen')
        assert page.locator('.card.seen').count()==1
        nooverflow(page); page.wait_for_timeout(250); page.screenshot(path=str(out/f'game-{w}.png'),full_page=True)
        page.locator('[data-a=pause]').click()
        assert page.locator('dialog').is_visible()
        page.locator('[data-a=close]').click()
        page.locator('#account').click(); page.wait_for_selector('.username')
        page.locator('[data-a=logout]').click(); page.wait_for_selector('h1')
        assert not errors, errors
        print(f'{w}x{h}: home, registration, levels, flip, reload, pause, profile, logout PASS',flush=True)
        b.close()
    b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None, args=['--no-sandbox','--single-process','--no-zygote','--disable-dev-shm-usage'])
    page=b.new_page(viewport={'width':1440,'height':900})
    page.goto('http://127.0.0.1:3000'); page.locator('#account').click()
    page.wait_for_timeout(250); page.screenshot(path=str(out/'login.png'),full_page=True)
    page.locator('[name=login]').fill('admin'); page.locator('[name=password]').fill('123')
    page.locator('form button.go').click(); page.locator('#admin').click()
    page.wait_for_selector('.admin-table')
    page.wait_for_timeout(250); page.screenshot(path=str(out/'admin.png'),full_page=True)
    page.locator('button[data-a^=reset]').first.click()
    assert page.locator('dialog').is_visible()
    page.locator('button[data-a^=confirm]').click()
    page.wait_for_selector('aside:not(:empty)')
    assert 'сброшен' in page.locator('aside').inner_text()
    print('Admin login / table / confirm reset PASS',flush=True)
    # timing with actual UI session: authenticated GET from browser via active session refresh
    vals=page.evaluate("""async()=>{const r=await fetch('/api/auth/refresh',{method:'POST'});const {access}=await r.json();let out={};for(const path of ['progress','leaderboard','admin/users']){let a=[];for(let i=0;i<10;i++){let t=performance.now();let r=await fetch('/api/'+path,{headers:{Authorization:'Bearer '+access}});await r.json();if(!r.ok)throw Error(r.status);a.push(Math.round((performance.now()-t)*10)/10)}out[path]=a}return out}""")
    (out/'api-timing.json').write_text(json.dumps(vals,indent=2))
    print('API timing: 10 GET per endpoint saved',flush=True)
    b.close()
    try:
        f=p.firefox.launch()
        page=f.new_page(viewport={'width':1366,'height':768})
        page.goto('http://127.0.0.1:3000'); page.wait_for_selector('h1'); nooverflow(page)
        print('Firefox 1366x768 home PASS')
        page.wait_for_timeout(250); page.screenshot(path=str(out/'firefox-home.png'))
        f.close()
    except Exception as e: print('Firefox not run:',str(e).splitlines()[0])
