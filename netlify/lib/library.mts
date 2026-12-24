// All the rules about who may read and change the library live here.
export type User = { email?: string; confirmedAt?: string } | null
export type Store = {
  list(): Promise<string[]>
  get(key: string): Promise<any>
  set(key: string, value: unknown): Promise<void>
  remove(key: string): Promise<void>
}

const same = (a = '', b = '') => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Asks Netlify Identity who holds this sign-in cookie. Anything but a clear yes counts as signed out. */
export async function whoIs(req: Request, site: string, ask: typeof fetch = fetch): Promise<User> {
  const token = /(?:^|;\s*)nf_jwt=([^;]+)/.exec(req.headers.get('cookie') ?? '')?.[1]
  if (!token) return null
  try {
    const url = new URL('/.netlify/identity/user', site.replace(/^http:/, 'https:'))
    const r = await ask(url, { headers: { Authorization: 'Bearer ' + decodeURIComponent(token) }, signal: AbortSignal.timeout(5000) })
    if (!r.ok) return null
    const u: any = await r.json()
    return { email: u.email, confirmedAt: u.confirmed_at || undefined }
  } catch { return null }
}

/** Only one confirmed account counts, and with no owner set nobody can edit. */
export const isOwner = (user: User, owner?: string) =>
  !!owner?.trim() && !!user?.confirmedAt && same(user.email, owner)

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })

const text = (v: unknown, max: number) => (typeof v === 'string' && v.length <= max ? v.trim() : null)
const LOOK: Record<string, RegExp> = {
  hair: /^#[0-9a-f]{6}$/i, top: /^#[0-9a-f]{6}$/i, style: /^[A-Za-z -]{1,20}$/, glasses: /^(On|Off)$/,
}

function cleanLink(d: any) {
  const url = text(d?.url, 2000), book = text(d?.book, 40), title = text(d?.title ?? '', 140), note = text(d?.note ?? '', 600)
  if (!url || !book || title === null || note === null) return null
  try { if (new URL(url).protocol !== 'https:') return null } catch { return null }
  return { url, book, title, note, done: d.done === true, added: Number.isFinite(d.added) ? d.added : Date.now() }
}

const cleanLook = (d: any) =>
  Object.fromEntries(Object.entries(LOOK).filter(([k, ok]) => typeof d?.[k] === 'string' && ok.test(d[k])).map(([k]) => [k, d[k]]))

/** Fills a brand new library once from saved JSON: { look, links: [{ id, ...link }] }. Deleted books stay deleted. */
export async function seedOnce(store: Store, seed?: string) {
  if (!seed || (await store.get('seeded'))) return
  let data: any
  try { data = JSON.parse(seed) } catch { return }
  for (const { id, ...rest } of Array.isArray(data.links) ? data.links : []) {
    const link = cleanLink(rest)
    if (link && /^[A-Za-z0-9_-]{1,64}$/.test(id) && !(await store.get('links/' + id))) await store.set('links/' + id, link)
  }
  if (data.look && !(await store.get('look'))) await store.set('look', cleanLook(data.look))
  await store.set('seeded', { at: Date.now() })
}

export async function handle(req: Request, user: User, owner: string | undefined, store: Store): Promise<Response> {
  const mine = isOwner(user, owner)
  const path = new URL(req.url).pathname.replace(/^\/api\/library\/?/, '')

  if (req.method === 'GET' && path === '') {
    const keys = (await store.list()).filter(k => k.startsWith('links/'))
    const links = (await Promise.all(keys.map(async k => ({ id: k.slice(6), ...(await store.get(k)) })))).filter(l => l.url)
    return json({
      owner: mine,
      look: (await store.get('look')) ?? null,
      // visitors never receive private notes or progress
      links: mine ? links : links.map(({ id, url, book, title, added }) => ({ id, url, book, title, added })),
    })
  }

  if (!mine) return json({ error: 'Only the owner can change this library.' }, user ? 403 : 401)

  const id = /^links\/([A-Za-z0-9_-]{1,64})$/.exec(path)?.[1]
  if (req.method === 'DELETE' && id) { await store.remove('links/' + id); return json({ ok: true }) }
  if (req.method === 'PUT' && (id || path === 'look')) {
    const raw = await req.text()
    let data: any
    try { if (raw.length > 8000) throw 0; data = JSON.parse(raw) } catch { return json({ error: 'That could not be read.' }, 400) }
    if (path === 'look') { await store.set('look', cleanLook(data)); return json({ ok: true }) }
    const link = cleanLink(data)
    if (!link) return json({ error: 'That link is not valid.' }, 400)
    await store.set('links/' + id, link)
    return json({ ok: true })
  }
  return json({ error: 'Not found.' }, 404)
}
