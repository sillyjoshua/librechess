import {
  cpSync,
  copyFileSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
} from 'node:fs'
import { archive } from './archive.js'

cpSync('public', 'dist', { recursive: true })
mkdirSync('dist/engine', { recursive: true })
for (const ext of ['wasm', 'js']) {
  const file = 'stockfish-19-lite-single.' + ext
  copyFileSync('node_modules/stockfish/bin/' + file, 'dist/engine/' + file)
}
copyFileSync('node_modules/stockfish/Copying.txt', 'dist/stockfish-license')
for (const [dest, file] of Object.entries({
  'chess.js': 'chess.js/dist/esm/chess.js',
  'font.woff2':
    '@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2',
  'font-license': '@fontsource-variable/dm-sans/LICENSE',
  'chess-license': 'chess.js/LICENSE',
}))
  copyFileSync('node_modules/' + file, 'dist/' + dest)
copyFileSync('cloud.js', 'dist/cloud.js')
writeFileSync(
  'dist/index.html',
  readFileSync('public/index.html', 'utf8').replace(
    '/socket.io/socket.io.js',
    '/cloud.js',
  ),
)
writeFileSync('dist/source.zip', archive())
