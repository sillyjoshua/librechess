import { Chess, SQUARES } from 'chess.js'
import { Game, times, other } from './game.js'
import { icon, avatar, piece } from './art.js'
import { initProfile, profile, badge, signed, request } from './profile.js'
import { reportOpponent } from './reports.js'
import { review, stopReview, currentCoach, coachPicker } from './coaches.js'
const $ = (s) => document.querySelector(s),
  panel = $('aside'),
  board = $('#board'),
  dialog = $('dialog'),
  socket = io()
const names = { w: 'White', b: 'Black' },
  types = {
    p: 'pawn',
    n: 'knight',
    b: 'bishop',
    q: 'queen',
    k: 'king',
    r: 'rook',
  }
let mode = 0,
  time = 6,
  side = 1,
  me = 'w',
  bottom = 'w',
  game,
  state,
  id,
  selected,
  position = new Chess(),
  stamp,
  toastTimer,
  audio
let sound = localStorage.sound !== 'off',
  hints = localStorage.hints !== 'off'
let premove,
  drag,
  marking,
  arrowMode = false,
  dropped
const arrows = new Set()
const reported = new Set()
const bots = [
  { name: 'Bean', level: 'Rookie', elo: 1320, depth: 1, ms: 80 },
  { name: 'Moss', level: 'Easy', elo: 1450, depth: 2, ms: 120 },
  { name: 'Kite', level: 'Learner', elo: 1600, depth: 4, ms: 175 },
  { name: 'Nova', level: 'Medium', elo: 1850, depth: 6, ms: 250 },
  { name: 'Flint', level: 'Club', elo: 2100, depth: 8, ms: 350 },
  { name: 'Onyx', level: 'Hard', elo: 2450, depth: 11, ms: 500 },
  { name: 'Vega', level: 'Elite', elo: 2800, depth: 14, ms: 750 },
  { name: 'Atlas', level: 'Expert', elo: 3190, depth: 18, ms: 1100 },
]
let strength = 3,
  opponentCoach,
  engine,
  engineTimeout,
  search
let casual = false
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
const pending = new URLSearchParams(location.search)
  .get('game')
  ?.match(/^[a-f0-9]{12}$/)?.[0]
for (const el of document.querySelectorAll('[data-icon]'))
  el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon))
