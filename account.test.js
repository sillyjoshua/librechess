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
async function call(body, cookie) {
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
      headers: { cookie, 'content-type': 'application/json' },
      body,
      ip: 'local',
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
    badges: ['Grandmaster', 'Developer', 'VVVIP'],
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
