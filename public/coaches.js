import { Chess } from 'chess.js'

const owl = (evil) =>
  '<path fill="' +
  (evil ? '#442338' : '#693e30') +
  '" d="M8 9l24 9L56 9l-3 18Q65 56 32 60T11 27Z"/><path fill="' +
  (evil ? '#af4153' : '#ffc681') +
  '" d="M10 24q8-12 22 2 14-14 22-2L43 49 32 56 21 49Z"/><path fill="#ffb239" d="m26 37 6 10 6-10"/><path stroke="#221a29" stroke-width="4" d="M20 34h24"/>' +
  [21, 43]
    .map(
      (x) =>
        '<circle cx="' +
        x +
        '" cy="33" r="10" fill="' +
        (evil ? '#ff7070' : '#fff6e1') +
        '" stroke="#221a29" stroke-width="3"/><circle cx="' +
        x +
        '" cy="33" r="4" fill="#221a29"/>',
    )
    .join('') +
  (evil
    ? '<path d="m9 21 21 10m4 0 21-10" stroke="#221a29" stroke-width="5"/>'
    : '')
const coaches = [
  [
    'Pip',
    '#ffb3ce',
    '<path fill="#293042" d="M7 37 9 7l17 12h12L55 7l2 30Q58 57 32 57T7 37"/><path fill="#fd9aab" d="m13 15 8 7-8 2m38-9-8 7 8 2M28 40h8l-4 4"/><path d="M12 30q15-3 15 9-14 3-15-9m40 0q-15-3-15 9 14 3 15-9" fill="#bcf793"/><path stroke="#191927" stroke-width="3" d="M20 30v9m24 0v-9"/><path fill="none" stroke="#fff" stroke-width="2" d="M25 45q4 5 7 0 3 5 7 0"/>',
    'Fine. You may sit on my throne.',
    'I saw that gap. So did my whiskers.',
    'Oh, a gift! I do love free things.',
  ],
  [
    'Professor Hoot',
    '#ffe083',
    owl(false),
    'Excellent work. You’ve earned the chalk.',
    'Class, let’s rewind the tape.',
    'A pop quiz on king safety and loose pieces!',
  ],
  [
    'Jet',
    '#70d7ed',
    '<path fill="#273656" d="M4 17h27L22 8q33 1 35 25L41 56H16l6-14L4 32h16Z"/><path fill="#fff" d="M20 26 53 34 36 51H21l9-10Z"/><path fill="#ffae32" d="M44 31q19 1 13 16l-17-5Z"/><circle cx="37" cy="32" r="5" fill="#172130"/><path fill="#73dfff" d="M4 18h27l15 12Z"/>',
    'Fast eyes. Sharp finish.',
    'Hit the brakes here. Check their threats.',
    'Speed bump! Scan checks and captures first.',
  ],
  [
    'Fjord',
    '#90d9bf',
    '<path fill="#56768a" d="M5 54Q4 11 32 11t27 43L32 63Z"/><path fill="#fff" d="M15 40h9l-5 20Zm25 0h9l-4 20Z"/><path stroke="#172233" stroke-width="4" d="M21 25v6m22 0v-6"/><path fill="#e5edf1" d="M32 34Q10 20 8 48q16 2 24-6 8 8 24 6Q54 20 32 34"/><ellipse cx="32" cy="34" rx="8" ry="5" fill="#192537"/>',
    'Beautiful patience. Keep that rhythm.',
    'Take a breath. Compare two plans here.',
    'Give the position a little more time.',
  ],
  [
    'Hex',
    '#ff887f',
    owl(true),
    'Disgustingly good. I demand a rematch.',
    'A tiny crack in your armor. Delicious.',
    'I felt a great disturbance in your position.',
  ],
]

// One bounded search per position. Scores are relative to the side to move.
function analyze(moves, progress, done, fail) {
  const board = new Chess()
  const history = moves.map((m) => board.move(m))
  const terminal = board.isCheckmate() ? 0 : board.isDraw() ? 0.5 : null
  board.reset()
  const worker = new Worker('/engine/stockfish-19-lite-single.js')
  let timer,
    estimate,
    closed = false
  const rows = []
  const stop = () => {
    closed = true
    clearTimeout(timer)
    worker.terminate()
  }
  const error = () => {
    if (!closed) {
      stop()
      fail()
    }
  }
  const send = (msg) => worker.postMessage(msg)
  function next() {
    clearTimeout(timer)
    timer = setTimeout(error, 20000)
    if (rows.length === history.length && terminal !== null)
      return finish(terminal)
    estimate = undefined
    send(
      'position startpos moves ' +
        history
          .slice(0, rows.length)
          .map((m) => m.lan)
          .join(' '),
    )
    send('go nodes 5000')
  }
  function finish(value) {
    stop()
    rows.forEach((row, i) => {
      const after = rows[i + 1]?.value ?? value
      row.loss = row.best === row.san ? 0 : Math.max(0, row.value + after - 1)
    })
    done(rows)
  }
  worker.onerror = error
  worker.onmessage = ({ data }) => {
    if (closed) return
    if (data === 'uciok') return send('isready')
    if (data === 'readyok') return next()
    const score = data.match(/ score (cp|mate) (-?\d+)/)
    if (score)
      estimate =
        score[1] === 'mate'
          ? Number(score[2] > 0)
          : 1 / (1 + Math.exp(-Number(score[2]) / 300))
    if (!data.startsWith('bestmove ')) return
    if (estimate === undefined) return error()
    const i = rows.length
    if (i === history.length) return finish(estimate)
    const best = board
      .moves({ verbose: true })
      .find((m) => m.lan === data.split(' ')[1])
    if (!best) return error()
    const { san, color } = board.move(history[i].san)
    rows.push({
      san,
      color,
      best: best.san,
      value: estimate,
      number: Math.floor(i / 2) + 1 + (color === 'w' ? '. ' : '... '),
    })
    progress(i + 1)
    next()
  }
  timer = setTimeout(error, 30000)
  send('uci')
  return stop
}

