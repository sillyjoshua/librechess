import { randomBytes, createHash, timingSafeEqual, scrypt } from 'node:crypto'
import { promisify } from 'node:util'
import { get, put, list } from '@vercel/blob'
import { Game, times } from './public/game.js'
const derive = promisify(scrypt)
const cloud = Boolean(
  process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID,
)
const lifetime = 30 * 86400
const random = () => randomBytes(32).toString('hex')
const digest = (value) => createHash('sha256').update(value).digest('hex')
const valid = (name) =>
  typeof name === 'string' && /^[a-zA-Z0-9_]{3,18}$/.test(name)
const awards = ['Grandmaster', 'LibreMaster', 'Developer', 'VVVIP']
const power = (role) => ({ Owner: 3, Admin: 2, Mod: 1 })[role] || 0
function restriction(user) {
  const r = user?.ban
  return r && (!r.until || r.until > Date.now()) ? r : null
}
function restrictionMessage(r) {
  const end = r.until ? ' until ' + new Date(r.until).toUTCString() : ''
  return (
    (r.kind === 'lock' ? 'Online play locked' : 'Account banned') +
    end +
    '. ' +
    r.reason +
    '.'
  )
}
// Legacy roles displayed a gold VVVIP alongside the title. Preserve both.
function publicInfo(u) {
  const role = power(u.role) ? u.role : null
  const badges = u.badges ?? [
    ...(awards.includes(u.role) ? [u.role] : []),
    ...(u.role && !['Admin', 'Mod'].includes(role) ? ['VVVIP'] : []),
  ]
  const info = { name: u.name, role, badges }
  if (u.displayName) info.displayName = u.displayName
  if (u.picture) info.picture = u.picture
  return info
}
const ledger = Symbol('ratings')
const queue = Symbol('matchmaking')
const reports = Symbol('reports')
const key = (name) =>
  name === queue
    ? 'matchmaking/queue.json'
    : name === reports
      ? 'moderation/reports.json'
      : name === ledger
        ? 'ratings/elo.json'
        : 'accounts/' + name.toLowerCase() + '.json'
let local
async function database() {
  if (process.env.VERCEL) throw new Error('Private storage is required')
  if (!local) {
    const { DatabaseSync } = await import('node:sqlite')
    local ??= new DatabaseSync(process.env.ACCOUNT_DB || 'accounts.sqlite')
    local.exec(
      'CREATE TABLE IF NOT EXISTS accounts (name TEXT PRIMARY KEY, data TEXT, version INTEGER)',
    )
  }
  return local
}
async function read(name) {
  if (name !== queue && name !== ledger && name !== reports && !valid(name))
    return null
  if (cloud) {
    const file = await get(key(name), { access: 'private', useCache: false })
    if (!file) return null
    return {
      user: await new Response(file.stream).json(),
      version: file.blob.etag,
    }
  }
  const row = (await database())
    .prepare('SELECT data,version FROM accounts WHERE name=?')
    .get(key(name))
  return row ? { user: JSON.parse(row.data), version: row.version } : null
}
async function write({ user, version }, name = user.name) {
  const path = key(name),
    data = JSON.stringify(user)
  if (cloud) {
    await put(path, data, {
      access: 'private',
      addRandomSuffix: false,
      ...(version ? { allowOverwrite: true, ifMatch: version } : {}),
    })
  } else {
    const db = await database()
    const result = version
      ? db
          .prepare(
            'UPDATE accounts SET data=?,version=version+1 WHERE name=? AND version=?',
          )
          .run(data, path, version)
      : db.prepare('INSERT INTO accounts VALUES(?,?,1)').run(path, data)
    if (!result.changes) throw new Error('Concurrent update')
  }
}
const stats = (book, name) =>
  book.players['@' + name.toLowerCase()] ?? {
    elo: 1200,
    wins: 0,
    draws: 0,
    losses: 0,
    recent: [],
  }
