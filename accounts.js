import { randomBytes, createHash, timingSafeEqual, scrypt } from 'node:crypto'
import { promisify } from 'node:util'
import { get, put } from '@vercel/blob'
const derive = promisify(scrypt)
const cloud = Boolean(
  process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID,
)
const lifetime = 30 * 86400
const random = () => randomBytes(32).toString('hex')
const digest = (value) => createHash('sha256').update(value).digest('hex')
const valid = (name) =>
  typeof name === 'string' && /^[a-zA-Z0-9_]{3,18}$/.test(name)
const publicInfo = (u) => ({ name: u.name, role: u.role })
const key = (name) => 'accounts/' + name.toLowerCase() + '.json'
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
  if (!valid(name)) return null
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
async function write({ user, version }) {
  const path = key(user.name),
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
  if (!row?.user.sessions.some((s) => s.id === id && s.until > Date.now()))
    return null
  return { ...row, id }
}
export async function identity(cookie) {
  const row = await session(cookie)
  return row ? publicInfo(row.user) : null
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
export default async function account(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  const fail = (problem, status = 400) => res.status(status).json({ problem })
  if (
    req.method !== 'POST' ||
    req.headers['content-type']?.split(';')[0] !== 'application/json' ||
    req.headers['sec-fetch-site'] === 'cross-site'
  )
    return fail('Use this site to sign in.', 403)
  const { action, name, password, current, role } = req.body || {}
  try {
    if (action === 'me')
      return res.json({ profile: await identity(req.headers.cookie) })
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
      if (action === 'role') {
        if (row.user.role !== 'Owner')
          return fail('Only the owner can change badges.', 403)
        if (!['Developer', 'Grandmaster', 'VIP', null].includes(role))
          return fail('Unknown badge.')
        const target = await read(name)
        if (!target || target.user.role === 'Owner')
          return fail('Choose an existing non-owner account.')
        target.user.role = role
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
      row.user = await newUser(row.user.name, password, row.user.role)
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
    return res.json({ profile: publicInfo(row.user) })
  } catch (e) {
    console.error('Account operation failed', e.name)
    return fail('Could not save or load the account. Please retry.', 503)
  }
}
