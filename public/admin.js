import { avatar, icon } from './art.js'

const dialog = document.querySelector('dialog')
const field = (label, name, value, type = 'text', extra = '') =>
  `<label>${label}<input name="${name}" type="${type}" value="${value ?? ''}" ${extra}></label>`
const number = (label, name, n) =>
  field(label, name, n, 'number', 'min="0" max="9999999" required')
const reasons = ['Bot or engine assistance', 'Hacks or game manipulation']

export function playerManager({
  modal,
  request,
  badge,
  manageBadges,
  refresh,
  toast,
}) {
  async function open(name, returnToReport) {
    modal('Manage player', '<p id="adminLoad">Loading player…</p>')
    const loading = dialog.querySelector('#adminLoad')
    try {
      const result = await request('admin', { section: 'view', name })
      if (loading.isConnected && dialog.open) show(result, returnToReport)
    } catch (e) {
      loading.textContent = e.message
    }
  }
  function show(data, returnToReport) {
    const { profile: user, ban, revision } = data
    const { name } = user
    function form(title, section, content, fields, submit = 'Save changes') {
      modal(
        title,
        `<form id="adminEdit"><div class="adminPlayer">${avatar(user.picture !== 'raccoon')}<b>@${name}</b></div>${content}
        <p role="alert"></p><div class="adminActions"><button type="button" class="tile">Back</button><button class="primary ${section === 'moderation' && !ban ? 'danger' : ''}">${submit}</button></div></form>`,
      )
      const f = dialog.querySelector('form')
      f.querySelector('.tile').onclick = () => show(data, returnToReport)
      f.onsubmit = async (e) => {
        e.preventDefault()
        const values = Object.fromEntries(new FormData(f))
        const changes = fields(values)
        const button = f.querySelector('.primary')
        button.disabled = true
        try {
          const result = await request('admin', {
            name,
            section,
            revision,
            fields: changes,
          })
          refresh(result.profile)
          if (f.isConnected && dialog.open) show(result, returnToReport)
          toast('Saved changes for ' + name)
        } catch (err) {
          f.querySelector('[role=alert]').textContent = err.message
        } finally {
          button.disabled = false
        }
      }
      return f
    }
    function info() {
      const f = form(
        'Edit profile',
        'info',
        field(
          'Display name',
          'displayName',
          user.displayName || name,
          'text',
          'maxlength="24" required',
        ) +
          '<label>Bio<textarea name="bio" maxlength="180" rows="3"></textarea></label><div class="adminPair">' +
          ['fox', 'raccoon']
            .map(
              (p) =>
                `<label class="picture"><input required type="radio" name="picture" value="${p}" ${(user.picture || 'fox') === p ? 'checked' : ''}>${avatar(p === 'fox')}${p}</label>`,
            )
            .join('') +
          '</div><p>The login and profile link stay @' +
          name +
          '.</p>',
        (v) => v,
      )
      f.elements.bio.value = user.bio
    }
    function results() {
      const f = form(
        'Rating and results',
        'results',
        '<div class="adminPair">' +
          ['elo', 'wins', 'draws', 'losses']
            .map((k) => number(k, k, user[k]))
            .join('') +
          '</div>' +
          '<p>These corrections only change this player’s record.</p>' +
          user.recent
            .map(
              (
                r,
                i,
              ) => `<fieldset><legend>${new Date(r.date).toLocaleDateString()}</legend>
        <div class="adminPair">${field('Opponent', 'opponent' + i, r.opponent, 'text', 'maxlength="18" required')}${field('Elo change', 'change' + i, r.change, 'number', 'min="-9999" max="9999" required')}</div>
        <label>Result<select name="outcome${i}">${['wins', 'draws', 'losses', 'remove'].map((k, j) => '<option value="' + k + '" ' + (k === r.outcome ? 'selected' : '') + '>' + ['Win', 'Draw', 'Loss', 'Remove entry'][j] + '</option>').join('')}</select></label></fieldset>`,
            )
            .join(''),
        (v) => ({
          elo: +v.elo,
          wins: +v.wins,
          draws: +v.draws,
          losses: +v.losses,
          recent: user.recent
            .map((r, i) => ({
              date: r.date,
              opponent: v['opponent' + i],
              change: +v['change' + i],
              outcome: v['outcome' + i],
            }))
            .filter((r) => r.outcome !== 'remove'),
        }),
      )
      f.elements.elo.max = 9999
    }
    function external(provider) {
      const ext = user.external[provider]
      const types = [
        'bullet',
        'blitz',
        'rapid',
        provider === 'lichess' ? 'classical' : 'daily',
      ]
      form(
        provider === 'lichess' ? 'Lichess ratings' : 'Chess.com ratings',
        'external',
        field('Username', 'handle', ext?.handle, 'text', 'maxlength="50"') +
          '<div class="adminPair">' +
          types
            .map((t) =>
              field(t, t, ext?.values[t], 'number', 'min="1" max="9999"'),
            )
            .join('') +
          '</div><p>Clear the username to remove the link. Manual ratings are labeled on the profile.</p>',
        (v) => ({
          provider,
          handle: v.handle.trim(),
          values: Object.fromEntries(
            types.filter((t) => v[t]).map((t) => [t, +v[t]]),
          ),
        }),
      )
    }
    function moderate() {
      form(
        ban ? 'Lift fair-play ban?' : 'Ban for unfair play?',
        'moderation',
        ban
          ? '<p>' +
              ban.reason +
              ' · ' +
              new Date(ban.date).toLocaleDateString() +
              '</p><p>This player will be able to sign in again.</p>'
          : '<p>Choose the violation you verified. This signs the player out and cancels active games without changing Elo.</p>' +
              reasons
                .map(
                  (reason, i) =>
                    `<label class="picture"><input type="radio" name="reason" value="${i}" required>${reason}</label>`,
                )
                .join(''),
        (v) => ({ reason: ban ? null : reasons[v.reason] }),
        ban ? 'Lift ban' : 'Ban account',
      )
    }
    const actions = [
      ['Edit profile', info],
      ['Badges', () => manageBadges(user)],
      ['Rating and results', results],
      ['Lichess ratings', () => external('lichess')],
      ['Chess.com ratings', () => external('chesscom')],
    ]
    if (user.role !== 'Owner')
      actions.push([ban ? 'Lift ban' : 'Ban for unfair play', moderate])
    if (returnToReport) actions.push(['Back to report', returnToReport])
    modal(
      'Manage player',
      `<div id="adminPanel"><div class="identity">${avatar(user.picture !== 'raccoon')}<strong>${name}</strong>${badge(user)}</div>
      ${ban ? '<p>Account banned · ' + ban.reason + '</p>' : ''}
      ${actions.map(([label], i) => '<button class="tile ' + (actions[i][1] === moderate ? 'moderate' : '') + '">' + label + icon('arrow') + '</button>').join('')}</div>`,
    )
    dialog
      .querySelectorAll('#adminPanel button')
      .forEach((b, i) => (b.onclick = actions[i][1]))
  }
  return open
}