async function ratings() {
  return (await read(ledger)) ?? { user: { players: {}, games: {} } }
}
export async function seated(player) {
  if (!player) return null
  return { ...player, elo: stats((await ratings()).user, player.name).elo }
}
// Commit both sides and the game receipt in a single conditional write.
export async function settle(id, game) {
  if (game.casual || game.result === aborted) return null
  const { w, b } = game.players || {}
  if (!game.result || !w || !b || w.name.toLowerCase() === b.name.toLowerCase())
    return null
  for (let attempt = 0; attempt < 5; attempt++) {
    const row = await ratings(),
      book = row.user
    if (book.games[id]) return book.games[id]
    const white = stats(book, w.name),
      black = stats(book, b.name)
    const score = game.result.startsWith('Draw')
      ? 0.5
      : game.result.startsWith('White')
        ? 1
        : 0
    const delta = Math.round(
      32 * (score - 1 / (1 + 10 ** ((black.elo - white.elo) / 400))),
    )
    const date = Date.now()
    for (const [player, record, opponent, points, change] of [
      [w, white, b, score, delta],
      [b, black, w, 1 - score, -delta],
    ]) {
      const outcome = points === 1 ? 'wins' : points === 0 ? 'losses' : 'draws'
      record[outcome]++
      record.elo += change
      record.recent = [
        { opponent: opponent.name, outcome, change, date },
        ...record.recent,
      ].slice(0, 6)
      book.players['@' + player.name.toLowerCase()] = record
    }
    for (const [gameId, r] of Object.entries(book.games))
      if (date - r.date > 48 * 3600000) delete book.games[gameId]
    book.games[id] = { date, w: white.elo, b: black.elo, delta }
    try {
      await write(row, ledger)
      return book.games[id]
    } catch (e) {
      if (attempt === 4) throw e
    }
  }
}
async function details(user) {
  return {
    ...publicInfo(user),
    bio: user.bio || '',
    external: user.external || {},
    ...stats((await ratings()).user, user.name),
  }
}
const providers = ['lichess', 'chesscom']
const cooldown = { lichess: 0, chesscom: 0 }
let serial = Promise.resolve()
async function lookup(provider, handle) {
  const lichess = provider === 'lichess'
  if (Date.now() < cooldown[provider])
    return { problem: 'Rating service busy. Retry in a minute.' }
  const url = lichess
    ? 'https://lichess.org/api/user/' + handle
    : 'https://api.chess.com/pub/player/' + handle + '/stats'
  try {
    const res = await fetch(url, {
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
      headers: {
        accept: 'application/json',
        'user-agent':
          'LibreChess/1.0 (+https://github.com/sillyjoshua/librechess)',
      },
    })
    if (res.status === 404)
      return { problem: 'Player not found. Check the username.' }
    if (res.status === 429) cooldown[provider] = Date.now() + 60000
    if (!res.ok) throw new Error('Provider unavailable')
    const data = await res.json(),
      values = {}
    for (const type of ['bullet', 'blitz', 'rapid', 'classical', 'daily']) {
      const perf = data.perfs?.[type]
      const value = lichess
        ? perf?.games > 0
          ? perf.rating
          : null
        : data['chess_' + type]?.last?.rating
      if (Number.isSafeInteger(value) && value > 0) values[type] = value
    }
    if (!Object.keys(values).length)
      return { problem: 'No public chess ratings found for that user.' }
    return { handle, values, date: Date.now() }
  } catch {
    return { problem: 'Rating service unavailable. Please try again later.' }
  }
}
async function hash(password, salt) {
  return derive(password, salt, 64, {
    N: 32768,
    r: 8,
    p: 3,
    maxmem: 64 * 1024 * 1024,
  })
}
async function newUser(name, password, role = null) {
  const salt = random()
  return {
    name,
    salt,
    hash: (await hash(password, salt)).toString('hex'),
    sessions: [],
    role,
  }
}
export async function createOwner(name, password) {
  if (!valid(name) || password.length < 15 || (await read(name)))
    throw new Error('Invalid or unavailable owner name')
  await write({ user: await newUser(name, password, 'Owner') })
}
async function session(cookie = '') {
  const match = cookie.match(
    /(?:^|;\s*)lc_session=([a-zA-Z0-9_]{3,18})\.([a-f0-9]{64})(?:;|$)/,
  )
  if (!match) return null
  const row = await read(match[1])
  const id = digest(match[2])
  const active = restriction(row?.user)
  if (active?.revoked?.includes(id)) throw new Banned(active)
  if (!row?.user.sessions.some((s) => s.id === id && s.until > Date.now()))
    return null
  return { ...row, id }
}
export const aborted = 'Game cancelled by moderator'
export class Banned extends Error {
  constructor(r) {
    super(restrictionMessage(r))
  }
}
export async function suspended(players) {
  const seats = Object.values(players || {}).filter(Boolean)
  const rows = await Promise.all(seats.map((p) => read(p.name)))
  return rows.some((row) => restriction(row?.user))
}
export async function onlineIdentity(cookie) {
  const row = await session(cookie)
  if (!row) return null
  const active = restriction(row.user)
  if (active) throw new Banned(active)
  return publicInfo(row.user)
}
async function directory(req, res, fail, user) {
  if (!power(user.role)) return fail('Staff only.', 403)
  const prefix = String(req.body.prefix ?? '').toLowerCase()
  if (!/^[a-z0-9_]{0,18}$/.test(prefix)) return fail('Check the username.')
  const cursor = req.body.cursor
  const folder = 'accounts/' + prefix
  if (cloud) {
    const page = await list({
      prefix: folder,
      limit: 50,
      cursor: cursor || undefined,
    })
    return res.json({
      names: page.blobs.map((b) => b.pathname.slice(9, -5)).filter(valid),
      cursor: page.hasMore ? page.cursor : null,
    })
  }
  const names = (await database())
    .prepare(
      'SELECT name FROM accounts WHERE name GLOB ? AND name > ? ORDER BY name LIMIT 51',
    )
    .all(folder + '*.json', cursor || '')
    .map((r) => r.name)
  return res.json({
    names: names.slice(0, 50).map((n) => n.slice(9, -5)),
    cursor: names.length > 50 ? names[49] : null,
  })
}
const reasons = ['Bot or engine assistance', 'Hacks or game manipulation']
const inRange = (value, min, max) =>
  Number.isInteger(value) && value >= min && value <= max
