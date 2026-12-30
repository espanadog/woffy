/**
 * Imitación mínima de la API de Supabase (Auth, REST y Storage) sobre un PostgreSQL real.
 * Se usa en las pruebas automáticas y en la demostración. NUNCA en producción:
 * no comprueba correos, no limita intentos y sus sesiones viven en memoria.
 *
 * Los permisos no se imitan: cada petición corre con el rol `anon` o `authenticated`,
 * así que decide el RLS de las migraciones reales.
 */
export type Query = (sql: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;

export interface Database {
  /** Ejecuta en una transacción, con permisos de administrador al empezar. */
  transaction<T>(run: (query: Query) => Promise<T>): Promise<T>;
}

interface StoredFile {
  body: Blob;
  type: string;
}

const json = (body: unknown, status = 200) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status: body === undefined ? 204 : status,
    headers: { 'content-type': 'application/json' },
  });

const ident = (name: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`Identificador no válido: ${name}`);
  return `"${name}"`;
};

const base64url = (text: string) =>
  btoa(text).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');

async function hashPassword(password: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`woffy:${password}`));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function createMiniSupabase(db: Database) {
  const sessions = new Map<string, string>();
  const refreshTokens = new Map<string, string>();
  const files = new Map<string, StoredFile>();

  const userJson = (u: Record<string, unknown>) => ({
    id: u.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: u.email,
    user_metadata: u.raw_user_meta_data ?? {},
    app_metadata: {},
    created_at: u.created_at,
  });

  function openSession(user: Record<string, unknown>) {
    const expires = Math.floor(Date.now() / 1000) + 3600;
    const token = [
      base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' })),
      base64url(JSON.stringify({ sub: user.id, role: 'authenticated', exp: expires, jti: crypto.randomUUID() })),
      base64url(crypto.randomUUID()),
    ].join('.');
    const refresh = crypto.randomUUID();
    sessions.set(token, String(user.id));
    refreshTokens.set(refresh, String(user.id));
    return {
      access_token: token,
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: expires,
      refresh_token: refresh,
      user: userJson(user),
    };
  }

  const currentUser = (req: Request) =>
    sessions.get((req.headers.get('authorization') ?? '').replace(/^Bearer /i, '')) ?? null;

  /** Transacción con la identidad de quien llama, igual que hace PostgREST. */
  const asCaller = <T>(userId: string | null, run: (query: Query) => Promise<T>) =>
    db.transaction(async (query) => {
      await query(`select set_config('request.jwt.claims', $1, true)`, [userId ? JSON.stringify({ sub: userId }) : '']);
      await query(`set local role ${userId ? 'authenticated' : 'anon'}`);
      return run(query);
    });

  async function auth(req: Request, path: string, url: URL) {
    type Body = { email?: string; password?: string; data?: object; refresh_token?: string };
    const body: Body = req.method === 'GET' ? {} : await req.json().catch(() => ({}));
    const byId = (id: string) =>
      db.transaction((q) => q('select * from auth.users where id = $1', [id])).then((rows) => rows[0]);

    if (path === 'signup') {
      const { email = '', password = '', data } = body;
      const hash = await hashPassword(password);
      try {
        const [user] = await db.transaction((q) =>
          q('insert into auth.users (email, encrypted_password, raw_user_meta_data) values (lower($1), $2, $3::jsonb) returning *', [
            email,
            hash,
            JSON.stringify(data ?? {}),
          ]),
        );
        return json(openSession(user!));
      } catch (e) {
        if ((e as { code?: string }).code === '23505')
          return json({ code: 422, error_code: 'user_already_exists', msg: 'User already registered' }, 422);
        throw e;
      }
    }
    if (path === 'token') {
      const { email, password, refresh_token: refresh } = body;
      if (url.searchParams.get('grant_type') === 'refresh_token') {
        const id = refreshTokens.get(refresh ?? '');
        const user = id && (await byId(id));
        return user
          ? json(openSession(user))
          : json({ code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' }, 400);
      }
      const hash = await hashPassword(password ?? '');
      const [user] = await db.transaction((q) =>
        q('select * from auth.users where email = lower($1) and encrypted_password = $2', [email, hash]),
      );
      return user
        ? json(openSession(user))
        : json({ code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400);
    }
    if (path === 'recover') return json({});
    if (path === 'logout') {
      sessions.delete((req.headers.get('authorization') ?? '').replace(/^Bearer /i, ''));
      return json(undefined);
    }
    if (path === 'user') {
      const id = currentUser(req);
      if (!id) return json({ code: 401, error_code: 'no_authorization', msg: 'No session' }, 401);
      if (req.method === 'PUT' && body.password) {
        const hash = await hashPassword(body.password);
        await db.transaction((q) => q('update auth.users set encrypted_password = $2 where id = $1', [id, hash]));
      }
      return json(userJson((await byId(id))!));
    }
    return json({ msg: 'No disponible en pruebas' }, 404);
  }

  async function rest(req: Request, path: string, url: URL) {
    const user = currentUser(req);
    const single = (req.headers.get('accept') ?? '').includes('vnd.pgrst.object');
    const wantsRows = req.method === 'GET' || (req.headers.get('prefer') ?? '').includes('return=representation');
    const body = ['POST', 'PATCH'].includes(req.method)
      ? ((await req.json().catch(() => ({}))) as Record<string, unknown>)
      : {};

    if (path.startsWith('rpc/')) {
      const names = Object.keys(body);
      const args = names.map((n, i) => `${ident(n)} => $${i + 1}`).join(', ');
      const values = names.map((n) => {
        const v = body[n];
        return typeof v === 'object' && v !== null ? JSON.stringify(v) : v;
      });
      const rows = await asCaller(user, (q) => q(`select to_jsonb(public.${ident(path.slice(4))}(${args})) as result`, values));
      const result = rows[0]?.result;
      return result === null || result === '' ? json(null) : json(result);
    }

    const table = `public.${ident(path)}`;
    const params: unknown[] = [];
    const where: string[] = [];
    let order = '';
    let columns = '*';
    for (const [key, value] of url.searchParams) {
      if (key === 'select') {
        // Admite "*, tabla(*)": filas relacionadas por <tabla sin s>_id, como hace PostgREST.
        columns = value
          .split(',')
          .map((c) => {
            const embed = c.trim().match(/^([a-z_]+)\(\*\)$/)?.[1];
            if (embed)
              return `(select coalesce(jsonb_agg(to_jsonb(e)), '[]'::jsonb) from public.${ident(embed)} e where e.${ident(`${path.replace(/s$/, '')}_id`)} = ${table}.id) as ${ident(embed)}`;
            return c.trim() === '*' ? `${table}.*` : ident(c.trim());
          })
          .join(', ');
      }
      else if (key === 'order') {
        order = ` order by ${value.split(',').map((o) => `${ident(o.split('.')[0]!)}${o.includes('.desc') ? ' desc' : ''}`).join(', ')}`;
      } else if (key === 'columns' || key === 'limit') continue;
      else if (value.startsWith('eq.')) {
        params.push(value.slice(3));
        where.push(`${ident(key)} = $${params.length}`);
      } else return json({ message: `Filtro no admitido en pruebas: ${key}=${value}` }, 400);
    }
    const filter = where.length ? ` where ${where.join(' and ')}` : '';
    const returning = wantsRows ? ` returning ${columns}` : '';
    let sql = '';

    if (req.method === 'GET') sql = `select ${columns} from ${table}${filter}${order}`;
    else if (req.method === 'DELETE') sql = `delete from ${table}${filter}${returning}`;
    else {
      const record = Array.isArray(body) ? body[0] : body;
      const names = Object.keys(record).map(ident).join(', ');
      params.push(JSON.stringify(record));
      const source = `(select ${names} from jsonb_populate_record(null::${table}, $${params.length}::jsonb))`;
      sql =
        req.method === 'POST'
          ? `insert into ${table} (${names}) ${source}${returning}`
          : `update ${table} set (${names}) = ${source}${filter}${returning}`;
    }
    // PostgreSQL genera el JSON, como en PostgREST: así las fechas no cambian de zona horaria.
    if (wantsRows) sql = `with result as (${sql}) select coalesce(jsonb_agg(to_jsonb(result)), '[]'::jsonb) as rows from result`;
    const output = await asCaller(user, (q) => q(sql, params));
    if (!wantsRows) return json(undefined);
    const rows = output[0]?.rows as unknown[];
    if (!single) return json(rows, req.method === 'POST' ? 201 : 200);
    return rows.length === 1
      ? json(rows[0])
      : json({ code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' }, 406);
  }

  async function storage(req: Request, path: string) {
    const user = currentUser(req);
    const signed = path.match(/^object\/sign\/([^/]+)$/);
    if (signed && req.method === 'POST') {
      const { paths } = (await req.json()) as { paths: string[] };
      const visible = await asCaller(user, (q) => q('select name from storage.objects where bucket_id = $1', [signed[1]]));
      const names = new Set(visible.map((r) => r.name));
      return json(
        paths.map((p) =>
          names.has(p)
            ? { path: p, signedURL: `/object/public/${signed[1]}/${p}`, error: null }
            : { path: p, signedURL: null, error: 'Not found' },
        ),
      );
    }
    const [, bucket = '', name = ''] = path.match(/^object\/(?:public\/)?([^/]+)\/?(.*)$/) ?? [];
    if (req.method === 'GET') {
      const file = files.get(`${bucket}/${name}`);
      return file ? new Response(file.body, { headers: { 'content-type': file.type } }) : json({ message: 'Not found' }, 404);
    }
    if (req.method === 'DELETE') {
      const { prefixes } = (await req.json()) as { prefixes: string[] };
      for (const p of prefixes) {
        const gone = await asCaller(user, (q) =>
          q('delete from storage.objects where bucket_id = $1 and name = $2 returning name', [bucket, p]),
        );
        if (gone.length) files.delete(`${bucket}/${p}`);
      }
      return json([]);
    }
    const form = (await req.formData()) as unknown as { values(): Iterable<unknown> };
    const file = [...form.values()].find((v): v is File => v instanceof Blob);
    if (!file) return json({ statusCode: '400', message: 'Falta el archivo' }, 400);
    const [bucketRow] = await db.transaction((q) => q('select * from storage.buckets where id = $1', [bucket]));
    if (!bucketRow || file.size > Number(bucketRow.file_size_limit) || !(bucketRow.allowed_mime_types as string[]).includes(file.type))
      return json({ statusCode: '415', message: 'Archivo no admitido' }, 400);
    await asCaller(user, (q) => q('insert into storage.objects (bucket_id, name, owner_id) values ($1, $2, $3)', [bucket, name, user]));
    files.set(`${bucket}/${name}`, { body: file, type: file.type });
    return json({ Key: `${bucket}/${name}`, path: name });
  }

  return {
    /** Archivo subido, para mostrarlo sin red en la demostración. */
    file: (bucket: string, path: string) => files.get(`${bucket}/${path}`)?.body ?? null,
    async handle(req: Request): Promise<Response> {
      const url = new URL(req.url);
      const [, area, , ...parts] = url.pathname.split('/');
      const path = decodeURIComponent(parts.join('/'));
      try {
        if (area === 'auth') return await auth(req, path, url);
        if (area === 'rest') return await rest(req, path, url);
        if (area === 'storage') return await storage(req, path);
        return json({ message: 'Ruta desconocida' }, 404);
      } catch (e) {
        const error = e as { code?: string; message?: string };
        const status = error.code === '42501' ? (currentUser(req) ? 403 : 401) : 400;
        return json({ code: error.code ?? 'XX000', message: error.message ?? 'Error', details: null, hint: null }, status);
      }
    },
  };
}
