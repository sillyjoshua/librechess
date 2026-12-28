import { icon, avatar } from './art.js'
import { playerManager } from './admin.js'
import { inbox } from './reports.js'
export const signed = (n) => (n > 0 ? '+' + n : String(n))
const sources = {
  lichess: ['Lichess', 'https://lichess.org/@/'],
  chesscom: ['Chess.com', 'https://www.chess.com/member/'],
}

const $ = (s) => document.querySelector(s)
const account = $('#account')
const dialog = $('dialog')
export let profile = null
const labels = {
  Owner: 'Owner',
  Admin: 'Admin',
  Mod: 'Mod',
  Grandmaster: 'GM',
  LibreMaster: 'LIM',
  Developer: 'Dev',
  VVVIP: 'VVVIP',
}
function tag(name) {
  const title = name === 'VVVIP' ? 'Very, Very, Very Important Person' : name
  return (
    '<span class="award ' +
    name.toLowerCase() +
    '" title="' +
    title +
    '">' +
    (name === 'VVVIP' ? icon('crown') : '') +
    labels[name] +
    '</span>'
  )
}
export function badge(user) {
  if (!user) return ''
  const badges = user.badges ?? (user.role ? [user.role, 'VVVIP'] : [])
  const tags = Object.keys(labels).filter((name) =>
    ['Owner', 'Admin', 'Mod'].includes(name)
      ? user.role === name
      : badges.includes(name),
  )
  return tags.length
    ? '<span class="awards">' + tags.map(tag).join('') + '</span>'
    : ''
}
export async function request(action, data = {}) {
  const res = await fetch('/api/account', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...data }),
  })
  if (!res.headers.get('content-type')?.includes('application/json'))
    throw new Error('Account service unavailable. Try again later.')
  const result = await res.json()
  if (!res.ok) throw new Error(result.problem || 'Please retry.')
  return result
}
function display(user) {
  profile = user
  account.innerHTML =
    icon('account') +
    '<span>' +
    (user?.displayName || user?.name || 'Sign in') +
    '</span>' +
    (user?.badges?.includes('VVVIP') ? icon('crown') : '')
  account.title = user?.name || 'Sign in'
}
const username =
  '<label>Username<input name="name" autocomplete="username" required minlength="3" maxlength="18" pattern="[a-zA-Z0-9_]{3,18}" autocapitalize="none" spellcheck="false"></label>'
