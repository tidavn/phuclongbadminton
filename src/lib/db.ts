// Lop truy cap database.
// Production (Vercel): dung Postgres that qua DATABASE_URL (Neon, dang dung)
// hoac POSTGRES_URL (Vercel Postgres). Khong co URL ma chay production ->
// bao loi ro rang, khong tu dung bo nho am tham (se mat du lieu tren serverless).
// Local/dev khong co URL: dung pg-mem (Postgres ao trong bo nho) de kiem
// thu day du bang cung ma SQL. Chi dung cho dev.
import { Pool } from 'pg';
import { PAIRING_DEFS, MATCH_DEFS, SEED_PLAYERS, TOURNAMENT, courtForMatch } from './tournament';

export type DbMode = 'postgres' | 'memory';

export function getDbMode(): DbMode {
  return process.env.POSTGRES_URL || process.env.DATABASE_URL ? 'postgres' : 'memory';
}

let pgPool: Pool | null = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let memClient: any = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let memAdapter: any = null;

async function getMemClient() {
  if (memClient) return memClient;
  const { newDb } = await import('pg-mem');
  const db = newDb();
  memAdapter = db.adapters.createPg();
  memClient = new memAdapter.Client();
  await memClient.connect();
  return memClient;
}

// Client rieng cho 1 giao dich (memory mode): moi withClient dung 1 ket
// noi rieng de BEGIN/COMMIT/ROLLBACK khong lan sang request khac. Truoc
// day dung chung 1 client singleton nen 2 giao dich song song lam hong
// nhau (ROLLBACK cua request sau xoa ca thay doi cua request truoc).
async function getMemTxClient() {
  await getMemClient(); // dam bao memAdapter da khoi tao
  const c = new memAdapter.Client();
  await c.connect();
  return c;
}

export function assertDbConfigured() {
  // Production bat buoc Postgres that, tru khi dat ALLOW_MEMORY_DB=1
  // (chi dung de kiem thu local bang `next start`; khong dung tren Vercel).
  if (
    process.env.NODE_ENV === 'production' &&
    getDbMode() === 'memory' &&
    process.env.ALLOW_MEMORY_DB !== '1'
  ) {
    throw new Error('Chưa cấu hình database. Hãy gắn Postgres (Neon qua DATABASE_URL hoặc Vercel Postgres qua POSTGRES_URL) cho project.');
  }
}

export async function query<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<{ rows: T[] }> {
  assertDbConfigured();
  if (getDbMode() === 'postgres') {
    if (!pgPool) {
      pgPool = new Pool({
        connectionString: process.env.POSTGRES_URL || process.env.DATABASE_URL,
        ssl: { rejectUnauthorized: false },
        max: 5,
      });
    }
    const res = await pgPool.query(text, params as never[]);
    return { rows: res.rows as T[] };
  }
  const client = await getMemClient();
  const res = await client.query(text, params as never[]);
  return { rows: res.rows as T[] };
}

