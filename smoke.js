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
  })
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
  await move(first, 'e2', 'e4')
  await second.waitForSelector('text=e4')
  await move(second, 'e7', 'e5')
  await first.waitForSelector('text=e5')
  await first.reload()
  await first.waitForSelector('text=e5')
  await first.click('#end')
  await first.click('dialog .primary')
  await second.waitForSelector('text=Black wins by resignation')
  await first.goto(url)
  await first.click('.modes button:nth-child(2)')
  await first.click('.sides button')
  await first.click('#start')
  await first.dragAndDrop('[data-sq=e2]', '[data-sq=e4]')
  await first.waitForSelector('.moves span:nth-child(3)')
  assert.equal(await first.textContent('aside h2'), 'Your turn')
  await first.goto(url)
  await first.click('.modes button:last-child')
  await first.click('#start')
  for (const pair of [
    ['f2', 'f3'],
    ['e7', 'e5'],
    ['g2', 'g4'],
    ['d8', 'h4'],
  ])
    await move(first, ...pair)
  assert.equal(await first.textContent('aside h2'), 'Black wins by checkmate')
  console.log('Online, computer and local play passed')
} finally {
  await browser.close()
}
