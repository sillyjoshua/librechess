const paths = {
  crown: 'M3 6l5 5 4-8 4 8 5-5-2 11H5zM6 21h12',
  account: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M3 21v-1c0-8 18-8 18 0v1z',
  annotate: 'M4 20 19 5M8 5h11v11',
  swords:
    'M3 3l5 1 12 13-3 3L4 8zM14 20l6-6m-2 4 4 4M4 14l6 6m-4-2-4 4M14 8l4-4 4-1-1 5-4 4M9 14l-4 4',
  server: 'M3 4h18v6H3zM3 14h18v6H3zM6 7h1m-1 10h1',
  friend:
    'M15 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M3 21v-2c0-6 15-6 15 0v2zM20 7v6m-3-3h6',
  bot: 'M4 7h16v13H4zM12 7V3m-1 0h2M8 12v2m8-2v2M1 12v4m22-4v4',
  local:
    'M9 4a3 3 0 1 0 .01 6A3 3 0 0 0 9 4M2 20v-2c0-6 14-6 14 0v2zM16 4q6 3 0 6m2 4q4 1 4 6',
  sound: 'M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8m3-11q7 7 0 14',
  mute: 'M3 9h4l5-5v16l-5-5H3zM16 9l6 6m0-6-6 6',
  gear: 'M10 2h4l1 3 3 1 3 1 1 4-3 2-1 3 1 3-4 3-3-2-3 2-4-3 1-3-1-3-3-2 1-4 3-1 3-1zM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  link: 'M10 7l3-3a5 5 0 0 1 7 7l-3 3M14 17l-3 3a5 5 0 0 1-7-7l3-3M9 15l6-6',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2',
  flip: 'M4 8h16l-4-4M20 16H4l4 4',
  close: 'M6 6l12 12M6 18 18 6',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  code: 'M7 6l-6 6 6 6m10-12 6 6-6 6M14 3l-4 18',
  bolt: 'M14 2 4 14h7l-1 8 10-13h-7z',
  flag: 'M5 22V4q4-3 8 0t8 0v10q-4 3-8 0t-8 0',
}
export function icon(name) {
  return (
    '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="' +
    paths[name] +
    '"/></svg>'
  )
}
const shapes = {
  p: 'M18 48c5-5 9-13 9-17a11 11 0 1 1 10 0c0 4 4 12 9 17z',
  r: 'M18 49q5-11 4-24l-6-5V8h8v7h5V8h6v7h5V8h8v12l-6 5q-1 13 4 24z',
  b: 'M16 49q8-4 10-13C10 28 25 17 30 13a5 5 0 1 1 4 0l3 3-7 10 10-7q11 10-2 17 2 9 10 13z',
  n: 'M13 50c1-12 18-13 19-26l-8 6-10 5-6-6 12-16 3-9 8 6c18 1 25 22 18 40z',
  q: 'M19 48l2-9-10-21 13 10 8-17 8 17 13-10-10 21 2 9z',
  k: 'M19 48l2-11C1 15 22 12 32 23c10-11 31-8 11 14l2 11z',
}
const details = {
  k: 'M32 22V4m-6 6h12M21 37h22',
  q: 'M21 38h22',
  b: 'M24 36h16',
  r: 'M22 25h20',
  n: 'M23 21l3-2M36 17q11 10 6 25',
  p: '',
}
export function piece(c, t) {
  const w = c === 'w',
    fill = w ? '#fffef8' : '#494947',
    edge = '#242423',
    line = w ? edge : '#222221'
  return `<svg viewBox="0 0 64 64" aria-hidden="true" class="piece" fill="${fill}" stroke="${edge}" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round">
 <path d="${shapes[t]}"/>
 ${
   t === 'q'
     ? [
         [11, 17],
         [32, 10],
         [53, 17],
       ]
         .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4"/>`)
         .join('')
     : ''
 }
 <path d="${details[t]}" stroke="${line}" fill="none" stroke-width="${t === 'k' ? 4 : 2.8}"/>
 <path d="M12 56l3-7q1-2 4-2h26q3 0 4 2l3 7q1 2-2 2H14q-3 0-2-2z"/>
 <path d="M16 54h32" stroke="${w ? '#d2d1c9' : '#343432'}" stroke-width="3"/>
 </svg>`
}
export function avatar(fox) {
  return `<svg class="avatar" viewBox="0 0 48 48" aria-hidden="true">
 <rect width="48" height="48" rx="11" fill="${fox ? '#efb764' : '#a9bdd2'}"/>
 <path fill="${fox ? '#aa4727' : '#364456'}" d="M7 26 6 6l14 9h8L42 6l-1 20z"/>
 <path fill="${fox ? '#e97430' : '#697f99'}" d="M3 29 15 13l9 2 9-2 12 16-21 14z"/>
 <path fill="#fff1d6" d="M3 29q13-5 21 6 8-11 21-6L24 44z"/>
 ${fox ? '' : '<path fill="#354255" d="M6 27l8-7 10 10 10-10 8 7-9 6-9-3-9 3z"/>'}
 <path fill="#242425" d="M20 35h8l-4 5z"/><g fill="${fox ? '#32221c' : 'white'}"><circle cx="16" cy="26" r="2"/><circle cx="32" cy="26" r="2"/></g></svg>`
}
