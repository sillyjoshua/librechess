import { readFileSync } from 'node:fs'
import { zipSync } from 'fflate'

// Only these paths may be included in the publicly accessible source.
export function archive() {
  const files = [
    'server.js',
    'accounts.js',
    'owner.js',
    'api/account.js',
    'public/profile.js',
    'public/admin.js',
    'public/reports.js',
    'account.test.js',
    'package.json',
    'package-lock.json',
    'README.md',
    'LICENSE',
    'Dockerfile',
    'render.yaml',
    'public/index.html',
    'public/main.js',
    'public/coaches.js',
    'public/mittens.png',
    'public/evil-levy.png',
    'public/evil-mittens.png',
    'public/game.js',
    'public/art.js',
    'public/style.css',
    'public/knight.svg',
    'game.test.js',
    'smoke.js',
    'vercel.json',
    'api/game.js',
    'build.js',
    'archive.js',
    'cloud.js',
  ]
  return Buffer.from(
    zipSync({
      ...Object.fromEntries(files.map((f) => [f, readFileSync(f)])),
      '.gitignore': Buffer.from(
        'node_modules/\n.env*\nscreenshots/\n*.log\n.vercel\ndist/\n*.sqlite*\n',
      ),
      '.vercelignore': Buffer.from(
        'node_modules\ndist\nscreenshots\n.env*\n*.log\n.git\n*.sqlite*\n',
      ),
    }),
  )
}
