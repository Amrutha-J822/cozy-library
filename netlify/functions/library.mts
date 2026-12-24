import type { Config, Context } from '@netlify/functions'
import { getStore } from '@netlify/blobs'
import { verifyRequestOrigin } from '@netlify/identity'
import { handle, seedOnce, whoIs, type Store } from '../lib/library.mts'

export default async (req: Request, context: Context) => {
  if (req.method !== 'GET') {
    try { verifyRequestOrigin(req) } catch { return new Response('Forbidden', { status: 403 }) }
  }
  const blobs = getStore({ name: 'library', consistency: 'strong' })
  const store: Store = {
    list: async () => (await blobs.list()).blobs.map(b => b.key),
    get: key => blobs.get(key, { type: 'json' }),
    set: async (key, value) => { await blobs.setJSON(key, value) },
    remove: async key => { await blobs.delete(key) },
  }
  if (req.method === 'GET') await seedOnce(store, Netlify.env.get('LIBRARY_SEED'))
  return handle(req, await whoIs(req, context.site.url ?? req.url), Netlify.env.get('OWNER_EMAIL'), store)
}

export const config: Config = { path: ['/api/library', '/api/library/*'], method: ['GET', 'PUT', 'DELETE'] }
