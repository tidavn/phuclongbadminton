// Logic nghiep vu phia server: rap state day du + cac action (boc tham, nhap
// diem, sua nhanh, quan ly doi hinh). Moi action validate o server roi tra
// ve FullState moi.
import { query, withClient, seedIfEmpty, nowISO, getDbMode, getMeta, setMeta } from './db';
import {
  PAIRING_DEFS,
  MATCH_DEFS,
  POSITIONS,
  TOURNAMENT,
  computeServer,
  computeSlotSchedule,
  DRAW_ADMIN_ACTIONS,
  isMatchWon,
  match4OwnFromInput,
  match4ExtensionPossible,
  match4WouldExtend,
  tieWinnerByHigherTotal,
  tieWinnerByTotal,
  type FullState,
  type MatchState,
  type OverallRow,
  type PairingState,
  type Position,
  type SchedInput,
  type StandingRow,
  type Team,
  type TossData,
} from './tournament';

interface DbPlayer { id: number; name: string; position: string; is_official: boolean; team_id: number | null }
interface DbPairing { id: string; stage: string; branch: string | null; team_a_id: number | null; team_b_id: number | null; winner_team_id: number | null; winner_manual: boolean }
interface DbMatch { id: string; pairing_id: string; match_no: number; court: number; score_a: number | null; score_b: number | null; status: string; started_at: string | null; ended_at: string | null; duration_seconds: number | null; finished_by: string | null; toss_winner_team: number | null; toss_choice: string | null; toss_serve_team: number | null; toss_first_server: string | null; toss_first_receiver: string | null; extended_25: boolean | null }
interface DbDrawEvent { id: number; round: string; turn: number; team_id: number; player_id: number; created_at: string }
interface DbScoreEvent { id: number; match_id: string; delta_a: number; delta_b: number }

const DRAW_ROUNDS: Position[] = ['A', 'B1', 'B2'];

function err(msg: string): Error {
  return new Error(msg);
}

