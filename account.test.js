import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
process.env.ACCOUNT_DB = ':memory:'
for (const k of ['VERCEL', 'BLOB_READ_WRITE_TOKEN', 'BLOB_STORE_ID'])
  delete process.env[k]
const {
  default: account,
  createOwner,
  identity,
  settle,
} = await import('./accounts.js')
async function call(body, cookie, findGame) {
  const r = {
    code: 200,
    setHeader(k, v) {
      if (k === 'Set-Cookie') this.cookie = v.split(';')[0]
    },
    status(c) {
      this.code = c
      return this
    },
    json(b) {
      this.body = b
    },
  }
  await account(
    {
      method: 'POST',
      app: { locals: { findGame, ensureMatch() {} } },
      headers: { cookie, 'content-type': 'application/json' },
      body,
      ip: 'fixture-' + (body.name || 'local'),
    },
    r,
  )
  return r
}
test('owner-only badge changes, account separation and session invalidation', async () => {
  const password = randomBytes(24).toString('hex')
  await createOwner('OwnerTest', password)
  const owner = await call({ action: 'login', name: 'ownertest', password })
  assert.equal(owner.body.profile.role, 'Owner')
  const name = 'PlayerOne'
  const player = await call({ action: 'signup', name, password, role: 'Owner' })
  assert.deepEqual(player.body, {
    profile: { name, role: null, badges: [], elo: 1200 },
  })
  assert.deepEqual(owner.body.profile.badges, ['VVVIP'])
  assert.equal(
    (await call({ action: 'signup', name: 'playerone', password })).code,
    400,
  )
  assert.equal(
    (await call({ action: 'login', name, password: password + '!' })).code,
    401,
  )
  const grant = {
    action: 'badges',
    badges: ['Grandmaster', 'LibreMaster', 'Developer', 'VVVIP'],
    name,
  }
  assert.equal((await call(grant)).code, 401)
  assert.equal((await call(grant, player.cookie)).code, 403)
  assert.equal(
    (await call({ ...grant, badges: ['Owner'] }, owner.cookie)).code,
    400,
  )
  assert.equal((await call(grant, owner.cookie)).code, 200)
  assert.deepEqual((await identity(player.cookie)).badges, grant.badges)
  await call({ ...grant, badges: ['Grandmaster', 'Developer'] }, owner.cookie)
  assert.deepEqual((await identity(player.cookie)).badges, [
    'Grandmaster',
    'Developer',
  ])
  await call({ ...grant, name: 'OwnerTest', badges: [] }, owner.cookie)
  assert.deepEqual(await identity(owner.cookie), {
    name: 'OwnerTest',
    role: 'Owner',
    badges: [],
  })
  assert.equal((await identity(player.cookie)).role, null)
  const change = await call(
    { action: 'password', current: password, password: password + '2' },
    player.cookie,
  )
  assert.equal(await identity(player.cookie), null)
  assert.equal((await identity(change.cookie)).name, name)
  await call({ action: 'logout' }, change.cookie)
  assert.equal(await identity(change.cookie), null)
})
test('private reports require a seat, retain the server moves and allow owner review', async () => {
  const password = randomBytes(24).toString('hex')
  await createOwner('ReviewOwner', password)
  const owner = (await call({ action: 'login', name: 'ReviewOwner', password }))
    .cookie
  const user = (await call({ action: 'signup', name: 'Reporter', password }))
    .cookie
  const id = '888888888888'
  const game = {
    running: true,
    casual: true,
    players: { w: { name: 'Reporter' }, b: { name: 'Bobby' } },
    keys: { w: 'white-key', b: 'black-key' },
    moves: ['e4', 'e5'],
    time: 6,
    result: 'White wins on time',
  }
  const room = () => game
  const report = {
    action: 'report',
    key: 'white-key',
    id,
    reason: 'Bot or engine assistance',
    note: 'Review this game',
    player: 'WrongTarget',
    moves: ['a3'],
  }
  assert.equal((await call({ ...report, key: 'wrong' }, user, room)).code, 403)
  assert.equal((await call(report, undefined, room)).code, 403)
  assert.equal((await call(report, user, room)).body.sent, true)
  assert.equal((await call(report, user, room)).body.duplicate, true)
  assert.equal((await call({ action: 'reports' }, user)).code, 403)
  const items = (await call({ action: 'reports' }, owner)).body.items
  assert.equal(items.length, 1)
  const detail = { action: 'reports', id: items[0].id }
  const saved = (await call(detail, owner)).body.report
  assert.deepEqual(saved.moves, ['e4', 'e5'])
  assert.equal(saved.player, 'Bobby')
  assert.equal(saved.casual, true)
  assert.equal(saved.keys, undefined)
  for (const status of ['Reviewed', 'Open', 'Dismissed']) {
    assert.equal(
      (await call({ ...detail, status }, owner)).body.items[0].status,
      status,
    )
  }
  assert.equal(await settle(id, game), null)
  assert.equal(
    (await call({ action: 'profile', name: 'Reporter' })).body.profile.wins,
    0,
  )
})
test('ratings are paired, idempotent, and separate from profile imports', async () => {
  const password = randomBytes(24).toString('hex')
  const alice = await call({ action: 'signup', name: 'Alice', password })
  await call({ action: 'signup', name: 'Bobby', password })
  const players = { w: { name: 'Alice' }, b: { name: 'Bobby' } }
  const game = { players, result: 'White wins by checkmate' }
  assert.equal(
    await settle('unused', { ...game, players: { w: players.w } }),
    null,
  )
  assert.equal(
    await settle('same', { ...game, players: { w: players.w, b: players.w } }),
    null,
  )
  const first = await Promise.all([settle('abc', game), settle('abc', game)])
  assert.deepEqual(first[0], first[1])
  assert.equal(first[0].w, 1216)
  assert.equal(first[0].b, 1184)
  await Promise.all([
    settle('def', { players, result: 'Draw by stalemate' }),
    settle('ghi', { players, result: 'Black wins on time' }),
  ])
  const get = async (name) =>
    (await call({ action: 'profile', name })).body.profile
  const a = await get('Alice'),
    b = await get('Bobby')
  assert.equal(a.elo + b.elo, 2400)
  assert.deepEqual([a.wins, a.draws, a.losses], [1, 1, 1])
  assert.equal(a.recent.length, 3)
  assert.equal(a.hash, undefined)
  assert.equal(a.sessions, undefined)
  assert.equal((await call({ action: 'bio', bio: 'Hi' })).code, 401)
  await call({ action: 'bio', bio: 'Hi', name: 'Bobby' }, alice.cookie)
  assert.equal((await get('Bobby')).bio, '')
  const original = global.fetch
  try {
    global.fetch = async (url) =>
      Response.json(
        url.includes('lichess.org')
          ? {
              perfs: {
                blitz: { games: 1, rating: 1550 },
                rapid: { games: 0, rating: 1500 },
              },
            }
          : { chess_rapid: { last: { rating: 1730 } } },
      )
    for (const provider of ['lichess', 'chesscom'])
      await call(
        { action: 'import', provider, handle: 'Example' },
        alice.cookie,
      )
    const user = await get('Alice')
    assert.equal(user.bio, 'Hi')
    assert.deepEqual(user.external.lichess.values, { blitz: 1550 })
    assert.deepEqual(user.external.chesscom.values, { rapid: 1730 })
    assert.equal(user.elo, a.elo)
    await call({ action: 'unlink', provider: 'lichess' }, alice.cookie)
    assert.equal((await get('Alice')).external.lichess, undefined)
  } finally {
    global.fetch = original
  }
})
test('owner moderation, safe profile updates and fair-play suspension', async () => {
  const password = randomBytes(24).toString('hex')
  await createOwner('AdminTest', password)
  const owner = await call({ action: 'login', name: 'AdminTest', password })
  const name = 'ReviewTest'
  const user = await call({ action: 'signup', name, password })
  const edit = (section, fields, extra = {}) =>
    call({ action: 'admin', section, name, fields, ...extra }, owner.cookie)
  const ban = { reason: 'Bot or engine assistance' }
  assert.equal(
    (
      await call(
        { action: 'admin', name, section: 'moderation', fields: ban },
        user.cookie,
      )
    ).code,
    403,
  )
  assert.equal((await edit('moderation', ban, { name: 'AdminTest' })).code, 403)
  assert.equal(
    (await edit('info', { displayName: '<script>', bio: '', picture: 'fox' }))
      .code,
    400,
  )
  const response = await edit('info', {
    displayName: 'Review Player',
    bio: 'Hello',
    picture: 'raccoon',
    role: 'Owner',
  })
  assert.equal(response.body.profile.displayName, 'Review Player')
  assert.equal(response.body.profile.role, null)
  assert.equal(response.body.profile.hash, undefined)
  const fields = { elo: 1550, wins: 3, losses: 1, draws: 1, recent: [] }
  const revision = response.body.revision
  assert.equal(
    (await edit('results', fields, { revision })).body.profile.elo,
    1550,
  )
  assert.equal((await edit('results', fields, { revision })).code, 409)
  assert.equal(
    (
      await edit('external', {
        handle: 'example',
        provider: 'lichess',
        values: { rapid: 1500 },
      })
    ).body.profile.external.lichess.edited,
    true,
  )
  assert.equal((await edit('moderation', ban)).code, 200)
  assert.equal((await call({ action: 'login', name, password })).code, 403)
  assert.equal(
    (await call({ action: 'bio', bio: 'forbidden' }, user.cookie)).code,
    403,
  )
  const { suspended, aborted } = await import('./accounts.js')
  assert.equal(await suspended({ w: { name } }), true)
  assert.equal(
    await settle('cancelled', {
      players: { w: { name }, b: { name: 'AdminTest' } },
      result: aborted,
    }),
    null,
  )
  assert.equal(
    (await call({ action: 'profile', name })).body.profile.ban,
    undefined,
  )
  assert.equal((await edit('moderation', { reason: null })).code, 200)
  assert.equal(await identity(user.cookie), null)
  assert.equal((await call({ action: 'login', name, password })).code, 200)
})
test('staff hierarchy, online locks and timed bans', async () => {
  const password = randomBytes(24).toString('hex')
  await createOwner('RolesOwner', password)
  const login = (name) => call({ action: 'login', name, password })
  const owner = (await login('RolesOwner')).cookie
  const signup = async (name) =>
    (await call({ action: 'signup', name, password })).cookie
  const mod = await signup('Helper'),
    admin = await signup('Manager'),
    player = await signup('Member')
  const change = (cookie, name, section, fields) =>
    call({ action: 'admin', name, section, fields }, cookie)
  const restrict = (kind, minutes) =>
    change(mod, 'Member', 'moderation', {
      kind,
      minutes,
      reason: 'Bot or engine assistance',
    })
  const { onlineIdentity, suspended, Banned } = await import('./accounts.js')
  assert.equal((await call({ action: 'directory' }, player)).code, 403)
  for (const [name, role] of [
    ['Manager', 'Admin'],
    ['Helper', 'Mod'],
  ]) {
    assert.equal((await change(owner, name, 'role', { role })).code, 200)
  }
  assert.deepEqual(
    (await call({ action: 'directory', prefix: 'mem' }, admin)).body.names,
    ['member'],
  )
  assert.equal((await call({ action: 'reports' }, mod)).code, 403)
  assert.equal((await call({ action: 'reports' }, admin)).code, 200)
  assert.equal(
    (await change(admin, 'Helper', 'role', { role: 'Admin' })).code,
    403,
  )
  assert.equal(
    (await change(mod, 'Manager', 'moderation', { reason: null })).code,
    403,
  )
  assert.equal((await change(mod, 'Member', 'info', {})).code, 403)
  assert.equal(
    (
      await call(
        { action: 'badges', name: 'Member', badges: ['Developer'] },
        mod,
      )
    ).code,
    403,
  )
  assert.equal(
    (
      await change(admin, 'Member', 'info', {
        displayName: 'Member',
        bio: 'Hello',
        picture: 'fox',
      })
    ).code,
    200,
  )
  const now = Date.now
  try {
    assert.equal((await restrict('lock', 15)).code, 200)
    assert.equal((await identity(player)).name, 'Member')
    assert.equal((await login('Member')).code, 200)
    await assert.rejects(onlineIdentity(player), Banned)
    assert.equal(
      (
        await call(
          { action: 'match', ticket: 'a'.repeat(48), time: 1, casual: true },
          player,
        )
      ).code,
      403,
    )
    Date.now = () => now() + 16 * 60000
    assert.equal((await onlineIdentity(player)).name, 'Member')
    assert.equal((await restrict('temp', 0)).code, 400)
    assert.equal((await restrict('temp', 60)).code, 200)
    assert.equal((await login('Member')).code, 403)
    assert.equal(await suspended({ w: { name: 'Member' } }), true)
    Date.now = () => now() + 80 * 60000
    assert.equal(await suspended({ w: { name: 'Member' } }), false)
    assert.equal((await login('Member')).code, 200)
    assert.equal(await identity(player), null)
    assert.equal((await restrict('ban', 0)).code, 200)
    assert.equal(
      (await change(mod, 'Member', 'moderation', { reason: null })).code,
      200,
    )
    assert.equal((await login('Member')).code, 200)
  } finally {
    Date.now = now
  }
})
test('matchmaking isolates time controls, supports cancellation and returns distinct seat keys', async () => {
  const query = (t, time = 4, cancel = false) =>
    call({ action: 'match', ticket: t.repeat(48), time, casual: true, cancel })
  assert.equal((await query('b')).body.waiting, true)
  assert.equal((await query('c', 5)).body.waiting, true)
  assert.equal((await query('b', 4, true)).body.cancelled, true)
  assert.equal((await query('d')).body.waiting, true)
  const second = await query('e')
  const first = await query('d')
  assert.ok(first.body.id)
  assert.equal(first.body.id, second.body.id)
  assert.notEqual(first.body.key, second.body.key)
  assert.equal((await query('d')).body.key, first.body.key)
  assert.equal(
    (
      await call({
        action: 'match',
        ticket: 'f'.repeat(48),
        time: 1,
        casual: false,
      })
    ).code,
    401,
  )
})
