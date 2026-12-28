// Vercel build only. Use the same events as the self-hosted Socket.IO client.
window.io = function () {
  const listeners = {}
  const notify = (event, value) => listeners[event]?.(value)
  let seat,
    version,
    timer,
    generation = 0,
    busy = false
  const client = {
    connected: true,
    on(event, fn) {
      listeners[event] = fn
    },
    emit(event, a, b, casual) {
      if (event === 'cancel') {
        const old = seat
        generation++
        clearTimeout(timer)
        seat = version = null
        if (old) request({ event, ...old }).catch(() => {})
        return
      }
      if (busy && event !== 'join') return
      const fields =
        event === 'join'
          ? { id: a, key: b }
          : event === 'create'
            ? { time: a, side: b, casual }
            : { ...seat, move: a }
      send({ event, ...fields })
    },
  }
  async function request(body) {
    const res = await fetch('/api/game', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(12000),
    })
    if (!res.ok) throw new Error('Temporary connection failure')
    return res.json()
  }
  async function send(body) {
    clearTimeout(timer)
    const current = ++generation
    if (body.event !== 'poll') busy = true
    try {
      const reply = await request(body)
      if (current !== generation) return
      busy = false
      if (!client.connected) {
        client.connected = true
        if (seat) {
          notify('connect')
          return
        }
      }
      if (reply.problem) {
        notify('problem', reply.problem)
        return
      }
      if (reply.seat) {
        seat = reply.seat
        notify('seat', seat)
      }
      const s = reply.state
      const next = [s.running, s.moves.length, s.result].join('/')
      if (body.event !== 'poll' || next !== version) notify('state', s)
      version = next
      if (!s.result && seat) {
        const turn = s.moves.length % 2 ? 'b' : 'w'
        const delay = !s.running
          ? 2500
          : turn === seat.color
            ? Math.min(8000, s.ms[turn] + 150)
            : 1250
        timer = setTimeout(() => send({ event: 'poll', ...seat }), delay)
      }
    } catch {
      if (current !== generation) return
      busy = false
      if (!seat) {
        notify('problem', 'Could not reach the game server. Please retry.')
        return
      }
      client.connected = false
      notify('disconnect')
      timer = setTimeout(() => send({ event: 'poll', ...seat }), 3000)
    }
  }
  setTimeout(() => notify('connect'), 0)
  return client
}
