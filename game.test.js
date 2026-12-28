import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from './public/game.js'

test('moves require a second player, a legal move and the correct seat', () => {
  const g = new Game(1, 'w')
  assert.equal(g.play('e4', 'w'), false)
  g.start = Date.now()
  assert.equal(g.play('e4', 'b'), false)
  assert.equal(g.play('e5', 'w'), false)
  assert.equal(g.play({ from: 'e2', to: 'e4' }, 'w'), true)
  assert.equal(g.play('e5', 'w'), false)
  assert.deepEqual(g.moves, ['e4'])
  assert.ok(g.ms.w > 120000)
})
test('mate ends play', () => {
  const g = new Game(6, 'w')
  g.start = Date.now()
  for (const move of ['f3', 'e5', 'g4', 'Qh4'])
    assert.ok(g.play(move, g.board.turn()))
  assert.equal(g.result, 'Black wins by checkmate')
  assert.equal(g.play('e4', 'w'), false)
})
test('a flag ends play before increment', () => {
  const g = new Game(1, 'b')
  g.start = Date.now() - 121000
  assert.equal(g.play('e4', 'w'), false)
  assert.equal(g.result, 'Black wins on time')
})
test('repetition ends play', () => {
  const g = new Game(6, 'b')
  g.start = Date.now()
  for (const move of ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8'])
    g.play(move, g.board.turn())
  assert.match(g.result, /Draw/)
})