async function moderate(req, res, fail, owner) {
  const rank = power(owner.role)
  if (!rank) return fail('Staff only.', 403)
  const { name, section, fields } = req.body
  const target = await read(name)
  if (!target) return fail('Player not found.', 404)
  const u = target.user
  const canModerate = rank > power(u.role)
  const canEdit = rank >= 2 && (canModerate || owner.name === u.name)
  if (section === 'role') {
    if (rank !== 3 || u.role === 'Owner')
      return fail('Only the owner can assign roles.', 403)
    if (![null, 'Admin', 'Mod'].includes(fields?.role))
      return fail('Invalid role.')
    u.badges = publicInfo(u).badges
    u.role = fields.role
    await write(target)
  } else if (section === 'moderation') {
    if (!canModerate) return fail('You cannot restrict this account.', 403)
    if (fields?.reason === null) {
      delete u.ban
    } else {
      if (!reasons.includes(fields?.reason))
        return fail('Choose a fair-play violation.')
      if (restriction(u)) return fail('Lift the current restriction first.')
      const kind = fields.kind ?? 'ban',
        minutes = fields.minutes ?? 0
      if (
        !['ban', 'temp', 'lock'].includes(kind) ||
        !inRange(minutes, 0, 525600) ||
        (kind === 'temp' && !minutes) ||
        (kind === 'ban' && minutes)
      )
        return fail('Check the restriction and duration.')
      u.ban = {
        kind,
        until: minutes ? Date.now() + minutes * 60000 : null,
        reason: fields.reason,
        date: Date.now(),
        revoked: kind === 'lock' ? [] : u.sessions.map((s) => s.id),
      }
      if (kind !== 'lock') u.sessions = []
    }
    await write(target)
    if (u.ban) req.app?.locals?.cancelGames?.(u.name)
  } else if (section !== 'view' && !canEdit)
    return fail('Profile editing is restricted.', 403)
  else if (section === 'info') {
    const { displayName, picture, bio } = fields || {}
    if (
      typeof displayName !== 'string' ||
      !/^[A-Za-z0-9_ -]{1,24}$/.test(displayName) ||
      !displayName.trim()
    )
      return fail(
        'Enter a display name of 1–24 letters, digits, spaces, hyphens or underscores.',
      )
    if (
      !['fox', 'raccoon'].includes(picture) ||
      typeof bio !== 'string' ||
      bio.length > 180
    )
      return fail('Check the avatar and bio.')
    Object.assign(u, {
      displayName: displayName.trim(),
      picture,
      bio: bio.trim(),
    })
    await write(target)
  } else if (section === 'results') {
    const { elo, wins, draws, losses, recent } = fields || {}
    if (
      !inRange(elo, 0, 9999) ||
      ![wins, draws, losses].every((n) => inRange(n, 0, 9999999))
    )
      return fail('Invalid rating or game counts.')
    if (
      !Array.isArray(recent) ||
      recent.length > 6 ||
      recent.some(
        (r) =>
          !r ||
          !valid(r.opponent) ||
          !['wins', 'losses', 'draws'].includes(r.outcome) ||
          !inRange(r.change, -9999, 9999) ||
          !inRange(r.date, 0, Date.now()),
      )
    )
      return fail('Invalid recent game.')
    const book = await ratings()
    if (digest(JSON.stringify(stats(book.user, u.name))) !== req.body.revision)
      return fail(
        'Game results have changed. Reopen the player to refresh.',
        409,
      )
    book.user.players['@' + u.name.toLowerCase()] = {
      elo,
      wins,
      draws,
      losses,
      recent: recent.map(({ opponent, outcome, change, date }) => ({
        opponent,
        outcome,
        change,
        date,
      })),
    }
    await write(book, ledger)
  } else if (section === 'external') {
    const { provider, handle, values } = fields || {}
    if (!providers.includes(provider)) return fail('Choose a rating provider.')
    u.external ??= {}
    if (handle === '') delete u.external[provider]
    else {
      if (typeof handle !== 'string' || !/^[a-zA-Z0-9_-]{1,50}$/.test(handle))
        return fail('Invalid username.')
      const cleaned = {}
      for (const type of [
        'bullet',
        'blitz',
        'rapid',
        provider === 'lichess' ? 'classical' : 'daily',
      ]) {
        if (values?.[type] != null) {
          if (!inRange(values[type], 1, 9999))
            return fail('Ratings must be between 1 and 9999.')
          cleaned[type] = values[type]
        }
      }
      if (!Object.keys(cleaned).length)
        return fail('Enter a rating or clear the username to remove this link.')
      u.external[provider] = {
        handle,
        values: cleaned,
        date: Date.now(),
        edited: true,
      }
    }
    await write(target)
  } else if (section !== 'view') return fail('Unknown edit.')
  const record = canEdit ? stats((await ratings()).user, u.name) : {}
  return res.json({
    profile: {
      ...publicInfo(u),
      bio: u.bio || '',
      external: u.external || {},
      ...record,
    },
    revision: digest(JSON.stringify(record)),
    canEdit,
    canModerate,
    canAssign: rank === 3 && u.role !== 'Owner',
    ban: restriction(u)
      ? {
          reason: u.ban.reason,
          date: u.ban.date,
          kind: u.ban.kind || 'ban',
          until: u.ban.until,
        }
      : null,
  })
}
export async function identity(cookie) {
  const row = await session(cookie)
  return row ? publicInfo(row.user) : null
}
async function ownProfile(user) {
  if (!user) return null
  const info = await seated(publicInfo(user))
  const active = restriction(user)
  if (active?.kind === 'lock') info.lock = restrictionMessage(active)
  return info
}
function setCookie(req, res, value) {
  const secure =
    process.env.VERCEL ||
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https'
  res.setHeader(
    'Set-Cookie',
    'lc_session=' +
      value +
      '; HttpOnly; SameSite=Lax; Path=/; Max-Age=' +
      (value ? lifetime : 0) +
      (secure ? '; Secure' : ''),
  )
}
const limits = new Map()
function throttled(ip) {
  const now = Date.now()
  if (limits.size > 5000)
    for (const [k, v] of limits) if (v.until < now) limits.delete(k)
  if (!limits.has(ip) || limits.get(ip).until < now)
    limits.set(ip, { count: 0, until: now + 60000 })
  return ++limits.get(ip).count > 12
}
async function findGame(req, id) {
  if (typeof id !== 'string' || !/^[a-f0-9]{12}$/.test(id)) return null
  if (!cloud) return req.app?.locals?.findGame?.(id)
  const file = await get('rooms/' + id + '.json', {
    access: 'private',
    useCache: false,
  })
  if (!file) return null
  const room = await new Response(file.stream).json()
  return Date.now() - room.updated > 3600000 ? null : room
}