// Chay nhieu cau lenh tren 1 ket noi (de dung transaction khi can).
export async function withClient<T>(fn: (q: (text: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>) => Promise<T>): Promise<T> {
  assertDbConfigured();
  if (getDbMode() === 'postgres') {
    if (!pgPool) {
      pgPool = new Pool({
        connectionString: process.env.POSTGRES_URL || process.env.DATABASE_URL,
        ssl: { rejectUnauthorized: false },
        max: 5,
      });
    }
    const client = await pgPool.connect();
    try {
      const q = async (text: string, params: unknown[] = []) => {
        const res = await client.query(text, params as never[]);
        return { rows: res.rows as Record<string, unknown>[] };
      };
      return await fn(q);
    } finally {
      client.release();
    }
  }
  const client = await getMemTxClient();
  const q = async (text: string, params: unknown[] = []) => {
    const res = await client.query(text, params as never[]);
    return { rows: res.rows as Record<string, unknown>[] };
  };
  try {
    return await fn(q);
  } finally {
    await client.end().catch(() => undefined);
  }
}

export function nowISO(): string {
  return new Date().toISOString();
}

// pg-mem loi khi chay lai CREATE TABLE IF NOT EXISTS tren bang da co
// (parse lai constraint), nen chi tao schema 1 lan moi tien trinh.
// Tren Postgres that, IF NOT EXISTS la idempotent nen co chay lai cung an toan.
let schemaReady = false;
export async function ensureSchema(): Promise<void> {
  if (schemaReady) return;
  await query(`CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`);
  await query(`CREATE TABLE IF NOT EXISTS teams (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    branch TEXT
  )`);
  await query(`CREATE TABLE IF NOT EXISTS players (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    position TEXT NOT NULL,
    is_official BOOLEAN NOT NULL DEFAULT TRUE,
    team_id INTEGER,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`);
  await query(`CREATE TABLE IF NOT EXISTS pairings (
    id TEXT PRIMARY KEY,
    stage TEXT NOT NULL,
    branch TEXT,
    team_a_id INTEGER,
    team_b_id INTEGER,
    winner_team_id INTEGER,
    winner_manual BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TEXT NOT NULL
  )`);
  await query(`CREATE TABLE IF NOT EXISTS matches (
    id TEXT PRIMARY KEY,
    pairing_id TEXT NOT NULL,
    match_no INTEGER NOT NULL,
    court INTEGER NOT NULL,
    score_a INTEGER,
    score_b INTEGER,
    status TEXT NOT NULL DEFAULT 'scheduled',
    started_at TEXT,
    ended_at TEXT,
    duration_seconds INTEGER,
    finished_by TEXT,
    toss_winner_team INTEGER,
    toss_choice TEXT,
    toss_serve_team INTEGER,
    toss_first_server TEXT,
    toss_first_receiver TEXT,
    created_at TEXT NOT NULL
  )`);
  await query(`CREATE TABLE IF NOT EXISTS draw_events (
    id SERIAL PRIMARY KEY,
    round TEXT NOT NULL,
    turn INTEGER NOT NULL,
    team_id INTEGER NOT NULL,
    player_id INTEGER NOT NULL,
    created_at TEXT NOT NULL
  )`);
  // Khoa chong trung luot boc tham (round, turn): chan 2 may boc cung luc
  // tao 2 event cho 1 luot. Tao ngay tu luc seed (truoc day chi co trong
  // repairDraw nen DB moi chua co khoa nay). Neu DB da co du lieu trung
  // thi tao khoa that bai — bo qua de app van chay, dung repairDraw de sua.
  try {
    await query(`CREATE UNIQUE INDEX IF NOT EXISTS draw_events_round_turn_uidx ON draw_events (round, turn)`);
  } catch {
    // Bo qua: du lieu trung se duoc sua bang repairDraw.
  }
  await query(`CREATE TABLE IF NOT EXISTS score_events (
    id SERIAL PRIMARY KEY,
    match_id TEXT NOT NULL,
    delta_a INTEGER NOT NULL DEFAULT 0,
    delta_b INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`);
  // Migration cho DB da ton tai (bang matches da tao truoc khi co cot tung
  // xu): them cot neu chua co. pg-mem ho tro ADD COLUMN IF NOT EXISTS;
  // neu khong thi kiem tra information_schema roi them.
  for (const col of [
    'toss_winner_team INTEGER',
    'toss_choice TEXT',
    'toss_serve_team INTEGER',
    'toss_first_server TEXT',
    'toss_first_receiver TEXT',
    'extended_25 BOOLEAN NOT NULL DEFAULT FALSE',
  ]) {
    try {
      await query(`ALTER TABLE matches ADD COLUMN IF NOT EXISTS ${col}`);
    } catch {
      const r = await query<{ n: string }>(
        `SELECT 1 AS n FROM information_schema.columns WHERE table_name='matches' AND column_name=$1`,
        [col.split(' ')[0]],
      );
      if (r.rows.length === 0) {
        await query(`ALTER TABLE matches ADD COLUMN ${col}`);
      }
    }
  }
  // Co trang thai: branch_locked (da chia nhanh 1 lan), redraw_used
  // (da dung "Boc lai 1 luot"). Mac dinh '0', resetDraw dua ve '0'.
  await query(
    `INSERT INTO meta (key, value) VALUES ('branch_locked','0'), ('redraw_used','0') ON CONFLICT (key) DO NOTHING`,
  );
  schemaReady = true;
}

export async function getMeta(key: string): Promise<string | null> {
  await ensureSchema();
  const r = await query<{ value: string }>(`SELECT value FROM meta WHERE key = $1`, [key]);
  return r.rows.length ? String(r.rows[0].value) : null;
}

export async function setMeta(key: string, value: string): Promise<void> {
  await ensureSchema();
  await query(
    `INSERT INTO meta (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [key, value],
  );
}

// Seed du lieu ban dau — chi khi bang players dang trong.
// Giao dich + ON CONFLICT: 2 cold start cung luc khong seed trung
// (truoc day dem COUNT roi insert roi rac, co the tao 2 bo du lieu).
export async function seedIfEmpty(): Promise<boolean> {
  await ensureSchema();
  const { rows } = await query<{ c: string }>(`SELECT COUNT(*)::text AS c FROM players`);
  if (Number(rows[0]?.c ?? 0) > 0) return false;

  const now = nowISO();
  await withClient(async (q) => {
    await q('BEGIN');
    try {
      // Khoa seed: chi 1 request thang (meta.key la khoa chinh).
      const lock = await q(`INSERT INTO meta (key, value) VALUES ('seed_lock', $1) ON CONFLICT (key) DO NOTHING RETURNING key`, [now]);
      if (lock.rows.length === 0) {
        await q('ROLLBACK');
        return;
      }
      await q(`INSERT INTO meta (key, value) VALUES ('referee', $1), ('start_iso', $2), ('date_label', $3) ON CONFLICT (key) DO NOTHING`, [
        TOURNAMENT.referee,
        TOURNAMENT.startISO,
        TOURNAMENT.dateLabel,
      ]);
      for (let i = 1; i <= 5; i++) {
        await q(`INSERT INTO teams (id, name, branch) VALUES ($1, $2, NULL) ON CONFLICT (id) DO NOTHING`, [i, `Đội ${i}`]);
      }
      for (const p of SEED_PLAYERS) {
        await q(
          `INSERT INTO players (name, position, is_official, team_id, created_at, updated_at) VALUES ($1, $2, TRUE, $3, $4, $4)`,
          [p.name, p.position, p.teamId, now],
        );
      }
      for (const d of PAIRING_DEFS) {
        await q(
          `INSERT INTO pairings (id, stage, branch, team_a_id, team_b_id, winner_team_id, created_at) VALUES ($1, $2, $3, NULL, NULL, NULL, $4) ON CONFLICT (id) DO NOTHING`,
          [d.id, d.stage, d.branch, now],
        );
        for (const m of MATCH_DEFS) {
          // San theo lich co dinh (PO-01 tron San 1, BK-02 tron San 2...) —
          // cung nguon voi lich hien thi, de reset moi luu dung san ngay.
          const court = courtForMatch(`${d.id}-M${m.no}`, m.no);
          await q(
            `INSERT INTO matches (id, pairing_id, match_no, court, score_a, score_b, status, started_at, ended_at, duration_seconds, created_at) VALUES ($1, $2, $3, $4, NULL, NULL, 'scheduled', NULL, NULL, NULL, $5) ON CONFLICT (id) DO NOTHING`,
            [`${d.id}-M${m.no}`, d.id, m.no, court, now],
          );
        }
      }
      await q('COMMIT');
    } catch (e) {
      await q('ROLLBACK');
      throw e;
    }
  });
  // Neu request khac thang khoa seed truoc thi players da co -> false.
  const after = await query<{ c: string }>(`SELECT COUNT(*)::text AS c FROM players`);
  return Number(after.rows[0]?.c ?? 0) > 0;
}
