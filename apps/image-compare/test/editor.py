"""내장 사진이 있는 단독 HTML과 빈 편집본을 격리된 Chrome에서 검사한다."""
from pathlib import Path
import json
import sys

from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
source, out = map(Path, sys.argv[1:])
out.mkdir(parents=True, exist_ok=False)
memo = '눈 <표시> 확인\n</script><script>throw 1</script> $&'
errors = []


def open_page(page, path):
    page.goto(path.resolve().as_uri())
    page.locator('#ink').wait_for()
    page.evaluate("document.fonts.ready")
    page.wait_for_timeout(150)
    assert page.evaluate("document.fonts.check('15px Pretendard')")


def download(page, button, path):
    with page.expect_download() as result:
        page.locator(button).click()
    result.value.save_as(path)
    assert path.stat().st_size > 1000


def draw(page, x, y, dx, dy):
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x + dx, y + dy, steps=12)
    page.mouse.up()


def pixel(page, selector, offset):
    return page.locator(selector).evaluate(
        "(c, d) => Array.from(c.getContext('2d').getImageData(c.width/2+d,c.height/2,1,1).data)", offset)


def verify_seed(page):
    open_page(page, source)
    expect(page.locator('#refValue')).to_have_text('50%')
    expect(page.locator('#modelValue')).to_have_text('100%')
    for layer in ['model', 'ref']:
        slider = page.locator('#' + layer + 'Opacity')
        for key, value in [('Home', '0%'), ('End', '100%'), ('ArrowLeft', '99%')]:
            slider.press(key)
            expect(page.locator('#' + layer + 'Value')).to_have_text(value)
    for key in ['previous', 'original', 'portrait', 'latest']:
        page.select_option('#model', key)
        expect(page.locator('#model')).to_have_value(key)
    page.click('[data-ref="0"]')
    page.click('[data-view="eyes"]')
    page.click('[data-view="mouth"]')
    page.click('[data-view="face"]')
    page.click('#reset')
    zoom = page.locator('#zoomValue')
    initial_zoom = zoom.inner_text()
    page.mouse.move(530, 410)
    page.mouse.wheel(0, -160)
    expect(zoom).not_to_have_text(initial_zoom)
    page.click('[data-view=face]')
    session = page.context.new_cdp_session(page)
    def touch(event, distance):
        pts = [{'x':530+x, 'y':400, 'id':i} for i,x in enumerate([-distance,distance])] if distance else []
        session.send('Input.dispatchTouchEvent', {'type':event, 'touchPoints':pts})
    print('휠 통과', flush=True)
    touch('touchStart', 32)
    touch('touchMove', 66)
    page.wait_for_timeout(100)
    touch('touchEnd', 0)
    print('터치 배율',zoom.inner_text(),errors,flush=True)
    expect(zoom).not_to_have_text(initial_zoom)
    expect(page.locator('#undo')).to_be_disabled()
    page.click('[data-view=face]')
    photos = pixel(page, '#photo', 0)
    rect = page.locator('#ink').bounding_box()
    x, y = rect['x']+rect['width']/2, rect['y']+rect['height']/2
    draw(page, x-110, y, 220, 0)
    assert pixel(page, '#ink', 0)[3] == 255
    page.keyboard.press('e')
    draw(page, x, y-50, 0, 100)
    assert pixel(page, '#ink', 0)[3] == 0
    assert pixel(page, '#ink', 70)[3] == 255
    assert pixel(page, '#photo', 0) == photos
    page.keyboard.press('Control+z')
    assert pixel(page, '#ink', 0)[3] == 255
    page.keyboard.press('Control+Shift+z')
    assert pixel(page, '#ink', 0)[3] == 0
    page.get_by_text('선 전체 지우기', exact=True).click()
    page.mouse.click(x+70, y)
    assert pixel(page, '#ink', -70)[3] == 0
    page.click('#undo')
    assert pixel(page, '#ink', -70)[3] == 255
    page.click('#clear')
    assert pixel(page, '#ink', -70)[3] == 0
    page.click('#undo')
    page.keyboard.press('a')
    draw(page, x-80, y+80, 150, 0)
    page.keyboard.press('v')
    assert pixel(page, '#ink', -70)[3] == 0
    page.fill('#note', memo)
    page.evaluate("() => { window.working = HTMLCanvasElement.prototype.toBlob; HTMLCanvasElement.prototype.toBlob = cb => cb(null) }")
    print('저장 실패 유도',flush=True)
    page.click('#savePng')
    expect(page.locator('.toast')).to_contain_text('만들지 못했습니다')
    expect(page.locator('#note')).to_have_value(memo)
    page.evaluate("() => { HTMLCanvasElement.prototype.toBlob = window.working }")
    download(page, '#savePng', out/'output.png')
    page.click('#showInk')
    page.click('#plus')
    assert pixel(page, '#ink', -80)[3] > 0
    page.click('#minus')
    page.click('[data-mode=move]')
    draw(page,x,y,0,80)
    assert pixel(page, '#ink', -70)[3] == 0
    page.click('[data-view=face]')
    page.wait_for_timeout(350)
    page.reload()
    page.locator('#ink').wait_for()
    expect(page.locator('#note')).to_have_value(memo)
    download(page, '#savePage', out/'saved.html')
    open_page(page, out/'saved.html')
    expect(page.locator('#note')).to_have_value(memo)
    assert pixel(page, '#ink', 0)[3] == 0 and pixel(page, '#ink', 70)[3] == 255
    data = page.evaluate("JSON.parse(document.querySelector('#project').textContent).settings")
    assert [s['kind'] for s in data['strokes']] == ['pen', 'erase', 'arrow']
    page.screenshot(path=out/'reopened.png')
    page.goto((out/'output.png').resolve().as_uri())
    pixels = page.evaluate("""() => {
      const img = document.images[0], c = document.createElement('canvas')
      c.width = img.naturalWidth
      c.height = img.naturalHeight
      const ctx = c.getContext('2d')
      ctx.drawImage(img,0,0)
      return [c.width, c.height, ...[624,670].map(x=>[...ctx.getImageData(x,525,1,1).data])]
    }""")
    assert pixels[0] == 1254 and pixels[1] > 1340 and pixels[2][3] == 255
    assert pixels[2] != pixels[3] and pixels[3][:3] == [255,80,35], pixels
    print('화면, 복구와 PNG', pixels)
    return {'stage': rect, 'png': pixels, 'marks': len(data['strokes'])}


