// Cac tab cua web giai dau.
'use client';

import { useEffect, useRef, useState } from 'react';
import {
  CLUB,
  TOURNAMENT,
  MATCH_DEFS,
  POSITION_LABEL,
  POSITIONS,
  buildFlatSchedule,
  computePrizes,
  fmtClock,
  fmtTimeVN,
  matchContentLabel,
  type FullState,
  type MatchState,
  type PairingStage,
  type PairingState,
  type Player,
  type Position,
  type PrizeWinner,
} from '@/lib/tournament';
import { LOGO_DATA_URI } from '@/lib/logo';
import Fireworks from '@/components/Fireworks';

export interface TabProps {
  state: FullState;
  now: number;
  busy: boolean;
  act: (action: string, params?: Record<string, unknown>) => Promise<FullState | null>;
  confirm: (title: string, text: string, onYes: () => void) => void;
  notify: (msg: string, isError?: boolean) => void;
  onDrawn?: (teamId: number, playerName: string) => void;
}

export function Card({ children, className = '', id }: { children: React.ReactNode; className?: string; id?: string }) {
  return <div id={id} className={`rounded-2xl border border-violet-100 bg-white p-4 shadow-sm ${className}`}>{children}</div>;
}

export function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mb-3 text-xl font-extrabold uppercase leading-snug tracking-wide text-[#2a1a4e]">
      <span aria-hidden="true" className="mr-2 inline-block h-2 w-2 rotate-45 rounded-[0.12rem] bg-[#7c3aed] align-[0.08em]" />
      {children}
    </h2>
  );
}

function StatusBadge({ status }: { status: MatchState['status'] }) {
  if (status === 'finished') return <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-700">Đã đấu xong</span>;
  if (status === 'live') return <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-bold text-red-700">Đang đấu</span>;
  return <span className="rounded-full bg-violet-50 px-2 py-0.5 text-xs font-bold text-violet-700">Chưa đấu</span>;
}

function ScoreLine({ m }: { m: MatchState }) {
  if (m.score_a == null || m.score_b == null) return <span className="text-slate-400">–</span>;
  // Chi hien diem RIENG cua tran (tran 4: diem tran 4, cham 21 thang tran).
  // Tong diem hien rieng o duoi (MatchScorer) / dang pill (Lich thi dau)
  // de khong chen chuc, de doc.
  if (m.match_no === 4) {
    return (
      <span className="font-extrabold text-[#2e1065]">
        {m.own_a ?? 0} – {m.own_b ?? 0}
      </span>
    );
  }
  return (
    <span className="font-extrabold text-[#2e1065]">
      {m.score_a} – {m.score_b}
    </span>
  );
}

// Cap da danh xong = tran 4 da ket thuc. Dung cho nhan "Da dau xong" va
// banner vo dich: chi dua vao winner_team_id thi sai khi trong tai chot
// tay doi thang cho cap chua danh, hoac khi tran 4 dang duoc mo lai sua.
function isTieFinished(p: PairingState): boolean {
  return p.matches.find((m) => m.match_no === 4)?.status === 'finished';
}

// BANG THANG CAP — hien to, ro o dau the cap trong tab Nhap diem ngay
// khi tran 4 ket thuc: doi thang (to, vang), doi thua, diem tung tran,
// tong diem va ly do thang (cham 80 truoc hay tong cao hon). De trong tai
// va nguoi xem nhin la hieu ngay, khong phai doc dong chu nho.
function TieWinnerBanner({ p }: { p: PairingState }) {
  const m4 = p.matches.find((m) => m.match_no === 4);
  if (!m4 || m4.status !== 'finished' || m4.score_a == null || m4.score_b == null) return null;
  if (!p.winner_team_id) return null;
  // Doi thang phai la 1 trong 2 doi cua cap — neu khong khop (doi thang
  // mo coi do cap truoc bi sua diem sau khi cap nay da co doi thang),
  // an banner thay vi ghi sai ten doi.
  if (p.winner_team_id !== p.team_a_id && p.winner_team_id !== p.team_b_id) return null;
  const winnerName = p.winner_team_id === p.team_a_id ? p.team_a_name : p.team_b_name;
  const loserName = p.winner_team_id === p.team_a_id ? p.team_b_name : p.team_a_name;
  const totalA = m4.score_a;
  const totalB = m4.score_b;
  // Ly do thang phai tinh theo tong cua DOI THANG, khong phai "co ben nao
  // cham 80": neu doi thang do chot tay ma tong thap hon (vd. 79-81) thi
  // ghi "cham 80 truoc" la sai — doi thang chua tung cham 80.
  const winnerTotal = p.winner_team_id === p.team_a_id ? totalA : totalB;
  const loserTotal = p.winner_team_id === p.team_a_id ? totalB : totalA;
  const reason =
    winnerTotal >= 80
      ? 'Chạm 80 tổng trước'
      : winnerTotal > loserTotal
        ? 'Thắng nhờ tổng cao hơn'
        : 'Do trọng tài quyết định';
  const scoreLine = p.matches
    .map((m) => {
      if (m.score_a == null || m.score_b == null) return '–';
      return m.match_no === 4 ? `${m.own_a ?? 0}–${m.own_b ?? 0}` : `${m.score_a}–${m.score_b}`;
    })
    .join(' · ');
  return (
    <div className="mt-3 rounded-2xl border-2 border-amber-400 bg-gradient-to-r from-amber-50 via-yellow-50 to-amber-50 p-4 text-center shadow-sm">
      <p className="text-xs font-black uppercase tracking-widest text-amber-700">🏆 Đội thắng {p.label}</p>
      <p className="mt-1 text-2xl font-black leading-tight text-amber-800">{winnerName ?? `Đội ${p.winner_team_id}`}</p>
      <p className="text-sm font-bold text-slate-600">thắng {loserName ?? '—'}</p>
      <p className="mt-2 text-sm font-bold text-[#2e1065]">Điểm các trận: {scoreLine}</p>
      <p className="text-sm text-slate-700">
        Tổng điểm {totalA}–{totalB} · {reason}
      </p>
    </div>
  );
}

// Cup vang ve tay (nhu demo): logo Phuc Long khac giua than cup dang
// medallion nho (~57% be ngang than cup), loi lung cung nhip voi cup.
function TrophySvg() {
  return (
    <svg className="trophy-svg trophy-float" viewBox="0 0 120 104" role="img" aria-label="Chiếc cúp vô địch">
      <defs>
        <linearGradient id="tgold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fef3c7" />
          <stop offset=".45" stopColor="#fbbf24" />
          <stop offset=".8" stopColor="#d97706" />
          <stop offset="1" stopColor="#b45309" />
        </linearGradient>
      </defs>
      <path d="M31 20 C13 20 11 45 33 48" fill="none" stroke="url(#tgold)" strokeWidth="6" strokeLinecap="round" />
      <path d="M89 20 C107 20 109 45 87 48" fill="none" stroke="url(#tgold)" strokeWidth="6" strokeLinecap="round" />
      <path d="M28 10 h64 v22 c0 18 -14 30 -32 30 c-18 0 -32 -12 -32 -30 z" fill="url(#tgold)" stroke="#92400e" strokeWidth="1.5" />
      <rect x="53" y="62" width="14" height="12" fill="url(#tgold)" stroke="#92400e" strokeWidth="1.2" />
      <rect x="43" y="74" width="34" height="6" rx="2" fill="url(#tgold)" stroke="#92400e" strokeWidth="1.2" />
      <rect x="33" y="80" width="54" height="10" rx="3" fill="url(#tgold)" stroke="#92400e" strokeWidth="1.2" />
      <rect x="27" y="90" width="66" height="9" rx="3" fill="#92400e" />
      <rect x="45" y="92.5" width="30" height="4" rx="2" fill="#fde68a" opacity=".85" />
    </svg>
  );
}