let cancel
export function stopReview() {
  cancel?.()
  cancel = null
}
export function review(anchor, moves, side) {
  stopReview()
  const card = document.createElement('section')
  card.id = 'coach'
  anchor.before(card)
  let choice = Math.max(
    0,
    coaches.findIndex(([name]) => name === localStorage.getItem('coach')),
  )
  let color = side || 'w',
    rows,
    count = 0,
    failed = false
  card.innerHTML =
    '<div class="coachPicks">' +
    coaches
      .map(
        ([name, bg, art]) =>
          '<button title="' +
          name +
          '" aria-label="' +
          name +
          '"><svg viewBox="0 0 64 64" aria-hidden="true" style="background:' +
          bg +
          '">' +
          art +
          '</svg></button>',
      )
      .join('') +
    '</div><div class="coachLine"><strong></strong><output></output></div><p></p><div class="coachLine"><small></small><button class="switchSide"></button></div>'
  const buttons = card.querySelectorAll('.coachPicks button')
  const change = card.querySelector('.switchSide')
  buttons.forEach(
    (button, i) =>
      (button.onclick = () => {
        choice = i
        localStorage.setItem('coach', coaches[i][0])
        render()
      }),
  )
  function render() {
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', i === choice))
    const coach = coaches[choice]
    card.querySelector('strong').textContent = coach[0]
    const out = card.querySelector('output'),
      p = card.querySelector('p'),
      note = card.querySelector('small')
    const label = color === 'w' ? 'White' : 'Black'
    note.textContent = label + ' · Stockfish review'
    change.hidden = !!side
    change.textContent = color === 'w' ? 'Rate Black' : 'Rate White'
    change.onclick = () => {
      color = color === 'w' ? 'b' : 'w'
      render()
    }
    out.textContent = ''
    if (!moves.length || (color === 'b' && moves.length === 1)) {
      p.textContent = 'No moves to rate for ' + label + '.'
    } else if (failed) {
      p.textContent = 'Stockfish couldn’t finish this review.'
      change.hidden = false
      change.textContent = 'Retry'
      change.onclick = start
    } else if (!rows) {
      p.textContent = 'Reviewing moves… ' + count + ' / ' + moves.length
    } else {
      const own = rows.filter((r) => r.color === color)
      const worst = own.reduce((a, b) => (a.loss > b.loss ? a : b))
      const score = Math.round(
        (100 * own.reduce((s, r) => s + Math.exp(-6 * r.loss), 0)) / own.length,
      )
      out.textContent = score + '/100'
      out.title = 'Estimated move quality from a quick Stockfish search'
      note.textContent =
        label +
        ' · ' +
        own.length +
        (own.length === 1 ? ' move' : ' moves') +
        ' · Quick estimate'
      const best = own.findLast((r) => r.san === r.best)
      const reply = rows[rows.indexOf(worst) + 1]?.best
      const lesson = reply
        ? ' After ' +
          worst.number +
          worst.san +
          ', watch for ' +
          reply +
          '. Try ' +
          worst.best +
          ' instead.'
        : ' Try ' + worst.best + ' instead of ' + worst.number + worst.san + '.'
      p.textContent =
        worst.loss > 0.035
          ? coach[worst.loss > 0.2 ? 5 : 4] + lesson
          : coach[3] +
            (best
              ? ' ' + best.number + best.san + ' was Stockfish’s top pick.'
              : ' No big slips in this review.')
    }
  }
  function start() {
    failed = false
    count = 0
    render()
    if (!moves.length || (side === 'b' && moves.length === 1)) return
    const fail = () => {
      failed = true
      render()
    }
    try {
      cancel = analyze(
        moves,
        (n) => {
          count = n
          render()
        },
        (result) => {
          rows = result
          render()
        },
        fail,
      )
    } catch {
      fail()
    }
  }
  start()
}
