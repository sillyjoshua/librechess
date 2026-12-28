import { Chess } from 'chess.js'
import { piece, icon } from './art.js'
import { times } from './game.js'

const dialog = document.querySelector('dialog')
const control = (i) => times[i][0] + ' + ' + times[i][1]
const reasons = ['Bot or engine assistance', 'Hacks or game manipulation']

export function reportOpponent({ modal, request, toast, id, player, done }) {
  modal(
    'Report opponent',
    `<form id="reportForm">
    <p>Report ${player ? '@' + player : 'your guest opponent'} to the server owner. The report includes your name if signed in and the moves played so far.</p>
    ${reasons.map((r) => '<label class="reportChoice"><input type="radio" name="reason" required value="' + r + '">' + r + '</label>').join('')}
    <label>Details (optional)<textarea name="note" maxlength="700" rows="4" placeholder="Which moves or behavior should we review?"></textarea></label>
    <p role="alert"></p><button class="primary">Submit report</button></form>`,
  )
  const form = dialog.querySelector('form')
  form.onsubmit = async (e) => {
    e.preventDefault()
    const button = form.querySelector('button')
    button.disabled = true
    try {
      const result = await request('report', {
        id,
        key: localStorage.getItem(id),
        ...Object.fromEntries(new FormData(form)),
      })
      done()
      if (form.isConnected) dialog.close()
      toast(
        result.duplicate
          ? 'Report already submitted'
          : 'Report sent for review',
      )
    } catch (err) {
      form.querySelector('[role=alert]').textContent = err.message
      button.disabled = false
    }
  }
}

export async function inbox({ modal, request, admin }, closed = false) {
  modal(
    'Fair-play reports',
    '<div id="reportList"><p>Loading reports…</p></div>',
  )
  const list = dialog.querySelector('#reportList')
  try {
    const { items } = await request('reports')
    if (!list.isConnected || !dialog.open) return
    const draw = () => {
      const pending = items.filter((r) => r.status === 'Open').length
      const visible = items.filter((r) => (r.status !== 'Open') === closed)
      list.innerHTML =
        '<div class="row">' +
        ['Open · ' + pending, 'Closed · ' + (items.length - pending)]
          .map(
            (v, i) =>
              '<button class="tile ' +
              (i === Number(closed) ? 'chosen' : '') +
              '">' +
              v +
              '</button>',
          )
          .join('') +
        '</div>' +
        (visible
          .map(
            (r) =>
              `<button class="reportItem"><span><b>${r.player ? '@' + r.player : 'Guest'}</b><small>${r.reason}</small></span><small>${r.status}<br>${new Date(r.created).toLocaleDateString()}</small></button>`,
          )
          .join('') ||
          '<p>No ' + (closed ? 'closed' : 'open') + ' reports.</p>')
      list.querySelectorAll('.row button').forEach(
        (b, i) =>
          (b.onclick = () => {
            closed = !!i
            draw()
          }),
      )
      list
        .querySelectorAll('.reportItem')
        .forEach((b, i) => (b.onclick = () => detail(visible[i].id)))
    }
    draw()
  } catch (err) {
    list.textContent = err.message
  }
  const back = () => inbox({ modal, request, admin }, closed)
  async function detail(id) {
    modal('Review report', '<div id="review">Loading…</div>')
    const box = dialog.querySelector('#review')
    try {
      const { report: r } = await request('reports', { id })
      if (!box.isConnected || !dialog.open) return
      const player = r.player ? '@' + r.player : 'Guest',
        reporter = r.reporter ? '@' + r.reporter : 'Guest'
      const white = r.color === 'w' ? reporter : player,
        black = r.color === 'b' ? reporter : player
      box.innerHTML = `<button class="back">← All reports</button>
        <strong>${player} · ${r.reason}</strong>
        <p>Reported by ${reporter} · ${new Date(r.created).toLocaleString()}</p><p class="note"></p>
        <small>${r.game} · ${control(r.time)} · ${r.casual ? 'Casual' : 'Rated'} · ${r.result || 'In progress at submission'}</small>
        <div class="reviewBoard"></div>
        <div class="replay"><button aria-label="Start">|‹</button><button aria-label="Previous move">‹</button><span></span><button aria-label="Next move">›</button><button aria-label="End">›|</button></div>
        <p>White · ${white} &nbsp; Black · ${black}</p>
        ${r.player ? '<button class="tile manageReported">Manage ' + player + icon('arrow') + '</button>' : ''}
        <div class="row decisions">${(r.status === 'Open' ? ['Reviewed', 'Dismissed'] : ['Open']).map((s) => '<button class="tile" data-status="' + s + '">' + { Reviewed: 'Mark reviewed', Dismissed: 'Dismiss', Open: 'Reopen' }[s] + '</button>').join('')}</div><p role="alert"></p>`
      box.querySelector('.back').onclick = back
      box.querySelector('.note').textContent = r.note
      if (r.player)
        box.querySelector('.manageReported').onclick = () =>
          admin(r.player, () => detail(id))
      for (const b of box.querySelectorAll('[data-status]'))
        b.onclick = async () => {
          try {
            await request('reports', { id, status: b.dataset.status })
            if (box.isConnected && dialog.open) back()
          } catch (err) {
            box.querySelector('[role=alert]').textContent = err.message
          }
        }
      const chess = new Chess()
      let index = 0
      const controls = box.querySelectorAll('.replay button')
      function replay(n) {
        while (index < n) chess.move(r.moves[index++])
        while (index > n) {
          chess.undo()
          index--
        }
        const last = chess.history({ verbose: true }).at(-1)
        box.querySelector('.reviewBoard').innerHTML = chess
          .board()
          .flat()
          .map((p, i) => {
            const sq = 'abcdefgh'[i % 8] + (8 - Math.floor(i / 8))
            return (
              '<span class="' +
              ([last?.from, last?.to].includes(sq) ? 'marked' : '') +
              '">' +
              (p ? piece(p.color, p.type) : '') +
              '</span>'
            )
          })
          .join('')
        box.querySelector('.replay span').textContent =
          index +
          ' / ' +
          r.moves.length +
          (index ? ' · ' + r.moves[index - 1] : '')
        controls.forEach(
          (b, i) =>
            (b.disabled = i < 2 ? index === 0 : index === r.moves.length),
        )
      }
      controls.forEach(
        (b, i) =>
          (b.onclick = () =>
            replay([0, index - 1, index + 1, r.moves.length][i])),
      )
      replay(r.moves.length)
    } catch (err) {
      box.textContent = err.message
    }
  }
}