async function reportBook() {
  return (await read(reports)) ?? { user: { items: [] } }
}
// Only a room seat can file a report. Names and moves come from the server.
async function reportGame(req, res, fail) {
  const { id, key: seat, reason, note } = req.body
  if (
    !reasons.includes(reason) ||
    typeof note !== 'string' ||
    note.length > 700
  )
    return fail('Select a reason and keep notes under 701 characters.')
  const ip = process.env.VERCEL ? req.headers['x-real-ip'] : req.ip
  if (throttled('report:' + ip))
    return fail('Please wait a minute before reporting again.', 429)
  const room = await findGame(req, id)
  if (!room?.running || !seat || typeof seat !== 'string')
    return fail('Game unavailable.', 404)
  const color = ['w', 'b'].find((c) => room.keys[c] === seat)
  if (!color) return fail('Only a player in this game can report it.', 403)
  const reporter = room.players[color]?.name ?? null
  const player = room.players[color === 'w' ? 'b' : 'w']?.name ?? null
  const current = await identity(req.headers.cookie)
  if (reporter && reporter !== current?.name)
    return fail('Sign in with the account that played this game.', 403)
  if (player && (player === reporter || player === current?.name))
    return fail('You cannot report yourself.')
  const report = {
    id: id + '-' + color,
    game: id,
    color,
    reporter,
    player,
    reason,
    note: note.trim(),
    moves: room.moves,
    time: room.time,
    result: room.result,
    casual: room.casual || !reporter || !player,
    created: Date.now(),
    status: 'Open',
  }
  for (let attempt = 0; attempt < 4; attempt++) {
    const row = await reportBook()
    if (row.user.items.some((r) => r.id === report.id))
      return res.json({ sent: true, duplicate: true })
    row.user.items.unshift(report)
    try {
      await write(row, reports)
      return res.json({ sent: true })
    } catch (e) {
      if (attempt === 3) throw e
    }
  }
}

