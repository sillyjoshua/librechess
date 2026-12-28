import { Chess } from 'chess.js'

const coaches = [
  {
    name: 'Levy Rozman',
    focus: 'Lessons',
    praise: 'Good work. Can you explain why the move works?',
    tip: 'Before moving, ask what your opponent wants.',
  },
  {
    name: 'Hikaru Nakamura',
    focus: 'Tactics',
    praise: 'Sharp play. Keep scanning for forcing moves.',
    tip: 'Calculate their checks and captures first.',
  },
  {
    name: 'Magnus Carlsen',
    focus: 'Strategy',
    praise: 'Solid play. Look for the next small improvement.',
    tip: 'Compare two candidate moves before committing.',
  },
  {
    name: 'Mittens',
    portrait: '/mittens.png',
    praise: 'Purrfect. I’ll let you keep your pieces this time.',
    tip: 'Meow. You left the door open for a little ambush.',
  },
  {
    name: 'Evil Levy',
    portrait: '/evil-levy.png',
    praise: 'How inconvenient. I had a whole roast prepared.',
    tip: 'Your opponent’s nightmare just became yours.',
  },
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

function setupMittens(card) {
  const cat = card.querySelector('[title="Mittens"] img')
  const original = cat.src
  const transformed = new Image()
  transformed.src = '/evil-mittens.png'
  const stage = document.createElement('div')
  stage.className = 'laserScene'
  stage.setAttribute('aria-hidden', 'true')
  let previous,
    timer,
    run = 0
  return async (name) => {
    if (name === previous) return
    const fire = name === 'Mittens' && previous === 'Evil Levy'
    previous = name
    const current = ++run
    clearTimeout(timer)
    stage.remove()
    cat.src = original
    if (!fire) return
    try {
      await transformed.decode()
    } catch {
      return
    }
    if (current !== run || !card.isConnected) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      cat.src = transformed.src
      return
    }
    stage.innerHTML = `<svg viewBox="0 0 260 94">
      <defs>
        <clipPath id="catMask"><circle cx="46" cy="47" r="37"/></clipPath>
        <clipPath id="levyMask"><circle cx="214" cy="47" r="37"/></clipPath>
      </defs>
      <g clip-path="url(#catMask)">
        <image href="/mittens.png" x="9" y="10" width="74" height="74"/>
        <image class="changedCat" href="/evil-mittens.png" x="9" y="10" width="74" height="74" preserveAspectRatio="xMidYMid slice"/>
      </g>
      <image href="/evil-levy.png" clip-path="url(#levyMask)" x="177" y="10" width="74" height="74"/>
      <g class="laserEyes" fill="white" stroke="#ff173b" stroke-width="2">
        <circle cx="207" cy="37" r="3"/><circle cx="222" cy="37" r="3"/>
      </g>
      <g class="laserBeams" stroke-linecap="round" fill="none">
        <path d="M207 37L37 46 M222 37L56 52" stroke="#ff153e" stroke-width="5"/>
        <path d="M207 37L37 46 M222 37L56 52" stroke="white" stroke-width="1.6"/>
      </g>
      <circle class="laserHit" cx="46" cy="47" r="38" fill="#fff3ed"/>
    </svg>`
    card.querySelector('.coachPicks').after(stage)
    timer = setTimeout(() => {
      cat.src = transformed.src
    }, 570)
  }
}

let cancel
export function stopReview() {
  cancel?.()
  cancel = null
}
export function currentCoach() {
  return (
    coaches.find((c) => c.name === localStorage.getItem('coach')) || coaches[0]
  )
}
export function coachPicker(card, changed) {
  card.insertAdjacentHTML(
    'afterbegin',
    '<div class="coachPicks">' +
      coaches
        .map(
          ({ name, focus, portrait }) =>
            '<button title="' +
            name +
            '">' +
            (portrait
              ? '<img alt="" src="' + portrait + '">' + name
              : name.split(' ')[0] + '<small>' + focus + '</small>') +
            '</button>',
        )
        .join('') +
      '</div><small class="coachCredit">Unofficial fan modes &middot; Stockfish analysis</small>',
  )
  const selectCoach = setupMittens(card)
  const buttons = card.querySelectorAll('.coachPicks button')
  const mark = (coach) =>
    buttons.forEach((button, i) =>
      button.setAttribute('aria-pressed', coaches[i] === coach),
    )
  mark(currentCoach())
  buttons.forEach(
    (button, i) =>
      (button.onclick = () => {
        const coach = coaches[i]
        selectCoach(coach.name)
        localStorage.setItem('coach', coach.name)
        mark(coach)
        changed(coach)
      }),
  )
}
export function review(anchor, moves, side, challenge, onChange) {
  stopReview()
  const card = document.createElement('section')
  card.id = 'coach'
  anchor.before(card)
  let coach = currentCoach()
  let color = side || 'w',
    rows,
    count = 0,
    failed = false
  card.innerHTML =
    '<div class="coachLine"><strong></strong><output></output></div><p></p><div class="coachLine"><small></small><button class="switchSide"></button></div><button class="tile playCoach"></button>'
  const change = card.querySelector('.switchSide')
  const play = card.querySelector('.playCoach')
  play.onclick = () => challenge(coach)
  coachPicker(card, (selected) => {
    coach = selected
    onChange()
    render()
  })
  function render() {
    play.textContent = 'Play ' + coach.name
    card.querySelector('strong').textContent = coach.name
    const out = card.querySelector('output'),
      p = card.querySelector('p'),
      note = card.querySelector('.coachLine small')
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
          ? coach.tip + lesson
          : coach.praise +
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