// So sanh PIN khong de lo thoi gian (tranh doan tung ky tu theo thoi gian
// phan hoi) — khong dung hash trong repo vi PIN ngan, hash cung do duoc.
function pinMatches(input: string, expected: string): boolean {
  if (input.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= input.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

// Khoa boc lai: cac hanh dong lam lai boc tham ("Boc lai 1 luot"
// redrawDraw, "Dat lai boc tham" resetDraw, "Doi cho 2 VDV" swapPlayers)
// moi lan bam deu phai kem ma PIN quan tri (bien moi truong
// DRAW_ADMIN_PIN). Thieu bien moi truong thi KHOA (fail closed), khong
// bao gio mo. Chi cac hanh dong nay bi khoa — boc tham cac luot thuong
// (drawNext), chia nhanh va Live Score giu nguyen nhu cu.
export function requireDrawAdmin(body: Record<string, unknown>): void {
  const pin = process.env.DRAW_ADMIN_PIN;
  if (!pin) {
    const e = err('Bốc thăm đang bị khóa (chưa cấu hình mã quản trị).');
    (e as unknown as { status?: number }).status = 403;
    throw e;
  }
  if (!pinMatches(String(body.adminPin ?? ''), pin)) {
    const e = err('Sai mã.');
    (e as unknown as { status?: number }).status = 403;
    throw e;
  }
}

async function loadRaw() {
  const [players, teams, pairings, matches, drawEvents, scoreEvents] = await Promise.all([
    query<DbPlayer>(`SELECT * FROM players ORDER BY position, id`),
    query<{ id: number; name: string; branch: string | null }>(`SELECT * FROM teams ORDER BY id`),
    query<DbPairing>(`SELECT * FROM pairings`),
    query<DbMatch>(`SELECT * FROM matches ORDER BY pairing_id, match_no`),
    query<DbDrawEvent>(`SELECT * FROM draw_events ORDER BY id`),
    query<DbScoreEvent>(`SELECT * FROM score_events ORDER BY id`),
  ]);
  return { players: players.rows, teams: teams.rows, pairings: pairings.rows, matches: matches.rows, drawEvents: drawEvents.rows, scoreEvents: scoreEvents.rows };
}

function teamName(id: number | null): string | null {
  return id ? `Đội ${id}` : null;
}

function playerOf(players: DbPlayer[], teamId: number | null, pos: Position): DbPlayer | undefined {
  if (!teamId) return undefined;
  return players.find((p) => p.team_id === teamId && p.position === pos && p.is_official);
}

// Diem goc cua tran 4 = tong diem hien thi 3 tran dau (moi ben).
function carriedFor(matches: DbMatch[]): { a: number; b: number } {
  let a = 0;
  let b = 0;
  for (const m of matches) {
    if (m.match_no === 4) continue;
    if (m.score_a != null) a += m.score_a;
    if (m.score_b != null) b += m.score_b;
  }
  return { a, b };
}

// Diem hien thi cua 1 tran (tran 4 = goc + diem danh them).
function displayScore(m: DbMatch, carried: { a: number; b: number }): { a: number | null; b: number | null } {
  if (m.score_a == null || m.score_b == null) return { a: null, b: null };
  if (m.match_no === 4) return { a: m.score_a + carried.a, b: m.score_b + carried.b };
  return { a: m.score_a, b: m.score_b };
}

// Doi nao cham 80 tong TRUOC, phat lai tu lich su bam tran 4
// (score_events) cong voi diem goc hien tai. Chi dung khi ca 2 tong deu
// >= 80 — luc do tong hien tai khong noi duoc ai cham truoc (khoa cham-80
// se mat neu tinh lai tu tong). Tra null neu khong co lich su (diem nhap
// tay, lich su da bi xoa) hoac khong doi nao cham 80 trong lich su — luc
// do dung luat tong de tinh.
async function firstTo80Side(pairingId: string, carried: { a: number; b: number }): Promise<'a' | 'b' | null> {
  const ms = await getPairingMatches(pairingId);
  const m4 = ms.find((x) => x.match_no === 4);
  if (!m4) return null;
  const { rows } = await query<{ delta_a: number; delta_b: number }>(
    `SELECT delta_a, delta_b FROM score_events WHERE match_id=$1 ORDER BY id ASC`,
    [m4.id],
  );
  if (rows.length === 0) return null;
  let a = carried.a;
  let b = carried.b;
  for (const ev of rows) {
    a += ev.delta_a;
    b += ev.delta_b;
    if (a >= 80) return 'a';
    if (b >= 80) return 'b';
  }
  return null;
}

interface Ctx {
  players: DbPlayer[];
  teams: { id: number; name: string; branch: string | null }[];
  pairings: DbPairing[];
  matchesByPairing: Map<string, DbMatch[]>;
  scoreEventsByMatch: Map<string, DbScoreEvent[]>;
  branchTeams: Record<'N1' | 'N2', number[]>;
  standings: Record<'N1' | 'N2', StandingRow[]>;
  branchComplete: Record<'N1' | 'N2', boolean>;
  winners: Record<string, number | null>;
}

async function buildCtx(): Promise<Ctx> {
  const { players, teams, pairings, matches, scoreEvents } = await loadRaw();
  const matchesByPairing = new Map<string, DbMatch[]>();
  for (const m of matches) {
    const arr = matchesByPairing.get(m.pairing_id) ?? [];
    arr.push(m);
    matchesByPairing.set(m.pairing_id, arr);
  }
  const scoreEventsByMatch = new Map<string, DbScoreEvent[]>();
  for (const ev of scoreEvents) {
    const arr = scoreEventsByMatch.get(ev.match_id) ?? [];
    arr.push(ev);
    scoreEventsByMatch.set(ev.match_id, arr);
  }
  const branchTeams: Record<'N1' | 'N2', number[]> = {
    N1: teams.filter((t) => t.branch === 'N1').map((t) => t.id).sort((a, b) => a - b),
    N2: teams.filter((t) => t.branch === 'N2').map((t) => t.id).sort((a, b) => a - b),
  };
  const winners: Record<string, number | null> = {};
  for (const p of pairings) winners[p.id] = p.winner_team_id;
  const stN1 = computeStandings('N1', branchTeams.N1, pairings, matchesByPairing);
  const stN2 = computeStandings('N2', branchTeams.N2, pairings, matchesByPairing);
  return {
    players,
    teams,
    pairings,
    matchesByPairing,
    scoreEventsByMatch,
    branchTeams,
    standings: { N1: stN1.rows, N2: stN2.rows },
    branchComplete: { N1: stN1.complete, N2: stN2.complete },
    winners,
  };
}

// Giai slot (N1T1, N1#2, PO-01W, ...) thanh doi that cho 1 cap, roi ghi
// xuong bang pairings de cac action khac doc duoc doi dung.
async function resolvePairingTeams(pairingId: string): Promise<{ teamA: number | null; teamB: number | null }> {
  const ctx = await buildCtx();
  const def = PAIRING_DEFS.find((d) => d.id === pairingId);
  if (!def) return { teamA: null, teamB: null };
  const teamA = resolveSlot(def.slotA, ctx);
  const teamB = resolveSlot(def.slotB, ctx);
  await query(`UPDATE pairings SET team_a_id=$1, team_b_id=$2 WHERE id=$3`, [teamA, teamB, pairingId]);
  return { teamA, teamB };
}

function resolveSlot(slot: string, ctx: Ctx): number | null {
  if (slot === 'N1T1') return ctx.branchTeams.N1[0] ?? null;
  if (slot === 'N1T2') return ctx.branchTeams.N1[1] ?? null;
  if (slot === 'N1T3') return ctx.branchTeams.N1[2] ?? null;
  if (slot === 'N2T1') return ctx.branchTeams.N2[0] ?? null;
  if (slot === 'N2T2') return ctx.branchTeams.N2[1] ?? null;
  if (slot === 'N1#1' || slot === 'N1#2' || slot === 'N1#3') {
    if (!ctx.branchComplete.N1) return null;
    const k = Number(slot.slice(3));
    return ctx.standings.N1[k - 1]?.team_id ?? null;
  }
  if (slot === 'N2#1' || slot === 'N2#2') {
    if (!ctx.branchComplete.N2) return null;
    const k = Number(slot.slice(3));
    return ctx.standings.N2[k - 1]?.team_id ?? null;
  }
  if (slot.endsWith('W')) {
    // Slot doi thang (PO-01W, BK-01W, ...): chi co doi khi cap nguon that
    // su da danh xong (tran 4 finished). Neu chi dua vao winner_team_id
    // thi chot tay doi thang cho cap chua danh se mo khoa cap sau ngay
    // (trong tai co the cho danh ban ket truoc play-off).
    const src = slot.slice(0, -1);
    const ms = ctx.matchesByPairing.get(src) ?? [];
    const m4 = ms.find((m) => m.match_no === 4);
    if (m4?.status !== 'finished') return null;
    return ctx.winners[src] ?? null;
  }
  return null;
}

// Chan ghi diem tran chua du 2 doi (1 ben con cho ket qua vong truoc).
// Neu khong, trong tai co the bam diem cho tran "doi A vs Chua xep doi".
async function guardTeamsSet(pairingId: string): Promise<void> {
  const { teamA, teamB } = await resolvePairingTeams(pairingId);
  if (teamA == null || teamB == null) throw err('Lượt đấu chưa đủ 2 đội (một đội còn chờ kết quả vòng trước).');
}

function computeStandings(
  branch: 'N1' | 'N2',
  branchTeamIds: number[],
  pairings: DbPairing[],
  matchesByPairing: Map<string, DbMatch[]>,
): { rows: StandingRow[]; complete: boolean } {
  const rows: StandingRow[] = branchTeamIds.map((id) => ({
    team_id: id,
    team_name: `Đội ${id}`,
    branch,
    played: 0,
    won: 0,
    lost: 0,
    points_for: 0,
    points_against: 0,
    diff: 0,
  }));
  const byId = new Map(rows.map((r) => [r.team_id, r]));
  let complete = true;
  for (const p of pairings) {
    if (p.branch !== branch) continue;
    const ms = matchesByPairing.get(p.id) ?? [];
    const m4 = ms.find((m) => m.match_no === 4);
    const finished = m4?.status === 'finished';
    if (!finished) {
      complete = false;
      continue;
    }
    const a = p.team_a_id;
    const b = p.team_b_id;
    if (!a || !b) continue;
    const ra = byId.get(a);
    const rb = byId.get(b);
    if (!ra || !rb) continue;
    ra.played += 1;
    rb.played += 1;
    // Hieu so: doi thang cap (cham 80 tong truoc) duoc +1, doi thua -1.
    // KHONG phai hieu diem tho: tran 4 danh den het nen tong diem cuoi
    // cua doi thang co the thap hon (vd. thang cap 80-81 nhung doi thang
    // van +1, doi thua -1). Diem ghi duoc / thuong van cong diem rieng
    // de lam tieu chi phu sau hieu so.
    if (p.winner_team_id === a) { ra.won += 1; rb.lost += 1; ra.diff += 1; rb.diff -= 1; }
    else if (p.winner_team_id === b) { rb.won += 1; ra.lost += 1; rb.diff += 1; ra.diff -= 1; }
    for (const m of ms) {
      if (m.score_a == null || m.score_b == null) continue;
      ra.points_for += m.score_a;
      ra.points_against += m.score_b;
      rb.points_for += m.score_b;
      rb.points_against += m.score_a;
    }
  }
  // Xep hang theo DIEM truoc: thang cap +1, thua cap -1 (khong xep theo
  // so cap thang). Neu bang diem thi xet tong diem ghi (diem kiem duoc).
  rows.sort((x, y) => y.diff - x.diff || y.points_for - x.points_for || x.team_id - y.team_id);
  return { rows, complete };
}

// Bang tong toan giai (moi cap da danh, ke ca PO/BK/CK): xep theo DIEM
// (+1 thang luot / -1 thua luot) roi tong diem ghi.
function computeOverallStandings(
  pairings: DbPairing[],
  matchesByPairing: Map<string, DbMatch[]>,
): OverallRow[] {
  const rows: OverallRow[] = [1, 2, 3, 4, 5].map((id) => ({
    team_id: id,
    team_name: `Đội ${id}`,
    played: 0,
    won: 0,
    lost: 0,
    points_for: 0,
    points_against: 0,
    diff: 0,
  }));
  const byId = new Map(rows.map((r) => [r.team_id, r]));
  for (const p of pairings) {
    const ms = matchesByPairing.get(p.id) ?? [];
    const m4 = ms.find((m) => m.match_no === 4);
    if (m4?.status !== 'finished') continue;
    const a = p.team_a_id;
    const b = p.team_b_id;
    if (!a || !b) continue;
    const ra = byId.get(a);
    const rb = byId.get(b);
    if (!ra || !rb) continue;
    ra.played += 1;
    rb.played += 1;
    if (p.winner_team_id === a) { ra.won += 1; rb.lost += 1; ra.diff += 1; rb.diff -= 1; }
    else if (p.winner_team_id === b) { rb.won += 1; ra.lost += 1; rb.diff += 1; ra.diff -= 1; }
    for (const m of ms) {
      if (m.score_a == null || m.score_b == null) continue;
      ra.points_for += m.score_a;
      ra.points_against += m.score_b;
      rb.points_for += m.score_b;
      rb.points_against += m.score_a;
    }
  }
  rows.sort((x, y) => y.diff - x.diff || y.points_for - x.points_for || x.team_id - y.team_id);
  return rows;
}

// Lich su rally cua 1 tran ('A'/'B' theo thu tu ghi diem), phat lai tu
// score_events: +1 them 1 rally, -1 / hoan tac rut lai rally cuoi cung
// cua ben do. Neu khong co lich su (diem nhap tay) thi tong hop xen ke
// tu diem hien tai — chi dung de tinh nguoi giao cau, khong anh huong
// den khoa cham-80.
function replayHistory(events: DbScoreEvent[] | undefined, ownA: number, ownB: number): ('A' | 'B')[] {
  const h: ('A' | 'B')[] = [];
  if (events && events.length > 0) {
    for (const ev of events) {
      if (ev.delta_a === 1) h.push('A');
      else if (ev.delta_b === 1) h.push('B');
      else if (ev.delta_a === -1) {
        const i = h.lastIndexOf('A');
        if (i >= 0) h.splice(i, 1);
      } else if (ev.delta_b === -1) {
        const i = h.lastIndexOf('B');
        if (i >= 0) h.splice(i, 1);
      }
    }
    return h;
  }
  let ra = Math.max(0, ownA);
  let rb = Math.max(0, ownB);
  while (ra > 0 || rb > 0) {
    if (ra > 0 && (rb === 0 || ra >= rb)) { h.push('A'); ra--; }
    else if (rb > 0) { h.push('B'); rb--; }
    else break;
  }
  return h;
}

// Tinh gio du kien theo lich dan xen (slot): 2 san song song, VDV duoc nghi
// (25' o vong nhanh/ban ket, 15' o play-off/chung ket, 10' truoc tran Dua).
// Gio that (da dau/dang dau) duoc kep vao de cac tran sau doi theo.
function computeProjected(pairings: DbPairing[], matchesByPairing: Map<string, DbMatch[]>): Map<string, { start: string; end: string; court: number }> {
  const REF = TOURNAMENT.matchRefMinutes * 60 * 1000;
  // Chi nhan gio that trong ngay thi dau (05/12): diem/gio thu truoc ngay
  // thi dau khong duoc keo lich lech — tran do dung 15 phut tham chieu.
  const dayStartMs = new Date(`${TOURNAMENT.startISO.slice(0, 10)}T00:00:00+07:00`).getTime();
  const dayEndMs = dayStartMs + 24 * 60 * 60 * 1000;
  const inDay = (iso: string | null): number | null => {
    if (!iso) return null;
    const t = new Date(iso).getTime();
    return t >= dayStartMs && t < dayEndMs ? t : null;
  };
  const inputs: SchedInput[] = [];
  for (const def of PAIRING_DEFS) {
    const ms = matchesByPairing.get(def.id) ?? [];
    for (const m of ms) {
      const startedAtMs = inDay(m.started_at);
      const endedAtMs = inDay(m.ended_at);
      const dur = m.status === 'finished' && m.duration_seconds != null && startedAtMs != null ? m.duration_seconds * 1000 : REF;
      inputs.push({
        id: m.id,
        pairingId: def.id,
        matchNo: m.match_no,
        durationMs: dur,
        startedAtMs,
        endedAtMs,
      });
    }
  }
  // Truyen "bay gio" de tran dang danh qua 15' day lich theo gio that.
  return computeSlotSchedule(inputs, Date.now());
}

export async function assembleState(): Promise<FullState> {
  await seedIfEmpty();
  const ctx = await buildCtx();
  const { players, teams, pairings, matchesByPairing } = ctx;
  const { rows: drawEvents } = await query<DbDrawEvent>(`SELECT * FROM draw_events ORDER BY id`);
  const stN1 = { rows: ctx.standings.N1, complete: ctx.branchComplete.N1 };
  const stN2 = { rows: ctx.standings.N2, complete: ctx.branchComplete.N2 };
  const projected = computeProjected(pairings, matchesByPairing);

  const pairingStates: PairingState[] = PAIRING_DEFS.map((def) => {
    const p = pairings.find((x) => x.id === def.id)!;
    const ms = (matchesByPairing.get(def.id) ?? []).sort((a, b) => a.match_no - b.match_no);
    const carried = carriedFor(ms);
    let teamA = p.team_a_id;
    let teamB = p.team_b_id;
    if (def.stage === 'branch') {
      // Cap nhanh: doi lay tu slot N1T1/N1T2/N1T3, N2T1/N2T2.
      teamA = resolveSlot(def.slotA, ctx);
      teamB = resolveSlot(def.slotB, ctx);
    } else {
      teamA = resolveSlot(def.slotA, ctx);
      teamB = resolveSlot(def.slotB, ctx);
    }
    const matchStates: MatchState[] = ms.map((m) => {
      const d = displayScore(m, carried);
      const md = MATCH_DEFS.find((x) => x.no === m.match_no)!;
      // Cap doi: ca 2 ben deu dung cung cap (vi du tran 1 la B1+B2 gap B1+B2).
      // Neu doi thieu 1 nguoi (loi du lieu), hien "?" thay vi an ca cap.
      const pairMembers = (teamId: number | null): [string | null, string | null] => {
        if (!teamId) return [null, null];
        const a = playerOf(players, teamId, md.pair[0]);
        const b = playerOf(players, teamId, md.pair[1]);
        return [a?.name ?? null, b?.name ?? null];
      };
      const pairNames = (teamId: number | null): string | null => {
        const [a, b] = pairMembers(teamId);
        if (!a && !b) return null;
        return `${a ?? '?'} + ${b ?? '?'}`;
      };
      const proj = projected.get(m.id);
      // Tung xu (neu da ghi) + nguoi giao cau hien tai theo luat doi.
      const toss: TossData | null =
        m.toss_winner_team != null && m.toss_serve_team != null && m.toss_first_server && m.toss_first_receiver
          ? {
              winnerTeam: m.toss_winner_team,
              choice: m.toss_choice === 'court' ? 'court' : 'serve',
              serveTeam: m.toss_serve_team,
              firstServer: m.toss_first_server,
              firstReceiver: m.toss_first_receiver,
            }
          : null;
      const history = replayHistory(ctx.scoreEventsByMatch.get(m.id), m.score_a ?? 0, m.score_b ?? 0);
      const serverName = computeServer(
        toss,
        teamA,
        teamB,
        history,
        pairMembers(teamA),
        pairMembers(teamB),
        m.score_a ?? 0,
        m.score_b ?? 0,
      );
      return {
        id: m.id,
        pairing_id: m.pairing_id,
        match_no: m.match_no,
        court: proj?.court ?? m.court,
        score_a: d.a,
        score_b: d.b,
        own_a: m.score_a,
        own_b: m.score_b,
        carried_a: m.match_no === 4 ? carried.a : 0,
        carried_b: m.match_no === 4 ? carried.b : 0,
        extended_25: m.extended_25 === true,
        status: m.status as MatchState['status'],
        started_at: m.started_at,
        ended_at: m.ended_at,
        duration_seconds: m.duration_seconds,
        projected_start: proj?.start ?? null,
        projected_end: proj?.end ?? null,
        pair_a: pairNames(teamA),
        pair_b: pairNames(teamB),
        toss,
        server_name: serverName,
      };
    });
    return {
      id: def.id,
      stage: def.stage,
      branch: def.branch,
      label: def.label,
      team_a_id: teamA,
      team_b_id: teamB,
      team_a_name: teamName(teamA),
      team_b_name: teamName(teamB),
      winner_team_id: p.winner_team_id,
      winner_manual: p.winner_manual,
      matches: matchStates,
    };
  });

  const teamStates: Team[] = teams.map((t) => ({
    id: t.id,
    name: t.name,
    branch: t.branch as Team['branch'],
    members: players
      .filter((p) => p.team_id === t.id)
      .map((p) => ({ id: p.id, name: p.name, position: p.position as Position, is_official: p.is_official, team_id: p.team_id })),
  }));

  const counts = { A: 0, B1: 0, B2: 0 } as Record<Position, number>;
  for (const e of drawEvents) counts[e.round as Position] = (counts[e.round as Position] ?? 0) + 1;
  // Xong chi khi moi vong co DU 5 luot phan biet 1-5 (dem so event thi
  // trung luot van du 5 — truoc day done=true nham khi thieu luot 5).
  const turnsByRound: Record<Position, Set<number>> = { A: new Set(), B1: new Set(), B2: new Set(), Nu: new Set() };
  for (const e of drawEvents) turnsByRound[e.round as Position]?.add(e.turn);
  const roundDone = (r: Position) => [1, 2, 3, 4, 5].every((t) => turnsByRound[r].has(t));
  let blocked: string | null = null;
  const short: string[] = [];
  for (const pos of DRAW_ROUNDS) {
    const n = players.filter((p) => p.position === pos && p.is_official).length;
    if (n < 5) short.push(`${pos === 'Nu' ? 'Nữ' : pos} mới có ${n}/5 chính thức`);
  }
  if (short.length > 0) blocked = `Chưa đủ VĐV chính thức để bốc thăm: ${short.join('; ')}.`;
  const done = DRAW_ROUNDS.every((r) => roundDone(r));
  let currentRound: Position | null = null;
  if (!done) currentRound = DRAW_ROUNDS.find((r) => !roundDone(r)) ?? null;

  const drawEventsOut = drawEvents.map((e) => {
    const pl = players.find((p) => p.id === e.player_id);
    const woman = players.find((p) => p.team_id === e.team_id && p.position === 'Nu');
    return {
      id: e.id,
      round: e.round as Position,
      turn: e.turn,
      team_id: e.team_id,
      player_id: e.player_id,
      player_name: pl?.name ?? '?',
      woman_name: woman?.name ?? `Đội ${e.team_id}`,
      created_at: e.created_at,
    };
  });

  const overallStandings = computeOverallStandings(pairings, matchesByPairing);
  const branchLocked = (await getMeta('branch_locked')) === '1';
  const redrawUsed = (await getMeta('redraw_used')) === '1';

  return {
    meta: { referee: TOURNAMENT.referee, start_iso: TOURNAMENT.startISO, date_label: TOURNAMENT.dateLabel },
    players: players.map((p) => ({ id: p.id, name: p.name, position: p.position as Position, is_official: p.is_official, team_id: p.team_id })),
    teams: teamStates,
    pairings: pairingStates,
    draw_events: drawEventsOut,
    standings: [...stN1.rows, ...stN2.rows],
    overall_standings: overallStandings,
    flags: { branch_locked: branchLocked, redraw_used: redrawUsed },
    draw_status: { round: currentRound, turn: currentRound ? ([1, 2, 3, 4, 5].find((t) => !turnsByRound[currentRound].has(t)) ?? 0) : 0, done, blocked_reason: blocked, counts },
    db_mode: getDbMode(),
  };
}

// --- Helpers cho action ---
async function getMatch(matchId: string): Promise<DbMatch> {
  const { rows } = await query<DbMatch>(`SELECT * FROM matches WHERE id = $1`, [matchId]);
  if (!rows[0]) throw err('Không tìm thấy trận đấu.');
  return rows[0];
}
async function getPairingMatches(pairingId: string): Promise<DbMatch[]> {
  const { rows } = await query<DbMatch>(`SELECT * FROM matches WHERE pairing_id = $1 ORDER BY match_no`, [pairingId]);
  return rows;
}
async function getPlayer(playerId: number): Promise<DbPlayer> {
  const { rows } = await query<DbPlayer>(`SELECT * FROM players WHERE id = $1`, [playerId]);
  if (!rows[0]) throw err('Không tìm thấy vận động viên.');
  return rows[0];
}

// Sau moi lan doi diem: xac dinh lai doi thang CAP theo tong diem.
// - Doi nao cham 80 tong truoc thi thang chung cuoc (duoc ghi lai luc cham
//   80, khong doi du tong doi thu co vuot len sau khi tran van danh den 21).
// - Tong 80–80 (chi xay ra khi nhap tay 1 lan, khong co lich su diem):
//   doi mang sang cao hon cham 80 truoc (can it diem rieng hon de cham
//   80) nen thang cap.
// - Tran 4 mo rong toi 25: doi cham 25 (thang tran 4) thang cap, bat ke
//   tong thap hon — theo Dieu le §2.
// - Neu tran 4 ket thuc ma chua doi nao cham 80 tong thi doi co tong cao
//   hon thang cap (bang tong thi doi thang tran 4 thang cap).
// - Trong tai chot tay (winner_manual) thi giu nguyen.
async function reevaluatePairing(pairingId: string): Promise<void> {
  const ms = await getPairingMatches(pairingId);
  const m4 = ms.find((m) => m.match_no === 4);
  if (!m4) return;
  const carried = carriedFor(ms);
  const d = displayScore(m4, carried);
  const { rows } = await query<DbPairing>(`SELECT * FROM pairings WHERE id = $1`, [pairingId]);
  const pairing = rows[0];
  if (!pairing || pairing.winner_manual) return;
  const currentWinner = pairing.winner_team_id;
  const { teamA, teamB } = await resolvePairingTeams(pairingId);
  // Tran 4 chua co diem (vua dat lai / xoa diem) thi xoa luon doi thang cap
  // cu — neu khong doi thang cu ro sang slot knockout dang ...W.
  if (d.a == null || d.b == null) {
    if (currentWinner != null) {
      await query(`UPDATE pairings SET winner_team_id=NULL WHERE id=$1`, [pairingId]);
    }
    return;
  }
  const totalA = d.a;
  const totalB = d.b;
  const matchWin = isMatchWon(4, m4.score_a ?? 0, m4.score_b ?? 0, m4.extended_25 === true);
  const m4Finished = m4.status === 'finished';
  let winner: number | null = null;
  // Giu doi da cham 80 truoc (tong cua doi do van >= 80).
  if (currentWinner != null) {
    const curTotal = currentWinner === teamA ? totalA : currentWinner === teamB ? totalB : null;
    if (curTotal != null && curTotal >= 80) winner = currentWinner;
  }
  if (winner == null) {
    // Tran 4 dang mo rong toi 25 (co extended_25 da ghi) thi khong khoa
    // 80 giua chung: doi cham 80 trong luc mo rong khong thang luot
    // ngay — luot chi chot khi tran 4 ket thuc o 25. Khoa 80 chi ap
    // dung khi tran 4 chua mo rong, hoac da ket thuc (khong mo rong).
    const inExtension = !m4Finished && m4.extended_25 === true;
    if (m4Finished) {
      if (m4.extended_25 === true && matchWin != null) {
        // Tran 4 mo rong toi 25: doi cham 25 thang luot (Dieu le §2),
        // bat ke tong thap hon — doi bi dan co the ghi nhieu diem hon
        // trong luc mo rong vi bat dau tu diem rieng thap hon (vd. mang
        // sang 50–57, hoa 71–71, thang tran 4 25–19 nhung tong 75–76).
        winner = matchWin === 'a' ? teamA : teamB;
      } else if (totalA === 80 && totalB === 80 && carried.a !== carried.b) {
        // Nhap tay 1 lan ra tong 80–80: doi mang sang cao hon cham 80
        // truoc (can it diem rieng hon) nen thang cap. Mang sang bang
        // nhau thi tong 80–80 khong xay ra (tran 4 khong the 21–21).
        winner = carried.a > carried.b ? teamA : teamB;
      } else {
        const byTotal = tieWinnerByTotal(totalA, totalB);
        if (byTotal) {
          winner = byTotal === 'a' ? teamA : teamB;
        } else {
          const byHigher = tieWinnerByHigherTotal(totalA, totalB, matchWin);
          winner = byHigher === 'a' ? teamA : byHigher === 'b' ? teamB : null;
        }
      }
    } else if (!inExtension) {
      const byTotal = tieWinnerByTotal(totalA, totalB);
      if (byTotal) {
        winner = byTotal === 'a' ? teamA : teamB;
      }
    }
  }
  if (winner !== currentWinner) {
    await query(`UPDATE pairings SET winner_team_id=$1 WHERE id=$2`, [winner, pairingId]);
  }
}

function finishMatchFields(m: DbMatch): { ended: string; dur: number | null } {
  const ended = nowISO();
  const dur = m.started_at ? Math.max(0, Math.round((new Date(ended).getTime() - new Date(m.started_at).getTime()) / 1000)) : null;
  return { ended, dur };
}

// --- ACTION ---
export async function runAction(body: Record<string, unknown>): Promise<FullState> {
  await seedIfEmpty();
  const action = String(body.action ?? '');
  // Khoa boc lai: cac action trong DRAW_ADMIN_ACTIONS phai kem ma PIN.
  if (DRAW_ADMIN_ACTIONS.includes(action)) requireDrawAdmin(body);

  switch (action) {
    case 'drawNext': {
      const state = await assembleState();
      if (state.draw_status.blocked_reason) throw err(state.draw_status.blocked_reason);
      if (state.draw_status.done) throw err('Đã bốc thăm đủ 15 lượt.');
      const round = state.draw_status.round!;
      const turn = state.draw_status.turn;
      const teamId = turn; // Nu cua doi `turn` boc.
      // Chong bam 2 lan / 2 may boc cung luc: luot nay da co roi thi dung.
      const { rows: dup } = await query<{ c: string }>(
        `SELECT COUNT(*)::text AS c FROM draw_events WHERE round=$1 AND turn=$2`,
        [round, turn],
      );
      if (Number(dup[0]?.c ?? 0) > 0) throw err('Lượt này đã bốc rồi. Tải lại trang để bốc lượt tiếp theo.');
      const { rows } = await query<DbPlayer>(
        `SELECT * FROM players WHERE position=$1 AND is_official=TRUE AND team_id IS NULL ORDER BY id`,
        [round],
      );
      if (rows.length === 0) throw err(`Không còn VĐV ${round} chưa xếp đội để bốc.`);
      const picked = rows[Math.floor(Math.random() * rows.length)];
      // Ghi nhat ky TRUOC, gan doi SAU: unique index (round, turn) chan 2
      // may boc cung luc ngay o buoc INSERT — neu trung luot thi chua co
      // VDV nao bi gan doi nen khong can rollback (pg-mem khong hoan tac
      // dung ROLLBACK, va tren Postgres that cach nay cung an toan hon).
      // Neu gan doi that bai thi xoa nhat ky vua ghi (bu lai).
      try {
        await query(
          `INSERT INTO draw_events (round, turn, team_id, player_id, created_at) VALUES ($1,$2,$3,$4,$5)`,
          [round, turn, teamId, picked.id, nowISO()],
        );
      } catch (e) {
        const msg = e instanceof Error ? e.message : '';
        if (/duplicate|unique/i.test(msg)) throw err('Lượt này đã bốc rồi. Tải lại trang để bốc lượt tiếp theo.');
        throw e;
      }
      try {
        await query(`UPDATE players SET team_id=$1, updated_at=$2 WHERE id=$3`, [teamId, nowISO(), picked.id]);
      } catch (e) {
        await query(`DELETE FROM draw_events WHERE round=$1 AND turn=$2 AND player_id=$3`, [round, turn, picked.id]);
        throw e;
      }
      return assembleState();
    }

    case 'repairDraw': {
      // Sua loi boc tham bi trung luot (nut boc bi bam 2 lan / 2 may boc cung
      // luc): 1 luot co 2 VDV, 1 doi thieu VDV. Chi sua cac vong bi hong, giu
      // nguyen cac vong da dung. VDV thua (o luot trung) duoc xao ngau nhien
      // vao cac doi thieu — dung nhu boc lai cac luot thieu tu phan con lai.
      // Sau khi sua, tao unique index (round, turn) de khong bao gio trung
      // luot duoc nua.
      await withClient(async (q) => {
        await q('BEGIN');
        try {
          for (const round of DRAW_ROUNDS) {
            const { rows: evRows } = await q(`SELECT * FROM draw_events WHERE round=$1 ORDER BY id`, [round]);
            const events = evRows as unknown as DbDrawEvent[];
            const { rows: offRows } = await q(
              `SELECT * FROM players WHERE position=$1 AND is_official=TRUE ORDER BY id`,
              [round],
            );
            const officials = offRows as unknown as DbPlayer[];
            const turns = events.map((e) => e.turn);
            const byTeam = new Map<number, DbPlayer[]>();
            for (const o of officials) {
              if (!o.team_id) continue;
              const arr = byTeam.get(o.team_id) ?? [];
              arr.push(o);
              byTeam.set(o.team_id, arr);
            }
            const clean =
              turns.length === 5 &&
              [1, 2, 3, 4, 5].every((t) => turns.includes(t)) &&
              [1, 2, 3, 4, 5].every((t) => (byTeam.get(t) ?? []).length === 1);
            if (clean) continue;
            // VDV giu lai: VDV o event xuat hien dau tien cua moi luot.
            const firstEventByTurn = new Map<number, DbDrawEvent>();
            for (const e of events) {
              if (!firstEventByTurn.has(e.turn)) firstEventByTurn.set(e.turn, e);
            }
            const keepIds = new Set([...firstEventByTurn.values()].map((e) => e.player_id));
            const extras = officials.filter((o) => o.team_id && !keepIds.has(o.id));
            const missing = [1, 2, 3, 4, 5].filter((t) => (byTeam.get(t) ?? []).length === 0);
            if (extras.length !== missing.length) {
              throw err(`Vòng ${round}: không sửa được (thừa ${extras.length} VĐV, thiếu ${missing.length} đội). Cần đặt lại bốc thăm.`);
            }
            for (let i = extras.length - 1; i > 0; i--) {
              const j = Math.floor(Math.random() * (i + 1));
              [extras[i], extras[j]] = [extras[j], extras[i]];
            }
            for (let i = 0; i < missing.length; i++) {
              await q(`UPDATE players SET team_id=$1, updated_at=$2 WHERE id=$3`, [missing[i], nowISO(), extras[i].id]);
            }
            // Viet lai nhat ky vong nay cho sach: luot = doi, 1 VDV/doi.
            await q(`DELETE FROM draw_events WHERE round=$1`, [round]);
            for (const teamId of [1, 2, 3, 4, 5]) {
              const { rows: memRows } = await q(
                `SELECT * FROM players WHERE position=$1 AND is_official=TRUE AND team_id=$2 ORDER BY id LIMIT 1`,
                [round, teamId],
              );
              const pl = (memRows as unknown as DbPlayer[])[0];
              if (!pl) throw err(`Vòng ${round}: đội ${teamId} vẫn thiếu VĐV sau khi sửa.`);
              await q(
                `INSERT INTO draw_events (round, turn, team_id, player_id, created_at) VALUES ($1,$2,$3,$4,$5)`,
                [round, teamId, teamId, pl.id, nowISO()],
              );
            }
          }
          await q('COMMIT');
        } catch (e) {
          await q('ROLLBACK');
          throw e;
        }
      });
      // Khoa trung luot vinh vien (chi tao 1 lan; neu van con trung thi bao loi).
      try {
        await query(`CREATE UNIQUE INDEX IF NOT EXISTS draw_events_round_turn_uidx ON draw_events (round, turn)`);
      } catch {
        const { rows } = await query<{ c: string }>(
          `SELECT COUNT(*)::text AS c FROM (SELECT round, turn FROM draw_events GROUP BY round, turn HAVING COUNT(*) > 1) t`,
        );
        if (Number(rows[0]?.c ?? 0) > 0) throw err('Vẫn còn lượt bốc trùng, chưa tạo được khóa chống trùng. Kiểm tra lại dữ liệu bốc thăm.');
      }
      return assembleState();
    }

    case 'redrawDraw': {
      const eventId = Number(body.eventId);
      if (!eventId) throw err('Thiếu lượt bốc cần bốc lại.');
      // Boc lai 1 luot: ca giai chi dung 1 lan (co redraw_used).
      if ((await getMeta('redraw_used')) === '1') throw err('Đã dùng "Bốc lại 1 lượt" rồi (mỗi giải chỉ được 1 lần).');
      // Khong boc lai khi giai da bat dau (doi doi hinh giua chung).
      const { rows: started } = await query<{ c: string }>(
        `SELECT COUNT(*)::text AS c FROM matches WHERE status <> 'scheduled'`,
      );
      if (Number(started[0]?.c ?? 0) > 0) throw err('Giải đã bắt đầu, không bốc lại được nữa.');
      const { rows } = await query<DbDrawEvent>(`SELECT * FROM draw_events WHERE id=$1`, [eventId]);
      const ev = rows[0];
      if (!ev) throw err('Không tìm thấy lượt bốc.');
      const { rows: later } = await query<DbDrawEvent>(
        `SELECT * FROM draw_events WHERE round=$1 AND turn > $2 ORDER BY turn DESC LIMIT 1`,
        [ev.round, ev.turn],
      );
      const other = later[0];
      if (!other) throw err('Đây là lượt bốc cuối cùng của vòng, không thể bốc lại.');
      // Hoan doi 2 VDV giua 2 luot (ca doi va nhat ky) — giao dich de
      // khong de doi hinh nua voi neu 1 lenh loi giua chung.
      await withClient(async (q) => {
        await q('BEGIN');
        try {
          await q(`UPDATE players SET team_id=$1 WHERE id=$2`, [other.team_id, ev.player_id]);
          await q(`UPDATE players SET team_id=$1 WHERE id=$2`, [ev.team_id, other.player_id]);
          await q(`UPDATE draw_events SET player_id=$1 WHERE id=$2`, [other.player_id, ev.id]);
          await q(`UPDATE draw_events SET player_id=$1 WHERE id=$2`, [ev.player_id, other.id]);
          await q('COMMIT');
        } catch (e) {
          await q('ROLLBACK');
          throw e;
        }
      });
      await setMeta('redraw_used', '1');
      return assembleState();
    }

    case 'swapPlayers': {
      const aId = Number(body.playerAId);
      const bId = Number(body.playerBId);
      if (!aId || !bId || aId === bId) throw err('Chọn 2 vận động viên khác nhau để đổi chỗ.');
      // Khong doi cho khi giai da bat dau (doi doi hinh giua chung).
      const { rows: started } = await query<{ c: string }>(
        `SELECT COUNT(*)::text AS c FROM matches WHERE status <> 'scheduled'`,
      );
      if (Number(started[0]?.c ?? 0) > 0) throw err('Giải đã bắt đầu, không đổi chỗ được nữa.');
      const a = await getPlayer(aId);
      const b = await getPlayer(bId);
      if (a.position !== b.position) throw err('Chỉ đổi chỗ 2 vận động viên cùng vị trí.');
      if (!a.team_id || !b.team_id) throw err('Cả 2 vận động viên đều phải đang ở trong đội.');
      if (a.team_id === b.team_id) throw err('2 vận động viên đang cùng 1 đội.');
      await withClient(async (q) => {
        await q('BEGIN');
        try {
          await q(`UPDATE players SET team_id=$1 WHERE id=$2`, [b.team_id, a.id]);
          await q(`UPDATE players SET team_id=$1 WHERE id=$2`, [a.team_id, b.id]);
          // Nhat ky boc tham di theo VDV (doi qua gia tri tam -1).
          await q(`UPDATE draw_events SET player_id=-1 WHERE player_id=$1`, [a.id]);
          await q(`UPDATE draw_events SET player_id=$1 WHERE player_id=$2`, [a.id, b.id]);
          await q(`UPDATE draw_events SET player_id=$1 WHERE player_id=-1`, [b.id]);
          await q('COMMIT');
        } catch (e) {
          await q('ROLLBACK');
          throw e;
        }
      });
      return assembleState();
    }

    case 'setTeamBranch': {
      const teamId = Number(body.teamId);
      const branch = body.branch === null ? null : String(body.branch);
      if (!teamId || teamId < 1 || teamId > 5) throw err('Đội không hợp lệ.');
      if (branch !== null && branch !== 'N1' && branch !== 'N2') throw err('Nhánh không hợp lệ.');
      // Da chia nhanh 1 lan (nut "Chia Nhanh" da khoa) thi khong doi nhanh
      // tay duoc nua; chi mo lai khi "Dat lai boc tham".
      if ((await getMeta('branch_locked')) === '1') throw err('Đã chia nhánh, không đổi nhánh tay được nữa. Muốn chia lại hãy "Đặt lại bốc thăm".');
      const cur = await query<{ branch: string | null }>(`SELECT branch FROM teams WHERE id=$1`, [teamId]);
      const curBranch = cur.rows[0]?.branch ?? null;
      // Nhanh da co tran bat dau (live hoac finished) thi khoa: khong cho
      // doi vao, doi ra, hay bo doi khoi nhanh (doi cap dau va xep hang
      // se vo). Kiem tra CA nhanh cu (doi dang o) VA nhanh moi (doi den).
      const branchHasStarted = async (b: string): Promise<boolean> => {
        const { rows: done } = await query<{ c: string }>(
          `SELECT COUNT(*)::text AS c FROM matches m JOIN pairings p ON p.id=m.pairing_id WHERE p.branch=$1 AND m.status <> 'scheduled'`,
          [b],
        );
        return Number(done[0]?.c ?? 0) > 0;
      };
      if (curBranch && curBranch !== branch && (await branchHasStarted(curBranch))) {
        throw err('Nhánh hiện tại của đội đã có trận đấu bắt đầu, không đổi nhánh được nữa.');
      }
      if (branch) {
        const { rows } = await query<{ c: string }>(`SELECT COUNT(*)::text AS c FROM teams WHERE branch=$1`, [branch]);
        const already = curBranch === branch;
        const cap = branch === 'N1' ? 3 : 2;
        if (!already && Number(rows[0]?.c ?? 0) >= cap) throw err(`Nhánh ${branch === 'N1' ? '1' : '2'} chỉ có tối đa ${cap} đội.`);
        if (!already && (await branchHasStarted(branch))) throw err('Nhánh này đã có trận đấu bắt đầu, không đổi được nữa.');
      } else if (curBranch && (await branchHasStarted(curBranch))) {
        throw err('Nhánh này đã có trận đấu bắt đầu, không bỏ đội ra được nữa.');
      }
      await query(`UPDATE teams SET branch=$1 WHERE id=$2`, [branch, teamId]);
      // Lam moi doi cua cac cap dau theo nhanh moi (xep hang doc doi luu
      // san trong bang pairings; khong lam moi thi xep hang sai doi).
      for (const def of PAIRING_DEFS) await resolvePairingTeams(def.id);
      return assembleState();
    }

    case 'randomizeBranches': {
      // Chia nhanh ngau nhien sau khi boc tham xong: 3 doi vao Nhanh 1,
      // 2 doi vao Nhanh 2. Bam 1 lan thi tu khoa (co branch_locked); chi mo
      // lai khi "Dat lai boc tham".
      const state = await assembleState();
      if (!state.draw_status.done) throw err('Bốc thăm chưa xong 15 lượt, chưa chia nhánh được.');
      if (state.flags.branch_locked) throw err('Đã chia nhánh rồi. Muốn chia lại hãy "Đặt lại bốc thăm".');
      const ids = [1, 2, 3, 4, 5];
      for (let i = ids.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [ids[i], ids[j]] = [ids[j], ids[i]];
      }
      const n1 = ids.slice(0, 3);
      const n2 = ids.slice(3);
      for (const id of n1) await query(`UPDATE teams SET branch='N1' WHERE id=$1`, [id]);
      for (const id of n2) await query(`UPDATE teams SET branch='N2' WHERE id=$1`, [id]);
      await setMeta('branch_locked', '1');
      return assembleState();
    }

    case 'lockBranches': {
      // Khoa nhanh theo chon tay: chi khoa khi dung 3 doi Nhanh 1 + 2 doi
      // Nhanh 2 (nhu demo). Khoa xong thi setTeamBranch bi chan nhu khi
      // chia ngau nhien; chi mo lai khi "Dat lai boc tham".
      const state = await assembleState();
      if (!state.draw_status.done) throw err('Bốc thăm chưa xong 15 lượt, chưa khóa nhánh được.');
      if (state.flags.branch_locked) throw err('Đã chia nhánh rồi.');
      const n1 = state.teams.filter((t) => t.branch === 'N1').length;
      const n2 = state.teams.filter((t) => t.branch === 'N2').length;
      if (n1 !== 3 || n2 !== 2) throw err(`Cần đúng 3 đội Nhánh 1 và 2 đội Nhánh 2 (hiện tại ${n1} + ${n2}).`);
      await setMeta('branch_locked', '1');
      for (const def of PAIRING_DEFS) await resolvePairingTeams(def.id);
      return assembleState();
    }

    case 'resetDraw': {
      // Dat lai toan bo boc tham: xoa nhat ky + diem, tra nam ve chua xep doi,
      // xoa nhanh, xoa doi thang cap, tra 32 tran ve chua dau. Xoa ca ket
      // qua tung xu, mo khoa chia nhanh + boc lai 1 luot, dua ca 5 doi ve
      // "Chua xep nhanh" (boc lai thi tinh lai tu dau).
      // Giao dich: tat ca cung thanh cong hoac cung that bai, khong de
      // du lieu nua voi (vi du da xoa diem nhung chua xoa boc tham).
      await withClient(async (q) => {
        await q('BEGIN');
        try {
          await q(`DELETE FROM score_events`);
          await q(`DELETE FROM draw_events`);
          await q(`UPDATE players SET team_id=NULL, updated_at=$1 WHERE position <> 'Nu'`, [nowISO()]);
          await q(`UPDATE teams SET branch=NULL`);
          await q(`UPDATE pairings SET winner_team_id=NULL, winner_manual=FALSE, team_a_id=NULL, team_b_id=NULL`);
          await q(`UPDATE matches SET score_a=NULL, score_b=NULL, status='scheduled', started_at=NULL, ended_at=NULL, duration_seconds=NULL, finished_by=NULL, extended_25=FALSE, toss_winner_team=NULL, toss_choice=NULL, toss_serve_team=NULL, toss_first_server=NULL, toss_first_receiver=NULL`);
          await q('COMMIT');
        } catch (e) {
          await q('ROLLBACK');
          throw e;
        }
      });
      await setMeta('branch_locked', '0');
      await setMeta('redraw_used', '0');
      return assembleState();
    }

    case 'tapScore': {
      const matchId = String(body.matchId ?? '');
      const side = String(body.side ?? '');
      const delta = Number(body.delta);
      if (!matchId || (side !== 'a' && side !== 'b') || (delta !== 1 && delta !== -1)) throw err('Thao tác tính điểm không hợp lệ.');
      const m = await getMatch(matchId);
      await guardTeamsSet(m.pairing_id);
      if (m.status === 'finished' && delta === 1) throw err('Trận đã kết thúc, không cộng thêm được. Muốn sửa hãy mở lại trận.');
      // Tran 4 chi duoc ghi diem khi M1-M3 da xong (diem goc moi du).
      if (m.match_no === 4) {
        const ms0 = await getPairingMatches(m.pairing_id);
        const pre = ms0.filter((x) => x.match_no !== 4);
        if (pre.some((x) => x.status !== 'finished')) throw err('Trận 4 chỉ ghi điểm khi 3 trận đầu đã kết thúc (điểm gốc chưa đủ).');
      }
      // Cong diem NGUYEN TU trong DB (score = score + delta): 2 may bam
      // cung luc khong lam mat diem (truoc day doc-roi-ghi nen request sau
      // ghi de request truoc). Trang thai ket thuc tinh sau tu diem moi.
      const { rows: upd } = await query<DbMatch>(
        `UPDATE matches SET
          score_a = CASE WHEN $2='a' THEN GREATEST(0, COALESCE(score_a, 0) + $3) ELSE COALESCE(score_a, 0) END,
          score_b = CASE WHEN $2='b' THEN GREATEST(0, COALESCE(score_b, 0) + $3) ELSE COALESCE(score_b, 0) END,
          started_at = COALESCE(started_at, $4),
          status = CASE WHEN status='scheduled' THEN 'live' ELSE status END
        WHERE id=$1 RETURNING *`,
        [matchId, side, delta, nowISO()],
      );
      const nm = upd[0];
      if (!nm) throw err('Không tìm thấy trận đấu.');
      const ownA = nm.score_a ?? 0;
      const ownB = nm.score_b ?? 0;
      // Tran thang khi cham 21 diem RIENG cua tran (ke ca tran 4). Tran 4:
      // neu tong dang hoa khi 1 ben cham 21 thi dau tiep toi 25 — ghi co
      // extended_25 dung luc phat hien (chi xet dung thoi diem nay; doan
      // tu diem so sau do la sai). Co nay dinh: tran da mo rong thi moc
      // thang la 25 cho toi khi tran duoc dat lai.
      const msTap = await getPairingMatches(m.pairing_id);
      const carriedTap = carriedFor(msTap);
      const extended =
        nm.match_no === 4 && (nm.extended_25 === true || match4WouldExtend(carriedTap.a, carriedTap.b, ownA, ownB));
      if (extended && nm.extended_25 !== true) {
        await query(`UPDATE matches SET extended_25=TRUE WHERE id=$1`, [matchId]);
      }
      const win = isMatchWon(nm.match_no, ownA, ownB, extended);
      if (m.status === 'finished' && delta === -1) {
        // -1 mo lai tran da ket thuc.
        await query(`UPDATE matches SET status='live', ended_at=NULL, duration_seconds=NULL, finished_by=NULL WHERE id=$1`, [matchId]);
      } else if (win) {
        const { ended, dur } = finishMatchFields({ ...nm, started_at: nm.started_at });
        await query(`UPDATE matches SET status='finished', ended_at=$1, duration_seconds=$2, finished_by='win' WHERE id=$3`, [ended, dur, matchId]);
      }
      await query(`INSERT INTO score_events (match_id, delta_a, delta_b, created_at) VALUES ($1,$2,$3,$4)`, [
        matchId, side === 'a' ? delta : 0, side === 'b' ? delta : 0, nowISO(),
      ]);
      await reevaluatePairing(m.pairing_id);
      return assembleState();
    }

    case 'undoLastPoint': {
      const matchId = String(body.matchId ?? '');
      const m = await getMatch(matchId);
      await guardTeamsSet(m.pairing_id);
      const { rows } = await query<{ id: number; delta_a: number; delta_b: number }>(
        `SELECT * FROM score_events WHERE match_id=$1 ORDER BY id DESC LIMIT 1`,
        [matchId],
      );
      const last = rows[0];
      if (!last) throw err('Không còn điểm nào để hoàn tác.');
      const ownA = Math.max(0, (m.score_a ?? 0) - last.delta_a);
      const ownB = Math.max(0, (m.score_b ?? 0) - last.delta_b);
      await query(`DELETE FROM score_events WHERE id=$1`, [last.id]);
      const wasFinished = m.status === 'finished';
      await query(
        `UPDATE matches SET score_a=$1, score_b=$2, status=$3, ended_at=NULL, duration_seconds=NULL, finished_by=NULL WHERE id=$4`,
        [ownA, ownB, wasFinished ? 'live' : m.status, matchId],
      );
      await reevaluatePairing(m.pairing_id);
      return assembleState();
    }

    case 'setContentScore': {
      const matchId = String(body.matchId ?? '');
      const rawA = body.scoreA;
      const rawB = body.scoreB;
      const m = await getMatch(matchId);
      await guardTeamsSet(m.pairing_id);
      if (rawA === null && rawB === null) {
        // Xoa trang diem -> tran ve chua dau.
        await query(`UPDATE matches SET score_a=NULL, score_b=NULL, status='scheduled', started_at=NULL, ended_at=NULL, duration_seconds=NULL, finished_by=NULL, extended_25=FALSE WHERE id=$1`, [matchId]);
        await query(`DELETE FROM score_events WHERE match_id=$1`, [matchId]);
        await reevaluatePairing(m.pairing_id);
        return assembleState();
      }
      const totalA = Number(rawA);
      const totalB = Number(rawB);
      if (!Number.isInteger(totalA) || !Number.isInteger(totalB) || totalA < 0 || totalB < 0) throw err('Điểm phải là số nguyên không âm.');
      const ms = await getPairingMatches(m.pairing_id);
      const carried = carriedFor(ms);
      // Nhap tay KHONG bi chan: trong tai duoc nhap moi tran bat cu luc nao
      // (ke ca tran 4 khi tran 1-3 chua xong) — diem tren san moi la chuan.
      let ownA = totalA;
      let ownB = totalB;
      if (m.match_no === 4) {
        // Tran 4 nhap duoc ca 2 cach: tong diem (lon, da gom diem goc) hoac
        // diem rieng tran 4 (nho). Chi hieu la tong khi CA 2 so deu > 21
        // va deu >= diem goc; nguoc lai hieu la diem rieng.
        ({ ownA, ownB } = match4OwnFromInput(totalA, totalB, carried.a, carried.b));
      }
      // Diem rieng khong the vuot moc thang: tran 1-3 toi da 21, tran 4
      // toi da 25 (chi khi tong dang hoa mo rong). Nhap vuot moc la sai.
      const maxOwn = m.match_no === 4 ? 25 : 21;
      if (ownA > maxOwn || ownB > maxOwn) {
        throw err(m.match_no === 4 ? 'Điểm riêng trận 4 tối đa 25 (chỉ khi tổng đang hòa mới đấu tới 25).' : 'Điểm riêng mỗi trận tối đa 21.');
      }
      // 2.0: khong cho 21-21 — mot doi cham 21 la tran dung ngay. Rieng
      // tran 4 dang mo rong toi 25 thi 21-21 la diem giua chung, duoc
      // phep. Co mo rong: da ghi truoc do, hoac vua kich hoat (tong hoa
      // dung luc 1 ben cham 21 trong lan nhap nay — xet chinh xac neu
      // diem vua cham 21, hoac "co the da hoa" neu diem NHAP CHUNG TO
      // tran da vuot qua 21: diem rieng vuot 21, hoac ca 2 ben deu o 21).
      // Rieng diem ket thuc dung o 21 (vd. 21-19) thi trong tai dang
      // bao tran da dung o 21 — khong dung "co the da hoa" de keo dai
      // (vd. goc 52-60, nhap 21-19: tong co the hoa neu B cham 21 luc
      // A o 13, nhung cung co the A cham 21 luc B da o 19 va tran dung
      // ngay — phai hieu la tran dung o 21, doi tong cao hon thang).
      const over21 = Math.max(ownA, ownB) > 21;
      const both21 = ownA === 21 && ownB === 21;
      const extended =
        m.match_no === 4 &&
        (m.extended_25 === true ||
          match4WouldExtend(carried.a, carried.b, ownA, ownB) ||
          ((over21 || both21) && match4ExtensionPossible(carried.a, carried.b, ownA, ownB)));
      // Tran 4 chi duoc vuot 21 khi dang mo rong (tong hoa o 21). Neu
      // khong mo rong ma nhap 22-25 thi sai — tu choi chu khong tu hieu
      // la mo rong (truoc day cu vuot 21 la chap nhan, sai).
      if (m.match_no === 4 && Math.max(ownA, ownB) > 21 && !extended) {
        throw err('Điểm riêng trận 4 chỉ được vượt 21 khi tổng 2 đội hòa lúc một bên chạm 21 (trận đấu tới 25). Trận này tổng không hòa nên dừng ở 21.');
      }
      if (ownA === 21 && ownB === 21 && !extended) throw err('Không thể 21–21: một đội chạm 21 là trận dừng ngay.');
      if (extended && m.extended_25 !== true) {
        await query(`UPDATE matches SET extended_25=TRUE WHERE id=$1`, [matchId]);
      }
      // Tran thang khi cham 21 diem RIENG cua tran (tran 4: cham 25 neu
      // tong dang hoa khi 1 ben cham 21).
      const win = isMatchWon(m.match_no, ownA, ownB, extended);
      const started = m.started_at ?? nowISO();
      if (win) {
        const { ended, dur } = finishMatchFields({ ...m, started_at: started });
        await query(`UPDATE matches SET score_a=$1, score_b=$2, status='finished', started_at=$3, ended_at=$4, duration_seconds=$5, finished_by='win' WHERE id=$6`, [ownA, ownB, started, ended, dur, matchId]);
      } else {
        await query(`UPDATE matches SET score_a=$1, score_b=$2, status='live', started_at=$3, ended_at=NULL, duration_seconds=NULL, finished_by=NULL WHERE id=$4`, [ownA, ownB, started, matchId]);
      }
      // Nhap tay thay the toan bo diem cu: xoa lich su bam de "Hoan tac"
      // khong tru diem bam cu vao diem vua nhap tay (truoc day ra diem sai).
      await query(`DELETE FROM score_events WHERE match_id=$1`, [matchId]);
      await reevaluatePairing(m.pairing_id);
      return assembleState();
    }

    case 'startMatch': {
      const matchId = String(body.matchId ?? '');
      const m = await getMatch(matchId);
      await guardTeamsSet(m.pairing_id);
      if (m.status === 'finished') throw err('Trận đã kết thúc.');
      // Tran 4 chi bat dau khi M1-M3 da xong (diem goc moi du de tinh tong).
      if (m.match_no === 4) {
        const ms0 = await getPairingMatches(m.pairing_id);
        const pre = ms0.filter((x) => x.match_no !== 4);
        if (pre.some((x) => x.status !== 'finished')) throw err('Trận 4 chỉ bắt đầu khi 3 trận đầu đã kết thúc.');
      }
      const ownA = m.score_a ?? 0;
      const ownB = m.score_b ?? 0;
      await query(`UPDATE matches SET score_a=$1, score_b=$2, status='live', started_at=$3 WHERE id=$4`, [
        ownA, ownB, m.started_at ?? nowISO(), matchId,
      ]);
      return assembleState();
    }

    case 'setToss': {
      // Ghi ket qua tung xu (tung xu that ngoai san): doi thang tung xu,
      // doi thang chon phat cau truoc hay chon san, doi phat cau dau tien,
      // nguoi giao/nhan cau dau tien. Co the sua lai ("Sua lai").
      const matchId = String(body.matchId ?? '');
      const winnerTeam = Number(body.winnerTeam);
      const choice = String(body.choice ?? '');
      const serveTeam = Number(body.serveTeam);
      const firstServer = String(body.firstServer ?? '').trim();
      const firstReceiver = String(body.firstReceiver ?? '').trim();
      const m = await getMatch(matchId);
      await guardTeamsSet(m.pairing_id);
      if (!winnerTeam || (choice !== 'serve' && choice !== 'court') || !serveTeam || !firstServer || !firstReceiver) {
        throw err('Chưa đủ thông tin tung xu (đội thắng, lựa chọn, người giao/nhận đầu tiên).');
      }
      const { teamA, teamB } = await resolvePairingTeams(m.pairing_id);
      if ((winnerTeam !== teamA && winnerTeam !== teamB) || (serveTeam !== teamA && serveTeam !== teamB)) {
        throw err('Đội thắng tung xu / đội phát cầu phải là 1 trong 2 đội của trận.');
      }
      // Nguoi giao/nhan dau tien phai la thanh vien cua dung cap doi.
      const { players } = await loadRaw();
      const md = MATCH_DEFS.find((x) => x.no === m.match_no)!;
      const serveMembers = [playerOf(players, serveTeam, md.pair[0])?.name, playerOf(players, serveTeam, md.pair[1])?.name];
      const recvTeam = serveTeam === teamA ? teamB : teamA;
      const recvMembers = [playerOf(players, recvTeam, md.pair[0])?.name, playerOf(players, recvTeam, md.pair[1])?.name];
      if (!serveMembers.includes(firstServer)) throw err('Người giao cầu đầu tiên phải là thành viên của đội phát cầu.');
      if (!recvMembers.includes(firstReceiver)) throw err('Người nhận cầu đầu tiên phải là thành viên của đội nhận cầu.');
      await query(
        `UPDATE matches SET toss_winner_team=$1, toss_choice=$2, toss_serve_team=$3, toss_first_server=$4, toss_first_receiver=$5 WHERE id=$6`,
        [winnerTeam, choice, serveTeam, firstServer, firstReceiver, matchId],
      );
      return assembleState();
    }

    case 'endMatch': {
      const matchId = String(body.matchId ?? '');
      const m = await getMatch(matchId);
      await guardTeamsSet(m.pairing_id);
      if (m.status === 'finished') throw err('Trận đã kết thúc rồi.');
      if (m.status === 'scheduled') throw err('Trận chưa bắt đầu.');
      const totalA = m.score_a ?? 0;
      const totalB = m.score_b ?? 0;
      if (totalA === totalB && m.match_no !== 4) throw err('Không thể kết thúc khi đang hòa. Hãy nhập điểm trước.');
      // Tran chi ket thuc khi co ben cham moc thang (21 diem rieng; tran 4
      // la 25 neu tran dang mo rong — co extended_25 da ghi).
      const extendedEnd = m.match_no === 4 && m.extended_25 === true;
      const targetEnd = m.match_no === 4 && extendedEnd ? 25 : 21;
      if (!isMatchWon(m.match_no, totalA, totalB, extendedEnd)) throw err(`Chưa có bên nào chạm ${targetEnd}. Hãy nhập đủ điểm trước khi kết thúc trận.`);
      const { ended, dur } = finishMatchFields(m);
      await query(`UPDATE matches SET status='finished', ended_at=$1, duration_seconds=$2, finished_by='manual' WHERE id=$3`, [ended, dur, matchId]);
      await reevaluatePairing(m.pairing_id);
      return assembleState();
    }

    case 'reopenMatch': {
      // Mo lai tran da ket thuc nham, giu nguyen diem. Tran ve trang thai
      // live; trong tai sua diem roi chot lai (bam +1 khi diem da thang se
      // ket thuc lai tran).
      const matchId = String(body.matchId ?? '');
      const m = await getMatch(matchId);
      if (m.status !== 'finished') throw err('Trận chưa kết thúc.');
      await query(`UPDATE matches SET status='live', ended_at=NULL, duration_seconds=NULL, finished_by=NULL WHERE id=$1`, [matchId]);
      await reevaluatePairing(m.pairing_id);
      return assembleState();
    }

    case 'setMatchTimes': {
      const matchId = String(body.matchId ?? '');
      const startedAt = body.startedAt ? String(body.startedAt) : null;
      const endedAt = body.endedAt ? String(body.endedAt) : null;
      if (startedAt && Number.isNaN(new Date(startedAt).getTime())) throw err('Giờ bắt đầu không hợp lệ.');
      if (endedAt && Number.isNaN(new Date(endedAt).getTime())) throw err('Giờ kết thúc không hợp lệ.');
      if (startedAt && endedAt && new Date(endedAt) < new Date(startedAt)) throw err('Giờ kết thúc phải sau giờ bắt đầu.');
      const m = await getMatch(matchId);
      const dur = startedAt && endedAt ? Math.max(0, Math.round((new Date(endedAt).getTime() - new Date(startedAt).getTime()) / 1000)) : null;
      await query(`UPDATE matches SET started_at=$1, ended_at=$2, duration_seconds=$3 WHERE id=$4`, [startedAt, endedAt, dur, matchId]);
      return assembleState();
    }

    case 'resetMatch': {
      const matchId = String(body.matchId ?? '');
      const m = await getMatch(matchId);
      await query(`UPDATE matches SET score_a=NULL, score_b=NULL, status='scheduled', started_at=NULL, ended_at=NULL, duration_seconds=NULL, finished_by=NULL, extended_25=FALSE, toss_winner_team=NULL, toss_choice=NULL, toss_serve_team=NULL, toss_first_server=NULL, toss_first_receiver=NULL WHERE id=$1`, [matchId]);
      await query(`DELETE FROM score_events WHERE match_id=$1`, [matchId]);
      await reevaluatePairing(m.pairing_id);
      return assembleState();
    }

    case 'resetPairing': {
      const pairingId = String(body.pairingId ?? '');
      const ms = await getPairingMatches(pairingId);
      if (ms.length === 0) throw err('Không tìm thấy lượt đấu.');
      await withClient(async (q) => {
        await q('BEGIN');
        try {
          for (const mm of ms) {
            await q(`UPDATE matches SET score_a=NULL, score_b=NULL, status='scheduled', started_at=NULL, ended_at=NULL, duration_seconds=NULL, finished_by=NULL, extended_25=FALSE, toss_winner_team=NULL, toss_choice=NULL, toss_serve_team=NULL, toss_first_server=NULL, toss_first_receiver=NULL WHERE id=$1`, [mm.id]);
            await q(`DELETE FROM score_events WHERE match_id=$1`, [mm.id]);
          }
          await q(`UPDATE pairings SET winner_team_id=NULL, winner_manual=FALSE WHERE id=$1`, [pairingId]);
          await q('COMMIT');
        } catch (e) {
          await q('ROLLBACK');
          throw e;
        }
      });
      return assembleState();
    }

    case 'setPairingWinner': {
      const pairingId = String(body.pairingId ?? '');
      const teamId = body.teamId === null || body.teamId === undefined ? null : Number(body.teamId);
      const { rows } = await query<DbPairing>(`SELECT * FROM pairings WHERE id=$1`, [pairingId]);
      const p = rows[0];
      if (!p) throw err('Không tìm thấy lượt đấu.');
      if (teamId === null) {
        // Xoa chon tay -> cho chay lai theo tran 4 (neu tran 4 da xong).
        const ms = await getPairingMatches(pairingId);
        const m4 = ms.find((x) => x.match_no === 4);
        const carried = carriedFor(ms);
        const { teamA, teamB } = await resolvePairingTeams(pairingId);
        let backfill: number | null = null;
        if (m4 && m4.status === 'finished') {
          const d = displayScore(m4, carried);
          if (d.a != null && d.b != null) {
            // Ca 2 tong deu >= 80 thi phai giu khoa "doi cham 80 truoc":
            // tinh lai tu tong se tra ve doi tong cao hon / thang tran 4,
            // lam mat doi da cham 80 truoc (vd. tong 80-80 ma A cham truoc).
            let w: 'a' | 'b' | null = null;
            if (d.a >= 80 && d.b >= 80) w = await firstTo80Side(pairingId, carried);
            if (w == null) {
              const matchWin = isMatchWon(4, m4.score_a ?? 0, m4.score_b ?? 0, m4.extended_25 === true);
              const byTotal = tieWinnerByTotal(d.a, d.b);
              w = byTotal ?? tieWinnerByHigherTotal(d.a, d.b, matchWin);
            }
            backfill = w === 'a' ? teamA : w === 'b' ? teamB : null;
          }
        }
        await query(`UPDATE pairings SET winner_team_id=$1, winner_manual=FALSE WHERE id=$2`, [backfill, pairingId]);
      } else {
        // Chi duoc chot tay doi thang SAU KHI tran 4 da ket thuc (de sua
        // ket qua). Chot truoc gio mo khoa cap sau (resolveSlot doc
        // winner_team_id) va lam Vinh danh hien sai.
        const ms0 = await getPairingMatches(pairingId);
        const m40 = ms0.find((x) => x.match_no === 4);
        if (!m40 || m40.status !== 'finished') throw err('Chỉ chốt tay đội thắng sau khi trận 4 đã kết thúc. Hãy nhập điểm trận 4 trước.');
        const { teamA, teamB } = await resolvePairingTeams(pairingId);
        if (teamId !== teamA && teamId !== teamB) throw err('Đội thắng phải là 1 trong 2 đội của lượt đấu.');
        await query(`UPDATE pairings SET winner_team_id=$1, winner_manual=TRUE WHERE id=$2`, [teamId, pairingId]);
      }
      return assembleState();
    }

    case 'renamePlayer': {
      const playerId = Number(body.playerId);
      const name = String(body.name ?? '').trim();
      if (!playerId || !name) throw err('Tên vận động viên không được để trống.');
      await getPlayer(playerId);
      await query(`UPDATE players SET name=$1, updated_at=$2 WHERE id=$3`, [name, nowISO(), playerId]);
      return assembleState();
    }

    case 'changePosition': {
      const playerId = Number(body.playerId);
      const position = String(body.position ?? '');
      if (!POSITIONS.includes(position as Position)) throw err('Vị trí không hợp lệ.');
      const p = await getPlayer(playerId);
      if (p.team_id) throw err('Vận động viên đã xếp đội, không đổi được vị trí.');
      await query(`UPDATE players SET position=$1, updated_at=$2 WHERE id=$3`, [position, nowISO(), playerId]);
      return assembleState();
    }

    case 'addPlayer': {
      const name = String(body.name ?? '').trim();
      const position = String(body.position ?? '');
      if (!name) throw err('Tên vận động viên không được để trống.');
      if (!POSITIONS.includes(position as Position)) throw err('Vị trí không hợp lệ.');
      const { rows } = await query<{ c: string }>(`SELECT COUNT(*)::text AS c FROM players WHERE position=$1 AND is_official=TRUE`, [position]);
      const isOfficial = Number(rows[0]?.c ?? 0) < 5;
      const { rows: ins } = await query<{ id: number }>(
        `INSERT INTO players (name, position, is_official, team_id, created_at, updated_at) VALUES ($1,$2,$3,NULL,$4,$4) RETURNING id`,
        [name, position, isOfficial, nowISO()],
      );
      void ins;
      return assembleState();
    }

    case 'replacePlayer': {
      // Thay 1 chinh thuc bang du bi (cung vi tri) hoac ten moi, giu nguyen doi.
      const playerId = Number(body.playerId);
      const replacementId = body.replacementId ? Number(body.replacementId) : null;
      const newName = body.newName ? String(body.newName).trim() : '';
      const p = await getPlayer(playerId);
      if (!p.is_official || !p.team_id) throw err('Chỉ thay được vận động viên chính thức đang ở trong đội.');
      if (replacementId) {
        const rep = await getPlayer(replacementId);
        if (rep.position !== p.position) throw err('Người thay phải cùng vị trí.');
        if (rep.is_official || rep.team_id) throw err('Người thay phải là dự bị chưa xếp đội.');
        await query(`UPDATE players SET is_official=TRUE, team_id=$1, updated_at=$2 WHERE id=$3`, [p.team_id, nowISO(), rep.id]);
        await query(`UPDATE players SET is_official=FALSE, team_id=NULL, updated_at=$1 WHERE id=$2`, [nowISO(), p.id]);
        // Nhat ky boc tham di theo nguoi moi vao doi.
        await query(`UPDATE draw_events SET player_id=$1 WHERE player_id=$2`, [rep.id, p.id]);
      } else if (newName) {
        const { rows: nid } = await query<{ id: number }>(
          `INSERT INTO players (name, position, is_official, team_id, created_at, updated_at) VALUES ($1,$2,TRUE,$3,$4,$4) RETURNING id`,
          [newName, p.position, p.team_id, nowISO()],
        );
        await query(`UPDATE draw_events SET player_id=$1 WHERE player_id=$2`, [nid[0]?.id ?? -1, p.id]);
        await query(`UPDATE players SET is_official=FALSE, team_id=NULL, updated_at=$1 WHERE id=$2`, [nowISO(), p.id]);
      } else {
        throw err('Chọn dự bị hoặc nhập tên mới để thay.');
      }
      return assembleState();
    }

    case 'promotePlayer': {
      // Dua 1 du bi len chinh thuc (nhu demo): chi khi hang do con thieu
      // chinh thuc (< 5) va nguoi do la du bi chua xep doi.
      const playerId = Number(body.playerId);
      const p = await getPlayer(playerId);
      if (p.is_official) throw err('Vận động viên đã là chính thức.');
      if (p.team_id) throw err('Vận động viên đang ở trong đội.');
      const { rows } = await query<{ c: string }>(`SELECT COUNT(*)::text AS c FROM players WHERE position=$1 AND is_official=TRUE`, [p.position]);
      if (Number(rows[0]?.c ?? 0) >= 5) throw err('Hạng này đã đủ 5 chính thức.');
      await query(`UPDATE players SET is_official=TRUE, updated_at=$1 WHERE id=$2`, [nowISO(), playerId]);
      return assembleState();
    }

    case 'deletePlayer': {
      const playerId = Number(body.playerId);
      const p = await getPlayer(playerId);
      if (p.team_id) throw err('Vận động viên đang ở trong đội. Hãy đổi chỗ hoặc đặt lại bốc thăm trước khi xóa.');
      const { rows } = await query<{ c: string }>(`SELECT COUNT(*)::text AS c FROM draw_events WHERE player_id=$1`, [playerId]);
      if (Number(rows[0]?.c ?? 0) > 0) throw err('Vận động viên đã có lượt bốc thăm. Hãy đặt lại bốc thăm trước khi xóa.');
      await query(`DELETE FROM players WHERE id=$1`, [playerId]);
      return assembleState();
    }

    default:
      throw err(`Action không hỗ trợ: ${action}`);
  }
}
