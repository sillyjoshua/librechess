import { icon } from './art.js'

const $ = (s) => document.querySelector(s)
const account = $('#account')
const dialog = $('dialog')
export let profile = null
export function badge(role) {
  if (!role) return ''
  const label =
    role === 'Grandmaster'
      ? 'GM'
      : role === 'Developer'
        ? 'Dev'
        : role === 'Owner'
          ? 'Owner'
          : ''
  return (
    '<span class="vvvip" title="Very, Very, Very Important Person · ' +
    role +
    '">' +
    icon('crown') +
    'VVVIP' +
    (label ? '<b>' + label + '</b>' : '') +
    '</span>'
  )
}
async function request(action, data = {}) {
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
    (user?.name || 'Sign in') +
    '</span>' +
    (user?.role ? icon('crown') : '')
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
  function show(view) {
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
    } else if (view === 'role') {
      title = 'Manage VVVIP'
      content =
        username +
        '<p>Choose a badge for an existing account. Only the owner can grant badges.</p><div class="roles">' +
        ['Grandmaster', 'Developer', 'VIP', 'Remove']
          .map(
            (v) =>
              '<button class="tile" name="role" value="' +
              v +
              '">' +
              (v === 'VIP' ? 'VVVIP' : v) +
              '</button>',
          )
          .join('') +
        '</div>'
    } else {
      title = 'Account'
      content =
        '<div class="identity">' +
        profile.name +
        badge(profile.role) +
        '</div>' +
        (profile.role ? '<p>Very, Very, Very Important Person</p>' : '') +
        (profile.role === 'Owner'
          ? '<button type="button" class="tile" data-view="role">' +
            icon('crown') +
            'Manage VVVIP</button>'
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
      if (view === 'role')
        input.role = e.submitter.value === 'Remove' ? null : e.submitter.value
      const alert = form.querySelector('[role=alert]')
      alert.textContent = ''
      form.querySelectorAll('button').forEach((el) => (el.disabled = true))
      try {
        const result = await request(view, input)
        if (view === 'role') {
          alert.textContent =
            result.updated.name +
            (result.updated.role
              ? ' now has VVVIP · ' + result.updated.role
              : ' has no badge.')
          return
        }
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
}
