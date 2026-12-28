import { get, put, del, BlobPreconditionFailedError } from '@vercel/blob'
import { randomBytes } from 'node:crypto'
import { Game, times, other } from '../public/game.js'
import {
  onlineIdentity,
  seated,
  settle,
  suspended,
  aborted,
  Banned,
} from '../accounts.js'

const token = () => randomBytes(24).toString('hex')
const path = (id) => 'rooms/' + id + '.json'
const error = (problem) => ({ problem })
const expired = () => error('Game unavailable or expired.')
const options = { access: 'private' }
async function save(id, keys, g, etag) {
  const data = {
    keys,
    players: g.players,
    host: g.host,
    start: g.start,
    ...g.state(),
    updated: Date.now(),
  }
  await put(path(id), JSON.stringify(data), {
    ...options,
    addRandomSuffix: false,
    ttlDays: 1,
    ...(etag ? { allowOverwrite: true, ifMatch: etag } : {}),
  })
}
async function action({ event, id, key, move, time, side, casual }, cookie) {
  if (event === 'create') {
    if (!Number.isInteger(time) || !times[time])
      return error('Invalid time control.')
    const g = new Game(time, side, casual)
    g.players = { [g.host]: await seated(await onlineIdentity(cookie)) }
    id = randomBytes(6).toString('hex')
    key = token()
    await save(id, { [g.host]: key }, g)
    return { seat: { id, key, color: g.host }, state: g.state() }
  }
  if (typeof id !== 'string' || !/^[a-f0-9]{12}$/.test(id)) return expired()
  const file = await get(path(id), { ...options, useCache: false })
  if (!file) return expired()
  const etag = file.blob.etag
  const data = await new Response(file.stream).json()
  if (Date.now() - data.updated > 3600000) return expired()
  const { keys, host } = data
  let color = Object.keys(keys).find((c) => keys[c] === key)
  if (!color && event !== 'join') return expired()
  const joining = event === 'join' ? await onlineIdentity(cookie) : null
  if (!data.result && (await suspended(data.players))) {
    const stopped = new Game(data.time, host, data.casual)
    Object.assign(stopped, {
      players: data.players,
      start: data.start,
      moves: data.moves,
      ms: data.ms,
      result: aborted,
    })
    await save(id, keys, stopped, etag)
    return error(aborted)
  }
  if (data.result === aborted) return error(aborted)
  if (event === 'cancel') {
    if (!data.running) await del(path(id), { ifMatch: etag })
    return {}
  }
  // Reads only need the active clock. Rebuild the complete history for moves
  // so castling, en passant and threefold repetition survive instance changes.
  const g = new Game(data.time, host, data.casual)
  g.players = data.players || {}
  g.start = data.start
  g.result = data.result
  g.ms = data.ms
  g.moves = data.moves
  let changed = false
  if (!color) {
    if (g.start) return error('Both seats are taken.')
    color = other(host)
    g.players[color] = await seated(joining)
    keys[color] = key = token()
    g.start = Date.now()
    changed = true
  }
  if (event === 'move') {
    if (!move || typeof move.from !== 'string' || typeof move.to !== 'string')
      return error('Invalid move.')
    for (const san of g.moves) g.board.move(san)
    changed = g.play(
      { from: move.from, to: move.to, promotion: move.promotion },
      color,
    )
  } else {
    if (g.moves.length % 2) g.board.setTurn('b')
    g.tick()
    if (event === 'resign' && g.start && !g.result) {
      g.result = (color === 'w' ? 'Black' : 'White') + ' wins by resignation'
      changed = true
    }
  }
  if (changed || g.result !== data.result) await save(id, keys, g, etag)
  if (g.result) g.rating = await settle(id, g)
  return {
    seat: event === 'join' ? { id, key, color } : undefined,
    state: g.state(),
  }
}
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (
    req.method !== 'POST' ||
    !req.headers['content-type']?.startsWith('application/json')
  )
    return res.status(400).end()
  const body = req.body
  if (
    !body ||
    JSON.stringify(body).length > 1024 ||
    !['create', 'join', 'move', 'poll', 'cancel', 'resign'].includes(body.event)
  )
    return res.status(400).end()
  if (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID)
    return res.json(
      error('Connect a private Blob store to enable online games.'),
    )
  try {
    try {
      return res.json(await action(body, req.headers.cookie))
    } catch (e) {
      if (!(e instanceof BlobPreconditionFailedError)) throw e
      return res.json(await action(body, req.headers.cookie))
    }
  } catch (e) {
    if (e instanceof Banned) return res.json(error(e.message))
    console.error('Room storage error', e.name, e.statusCode)
    return res.status(503).json(error('Room storage temporarily unavailable.'))
  }
}
