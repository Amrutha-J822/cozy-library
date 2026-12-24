// Gives the page the same small database interface it has inside Claude, backed by /api/library.
import { getSettings, getUser, handleAuthCallback, acceptInvite, updateUser, login, logout, oauthLogin, requestPasswordRecovery, refreshSession } from '@netlify/identity'

const watch = { links: [], look: [] }
let state = { owner: false, look: null, links: [] }

const snap = (id, data) => ({ id, exists: !!data, data: () => data })
const tell = () => {
  watch.links.forEach(f => f({ docs: state.links.map(({ id, ...d }) => snap(id, d)), metadata: {} }))
  watch.look.forEach(f => f(snap('look', state.look)))
}
async function load() {
  const r = await fetch('/api/library')
  if (!r.ok) throw new Error('load failed')
  state = await r.json(); db.owner = state.owner; tell()
}
async function send(path, method, data) {
  const url = '/api/library/' + (path === 'settings/look' ? 'look' : path)
  const go = () => fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: data && JSON.stringify(data) })
  let r = await go()
  if (r.status === 401) { await refreshSession().catch(() => {}); r = await go() } // the sign-in may have aged out
  if (!r.ok) throw new Error('save failed')
  await load()
}
const db = {
  owner: false,
  collection: () => ({ onSnapshot(f) { watch.links.push(f); f({ docs: state.links.map(({ id, ...d }) => snap(id, d)), metadata: {} }) } }),
  doc: path => ({
    set: d => send(path, 'PUT', d),
    delete: () => send(path, 'DELETE'),
    onSnapshot(f) { watch.look.push(f); f(snap('look', state.look)) },
  }),
}

let token = null
window.libraryStore = {
  /** Opens the library. `step` is 'password' when an invite or reset link needs a new password. */
  async open() {
    let step = null
    try {
      const r = await handleAuthCallback()
      if (r?.type === 'invite') { token = r.token; step = 'password' }
      if (r?.type === 'recovery') step = 'password'
    } catch { step = 'expired' }
    await getUser().then(u => u && refreshSession()).catch(() => {})
    await load()
    return { db, step }
  },
  google: async () => { try { return !!(await getSettings()).providers.google } catch { return false } },
  withGoogle: () => oauthLogin('google'),
  async signIn(email, password) { await login(email, password); await load(); return state.owner },
  async setPassword(password) { token ? await acceptInvite(token, password) : await updateUser({ password }); token = null; await load(); return state.owner },
  reset: email => requestPasswordRecovery(email),
  async signOut() { await logout(); await load() },
  signedIn: async () => !!(await getUser()),
}