async function review(req, res, fail, user) {
  if (power(user.role) < 2)
    return fail('Only administrators can review reports.', 403)
  const row = await reportBook()
  const { id, status } = req.body
  if (id !== undefined) {
    const item = row.user.items.find((r) => r.id === id)
    if (!item) return fail('Report not found.', 404)
    if (status === undefined) return res.json({ report: item })
    if (!['Open', 'Reviewed', 'Dismissed'].includes(status))
      return fail('Unknown report status.')
    item.status = status
    item.updated = Date.now()
    await write(row, reports)
  }
  return res.json({
    items: row.user.items.map(({ id, player, reason, created, status }) => ({
      id,
      player,
      reason,
      created,
      status,
    })),
  })
}
// Match tickets are private. Only return the requesting player's seat key.
async function matchmaking(req, res, fail) {
  const { ticket, time, casual, cancel } = req.body
  if (
    typeof ticket !== 'string' ||
    !/^[a-f0-9]{48}$/.test(ticket) ||
    !Number.isInteger(time) ||
    !times[time] ||
    typeof casual !== 'boolean'
  )
    return fail('Invalid search.')
  const player = await onlineIdentity(req.headers.cookie)
  if (!player && !casual) return fail('Sign in to find a rated game.', 401)
  const name = player?.name || null,
    hash = digest(ticket)
  for (let i = 0; i < 6; i++) {
    const now = Date.now()
    const row = (await read(queue)) ?? { user: { entries: [] } }
    const entries = (row.user.entries = row.user.entries.filter(
      (e) => e.expires > now,
    ))
    const own = entries.find((e) => e.hash === hash)
    if (own && own.name !== name)
      return fail('Account changed. Start another search.')
    if (own?.match) {
      const match = own.match
      if (cloud) {
        const pathname = 'rooms/' + match.id + '.json'
        if (!(await findGame(req, match.id))) {
          try {
            await put(pathname, JSON.stringify(match), {
              access: 'private',
              addRandomSuffix: false,
              ttlDays: 1,
            })
          } catch (err) {
            if (!(await findGame(req, match.id))) throw err
          }
        }
      } else req.app.locals.ensureMatch(match)
      return res.json({ id: match.id, key: match.keys[own.color] })
    }
    if (cancel) {
      if (!own) return res.json({ cancelled: true })
      entries.splice(entries.indexOf(own), 1)
    } else {
      if (own && own.expires > now + 6500) return res.json({ waiting: true })
      if (!own && entries.length >= 1000) return fail('Queue full. Try later.')
      const self = own || {
        name,
        hash,
        time,
        casual,
        player: await seated(player),
      }
      if (!own) entries.push(self)
      self.expires = now + 16000
      const candidate = entries.find(
        (e) =>
          e !== self &&
          !e.match &&
          e.time === time &&
          e.casual === casual &&
          (!name || e.name !== name),
      )
      if (candidate) {
        if (await suspended({ w: candidate.player })) {
          entries.splice(entries.indexOf(candidate), 1)
        } else {
          self.color = randomBytes(1)[0] % 2 ? 'w' : 'b'
          candidate.color = self.color === 'w' ? 'b' : 'w'
          const g = new Game(time, self.color, casual)
          g.players = {
            [self.color]: self.player,
            [candidate.color]: candidate.player,
          }
          g.start = Date.now()
          self.match = candidate.match = {
            id: randomBytes(6).toString('hex'),
            keys: { w: random(), b: random() },
            host: g.host,
            start: g.start,
            updated: g.start,
            ...g.state(),
          }
          self.expires = candidate.expires = now + 60000
        }
      }
    }
    try {
      await write(row, queue)
    } catch (err) {
      if (i === 5) throw err
      continue
    }
    if (cancel) return res.json({ cancelled: true })
    if (!entries.find((e) => e.hash === hash)?.match)
      return res.json({ waiting: true })
  }
  return fail('Please restart your search.', 409)
}
export default async function account(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  const fail = (problem, status = 400) => res.status(status).json({ problem })
  if (
    req.method !== 'POST' ||
    req.headers['content-type']?.split(';')[0] !== 'application/json' ||
    req.headers['sec-fetch-site'] === 'cross-site'
  )
    return fail('Use this site to sign in.', 403)
  const { action, name, password, current } = req.body || {}
  try {
    if (action === 'match') return await matchmaking(req, res, fail)
    if (action === 'report') return await reportGame(req, res, fail)
    if (action === 'preview') {
      const room = await findGame(req, req.body.id)
      if (!room || room.running) return fail('Game unavailable.', 404)
      return res.json({
        casual: room.casual || !room.players?.[room.host],
        time: room.time,
      })
    }
    if (action === 'me')
      return res.json({
        profile: await ownProfile((await session(req.headers.cookie))?.user),
      })
    if (action === 'profile') {
      const target = await read(name)
      if (!target) return fail('Player not found.', 404)
      return res.json({ profile: await details(target.user) })
    }
    if (['signup', 'login', 'password'].includes(action)) {
      const ip = process.env.VERCEL ? req.headers['x-real-ip'] : req.ip
      if (throttled(ip))
        return fail('Too many attempts. Try again in one minute.', 429)
      if (
        typeof password !== 'string' ||
        password.length < 15 ||
        password.length > 128
      )
        return fail('Use 15 to 128 characters for your password.')
    }
    let row
    if (action === 'signup' || action === 'login') {
      if (!valid(name)) return fail('Use 3–18 letters, digits or underscores.')
      row = await read(name)
      if (action === 'signup') {
        if (row) return fail('That username is already taken.')
        row = { user: await newUser(name, password) }
      } else {
        const test = await hash(password, row?.user.salt || random())
        if (!row || !timingSafeEqual(test, Buffer.from(row.user.hash, 'hex')))
          return fail('Incorrect username or password.', 401)
        const active = restriction(row.user)
        if (active && active.kind !== 'lock') throw new Banned(active)
      }
    } else {
      row = await session(req.headers.cookie)
      if (action === 'logout') {
        if (row) {
          row.user.sessions = row.user.sessions.filter((s) => s.id !== row.id)
          await write(row)
        }
        setCookie(req, res, '')
        return res.json({ profile: null })
      }
      if (!row) return fail('Please sign in again.', 401)
      if (action === 'directory')
        return await directory(req, res, fail, row.user)
      if (action === 'reports') return await review(req, res, fail, row.user)
      if (action === 'admin') return await moderate(req, res, fail, row.user)
      if (['bio', 'import', 'unlink'].includes(action)) {
        const { provider, handle, bio } = req.body
        if (action === 'bio') {
          if (typeof bio !== 'string' || bio.length > 180)
            return fail('Keep your bio under 181 characters.')
          row.user.bio = bio.trim()
        } else {
          if (!providers.includes(provider))
            return fail('Unknown rating provider.')
          row.user.external ??= {}
          if (action === 'unlink') delete row.user.external[provider]
          else {
            if (
              typeof handle !== 'string' ||
              !/^[a-zA-Z0-9_-]{1,50}$/.test(handle)
            )
              return fail('Enter a username, not a URL.')
            if (throttled('import:' + row.user.name))
              return fail('Try again in a minute.', 429)
            let result
            if (provider === 'lichess' && req.body.browserRatings) {
              // Browser snapshots are public, unverified and never used for Elo.
              const values = {}
              for (const type of ['bullet', 'blitz', 'rapid', 'classical']) {
                const n = req.body.browserRatings[type]
                if (Number.isInteger(n) && n > 0 && n < 10000) values[type] = n
              }
              if (!Object.keys(values).length)
                return fail('No public chess ratings found for that user.')
              result = { handle, values, date: Date.now(), browser: true }
            } else
              result = await (serial = serial.then(() =>
                lookup(provider, handle),
              ))
            if (result.problem) return fail(result.problem)
            row.user.external[provider] = result
          }
        }
        await write(row)
        return res.json({ profile: await details(row.user) })
      }
      if (action === 'badges') {
        if (power(row.user.role) < 2)
          return fail('Only administrators can change badges.', 403)
        const { badges } = req.body
        if (
          !Array.isArray(badges) ||
          badges.length > awards.length ||
          badges.some((v) => !awards.includes(v))
        )
          return fail('Unknown badge.')
        const target = await read(name)
        if (!target) return fail('Player not found.', 404)
        target.user.badges = awards.filter((v) => badges.includes(v))
        if (
          power(target.user.role) >= power(row.user.role) &&
          row.user.name !== target.user.name
        )
          return fail('You cannot edit this account.', 403)
        if (!power(target.user.role)) target.user.role = null
        await write(target)
        return res.json({ updated: publicInfo(target.user) })
      }
      if (action !== 'password') return fail('Unknown action.')
      if (
        typeof current !== 'string' ||
        current.length > 128 ||
        !timingSafeEqual(
          await hash(current, row.user.salt),
          Buffer.from(row.user.hash, 'hex'),
        )
      )
        return fail('Current password is incorrect.', 401)
      Object.assign(
        row.user,
        await newUser(row.user.name, password, row.user.role),
      )
    }
    const token = random()
    row.user.sessions = row.user.sessions
      .filter((s) => s.until > Date.now())
      .slice(-4)
    row.user.sessions.push({
      id: digest(token),
      until: Date.now() + lifetime * 1000,
    })
    await write(row)
    setCookie(req, res, row.user.name + '.' + token)
    return res.json({ profile: await ownProfile(row.user) })
  } catch (e) {
    if (e instanceof Banned) return fail(e.message, 403)
    console.error('Account operation failed', e.name)
    return fail('Could not save or load the account. Please retry.', 503)
  }
}