// Muc VINH DANH — CHI hien khi giai ket thuc han (CK-01 co doi thang),
// o tren dau tien cua Tong quan va Xep hang. Kicker "PHUC LONG
// BADMINTON" + dong ten giai, san khau tim dam, cup vang SVG co logo o
// giua + logo goc phai, buc Nhat/Nhi/Ba (moi giai 1 doi) / Khuyen khich
// (2 doi: doi thua ban ket con lai + doi thua play-off), phao hoa tu ban
// + nut "Ban lai phao hoa". Ten thanh vien chi ten, khong tien to vi tri.
export function HonorsSection({ state }: { state: FullState }) {
  const prizes = computePrizes(state);
  const [burstKey, setBurstKey] = useState(1);
  if (!prizes.allDecided || !prizes.champion) return null;
  const memberNames = (w: PrizeWinner | null): string => {
    if (!w) return '';
    const team = state.teams.find((t) => t.id === w.teamId);
    if (!team) return '';
    return POSITIONS.map((pos) => team.members.find((x) => x.position === pos)?.name)
      .filter((n): n is string => !!n)
      .join(' · ');
  };
  const stepStyle = (rank: '1' | '2' | '3'): React.CSSProperties => {
    if (rank === '1') return { height: '5.4rem', background: 'linear-gradient(180deg,#f59e0b,#b45309)', color: '#451a03', boxShadow: 'inset 0 2px 0 rgba(255,255,255,.45), inset 0 -8px 14px rgba(0,0,0,.25)' };
    if (rank === '2') return { height: '3.7rem', background: 'linear-gradient(180deg,#d1d5db,#6b7280)', color: '#111827', boxShadow: 'inset 0 2px 0 rgba(255,255,255,.6), inset 0 -8px 14px rgba(0,0,0,.25)' };
    return { height: '2.7rem', background: 'linear-gradient(180deg,#d97706,#92400e)', color: '#fff7ed', boxShadow: 'inset 0 2px 0 rgba(255,255,255,.35), inset 0 -8px 14px rgba(0,0,0,.3)' };
  };
  const pod = (w: PrizeWinner | null, rank: '1' | '2' | '3', label: string, delay: string) => {
    if (!w) return null;
    return (
      <div className="honor-in flex min-w-0 flex-col items-center" style={{ animationDelay: delay }}>
        <p className={`text-xs font-black uppercase tracking-[0.18em] ${rank === '1' ? 'text-[#fbbf24]' : 'text-[#d6c9fa]'}`}>{label}</p>
        <p
          className={`mt-1 text-center font-black leading-tight ${
            rank === '1'
              ? 'bg-gradient-to-b from-[#fff7d6] via-[#fcd34d] to-[#d97706] bg-clip-text text-[1.75rem] text-transparent'
              : 'text-xl text-white'
          }`}
        >
          {w.teamName}
        </p>
        <p className="mb-2 mt-1 text-center text-[0.8125rem] font-medium leading-relaxed text-[#cfc2f5]">{memberNames(w)}</p>
        <div className="flex w-full items-start justify-center rounded-t-[0.65rem] pt-1 text-[1.75rem] font-black leading-tight" style={stepStyle(rank)}>
          {rank}
        </div>
      </div>
    );
  };
  return (
    <div className="relative overflow-hidden rounded-3xl border border-amber-500/40 bg-[radial-gradient(130%_95%_at_50%_-10%,#8b5cf6_0%,#6d28d9_48%,#4c1d95_100%)] p-5 text-white shadow-[0_12px_28px_-10px_rgba(76,29,149,0.35)]">
      {/* Logo rong Phuc Long in mo chim giua bang vinh danh (2.0) */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-watermark.png" alt="" aria-hidden="true" className="honors2-wm" />
      <Fireworks burstKey={burstKey} />
      {/* Logo goc phai tren cua bang vinh danh */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={LOGO_DATA_URI} alt="Logo Phúc Long Badminton" className="absolute right-4 top-4 z-[2] h-[3.25rem] w-[3.25rem] rounded-[0.65rem] bg-white object-cover shadow-[0_0_0_2px_rgba(252,211,77,0.55),0_8px_18px_-6px_rgba(0,0,0,0.4)] sm:h-[4.5rem] sm:w-[4.5rem] sm:rounded-[0.9rem]" />
      <div className="relative z-[2] px-1 pb-1 pt-2 text-center">
        <p className="text-xs font-black uppercase tracking-[0.28em] text-amber-300">Phúc Long Badminton</p>
        <h2 className="mt-1 text-center text-[2.25rem] font-black uppercase leading-none tracking-wide text-white [text-shadow:0_2px_0_rgba(0,0,0,0.18),0_10px_30px_rgba(251,191,36,0.3)] sm:text-5xl">Vinh danh</h2>
        <p className="mt-2 text-center text-base font-semibold text-[#e6dcfb]">Giải nội bộ Phúc Long Badminton lần 2 năm 2026</p>
        {/* Cup vang + logo giua than cup */}
        <div className="relative mx-auto mt-1 flex h-[168px] w-[168px] items-center justify-center">
          <div className="trophy-rays" aria-hidden="true" />
          <span className="trophy-pop relative flex items-center justify-center">
            <TrophySvg />
          </span>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <span className="trophy-float absolute left-1/2 top-[41%] z-[2] flex h-[2.15rem] w-[2.15rem] -translate-x-1/2 -translate-y-1/2 items-center justify-center overflow-hidden rounded-full border-[1.5px] border-[#b45309] bg-white shadow-[0_3px_8px_rgba(69,26,3,0.4),inset_0_0_0_2px_#fff,inset_0_0_0_3.5px_rgba(251,191,36,0.6)]">
            <img src={LOGO_DATA_URI} alt="Logo giải" className="h-[84%] w-[84%] object-contain" />
          </span>
        </div>
        {/* Buc 2.0: Nhat len dau tien, roi Nhi, Ba — giong nhau ca mobile lan desktop;
            moi khung phat sang theo mau hang (vang/bac/dong). */}
        <div className="mt-4 flex flex-col gap-3">
          {prizes.champion && (
            <div className="pod-glow-gold rounded-2xl bg-white/[0.06] px-3 py-3">{pod(prizes.champion, '1', 'Giải Nhất · Vô địch', '.15s')}</div>
          )}
          {prizes.runnerUp && (
            <div className="pod-glow-silver rounded-2xl bg-white/[0.06] px-3 py-3">{pod(prizes.runnerUp, '2', 'Giải Nhì', '.35s')}</div>
          )}
          {prizes.third && (
            <div className="pod-glow-bronze rounded-2xl bg-white/[0.06] px-3 py-3">{pod(prizes.third, '3', 'Giải Ba', '.55s')}</div>
          )}
        </div>
        {/* Khuyen khich: dai rieng duoi buc — 2 doi (thua ban ket con lai + thua play-off) */}
        {prizes.consolation.length > 0 && (
          <div className="honor-in mt-4 flex flex-wrap items-baseline justify-center gap-x-2 gap-y-1 rounded-[0.8rem] border border-amber-400/40 bg-white/[0.07] px-3 py-2" style={{ animationDelay: '.75s' }}>
            <span className="text-xs font-black uppercase tracking-[0.16em] text-amber-300">Giải Khuyến khích</span>
            {prizes.consolation.map((w, i) => (
              <span key={w.teamId} className="flex flex-wrap items-baseline gap-x-2">
                {i > 0 && <span className="font-black text-amber-300/70">·</span>}
                <b className="text-base font-black">{w.teamName}</b>
                <span className="text-[0.8125rem] font-medium text-[#cfc2f5]">{memberNames(w)}</span>
              </span>
            ))}
          </div>
        )}
        <div className="mt-4 text-center">
          <button
            onClick={() => setBurstKey((k) => k + 1)}
            className="honor-in rounded-full border border-amber-300/65 bg-amber-400/10 px-5 py-2 text-sm font-black text-amber-200"
            style={{ animationDelay: '.9s' }}
          >
            🎆 Bắn lại pháo hoa
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------- Tab Tong quan (gom Gioi thieu) ----------------
export function OverviewTab({ state, now }: TabProps) {
  const [trailerOk, setTrailerOk] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    fetch('/trailer.mp4', { method: 'HEAD' })
      .then((r) => alive && setTrailerOk(r.ok))
      .catch(() => alive && setTrailerOk(false));
    return () => {
      alive = false;
    };
  }, []);
  const drawn = state.draw_events.length;
  const finished = state.pairings.flatMap((p) => p.matches).filter((m) => m.status === 'finished').length;
  // Dem nguoc toi khai mac 05/12 07:30 (theo demo).
  const target = new Date('2026-12-05T07:30:00+07:00').getTime();
  const diffMs = Math.max(0, target - now);
  const cd = {
    d: Math.floor(diffMs / 86400000),
    h: Math.floor((diffMs % 86400000) / 3600000),
    m: Math.floor((diffMs % 3600000) / 60000),
    s: Math.floor((diffMs % 60000) / 1000),
  };
  return (
    <div className="space-y-4">
      <HonorsSection state={state} />
      {/* Hero 2.0 (theo demo): logo rong in mo chim giua, tieu de lon,
          dem nguoc, chip thong tin, so lieu giai — can giua tren mobile. */}
      <div className="hero2 rounded-2xl p-5 sm:p-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-watermark.png" alt="" aria-hidden="true" className="hero2-wm" />
        <div className="hero2-shade" aria-hidden="true" />
        <div className="hero2-in">
          <div className="hero2-row flex items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={LOGO_DATA_URI} alt="Logo Phúc Long Badminton" className="hero2-logo h-20 w-20 shrink-0 rounded-2xl bg-white object-cover shadow-[0_0_0_2px_rgba(255,255,255,0.28),0_4px_12px_rgba(0,0,0,0.35)]" />
            <div className="min-w-0">
              <h1 className="text-2xl font-extrabold uppercase leading-tight text-white">
                {CLUB.name} <span className="rounded-md bg-amber-400 px-1.5 py-0.5 align-middle text-sm font-black text-[#451a03]">2.0</span>
              </h1>
              <p className="text-sm font-medium text-[#ddd0f7]">{CLUB.since} · {CLUB.system}</p>
              <a href={CLUB.youtube} target="_blank" rel="noreferrer" className="mt-1 inline-block text-sm font-bold text-[#d8b4fe] underline">
                YouTube: {CLUB.youtube.replace('https://www.youtube.com/', '')}
              </a>
            </div>
          </div>
          <p className="mt-4 inline-block rounded-full border border-white/30 bg-white/10 px-3 py-1 text-sm font-bold text-white">🏸 {TOURNAMENT.name}</p>
          <h2 className="mt-2 text-4xl font-black uppercase leading-none text-white sm:text-5xl">
            Cuộc đua <span className="text-amber-400">80 điểm</span>
          </h2>
          <div className="hero2-row mt-4 flex flex-wrap items-center gap-2">
            {[
              ['Ngày', TOURNAMENT.dateLabel],
              ['Khai mạc', `${TOURNAMENT.openingLabel} · Thi đấu ${TOURNAMENT.startLabel}`],
              ['Kết thúc', `${TOURNAMENT.expectedFinish} · Không nghỉ trưa`],
              ['Trọng tài', TOURNAMENT.referee],
              ['Sân', `${TOURNAMENT.courts} sân`],
            ].map(([k, v]) => (
              <span key={k} className="rounded-full border border-white/25 bg-white/10 px-3 py-1 text-sm font-semibold text-white">
                <b className="text-amber-300">{k}:</b> {v}
              </span>
            ))}
          </div>
          {diffMs > 0 ? (
            <div className="hero2-row mt-4 flex flex-wrap gap-2" aria-label="Đếm ngược tới khai mạc">
              {[
                [cd.d, 'ngày'],
                [cd.h, 'giờ'],
                [cd.m, 'phút'],
                [cd.s, 'giây'],
              ].map(([n, l]) => (
                <div key={l as string} className="min-w-[4.5rem] rounded-xl border border-white/25 bg-[rgba(42,6,87,0.55)] px-3 py-2 text-center">
                  <p className="text-2xl font-black leading-none text-white">{String(n).padStart(2, '0')}</p>
                  <p className="mt-1 text-xs font-bold uppercase tracking-wide text-amber-300">{l}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-base font-bold text-amber-300">Giải đấu đang diễn ra — theo dõi Live Score để xem tỉ số trực tiếp.</p>
          )}
          <div className="mt-4 grid grid-cols-2 gap-2 border-t border-white/20 pt-4 sm:grid-cols-4">
            {[
              [`${TOURNAMENT.teams} đội`, `${TOURNAMENT.totalPlayers} vận động viên`],
              [`${TOURNAMENT.pairings} lượt đấu`, `${TOURNAMENT.totalMatches} trận · ${TOURNAMENT.courts} sân`],
              ['Cuộc đua 80', 'Mỗi trận chạm 21 · Lượt chạm 80'],
              [`${finished}/${TOURNAMENT.totalMatches} trận xong`, `Bốc thăm: ${drawn}/15 lượt`],
            ].map(([big, small]) => (
              <div key={big} className="rounded-xl bg-white/[0.07] px-3 py-2 text-center">
                <p className="text-xl font-extrabold leading-tight text-white">{big}</p>
                <p className="mt-0.5 text-xs font-medium leading-relaxed text-[#ddd0f7]">{small}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      <Card>
        <h3 className="mt-1 text-base font-bold uppercase tracking-wide text-[#2a1a4e]">5 cơ sở</h3>
        <ul className="mt-1 space-y-1 text-base leading-relaxed">
          {CLUB.branches.map((b, i) => (
            <li key={i}>
              <span className="font-extrabold text-[#7c3aed]">• </span>
              {b}
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <SectionTitle>Trailer giải đấu</SectionTitle>
        {trailerOk === null && <p className="text-sm text-slate-500">Đang kiểm tra video…</p>}
        {trailerOk === true && (
          <video controls playsInline preload="metadata" src="/trailer.mp4" poster="/logo.png" className="aspect-video w-full rounded-xl bg-black" />
        )}
        {trailerOk === false && (
          <p className="rounded-xl bg-violet-50 p-3 text-sm text-slate-600">
            Video trailer sẽ hiển thị tại đây sau khi ban tổ chức tải file trailer lên (xem hướng dẫn trong README của repo).
          </p>
        )}
      </Card>

      <Card>
        <SectionTitle>Giải đấu đang tổ chức</SectionTitle>
        <p className="text-base font-bold text-[#2e1065]">{TOURNAMENT.name}</p>
        <p className="mt-1 text-sm text-slate-700">Thể thức: {TOURNAMENT.format} — 4 trận đôi mỗi lượt (M1: B1+B2, M2: A+Nữ, M3: B1+Nữ, M4: A+B2). Mỗi trận chạm 21 điểm riêng; đội nào chạm 80 tổng trước thắng lượt.</p>
        <p className="mt-2 text-sm text-slate-700">
          Tiến độ: đã đấu <b>{finished}/{TOURNAMENT.totalMatches}</b> trận · Bốc thăm <b>{drawn}/15</b> lượt{state.draw_status.done ? ' — Đã bốc xong' : ''} · Dự kiến kết thúc {TOURNAMENT.expectedFinish}.
        </p>
      </Card>

      <Card>
        <SectionTitle>Giải thưởng</SectionTitle>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {[
            ['Giải Nhất', 'Cúp + huy chương + phong bì dưới 1 tỷ'],
            ['Giải Nhì', 'Huy chương + phong bì dưới 500 triệu'],
            ['Giải Ba', 'Huy chương + phong bì dưới 200 triệu — đội thua bán kết có tổng điểm cao hơn'],
            ['Giải Khuyến khích', 'Huy chương + 10 cốc bia — 2 đội: đội thua bán kết còn lại + đội thua play-off'],
          ].map(([name, detail]) => (
            <div key={name} className="rounded-xl bg-violet-50 px-3 py-2">
              <p className="text-base font-extrabold text-[#2a1a4e]">{name}</p>
              <p className="mt-0.5 text-sm text-slate-500">{detail}</p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

// ---------------- Tab Nhap doi & VDV ----------------
function PlayerRow({ p, state, act, confirm, notify }: { p: Player } & Pick<TabProps, 'state' | 'act' | 'confirm' | 'notify'>) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(p.name);
  const [replacing, setReplacing] = useState(false);
  const [repId, setRepId] = useState('');
  const [newName, setNewName] = useState('');
  const reserves = state.players.filter((x) => x.position === p.position && !x.is_official && !x.team_id);
  const saveName = async () => {
    if (!name.trim() || name.trim() === p.name) {
      setEditing(false);
      setName(p.name);
      return;
    }
    const s = await act('renamePlayer', { playerId: p.id, name: name.trim() });
    if (s) notify(`Đã đổi tên thành ${name.trim()}.`);
    setEditing(false);
  };
  const doReplace = async () => {
    if (!repId && !newName.trim()) {
      notify('Chọn dự bị hoặc nhập tên mới để thay.', true);
      return;
    }
    const s = await act('replacePlayer', { playerId: p.id, replacementId: repId ? Number(repId) : undefined, newName: newName.trim() || undefined });
    if (s) {
      notify('Đã thay vận động viên, giữ nguyên đội.');
      setReplacing(false);
      setRepId('');
      setNewName('');
    }
  };
  return (
    <div className="rounded-xl border border-violet-100 px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        {editing ? (
          <input value={name} onChange={(e) => setName(e.target.value)} className="min-w-0 flex-1 rounded-lg border border-violet-300 px-2 py-1 text-sm" />
        ) : (
          <span className="font-bold text-slate-800">{p.name}</span>
        )}
        {p.team_id ? (
          <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-bold text-violet-700">Đội {p.team_id}</span>
        ) : (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-500">Chưa xếp đội</span>
        )}
        {p.is_official ? null : <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-700">Dự bị</span>}
        <span className="ml-auto flex gap-1">
          {editing ? (
            <button onClick={saveName} className="rounded-lg bg-[#5011a0] px-2 py-1 text-xs font-bold text-white">Lưu</button>
          ) : (
            <button onClick={() => setEditing(true)} className="rounded-lg bg-violet-100 px-2 py-1 text-xs font-bold text-violet-700">Đổi tên</button>
          )}
          {p.is_official && p.team_id && (
            <button onClick={() => setReplacing(!replacing)} className="rounded-lg bg-violet-100 px-2 py-1 text-xs font-bold text-violet-700">Thay người</button>
          )}
          <button
            onClick={() =>
              confirm('Xóa vận động viên?', `Xóa ${p.name} khỏi danh sách. Chỉ xóa được khi chưa xếp đội và chưa có lượt bốc thăm.`, async () => {
                const s = await act('deletePlayer', { playerId: p.id });
                if (s) notify(`Đã xóa ${p.name}.`);
              })
            }
            className="rounded-lg bg-red-100 px-2 py-1 text-xs font-bold text-red-700"
          >
            Xóa
          </button>
        </span>
      </div>
      {replacing && (
        <div className="mt-2 space-y-2 rounded-lg bg-violet-50 p-2 text-sm">
          <label className="block">
            <span className="font-semibold">Chọn dự bị cùng vị trí</span>
            <select value={repId} onChange={(e) => setRepId(e.target.value)} className="mt-1 w-full rounded-lg border border-violet-300 px-2 py-1">
              <option value="">— Chọn dự bị —</option>
              {reserves.map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="font-semibold">Hoặc nhập tên mới</span>
            <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Tên vận động viên mới" className="mt-1 w-full rounded-lg border border-violet-300 px-2 py-1" />
          </label>
          <button onClick={doReplace} className="rounded-lg bg-[#5011a0] px-3 py-1.5 text-xs font-bold text-white">Xác nhận thay</button>
        </div>
      )}
    </div>
  );
}

export function RosterTab({ state, act, confirm, notify }: TabProps) {
  const [newName, setNewName] = useState('');
  const [newPos, setNewPos] = useState<Position>('A');
  const addPlayer = async () => {
    if (!newName.trim()) {
      notify('Nhập tên vận động viên trước.', true);
      return;
    }
    const s = await act('addPlayer', { name: newName.trim(), position: newPos });
    if (s) {
      notify(`Đã thêm ${newName.trim()} (${POSITION_LABEL[newPos]}).`);
      setNewName('');
    }
  };
  return (
    <div className="space-y-4">
      <Card>
        <SectionTitle>Thêm vận động viên</SectionTitle>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Tên vận động viên" className="flex-1 rounded-xl border border-violet-300 px-3 py-2 text-sm" />
          <select value={newPos} onChange={(e) => setNewPos(e.target.value as Position)} className="rounded-xl border border-violet-300 px-3 py-2 text-sm">
            {POSITIONS.map((pos) => (
              <option key={pos} value={pos}>Vị trí {POSITION_LABEL[pos]}</option>
            ))}
          </select>
          <button onClick={addPlayer} className="rounded-xl bg-[#5011a0] px-4 py-2 text-sm font-bold text-white">Thêm</button>
        </div>
        <p className="mt-2 text-xs text-slate-500">Nếu vị trí đã đủ 5 chính thức, người mới vào danh sách dự bị. Chỉ 5 chính thức mỗi vị trí được bốc thăm.</p>
      </Card>
      {POSITIONS.map((pos) => {
        const list = state.players.filter((p) => p.position === pos);
        const officials = list.filter((p) => p.is_official).length;
        return (
          <Card key={pos}>
            <div className="mb-2 flex items-center gap-2">
              <h3 className="font-extrabold uppercase tracking-wide text-[#2e1065]">Vị trí {POSITION_LABEL[pos]}</h3>
              <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${officials >= 5 ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                {officials}/5 chính thức
              </span>
            </div>
            <div className="space-y-2">
              {list.map((p) => (
                <PlayerRow key={p.id} p={p} state={state} act={act} confirm={confirm} notify={notify} />
              ))}
            </div>
            <div className="mt-2 text-xs text-slate-500">Đổi vị trí chỉ được khi vận động viên chưa xếp đội — dùng nút bên dưới (chọn vị trí mới cho từng người chưa xếp đội).</div>
            <div className="mt-1 flex flex-wrap gap-2">
              {list.filter((p) => !p.team_id).map((p) => (
                <span key={p.id} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 text-xs">
                  {p.name}
                  <select
                    value={p.position}
                    onChange={async (e) => {
                      const s = await act('changePosition', { playerId: p.id, position: e.target.value });
                      if (s) notify(`Đã đổi ${p.name} sang vị trí ${POSITION_LABEL[e.target.value as Position]}.`);
                    }}
                    className="rounded border border-slate-300 bg-white px-1 py-0.5 text-xs"
                  >
                    {POSITIONS.map((pp) => (
                      <option key={pp} value={pp}>{POSITION_LABEL[pp]}</option>
                    ))}
                  </select>
                </span>
              ))}
            </div>
          </Card>
        );
      })}
    </div>
  );
}

// ---------------- Tab Boc tham ----------------
export function DrawTab({ state, act, confirm, notify, onDrawn, busy, now }: TabProps) {
  const [swapA, setSwapA] = useState('');
  const [swapB, setSwapB] = useState('');
  const [showRoster, setShowRoster] = useState(false);
  const [showRosterList, setShowRosterList] = useState(false);
  const [redrawEventId, setRedrawEventId] = useState('');
  // Hieu ung quay ten khi boc tham: quay ten cac VDV con lai cua vong
  // hien tai ~80ms/ten trong ~0.9s roi dung o nguoi boc duoc (du nhanh
  // de khong lam cham buoi boc tham live).
  const [spinning, setSpinning] = useState(false);
  const [spinName, setSpinName] = useState<string | null>(null);
  const [lastDraw, setLastDraw] = useState<{ woman: string; player: string; round: Position; teamId: number; eventId: number } | null>(null);
  // Hop ket qua boc: cuon muot toi day neu no nam ngoai man hinh.
  const resultRef = useRef<HTMLDivElement | null>(null);
  const spinTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(
    () => () => {
      if (spinTimer.current) clearInterval(spinTimer.current);
    },
    [],
  );
  const ds = state.draw_status;
  const currentWoman = ds.round && ds.turn >= 1 && ds.turn <= 5
    ? state.teams[ds.turn - 1]?.members.find((m) => m.position === 'Nu')
    : null;

  const doDraw = async () => {
    if (spinning || busy || ds.done) return;
    // Chi quay ten cac VDV nam con chua duoc boc o vong hien tai.
    const remaining = state.players.filter((p) => p.position === ds.round && !p.team_id);
    if (remaining.length === 0) {
      notify('Không còn vận động viên nào để bốc ở vòng này.', true);
      return;
    }
    setSpinning(true);
    setLastDraw(null);
    let i = Math.floor(Math.random() * remaining.length);
    setSpinName(remaining[i].name);
    spinTimer.current = setInterval(() => {
      i = (i + 1) % remaining.length;
      setSpinName(remaining[i].name);
    }, 80);
    await new Promise((r) => setTimeout(r, 900));
    if (spinTimer.current) {
      clearInterval(spinTimer.current);
      spinTimer.current = null;
    }
    const before = state.draw_events.length;
    const s = await act('drawNext');
    if (s && s.draw_events.length > before) {
      const ev = s.draw_events[s.draw_events.length - 1];
      setSpinName(ev.player_name);
      setLastDraw({ woman: ev.woman_name, player: ev.player_name, round: ev.round, teamId: ev.team_id, eventId: ev.id });
      onDrawn?.(ev.team_id, ev.player_name);
      // Cuon muot hop ket qua vao tam nhin (chi cuon khi can).
      requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
    } else {
      setSpinName(null);
    }
    setSpinning(false);
  };

  const doSwap = async () => {
    if (!swapA || !swapB) {
      notify('Chọn đủ 2 vận động viên để đổi chỗ.', true);
      return;
    }
    const s = await act('swapPlayers', { playerAId: Number(swapA), playerBId: Number(swapB) });
    if (s) {
      notify('Đã đổi chỗ 2 vận động viên.');
      setSwapA('');
      setSwapB('');
    }
  };

  const assignedMen = state.players.filter((p) => p.position !== 'Nu' && p.team_id);
  const swapCandidates = state.players.filter((p) => p.position !== 'Nu' && p.team_id);
  const lastTurnByRound: Record<string, number> = {};
  for (const ev of state.draw_events) lastTurnByRound[ev.round] = Math.max(lastTurnByRound[ev.round] ?? 0, ev.turn);
  const anyMatchStarted = state.pairings.some((p) => p.matches.some((m) => m.status !== 'scheduled'));

  return (
    <div className="space-y-4">
      {/* Nhap doi & VDV — thu gon sau nut "Mo sua doi & VDV" */}
      <Card>
        <button onClick={() => setShowRoster(!showRoster)} className="flex w-full items-center justify-between text-left">
          <span className="text-xl font-extrabold uppercase leading-snug tracking-wide text-[#2a1a4e]">
            <span aria-hidden="true" className="mr-2 inline-block h-2 w-2 rotate-45 rounded-[0.12rem] bg-[#7c3aed] align-[0.08em]" />
            Nhập đội &amp; vận động viên
          </span>
          <span className="rounded-full bg-violet-100 px-3 py-1 text-xs font-bold text-violet-700">{showRoster ? 'Đóng ▲' : 'Mở sửa đội & VĐV ▾'}</span>
        </button>
        {showRoster && (
          <div className="draw-fade-up mt-3 border-t border-violet-100 pt-3">
            <RosterTab state={state} act={act} confirm={confirm} notify={notify} now={now} busy={busy} onDrawn={onDrawn} />
          </div>
        )}
      </Card>

      {/* Bang danh sach VDV & phan hang — an mac dinh, bam moi hien */}
      <Card>
        <button onClick={() => setShowRosterList(!showRosterList)} className="flex w-full items-center justify-between text-left">
          <span className="text-xl font-extrabold uppercase leading-snug tracking-wide text-[#2a1a4e]">
            <span aria-hidden="true" className="mr-2 inline-block h-2 w-2 rotate-45 rounded-[0.12rem] bg-[#7c3aed] align-[0.08em]" />
            Danh sách vận động viên &amp; phân hạng
          </span>
          <span className="rounded-full bg-violet-100 px-3 py-1 text-xs font-bold text-violet-700">{showRosterList ? 'Đóng ▲' : 'Mở xem ▾'}</span>
        </button>
        {showRosterList && (
          <div className="draw-fade-up mt-3 border-t border-violet-100 pt-3">
            <p className="text-sm text-slate-700">
              {state.players.filter((p) => p.is_official).length} vận động viên chính thức · 4 hạng: A, B1, B2, Nữ. Tên đội hiện sau khi vận động viên được bốc thăm.
            </p>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {POSITIONS.map((pos) => {
                const list = state.players
                  .filter((p) => p.position === pos && p.is_official)
                  // Bang Nu xep theo so doi 1 -> 5 (nu la doi truong, da co doi san);
                  // cac hang nam xep theo ten.
                  .sort((a, b) => (pos === 'Nu' ? (a.team_id ?? 99) - (b.team_id ?? 99) : a.name.localeCompare(b.name, 'vi')));
                return (
                  <div key={pos} className="overflow-hidden rounded-2xl border border-violet-200">
                    <div className="flex items-center justify-between bg-[#5011a0] px-3 py-2">
                      <span className="text-sm font-black uppercase tracking-wide text-white">Hạng {POSITION_LABEL[pos]}</span>
                      <span className="rounded-full bg-white/20 px-2 py-0.5 text-xs font-bold text-white">{list.length} VĐV</span>
                    </div>
                    <ul className="divide-y divide-violet-50 bg-white">
                      {list.map((p) => (
                        <li
                          key={p.id}
                          className={`flex items-center justify-between gap-2 px-3 py-2 text-sm transition-colors${
                            lastDraw && lastDraw.player === p.name && lastDraw.round === pos ? ' draw-flash-white' : ''
                          }`}
                        >
                          <span className="font-bold text-[#2a1a4e]">{p.name}</span>
                          <span className={p.team_id ? 'font-semibold text-slate-700' : 'font-medium text-slate-400'}>{p.team_id ? `Đội ${p.team_id}` : 'Chưa bốc'}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Card>
      {ds.blocked_reason && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700">{ds.blocked_reason}</div>
      )}
      <Card>
        <SectionTitle>Bốc thăm chia đội</SectionTitle>
        <p className="text-sm text-slate-700">
          5 nữ bốc thăm trực tiếp: vòng A → vòng B1 → vòng B2, mỗi vòng 5 lượt. Đã bốc <b>{state.draw_events.length}/15</b> lượt.
        </p>
        {ds.done ? (
          <>
            <p className="draw-fade-up mt-3 rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-700">Đã bốc thăm xong 15 lượt — 5 đội đã đủ 4 người.</p>
            {/* 2.0: nut nay CHIA NHANH THAT (khong chi cuon trang): bam la
                xao ngau nhien 3 doi Nhanh 1 + 2 doi Nhanh 2 roi khoa. */}
            {!state.flags.branch_locked && !anyMatchStarted && (
              <button
                onClick={() =>
                  confirm(
                    'Chia nhánh ngẫu nhiên?',
                    'Hệ thống sẽ xáo ngẫu nhiên: 3 đội vào Nhánh 1, 2 đội vào Nhánh 2. Bấm 1 lần là khóa lại — chỉ mở ra khi "Đặt lại bốc thăm".',
                    async () => {
                      const s = await act('randomizeBranches');
                      if (s) notify('Đã chia nhánh ngẫu nhiên.');
                    },
                  )
                }
                className="mt-3 w-full rounded-xl bg-[#f5b921] px-4 py-3 text-base font-black text-[#451a03] shadow-[0_8px_20px_-8px_rgba(185,126,4,0.7)] transition active:scale-[0.98] sm:w-auto"
              >
                Chia nhánh — Xếp nhánh đấu ngay
              </button>
            )}
            {state.flags.branch_locked && (
              <p className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-700">Đã chia nhánh (đã khóa). Muốn chia lại hãy &quot;Đặt lại bốc thăm&quot;.</p>
            )}
            {!state.flags.branch_locked && anyMatchStarted && (
              <p className="mt-3 text-sm text-slate-500">Giải đã bắt đầu, không chia nhánh lại được nữa.</p>
            )}
          </>
        ) : (
          <div className="mt-3">
            <p className="text-sm">
              Lượt tiếp theo: <b>Vòng {ds.round === 'Nu' ? 'Nữ' : ds.round} · Lượt {ds.turn}</b>
              {currentWoman ? <> — <b>{currentWoman.name}</b> (Đội {ds.turn}) bốc</> : null}
            </p>
            <button onClick={doDraw} disabled={busy || spinning} className="mt-2 w-full rounded-xl bg-[#5011a0] px-4 py-3 text-base font-black text-white transition active:scale-[0.98] disabled:opacity-50 sm:w-auto">
              {spinning ? (
                <>
                  <span aria-hidden="true" className="mr-2 inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white align-[-2px]" />
                  Đang bốc thăm…
                </>
              ) : (
                `Bốc thăm lượt ${state.draw_events.length + 1}/15`
              )}
            </button>
            {(spinning || spinName) && (
              <div ref={resultRef} className="draw-fade-up mt-3 rounded-2xl border-2 border-[#5011a0] bg-violet-50 px-4 py-4 text-center">
                <p className="text-xs font-bold uppercase tracking-wide text-violet-600">{spinning ? 'Đang bốc thăm…' : 'Kết quả bốc thăm'}</p>
                <p key={spinning ? 'spin' : lastDraw ? `draw-${lastDraw.eventId}` : 'idle'} className={`mt-1 text-3xl font-black text-[#5011a0]${!spinning && lastDraw ? ' draw-name-pop' : ''}`}>{spinName}</p>
                {!spinning && lastDraw && (
                  <p className="mt-1 text-base font-bold text-[#2e1065]">
                    {lastDraw.woman} bốc được {lastDraw.player} ({lastDraw.round}) — Đội {lastDraw.teamId}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
        <div className="mt-4">
          <button
            onClick={() =>
              confirm(
                'Đặt lại toàn bộ bốc thăm?',
                'Sẽ xóa toàn bộ kết quả bốc thăm, đội đã xếp, nhánh, nhật ký bốc thăm, điểm và kết quả tung xu các trận đã đánh (nếu có) để bốc lại từ đầu; đồng thời mở khóa chia nhánh và "Bốc lại 1 lượt", đưa cả 5 đội về "Chưa xếp nhánh". Dùng để bốc thử thoải mái trước ngày thi đấu, rồi đặt lại trước giờ bốc chính thức.',
                async () => {
                  const s = await act('resetDraw');
                  if (s) {
                    if (spinTimer.current) {
                      clearInterval(spinTimer.current);
                      spinTimer.current = null;
                    }
                    setSpinning(false);
                    setSpinName(null);
                    setLastDraw(null);
                    notify('Đã đặt lại bốc thăm — sẵn sàng bốc lại từ đầu.');
                  }
                },
              )
            }
            className="rounded-xl border-2 border-red-300 bg-red-50 px-4 py-2 text-sm font-bold text-red-700"
          >
            Đặt lại bốc thăm
          </button>
        </div>
      </Card>

      <Card>
        <SectionTitle>Các đội đã bốc</SectionTitle>
        <div className="space-y-3">
          {state.teams.map((t) => (
            <div key={t.id} className="rounded-xl border border-violet-100 p-3">
              <p className="font-extrabold text-[#2e1065]">{t.name}</p>
              <div className="mt-1 grid grid-cols-2 gap-1 text-sm sm:grid-cols-4">
                {POSITIONS.map((pos) => {
                  const m = t.members.find((x) => x.position === pos);
                  const justDrawn = lastDraw?.teamId === t.id && lastDraw?.round === pos;
                  return (
                    <div key={pos} className={`rounded-lg bg-violet-50 px-2 py-1 transition-colors${justDrawn ? ' draw-flash' : ''}`}>
                      <span className="font-bold text-violet-700">{POSITION_LABEL[pos]}: </span>
                      {m ? m.name : <span className="text-slate-400">chưa bốc</span>}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <SectionTitle>Nhật ký bốc thăm</SectionTitle>
        {state.draw_events.length === 0 && <p className="text-sm text-slate-500">Chưa có lượt bốc nào.</p>}
        <ol className="space-y-2">
          {state.draw_events.map((ev) => (
            <li key={ev.id} className={`flex flex-wrap items-center gap-2 rounded-xl bg-violet-50 px-3 py-2 text-sm${lastDraw?.eventId === ev.id ? ' draw-log-in' : ''}`}>
              <span className="font-bold text-[#2e1065]">Vòng {ev.round} · Lượt {ev.turn}</span>
              <span>{ev.woman_name} bốc được <b>{ev.player_name}</b> (Đội {ev.team_id})</span>
            </li>
          ))}
        </ol>
      </Card>

      {/* Boc lai 1 luot: ca giai chi dung 1 lan, chi khi chua co tran nao
          bat dau; chon 1 luot da boc de doi VDV voi luot cuoi cung cua
          cung vong (luot cuoi vong khong boc lai duoc). */}
      {state.draw_events.length > 0 && (
        <Card>
          <SectionTitle>Bốc lại 1 lượt</SectionTitle>
          {state.flags.redraw_used ? (
            <p className="text-sm font-bold text-slate-500">Đã dùng &quot;Bốc lại 1 lượt&quot; rồi (mỗi giải chỉ được 1 lần).</p>
          ) : anyMatchStarted ? (
            <p className="text-sm text-slate-500">Giải đã bắt đầu, không bốc lại được nữa.</p>
          ) : (
            <div className="flex flex-col gap-2 sm:flex-row">
              <select value={redrawEventId} onChange={(e) => setRedrawEventId(e.target.value)} className="flex-1 rounded-xl border border-violet-300 px-3 py-2 text-sm">
                <option value="">— Chọn lượt muốn bốc lại —</option>
                {state.draw_events
                  .filter((ev) => lastTurnByRound[ev.round] !== ev.turn)
                  .map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      Vòng {ev.round} · Lượt {ev.turn} — {ev.woman_name} bốc được {ev.player_name} (Đội {ev.team_id})
                    </option>
                  ))}
              </select>
              <button
                disabled={!redrawEventId}
                onClick={() => {
                  const ev = state.draw_events.find((x) => x.id === Number(redrawEventId));
                  if (!ev) return;
                  confirm(
                    'Bốc lại lượt này?',
                    `Lượt ${ev.turn} vòng ${ev.round} (${ev.woman_name} bốc được ${ev.player_name}) sẽ đổi vận động viên với lượt sau cùng vòng. Chỉ dùng được 1 lần trong cả giải.`,
                    async () => {
                      const s = await act('redrawDraw', { eventId: ev.id });
                      if (s) {
                        notify('Đã bốc lại lượt này.');
                        setRedrawEventId('');
                      }
                    },
                  );
                }}
                className="rounded-xl bg-[#5011a0] px-4 py-2 text-sm font-bold text-white disabled:opacity-40"
              >
                Bốc lại 1 lượt
              </button>
            </div>
          )}
          <p className="mt-2 text-xs text-slate-500">Lượt cuối cùng của mỗi vòng không bốc lại được. Đổi với lượt sau cùng vòng.</p>
        </Card>
      )}

      <Card>
        <SectionTitle>Đổi chỗ 2 vận động viên cùng vị trí</SectionTitle>
        <div className="flex flex-col gap-2 sm:flex-row">
          <select value={swapA} onChange={(e) => setSwapA(e.target.value)} className="flex-1 rounded-xl border border-violet-300 px-3 py-2 text-sm">
            <option value="">— Chọn người thứ nhất —</option>
            {swapCandidates.map((p) => (
              <option key={p.id} value={p.id}>{p.name} ({POSITION_LABEL[p.position]} · Đội {p.team_id})</option>
            ))}
          </select>
          <select value={swapB} onChange={(e) => setSwapB(e.target.value)} className="flex-1 rounded-xl border border-violet-300 px-3 py-2 text-sm">
            <option value="">— Chọn người thứ hai —</option>
            {swapCandidates.map((p) => (
              <option key={p.id} value={p.id}>{p.name} ({POSITION_LABEL[p.position]} · Đội {p.team_id})</option>
            ))}
          </select>
          <button onClick={doSwap} className="rounded-xl bg-[#5011a0] px-4 py-2 text-sm font-bold text-white">Đổi chỗ</button>
        </div>
        <p className="mt-2 text-xs text-slate-500">Chỉ đổi được 2 người cùng vị trí, khác đội. Đã bốc {assignedMen.length} nam vào đội.</p>
      </Card>

      <Card>
        <SectionTitle>Xếp nhánh đấu</SectionTitle>
        <p className="mb-2 text-sm text-slate-600">Nhánh 1 tối đa 3 đội, Nhánh 2 tối đa 2 đội. Xếp sau khi bốc thăm xong.</p>
        {ds.done && !state.flags.branch_locked && !anyMatchStarted && (
          <button
            onClick={() =>
              confirm(
                'Chia nhánh ngẫu nhiên?',
                'Hệ thống sẽ xáo ngẫu nhiên: 3 đội vào Nhánh 1, 2 đội vào Nhánh 2. Bấm 1 lần là khóa lại — chỉ mở ra khi "Đặt lại bốc thăm". Vẫn chỉnh tay từng đội bên dưới trước khi bấm.',
                async () => {
                  const s = await act('randomizeBranches');
                  if (s) notify('Đã chia nhánh ngẫu nhiên.');
                },
              )
            }
            className="draw-fade-up mb-3 w-full rounded-xl bg-[#5011a0] px-4 py-3 text-base font-black text-white transition active:scale-[0.98] sm:w-auto"
          >
            Chia Nhánh
          </button>
        )}
        {ds.done && !state.flags.branch_locked && anyMatchStarted && (
          <p className="mb-2 text-sm text-slate-500">Giải đã bắt đầu, không chia nhánh lại được nữa.</p>
        )}
        {ds.done && state.flags.branch_locked && (
          <p className="draw-fade-up mb-2 rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-700">Đã chia nhánh (đã khóa). Muốn chia lại hãy &quot;Đặt lại bốc thăm&quot;.</p>
        )}
        {!ds.done && <p className="mb-2 text-xs text-slate-500">Bốc thăm xong 15 lượt sẽ hiện nút chia nhánh ngẫu nhiên.</p>}
        <div className="space-y-2">
          {state.teams.map((t) => (
            <div key={t.id} className="flex items-center gap-2 text-sm">
              <span className="w-14 font-bold text-[#2e1065]">{t.name}</span>
              <select
                value={t.branch ?? ''}
                disabled={state.flags.branch_locked}
                onChange={async (e) => {
                  const v = e.target.value === '' ? null : e.target.value;
                  const s = await act('setTeamBranch', { teamId: t.id, branch: v });
                  if (s) notify(v ? `${t.name} vào Nhánh ${v === 'N1' ? '1' : '2'}.` : `${t.name} chưa xếp nhánh.`);
                }}
                className="rounded-lg border border-violet-300 px-2 py-1 disabled:opacity-50"
              >
                <option value="">Chưa xếp nhánh</option>
                <option value="N1">Nhánh 1</option>
                <option value="N2">Nhánh 2</option>
              </select>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

// ---------------- Tab Lich thi dau ----------------
// Luoi san vong nhanh (gio co dinh theo lich da chot): moi o la 1 tran
// (ma luot + so tran) hoac null = "Cho doi chung" (doi chung cua 2 luot
// Nhanh 1 dang ban dau o san ben, khong the co mat o 2 san cung luc).
// Lich bat dau tu Luot 1 (N1-01) luc 08:00; moi luot danh lan luot
// Tran 1 -> Tran 2 -> Tran 3 -> Tran 4. San 1 danh Nhanh 1, San 2 danh
// Nhanh 2; Nhanh 2 xong luc 09:00 thi San 2 phu danh Nhanh 1 luon
// (nhan Luot 3, dan xen voi Luot 2 o San 1). Vong nhanh ket thuc 10:30,
// khong nghi trua — lich chay xuyen suot den chung ket 15:05.
// Nhan noi dung tran (Đôi Nam...) suy tu so tran — xem matchContentLabel.
const BRANCH_GRID: [string, { tie: string; no: number } | null, { tie: string; no: number } | null][] = [
  ['08:00–08:15', { tie: 'N1-01', no: 1 }, { tie: 'N2-01', no: 1 }],
  ['08:15–08:30', { tie: 'N1-01', no: 2 }, { tie: 'N2-01', no: 2 }],
  ['08:30–08:45', { tie: 'N1-01', no: 3 }, { tie: 'N2-01', no: 3 }],
  ['08:45–09:00', { tie: 'N1-01', no: 4 }, { tie: 'N2-01', no: 4 }],
  ['09:00–09:15', { tie: 'N1-02', no: 1 }, null],
  ['09:15–09:30', { tie: 'N1-02', no: 2 }, { tie: 'N1-03', no: 1 }],
  ['09:30–09:45', { tie: 'N1-02', no: 3 }, null],
  ['09:45–10:00', null, { tie: 'N1-03', no: 2 }],
  ['10:00–10:15', { tie: 'N1-02', no: 4 }, { tie: 'N1-03', no: 3 }],
  ['10:15–10:30', null, { tie: 'N1-03', no: 4 }],
];

function GridCell({ cell }: { cell: { tie: string; no: number } | null }) {
  if (!cell) return <td className="whitespace-nowrap bg-violet-50 italic text-slate-500">Chờ đội chung</td>;
  return (
    <td className="whitespace-nowrap font-semibold">
      {cell.tie} · Trận {cell.no}
      <span className="block text-xs font-bold text-[#5011a0]">{matchContentLabel(cell.no)}</span>
    </td>
  );
}

export function ScheduleTab({ state, now }: TabProps) {
  // Lich timeline 2.0 (phuong an demo, khac ban live): thanh tien trinh
  // ngay 08:00 -> 15:05, bo loc theo vong, 32 the tran nhom theo moc
  // gio, mau vien theo vong. Lich chi co sau khi boc tham xong 15/15 VA
  // da chia nhanh (3 doi N1, 2 doi N2).
  const [stageFilter, setStageFilter] = useState<'all' | PairingStage>('all');
  const sched = buildFlatSchedule(state);
  const intro = (
    <Card>
      <p className="text-sm text-slate-700">
        <b>{TOURNAMENT.dateLabel}</b> · Khai mạc <b>{TOURNAMENT.openingLabel}</b> · Bắt đầu <b>{TOURNAMENT.startLabel}</b> · Trọng tài chính <b>{TOURNAMENT.referee}</b> · <b>{TOURNAMENT.courts} sân</b> · Vòng nhánh 08:00–10:30, mỗi trận 15 phút; lịch chạy <b>xuyên suốt, không nghỉ trưa</b> — play-off 10:45, bán kết 12:00–13:40, chung kết 13:55–15:05.
      </p>
      <p className="mt-2 text-sm text-slate-700">
        Giờ hiển thị chỉ là <b>dự kiến</b> — trận có thể nhanh hoặc chậm hơn. Khi trận đầu tiên bắt đầu, giờ bắt đầu thực tế đó làm <b>mốc chuẩn</b> và các trận sau tự dời theo giờ kết thúc thật. Giờ bắt đầu và kết thúc thực tế của mỗi trận được ghi lại vào số liệu.
      </p>
    </Card>
  );
  if (!sched.ready) {
    const msg = !state.draw_status.done
      ? `Chưa có lịch thi đấu. Lịch chỉ được lập sau khi bốc thăm xong 15/15 lượt và chia nhánh xong. Hiện bốc thăm mới được ${sched.drawnCount}/15 lượt — hãy sang tab Bốc thăm để bốc thăm trước, bốc xong bấm Chia Nhánh thì lịch thi đấu mới hiện ở đây.`
      : 'Đã bốc thăm xong 15/15 lượt nhưng chưa chia nhánh. Hãy sang tab Bốc thăm bấm Chia Nhánh (3 đội Nhánh 1, 2 đội Nhánh 2) — chia nhánh xong lịch thi đấu mới hiện ở đây.';
    return (
      <div className="space-y-4">
        {intro}
        <Card>
          <SectionTitle>Lịch thi đấu</SectionTitle>
          <p className="mt-1 text-sm text-slate-600">{msg}</p>
        </Card>
      </div>
    );
  }
  const finishedCount = sched.items.filter(({ m }) => m.status === 'finished').length;
  const liveCount = sched.items.filter(({ m }) => m.status === 'live').length;
  const stageCounts: Record<'all' | PairingStage, number> = {
    all: sched.items.length,
    branch: sched.items.filter(({ p }) => p.stage === 'branch').length,
    playoff: sched.items.filter(({ p }) => p.stage === 'playoff').length,
    semi: sched.items.filter(({ p }) => p.stage === 'semi').length,
    final: sched.items.filter(({ p }) => p.stage === 'final').length,
  };
  const filtered = stageFilter === 'all' ? sched.items : sched.items.filter(({ p }) => p.stage === stageFilter);
  // Nhom theo moc gio du kien (cung gio = 1 nhom, sap theo gio tang dan).
  const groups: { time: string; items: typeof filtered }[] = [];
  for (const it of filtered) {
    const t = fmtTimeVN(it.m.projected_start);
    const g = groups.find((x) => x.time === t);
    if (g) g.items.push(it);
    else groups.push({ time: t, items: [it] });
  }
  return (
    <div className="space-y-4">
      {intro}
      <Card>
        <SectionTitle>Sơ đồ sân vòng nhánh (08:00–10:30)</SectionTitle>
        {/* Bang keo ngang tren dien thoai: min-width du rong de cot gio
            khong bi cat, chu khong xuong dong lung tung. */}
        <div className="overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <table className="w-full min-w-[600px] text-sm">
            <thead>
              <tr className="border-b-2 border-violet-100 bg-violet-50 text-left text-xs font-bold uppercase tracking-wide text-[#2a1a4e]">
                <th className="whitespace-nowrap py-2 pr-2">Giờ</th>
                <th className="whitespace-nowrap py-2 pr-2">Sân 1</th>
                <th className="whitespace-nowrap py-2">Sân 2</th>
              </tr>
            </thead>
            <tbody>
              {BRANCH_GRID.map(([time, c1, c2]) => (
                <tr key={time} className="border-t border-violet-100">
                  <td className="whitespace-nowrap py-1.5 font-black text-[#2e1065]">{time}</td>
                  <GridCell cell={c1} />
                  <GridCell cell={c2} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm">Nội dung từng trận trong mỗi lượt: Trận 1 — {matchContentLabel(1)} · Trận 2 — {matchContentLabel(2)} · Trận 3 — {matchContentLabel(3)} · Trận 4 — {matchContentLabel(4)}.</p>
        <p className="mt-2 text-xs text-slate-500">Lịch bắt đầu từ Lượt 1 lúc 08:00; mỗi lượt đánh lần lượt Trận 1 → Trận 2 → Trận 3 → Trận 4. Sân 1 đánh Nhánh 1, Sân 2 đánh Nhánh 2. Nhánh 2 chỉ có 1 lượt nên xong lúc 09:00 — từ đó Sân 2 phụ đánh Nhánh 1 luôn (nhận Lượt 3, đan xen với Lượt 2 ở Sân 1) để 2 sân chạy liên tục, không trống sân cho đến chung kết. Chỉ có 4 ô “Chờ đội chung”: lúc đó đội chung của 2 lượt Nhánh 1 đang bận đấu ở sân bên, không thể có mặt ở 2 sân cùng lúc.</p>
        <p className="mt-2 text-xs text-slate-500">Không nghỉ trưa — vòng nhánh xong là đánh tiếp luôn. Play-off PO-01: Trận 1 + Trận 2 lúc 10:45 (2 sân), Trận 3 lúc 11:15, Trận 4 lúc 11:40 (kết thúc 11:55). Bán kết: BK-02 Trận 1 + 2 lúc 12:00 · BK-01 Trận 1 + 2 lúc 12:20 · BK-02 Trận 3 lúc 12:40 · BK-01 Trận 3 lúc 13:00 · cả 2 Trận 4 lúc 13:25 (kết thúc 13:40). Chung kết CK-01: Trận 1 + Trận 2 lúc 13:55 · Trận 3 lúc 14:25 · Trận 4 lúc 14:50 (kết thúc 15:05).</p>
      </Card>
      <Card>
        <SectionTitle>Lịch thi đấu — từ trận đầu đến trận cuối</SectionTitle>
        <p className="mb-2 text-sm text-slate-600">
          Toàn bộ 32 trận xếp lần lượt theo giờ bắt đầu dự kiến: các trận đấu trước nằm ở trên, càng xuống dưới càng về cuối ngày, trận cuối cùng là Trận 4 của chung kết. Hai trận cùng giờ chạy song song ở 2 sân.
        </p>
        {/* Thanh tien trinh ngay 08:00 -> 15:05 */}
        <div className="rounded-xl bg-violet-50 px-3 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-bold text-[#2e1065]">
            <span>08:00 — 15:05</span>
            <span>Đã xong {finishedCount}/32 trận{liveCount > 0 ? ` · Đang đấu ${liveCount} trận` : ''}</span>
          </div>
          <div className="dp-track mt-2">
            <div className="dp-fill" style={{ width: `${Math.round((finishedCount / 32) * 100)}%` }} />
          </div>
          <div className="mt-1 flex justify-between text-xs font-semibold text-slate-500">
            <span>08:00</span>
            <span>10:45</span>
            <span>12:00</span>
            <span>13:55</span>
            <span>15:05</span>
          </div>
        </div>
        {/* Bo loc theo vong */}
        <div className="mt-3 flex flex-wrap gap-2">
          {(
            [
              ['all', `Tất cả`],
              ['branch', 'Vòng nhánh'],
              ['playoff', 'Play-off'],
              ['semi', 'Bán kết'],
              ['final', 'Chung kết'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setStageFilter(key)}
              className={`sf-btn${stageFilter === key ? (key === 'final' ? ' on-gold' : ' on') : ''}`}
            >
              {label} {stageCounts[key]}
            </button>
          ))}
        </div>
        {/* Timeline theo moc gio */}
        <div className="mt-4 space-y-5">
          {groups.map((g) => (
            <div key={g.time} className="tl2 relative">
              <span className="tl2-dot" aria-hidden="true" />
              <p className="text-xl font-black text-[#2e1065]">{g.time}</p>
              <div className={`mt-2 grid gap-2 ${g.items.some(({ p }) => p.stage === 'final') ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2'}`}>
                {g.items.map(({ p, m }) => (
                  <div key={m.id}>
                    <div className={`mc2 mc2-stage-${p.stage}`}>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-bold text-violet-800">{p.id} · Trận {m.match_no}</span>
                        <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-bold text-violet-800">{matchContentLabel(m.match_no)}</span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600">Sân {m.court}</span>
                        <span className="ml-auto"><StatusBadge status={m.status} /></span>
                      </div>
                      <p className="mt-2 text-base font-bold text-[#2a1a4e]">{m.pair_a ?? '—'} vs {m.pair_b ?? '—'}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <span className="mc2-score"><ScoreLine m={m} /></span>
                        {m.match_no === 4 && m.score_a != null && m.score_b != null && (
                          <span className="rounded-full bg-[#2a1a4e] px-2 py-0.5 text-xs font-black text-white">Tổng {m.score_a}–{m.score_b}</span>
                        )}
                        {m.status === 'live' && m.started_at && (
                          <span className="text-base font-black text-red-600">{fmtClock(Math.max(0, Math.floor((now - new Date(m.started_at).getTime()) / 1000)))}</span>
                        )}
                        <span className="ml-auto text-sm text-slate-500">
                          – {fmtTimeVN(m.projected_end)}
                          {m.status === 'scheduled' && <span className="ml-1 text-xs">(dự kiến)</span>}
                          {m.status === 'live' && m.started_at && (
                            <span className="ml-1 text-xs font-bold text-amber-700">(bắt đầu thực tế {fmtTimeVN(m.started_at)})</span>
                          )}
                          {m.status === 'finished' && m.duration_seconds != null && (
                            <span className="ml-1 text-xs font-bold text-emerald-700">(thực tế · {fmtClock(m.duration_seconds)})</span>
                          )}
                        </span>
                      </div>
                    </div>
                    {m.match_no === 4 && <TieWinnerBanner p={p} />}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

// ---------------- Tab Live Score theo san ----------------
// Moi san co 1 tran hien tai (dang dau hoac sap dau som nhat). Trong tai
// bam "Toi la trong tai tran nay" de mo khoa bam diem cho dung san do;
// 2 san doc lap. Tung xu that ngoai san, ghi ket qua bang wizard 4 buoc.
function pairMemberNames(state: FullState, p: PairingState, matchNo: number, teamId: number | null): [string | null, string | null] {
  if (!teamId) return [null, null];
  const md = MATCH_DEFS.find((x) => x.no === matchNo);
  if (!md) return [null, null];
  const team = state.teams.find((t) => t.id === teamId);
  if (!team) return [null, null];
  return [
    team.members.find((x) => x.position === md.pair[0])?.name ?? null,
    team.members.find((x) => x.position === md.pair[1])?.name ?? null,
  ];
}

// Tran truoc trong cung luot da xong chua (de biet tran nay co the bat dau).
function predecessorsDone(p: PairingState, m: MatchState): boolean {
  if (m.match_no <= 2) return true;
  if (m.match_no === 3) {
    const m1 = p.matches.find((x) => x.match_no === 1);
    const m2 = p.matches.find((x) => x.match_no === 2);
    return m1?.status === 'finished' && m2?.status === 'finished';
  }
  return p.matches.filter((x) => x.match_no !== 4).every((x) => x.status === 'finished');
}

// Tran chua du dieu kien bat dau (tran 3 can tran 1-2 xong, tran 4 can
// tran 1-3 xong): liet ke tran nao con cho, de hien ngay duoi nut
// "Bat dau tran" tren dien thoai (title tooltip khong xem duoc).
function pendingPredecessors(p: PairingState, m: MatchState): number[] {
  if (m.match_no <= 2) return [];
  const need = m.match_no === 3 ? [1, 2] : [1, 2, 3];
  return need.filter((no) => p.matches.find((x) => x.match_no === no)?.status !== 'finished');
}

function pendingStartReason(p: PairingState, m: MatchState): string | null {
  const pending = pendingPredecessors(p, m);
  if (pending.length === 0) return null;
  const names = pending.map((no) => `Trận ${no}`);
  const joined =
    names.length === 1
      ? names[0]
      : names.length === 2
        ? `${names[0]} và ${names[1]}`
        : `${names.slice(0, -1).join(', ')} và ${names[names.length - 1]}`;
  return `Chờ ${joined} kết thúc`;
}

function findCourtMatch(state: FullState, court: number): { p: PairingState; m: MatchState; upcoming: boolean } | null {
  const all: { p: PairingState; m: MatchState }[] = [];
  for (const p of state.pairings) for (const m of p.matches) all.push({ p, m });
  const live = all.find(({ m }) => m.status === 'live' && m.court === court);
  if (live) return { ...live, upcoming: false };
  const upcoming = all
    .filter(({ p, m }) => m.status === 'scheduled' && m.court === court && p.team_a_id != null && p.team_b_id != null)
    .sort((a, b) => (a.m.projected_start ?? '').localeCompare(b.m.projected_start ?? ''));
  if (upcoming.length > 0) return { ...upcoming[0], upcoming: true };
  return null;
}

function PairNames({ state, p, m, side }: { state: FullState; p: PairingState; m: MatchState; side: 'a' | 'b' }) {
  const teamId = side === 'a' ? p.team_a_id : p.team_b_id;
  const [n1, n2] = pairMemberNames(state, p, m.match_no, teamId);
  if (!n1 && !n2) return <span className="text-slate-400">—</span>;
  const render = (n: string | null) => {
    if (!n) return null;
    const isServer = m.server_name === n;
    return (
      <span
        key={n}
        className={
          isServer
            ? 'rounded-md border-2 border-yellow-500 bg-yellow-300 px-1.5 py-0 font-black text-yellow-950'
            : ''
        }
      >
        {n}
      </span>
    );
  };
  return (
    <span>
      {render(n1)}
      {n1 && n2 ? ' + ' : ''}
      {render(n2)}
    </span>
  );
}

interface WizardState {
  matchId: string;
  pairingId: string;
  step: 1 | 2 | 3 | 4;
  winnerTeam: number | null;
  choice: 'serve' | 'court' | null;
  serveTeam: number | null;
  firstServer: string;
  firstReceiver: string;
}

// Wizard tung xu hien NOI TUYEN trong the san (nhu ban demo): khung tim
// ngay duoi dong "Che do trong tai", thay vi modal phu man hinh.
// Du 4 buoc: doi thang tung xu -> phat cau truoc/chon san -> ai giao dau
// -> ai nhan dau. Nut Quay lai (buoc >1) + Huy.
export function TossWizardInline({
  state,
  wizard,
  setWizard,
  finishWizard,
}: {
  state: FullState;
  wizard: WizardState;
  setWizard: (w: WizardState | null) => void;
  finishWizard: (firstReceiver: string) => void;
}) {
  const pairing = state.pairings.find((pp) => pp.id === wizard.pairingId) ?? null;
  const match = pairing?.matches.find((x) => x.id === wizard.matchId) ?? null;
  if (!pairing || !match) return null;
  const serveTeam =
    wizard.serveTeam ??
    (wizard.choice === 'serve'
      ? wizard.winnerTeam
      : wizard.winnerTeam != null
        ? wizard.winnerTeam === pairing.team_a_id
          ? pairing.team_b_id
          : pairing.team_a_id
        : null);
  const recvTeam = serveTeam != null ? (serveTeam === pairing.team_a_id ? pairing.team_b_id : pairing.team_a_id) : null;
  const otherTeam = wizard.winnerTeam != null ? (wizard.winnerTeam === pairing.team_a_id ? pairing.team_b_id : pairing.team_a_id) : null;
  const otherName = otherTeam === pairing.team_a_id ? pairing.team_a_name : pairing.team_b_name;
  const winnerName = wizard.winnerTeam === pairing.team_a_id ? pairing.team_a_name : pairing.team_b_name;
  const serveName = serveTeam === pairing.team_a_id ? pairing.team_a_name : pairing.team_b_name;
  const recvName = recvTeam === pairing.team_a_id ? pairing.team_a_name : pairing.team_b_name;
  // Nut buoc wizard nhu demo (.wiz-btn): khoi, full-width, chu trai, nen trang.
  const wizBtn =
    'mt-2 block min-h-[3.2rem] w-full rounded-xl border border-violet-200 bg-white px-3 py-3 text-left text-base font-bold text-[#5011a0]';
  return (
    <div className="mt-3 rounded-xl bg-violet-50 px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[0.9375rem] font-extrabold text-[#5011a0]">Ghi kết quả tung xu — Bước {wizard.step}/4</span>
        <span className="flex shrink-0 gap-1.5">
          {wizard.step > 1 && (
            <button
              onClick={() => setWizard({ ...wizard, step: (wizard.step - 1) as 1 | 2 | 3 })}
              className="rounded-lg border border-violet-200 bg-white px-2.5 py-1 text-xs font-bold text-violet-700"
            >
              Quay lại
            </button>
          )}
          <button
            onClick={() => setWizard(null)}
            className="rounded-lg border border-violet-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-500"
          >
            Hủy
          </button>
        </span>
      </div>
      <p className="mt-1 text-xs text-slate-500">Trọng tài tung xu thật ngoài sân, rồi ghi lại kết quả tại đây.</p>
      {wizard.step === 1 && (
        <div>
          <p className="mt-2 text-sm font-bold text-slate-700">Đội nào thắng tung xu?</p>
          {[pairing.team_a_id, pairing.team_b_id].map((tid) =>
            tid != null ? (
              <button key={tid} onClick={() => setWizard({ ...wizard, winnerTeam: tid, step: 2 })} className={wizBtn}>
                {tid === pairing.team_a_id ? pairing.team_a_name : pairing.team_b_name}
              </button>
            ) : null,
          )}
        </div>
      )}
      {wizard.step === 2 && (
        <div>
          <p className="mt-2 text-sm font-bold text-slate-700">{winnerName} thắng tung xu — chọn 1 trong 2:</p>
          <button onClick={() => setWizard({ ...wizard, choice: 'serve', serveTeam: wizard.winnerTeam, step: 3 })} className={wizBtn}>
            Phát cầu trước
          </button>
          <button
            onClick={() =>
              setWizard({
                ...wizard,
                choice: 'court',
                serveTeam: wizard.winnerTeam === pairing.team_a_id ? pairing.team_b_id : pairing.team_a_id,
                step: 3,
              })
            }
            className={wizBtn}
          >
            Chọn sân
          </button>
          <p className="mt-2 text-xs text-slate-500">{otherName} tự nhận phần còn lại.</p>
        </div>
      )}
      {wizard.step === 3 && serveTeam != null && (
        <div>
          <p className="mt-2 text-sm font-bold text-slate-700">Ai giao cầu đầu tiên cho {serveName}?</p>
          {pairMemberNames(state, pairing, match.match_no, serveTeam).map((n) =>
            n ? (
              <button key={n} onClick={() => setWizard({ ...wizard, firstServer: n, step: 4 })} className={wizBtn}>
                {n}
              </button>
            ) : null,
          )}
        </div>
      )}
      {wizard.step === 4 && recvTeam != null && (
        <div>
          <p className="mt-2 text-sm font-bold text-slate-700">Ai nhận cầu đầu tiên cho {recvName}?</p>
          {pairMemberNames(state, pairing, match.match_no, recvTeam).map((n) =>
            n ? (
              <button key={n} onClick={() => finishWizard(n)} className={wizBtn}>
                {n}
              </button>
            ) : null,
          )}
        </div>
      )}
    </div>
  );
}

export function CourtCard({
  court,
  state,
  act,
  confirm,
  notify,
  now,
  isRef,
  onToggleRef,
  onStartMatch,
  onOpenWizard,
  wizard,
  setWizard,
  finishWizard,
}: {
  court: number;
  state: FullState;
  act: TabProps['act'];
  confirm: TabProps['confirm'];
  notify: TabProps['notify'];
  now: number;
  isRef: boolean;
  onToggleRef: () => void;
  onStartMatch: (m: MatchState, p: PairingState) => void;
  onOpenWizard: (m: MatchState, p: PairingState) => void;
  wizard: WizardState | null;
  setWizard: (w: WizardState | null) => void;
  finishWizard: (firstReceiver: string) => void;
}) {
  const found = findCourtMatch(state, court);
  const [showHist, setShowHist] = useState(false);
  if (!found) {
    return (
      <Card>
        <SectionTitle>Sân {court}</SectionTitle>
        <p className="text-sm text-slate-500">Chưa có trận đấu trên sân này.</p>
      </Card>
    );
  }
  const { p, m, upcoming } = found;
  const elapsed = m.status === 'live' && m.started_at ? Math.floor((now - new Date(m.started_at).getTime()) / 1000) : null;
  const ready = predecessorsDone(p, m);
  // Lich su cac tran truoc trong cung luot (de trong tai xem lai nhanh).
  const hist = p.matches
    .filter((x) => x.match_no < m.match_no && x.status === 'finished' && x.score_a != null && x.score_b != null)
    .map((x) => ({ no: x.match_no, a: x.score_a as number, b: x.score_b as number }));
  // Tran 4: ghi chu cham 80 (nhu demo) — doi nao cham 80 truoc thi khoa,
  // chua ai cham thi hien so diem con thieu cua moi doi.
  const m4Note =
    m.match_no === 4 && m.score_a != null && m.score_b != null
      ? (() => {
          const winnerTotal = p.winner_team_id === p.team_a_id ? m.score_a : p.winner_team_id === p.team_b_id ? m.score_b : null;
          const winnerName = p.winner_team_id === p.team_a_id ? p.team_a_name : p.winner_team_id === p.team_b_id ? p.team_b_name : null;
          if (winnerTotal != null && winnerTotal >= 80 && winnerName) return `${winnerName} đã chạm 80 trước`;
          return `Cần chạm 80: ${p.team_a_name ?? '—'} còn ${Math.max(0, 80 - m.score_a)} · ${p.team_b_name ?? '—'} còn ${Math.max(0, 80 - m.score_b)}`;
        })()
      : null;
  const tossServeName = m.toss ? (m.toss.serveTeam === p.team_a_id ? p.team_a_name : p.team_b_name) : null;
  const tossRecvName = m.toss ? (m.toss.serveTeam === p.team_a_id ? p.team_b_name : p.team_a_name) : null;
  const tossOtherId = m.toss ? (m.toss.winnerTeam === p.team_a_id ? p.team_b_id : p.team_a_id) : null;
  return (
    <Card id={`court-card-${court}`} className={m.status === 'live' ? 'border-amber-400' : ''}>
      {/* Header nhu demo: "San X" + chip "N1-01 · Nhanh 1 · Luot 1 · Tran 1" + chip phai Sap dau/Dang dau. */}
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-extrabold text-[#2e1065]">Sân {court}</h3>
        <span className="inline-block whitespace-nowrap rounded-full bg-violet-50 px-2.5 py-0.5 text-xs font-bold text-[#5011a0]">
          {p.id} · {p.label} · Trận {m.match_no}
        </span>
        <span
          className={`ml-auto inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ${
            upcoming ? 'bg-violet-100 text-violet-700' : m.status === 'live' ? 'bg-[#fee2e2] text-[#b91c1c]' : 'bg-emerald-100 text-emerald-700'
          }`}
        >
          {upcoming ? 'Sắp đấu' : m.status === 'live' ? 'Đang đấu' : 'Đã đấu xong'}
        </span>
      </div>
      {hist.length > 0 && (
        <div className="mt-2">
          <button onClick={() => setShowHist((v) => !v)} className="rounded-lg bg-violet-100 px-2 py-1 text-xs font-bold text-violet-700">
            Xem lại
          </button>
          {showHist && (
            <div className="mt-2 space-y-1 rounded-xl bg-violet-50 px-3 py-2 text-sm text-slate-600">
              {hist.map((h) => (
                <p key={h.no}>
                  Trận {h.no}: {p.team_a_name ?? '—'} {h.a}–{h.b} {p.team_b_name ?? '—'}
                </p>
              ))}
            </div>
          )}
        </div>
      )}
      {/* Cap doi 2 cot nhu demo: ten doi dam tim 2 ben, ten cap ben duoi, nguoi giao cau huy hieu vang. */}
      <div className="mt-2 flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-[1.125rem] font-black leading-snug text-[#5011a0]">{p.team_a_name ?? 'Chưa xếp đội'}</p>
          <p className="text-[0.9375rem] font-medium text-slate-700">
            <PairNames state={state} p={p} m={m} side="a" />
          </p>
        </div>
        <div className="min-w-0 flex-1 text-right">
          <p className="text-[1.125rem] font-black leading-snug text-[#5011a0]">{p.team_b_name ?? 'Chưa xếp đội'}</p>
          <p className="text-[0.9375rem] font-medium text-slate-700">
            <PairNames state={state} p={p} m={m} side="b" />
          </p>
        </div>
      </div>
      <div className="mt-2 text-center text-[2.75rem] font-black leading-none text-[#2e1065]">
        {/* key theo diem hien thi: diem doi la React render lai span va chay
            lai animation score-pop (nay nhe ~150ms). Chi o the san. */}
        <span key={`${m.score_a}-${m.score_b}-${m.own_a}-${m.own_b}`} className="score-pop inline-block">
          <ScoreLine m={m} />
        </span>
      </div>
      {m.status === 'live' && elapsed != null && (
        <p className="mt-1 text-center text-[1.125rem] font-extrabold text-[#b91c1c]">Đồng hồ: {fmtClock(elapsed)}</p>
      )}
      {m.match_no === 4 && m.score_a != null && m.score_b != null && m4Note && (
        <p className="mt-1 text-center text-sm font-extrabold text-[#2a1a4e]">
          Tổng {m.score_a}–{m.score_b} · {m4Note}
        </p>
      )}
      {/* Tung xu nhu demo: da ghi thi dong tom tat + nut "Sua lai" (chi khi dang che do trong tai);
          chua ghi thi chi goi y bang chu, nut "Ghi ket qua tung xu" nam trong vung trong tai ben duoi. */}
      {m.toss ? (
        <p className="mt-2 rounded-xl bg-violet-50 px-3 py-2 text-sm">
          <span className="font-bold text-[#2e1065]">Tung xu:</span> Đội {m.toss.winnerTeam} thắng tung xu · {m.toss.choice === 'serve' ? 'chọn phát cầu trước' : 'chọn sân'} · Giao đầu: <b>{m.toss.firstServer}</b> ({tossServeName}) · Nhận đầu: <b>{m.toss.firstReceiver}</b> ({tossRecvName})
          {m.toss.choice === 'serve' ? ` · Đội ${tossOtherId} chọn sân` : ` · ${tossServeName} phát cầu trước`}
          {isRef && (
            <button onClick={() => onOpenWizard(m, p)} className="ml-2 font-bold text-violet-700 underline">
              Sửa lại
            </button>
          )}
        </p>
      ) : (
        m.status !== 'scheduled' && <p className="mt-2 text-xs text-slate-500">Ghi tung xu để hiện người giao cầu.</p>
      )}
      {/* Che do trong tai theo san */}
      {!isRef ? (
        <button onClick={onToggleRef} className="mt-3 w-full rounded-xl bg-[#5011a0] px-4 py-2.5 text-sm font-black text-white">
          Tôi là trọng tài trận này
        </button>
      ) : (
        <div className="mt-3 space-y-2 rounded-xl border border-violet-200 bg-violet-50/60 p-3">
          <div className="flex items-center justify-between">
            <span className="rounded-full bg-[#b91c1c] px-3 py-1 text-xs font-extrabold text-white">Chế độ trọng tài</span>
            <button onClick={onToggleRef} className="rounded-lg border border-violet-200 bg-white px-2.5 py-1 text-xs font-bold text-violet-700">
              Khóa lại
            </button>
          </div>
          {/* Wizard tung xu noi tuyen trong the san (nhu demo): mo khi trong
              tai bam "Tung xu truoc khi bat dau" (tran sap dau) hoac
              "Ghi ket qua tung xu" (tran dang dau chua ghi tung xu). */}
          {wizard && wizard.matchId === m.id ? (
            <TossWizardInline state={state} wizard={wizard} setWizard={setWizard} finishWizard={finishWizard} />
          ) : (
            !m.toss &&
            !upcoming && (
              <button onClick={() => onOpenWizard(m, p)} className="w-full rounded-xl border border-violet-300 bg-white px-4 py-2.5 text-sm font-bold text-[#5011a0]">
                Ghi kết quả tung xu
              </button>
            )
          )}
          {upcoming ? (
            wizard && wizard.matchId === m.id ? null : !m.toss ? (
              // Chua tung xu: chi hien nut mo wizard tung xu — trong tai
              // phai ghi tung xu xong moi thay nut "Bat dau tran".
              <button onClick={() => onOpenWizard(m, p)} className="w-full rounded-xl bg-[#5011a0] px-4 py-2.5 text-sm font-black text-white">
                Tung xu trước khi bắt đầu
              </button>
            ) : (
              <>
                <button onClick={() => onStartMatch(m, p)} disabled={!ready} title={ready ? '' : 'Chờ trận trước trong lượt kết thúc'} className="w-full rounded-xl bg-[#5011a0] px-4 py-2.5 text-sm font-black text-white disabled:opacity-40">
                  Bắt đầu trận
                </button>
                {!ready && pendingStartReason(p, m) && <p className="mt-1 text-center text-xs text-slate-500">{pendingStartReason(p, m)}</p>}
              </>
            )
          ) : (
            <>
              {/* Ban bam diem trong tai: luoi 2 cot theo 2 doi — moi cot: ten
                  doi o tren, nut +1 TO phia tren, nut −1 ngay duoi +1 cung doi;
                  nut Hoan tac tach rieng 1 hang full-width o duoi cung.
                  touch-manipulation chong phong to khi bam nhanh lien tuc. */}
              <div className="mx-auto grid max-w-xl grid-cols-2 gap-2">
                <div className="flex min-w-0 flex-col gap-2">
                  <p className="text-center text-sm font-extrabold text-violet-700">{p.team_a_name ?? '—'}</p>
                  <button onClick={() => act('tapScore', { matchId: m.id, side: 'a', delta: 1 })} className="min-h-[4.6rem] w-full touch-manipulation rounded-xl bg-[#5011a0] text-3xl font-black text-white transition active:scale-[0.97]">+1</button>
                  <button onClick={() => act('tapScore', { matchId: m.id, side: 'a', delta: -1 })} className="min-h-[3.1rem] w-full touch-manipulation rounded-xl bg-violet-100 text-xl font-bold text-violet-700 transition active:scale-[0.95]">−1</button>
                </div>
                <div className="flex min-w-0 flex-col gap-2">
                  <p className="text-center text-sm font-extrabold text-violet-700">{p.team_b_name ?? '—'}</p>
                  <button onClick={() => act('tapScore', { matchId: m.id, side: 'b', delta: 1 })} className="min-h-[4.6rem] w-full touch-manipulation rounded-xl bg-[#5011a0] text-3xl font-black text-white transition active:scale-[0.97]">+1</button>
                  <button onClick={() => act('tapScore', { matchId: m.id, side: 'b', delta: -1 })} className="min-h-[3.1rem] w-full touch-manipulation rounded-xl bg-violet-100 text-xl font-bold text-violet-700 transition active:scale-[0.95]">−1</button>
                </div>
              </div>
              <button onClick={() => act('undoLastPoint', { matchId: m.id })} className="mx-auto mt-2 block min-h-11 w-full max-w-xl touch-manipulation rounded-xl bg-violet-100 text-sm font-bold text-violet-700 transition active:scale-[0.95]">Hoàn tác</button>
              {/* 2.0: khong co nhap diem tay o the san — nhap tay chi o muc
                  "Nhap diem tay" rieng trong tab Nhap diem. */}
              {m.status === 'live' && (
                <button onClick={() => act('endMatch', { matchId: m.id })} className="mt-2 w-full rounded-xl bg-[#5011a0] px-4 py-2.5 text-sm font-bold text-white">
                  Kết thúc trận
                </button>
              )}
            </>
          )}
        </div>
      )}
    </Card>
  );
}

export function LiveScoreTab({ state, act, confirm, notify, now }: TabProps) {
  const [refMode, setRefMode] = useState<Record<number, boolean>>({ 1: false, 2: false });
  const [showEntry, setShowEntry] = useState(false);
  const [wizard, setWizard] = useState<WizardState | null>(null);
  // Khi the san chuyen sang tran moi (tran cu ket thuc), dua che do trong
  // tai ve trang thai ban dau: trong tai phai bam lai "Toi la trong tai
  // tran nay" roi tung xu, bat dau tran nhu mot tran moi. Truoc day
  // refMode khoa theo san nen tran moi van hien bang trong tai cu
  // (khong tro lai trang thai cu) — trong tai quen bam lai tu dau.
  const courtMatchId1 = findCourtMatch(state, 1)?.m.id ?? null;
  const courtMatchId2 = findCourtMatch(state, 2)?.m.id ?? null;
  const prevCourtMatchIds = useRef<{ 1: string | null; 2: string | null }>({ 1: courtMatchId1, 2: courtMatchId2 });
  useEffect(() => {
    const prev = prevCourtMatchIds.current;
    const next = { 1: courtMatchId1, 2: courtMatchId2 };
    (Object.keys(next) as unknown as (1 | 2)[]).forEach((court) => {
      if (prev[court] !== null && prev[court] !== next[court]) {
        setRefMode((r) => ({ ...r, [court]: false }));
        setWizard((w) => (w && w.matchId === prev[court] ? null : w));
      }
    });
    prevCourtMatchIds.current = next;
  }, [courtMatchId1, courtMatchId2]);
  // Khoa trong tai cho ca muc "Nhap diem (day du 8 luot dau)": chi mo
  // khi it nhat 1 san da bat che do trong tai (giong the san). Chua co
  // san nao bat thi muc nay chi xem — khong bam diem duoc.
  const anyRef = !!(refMode[1] || refMode[2]);

  // Mo wizard tung xu: nhu demo, mo wizard cung bat che do trong tai cua
  // san do (de khung wizard noi tuyen trong the san luon hien).
  const openWizard = (m: MatchState, p: PairingState) => {
    setRefMode((r) => ({ ...r, [m.court]: true }));
    setWizard({
      matchId: m.id,
      pairingId: p.id,
      step: 1,
      winnerTeam: m.toss?.winnerTeam ?? null,
      choice: m.toss?.choice ?? null,
      serveTeam: m.toss?.serveTeam ?? null,
      firstServer: m.toss?.firstServer ?? '',
      firstReceiver: m.toss?.firstReceiver ?? '',
    });
  };

  // Bat/tat che do trong tai cua 1 san. Khi BAT (dang tat -> bat) ma tran
  // ke tiep tren san do chua co ket qua tung xu thi mo wizard tung xu
  // ngay — trong tai lam tung xu truoc khi bam "Bat dau tran".
  // Quy tac tung-xu-truoc (03/12): trong tai khong the bat dau tran khi
  // chua ghi tung xu, de khong quen buoc tung xu.
  const toggleRef = (court: number) => {
    const turningOn = !refMode[court];
    setRefMode((r) => ({ ...r, [court]: !r[court] }));
    if (!turningOn) return;
    const found = findCourtMatch(state, court);
    if (found && found.upcoming && !found.m.toss) {
      openWizard(found.m, found.p);
    }
  };

  // "Bat dau tran" chi mo khi tran da co ket qua tung xu. Chua co thi mo
  // wizard tung xu truoc va dung lai (trong tai ghi tung xu xong moi bam
  // "Bat dau tran"). Ap dung ca nut o the san lan nut o muc Nhap diem.
  const startMatchAndWizard = async (m: MatchState, p: PairingState) => {
    if (!m.toss) {
      openWizard(m, p);
      notify('Ghi kết quả tung xu trước khi bắt đầu trận.');
      return;
    }
    const s = await act('startMatch', { matchId: m.id });
    if (!s) return;
    notify('Đã bắt đầu trận.');
  };

  // Khi wizard moi mo (vd bam "Bat dau tran" tu muc Nhap diem o duoi trang),
  // cuon the san chua tran do vao tam nhin de trong tai thay wizard ngay.
  const prevWizardMatchId = useRef<string | null>(null);
  useEffect(() => {
    const id = wizard?.matchId ?? null;
    if (id && id !== prevWizardMatchId.current) {
      const court = state.pairings.flatMap((pp) => pp.matches).find((x) => x.id === id)?.court;
      const el =
        (court != null ? document.getElementById(`court-card-${court}`) : null) ??
        document.getElementById('wizard-fallback-card');
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    prevWizardMatchId.current = id;
  }, [wizard, state.pairings]);

  // Doi phat cau suy tu lua chon o buoc 2: chon "phat cau truoc" thi doi
  // thang phat; chon "chon san" thi doi thua phat.
  const wizardPairingForFinish = wizard ? state.pairings.find((pp) => pp.id === wizard.pairingId) ?? null : null;
  const wizardServeTeam =
    wizard?.serveTeam ??
    (wizard?.choice === 'serve'
      ? wizard?.winnerTeam
      : wizard?.winnerTeam != null && wizardPairingForFinish
        ? wizard.winnerTeam === wizardPairingForFinish.team_a_id
          ? wizardPairingForFinish.team_b_id
          : wizardPairingForFinish.team_a_id
        : null);

  const finishWizard = async (firstReceiver: string) => {
    if (!wizard || !wizard.winnerTeam || !wizard.choice || !wizardServeTeam || !wizard.firstServer || !firstReceiver) return;
    const s = await act('setToss', {
      matchId: wizard.matchId,
      winnerTeam: wizard.winnerTeam,
      choice: wizard.choice,
      serveTeam: wizardServeTeam,
      firstServer: wizard.firstServer,
      firstReceiver,
    });
    if (s) {
      notify('Đã ghi kết quả tung xu.');
      setWizard(null);
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <p className="text-sm text-slate-700">
          Trọng tài chính: <b>{state.meta.referee}</b>. Mỗi sân có 1 trọng tài: bấm <b>&quot;Tôi là trọng tài trận này&quot;</b> để mở khóa bấm điểm cho đúng sân đó. Tên người giao cầu được <b>bôi đen</b> theo luật giao cầu đôi — ghi tung xu để hiện người giao cầu.
        </p>
      </Card>

      <CourtCard
        court={1}
        state={state}
        act={act}
        confirm={confirm}
        notify={notify}
        now={now}
        isRef={!!refMode[1]}
        onToggleRef={() => toggleRef(1)}
        onStartMatch={startMatchAndWizard}
        onOpenWizard={openWizard}
        wizard={wizard}
        setWizard={setWizard}
        finishWizard={finishWizard}
      />
      <CourtCard
        court={2}
        state={state}
        act={act}
        confirm={confirm}
        notify={notify}
        now={now}
        isRef={!!refMode[2]}
        onToggleRef={() => toggleRef(2)}
        onStartMatch={startMatchAndWizard}
        onOpenWizard={openWizard}
        wizard={wizard}
        setWizard={setWizard}
        finishWizard={finishWizard}
      />

      {/* Du phong: wizard dang mo nhung khong the san nao hien tran do
          (vd tran vua ket thuc o dien thoai khac) — van hien wizard de
          trong tai hoan tat hoac huy, tranh ket cung. */}
      {wizard &&
        ![findCourtMatch(state, 1)?.m.id, findCourtMatch(state, 2)?.m.id].includes(wizard.matchId) && (
          <Card id="wizard-fallback-card">
            <TossWizardInline state={state} wizard={wizard} setWizard={setWizard} finishWizard={finishWizard} />
          </Card>
        )}

      {/* Nhap diem day du — thu gon sau nut "Mo nhap diem" */}
      <Card>
        <button onClick={() => setShowEntry(!showEntry)} className="flex w-full items-center justify-between text-left">
          <span className="text-xl font-extrabold uppercase leading-snug tracking-wide text-[#2a1a4e]">
            <span aria-hidden="true" className="mr-2 inline-block h-2 w-2 rotate-45 rounded-[0.12rem] bg-[#7c3aed] align-[0.08em]" />
            Nhập điểm (đầy đủ 8 lượt đấu)
          </span>
          <span className="rounded-full bg-violet-100 px-3 py-1 text-xs font-bold text-violet-700">{showEntry ? 'Đóng ▲' : 'Mở nhập điểm ▾'}</span>
        </button>
        {showEntry && (
          <div className="mt-3 border-t border-violet-100 pt-3">
            <ScoringTab state={state} act={act} confirm={confirm} notify={notify} now={now} busy={false} onStartMatch={startMatchAndWizard} anyRef={anyRef} />
          </div>
        )}
      </Card>

    </div>
  );
}

// ---------------- Tab Nhap diem ----------------
function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function MatchScorer({ m, p, act, confirm, notify, now, onStartMatch, anyRef = false }: { m: MatchState; p: PairingState; act: TabProps['act']; confirm: TabProps['confirm']; notify: TabProps['notify']; now: number; onStartMatch: (m: MatchState, p: PairingState) => void; anyRef?: boolean }) {
  // 2.0: the tran nay KHONG co o nhap diem tay — nhap tay chi o muc
  // "Nhap diem tay" rieng (ManualEntrySection) o cuoi tab Nhap diem.
  const [editing, setEditing] = useState(false);
  const [startT, setStartT] = useState(toLocalInput(m.started_at));
  const [endT, setEndT] = useState(toLocalInput(m.ended_at));
  useEffect(() => {
    setStartT(toLocalInput(m.started_at));
    setEndT(toLocalInput(m.ended_at));
  }, [m.started_at, m.ended_at]);
  const elapsed = m.status === 'live' && m.started_at ? Math.floor((now - new Date(m.started_at).getTime()) / 1000) : null;
  // Khoa trong tai: muc Nhap diem day du chi mo khi it nhat 1 san da
  // bat che do trong tai (anyRef tu LiveScoreTab). Chua bat thi tat ca
  // nut bam diem / nhap tay / bat dau / ket thuc / mo lai / sua gio /
  // dat lai deu bi vo hieu — chi xem. Chi khoa o tang UI, server van
  // cho phep (thiet ke loose da chot).
  const locked = !anyRef;
  // Ly do khoa nut "Bat dau tran" cua tran 3/4 (tran truoc chua xong).
  const startReason = m.status === 'scheduled' ? pendingStartReason(p, m) : null;
  // Nhan tran nhu demo: "Trận 1 (B1+B2)" … "Trận 4 (A+B2) · Đua 80".
  const md = MATCH_DEFS.find((x) => x.no === m.match_no);
  const compLabel = md
    ? `Trận ${md.no} (${POSITION_LABEL[md.pair[0]]}+${POSITION_LABEL[md.pair[1]]})${md.no === 4 ? ' · Đua 80' : ''}`
    : `Trận ${m.match_no}`;
  const saveTimes = async () => {
    const s = await act('setMatchTimes', {
      matchId: m.id,
      startedAt: startT ? new Date(startT).toISOString() : null,
      endedAt: endT ? new Date(endT).toISOString() : null,
    });
    if (s) {
      notify('Đã lưu giờ trận đấu.');
      setEditing(false);
    }
  };
  return (
    <div className="rounded-xl border border-violet-100 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-bold text-[#2e1065]">{compLabel} · Sân {m.court}</span>
        <StatusBadge status={m.status} />
        <span className="ml-auto text-sm font-semibold text-slate-600">
          {m.status === 'live' && elapsed != null ? `Đồng hồ: ${fmtClock(elapsed)}` : m.duration_seconds != null ? `Thời lượng: ${fmtClock(m.duration_seconds)}` : `Dự kiến ${fmtTimeVN(m.projected_start)}`}
        </span>
      </div>
      <p className="mt-1 text-sm">{m.pair_a ?? 'Chưa xếp đội'} vs {m.pair_b ?? 'Chưa xếp đội'}</p>
      {m.match_no === 4 && !predecessorsDone(p, m) && (
        <p className="text-xs text-slate-500">Bấm điểm trận 4 (+1/−1) chỉ mở khi 3 trận đầu đã kết thúc. Cần nhập hoặc sửa điểm tay thì xuống mục Nhập điểm tay riêng bên dưới.</p>
      )}
      {m.match_no === 4 && <p className="text-xs text-slate-500">Trận 4 chạm 21 là thắng trận. Đội nào chạm 80 tổng trước thì thắng lượt.</p>}
      {/* Phan bam diem chi mo SAU KHI tran bat dau (trong tai > tung xu >
          "Bat dau tran" roi moi bam duoc diem). Tran chua dau chi hien diem. */}
      {m.status !== 'scheduled' ? (
        <div className="mt-2 flex items-center gap-2">
          <button disabled={locked} onClick={() => act('tapScore', { matchId: m.id, side: 'a', delta: 1 })} className="h-11 flex-1 rounded-xl bg-[#5011a0] text-lg font-black text-white transition active:scale-[0.97] disabled:opacity-40">+1</button>
          <span className="w-28 text-center text-2xl font-black text-[#2e1065]"><ScoreLine m={m} /></span>
          <button disabled={locked} onClick={() => act('tapScore', { matchId: m.id, side: 'b', delta: 1 })} className="h-11 flex-1 rounded-xl bg-[#5011a0] text-lg font-black text-white transition active:scale-[0.97] disabled:opacity-40">+1</button>
        </div>
      ) : (
        <>
          <div className="mt-2 text-center text-2xl font-black text-[#2e1065]"><ScoreLine m={m} /></div>
          <p className="mt-1 text-center text-xs text-slate-500">Trận chưa bắt đầu — bấm "Bắt đầu trận" (sau khi tung xu) để mở phần bấm điểm.</p>
        </>
      )}
      {m.match_no === 4 && m.score_a != null && m.score_b != null && (
        <div className="mt-2 rounded-xl bg-violet-50 px-3 py-2 text-center">
          <span className="text-base font-extrabold text-[#2e1065]">Tổng điểm: {m.score_a} – {m.score_b}</span>
          <span className="ml-2 text-xs font-semibold text-slate-500">(điểm gốc {m.carried_a}–{m.carried_b})</span>
        </div>
      )}
      {m.status !== 'scheduled' && (
        <div className="mt-1 flex items-center gap-2">
          <button disabled={locked} onClick={() => act('tapScore', { matchId: m.id, side: 'a', delta: -1 })} className="h-9 flex-1 rounded-xl bg-violet-100 text-sm font-bold text-violet-700 transition active:scale-[0.95] disabled:opacity-40">−1 bên trái</button>
          <button disabled={locked} onClick={() => act('undoLastPoint', { matchId: m.id })} className="h-9 flex-1 rounded-xl bg-violet-100 text-sm font-bold text-violet-700 transition active:scale-[0.95] disabled:opacity-40">Hoàn tác điểm</button>
          <button disabled={locked} onClick={() => act('tapScore', { matchId: m.id, side: 'b', delta: -1 })} className="h-9 flex-1 rounded-xl bg-violet-100 text-sm font-bold text-violet-700 transition active:scale-[0.95] disabled:opacity-40">−1 bên phải</button>
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {m.status === 'scheduled' && <button disabled={locked || !!startReason} onClick={() => onStartMatch(m, p)} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-bold text-white disabled:opacity-40">Bắt đầu trận</button>}
        {m.status === 'live' && <button disabled={locked} onClick={() => act('endMatch', { matchId: m.id })} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-bold text-white disabled:opacity-40">Kết thúc trận</button>}
        {m.status === 'finished' && (
          <button disabled={locked} onClick={() => act('reopenMatch', { matchId: m.id })} className="rounded-lg bg-amber-500 px-3 py-1.5 text-sm font-bold text-white disabled:opacity-40">Mở lại trận</button>
        )}
      </div>
      {startReason && <p className="mt-1 text-xs text-slate-500">{startReason}</p>}
      <div className="mt-2 text-sm">
        <button disabled={locked} onClick={() => setEditing(!editing)} className="font-semibold text-violet-700 underline disabled:opacity-40">Sửa giờ bắt đầu / kết thúc</button>
        {editing && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <label className="text-xs">Bắt đầu <input disabled={locked} type="datetime-local" value={startT} onChange={(e) => setStartT(e.target.value)} className="rounded-lg border border-violet-300 px-2 py-1" /></label>
            <label className="text-xs">Kết thúc <input disabled={locked} type="datetime-local" value={endT} onChange={(e) => setEndT(e.target.value)} className="rounded-lg border border-violet-300 px-2 py-1" /></label>
            <button disabled={locked} onClick={saveTimes} className="rounded-lg bg-[#5011a0] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40">Lưu giờ</button>
          </div>
        )}
        <button
          disabled={locked}
          onClick={() => confirm('Đặt lại trận này?', 'Xóa điểm, giờ bắt đầu/kết thúc và thời lượng của riêng trận này, về trạng thái chưa đấu.', async () => {
            const s = await act('resetMatch', { matchId: m.id });
            if (s) notify('Đã đặt lại trận này.');
          })}
          className="ml-3 font-semibold text-red-600 underline disabled:opacity-40"
        >
          Đặt lại trận này
        </button>
      </div>
    </div>
  );
}

// ---------------- Muc Nhap diem tay RIENG (2.0) ----------------
// Chi co o day: chon 1 tran trong 32 tran roi nhap tay. Khong co o nhap
// tay trong the san trong tai hay trong the tran o tren. Thu gon sau nut
// "Mo nhap diem tay", mo ra la nhap duoc ngay (van khoa theo che do
// trong tai nhu muc Nhap diem — giong ban live).
function ManualEntrySection({ state, act, confirm, notify, anyRef = false }: Pick<TabProps, 'state' | 'act' | 'confirm' | 'notify'> & { anyRef?: boolean }) {
  const all = state.pairings.flatMap((p) => p.matches.map((m) => ({ p, m })));
  const firstOpen = all.find(({ m }) => m.status !== 'finished') ?? all[0];
  const [open, setOpen] = useState(false);
  const [selId, setSelId] = useState(firstOpen ? firstOpen.m.id : '');
  const sel = all.find(({ m }) => m.id === selId) ?? firstOpen;
  const [inA, setInA] = useState(sel ? (sel.m.own_a == null ? '' : String(sel.m.own_a)) : '');
  const [inB, setInB] = useState(sel ? (sel.m.own_b == null ? '' : String(sel.m.own_b)) : '');
  // Doi tran chon: nap lai diem hien tai cua tran do vao 2 o nhap.
  const pickMatch = (id: string) => {
    setSelId(id);
    const next = all.find(({ m }) => m.id === id);
    if (next) {
      setInA(next.m.own_a == null ? '' : String(next.m.own_a));
      setInB(next.m.own_b == null ? '' : String(next.m.own_b));
    }
  };
  if (!sel) return null;
  const save = async () => {
    if (inA === '' && inB === '') {
      confirm('Xóa trắng điểm trận này?', 'Trận sẽ về trạng thái chưa đấu, không điểm, không giờ.', async () => {
        const s = await act('setContentScore', { matchId: sel.m.id, scoreA: null, scoreB: null });
        if (s) notify('Đã xóa điểm trận này.');
      });
      return;
    }
    const a = Number(inA);
    const b = Number(inB);
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0) {
      notify('Điểm phải là số nguyên không âm.', true);
      return;
    }
    if (a === 21 && b === 21) {
      notify('Không thể 21–21: một đội chạm 21 là trận dừng ngay.', true);
      return;
    }
    const s = await act('setContentScore', { matchId: sel.m.id, scoreA: a, scoreB: b });
    if (s) notify('Đã lưu điểm tay.');
  };
  return (
    <Card>
      <button onClick={() => setOpen(!open)} className="flex w-full items-center justify-between text-left">
        <span className="text-xl font-extrabold uppercase leading-snug tracking-wide text-[#2a1a4e]">
          <span aria-hidden="true" className="mr-2 inline-block h-2 w-2 rotate-45 rounded-[0.12rem] bg-[#7c3aed] align-[0.08em]" />
          Nhập điểm tay
        </span>
        <span className="rounded-full bg-violet-100 px-3 py-1 text-xs font-bold text-violet-700">{open ? 'Đóng ▲' : 'Mở nhập điểm tay ▾'}</span>
      </button>
      {open && (
        <div className="mt-3 border-t border-violet-100 pt-3">
          {!anyRef && (
            <p className="mb-2 rounded-xl bg-violet-50 px-3 py-2 text-sm text-slate-600">
              Chế độ xem — bấm <b>“Tôi là trọng tài trận này”</b> ở thẻ Sân 1 hoặc Sân 2 để mở khóa nhập điểm tay.
            </p>
          )}
          <label className="text-sm font-bold text-slate-700">
            Chọn trận
            <select
              disabled={!anyRef}
              value={sel.m.id}
              onChange={(e) => pickMatch(e.target.value)}
              className="mt-1 w-full rounded-xl border border-violet-300 px-3 py-2 text-sm disabled:opacity-60"
            >
              {all.map(({ p, m }) => (
                <option key={m.id} value={m.id}>
                  {p.id} · Trận {m.match_no} ({matchContentLabel(m.match_no)}) — {m.pair_a ?? '—'} vs {m.pair_b ?? '—'}
                  {m.status === 'finished' ? ' · Đã xong' : m.status === 'live' ? ' · Đang đấu' : ''}
                </option>
              ))}
            </select>
          </label>
          <p className="mt-2 text-sm">
            {sel.m.pair_a ?? 'Chưa xếp đội'} vs {sel.m.pair_b ?? 'Chưa xếp đội'} · Điểm hiện tại: <b><ScoreLine m={sel.m} /></b>
            {sel.m.match_no === 4 && sel.m.score_a != null && sel.m.score_b != null && (
              <span className="ml-2 rounded-full bg-[#2a1a4e] px-2 py-0.5 text-xs font-black text-white">Tổng {sel.m.score_a}–{sel.m.score_b}</span>
            )}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input disabled={!anyRef} value={inA} onChange={(e) => setInA(e.target.value)} inputMode="numeric" placeholder="Điểm trái" className="w-24 rounded-lg border border-violet-300 px-2 py-1.5 text-sm disabled:opacity-60" />
            <span className="font-bold">–</span>
            <input disabled={!anyRef} value={inB} onChange={(e) => setInB(e.target.value)} inputMode="numeric" placeholder="Điểm phải" className="w-24 rounded-lg border border-violet-300 px-2 py-1.5 text-sm disabled:opacity-60" />
            <button disabled={!anyRef} onClick={save} className="rounded-lg bg-[#5011a0] px-3 py-1.5 text-sm font-bold text-white disabled:opacity-40">Lưu điểm tay</button>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Nhập điểm riêng của trận (trận 4: nhập điểm riêng trận 4 hoặc tổng điểm — hệ thống tự nhận biết). Một đội chạm 21 là trận dừng ngay, không nhập được 21–21. Để trống cả 2 ô rồi lưu sẽ xóa trắng điểm trận này.
          </p>
        </div>
      )}
    </Card>
  );
}

export function ScoringTab({ state, act, confirm, notify, now, onStartMatch, anyRef = false }: TabProps & { onStartMatch: (m: MatchState, p: PairingState) => void; anyRef?: boolean }) {
  return (
    <div className="space-y-4">
      <Card>
        <p className="text-sm text-slate-700">
          Trọng tài chính: <b>{state.meta.referee}</b>. Bấm +1 để tính điểm, −1 hoặc Hoàn tác để sửa điểm bấm nhầm. Đồng hồ chạy từ lúc bắt đầu trận tới khi kết thúc (15 phút chỉ là tham chiếu).
        </p>
        {!anyRef && (
          <p className="mt-2 rounded-xl bg-violet-50 px-3 py-2 text-sm text-slate-600">
            Chế độ xem — bấm <b>“Tôi là trọng tài trận này”</b> ở thẻ Sân 1 hoặc Sân 2 để mở khóa bấm điểm.
          </p>
        )}
      </Card>
      {state.pairings.map((p) => (
        <Card key={p.id} className={isTieFinished(p) ? 'border-amber-300' : ''}>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-extrabold text-[#2e1065]">{p.label} · {p.id}</h3>
            {isTieFinished(p) && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-700">Đã đấu xong</span>}
          </div>
          <p className="mt-1 text-sm font-bold">{p.team_a_name ?? 'Chưa xếp đội'} vs {p.team_b_name ?? 'Chưa xếp đội'}</p>
          <TieWinnerBanner p={p} />
          <div className="mt-3 space-y-3">
            {p.matches.map((m) => (
              <MatchScorer key={m.id} m={m} p={p} act={act} confirm={confirm} notify={notify} now={now} onStartMatch={onStartMatch} anyRef={anyRef} />
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-violet-100 pt-3 text-sm">
            <span className="font-semibold">Đội thắng {p.label}:</span>
            <select
              disabled={!anyRef}
              value={p.winner_team_id ? String(p.winner_team_id) : ''}
              onChange={async (e) => {
                const v = e.target.value;
                const s = await act('setPairingWinner', { pairingId: p.id, teamId: v === '' ? null : Number(v) });
                if (s) notify(v === '' ? `Đã xóa đội thắng ${p.label} (chạy lại theo trận 4).` : `Đội thắng ${p.label}: Đội ${v}.`);
              }}
              className="rounded-lg border border-violet-300 px-2 py-1 disabled:opacity-60"
            >
              <option value="">— Tự tính theo trận 4 —</option>
              {p.team_a_id && <option value={p.team_a_id}>{p.team_a_name}</option>}
              {p.team_b_id && <option value={p.team_b_id}>{p.team_b_name}</option>}
            </select>
            <button
              disabled={!anyRef}
              onClick={() => confirm('Đặt lại cả lượt?', `Xóa điểm của cả 4 trận trong lượt ${p.id} và đội thắng lượt.`, async () => {
                const s = await act('resetPairing', { pairingId: p.id });
                if (s) notify(`Đã đặt lại lượt ${p.id}.`);
              })}
              className="rounded-lg bg-red-100 px-3 py-1.5 text-xs font-bold text-red-700 disabled:opacity-40"
            >
              Đặt lại cả lượt
            </button>
          </div>
        </Card>
      ))}
      <ManualEntrySection state={state} act={act} confirm={confirm} notify={notify} anyRef={anyRef} />
    </div>
  );
}

// ---------------- Tab Xep hang ----------------
export function StandingsTab({ state }: TabProps) {
  const branches: { id: 'N1' | 'N2'; label: string }[] = [
    { id: 'N1', label: 'Nhánh 1' },
    { id: 'N2', label: 'Nhánh 2' },
  ];
  // Doi vao vong nao sau vong nhanh (theo hang trong nhanh) — nhu demo.
  const dest = (branch: 'N1' | 'N2', rank: number): string => {
    if (branch === 'N1') return ['Bán kết 1 · BK-01', 'Bán kết 2 · BK-02', 'Play-off · PO-01'][rank - 1] ?? '—';
    return ['Bán kết 2 · BK-02', 'Play-off · PO-01'][rank - 1] ?? '—';
  };
  // Dong thanh vien duoi ten doi (nhu demo): "A Khánh Toàn · B1 … · Nữ …".
  const teamMembersLine = (teamId: number): string => {
    const team = state.teams.find((t) => t.id === teamId);
    if (!team) return '';
    return POSITIONS.map((pos) => {
      const m = team.members.find((x) => x.position === pos);
      return `${POSITION_LABEL[pos]} ${m?.name ?? '—'}`;
    }).join(' · ');
  };
  const standingTable = (rows: { team_id: number; team_name: string; played: number; won: number; lost: number; points_for: number; points_against: number; diff: number }[], branch?: 'N1' | 'N2', branchDone?: boolean) => (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[520px] text-sm">
        <thead>
          <tr className="border-b-2 border-violet-100 bg-violet-50 text-left text-xs font-bold uppercase tracking-wide text-[#2a1a4e]">
            <th className="py-2 pr-2 text-center">Hạng</th>
            <th className="py-2 pr-2">Đội</th>
            <th className="py-2 pr-2 text-center">Đấu</th>
            <th className="py-2 pr-2 text-center">Thắng</th>
            <th className="py-2 pr-2 text-center">Thua</th>
            <th className="py-2 pr-2 text-center">Điểm ghi</th>
            <th className="py-2 pr-2 text-center">Điểm thua</th>
            <th className="py-2 pr-2 text-center">Điểm</th>
            {branch && <th className="py-2 text-center">{branchDone ? 'Vào vòng' : 'Vào vòng (dự kiến)'}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.team_id} className="border-t border-violet-100">
              <td className="py-2 text-center font-black text-[#2e1065]">{i + 1}</td>
              <td>
                <span className="font-bold">{r.team_name}</span>
                {branch && <span className="block text-xs text-slate-500">{teamMembersLine(r.team_id)}</span>}
              </td>
              <td className="text-center">{r.played}</td>
              <td className="text-center font-bold text-emerald-700">{r.won}</td>
              <td className="text-center">{r.lost}</td>
              <td className="text-center">{r.points_for}</td>
              <td className="text-center">{r.points_against}</td>
              <td className="text-center font-bold">{r.diff > 0 ? `+${r.diff}` : r.diff}</td>
              {branch && (
                <td className="text-center">
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">{dest(branch, i + 1)}</span>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  return (
    <div className="space-y-4">
      <HonorsSection state={state} />
      {/* Ket qua vong nhanh: xep hang tung nhanh sau vong loai + ket qua
          tung luot (nhan nhanh co dinh theo ma luot, diem tinh du tung doi). */}
      <Card>
        <SectionTitle>Kết quả vòng nhánh — đội vào vòng trong</SectionTitle>
        {branches.map((b) => {
          const rows = state.standings.filter((s) => s.branch === b.id);
          const ties = state.pairings.filter((p) => p.branch === b.id);
          const done = ties.length > 0 && ties.every((p) => isTieFinished(p) && p.winner_team_id != null);
          return (
            <div key={b.id} className="mb-4 last:mb-0">
              <h3 className="mb-2 font-extrabold uppercase tracking-wide text-[#2e1065]">
                {b.label}{' '}
                {done ? (
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold normal-case tracking-normal text-emerald-700">Đã đấu xong</span>
                ) : (
                  <span className="rounded-full bg-violet-50 px-2 py-0.5 text-xs font-bold normal-case tracking-normal text-violet-700">Chưa đấu xong — tạm tính</span>
                )}
              </h3>
              {rows.length === 0 && <p className="text-sm text-slate-500">Chưa xếp nhánh.</p>}
              {rows.length > 0 && standingTable(rows, b.id, done)}
              <div className="mt-2 space-y-1 text-sm">
                {ties.map((p) => {
                  const m4 = p.matches.find((m) => m.match_no === 4);
                  const tieDone = m4?.status === 'finished' && m4.score_a != null && m4.score_b != null;
                  const winnerTotal = tieDone ? (p.winner_team_id === p.team_a_id ? m4.score_a : m4.score_b) : null;
                  const loserTotal = tieDone ? (p.winner_team_id === p.team_a_id ? m4.score_b : m4.score_a) : null;
                  const reason =
                    winnerTotal != null && loserTotal != null
                      ? winnerTotal >= 80
                        ? 'chạm 80 trước'
                        : winnerTotal > loserTotal
                          ? 'tổng cao hơn'
                          : 'do trọng tài quyết định'
                      : '';
                  return (
                    <p key={p.id}>
                      <b>{p.id}</b>: {p.team_a_name ?? '—'} vs {p.team_b_name ?? '—'} —{' '}
                      {tieDone ? (
                        <>
                          tổng {m4.score_a}–{m4.score_b} · Thắng: <b>{p.winner_team_id === p.team_a_id ? p.team_a_name : p.team_b_name}</b>{' '}
                          <span className="text-slate-500">({reason})</span>
                        </>
                      ) : (
                        'chưa đấu xong'
                      )}
                    </p>
                  );
                })}
              </div>
            </div>
          );
        })}
        <p className="mt-2 text-xs text-slate-500">
          Xếp theo: điểm (+1 thắng lượt / −1 thua lượt) → tổng điểm ghi. Nhất Nhánh 1 vào bán kết 1, nhì vào bán kết 2, ba vào play-off; nhất Nhánh 2 vào bán kết 2, nhì vào play-off.
        </p>
      </Card>
      {/* Bang tong toan giai (moi luot da danh, ke ca PO/BK/CK) */}
      <Card>
        <SectionTitle>Xếp hạng tổng toàn giải</SectionTitle>
        {state.overall_standings.every((r) => r.played === 0) ? (
          <p className="text-sm text-slate-500">Chưa có lượt đấu nào kết thúc.</p>
        ) : (
          standingTable(state.overall_standings)
        )}
        <p className="mt-2 text-xs text-slate-500">Xếp theo: điểm (+1 thắng lượt / −1 thua lượt) → tổng điểm ghi, tính trên mọi lượt đã đấu (vòng nhánh, play-off, bán kết, chung kết).</p>
      </Card>
    </div>
  );
}

// ---------------- So do xuong ca (nhu demo) ----------------
// The 1 luot: ten doi + tong diem (diem rieng tung tran), doi thang nen
// vang + chip THANG; trang thai o goc phai tieu de the.
function FbCard({ p, gold = false }: { p: PairingState; gold?: boolean }) {
  const status = p.matches.some((m) => m.status === 'live') ? 'playing' : isTieFinished(p) ? 'done' : 'pending';
  const teamRow = (side: 'a' | 'b') => {
    const teamId = side === 'a' ? p.team_a_id : p.team_b_id;
    const name = side === 'a' ? p.team_a_name : p.team_b_name;
    if (teamId == null) {
      // Nhan hat giong cho vong knock-out khi doi chua xac dinh (vd PO-01
      // = Ba N1 vs Nhi N2); luot vong nhanh khong co hat giong.
      const seedLabel: Record<string, [string, string]> = {
        'PO-01': ['Ba N1', 'Nhì N2'],
        'BK-01': ['Nhất N1', 'Thắng PO-01'],
        'BK-02': ['Nhì N1', 'Nhất N2'],
        'CK-01': ['Thắng BK-01', 'Thắng BK-02'],
      };
      const placeholder = seedLabel[p.id]?.[side === 'a' ? 0 : 1] ?? 'Chưa xác định';
      return (
        <div className="fb-team" key={side}>
          <span className="fb-tname text-slate-400">{placeholder}</span>
        </div>
      );
    }
    const isW = p.winner_team_id != null && p.winner_team_id === teamId;
    const tot = p.matches.reduce(
      (s, m) => s + (m.match_no === 4 ? (side === 'a' ? m.own_a ?? 0 : m.own_b ?? 0) : side === 'a' ? m.score_a ?? 0 : m.score_b ?? 0),
      0,
    );
    return (
      <div className={`fb-team${isW ? ' win' : ''}`} key={side}>
        <span className="fb-tname">{name}</span>
        <span className="fb-score">{tot}</span>
        {isW && <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-black text-amber-800">THẮNG</span>}
      </div>
    );
  };
  return (
    <div className={`fb-card${gold ? ' gold' : ''}`}>
      <div className="fb-ct">
        <span>
          {p.id} · {p.label.split(' · ').pop() ?? p.label}
        </span>
        <span className={`fb-st ${status}`}>{status === 'done' ? 'Đã xong' : status === 'playing' ? 'Đang đấu' : 'Chưa đấu'}</span>
      </div>
      {teamRow('a')}
      {teamRow('b')}
    </div>
  );
}

export function BracketTab({ state }: TabProps) {
  const byId = new Map(state.pairings.map((p) => [p.id, p]));
  const ck = byId.get('CK-01');
  // Chi vinh danh vo dich khi chung ket that su da danh xong (tran 4 ket
  // thuc) — trong tai chot tay doi thang truoc gio thi chua tinh.
  const champion = ck && isTieFinished(ck) ? ck.winner_team_id : undefined;
  const championTeam = champion != null ? state.teams.find((t) => t.id === champion) : undefined;
  const championName = championTeam?.name ?? (champion != null ? `Đội ${champion}` : null);
  const championMembers = championTeam
    ? POSITIONS.map((pos) => {
        const m = championTeam.members.find((x) => x.position === pos);
        return `${POSITION_LABEL[pos]} ${m?.name ?? '—'}`;
      }).join(' · ')
    : '';
  const n1 = state.standings.filter((s) => s.branch === 'N1');
  const n2 = state.standings.filter((s) => s.branch === 'N2');
  const seedDest = (branch: 'N1' | 'N2', rank: number): string => {
    if (branch === 'N1') return ['Bán kết 1', 'Bán kết 2', 'Play-off'][rank - 1] ?? '—';
    return ['Bán kết 2', 'Play-off'][rank - 1] ?? '—';
  };
  // Chu thich xep hang nhanh — dat RIENG phia tren so do (khong nam trong
  // luoi bracket) de cac o dau thoang hon. Giai thich doi nao dung nhat/nhi/ba
  // nhanh thi di tiep vong nao.
  const seedLegend = (
    <div className="mb-4 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3">
      <p className="text-xs font-black uppercase tracking-widest text-[#5011a0]">Xếp hạng nhánh — đội nào đi tiếp vòng nào</p>
      <div className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-2">
        <div>
          <p className="text-xs font-bold text-slate-500">Nhánh 1 · vòng tròn</p>
          {n1.map((r, i) => (
            <p key={r.team_id} className="text-sm font-bold text-slate-700">
              #{i + 1} {r.team_name} → {seedDest('N1', i + 1)}
            </p>
          ))}
          {n1.length === 0 && <p className="text-sm text-slate-500">Chưa xếp nhánh.</p>}
        </div>
        <div>
          <p className="text-xs font-bold text-slate-500">Nhánh 2 · 2 đội</p>
          {n2.map((r, i) => (
            <p key={r.team_id} className="text-sm font-bold text-slate-700">
              #{i + 1} {r.team_name} → {seedDest('N2', i + 1)}
            </p>
          ))}
          {n2.length === 0 && <p className="text-sm text-slate-500">Chưa xếp nhánh.</p>}
        </div>
      </div>
    </div>
  );
  // The vo dich 2.0: the vang RIENG nam DUOI the CK-01 (duoi so do), khong
  // nam trong the CK-01.
  const champCard = (
    <div className="rounded-2xl border-2 border-[#fcd34d] bg-gradient-to-b from-[#fffbeb] to-[#fef3c7] px-4 py-4 text-center shadow-[0_10px_24px_-12px_rgba(180,83,9,0.5)]">
      <p className="text-xs font-black uppercase tracking-[0.2em] text-[#92400e]">★ Vô địch ★</p>
      <p className="mt-1 text-2xl font-black text-[#451a03]">{championName ?? 'Đội thắng CK-01'}</p>
      <p className="mt-1 text-sm font-semibold text-[#92400e]">{championMembers}</p>
    </div>
  );
  return (
    <div className="space-y-4">
      <Card>
        <SectionTitle>Sơ đồ thi đấu</SectionTitle>
        {seedLegend}
        <div className="bracket">
          {/* Duong noi bracket 4 cot (khong con o Xep hang nhanh o giua):
             nhanh -> truc dung -> Play-off / Ban ket / Chung ket. Khung 1400×1040. */}
          <svg className="bk-svg" viewBox="0 0 1400 1040" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <marker id="bkArrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
                <path d="M0 0 L10 5 L0 10 z" fill="#7c3aed" />
              </marker>
            </defs>
            <path className="bk-line" d="M280 97 H357 M280 305 H357 M280 513 H357 M280 741 H357" />
            <path className="bk-line" d="M357 97 V741" />
            <path className="bk-line" d="M357 419 H434" markerEnd="url(#bkArrow)" />
            <path className="bk-line" d="M357 240 H798" markerEnd="url(#bkArrow)" />
            <path className="bk-line" d="M357 598 H798" markerEnd="url(#bkArrow)" />
            <path className="bk-line" d="M644 419 H721 V240 H798" markerEnd="url(#bkArrow)" />
            <path className="bk-line" d="M1036 240 H1092 M1036 598 H1092" />
            <path className="bk-line" d="M1092 240 V598" />
            <path className="bk-line" d="M1092 419 H1148" markerEnd="url(#bkArrow)" />
          </svg>
          <div className="bk-lab bk-lab-n1">Nhánh 1 · 3 đội vòng tròn</div>
          <div className="bk-node bk-n1a">{byId.get('N1-01') && <FbCard p={byId.get('N1-01')!} />}</div>
          <div className="bk-node bk-n1b">{byId.get('N1-02') && <FbCard p={byId.get('N1-02')!} />}</div>
          <div className="bk-node bk-n1c">{byId.get('N1-03') && <FbCard p={byId.get('N1-03')!} />}</div>
          <div className="bk-lab bk-lab-n2">Nhánh 2 · 2 đội</div>
          <div className="bk-node bk-n2">{byId.get('N2-01') && <FbCard p={byId.get('N2-01')!} />}</div>
          <div className="bk-lab bk-lab-po">Play-off</div>
          <div className="bk-node bk-po">{byId.get('PO-01') && <FbCard p={byId.get('PO-01')!} />}</div>
          <div className="bk-lab bk-lab-bk">Bán kết</div>
          <div className="bk-node bk-bk1">{byId.get('BK-01') && <FbCard p={byId.get('BK-01')!} />}</div>
          <div className="bk-node bk-bk2">{byId.get('BK-02') && <FbCard p={byId.get('BK-02')!} />}</div>
          <div className="bk-lab bk-lab-ck">Chung kết</div>
          <div className="bk-node bk-ck">{ck && <FbCard p={ck} gold />}</div>
        </div>
      </Card>
      {champion && championName && champCard}
      <Card>
        <SectionTitle>Danh sách các lượt đấu</SectionTitle>
        <div>
          {state.pairings.map((p) => {
            const finished = isTieFinished(p) && p.winner_team_id != null;
            const live = p.matches.some((m) => m.status === 'live');
            return (
              <div key={p.id} className="flex flex-wrap items-center gap-2 border-b border-violet-100 py-2 last:border-b-0">
                <span className="flex-1 text-sm">
                  <b>{p.id}</b> · {p.label} — {p.team_a_name ?? 'Chưa xếp đội'} vs {p.team_b_name ?? 'Chưa xếp đội'}
                </span>
                {finished ? (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">Thắng: Đội {p.winner_team_id}</span>
                ) : live ? (
                  <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-bold text-red-700">Đang đấu</span>
                ) : (
                  <span className="rounded-full bg-violet-50 px-2 py-0.5 text-xs font-bold text-violet-700">Chưa đấu</span>
                )}
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

// ---------------- Tab Dieu le ----------------
export function RulesTab() {
  return (
    <div className="space-y-4">
      <Card>
        <SectionTitle>Điều lệ giải đấu</SectionTitle>
        <div className="space-y-3 text-sm leading-relaxed text-slate-700">
          <section>
            <h3 className="font-extrabold text-[#2e1065]">1. Thể thức</h3>
            <p>Giải nội bộ Phúc Long Badminton lần 2 năm 2026 thi đấu theo thể thức Cuộc Đua 80 Điểm. 5 đội, mỗi đội 4 vận động viên (1 A, 1 B1, 1 B2, 1 Nữ). Chia 2 nhánh: Nhánh 1 có 3 đội đánh vòng tròn (3 lượt), Nhánh 2 có 2 đội (1 lượt). Sau vòng nhánh: play-off (hạng 3 Nhánh 1 gặp hạng 2 Nhánh 2), 2 bán kết và chung kết. Tổng cộng 8 lượt đấu, 32 trận.</p>
          </section>
          <section>
            <h3 className="font-extrabold text-[#2e1065]">2. Cách tính điểm từng lượt</h3>
            <p>Mỗi lượt đấu có 4 trận đôi: trận 1 cặp (B1+B2) đấu với cặp (B1+B2), trận 2 cặp (A+Nữ) đấu với cặp (A+Nữ), trận 3 cặp (B1+Nữ) đấu với cặp (B1+Nữ), trận 4 cặp (A+B2) đấu với cặp (A+B2) (Đua 80). Cả 4 trận đều đánh chạm 21 là thắng trận, không cần cách 2 — trận 4 cũng đánh đến chạm 21 như Vòng Loại. Đội thắng LƯỢT (chung cuộc) thì tính theo tổng điểm: tổng điểm = điểm 3 trận đầu + điểm trận 4; đội nào chạm 80 tổng điểm trước thì thắng chung cuộc và được +1 điểm cho vòng nhánh (đội thua −1 điểm) — kể cả khi tổng điểm cuối của đội thắng thấp hơn (ví dụ trận 4 thua 16–21 nhưng đã chạm 80 trước thì vẫn thắng lượt và được +1 điểm). Nếu trận 4 kết thúc mà chưa đội nào chạm 80 tổng thì đội có tổng điểm cao hơn thắng lượt và được +1 điểm. Vòng play-off, bán kết và chung kết vẫn đánh đủ 4 trận như vòng nhánh.</p>
          </section>
          <section>
            <h3 className="font-extrabold text-[#2e1065]">3. Xếp hạng nhánh</h3>
            <p>Xếp theo điểm (+1 mỗi lượt thắng, −1 mỗi lượt thua), rồi tổng điểm ghi (điểm kiếm được). Nhất Nhánh 1 vào bán kết 1, nhì Nhánh 1 vào bán kết 2, ba Nhánh 1 vào play-off; nhất Nhánh 2 vào bán kết 2, nhì Nhánh 2 vào play-off. Thắng play-off vào bán kết 1.</p>
          </section>
          <section>
            <h3 className="font-extrabold text-[#2e1065]">4. Bốc thăm</h3>
            <p>5 nữ bốc thăm trực tiếp trên web: vòng A, rồi B1, rồi B2 — tổng 15 lượt, bốc ngẫu nhiên. Bốc lại được 1 lượt (đổi với lượt sau cùng vòng, trừ lượt cuối vòng; cả giải chỉ dùng 1 lần). Đổi chỗ được 2 vận động viên cùng vị trí giữa 2 đội. Sau khi bốc thăm xong, bấm &quot;Chia Nhánh&quot; để xếp 3 đội vào Nhánh 1 và 2 đội vào Nhánh 2 (bấm 1 lần là khóa lại, chỉ mở ra khi đặt lại bốc thăm; vẫn chỉnh tay từng đội nếu muốn). Ban tổ chức có thể đặt lại toàn bộ bốc thăm để bốc thử trước giờ bốc chính thức.</p>
          </section>
          <section>
            <h3 className="font-extrabold text-[#2e1065]">5. Đồng hồ và lịch đấu</h3>
            <p>Khai mạc 7h30, bắt đầu thi đấu 8h00. Đồng hồ đếm lên từ lúc bắt đầu trận tới khi kết thúc và ghi thời lượng thật (15 phút chỉ là tham chiếu, không tự kết thúc). Giờ trong lịch thi đấu chỉ là dự kiến — trận có thể nhanh hoặc chậm hơn. Chỉ khi trận đầu tiên bắt đầu thì giờ mới chính xác: giờ bắt đầu thực tế đó làm mốc chuẩn, và giờ bắt đầu/kết thúc thực tế của từng trận được ghi vào số liệu; các trận sau dời theo giờ kết thúc thật (trận nhanh thì lịch kéo sớm lại, trận chậm thì đẩy lùi). Lịch đấu bắt đầu từ Lượt 1, mỗi lượt đánh lần lượt Trận 1 (B1+B2) → Trận 2 (A+Nữ) → Trận 3 (B1+Nữ) → Trận 4 (A+B2); Sân 1 đánh Nhánh 1, Sân 2 đánh Nhánh 2, Nhánh 2 xong lúc 09:00 thì Sân 2 phụ đánh Nhánh 1 luôn để 2 sân chạy liên tục đến chung kết; vòng nhánh kết thúc 10:30, không nghỉ trưa — lịch chạy xuyên suốt: play-off đánh ngay lúc 10:45, bán kết 12:00, chung kết 13:55–15:05.</p>
          </section>
          <section>
            <h3 className="font-extrabold text-[#2e1065]">6. Sửa sai trong lúc đấu</h3>
            <p>Trọng tài sửa ngay trên web: bấm −1 hoặc hoàn tác điểm vừa bấm, nhập điểm tay, mở lại trận đã kết thúc nhầm (giữ nguyên điểm), sửa giờ bắt đầu/kết thúc bằng tay, đặt lại 1 trận hoặc cả lượt, đổi hoặc xóa đội thắng lượt. Mọi thao tác xóa đều hỏi xác nhận trước.</p>
          </section>
          <section>
            <h3 className="font-extrabold text-[#2e1065]">7. Giải thưởng</h3>
            <p>Giải Nhất: Cúp + huy chương + phong bì dưới 1 tỷ — đội vô địch chung kết. Giải Nhì: Huy chương + phong bì dưới 500 triệu — đội thua chung kết. Giải Ba: Huy chương + phong bì dưới 200 triệu — 1 đội: trong 2 đội thua bán kết, chỉ xét ở vòng bán kết (không tính điểm lũy kế vì Nhánh 1 có 3 đội còn Nhánh 2 chỉ có 2 đội, và có đội đánh play-off còn có đội không đánh nên lũy kế không công bằng): (1) đội nào có tổng điểm cao hơn trong trận bán kết của mình thì được Giải Ba; (2) nếu bằng tổng điểm thì xét hệ số phụ là hiệu số trong trận bán kết đó (tổng điểm ghi − tổng điểm thua so với đội thắng bán kết), hiệu số tốt hơn được Giải Ba; (3) nếu vẫn bằng nhau thì đội thua Bán kết 1 được Giải Ba (không đá tranh hạng 3). Giải Khuyến khích: Huy chương + 10 cốc bia — 2 đội: đội thua bán kết còn lại và đội thua play-off. Từ play-off trở đi thua là bị loại.</p>
          </section>
        </div>
      </Card>
    </div>
  );
}

