import test from 'node:test'
import assert from 'node:assert/strict'
import { handle, seedOnce, whoIs, isOwner, type Store, type User } from '../netlify/lib/library.mts'

const OWNER = 'owner@example.com'
const owner: User = { email: 'Owner@Example.com', confirmedAt: '2026-01-01' }
const link = { url: 'https://docs.python.org/', book: 'Python', title: 'Docs', note: 'private note', done: true, added: 1 }

function setup() {
  const m = new Map<string, any>([['links/a', link]])
  const store: Store = { list: async () => [...m.keys()], get: async k => m.get(k) ?? null, set: async (k, v) => { m.set(k, v) }, remove: async k => { m.delete(k) } }
  const call = (method: string, path: string, user: User, body?: unknown, o: string | undefined = OWNER) =>
    handle(new Request('https://x.test/api/library' + path, { method, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }), user, o, store)
  return { m, call, store }
}

const strangers: [string, User, string | undefined][] = [
  ['a visitor', null, OWNER],
  ['someone else signed in', { email: 'other@example.com', confirmedAt: '2026-01-01' }, OWNER],
  ['the owner email, never confirmed', { email: OWNER }, OWNER],
  ['a lookalike email', { email: 'owner@example.com.evil.com', confirmedAt: '2026-01-01' }, OWNER],
  ['the owner when no owner is set', owner, ''],
]
for (const [who, user, o] of strangers) test(`${who} cannot add, edit, delete or restyle`, async () => {
  const { m, call } = setup(), before = JSON.stringify([...m])
  for (const [method, path, body] of [['PUT', '/links/b', link], ['PUT', '/links/a', link], ['DELETE', '/links/a', undefined], ['PUT', '/look', { hair: '#000000' }]] as const)
    assert.ok([401, 403].includes((await call(method, path, user, body, o)).status))
  assert.equal(JSON.stringify([...m]), before)
})

test('visitors never receive notes or progress', async () => {
  const body = await (await setup().call('GET', '', null)).json()
  assert.equal(body.owner, false)
  assert.deepEqual(Object.keys(body.links[0]).sort(), ['added', 'book', 'id', 'title', 'url'])
})

test('the owner can read everything, add, edit and delete', async () => {
  const { m, call } = setup()
  assert.equal((await (await call('GET', '', owner)).json()).links[0].note, 'private note')
  assert.equal((await call('PUT', '/links/b', owner, link)).status, 200)
  assert.equal((await call('DELETE', '/links/a', owner)).status, 200)
  assert.deepEqual([...m.keys()], ['links/b'])
})

test('bad data is refused even from the owner', async () => {
  const { m, call } = setup()
  for (const bad of [{ ...link, url: 'javascript:alert(1)' }, { ...link, url: 'http://x.dev' }, { ...link, book: '' }, { ...link, note: 'x'.repeat(601) }, 'not json', 'x'.repeat(9000)])
    assert.equal((await call('PUT', '/links/b', owner, bad)).status, 400)
  for (const p of ['/links/../look', '/links/a%2Fb', '/links/', '/other']) assert.equal((await call('PUT', p, owner, link)).status === 200 && m.has('links/b'), false)
  assert.equal(m.has('links/b'), false)
})

test('a new library fills once, and deleted books stay deleted', async () => {
  const { m, store, call } = setup()
  const seed = JSON.stringify({ look: { hair: '#1b1315', skin: '#ffffff' }, links: [{ id: 's1', ...link }, { id: 'bad', ...link, url: 'javascript:1' }] })
  await seedOnce(store, seed)
  assert.ok(m.has('links/s1') && !m.has('links/bad'))
  assert.deepEqual(m.get('look'), { hair: '#1b1315' })
  await call('DELETE', '/links/s1', owner)
  await seedOnce(store, seed)
  assert.equal(m.has('links/s1'), false)
})

test('the sign-in cookie is checked with Netlify Identity itself', async () => {
  const seen: any[] = []
  const identity = (async (url: URL, init: any) => {
    seen.push([String(url), init.headers.Authorization])
    return init.headers.Authorization === 'Bearer good.token' ? Response.json({ email: OWNER, confirmed_at: '2026-01-01' }) : new Response('', { status: 401 })
  }) as unknown as typeof fetch
  const ask = (cookie?: string) => whoIs(new Request('https://x.test/api/library', cookie ? { headers: { cookie } } : {}), 'http://site.test', identity)
  assert.equal(isOwner(await ask('a=1; nf_jwt=good.token; b=2'), OWNER), true)
  assert.deepEqual(seen[0], ['https://site.test/.netlify/identity/user', 'Bearer good.token'])
  assert.equal(await ask('nf_jwt=forged'), null)
  assert.equal(await ask('xnf_jwt=good.token'), null)
  assert.equal(await ask(), null)
  assert.equal(await whoIs(new Request('https://x.test', { headers: { cookie: 'nf_jwt=good.token' } }), 'http://site.test', (async () => { throw new Error('down') }) as any), null)
})