def verify_generic(page):
    open_page(page, root/'dist/index.html')
    page.screenshot(path=out/'empty.png')
    drop = page.locator('.pick input').first
    drop.set_input_files(out/'output.png')
    page.wait_for_selector('.thumb img')
    files = page.locator('.thumb input')
    files.last.set_input_files(out/'reopened.png')
    expect(page.locator('.thumb img')).to_have_count(2)
    before = pixel(page, '#photo', 0)
    files.first.set_input_files({'name':'bad.png', 'mimeType':'image/png', 'buffer':b'bad'})
    expect(page.locator('.error')).to_be_visible()
    assert pixel(page, '#photo', 0) == before
    assert page.evaluate("document.querySelectorAll('.thumb img').length") == 2
    page.wait_for_timeout(400)
    page.reload()
    expect(page.locator('.thumb img')).to_have_count(2)
    page.keyboard.press('e')
    expect(page.locator('#eraser')).to_be_visible()
    for width, height in [(390,844), (320,700), (762,600)]:
        page.set_viewport_size({'width':width,'height':height})
        page.click('[data-mode=erase]')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert page.locator('.workspace').evaluate('e=>e.scrollWidth<=e.clientWidth')
    print('사진 교체, 손상된 파일 거절, 작은 창 확인')


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', args=['--disable-gpu'])
    try:
        page = browser.new_page(viewport={'width':1440,'height':900}, accept_downloads=True, has_touch=True)
        page.set_default_timeout(6000)
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('request',lambda r:errors.append('외부 요청') if r.url.startswith('http') else None)
        results = verify_seed(page)
        verify_generic(page)
        assert not errors, errors
        (out/'results.json').write_text(json.dumps(results,indent=2), encoding='utf-8')
    finally:
        browser.close()