function password(label, name, auto) {
  return (
    '<label>' +
    label +
    '<input type="password" name="' +
    name +
    '" autocomplete="' +
    auto +
    '" required minlength="15" maxlength="128" placeholder="At least 15 characters"></label>'
  )
}
export function initProfile(modal, toast, changed) {
  let revision = 0
  const admin = playerManager({
    modal,
    request,
    badge,
    manageBadges: manage,
    toast,
    refresh(user) {
      if (profile?.name === user.name) {
        display(user)
        changed(false)
      }
    },
  })
  async function openPlayer(name) {
    modal('Player profile', '<p id="loadingProfile">Loading profile…</p>')
    const loading = $('#loadingProfile')
    try {
      const result = await request('profile', { name })
      if (loading.isConnected && dialog.open) render(result.profile)
    } catch (e) {
      loading.textContent = e.message
    }
  }
  function render(user) {
    const mine = user.name === profile?.name
    if (mine) profile.elo = user.elo
    const total = user.wins + user.draws + user.losses
    const stats = [
      ['Elo', user.elo],
      ['Wins', user.wins],
      ['Draws', user.draws],
      ['Losses', user.losses],
    ]
    const ratings = Object.entries(sources)
      .map(([provider, [title, url]]) => {
        const data = user.external[provider]
        if (!data && !mine) return ''
        return `<section class="provider">
        <div class="providerTitle"><strong>${title}</strong>${data ? '<a target="_blank" rel="noopener noreferrer" href="' + url + data.handle + '">@' + data.handle + ' ↗</a>' : ''}</div>
        ${
          data
            ? '<div class="externalNumbers">' +
              Object.entries(data.values)
                .map(
                  ([type, elo]) =>
                    '<span>' + type + ' <b>' + elo + '</b></span>',
                )
                .join('') +
              '</div><small>' +
              (data.edited
                ? 'Edited by staff · '
                : data.browser
                  ? 'Unverified browser import · '
                  : 'Updated ') +
              new Date(data.date).toLocaleDateString() +
              '</small>'
            : ''
        }
        ${mine ? '<form data-provider="' + provider + '"><input required aria-label="' + title + ' username" placeholder="' + title + ' username" maxlength="50" value="' + (data?.handle || '') + '"><button class="tile">' + (data ? 'Refresh' : 'Import') + '</button>' + (data ? '<button type="button" title="Remove ' + title + '" aria-label="Remove ' + title + '">' + icon('close') + '</button>' : '') + '</form>' : ''}
      </section>`
      })
      .join('')
    modal(
      'Player profile',
      `<div id="playerProfile">
      <div class="identity">${avatar(user.picture !== 'raccoon')}<strong>${user.displayName || user.name}</strong>${badge(user)}</div>
      ${user.displayName && user.displayName !== user.name ? '<small>@' + user.name + '</small>' : ''}
      ${profile?.role ? '<button class="tile" id="managePlayer">Manage player</button>' : ''}
      <p id="biography"></p>
      ${mine ? '<form id="editBio" hidden><input maxlength="180" aria-label="Bio" placeholder="Write a short public bio"><button class="tile">Save</button></form>' : ''}
      <div class="profileTools">${mine ? '<button id="bioToggle">Edit bio</button>' : ''}<button id="shareProfile">${icon('link')}Copy link</button></div>
      <h3>LibreChess <small>${total} rated ${total === 1 ? 'game' : 'games'}</small></h3>
      <div class="scoreGrid">${stats.map(([k, n]) => '<div><strong>' + n + '</strong>' + k + '</div>').join('')}</div>
      ${ratings ? '<h3>External ratings</h3><p>Public stats from unverified usernames. These don’t affect LibreChess Elo.</p>' + ratings : ''}
      <p role="alert"></p>
      ${total ? '<h3>Recent games</h3>' + user.recent.map((r) => '<button class="recent" data-player="' + r.opponent + '"><span>' + { wins: 'Won', draws: 'Drew', losses: 'Lost' }[r.outcome] + ' vs ' + r.opponent + '</span><b>' + signed(r.change) + '</b></button>').join('') : ''}
    </div>`,
    )
    $('#biography').textContent = user.bio
    if ($('#managePlayer')) $('#managePlayer').onclick = () => admin(user.name)
    $('#shareProfile').onclick = async (e) => {
      const link = location.origin + '/?player=' + encodeURIComponent(user.name)
      try {
        await navigator.clipboard.writeText(link)
        e.target.closest('button').textContent = 'Copied'
      } catch {
        $('#playerProfile [role=alert]').textContent = link
      }
    }
    if (!mine) return
    const container = $('#playerProfile')
    async function save(action, params) {
      const alert = container.querySelector('[role=alert]')
      alert.textContent = 'Saving…'
      container
        .querySelectorAll('button,input')
        .forEach((b) => (b.disabled = true))
      try {
        if (
          action === 'import' &&
          params.provider === 'lichess' &&
          /^[a-zA-Z0-9_-]{1,50}$/.test(params.handle)
        ) {
          // Keep separate visitors off a shared hosting provider's request quota.
          const response = await fetch(
            'https://lichess.org/api/user/' + params.handle,
            {
              headers: { accept: 'application/json' },
              credentials: 'omit',
              referrerPolicy: 'no-referrer',
              signal: AbortSignal.timeout(8000),
            },
          ).catch(() => null)
          if (response?.status === 429)
            throw new Error('Lichess is busy. Retry in a minute.')
          if (response?.status === 404)
            throw new Error('Player not found. Check the username.')
          if (response?.ok) {
            const { perfs } = await response.json()
            params.browserRatings = {}
            for (const type of ['bullet', 'blitz', 'rapid', 'classical']) {
              if (perfs?.[type]?.games > 0)
                params.browserRatings[type] = perfs[type].rating
            }
          }
        }
        const result = await request(action, params)
        if (container.isConnected && dialog.open) render(result.profile)
      } catch (e) {
        alert.textContent = e.message
        container
          .querySelectorAll('button,input')
          .forEach((b) => (b.disabled = false))
      }
    }
    $('#bioToggle').onclick = () => {
      $('#editBio').hidden = !$('#editBio').hidden
      $('#editBio input').value = user.bio
      $('#editBio input').focus()
    }
    $('#editBio').onsubmit = (e) => {
      e.preventDefault()
      save('bio', { bio: $('#editBio input').value })
    }
    container.querySelectorAll('[data-provider]').forEach((form) => {
      const provider = form.dataset.provider
      form.onsubmit = (e) => {
        e.preventDefault()
        save('import', {
          provider,
          handle: form.querySelector('input').value.trim(),
        })
      }
      const remove = form.querySelector('[type=button]')
      if (remove) remove.onclick = () => save('unlink', { provider })
    })
  }
  document.addEventListener('click', (e) => {
    const player = e.target.closest('[data-player]')
    if (player) openPlayer(player.dataset.player)
  })
  function manage(target) {
    const choices = Object.keys(labels).filter(
      (name) => !['Owner', 'Mod', 'Admin'].includes(name),
    )
    modal(
      'Manage badges',
      '<form id="auth"><div class="identity">' +
        target.name +
        (target.role === 'Owner' ? tag('Owner') : '') +
        '</div><p>Select any combination.</p>' +
        choices
          .map(
            (name) =>
              '<label class="awardOption">' +
              tag(name) +
              '<span>' +
              {
                Grandmaster: 'Grandmaster',
                LibreMaster: 'LibreMaster',
                Developer: 'Developer',
                VVVIP: 'Special recognition',
              }[name] +
              '</span><input type="checkbox" value="' +
              name +
              '" name="badges" ' +
              (target.badges.includes(name) ? 'checked' : '') +
              '></label>',
          )
          .join('') +
        '<button class="primary">Save badges</button><button type="button" class="join">Find another player</button><p role="alert"></p></form>',
    )
    const form = $('#auth')
    form.querySelector('.join').onclick = () => show('lookup')
    form.onsubmit = async (e) => {
      e.preventDefault()
      const badges = new FormData(form).getAll('badges')
      const submit = form.querySelector('.primary')
      submit.disabled = true
      try {
        const { updated } = await request('badges', {
          name: target.name,
          badges,
        })
        if (updated.name === profile.name) {
          display({ ...profile, ...updated })
          changed(false)
        }
        if (form.isConnected) {
          dialog.close()
          toast('Badges saved for ' + target.name)
        }
      } catch (err) {
        form.querySelector('[role=alert]').textContent = err.message
      } finally {
        submit.disabled = false
      }
    }
  }
  function directory() {
    modal(
      'Manage players',
      '<div id="directory"><input type="search" placeholder="Search usernames" aria-label="Search usernames" autocomplete="off"><div class="userList"></div><button class="join" hidden>Load more</button></div>',
    )
    const input = $('#directory input'),
      list = $('.userList'),
      more = $('#directory button')
    let cursor,
      timer,
      version = 0
    async function load(append = false) {
      const seq = ++version
      more.hidden = true
      if (!append) list.textContent = 'Loading players…'
      try {
        const result = await request('directory', {
          prefix: input.value.trim(),
          cursor: append ? cursor : null,
        })
        if (seq !== version) return
        if (!append)
          list.textContent = result.names.length ? '' : 'No matching players'
        for (const name of result.names) {
          const b = document.createElement('button')
          b.className = 'tile'
          b.innerHTML = icon('account') + name + icon('arrow')
          b.onclick = () => admin(name, directory, 'Player list')
          list.append(b)
        }
        cursor = result.cursor
        more.hidden = !cursor
      } catch (e) {
        if (seq === version) list.textContent = e.message
      }
    }
    input.oninput = () => {
      version++
      clearTimeout(timer)
      timer = setTimeout(load, 250)
    }
    more.onclick = () => load(true)
    load()
  }
  function show(view) {
    if (view === 'lookup') return directory()
    if (view === 'reports') return inbox({ modal, request, admin })
    const signup = view === 'signup',
      login = view === 'login'
    let title, content
    if (login || signup) {
      title = signup ? 'Create account' : 'Sign in'
      content =
        username +
        password(
          'Password',
          'password',
          signup ? 'new-password' : 'current-password',
        ) +
        (signup
          ? '<p>Save your password. There’s no email recovery.</p>'
          : '') +
        '<button class="primary">' +
        title +
        '</button><button type="button" class="join" data-view="' +
        (login ? 'signup' : 'login') +
        '">' +
        (login ? 'Create an account' : 'Already registered? Sign in') +
        '</button>'
    } else if (view === 'password') {
      title = 'Change password'
      content =
        password('Current password', 'current', 'current-password') +
        password('New password', 'password', 'new-password') +
        '<button class="primary">Save password</button>'
    } else {
      title = 'Account'
      content =
        '<div class="identity">' +
        profile.name +
        badge(profile) +
        '</div>' +
        (profile.lock ? '<p>' + profile.lock + '</p>' : '') +
        (profile.badges.includes('VVVIP')
          ? '<p>Very, Very, Very Important Person</p>'
          : '') +
        '<button type="button" class="tile" data-player="' +
        profile.name +
        '">' +
        icon('account') +
        'My profile · ' +
        profile.elo +
        '</button>' +
        (profile.role
          ? '<button type="button" class="tile" data-view="lookup">' +
            icon('crown') +
            'Manage players</button>'
          : '') +
        (['Owner', 'Admin'].includes(profile.role)
          ? '<button type="button" class="tile" data-view="reports">' +
            icon('flag') +
            'Fair-play reports</button>'
          : '') +
        '<button type="button" class="tile" data-view="password">Change password</button><button class="primary">Sign out</button>'
    }
    modal(title, '<form id="auth">' + content + '<p role="alert"></p></form>')
    const form = $('#auth')
    form
      .querySelectorAll('[data-view]')
      .forEach((el) => (el.onclick = () => show(el.dataset.view)))
    form.onsubmit = async (e) => {
      e.preventDefault()
      const input = Object.fromEntries(new FormData(form))

      const alert = form.querySelector('[role=alert]')
      alert.textContent = ''
      form.querySelectorAll('button').forEach((el) => (el.disabled = true))
      try {
        const result = await request(view, input)
        revision++
        display(result.profile)
        changed()
        if (form.isConnected) dialog.close()
        toast(
          view === 'password'
            ? 'Password changed'
            : profile
              ? 'Signed in as ' + profile.name
              : 'Signed out',
        )
      } catch (err) {
        alert.textContent = err.message
      } finally {
        form.querySelectorAll('button').forEach((el) => (el.disabled = false))
      }
    }
  }
  display(null)
  account.onclick = () => show(profile ? 'logout' : 'login')
  request('me')
    .then(({ profile: user }) => {
      if (!revision && user) {
        display(user)
        changed(false)
      }
    })
    .catch(() => {})
    .finally(() => {
      const params = new URLSearchParams(location.search)
      if (params.has('player') && !params.has('game') && !dialog.open)
        openPlayer(params.get('player'))
    })
}
