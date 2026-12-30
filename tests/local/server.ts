/** Servidor de pruebas: la imitación de Supabase sobre un PostgreSQL 16 o posterior. */
import { createServer } from 'node:http';
import pg from 'pg';
import { createMiniSupabase, type Database } from '../../src/services/demo/miniSupabase.ts';

export function connect(connectionString: string) {
  const pool = new pg.Pool({ connectionString, max: 30 });
  const db: Database = {
    async transaction(run) {
      const client = await pool.connect();
      try {
        await client.query('begin');
        const result = await run(async (sql, params) => (await client.query(sql, params)).rows);
        await client.query('commit');
        return result;
      } catch (e) {
        await client.query('rollback');
        throw e;
      } finally {
        client.release();
      }
    },
  };
  return { pool, api: createMiniSupabase(db) };
}

const url = process.env.TEST_DATABASE_URL;
if (process.argv[1]?.endsWith('server.ts') && url) {
  const { api } = connect(url);
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*, authorization, apikey, content-type, prefer, accept-profile, content-profile, x-client-info, x-upsert, cache-control, x-supabase-api-version',
    'access-control-allow-methods': '*',
  };
  createServer((req, res) => {
    if (req.method === 'OPTIONS') return void res.writeHead(204, cors).end();
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', async () => {
      const request = new Request(`http://localhost${req.url}`, {
        method: req.method,
        headers: Object.entries(req.headers).flatMap(([k, v]) => (typeof v === 'string' ? [[k, v] as [string, string]] : [])),
        body: chunks.length ? Buffer.concat(chunks) : undefined,
      });
      const response = await api.handle(request);
      res.writeHead(response.status, { ...cors, 'content-type': response.headers.get('content-type') ?? 'application/json' });
      res.end(Buffer.from(await response.arrayBuffer()));
    });
  }).listen(54321, () => console.log('Pruebas en http://localhost:54321'));
}
