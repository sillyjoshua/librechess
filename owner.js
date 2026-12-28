import { createOwner } from './accounts.js'
import { randomBytes } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
const name = process.argv[2]
if (!name || !/^[a-zA-Z0-9_]{3,18}$/.test(name))
  throw new Error(
    'Supply a username of 3â€“18 letters, numbers or underscores.',
  )
if (
  process.argv.includes('cloud') &&
  !process.env.BLOB_READ_WRITE_TOKEN &&
  !process.env.BLOB_STORE_ID
)
  throw new Error('Missing private storage credentials')
const file = join(homedir(), 'LibreChess-' + name + '-initial-password.txt')
const password = randomBytes(24).toString('base64url')
writeFileSync(file, password, { flag: 'wx', mode: 0o600 })
await createOwner(name, password)
console.log(
  'Owner created. Change the initial password after signing in. File:',
  file,
)
