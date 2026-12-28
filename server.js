import express from 'express'
import { createServer } from 'node:http'
import { Server } from 'socket.io'
import { randomBytes } from 'node:crypto'
import { archive } from './archive.js'
import account, {
  onlineIdentity,
  seated,
  settle,
  aborted,
  Banned,
  suspended,
} from './accounts.js'
import { Game, times, other } from './public/game.js'

const app = express(),
  http = createServer(app)
const io = new Server(http, { maxHttpBufferSize: 4096 })
app.use(express.static('public'))
app.use(
  '/engine',
  express.static('node_modules/stockfish/bin', { index: false }),
)
app.get('/stockfish-license', (_, res) =>
  res.sendFile('stockfish/Copying.txt', { root: 'node_modules' }),
)
app.post('/api/account', express.json({ limit: '4kb' }), account)
for (const [url, file] of Object.entries({
  '/chess.js': 'chess.js/dist/esm/chess.js',
  '/font.woff2':
    '@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2',
  '/font-license': '@fontsource-variable/dm-sans/LICENSE',
  '/chess-license': 'chess.js/LICENSE',
}))
  app.get(url, (_, res) => res.sendFile(file, { root: 'node_modules' }))
let source
app.get('/source.zip', (_, res) => {
  source ??= archive()
  res.attachment('librechess.zip').send(source)
})
const rooms = new Map()
app.locals.ensureMatch = (match) => {
  if (rooms.has(match.id)) return
  const game = new Game(match.time, match.host, match.casual)
  game.players = match.players
  game.start = match.start
  rooms.set(match.id, {
    id: match.id,
    game,
    keys: match.keys,
    updated: match.updated,
  })
}
app.locals.findGame = (id) => {
  const room = rooms.get(id)
  if (room)
    return { ...room.game.state(), keys: room.keys, host: room.game.host }
}
app.locals.cancelGames = (name) => {
  for (const [id, r] of rooms) {
    if (
      !r.game.result &&
      Object.values(r.game.players).some((p) => p?.name === name)
    ) {
      r.game.result = aborted
      rooms.delete(id)
      io.to(id).emit('problem', aborted)
    }
  }
}
const token = () => randomBytes(24).toString('hex')
async function sync(room) {
  room.game.tick()
  if (room.game.result && !room.game.rating) {
    try {
      room.game.rating = await settle(room.id, room.game)
    } catch {
      console.error('Could not record game result')
      room.retry = true
    }
  }
  io.to(room.id).emit('state', room.game.state())
}
io.on('connection', (socket) => {
  let room,
    color,
    windowStart = 0,
    count = 0
  socket.use((_, next) => {
    if (Date.now() - windowStart > 1000) {
      windowStart = Date.now()
      count = 0
    }
    if (++count < 30) next()
  })
  function seat(r, c) {
    if (room) socket.leave(room.id)
    room = r
    color = c
    socket.join(r.id)
    socket.emit('seat', { id: r.id, color, key: r.keys[c] })
    sync(r)
  }
  socket.use(async ([event], next) => {
    try {
      if (event === 'create' || event === 'join') {
        socket.data.profile = await seated(
          await onlineIdentity(socket.request.headers.cookie),
        )
      }
      if (
        room &&
        ['move', 'resign'].includes(event) &&
        (room.game.result === aborted || (await suspended(room.game.players)))
      )
        return socket.emit('problem', aborted)
    } catch (e) {
      return socket.emit(
        'problem',
        e instanceof Banned ? e.message : 'Could not load your profile.',
      )
    }
    next()
  })
  socket.on('create', (time, side, casual) => {
    if (!Number.isInteger(time) || !times[time]) return
    if (rooms.size >= 2000)
      return socket.emit('problem', 'Server full. Try again later.')
    const id = randomBytes(6).toString('hex'),
      game = new Game(time, side, casual)
    const r = { id, game, keys: { [game.host]: token() }, updated: Date.now() }
    game.players = { [game.host]: socket.data.profile }
    rooms.set(id, r)
    seat(r, game.host)
  })
  socket.on('join', (id, key) => {
    const r = rooms.get(id)
    if (!r) return socket.emit('problem', 'Game unavailable or expired.')
    let c = Object.keys(r.keys).find((c) => r.keys[c] === key)
    if (!c) {
      if (r.game.start) return socket.emit('problem', 'Both seats are taken.')
      c = other(r.game.host)
      r.game.players[c] = socket.data.profile
      r.keys[c] = token()
      r.updated = r.game.start = Date.now()
    }
    seat(r, c)
  })
  socket.on('move', (m) => {
    if (!room || !m || typeof m.from !== 'string' || typeof m.to !== 'string')
      return
    if (
      room.game.play({ from: m.from, to: m.to, promotion: m.promotion }, color)
    ) {
      room.updated = Date.now()
      sync(room)
    }
  })
  socket.on('resign', () => {
    if (!room) return
    const g = room.game
    g.tick()
    if (!g.result && g.start) {
      g.result = (color === 'w' ? 'Black' : 'White') + ' wins by resignation'
      sync(room)
    }
  })
  socket.on('cancel', () => {
    if (room && !room.game.start) rooms.delete(room.id)
    if (room) socket.leave(room.id)
    room = null
  })
})
setInterval(() => {
  for (const [id, r] of rooms) {
    const g = r.game
    if (g.start && !g.result) {
      g.tick()
      if (g.result) sync(r)
    } else if (Date.now() - r.updated > 3600000) rooms.delete(id)
    else if (r.retry) {
      r.retry = false
      setTimeout(() => sync(r), 5000)
    }
  }
}, 250)
http.listen(process.env.PORT || 3000, '0.0.0.0', () =>
  console.log('LibreChess listening on ' + http.address().port),
)
