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
  assert.deepEqual(player.body, { profile: { name, role: null } })
  assert.equal(
    (await call({ action: 'signup', name: 'playerone', password })).code,
    400,
  )
  assert.equal(
    (await call({ action: 'login', name, password: password + '!' })).code,
    401,
  )
  const grant = { action: 'role', role: 'Grandmaster', name }
  assert.equal((await call(grant)).code, 401)
  assert.equal((await call(grant, player.cookie)).code, 403)
  assert.equal(
    (await call({ ...grant, role: 'Owner' }, owner.cookie)).code,
    400,
  )
  assert.equal((await call(grant, owner.cookie)).code, 200)
  assert.equal((await identity(player.cookie)).role, 'Grandmaster')
  await call({ ...grant, role: null }, owner.cookie)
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
