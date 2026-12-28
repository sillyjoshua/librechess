import { chromium } from 'playwright'
import assert from 'node:assert/strict'

const url = process.env.SITE_URL || 'http://localhost:3000'
const browser = await chromium.launch()
try {
  const first = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  })
  const second = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  })
  first.setDefaultTimeout(12000)
  second.setDefaultTimeout(12000)
  const errors = []
  for (const page of [first, second])
    page.on('pageerror', (e) => errors.push(e.message))
  async function arrow(page, from, to) {
    const center = async (sq) => {
      const { x, y, width, height } = await page
        .locator('[data-sq=' + sq + ']')
        .boundingBox()
      return [x + width / 2, y + height / 2]
    }
    await page.mouse.move(...(await center(from)))
    await page.mouse.down({ button: 'right' })
    await page.mouse.move(...(await center(to)), { steps: 5 })
    await page.mouse.up({ button: 'right' })
  }
  const move = async (page, from, to) => {
    for (const square of [from, to])
      await page.click('[data-sq=' + square + ']')
  }
  await first.goto(url)
  await first.waitForSelector('.online')
  await first.click('.sides button')
  await first.click('#start')
  await first.waitForSelector('aside input')
  await second.goto(first.url())
  await second.click('form button')
  await first.waitForSelector('#end')
  await second.waitForSelector('#end')
  await arrow(first, 'g1', 'f3')
  await arrow(first, 'e2', 'e4')
  assert.equal(await first.locator('#arrows path').count(), 2)
  await arrow(first, 'e2', 'e4')
  const transform = () =>
    first.locator('#arrows path').getAttribute('transform')
  const original = await transform()
  await first.click('#turn')
  assert.notEqual(await transform(), original)
  await first.click('#turn')
  await second.tap('#annotate')
  await second.dragAndDrop('[data-sq=e7]', '[data-sq=e5]')
  assert.equal(await second.locator('#arrows path').count(), 1)
  await second.tap('#annotate')
  await move(second, 'd7', 'd5')
  await second.click('#cancelQueue')
  assert.equal(await second.locator('.queued').count(), 0)
  await second.dragAndDrop('[data-sq=e7]', '[data-sq=e5]')
  assert.equal(await second.locator('.queued').count(), 2)
  await move(first, 'e2', 'e4')
  assert.equal(await first.locator('#arrows path').count(), 0)
  await first.waitForSelector('text=e5')
  await second.waitForSelector('.moves span:text-is("e5")')
  await move(second, 'a7', 'b6')
  await second.waitForSelector('#cancelQueue')
  await move(first, 'g1', 'f3')
  await second.waitForSelector('.moves span:text-is("Nf3")')
  assert.equal(await second.locator('.queued').count(), 0)
  assert.equal(await second.textContent('aside h2'), 'Your turn')
  await first.reload()
  await first.waitForSelector('text=e5')
  await first.click('#end')
  await first.click('dialog .primary')
  await second.waitForSelector('text=Black wins by resignation')
  await second.waitForSelector('#coach output:text("/100")', { timeout: 45000 })
  assert.match(await second.textContent('.coachLine small'), /^Black/)
  await first.goto(url)
  await first.click('.modes button:nth-child(2)')
  assert.equal(await first.locator('.levels button').count(), 8)
  assert.equal(await first.locator('.levels span').count(), 8)
  await first.click('.levels button:last-child')
  await first.click('.sides button')
  await first.click('#start')
  assert.match(await first.textContent('.player'), /Atlas · ≈3190 Elo/)
  await first.dragAndDrop('[data-sq=e2]', '[data-sq=e4]')
  await first.waitForSelector('.moves span:nth-child(3)')
  assert.equal(await first.textContent('aside h2'), 'Your turn')
  await first.goto(url)
  await first.click('.modes button:nth-child(3)')
  await first.click('#start')
  await first.evaluate(() => {
    window.slides = []
    const animate = Element.prototype.animate
    Element.prototype.animate = function (...args) {
      if (this.matches('.piece')) window.slides.push(this.parentNode.dataset.sq)
      return animate.apply(this, args)
    }
  })
  for (const pair of [
    ['e2', 'e4'],
    ['e7', 'e5'],
    ['g1', 'f3'],
    ['b8', 'c6'],
    ['f1', 'c4'],
    ['g8', 'f6'],
    ['e1', 'g1'],
  ])
    await move(first, ...pair)
  assert.deepEqual(await first.evaluate(() => window.slides.slice(-2)), [
    'g1',
    'f1',
  ])
  await first.emulateMedia({ reducedMotion: 'reduce' })
  await move(first, 'd7', 'd6')
  assert.equal(await first.evaluate(() => window.slides.length), 8)
  await first.goto(url)
  await first.click('.modes button:nth-child(3)')
  await first.click('#start')
  for (const pair of [
    ['f2', 'f3'],
    ['e7', 'e5'],
    ['g2', 'g4'],
    ['d8', 'h4'],
  ])
    await move(first, ...pair)
  assert.equal(await first.textContent('aside h2'), 'Black wins by checkmate')
  await first.waitForSelector('#coach output:text("/100")', { timeout: 45000 })
  assert.match(await first.textContent('#coach p'), /2\. g4/)
  assert.match(await first.textContent('#coach p'), /Qh4#/)
  const score = await first.textContent('#coach output')
  for (const page of [first, second]) {
    const portraits = page.locator('.coachPicks img')
    assert.equal(await portraits.count(), 2)
    await portraits.evaluateAll((images) =>
      Promise.all(images.map((image) => image.decode())),
    )
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    )
  }
  for (const name of [
    'Levy Rozman',
    'Hikaru Nakamura',
    'Magnus Carlsen',
    'Mittens',
    'Evil Levy',
  ]) {
    await first.click('#coach [title="' + name + '"]')
    assert.equal(await first.textContent('#coach strong'), name)
    assert.equal(await first.textContent('#coach output'), score)
  }
  await first.click('[title="Mittens"]')
  await first.waitForSelector('[title="Mittens"] img[src$="/evil-mittens.png"]')
  assert.equal(await first.locator('.laserScene').count(), 0)
  await first.emulateMedia({ reducedMotion: 'no-preference' })
  await first.click('[title="Evil Levy"]')
  await first.click('[title="Mittens"]')
  await first.waitForSelector('.laserBeams')
  await first.waitForSelector('[title="Mittens"] img[src$="/evil-mittens.png"]')
  assert.equal(await first.textContent('#coach output'), score)
  await first.click('[title="Levy Rozman"]')
  assert.equal(await first.locator('.laserScene').count(), 0)
  await first.waitForSelector('[title="Mittens"] img[src$="/mittens.png"]')
  await first.click('.switchSide')
  assert.match(await first.textContent('.coachLine small'), /^Black/)
  await first.click('#coach .playCoach')
  assert.match(await first.textContent('#start'), /Play Levy Rozman/)
  assert.equal(await first.locator('#coach').count(), 0)
  await first.click('#coachMenu')
  await first.click('dialog [title="Mittens"]')
  await first.click('dialog .playCoach')
  await first.click('.levels button:first-child')
  await first.click('.sides button:last-child')
  await first.click('#start')
  await first.waitForSelector('.moves span:nth-child(2)')
  await first.click('#coachMenu')
  await first.click('dialog [title="Evil Levy"]')
  await first.click('#coachDone')
  assert.match(await first.textContent('.player'), /Mittens · ≈1320 Elo/)
  await first.click('#end')
  await first.click('dialog .primary')
  assert.equal(await first.textContent('#coach strong'), 'Evil Levy')
  assert.deepEqual(errors, [])
  console.log('Online, computer and local play passed')
} finally {
  await browser.close()
}
