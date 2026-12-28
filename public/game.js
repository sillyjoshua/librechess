import { Chess } from 'chess.js'
export const times = [
  [1, 0],
  [2, 1],
  [3, 0],
  [3, 2],
  [5, 0],
  [5, 3],
  [10, 0],
  [15, 10],
  [30, 0],
]
export const other = (c) => (c === 'w' ? 'b' : 'w')
export class Game {
  constructor(time, side, casual = false) {
    this.casual = casual === true
    this.board = new Chess()
    this.time = time
    this.host = ['w', 'b'].includes(side)
      ? side
      : Math.random() < 0.5
        ? 'w'
        : 'b'
    this.moves = []
    this.ms = { w: times[time][0] * 60000, b: times[time][0] * 60000 }
    this.start = 0
    this.result = ''
  }
  tick(now = Date.now()) {
    if (!this.start || this.result) return
    const c = this.board.turn()
    this.ms[c] = Math.max(0, this.ms[c] - (now - this.start))
    this.start = now
    if (!this.ms[c])
      this.result = (c === 'w' ? 'Black' : 'White') + ' wins on time'
  }
  play(move, color) {
    this.tick()
    if (!this.start || this.result || this.board.turn() !== color) return false
    let m
    try {
      m = this.board.move(move)
    } catch {
      return false
    }
    this.moves.push(m.san)
    this.ms[color] += times[this.time][1] * 1000
    if (this.board.isCheckmate())
      this.result = (color === 'w' ? 'White' : 'Black') + ' wins by checkmate'
    else if (this.board.isStalemate()) this.result = 'Draw by stalemate'
    else if (this.board.isDraw()) this.result = 'Draw by chess rules'
    return true
  }
  state() {
    return {
      moves: [...this.moves],
      ms: { ...this.ms },
      result: this.result,
      time: this.time,
      running: !!this.start,
      casual: this.casual,
      players: this.players,
      rating: this.rating,
    }
  }
}