function toast(message) {
  $('#toast').textContent = message
  $('#toast').className = 'show'
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => ($('#toast').className = ''), 3000)
}
function modal(title, content) {
  dialog.innerHTML =
    '<button class="close" aria-label="Close">' +
    icon('close') +
    '</button><h2>' +
    title +
    '</h2>' +
    content
  $('.close').onclick = () => dialog.close()
  dialog.showModal()
}
function coachLabel() {
  $('#coachMenu').textContent = 'Coach · ' + currentCoach().name + '  ›'
}
coachLabel()
function challenge(coach) {
  if (search || (state && !state.result) || (id && !state)) return
  dialog.close()
  mode = 1
  opponentCoach = coach
  reset()
  panel.scrollIntoView({ block: 'nearest' })
}
$('#coachMenu').onclick = () => {
  if ($('#coach')) {
    $('#coach').scrollIntoView({ block: 'center' })
    $('#coach [aria-pressed="true"]').focus({ preventScroll: true })
    return
  }
  const busy = search || state || id || $('#start')?.disabled
  modal(
    'Choose your coach',
    '<div id="coachOptions"></div><p>Choose who reviews your next result. ' +
      (busy
        ? 'Your game continues while this menu is open.'
        : 'Play your coach with any Stockfish difficulty.') +
      '</p>' +
      (busy ? '' : '<button class="primary playCoach"></button>') +
      '<button class="tile" id="coachDone">Done</button>',
  )
  const play = $('dialog .playCoach')
  function update(coach) {
    coachLabel()
    if (play) play.textContent = 'Play ' + coach.name
  }
  const options = $('#coachOptions')
  coachPicker(options, update)
  dialog.addEventListener('close', () => options.remove(), { once: true })
  update(currentCoach())
  if (play) play.onclick = () => challenge(currentCoach())
  $('#coachDone').onclick = () => dialog.close()
}
function soundIcon() {
  $('#sound').innerHTML = icon(sound ? 'sound' : 'mute')
}
soundIcon()
document.addEventListener('pointerdown', () => {
  if (sound && window.AudioContext) audio ??= new AudioContext()
})
function clickSound() {
  if (!sound || !audio) return
  const o = audio.createOscillator(),
    v = audio.createGain(),
    t = audio.currentTime
  o.frequency.value = 420
  o.frequency.exponentialRampToValueAtTime(100, t + 0.07)
  v.gain.value = 0.16
  v.gain.exponentialRampToValueAtTime(0.001, t + 0.09)
  o.connect(v).connect(audio.destination)
  o.start()
  o.stop(t + 0.1)
}
$('#sound').onclick = () => {
  sound = !sound
  localStorage.sound = sound ? 'on' : 'off'
  soundIcon()
  clickSound()
}
$('#host').onclick = () => {
  modal(
    'Host a server',
    '<p>Create your own site with a free Vercel Hobby account and private Blob storage.</p><a class="tile" href="https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fsillyjoshua%2Flibrechess&stores=%5B%7B%22type%22%3A%22blob%22%2C%22access%22%3A%22private%22%7D%5D">Deploy to Vercel</a><p><b>Home server</b><br>Install Node.js 24. Run <code>npm ci</code> and <code>npm start</code> in the folder. Open your server’s address on port 3000.</p><p><b>Render</b><br>Create a Blueprint from the repository using render.yaml. Restarts clear games.</p><a class="primary" href="/source.zip">' +
      icon('code') +
      ' Download source</a>',
  )
}
$('#settings').onclick = () => {
  modal(
    'Board settings',
    '<button class="tile" id="hints"></button><button class="tile" id="flip">' +
      icon('flip') +
      ' Flip board</button><p>Right-drag to draw arrows, or use the arrow button beside the clock. Repeat to remove one. Tap the board outside drawing mode to clear.</p><p>Move during your opponent’s turn to queue a premove. Tap the board or press Escape to cancel.</p>',
  )
  const update = () =>
    ($('#hints').textContent = 'Show legal moves · ' + (hints ? 'On' : 'Off'))
  update()
  $('#hints').onclick = () => {
    hints = !hints
    localStorage.hints = hints ? 'on' : 'off'
    update()
    draw()
  }
  $('#flip').onclick = () => {
    bottom = other(bottom)
    draw()
    dialog.close()
  }
}
$('#play').onclick = () => panel.scrollIntoView({ block: 'nearest' })
function grid(group, items, current) {
  return (
    '<div class="grid ' +
    group +
    '">' +
    items
      .map(
        (v, i) =>
          '<button aria-pressed="' +
          (i === current) +
          '" class="' +
          (i === current ? 'chosen' : '') +
          '">' +
          v +
          '</button>',
      )
      .join('') +
    '</div>'
  )
}
function label(i, t) {
  return '<div class="label">' + icon(i) + t + '</div>'
}
function setup() {
  coachLabel()
  panel.innerHTML =
    '<div class="gameHeading"><h2>' +
    icon('swords') +
    'New game</h2>' +
    (mode === 0 || mode === 3
      ? '<div class="gameType"><button id="casual" aria-pressed="' +
        (casual || !profile) +
        '">Casual</button><button id="rated" aria-pressed="' +
        Boolean(profile && !casual) +
        '">Rated</button></div>'
      : '') +
    '</div>' +
    grid(
      'modes',
      [
        icon('friend') + 'Friend',
        icon('bot') + 'Computer',
        icon('local') + 'Local',
        icon('swords') + 'Match',
      ],
      mode,
    ) +
    '<div>' +
    label('clock', 'Time control') +
    grid(
      'times',
      times.map(([m, s]) => (s ? m + ' + ' + s : m + ' min')),
      time,
    ) +
    '</div>' +
    (mode === 1
      ? '<div>' +
        label(
          'bot',
          'Stockfish 19 <a class="engineCredit" target="_blank" rel="noopener" href="https://github.com/nmrugg/stockfish.js/tree/v19.0.2">Source ↗</a><a class="engineCredit" target="_blank" href="/stockfish-license">GPLv3</a>',
        ) +
        grid(
          'levels',
          bots.map(
            (bot) =>
              (opponentCoach ? bot.level : bot.name) +
              '<small>' +
              (opponentCoach ? 'Level ' + (bots.indexOf(bot) + 1) : bot.level) +
              '</small><span>' +
              bot.elo +
              ' Elo</span>',
          ),
          strength,
        ) +
        (opponentCoach
          ? '<button class="join" id="regularBots">Switch to regular bots</button>'
          : '') +
        '<div class="botNote">Elo targets are approximate. Strength varies with device speed and search limits.</div>' +
        '</div>'
      : '') +
    (mode === 3
      ? '<p>Find another player on this server with the same clock and game type. Colors are random.</p>'
      : mode === 2
        ? ''
        : '<div>' +
          label('friend', 'Play as') +
          grid(
            'sides',
            [
              piece('w', 'k') + 'White',
              '<span class="mixed"></span>Random',
              piece('b', 'k') + 'Black',
            ],
            side,
          ) +
          '</div>') +
    '<div><button class="primary" id="start">' +
    (mode === 3
      ? icon('swords') + 'Find a match'
      : mode === 0
        ? icon('link') + 'Create invite link'
        : icon('swords') +
          (mode === 1 && opponentCoach
            ? 'Play ' + opponentCoach.name
            : 'Start game')) +
    '</button><button class="join" id="join">' +
    icon('arrow') +
    'Join a game</button></div>'
  if ($('#regularBots'))
    $('#regularBots').onclick = () => {
      opponentCoach = null
      setup()
    }
  for (const group of ['modes', 'times', 'sides', 'levels'])
    document.querySelectorAll('.' + group + ' button').forEach(
      (el, i) =>
        (el.onclick = () => {
          if (group === 'modes') {
            mode = i
            opponentCoach = null
          }
          if (group === 'times') time = i
          if (group === 'sides') side = i
          if (group === 'levels') strength = i
          bottom = me = side === 2 && mode !== 2 ? 'b' : 'w'
          selected = null
          setup()
        }),
    )
  if (!mode || mode === 3) {
    $('#casual').onclick = () => {
      casual = true
      setup()
    }
    $('#rated').onclick = () => {
      casual = false
      if (!profile) {
        $('#account').click()
        return
      }
      setup()
    }
  }
  $('#start').onclick = () => {
    if (mode === 3) return findMatch()
    const c = ['w', null, 'b'][side]
    if (!mode) {
      if (!socket.connected) return toast('Waiting for the server to reconnect')
      $('#start').disabled = true
      socket.emit('create', time, c, casual || !profile)
    } else {
      game = new Game(time, c)
      me = bottom = mode === 2 ? 'w' : game.host
      game.start = Date.now()
      receive(game.state())
      board.scrollIntoView({ block: 'center' })
    }
  }
  $('#join').onclick = () => joinForm('')
  draw()
}
function findMatch() {
  const bytes = crypto.getRandomValues(new Uint8Array(24))
  const ticket = Array.from(bytes, (n) => n.toString(16).padStart(2, '0')).join(
    '',
  )
  const params = { ticket, time, casual: casual || !profile }
  const current = (search = { params, cancel: false })
  panel.innerHTML =
    '<h2>' +
    icon('swords') +
    'Finding a match</h2><p>' +
    times[time].join(' + ') +
    ' · ' +
    (params.casual ? 'Casual' : 'Rated') +
    '<br>Waiting for another player…</p><button class="tile" id="stopSearch">Cancel search</button>'
  $('#stopSearch').onclick = () => {
    current.cancel = true
    $('#stopSearch').disabled = true
    if (!current.busy) {
      clearTimeout(current.timer)
      poll()
    }
  }
  async function poll() {
    if (search !== current) return
    current.busy = true
    try {
      const res = await request('match', { ...params, cancel: current.cancel })
      if (search !== current) return
      current.busy = false
      if (res.waiting) {
        current.timer = setTimeout(poll, current.cancel ? 0 : 1900)
        return
      }
      search = null
      if (res.cancelled) return setup()
      socket.emit('join', res.id, res.key)
    } catch (err) {
      if (search !== current) return
      search = null
      setup()
      toast(err.message)
    }
  }
  poll()
}
window.addEventListener('pagehide', () => {
  if (search)
    fetch('/api/account', {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'match', ...search.params, cancel: true }),
    })
})
function joinForm(code) {
  modal(
    'Join a game',
    '<form><input required aria-label="Game link or code" placeholder="Invite link or game code" autofocus><p id="inviteMode"></p><button class="primary">Join game</button></form>',
  )
  $('input').value = code
  const input = $('input'),
    preview = $('#inviteMode')
  input.oninput = async () => {
    const id = input.value
      .trim()
      .match(/(?:^|[?&]game=)([a-f0-9]{12})(?:$|[&#])/i)?.[1]
      ?.toLowerCase()
    preview.textContent = ''
    if (!id) return
    try {
      const room = await request('preview', { id })
      if (input.value.toLowerCase().includes(id))
        preview.textContent =
          times[room.time].join(' + ') +
          ' · ' +
          (room.casual
            ? 'Casual · Unrated'
            : 'Rated if both players are signed in')
    } catch {}
  }
  input.oninput()
  $('form').onsubmit = (e) => {
    e.preventDefault()
    const value = $('input').value.trim()
    const key = value
      .match(/(?:^|[?&]game=)([a-f0-9]{12})(?:$|[&#])/i)?.[1]
      ?.toLowerCase()
    if (!key) return toast('Enter a valid invite link or code')
    if (!socket.connected) return toast('Waiting for the server to reconnect')
    dialog.close()
    socket.emit('join', key, localStorage.getItem(key))
  }
}
function reset() {
  stopReview()
  stopEngine()
  clearTools()
  if (id) socket.emit('cancel')
  history.replaceState(null, '', '/')
  id = game = state = selected = null
  position = new Chess()
  bottom = me = side === 2 && mode !== 2 ? 'b' : 'w'
  setup()
}
function connection() {
  $('#status').className = socket.connected ? 'online' : ''
  $('#status').textContent = socket.connected ? 'Server online' : 'Reconnecting'
}
socket.on('disconnect', () => {
  connection()
  if ($('#start')) $('#start').disabled = false
})
socket.on('connect', () => {
  connection()
  if (id) socket.emit('join', id, localStorage.getItem(id))
  else if (pending && location.search && !state) {
    if (localStorage.getItem(pending))
      socket.emit('join', pending, localStorage.getItem(pending))
    else joinForm(pending)
  }
})
socket.on('problem', (msg) => {
  toast(msg)
  reset()
})
socket.on('seat', (data) => {
  id = data.id
  me = bottom = data.color
  mode = 0
  localStorage.setItem(id, data.key)
  history.replaceState(null, '', '/?game=' + id)
})
socket.on('state', (s) => {
  if (id) receive(s)
})
function receive(s) {
  if (s.result) stopEngine()
  if (id && s.running && !state?.running)
    board.scrollIntoView({ block: 'center' })
  if (s.result && !$('#reportForm') && !$('#review') && !$('#reportList'))
    dialog.close()
  if (s.rating && profile?.name === s.players?.[me]?.name)
    profile.elo = s.rating[me]
  const advanced = state && s.moves.length === state.moves.length + 1
  if (advanced) clickSound()
  if (
    !state ||
    s.result ||
    !s.running ||
    s.moves.length !== state.moves.length
  ) {
    const queued = premove
    clearTools()
    if (advanced && !s.result) premove = queued
  }
  state = s
  stamp = performance.now()
  time = s.time
  selected = null
  position = new Chess()
  for (const san of s.moves) position.move(san)
  draw(advanced)
  dropped = null
  if (premove && position.turn() === me) {
    const queued = premove
    premove = null
    const reply = position
      .moves({ square: queued.from, verbose: true })
      .find((m) => m.to === queued.to && (!m.promotion || m.promotion === 'q'))
    if (reply) {
      // Send online replies immediately after the transport finishes its update.
      // Only local games need a pause to finish the computer's animation.
      const playReply = () => {
        if (state === s && !selected) submit(reply)
      }
      if (id || reducedMotion.matches) queueMicrotask(playReply)
      else setTimeout(playReply, 155)
    } else toast('Premove no longer legal')
  }
  if (!s.running) {
    panel.innerHTML =
      '<h2>' +
      icon('link') +
      'Invite a friend</h2><p>' +
      (s.casual ? 'Casual · Unrated' : 'Rated if both players are signed in') +
      '<br>Send this link to your opponent. The clock starts when they join.</p><input aria-label="Invite link" readonly><button class="primary">Copy invite link</button><p>Game code · ' +
      id +
      '<br>You’re playing ' +
      names[me] +
      '.</p><button class="tile">Cancel game</button>'
    $('aside input').value = location.href
    $('aside .primary').onclick = async () => {
      try {
        await navigator.clipboard.writeText(location.href)
        toast('Invite link copied')
      } catch {
        $('aside input').select()
        toast('Link selected. Copy it to share.')
      }
    }
    $('aside .tile').onclick = reset
    return
  }
  const turn = position.turn()
  const title =
    s.result ||
    (mode === 2
      ? names[turn] + ' to move'
      : turn === me
        ? 'Your turn'
        : mode === 1
          ? 'Stockfish thinking'
          : 'Opponent’s turn')
  panel.innerHTML =
    '<h2>' +
    icon('swords') +
    title +
    '</h2>' +
    (s.rating
      ? '<div class="ratingResult">Your Elo · ' +
        s.rating[me] +
        ' (' +
        signed(me === 'w' ? s.rating.delta : -s.rating.delta) +
        ')</div>'
      : id &&
          !s.casual &&
          s.players?.w &&
          s.players?.b &&
          s.players.w.name !== s.players.b.name
        ? '<div class="ratingResult">Rated game</div>'
        : '<div class="ratingResult">Casual · Unrated</div>') +
    '<div>' +
    label('clock', 'Moves') +
    '<div class="moves"></div></div><div class="row"><button class="tile" id="turn">' +
    icon('flip') +
    'Flip</button><button class="tile" id="end">' +
    (s.result ? 'New game' : icon('flag') + 'Resign') +
    '</button></div>'
  const list = $('.moves')
  if (s.result)
    review(
      list.parentElement,
      s.moves,
      mode === 2 ? null : me,
      challenge,
      coachLabel,
    )
  if (id && !(s.players?.w && s.players?.w.name === s.players?.b?.name)) {
    const room = id
    const button = document.createElement('button')
    button.id = 'report'
    function update() {
      button.disabled = reported.has(room)
      button.innerHTML =
        icon('flag') + (button.disabled ? 'Reported' : 'Report')
    }
    update()
    button.onclick = () =>
      reportOpponent({
        modal,
        request,
        toast,
        id: room,
        player: s.players?.[other(me)]?.name,
        done() {
          reported.add(room)
          if (id === room && $('#report')) {
            $('#report').disabled = true
            $('#report').innerHTML = icon('flag') + 'Reported'
          }
        },
      })
    $('.ratingResult').append(button)
  }
  list.innerHTML =
    s.moves
      .map(
        (m, i) =>
          (i % 2 ? '' : '<span>' + (i / 2 + 1) + '.</span>') +
          '<span>' +
          m +
          '</span>',
      )
      .join('') || '<p style="grid-column:1/-1">Waiting for the first move</p>'
  list.scrollTop = list.scrollHeight
  list.onscroll = () =>
    (list.style.maskImage =
      'linear-gradient(' +
      (list.scrollTop ? 'transparent,black 20px' : 'black,black') +
      ',' +
      (list.scrollHeight - list.clientHeight - list.scrollTop > 1
        ? 'black calc(100% - 20px),transparent'
        : 'black,black') +
      ')')
  list.onscroll()
  $('#turn').onclick = () => {
    bottom = other(bottom)
    draw()
  }
  $('#end').onclick = () => {
    if (s.result) return reset()
    modal('Resign game?', '<button class="primary">Resign</button>')
    $('dialog .primary').onclick = () => {
      dialog.close()
      if (id) socket.emit('resign')
      else {
        game.result =
          names[other(mode === 2 ? position.turn() : me)] +
          ' wins by resignation'
        receive(game.state())
      }
    }
  }
  if (mode === 1 && turn !== me && !s.result)
    setTimeout(() => {
      if (state === s) computer(s)
    }, 450)
}
function stopEngine() {
  clearTimeout(engineTimeout)
  engine?.terminate()
  engine = null
}
function computer(snapshot) {
  function failed() {
    if (state !== snapshot) return
    stopEngine()
    modal(
      'Stockfish unavailable',
      '<p>The engine could not load. Check your connection and try again.</p><button class="primary">Retry</button><button class="join">New game</button>',
    )
    $('dialog .primary').onclick = () => {
      dialog.close()
      if (state === snapshot) computer(snapshot)
    }
    $('dialog .join').onclick = () => {
      dialog.close()
      reset()
    }
  }
  try {
    engine ??= new Worker('/engine/stockfish-19-lite-single.js')
    engine.onerror = failed
    engineTimeout = setTimeout(failed, 15000)
    engine.onmessage = ({ data }) => {
      if (state !== snapshot) return
      if (data === 'uciok') {
        engine.postMessage('setoption name UCI_LimitStrength value true')
        engine.postMessage('setoption name UCI_Elo value ' + bots[strength].elo)
        engine.postMessage('isready')
      } else if (data === 'readyok') {
        const moves = position
          .history({ verbose: true })
          .map((m) => m.from + m.to + (m.promotion || ''))
        engine.postMessage(
          'position startpos' +
            (moves.length ? ' moves ' + moves.join(' ') : ''),
        )
        engine.postMessage(
          'go depth ' + bots[strength].depth + ' movetime ' + bots[strength].ms,
        )
      } else if (data.startsWith('bestmove ')) {
        clearTimeout(engineTimeout)
        const best = data.split(' ')[1]
        const legal = position
          .moves({ verbose: true })
          .find((m) => m.from + m.to + (m.promotion || '') === best)
        if (!legal) return failed()
        submit(legal)
      }
    }
    engine.postMessage('uci')
  } catch {
    failed()
  }
}
function clocks() {
  const elapsed = performance.now() - stamp
  for (const el of document.querySelectorAll('.clock')) {
    const c = el.dataset.c,
      active = state?.running && !state.result && position.turn() === c
    let ms = (state?.ms[c] ?? times[time][0] * 60000) - (active ? elapsed : 0)
    const sec = Math.max(0, Math.ceil(ms / 1000))
    el.lastElementChild.textContent = [Math.floor(sec / 60), sec % 60]
      .map((v) => String(v).padStart(2, '0'))
      .join(':')
    if (active && ms <= 0 && game) {
      game.tick()
      if (game.result) return receive(game.state())
    }
  }
}
setInterval(clocks, 150)
function draw(animate = false) {
  const last = position.history({ verbose: true }).at(-1)
  const targets =
    hints && selected && waiting()
      ? SQUARES.filter((to) => canQueue(selected, to))
      : hints && selected
        ? position.moves({ square: selected, verbose: true }).map((m) => m.to)
        : []
  let html = ''
  for (let i = 0; i < 64; i++) {
    const j = bottom === 'w' ? i : 63 - i,
      x = j % 8,
      y = Math.floor(j / 8),
      file = 'abcdefgh'[x],
      rank = 8 - y,
      sq = file + rank,
      p = position.get(sq)
    const cls = [
      (x + y) % 2 ? 'dark' : '',
      sq === selected ? 'selected' : '',
      premove &&
      position.turn() !== me &&
      [premove.from, premove.to].includes(sq)
        ? 'queued'
        : '',
      targets.includes(sq) ? 'target' : '',
      p ? 'capture' : '',
      [last?.from, last?.to].includes(sq) ? 'last' : '',
      p?.type === 'k' && p.color === position.turn() && position.inCheck()
        ? 'check'
        : '',
    ].join(' ')
    html +=
      '<button class="square ' +
      cls +
      '" data-sq="' +
      sq +
      '" aria-label="' +
      sq +
      (p ? ' ' + names[p.color] + ' ' + types[p.type] : '') +
      '">' +
      (i % 8 ? '' : '<small>' + rank + '</small>') +
      (i < 56 ? '' : '<small class="file">' + file + '</small>') +
      (p ? piece(p.color, p.type) : '') +
      '</button>'
  }
  board.innerHTML =
    html + '<svg id="arrows" viewBox="0 0 800 800" aria-hidden="true"></svg>'
  paintArrows()
  if (animate && last && !reducedMotion.matches) {
    if (dropped !== last.from + last.to) slide(last.from, last.to)
    if (last.isKingsideCastle()) slide('h' + last.from[1], 'f' + last.from[1])
    if (last.isQueensideCastle()) slide('a' + last.from[1], 'd' + last.from[1])
  }
  document.querySelectorAll('.player').forEach((el, i) => {
    const c = i ? bottom : other(bottom),
      mine = c === me
    const name =
      mode === 2
        ? names[c]
        : mine
          ? 'You'
          : mode === 1
            ? (opponentCoach?.name ?? bots[strength].name) +
              ' · ≈' +
              bots[strength].elo +
              ' Elo'
            : 'Opponent'
    const player = id
      ? state?.players?.[c]
      : mine && mode !== 2
        ? profile
        : null
    el.innerHTML =
      (mode === 1 && !mine && opponentCoach?.portrait
        ? '<img class="avatar coachAvatar" alt="" src="' +
          opponentCoach.portrait +
          '">'
        : avatar(player?.picture ? player.picture === 'fox' : mine)) +
      '<div class="playerIdentity">' +
      (player
        ? '<button class="playerName" data-player="' +
          player.name +
          '"><span>' +
          (player.displayName || player.name) +
          '</span><small>' +
          (state?.rating?.[c] ?? player.elo ?? 1200) +
          '</small></button>'
        : '<span class="playerName">' + name + '</span>') +
      badge(player) +
      '</div>' +
      (i
        ? '<button title="Draw arrows" aria-label="Draw arrows" aria-pressed="' +
          arrowMode +
          '" id="annotate">' +
          icon('annotate') +
          '</button>'
        : '') +
      '<div data-c="' +
      c +
      '" class="clock ' +
      (c === 'w' ? 'white ' : '') +
      (state?.running && !state.result && position.turn() === c ? 'turn' : '') +
      '">' +
      icon('clock') +
      '<span></span></div>'
  })
  $('#annotate').onclick = () => {
    arrowMode = !arrowMode
    selected = null
    draw()
    if (arrowMode) toast('Drag to draw an arrow')
  }
  $('#cancelQueue')?.remove()
  if (premove && position.turn() !== me && $('.moves')) {
    const button = document.createElement('button')
    button.id = 'cancelQueue'
    button.innerHTML =
      'Premove ' + premove.from + '–' + premove.to + icon('close')
    button.onclick = () => {
      premove = null
      draw()
    }
    $('.moves').previousElementSibling.append(button)
  }
  clocks()
}
function submit(m) {
  if (id) {
    if (socket.connected)
      socket.emit('move', { from: m.from, to: m.to, promotion: m.promotion })
    else {
      dropped = null
      draw()
      toast('Reconnecting')
    }
    return
  }
  if (!game) {
    if (mode === 0 || mode === 3) {
      dropped = null
      draw()
      toast(
        mode === 3
          ? 'Find a match to play'
          : 'Create an invite link to play with a friend',
      )
      return
    }
    game = new Game(time, me)
    game.start = Date.now()
  }
  game.play(m, position.turn())
  receive(game.state())
}
function clearTools() {
  arrows.clear()
  arrowMode = false
  selected = drag = marking = premove = null
}
function point(sq) {
  const x = (sq.charCodeAt(0) - 97) * 100 + 50,
    y = (8 - Number(sq[1])) * 100 + 50
  return bottom === 'w' ? [x, y] : [800 - x, 800 - y]
}
function slide(from, to) {
  const el = board.querySelector('[data-sq="' + to + '"] .piece')
  if (!el) return
  const [x, y] = point(from),
    [u, v] = point(to)
  const scale = board.clientWidth / 800
  el.animate(
    [
      {
        transform:
          'translate(' + (x - u) * scale + 'px,' + (y - v) * scale + 'px)',
        zIndex: 3,
      },
      { transform: 'translate(0,0)', zIndex: 3 },
    ],
    { duration: 150, easing: 'ease-out' },
  )
}
function paintArrows() {
  board.classList.toggle('drawing', arrowMode)
  const paths = new Set(arrows)
  if (marking?.to) paths.add(marking.from + marking.to)
  $('#arrows').innerHTML = Array.from(paths, (pair) => {
    const [x, y] = point(pair.slice(0, 2)),
      [u, v] = point(pair.slice(2))
    const angle = (Math.atan2(v - y, u - x) * 180) / Math.PI
    const len = Math.hypot(u - x, v - y)
    if (!len) return ''
    return `<path transform="translate(${x} ${y}) rotate(${angle})" d="M0 -9 H${len - 40} V-24 L${len} 0 L${len - 40} 24 V9 H0 A9 9 0 0 1 0 -9Z"/>`
  }).join('')
}
function waiting() {
  return mode !== 2 && state?.running && !state.result && position.turn() !== me
}
// Premove targets describe movement geometry only. Blockers and checks can
// change on the opponent's turn, so validate against the next position.
function canQueue(from, to) {
  const p = position.get(from)
  if (!p || p.color !== me || from === to || position.get(to)?.color === me)
    return false
  const dx = Math.abs(from.charCodeAt(0) - to.charCodeAt(0))
  const dy = Math.abs(from[1] - to[1])
  switch (p.type) {
    case 'p': {
      const step = (to[1] - from[1]) * (me === 'w' ? 1 : -1)
      return (
        (dx <= 1 && step === 1) ||
        (!dx && step === 2 && from[1] === (me === 'w' ? '2' : '7'))
      )
    }
    case 'n':
      return dx * dy === 2
    case 'b':
      return dx === dy
    case 'r':
      return !dx || !dy
    case 'q':
      return !dx || !dy || dx === dy
    case 'k':
      return (
        Math.max(dx, dy) === 1 ||
        (!dy && dx === 2 && from === (me === 'w' ? 'e1' : 'e8'))
      )
  }
}
function choose(sq) {
  if (waiting()) {
    if (selected && canQueue(selected, sq)) {
      premove = { from: selected, to: sq }
      selected = null
    } else
      selected = position.get(sq)?.color === me && selected !== sq ? sq : null
    draw()
    return
  }
  if (
    state?.result ||
    (state && !state.running) ||
    (mode !== 2 && position.turn() !== me)
  )
    return
  const p = position.get(sq)
  if (selected) {
    const m = position
      .moves({ square: selected, verbose: true })
      .find((m) => m.to === sq)
    if (m) {
      if (m.promotion) {
        modal(
          'Promote pawn',
          '<div class="row">' +
            ['q', 'r', 'b', 'n']
              .map(
                (t) =>
                  '<button class="tile" aria-label="' +
                  types[t] +
                  '" data-type="' +
                  t +
                  '">' +
                  piece(position.turn(), t) +
                  '</button>',
              )
              .join('') +
            '</div>',
        )
        dialog.querySelectorAll('[data-type]').forEach(
          (b) =>
            (b.onclick = () => {
              dialog.close()
              submit({ from: m.from, to: sq, promotion: b.dataset.type })
            }),
        )
        return
      }
      return submit(m)
    }
  }
  selected = p?.color === position.turn() && selected !== sq ? sq : null
  draw()
}
function atPointer(e) {
  return document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-sq]')
    ?.dataset.sq
}
board.oncontextmenu = (e) => e.preventDefault()
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !dialog.open) {
    clearTools()
    draw()
  }
})
board.onpointerdown = (e) => {
  const b = e.target.closest('button')
  if (!b || !e.isPrimary || drag || marking) return
  const sq = b.dataset.sq
  if (e.button === 2 || (e.button === 0 && arrowMode)) {
    e.preventDefault()
    marking = { from: sq }
    board.setPointerCapture(e.pointerId)
    return
  }
  if (e.button !== 0) return
  if (arrows.size || premove) {
    arrows.clear()
    premove = null
    draw()
  }
  if (state?.result || (state && !state.running)) return
  if (position.get(sq)?.color === (waiting() ? me : position.turn())) {
    drag = { sq, x: e.clientX, y: e.clientY }
    board.setPointerCapture(e.pointerId)
  } else choose(sq)
}
board.onpointermove = (e) => {
  if (!e.isPrimary) return
  if (marking) {
    marking.to = atPointer(e)
    paintArrows()
    return
  }
  if (!drag) return
  const dx = e.clientX - drag.x,
    dy = e.clientY - drag.y
  if (!drag.moved && Math.hypot(dx, dy) > 5) {
    drag.moved = true
    if (selected !== drag.sq) choose(drag.sq)
  }
  if (drag.moved && selected === drag.sq) {
    const el = $('[data-sq="' + selected + '"] .piece')
    el.style.transform = 'translate(' + dx + 'px,' + dy + 'px)'
    el.style.zIndex = 2
  }
}
board.onpointerup = (e) => {
  if (!e.isPrimary) return
  const dest = atPointer(e)
  if (marking) {
    const pair = marking.from + dest
    if (dest && dest !== marking.from) {
      if (!arrows.delete(pair)) arrows.add(pair)
    } else if (dest) {
      arrows.clear()
      premove = null
    }
    marking = null
    draw()
    return
  }
  if (!drag) return
  if (!drag.moved) choose(drag.sq)
  else {
    if (dest && dest !== drag.sq && selected === drag.sq) {
      if (
        !waiting() &&
        position
          .moves({ square: drag.sq, verbose: true })
          .some((m) => m.to === dest && !m.promotion)
      ) {
        dropped = drag.sq + dest
      } else draw()
      choose(dest)
    } else draw()
  }
  drag = null
}
board.onpointercancel = () => {
  drag = marking = null
  draw()
}
board.onclick = (e) => {
  if (e.detail === 0) choose(e.target.closest('button').dataset.sq)
}
setup()
initProfile(modal, toast, (refresh = true) => {
  if (refresh && socket.disconnect) socket.disconnect().connect()
  if (search) return
  if (!id && !state) setup()
  else draw()
})
