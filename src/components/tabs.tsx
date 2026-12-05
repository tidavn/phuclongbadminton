// Cac tab cua web giai dau.
'use client';

import { useEffect, useRef, useState } from 'react';
import {
  TOURNAMENT,
  MATCH_DEFS,
  POSITION_LABEL,
  POSITIONS,
  buildFlatSchedule,
  computePrizes,
  match4OwnFromInput,
  match4ExtensionPossible,
  match4WouldExtend,
  thirdPlaceNote,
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
  type StandingRow,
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
  return <span className="rounded-full bg-violet-50 px-2 py-0.5 text-xs font-bold text-violet-700">Sắp đấu</span>;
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
  const winnerOwn = p.winner_team_id === p.team_a_id ? (m4.own_a ?? 0) : (m4.own_b ?? 0);
  const reason =
    winnerTotal >= 80
      ? 'Chạm 80 tổng trước'
      : winnerOwn >= 25
        ? 'Thắng trận 4 chạm 25'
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

// Muc VINH DANH — CHI hien khi giai ket thuc han (CK-01 co doi thang),
// o tren dau tien cua Tong quan va Xep hang. Kicker "PHUC LONG
// BADMINTON" + dong ten giai, san khau tim dam, cup vang SVG co logo o
// giua + logo goc phai, buc Nhat/Nhi/Ba (moi giai 1 doi) / Khuyen khich
// (2 doi: doi thua ban ket con lai + doi thua play-off), phao hoa tu ban
// + nut "Ban lai phao hoa". Ten thanh vien chi ten, khong tien to vi tri.
// Nut xac nhan 2 lan noi tuyen (nhu demo): bam lan 1 thi doi thanh
// "Bam lai de XAC NHAN ...", tu tat sau 4 giay neu khong bam lai.
function TwoClickButton({
  label,
  confirmLabel,
  onConfirm,
  className = '',
  disabled = false,
}: {
  label: string;
  confirmLabel: string;
  onConfirm: () => void;
  className?: string;
  disabled?: boolean;
}) {
  const [armed, setArmed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return (
    <button
      disabled={disabled}
      onClick={() => {
        if (armed) {
          if (timer.current) clearTimeout(timer.current);
          setArmed(false);
          onConfirm();
        } else {
          setArmed(true);
          timer.current = setTimeout(() => setArmed(false), 4000);
        }
      }}
      className={className}
    >
      {armed ? confirmLabel : label}
    </button>
  );
}

function teamCaptainName(state: FullState, teamId: number | null): string {
  if (teamId == null) return '—';
  const team = state.teams.find((t) => t.id === teamId);
  return team?.members.find((m) => m.position === 'Nu')?.name ?? '—';
}

// Tong diem cua 1 cap = tong diem rieng 4 tran (tran 4 lay diem rieng).
function tieTotalsOf(p: PairingState): [number, number] {
  let a = 0;
  let b = 0;
  for (const m of p.matches) {
    if (m.match_no === 4) {
      a += m.own_a ?? 0;
      b += m.own_b ?? 0;
    } else {
      a += m.score_a ?? 0;
      b += m.score_b ?? 0;
    }
  }
  return [a, b];
}

// Muc VINH DANH — CHI hien khi giai ket thuc han (CK-01 co doi thang),
// o tren dau tien cua Tong quan va Xep hang. Buc 3 cot nhu demo: Nhi
// trai, Nhat giua cao nhat vien vang, Ba phai; vong tron huy chuong
// 1/2/3; mobile Nhat len dau qua flex order. Cup vang SVG 104px + logo
// tron 46px o 30% chieu cao cup; dai Khuyen khich vien vang dut net;
// phao hoa + nut "Ban lai phao hoa". Giu watermark rong + phat sang
// theo mau hang.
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
  const pod = (w: PrizeWinner | null, rank: '1' | '2' | '3', cls: string, medalCls: string, glowCls: string, label: string) => {
    if (!w) return null;
    return (
      <div className={`pod ${cls} ${glowCls}`}>
        <div className={`medal ${medalCls}`}>{rank}</div>
        <div className="plabel">{label}</div>
        <div className="pteam">{w.teamName}</div>
        <div className="members">{memberNames(w)}</div>
      </div>
    );
  };
  return (
    <div className="relative overflow-hidden rounded-[22px] border-2 border-[#f5b921] bg-[linear-gradient(170deg,#2a0657,#3a0a78_60%,#5011a0)] px-5 py-8 text-center text-white">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-watermark.png" alt="" aria-hidden="true" className="honors2-wm" />
      <Fireworks burstKey={burstKey} />
      <div className="relative z-[1]">
        <div className="relative mx-auto flex h-[168px] w-[168px] items-center justify-center">
          <div className="trophy-rays" aria-hidden="true" />
          <span className="honors-trophy">
            <svg viewBox="0 0 24 24" fill="#f5b921" aria-hidden="true">
              <path d="M6 2h12v2h4v3a5 5 0 0 1-5 5h-.42A6 6 0 0 1 13 15.92V18h3v2H8v-2h3v-2.08A6 6 0 0 1 7.42 12H7a5 5 0 0 1-5-5V4h4V2zm-2 4v1a3 3 0 0 0 3 3V6H4zm16 0h-3v4a3 3 0 0 0 3-3V6z" />
            </svg>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="cup-logo" src={LOGO_DATA_URI} alt="" />
          </span>
        </div>
        <h3 className="mt-2 text-2xl font-black text-white">VINH DANH</h3>
        <p className="font-bold text-[#e2d8fa]">Giải Nội Bộ Phúc Long Badminton lần 2 · 2026</p>
        <div className="podium">
          {pod(prizes.runnerUp, '2', 'second', 'silver', 'pod-glow-silver', 'Giải Nhì')}
          {pod(prizes.champion, '1', 'first', 'gold', 'pod-glow-gold', 'Giải Nhất · Vô địch')}
          {pod(prizes.third, '3', 'third', 'bronze', 'pod-glow-bronze', 'Giải Ba')}
        </div>
        {prizes.consolation.length > 0 && (
          <div className="mx-auto mt-4 max-w-[900px] rounded-[14px] border-[1.5px] border-dashed border-[#f5b921] bg-white/[0.08] px-4 py-3.5 font-bold">
            <b className="text-[#f5b921]">Giải Khuyến khích:</b>{' '}
            {prizes.consolation.map((w, i) => (
              <span key={w.teamId}>
                {i > 0 && <span className="mx-1 text-[#f5b921]">·</span>}
                Đội {w.teamId} ({memberNames(w)})
              </span>
            ))}
          </div>
        )}
        <div className="mt-4 text-center">
          <button
            onClick={() => setBurstKey((k) => k + 1)}
            className="rounded-full border border-amber-300/65 bg-amber-400/10 px-5 py-2 text-sm font-black text-amber-200"
          >
            🎆 Bắn lại pháo hoa
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------- Hero dung chung (nhu demo): nam TREN thanh tab,
// hien tren MOI tab — logo, tieu de, dem nguoc, trailer, so lieu.
export function SiteHero({ now }: { now: number }) {
  // Dem nguoc toi khai mac 05/12 07:30 (theo demo). now = 0 luc
  // prerender/lan render dau — hien o cho "--" roi cap nhat khi co gio that.
  const target = new Date('2026-12-05T07:30:00+07:00').getTime();
  const diffMs = now > 0 ? Math.max(0, target - now) : null;
  const cd =
    diffMs == null
      ? null
      : {
          d: Math.floor(diffMs / 86400000),
          h: Math.floor((diffMs % 86400000) / 3600000),
          m: Math.floor((diffMs % 3600000) / 60000),
          s: Math.floor((diffMs % 60000) / 1000),
        };
  return (
    <div className="hero2 overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-watermark-purple.png" alt="" aria-hidden="true" className="hero2-wm" />
      <div className="hero2-glow" aria-hidden="true" />
      <div className="hero2-shade" aria-hidden="true" />
      <div className="hero2-in mx-auto max-w-[1060px] px-5 py-12 sm:px-6">
        <span className="hero2-logo inline-block rounded-[20px] bg-white px-4 py-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="Logo Phúc Long Badminton" className="h-[120px] w-[120px] object-contain" />
        </span>
        <div className="mt-5">
          {/* Pill cho phep xuong dong giua chu, can giua ca 2 dong;
              cham vang chay lien trong dong chu, khong roi rieng 1 dong. */}
          <span className="inline-block max-w-full rounded-full border border-white/30 bg-white/10 px-4 py-2 text-center text-[0.8rem] font-bold leading-snug text-white sm:text-[0.85rem]">
            <span className="mr-2 inline-block h-2 w-2 rounded-full bg-amber-400 align-middle" />
            GIẢI NỘI BỘ PHÚC LONG BADMINTON LẦN 2 · NĂM 2026
          </span>
        </div>
        {/* Tieu de 1 dong ca o 390px: co nho + khong xuong dong. */}
        <h1 className="mt-4 whitespace-nowrap text-[clamp(1.35rem,6.2vw,3.4rem)] font-black uppercase leading-[1.08] text-white">
          Cuộc đua <span className="text-amber-400">80 điểm</span>
        </h1>
        <p className="hero2-sub mt-2.5 max-w-[620px] text-[clamp(1.02rem,2vw,1.18rem)] font-medium leading-relaxed text-[#e9e1fb]">
          5 đội · 20 vận động viên · 8 lượt đấu · 32 trận đôi. Mỗi trận đánh tới 21 điểm riêng — đội chạm tổng 80 điểm trước thắng lượt đấu.
        </p>
        <div className="hero2-row mt-5 flex flex-wrap gap-2">
          {['Thứ Bảy · 05/12/2026', 'Khai mạc 7h30 · Thi đấu 8h00', 'Kết thúc khoảng 15h20 · Không nghỉ trưa', 'Trọng tài chính: Nam Kenny', '2 sân thi đấu'].map((c) => (
            <span key={c} className="inline-flex items-center rounded-[11px] border border-white/25 bg-white/10 px-3 py-2 text-[0.95rem] font-semibold text-white">
              {c}
            </span>
          ))}
        </div>
        {diffMs == null ? (
          <div className="hero2-row mt-6 flex flex-wrap gap-2" role="timer" aria-label="Đếm ngược tới giờ khai mạc">
            {['Ngày', 'Giờ', 'Phút', 'Giây'].map((l) => (
              <div key={l} className="min-w-[64px] flex-1 rounded-[13px] border border-white/25 bg-white/10 px-2 py-2.5 text-center">
                <p className="text-[1.7rem] font-extrabold leading-none text-white tabular-nums">– –</p>
                <p className="mt-1 text-[0.68rem] font-bold uppercase tracking-[0.14em] text-amber-400">{l}</p>
              </div>
            ))}
          </div>
        ) : diffMs > 0 ? (
          <div className="hero2-row mt-6 flex flex-wrap gap-2" role="timer" aria-label="Đếm ngược tới giờ khai mạc">
            {[
              [cd!.d, 'Ngày'],
              [cd!.h, 'Giờ'],
              [cd!.m, 'Phút'],
              [cd!.s, 'Giây'],
            ].map(([n, l]) => (
              <div key={l as string} className="min-w-[64px] flex-1 rounded-[13px] border border-white/25 bg-white/10 px-2 py-2.5 text-center">
                <p className="text-[1.7rem] font-extrabold leading-none text-white tabular-nums">{String(n).padStart(2, '0')}</p>
                <p className="mt-1 text-[0.68rem] font-bold uppercase tracking-[0.14em] text-amber-400">{l}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-6 text-base font-bold text-amber-300">Giải đấu đang diễn ra — theo dõi Live Score để xem tỉ số trực tiếp.</p>
        )}
        <div className="hero2-trailer mt-7 max-w-[600px] overflow-hidden rounded-2xl border border-white/35 bg-white">
          <video src="/trailer.mp4" poster="/logo.png" preload="metadata" playsInline controls aria-label="Video trailer chính thức của giải" className="aspect-video w-full bg-white object-contain" />
        </div>
      </div>
      <div className="relative z-[2] grid grid-cols-2 border-t border-white/20 bg-[rgba(42,6,87,0.55)] sm:grid-cols-4">
        {[
          ['5', 'Đội thi đấu'],
          ['20', 'Vận động viên'],
          ['32', 'Trận đôi'],
          ['8', 'Lượt đấu'],
        ].map(([n, l]) => (
          <div key={l} className="px-2 py-4 text-center">
            <b className="block text-[1.8rem] font-extrabold leading-none text-white">{n}</b>
            <span className="mt-1 block text-[0.72rem] font-bold uppercase tracking-[0.1em] text-[#d9ccf7]">{l}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------- Tab Tong quan (gom Gioi thieu) ----------------
// ---------------- Tab Tong quan (gom Gioi thieu) ----------------
export function OverviewTab({ state }: TabProps) {
  const drawn = state.draw_events.length;
  const n1 = state.teams.filter((t) => t.branch === 'N1').map((t) => t.id);
  const n2 = state.teams.filter((t) => t.branch === 'N2').map((t) => t.id);
  const drawState = drawn >= 15 ? 'Đã bốc xong · 15/15' : `Đã bốc ${drawn}/15 lượt`;
  const branchState = state.flags.branch_locked ? `Đã chia nhánh · đã khóa (N1: ${n1.join(', ')} · N2: ${n2.join(', ')})` : 'Chưa chia nhánh';
  return (
    <div className="space-y-7">
      <HonorsSection state={state} />
      {/* (a) Luoi thong tin 6 o */}
      <div>
        <div className="mb-6 max-w-[780px]">
          <span className="mb-3 inline-block rounded-full bg-violet-100 px-3 py-1.5 text-[0.74rem] font-extrabold uppercase tracking-[0.12em] text-[#5011a0]">Tổng quan giải đấu</span>
          <h2 className="text-[clamp(1.5rem,3.4vw,2.15rem)] font-black leading-tight text-[#2a0657]">Giải Nội Bộ Phúc Long Badminton lần 2 — năm 2026</h2>
          <p className="mt-2.5 text-[1.02rem] text-[#55496e]">Giải diễn ra trong một ngày Thứ Bảy 05/12/2026 trên 2 sân, thi đấu liên tục không nghỉ trưa.</p>
        </div>
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {[
            ['Ngày thi đấu', 'Thứ Bảy, 05/12/2026', 'Khai mạc 7h30 · bắt đầu thi đấu 8h00 · dự kiến kết thúc khoảng 15h20.'],
            ['Thể thức', 'Cuộc Đua 80 Điểm', 'Mỗi lượt đấu gồm 4 trận đôi; tổng điểm của 4 trận quyết định đội thắng lượt.'],
            ['Quy mô', '5 đội · 20 VĐV · 32 trận', '8 lượt đấu: 4 lượt vòng nhánh và 4 lượt loại trực tiếp (play-off, 2 bán kết, chung kết).'],
            ['Trọng tài chính', 'Nam Kenny', '2 sân thi đấu song song, mỗi sân có trọng tài riêng bấm điểm trực tiếp.'],
            ['Trạng thái bốc thăm', drawState, '15 VĐV nam được bốc xếp đội; 5 VĐV nữ là đội trưởng cố định của 5 đội.'],
            ['Trạng thái nhánh', branchState, 'Sau bốc thăm, chia nhánh: 3 đội Nhánh 1, 2 đội Nhánh 2.'],
          ].map(([k, v, d]) => (
            <div key={k} className="rounded-2xl border border-violet-100 bg-white p-[18px] shadow-sm">
              <p className="text-[0.76rem] font-extrabold uppercase tracking-[0.1em] text-[#b97e04]">{k}</p>
              <p className="mt-1 text-[1.1rem] font-extrabold text-[#1d1430]">{v}</p>
              <p className="mt-1 text-[0.98rem] text-[#55496e]">{d}</p>
            </div>
          ))}
        </div>
      </div>

      {/* (b) Dai the thuc 80 diem */}
      <div className="rounded-[20px] bg-[linear-gradient(150deg,#2a0657,#5011a0_60%,#6d28c9)] p-7 text-white">
        <p className="text-5xl font-black leading-none text-amber-400">80</p>
        <h3 className="mt-1 text-[1.35rem] font-black text-white">Chạm 80 điểm trước là thắng lượt đấu</h3>
        <p className="mt-1.5 max-w-[700px] text-[#e2d8fa]">
          Cả 4 trận trong một lượt đều là trận đôi và đều đánh tới 21 điểm riêng, không thắng cách biệt 2 điểm. Điểm của 4 trận cộng dồn: đội nào chạm tổng 80 điểm trước thì thắng lượt đấu ngay (khóa ngay khi chạm); nếu trận 4 kết thúc mà chưa đội nào chạm 80, đội có tổng điểm cao hơn thắng lượt — nếu tổng điểm bằng nhau khi một bên chạm 21 ở trận 4, trận 4 đấu tiếp tới chạm 25 để phân thắng bại.
        </p>
        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ['TRẬN 1', 'Đôi B1 + B2', 'Đánh tới 21 điểm riêng'],
            ['TRẬN 2', 'Đôi A + Nữ', 'Đánh tới 21 điểm riêng'],
            ['TRẬN 3', 'Đôi B1 + Nữ', 'Đánh tới 21 điểm riêng'],
            ['TRẬN 4', 'Đôi A + B2', 'Đánh tới 21 điểm riêng · điểm cộng dồn về mốc 80'],
          ].map(([t, pair, note]) => (
            <div key={t} className="rounded-xl border border-white/25 bg-white/10 px-3.5 py-3 font-semibold text-white">
              <b className="mr-2 text-amber-400">{t}</b>
              {pair}
              <small className="mt-0.5 block font-medium text-[#d9ccf7]">{note}</small>
            </div>
          ))}
        </div>
      </div>

      {/* (c) Giai thuong — chi ghi phan thuong, khong ghi co cau */}
      <div>
        <h3 className="mb-3.5 mt-8 text-[1.15rem] font-extrabold text-[#2a0657]">Cơ Cấu Giải Thưởng</h3>
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ['Giải Nhất', 'Cúp + Huy Chương'],
            ['Giải Nhì', 'Huy Chương'],
            ['Giải Ba', 'Huy Chương'],
            ['Giải Khuyến khích', 'Huy Chương'],
          ].map(([k, v]) => (
            <div key={k} className="rounded-2xl border border-violet-100 bg-white p-[18px] shadow-sm">
              <p className="text-[0.76rem] font-extrabold uppercase tracking-[0.1em] text-[#b97e04]">{k}</p>
              <p className="mt-1 text-[1.1rem] font-extrabold text-[#1d1430]">{v}</p>
            </div>
          ))}
        </div>
      </div>

      {/* (d) Lich trinh ngay thi dau — 5 buoc */}
      <div>
        <h3 className="mb-3.5 mt-8 text-[1.15rem] font-extrabold text-[#2a0657]">Lịch trình ngày 05/12/2026</h3>
        <div className="relative max-w-[840px]">
          <span className="absolute bottom-2 left-[15px] top-2 w-[3px] rounded bg-[linear-gradient(#e7dcfb,#5011a0,#f5b921)]" aria-hidden="true" />
          {[
            ['7h30', 'Khai mạc', 'Điểm danh 5 đội, phổ biến thể thức Cuộc Đua 80 Điểm.'],
            ['8h00 – 10h30', 'Vòng nhánh', '4 lượt vòng nhánh trên 2 sân: Nhánh 1 đánh vòng tròn 3 lượt, Nhánh 2 đánh 1 lượt.'],
            ['10h45', 'Play-off PO-01 & Bán kết BK-02', 'PO-01: Ba Nhánh 1 gặp Nhì Nhánh 2 — thắng đi tiếp vào bán kết BK-01 · BK-02: Nhì Nhánh 1 gặp Nhất Nhánh 2. Mỗi lượt đánh trọn trên một sân (PO-01 sân 1, BK-02 sân 2).'],
            ['12h45 – 13h55', 'Bán kết BK-01', 'Nhất Nhánh 1 gặp đội thắng PO-01.'],
            ['14h10 – 15h20', 'Chung kết CK-01 và trao giải', 'Hai đội thắng bán kết tranh ngôi vô địch, sau đó vinh danh và trao giải cho cả 5 đội.'],
          ].map(([time, title, desc]) => (
            <div key={time} className="relative pb-[18px] pl-12 last:pb-1.5">
              <span className="absolute left-[3px] top-[3px] grid h-[27px] w-[27px] place-items-center rounded-full border-[3px] border-[#5011a0] bg-white">
                <span className="h-2 w-2 rounded-full bg-amber-400" />
              </span>
              <div className="rounded-[13px] border border-violet-100 bg-white px-4 py-3">
                <span className="font-extrabold text-[#5011a0]">{time}</span>
                <h4 className="mt-0.5 text-[1.02rem] font-extrabold text-[#1d1430]">{title}</h4>
                <p className="text-[0.96rem] text-[#55496e]">{desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* (e) 5 co so */}
      <div>
        <h3 className="mb-3.5 mt-8 text-[1.15rem] font-extrabold text-[#2a0657]">5 cơ sở của Phúc Long Badminton tại Hà Nội</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {[
            ['Cơ sở 1', '35/76 An Dương', 'Tây Hồ, Hà Nội'],
            ['Cơ sở 2', '39/76 An Dương', 'Tây Hồ, Hà Nội'],
            ['Cơ sở 3', '27 Lê Văn Lương', 'Thanh Xuân, Hà Nội'],
            ['Cơ sở 4', '6 Lê Văn Thiêm', 'Thanh Xuân, Hà Nội'],
            ['Cơ sở 5', '460 Trần Quý Cáp', 'Đống Đa, Hà Nội'],
          ].map(([vn, addr, dist]) => (
            <div key={vn} className="rounded-[13px] border border-violet-100 bg-white p-4">
              <p className="text-[0.84rem] font-extrabold uppercase tracking-wide text-[#5011a0]">{vn}</p>
              <p className="mt-1 font-bold text-[#1d1430]">{addr}</p>
              <small className="font-semibold text-[#55496e]">{dist}</small>
            </div>
          ))}
        </div>
      </div>

      {/* (f) Anh CLB */}
      <div>
        <h3 className="mb-3.5 mt-8 text-[1.15rem] font-extrabold text-[#2a0657]">Hình ảnh câu lạc bộ</h3>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-[1.4fr_1fr]">
          <figure className="relative m-0 overflow-hidden rounded-2xl shadow-sm">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/club-photo-1.jpg" alt="Câu lạc bộ Phúc Long Badminton tại giải mở rộng lần 1 - 2026" className="aspect-[16/10] h-full w-full object-cover" />
          </figure>
          <figure className="relative m-0 overflow-hidden rounded-2xl shadow-sm">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/club-photo-2.jpg" alt="Khán giả câu lạc bộ Phúc Long Badminton cổ vũ bên bàn cúp" className="aspect-[16/10] h-full w-full object-cover" />
          </figure>
        </div>
      </div>

    </div>
  );
}

// ---------------- Tab Nhap doi & VDV ----------------
// ---------------- Tab Nhap doi & VDV ----------------
function PlayerRow({ p, state, act, notify }: { p: Player } & Pick<TabProps, 'state' | 'act' | 'notify'>) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(p.name);
  const [replacing, setReplacing] = useState(false);
  const [repId, setRepId] = useState('');
  const [newName, setNewName] = useState('');
  const reserves = state.players.filter((x) => x.position === p.position && !x.is_official && !x.team_id);
  const officialsCount = state.players.filter((x) => x.position === p.position && x.is_official).length;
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
        {p.is_official && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-700">Chính thức</span>}
        {p.position === 'Nu' && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-700">Đội trưởng cố định</span>}
        <span className="ml-auto flex gap-1">
          {editing ? (
            <button onClick={saveName} className="rounded-lg bg-[#5011a0] px-2 py-1 text-xs font-bold text-white">Lưu</button>
          ) : (
            <button onClick={() => setEditing(true)} className="rounded-lg bg-violet-100 px-2 py-1 text-xs font-bold text-violet-700">Đổi tên</button>
          )}
          {p.is_official && p.team_id && (
            <button onClick={() => setReplacing(!replacing)} className="rounded-lg bg-violet-100 px-2 py-1 text-xs font-bold text-violet-700">Thay người</button>
          )}
          {!p.team_id && (
            <TwoClickButton
              label="Xóa"
              confirmLabel="Bấm lại để XÁC NHẬN xóa"
              onConfirm={async () => {
                const s = await act('deletePlayer', { playerId: p.id });
                if (s) notify(`Đã xóa ${p.name}.`);
              }}
              className="rounded-lg bg-red-100 px-2 py-1 text-xs font-bold text-red-700"
            />
          )}
        </span>
      </div>
      {/* Doi vi tri noi tuyen — chi khi chua xep doi (nhu demo) */}
      {p.position !== 'Nu' && !p.team_id && (
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
          <select
            value={p.position}
            aria-label="Đổi vị trí"
            onChange={async (e) => {
              const s = await act('changePosition', { playerId: p.id, position: e.target.value });
              if (s) notify(`Đã đổi ${p.name} sang vị trí ${POSITION_LABEL[e.target.value as Position]}.`);
            }}
            className="rounded-lg border border-violet-300 px-2 py-1.5 text-sm"
          >
            {POSITIONS.filter((pp) => pp !== 'Nu').map((pp) => (
              <option key={pp} value={pp}>{`Hạng ${POSITION_LABEL[pp]}`}</option>
            ))}
          </select>
          <span className="self-center text-xs text-slate-500">Đổi vị trí</span>
        </div>
      )}
      {/* Du bi len chinh thuc khi hang con thieu (nhu demo) */}
      {!p.is_official && !p.team_id && officialsCount < 5 && (
        <div className="mt-2">
          <button
            onClick={async () => {
              const s = await act('promotePlayer', { playerId: p.id });
              if (s) notify(`${p.name} đã lên chính thức.`);
            }}
            className="rounded-lg bg-violet-100 px-3 py-1.5 text-xs font-bold text-violet-700"
          >
            Lên chính thức (hạng còn thiếu)
          </button>
        </div>
      )}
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

export function RosterTab({ state, act, notify }: TabProps) {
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
      <p className="text-sm font-semibold text-slate-600">
        Đổi tên bất cứ lúc nào · đổi vị trí chỉ khi chưa xếp đội · thêm VĐV (hạng đã đủ 5 chính thức thì vào dự bị) · thay chính thức bằng dự bị cùng hạng hoặc tên mới, giữ nguyên đội · xóa chỉ khi chưa xếp đội.
      </p>
      <Card>
        <SectionTitle>Thêm vận động viên</SectionTitle>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Tên vận động viên" className="flex-1 rounded-xl border border-violet-300 px-3 py-2 text-sm" />
          <select value={newPos} onChange={(e) => setNewPos(e.target.value as Position)} className="rounded-xl border border-violet-300 px-3 py-2 text-sm">
            {POSITIONS.filter((pp) => pp !== 'Nu').map((pos) => (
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
              <h3 className="font-extrabold uppercase tracking-wide text-[#2e1065]">
                {pos === 'Nu' ? 'Nữ · Đội trưởng' : `Hạng ${POSITION_LABEL[pos]}`}
              </h3>
              <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${officials >= 5 ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                {officials}/5 chính thức
              </span>
            </div>
            <div className="space-y-2">
              {list.map((p) => (
                <PlayerRow key={p.id} p={p} state={state} act={act} notify={notify} />
              ))}
            </div>
          </Card>
        );
      })}
    </div>
  );
}

// ---------------- Tab Boc tham ----------------
// ---------------- Tab Boc tham ----------------
export function DrawTab({ state, act, confirm, notify, onDrawn, busy, now }: TabProps) {
  const [swapA, setSwapA] = useState('');
  const [swapB, setSwapB] = useState('');
  const [showLog, setShowLog] = useState(false);
  const [showRosterList, setShowRosterList] = useState(false);
  const [showSwap, setShowSwap] = useState(false);
  const [showRoster, setShowRoster] = useState(false);
  // Hieu ung quay ten khi boc tham: quay giam dan (nhanh luc dau, cham
  // dan ve cuoi, ~0.95s), moi ten chon ngau nhien khong lap ten vua hien
  // de cam giac nhu quay that, roi dung o nguoi boc duoc.
  const [spinning, setSpinning] = useState(false);
  const [spinName, setSpinName] = useState<string | null>(null);
  const [spinKey, setSpinKey] = useState(0);
  const [lastDraw, setLastDraw] = useState<{ woman: string; player: string; round: Position; teamId: number; eventId: number } | null>(null);
  // Hop ket qua boc: cuon muot toi day neu no nam ngoai man hinh.
  const resultRef = useRef<HTMLDivElement | null>(null);
  const spinTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (spinTimer.current) clearTimeout(spinTimer.current);
      // Huy co "dang boc" neu unmount giua luc quay (de refetch 10s chay lai).
      delete document.body.dataset.drawing;
    },
    [],
  );
  const ds = state.draw_status;
  const drawnCount = state.draw_events.length;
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
    setSpinKey((k) => k + 1);
    // Bao trang dung refetch 10s chen giua luc quay (de khung khong giat).
    document.body.dataset.drawing = '1';
    // Giu ket qua luot truoc hien trong luc quay (khong xoa lastDraw) —
    // dong ket qua co chieu cao co dinh nen khung khong nhay.
    const delays = [70, 70, 80, 90, 100, 115, 130, 150, 180];
    let idx = Math.floor(Math.random() * remaining.length);
    setSpinName(remaining[idx].name);
    const step = (i: number) => {
      if (i >= delays.length) return;
      spinTimer.current = setTimeout(() => {
        let next = Math.floor(Math.random() * remaining.length);
        if (remaining.length > 1) while (next === idx) next = Math.floor(Math.random() * remaining.length);
        idx = next;
        setSpinName(remaining[idx].name);
        step(i + 1);
      }, delays[i]);
    };
    step(0);
    await new Promise((r) => setTimeout(r, 950));
    if (spinTimer.current) {
      clearTimeout(spinTimer.current);
      spinTimer.current = null;
    }
    const before = state.draw_events.length;
    const s = await act('drawNext');
    if (s && s.draw_events.length > before) {
      const ev = s.draw_events[s.draw_events.length - 1];
      setSpinName(ev.player_name);
      setLastDraw({ woman: ev.woman_name, player: ev.player_name, round: ev.round, teamId: ev.team_id, eventId: ev.id });
      onDrawn?.(ev.team_id, ev.player_name);
      // Khong cuon trang sau khi boc — trang o yen tai cho (yeu cau cua Nguyen 2026-12-04).
    } else {
      setSpinName(null);
    }
    setSpinning(false);
    delete document.body.dataset.drawing;
  };

  // Moi lan bam "Boc lai 1 luot", "Doi cho 2 VDV" hay "Dat lai boc
  // tham" deu hoi ma PIN quan tri (khong nho phien) — ma dung thi moi
  // lam, sai ma thi bi chan. Server kiem tra lai ma o API.
  type PinTarget =
    | { kind: 'redraw'; id: number; label: string }
    | { kind: 'reset' }
    | { kind: 'swap'; aId: number; bId: number; label: string };
  const [pinTarget, setPinTarget] = useState<PinTarget | null>(null);
  const [pinValue, setPinValue] = useState('');
  const doRedraw = () => {
    const evs = state.draw_events;
    if (evs.length < 2) {
      notify('Chưa có lượt nào cùng vòng để đổi.', true);
      return;
    }
    const last = evs[evs.length - 1];
    const prev = [...evs].reverse().find((e) => e.round === last.round && e.id !== last.id);
    if (!prev) {
      notify('Chưa có lượt nào cùng vòng để đổi.', true);
      return;
    }
    setPinTarget({
      kind: 'redraw',
      id: prev.id,
      label: `Lượt ${prev.turn} vòng ${prev.round} (${prev.woman_name} bốc được ${prev.player_name})`,
    });
    setPinValue('');
  };
  const submitPin = async () => {
    if (!pinTarget) return;
    if (!pinValue.trim()) {
      notify('Nhập mã quản trị.', true);
      return;
    }
    const pin = pinValue.trim();
    let s: FullState | null = null;
    if (pinTarget.kind === 'redraw') {
      s = await act('redrawDraw', { eventId: pinTarget.id, adminPin: pin });
      if (s) notify('Đã bốc lại lượt này.');
    } else if (pinTarget.kind === 'reset') {
      s = await act('resetDraw', { adminPin: pin });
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
    } else {
      s = await act('swapPlayers', { playerAId: pinTarget.aId, playerBId: pinTarget.bId, adminPin: pin });
      if (s) {
        setSwapA('');
        setSwapB('');
        notify('Đã đổi chỗ 2 vận động viên.');
      }
    }
    if (s) {
      setPinTarget(null);
      setPinValue('');
    } else {
      // Sai ma: server da bao "Sai mã." — de hop mo de nhap lai.
      setPinValue('');
    }
  };
  // Noi dung hop PIN tuy theo hanh dong dang xin ma.
  const pinCopy =
    pinTarget?.kind === 'reset'
      ? { title: 'Đặt lại toàn bộ bốc thăm? Toàn bộ bốc thăm, đội, nhánh, tỉ số sẽ bị xóa về sạch 0/15.', confirm: 'Xác nhận đặt lại' }
      : pinTarget?.kind === 'swap'
        ? { title: `Đổi chỗ 2 VĐV? ${pinTarget.label}`, confirm: 'Xác nhận đổi chỗ' }
        : pinTarget
          ? { title: `Bốc lại lượt này? ${pinTarget.label} sẽ đổi vận động viên với lượt cuối cùng cùng vòng. Chỉ dùng được 1 lần trong cả giải.`, confirm: 'Xác nhận bốc lại' }
          : null;

  const doSwap = async () => {
    if (!swapA || !swapB) {
      notify('Chọn đủ 2 vận động viên để đổi chỗ.', true);
      return;
    }
    const a = state.players.find((p) => p.id === Number(swapA));
    const b = state.players.find((p) => p.id === Number(swapB));
    setPinTarget({
      kind: 'swap',
      aId: Number(swapA),
      bId: Number(swapB),
      label: `${a?.name ?? ''} (Đội ${a?.team_id ?? '?'}) ↔ ${b?.name ?? ''} (Đội ${b?.team_id ?? '?'})`,
    });
    setPinValue('');
  };

  const assignedMen = state.players.filter((p) => p.position !== 'Nu' && p.team_id);
  const swapCandidates = state.players.filter((p) => p.position !== 'Nu' && p.team_id);
  const anyMatchStarted = state.pairings.some((p) => p.matches.some((m) => m.status !== 'scheduled'));
  const n1Count = state.teams.filter((t) => t.branch === 'N1').length;
  const n2Count = state.teams.filter((t) => t.branch === 'N2').length;
  const nextLabel = ds.done ? 'Đã bốc xong' : `Hạng ${ds.round} · Đội ${ds.turn}`;
  const branchStateLabel = state.flags.branch_locked ? 'Đã chia · đã khóa' : 'Chưa chia nhánh';

  return (
    <div className="space-y-4">
      <div>
        <span className="mb-3 inline-block rounded-full bg-violet-100 px-3 py-1.5 text-[0.74rem] font-extrabold uppercase tracking-[0.12em] text-[#5011a0]">Bốc thăm xếp đội</span>
        <h2 className="text-[clamp(1.5rem,3.4vw,2.15rem)] font-black leading-tight text-[#2a0657]">Bốc thăm 15 lượt — hạng A, rồi B1, rồi B2</h2>
        <p className="mt-2.5 text-[1.02rem] text-[#55496e]">
          5 VĐV nữ là đội trưởng cố định, không bốc. Mỗi lượt bốc chọn ngẫu nhiên đều giữa các VĐV còn lại của hạng đó. Mọi thay đổi được lưu lại ngay và đồng bộ trên mọi máy.
        </p>
      </div>
      {/* Hang trang thai 3 o nhu demo */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card>
          <p key={drawnCount} className="draw-num-pop text-[1.65rem] font-black leading-tight text-[#2a0657] tabular-nums">{drawnCount}/15</p>
          <p className="text-[0.9rem] font-bold text-slate-500">Tiến độ bốc thăm</p>
        </Card>
        <Card>
          <p key={`${ds.round}-${ds.turn}-${drawnCount}`} className="draw-fade-up text-[1.65rem] font-black leading-tight text-[#2a0657]">{nextLabel}</p>
          <p className="text-[0.9rem] font-bold text-slate-500">Lượt tiếp theo</p>
        </Card>
        <Card>
          <p className="text-[1.65rem] font-black leading-tight text-[#2a0657]">{branchStateLabel}</p>
          <p className="text-[0.9rem] font-bold text-slate-500">Nhánh 1: 3 đội · Nhánh 2: 2 đội</p>
        </Card>
      </div>
      {ds.blocked_reason && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700">{ds.blocked_reason}</div>
      )}

      {/* (1) The boc tham tim — slot-stage nhu demo */}
      <div ref={resultRef} className={`slot-stage${lastDraw && !spinning ? ' revealed' : ''}`}>
        <p className="slot-lab">
          {spinning ? 'Đang quay…' : ds.done ? 'Bốc thăm hoàn tất · 15/15' : `Lượt ${drawnCount + 1}/15 · Hạng ${ds.round} → Đội ${ds.turn} · Người bốc: ${currentWoman?.name ?? '—'}`}
        </p>
        <p className={`slot-name${spinning ? ' spinning' : lastDraw && !ds.done ? ' reveal' : ' idle'}`}>
          <span key={spinning ? spinName ?? 'spin' : lastDraw ? `r-${lastDraw.eventId}` : 'idle'} className={spinning ? 'slot-cycle' : ''}>
            {spinning ? spinName ?? '…' : ds.done ? 'Đã bốc đủ 15/15' : lastDraw ? lastDraw.player : 'Sẵn sàng bốc thăm'}
          </span>
        </p>
        <div className="slot-progress" aria-hidden="true">
          {spinning && <div key={spinKey} className="slot-progress-fill" />}
        </div>
        {!ds.done ? (
          <div className="mt-5">
            <button onClick={doDraw} disabled={busy || spinning} className="min-h-[62px] w-full rounded-[14px] bg-[linear-gradient(135deg,#f5b921,#ffc94d)] px-6 py-4 text-[1.15rem] font-black text-[#3a2700] transition active:scale-[0.99] disabled:opacity-50">
              {spinning ? (
                <>
                  <span className="spin-ring" aria-hidden="true" />
                  Đang quay…
                </>
              ) : (
                'Bốc thăm lượt tiếp theo'
              )}
            </button>
          </div>
        ) : !state.flags.branch_locked ? (
          <div className="mt-5">
            {/* Nut vang nay CHIA NHANH THAT (khong chi cuon trang): bam la
                xao ngau nhien 3 doi Nhanh 1 + 2 doi Nhanh 2 roi khoa. */}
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
              disabled={busy || anyMatchStarted}
              className="min-h-[62px] w-full rounded-[14px] bg-[linear-gradient(135deg,#f5b921,#ffc94d)] px-6 py-4 text-[1.15rem] font-black text-[#3a2700] transition active:scale-[0.99] disabled:opacity-50"
            >
              {busy ? 'Đang chia nhánh…' : 'Chia nhánh — Xếp nhánh đấu ngay'}
            </button>
          </div>
        ) : null}
        {/* Dong ket qua co chieu cao co dinh — hien/an khong day nut ben duoi. */}
        <p className="slot-result">
          {spinning
            ? 'Đang bốc thăm…'
            : lastDraw
              ? `${lastDraw.woman} bốc được ${lastDraw.player} (${lastDraw.round}) — Đội ${lastDraw.teamId}`
              : ds.done
                ? 'Bốc thăm hoàn tất · 15/15'
                : ' '}
        </p>
      </div>
      <div className="flex flex-wrap gap-2.5">
        <button
          onClick={doRedraw}
          disabled={!drawnCount || state.flags.redraw_used || anyMatchStarted || spinning}
          className="rounded-[14px] border-[1.5px] border-violet-100 bg-white px-5 py-3 text-base font-extrabold text-[#1d1430] disabled:opacity-40"
        >
          Bốc lại 1 lượt{state.flags.redraw_used ? ' (đã dùng)' : ''}
        </button>
        <TwoClickButton
          label="Đặt lại bốc thăm"
          confirmLabel="Bấm lại để XÁC NHẬN đặt lại toàn bộ"
          onConfirm={() => {
            setPinTarget({ kind: 'reset' });
            setPinValue('');
          }}
          className="rounded-[14px] border-[1.5px] border-red-300 bg-white px-5 py-3 text-base font-extrabold text-red-600"
        />
      </div>
      {/* Hop nhap ma PIN khi bam "Boc lai 1 luot", "Doi cho 2 VDV" hay
          "Dat lai boc tham" — moi lan bam deu hoi lai. */}
      {pinTarget && pinCopy && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3.5">
          <p className="font-bold text-amber-900">{pinCopy.title}</p>
          <p className="mt-1 text-sm font-semibold text-amber-800">Nhập mã quản trị để xác nhận:</p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <input
              type="password"
              inputMode="numeric"
              autoComplete="off"
              value={pinValue}
              onChange={(e) => setPinValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submitPin();
              }}
              placeholder="Mã quản trị"
              className="w-[170px] rounded-[11px] border-[1.5px] border-amber-300 bg-white px-3 py-2.5 font-bold"
            />
            <button onClick={submitPin} className="rounded-[12px] bg-[#5011a0] px-4 py-2.5 font-extrabold text-white">
              {pinCopy.confirm}
            </button>
            <button
              onClick={() => {
                setPinTarget(null);
                setPinValue('');
              }}
              className="rounded-[12px] bg-white px-4 py-2.5 font-bold text-slate-600"
            >
              Hủy
            </button>
          </div>
        </div>
      )}
      {anyMatchStarted && <p className="rounded-[13px] border border-amber-200 bg-amber-50 px-4 py-3.5 text-base font-semibold text-amber-800">Đã có trận đấu bắt đầu nên “Bốc lại 1 lượt” và “Đổi chỗ 2 VĐV” đã bị chặn, đúng như bản live.</p>}
      <p className="font-semibold text-slate-500">“Đặt lại bốc thăm” xóa toàn bộ bốc thăm, đội, nhánh, tỉ số, tung xu và trạng thái trọng tài về sạch 0/15. “Bốc lại 1 lượt”, “Đổi chỗ 2 VĐV” và “Đặt lại bốc thăm” đều cần nhập mã quản trị.</p>

      {/* (2) Xep nhanh dau — ngay duoi the boc tham */}
      <Card id="branch-panel">
        <h3 className="text-[1.08rem] font-extrabold text-[#2a0657]">Xếp nhánh đấu</h3>
        {!ds.done ? (
          <p className="mt-1.5 font-semibold text-slate-500">Chia nhánh chỉ mở sau khi bốc đủ 15/15. Hiện tại mới bốc {drawnCount}/15 — bốc xong nút “Chia nhánh” sẽ hiện ngay ở thẻ bốc thăm phía trên.</p>
        ) : !state.flags.branch_locked ? (
          <>
            <p className="mb-3 mt-1.5 font-semibold text-slate-500">
              Chia 3 đội vào Nhánh 1 và 2 đội vào Nhánh 2 — bấm chia ngẫu nhiên ở thẻ bốc thăm phía trên, hoặc chọn tay từng đội rồi khóa nhánh. Hiện tại: Nhánh 1 có {n1Count}/3 · Nhánh 2 có {n2Count}/2.
            </p>
            {state.teams.map((t) => (
              <div key={t.id} className="mb-2 flex flex-wrap items-center gap-2">
                <span className="font-extrabold text-[#2e1065]">
                  Đội {t.id} <span className="font-semibold text-slate-500">(đội trưởng {teamCaptainName(state, t.id)})</span>
                </span>
                <select
                  value={t.branch ?? ''}
                  aria-label={`Chọn nhánh cho Đội ${t.id}`}
                  disabled={busy}
                  onChange={async (e) => {
                    const v = e.target.value === '' ? null : e.target.value;
                    const s = await act('setTeamBranch', { teamId: t.id, branch: v });
                    if (s) notify(v ? `Đội ${t.id} vào Nhánh ${v === 'N1' ? '1' : '2'}.` : `Đội ${t.id} chưa xếp nhánh.`);
                  }}
                  className="max-w-[340px] rounded-[11px] border-[1.5px] border-violet-200 px-3 py-2.5 text-base font-semibold disabled:opacity-50"
                >
                  <option value="">Chưa xếp nhánh</option>
                  <option value="N1">Nhánh 1</option>
                  <option value="N2">Nhánh 2</option>
                </select>
              </div>
            ))}
            <div className="mt-3">
              <button
                disabled={busy || !(n1Count === 3 && n2Count === 2)}
                onClick={async () => {
                  const s = await act('lockBranches');
                  if (s) notify('Đã khóa nhánh theo chọn tay.');
                }}
                className="rounded-[14px] bg-[#5011a0] px-5 py-3 text-base font-extrabold text-white disabled:opacity-40"
              >
                {busy ? 'Đang khóa…' : 'Khóa nhánh'}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="draw-fade-up my-3.5 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div className="rounded-[13px] border border-violet-200 bg-violet-50 px-4 py-3.5">
                <h4 className="mb-2 text-base font-extrabold text-[#2a0657]">Nhánh 1 · 3 đội</h4>
                <ul className="space-y-1.5">
                  {state.teams.filter((t) => t.branch === 'N1').map((t, i) => (
                    <li key={t.id} className="draw-log-in flex items-center gap-2 font-bold" style={{ animationDelay: `${i * 80}ms` }}>
                      <span className="grid h-[22px] w-[22px] flex-none place-items-center rounded-full border border-violet-200 bg-white text-[0.72rem] font-extrabold text-[#5011a0]">{i + 1}</span>
                      Đội {t.id} — {teamCaptainName(state, t.id)}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-[13px] border border-violet-200 bg-violet-50 px-4 py-3.5">
                <h4 className="mb-2 text-base font-extrabold text-[#2a0657]">Nhánh 2 · 2 đội</h4>
                <ul className="space-y-1.5">
                  {state.teams.filter((t) => t.branch === 'N2').map((t, i) => (
                    <li key={t.id} className="draw-log-in flex items-center gap-2 font-bold" style={{ animationDelay: `${i * 80}ms` }}>
                      <span className="grid h-[22px] w-[22px] flex-none place-items-center rounded-full border border-violet-200 bg-white text-[0.72rem] font-extrabold text-[#5011a0]">{i + 1}</span>
                      Đội {t.id} — {teamCaptainName(state, t.id)}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <p className="font-extrabold text-[#2a0657]">Đã chia nhánh (đã khóa). Muốn chia lại hãy Đặt lại bốc thăm.</p>
          </>
        )}
      </Card>

      {/* (3) Cac doi da boc */}
      <h3 className="mb-3.5 mt-8 text-[1.15rem] font-extrabold text-[#2a0657]">Các đội đã bốc — đội trưởng cố định là VĐV nữ</h3>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {state.teams.map((t) => {
          const filled = (['A', 'B1', 'B2'] as Position[]).every((pos) => t.members.some((x) => x.position === pos));
          const justDrawnTeam = lastDraw?.teamId === t.id;
          return (
            <div key={t.id} id={`team-card-${t.id}`} className={`team-card overflow-hidden rounded-2xl border bg-white shadow-sm ${filled ? 'border-amber-400' : 'border-violet-100'}`}>
              {justDrawnTeam && lastDraw && <span key={lastDraw.eventId} className="draw-team-glow" aria-hidden="true" />}
              <div className="bg-[linear-gradient(120deg,#5011a0,#3a0a78)] px-4 py-3.5 text-white">
                <p className="text-[1.15rem] font-extrabold">Đội {t.id}</p>
                <p className="text-[0.88rem] font-semibold text-[#e6dbfc]">
                  Đội trưởng: <b className="text-amber-400">{teamCaptainName(state, t.id)}</b>
                </p>
              </div>
              {(['A', 'B1', 'B2', 'Nu'] as Position[]).map((pos) => {
                const m = t.members.find((x) => x.position === pos);
                const justDrawn = lastDraw?.teamId === t.id && lastDraw?.round === pos;
                return (
                  <div key={pos} className={`flex items-center gap-2.5 border-t border-violet-50 px-4 py-2.5 ${justDrawn ? 'draw-flash-white' : ''}`}>
                    <span className={`grid h-9 w-9 flex-none place-items-center rounded-[9px] text-[0.78rem] font-black ${pos === 'Nu' ? 'bg-amber-50 text-amber-700' : 'bg-violet-50 text-[#5011a0]'}`}>{POSITION_LABEL[pos]}</span>
                    {m ? <span className="font-bold">{m.name}</span> : <span className="text-[0.9rem] font-semibold italic text-slate-500">Chưa bốc…</span>}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>

      {/* (4) Nhat ky boc tham — thu gon mac dinh */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <h3 className="text-[1.08rem] font-extrabold text-[#2a0657]">Nhật ký bốc thăm</h3>
          <button onClick={() => setShowLog(!showLog)} className="rounded-[14px] bg-[#5011a0] px-4 py-2.5 text-[0.95rem] font-extrabold text-white">
            {showLog ? 'Thu gọn' : 'Mở nhật ký bốc thăm'}
          </button>
        </div>
        {showLog ? (
          state.draw_events.length === 0 ? (
            <p className="mt-2.5 font-semibold text-slate-500">Chưa có lượt bốc nào. Lượt đầu tiên — Hạng A · Lượt 1/15: Người bốc: {teamCaptainName(state, 1)} — Đội 1.</p>
          ) : (
            <ol className="mt-3.5 space-y-2">
              {state.draw_events.map((ev, i) => (
                <li key={ev.id} className={`rounded-[11px] border border-violet-100 bg-white px-3.5 py-2.5 font-semibold ${lastDraw?.eventId === ev.id ? 'draw-log-in' : ''}`}>
                  <span className="block font-black text-[#2a0657]">
                    Lượt {i + 1}/15 · Hạng {ev.round} — Người bốc: {ev.woman_name} — Đội {ev.team_id}
                  </span>
                  Kết quả: <b>{ev.player_name}</b> · Hạng {ev.round} → Đội {ev.team_id}
                </li>
              ))}
            </ol>
          )
        ) : (
          <p className="mt-2.5 font-semibold text-slate-500">Đã bốc {drawnCount}/15 lượt — đang thu gọn, bấm “Mở nhật ký bốc thăm” để xem chi tiết từng lượt.</p>
        )}
      </Card>

      {/* (5) Danh sach VDV & phan hang — thu gon mac dinh */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <h3 className="text-[1.08rem] font-extrabold text-[#2a0657]">Danh sách vận động viên &amp; phân hạng</h3>
          <button onClick={() => setShowRosterList(!showRosterList)} className="rounded-[14px] bg-[#5011a0] px-4 py-2.5 text-[0.95rem] font-extrabold text-white">
            {showRosterList ? 'Thu gọn' : 'Mở xem'}
          </button>
        </div>
        {showRosterList ? (
          <div className="mt-3.5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {POSITIONS.filter((pp) => pp !== 'Nu').map((pos) => {
              const list = state.players.filter((p) => p.position === pos);
              const officials = list.filter((p) => p.is_official);
              const assigned = officials.filter((p) => p.team_id).length;
              return (
                <div key={pos} className="rounded-2xl border border-violet-100 bg-white p-[18px]">
                  <h4 className="text-[1.02rem] font-extrabold text-[#2a0657]">Hạng {POSITION_LABEL[pos]}</h4>
                  <p className="mb-2.5 text-[0.88rem] font-semibold text-slate-500">
                    Chính thức: {officials.length}/5 · Đã xếp đội: {assigned}
                  </p>
                  <ul className="space-y-1.5">
                    {list.map((p, i) => (
                      <li key={p.id} className={`flex items-center gap-2 font-bold ${p.team_id ? 'text-slate-500 line-through' : ''}`}>
                        <span className="grid h-[22px] w-[22px] flex-none place-items-center rounded-full bg-violet-50 text-[0.72rem] font-extrabold text-[#5011a0]">{i + 1}</span>
                        {p.name}
                        {!p.is_official && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[0.74rem] font-extrabold text-amber-700">Dự bị</span>}
                        {p.team_id && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[0.74rem] font-extrabold text-violet-700">Đội {p.team_id}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
            <div className="rounded-2xl border border-violet-100 bg-white p-[18px]">
              <h4 className="text-[1.02rem] font-extrabold text-[#2a0657]">Nữ · Đội trưởng</h4>
              <p className="mb-2.5 text-[0.88rem] font-semibold text-slate-500">5 đội trưởng cố định — không bốc thăm</p>
              <ul className="space-y-1.5">
                {state.players
                  .filter((p) => p.position === 'Nu')
                  .sort((a, b) => (a.team_id ?? 99) - (b.team_id ?? 99))
                  .map((p, i) => (
                    <li key={p.id} className="flex items-center gap-2 font-bold">
                      <span className="grid h-[22px] w-[22px] flex-none place-items-center rounded-full bg-violet-50 text-[0.72rem] font-extrabold text-[#5011a0]">{i + 1}</span>
                      {p.name}
                      <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[0.74rem] font-extrabold text-violet-700">Đội {p.team_id}</span>
                    </li>
                  ))}
              </ul>
            </div>
          </div>
        ) : (
          <p className="mt-2.5 font-semibold text-slate-500">Đang thu gọn — bấm “Mở xem” để xem danh sách đầy đủ 20 VĐV theo hạng A, B1, B2 và Nữ.</p>
        )}
      </Card>

      {/* (6) Doi cho 2 VDV — thu gon mac dinh */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <h3 className="text-[1.08rem] font-extrabold text-[#2a0657]">Đổi chỗ 2 VĐV cùng vị trí</h3>
          <button onClick={() => setShowSwap(!showSwap)} className="rounded-[14px] bg-[#5011a0] px-4 py-2.5 text-[0.95rem] font-extrabold text-white">
            {showSwap ? 'Thu gọn' : 'Mở đổi chỗ'}
          </button>
        </div>
        {showSwap ? (
          <>
            <p className="mb-3 mt-2.5 font-semibold text-slate-500">Chọn 2 VĐV cùng hạng, khác đội để đổi đội cho nhau. Bị chặn khi đã có trận đấu bắt đầu.</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[0.85rem] font-extrabold text-slate-500">VĐV thứ nhất</label>
                <select value={swapA} onChange={(e) => setSwapA(e.target.value)} className="w-full rounded-[11px] border-[1.5px] border-violet-200 px-3 py-2.5 font-semibold">
                  <option value="">— Chọn VĐV —</option>
                  {swapCandidates.map((p) => (
                    <option key={p.id} value={p.id}>{p.name} · {POSITION_LABEL[p.position]} · Đội {p.team_id}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[0.85rem] font-extrabold text-slate-500">VĐV thứ hai</label>
                <select value={swapB} onChange={(e) => setSwapB(e.target.value)} className="w-full rounded-[11px] border-[1.5px] border-violet-200 px-3 py-2.5 font-semibold">
                  <option value="">— Chọn VĐV —</option>
                  {swapCandidates.map((p) => (
                    <option key={p.id} value={p.id}>{p.name} · {POSITION_LABEL[p.position]} · Đội {p.team_id}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="mt-3">
              <button onClick={doSwap} disabled={assignedMen.length < 2 || anyMatchStarted} className="rounded-[14px] bg-[#5011a0] px-5 py-3 text-base font-extrabold text-white disabled:opacity-40">
                Đổi chỗ 2 VĐV
              </button>
            </div>
          </>
        ) : (
          <p className="mt-2.5 font-semibold text-slate-500">Đang thu gọn — bấm “Mở đổi chỗ” để mở form đổi chỗ 2 VĐV cùng vị trí.</p>
        )}
      </Card>

      {/* (7) Nhap doi & VDV — CUOI CUNG, thu gon mac dinh */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <h3 className="text-[1.08rem] font-extrabold text-[#2a0657]">Nhập đội &amp; vận động viên (Sửa đội &amp; VĐV)</h3>
          <button onClick={() => setShowRoster(!showRoster)} className="rounded-[14px] bg-[#5011a0] px-4 py-2.5 text-[0.95rem] font-extrabold text-white">
            {showRoster ? 'Thu gọn' : 'Mở sửa đội & VĐV'}
          </button>
        </div>
        {showRoster ? (
          <div className="draw-fade-up mt-3 border-t border-violet-100 pt-3">
            <RosterTab state={state} act={act} confirm={confirm} notify={notify} now={now} busy={busy} onDrawn={onDrawn} />
          </div>
        ) : (
          <p className="mt-2.5 font-semibold text-slate-500">Đang thu gọn — bấm “Mở sửa đội &amp; VĐV” để mở form sửa tên, đổi vị trí, thêm/thay/xóa VĐV.</p>
        )}
      </Card>
    </div>
  );
}

// ---------------- Tab Lich thi dau ----------------
// ---------------- Tab Lich thi dau ----------------
export function ScheduleTab({ state, now }: TabProps) {
  // Lich timeline (phuong an demo): thanh tien trinh ngay 08:00 -> 15:20,
  // bo loc theo vong, 32 the tran 2 phia nhom theo moc gio, mau vien theo
  // vong, ket qua tung luot o duoi. Lich chi co sau khi boc tham xong
  // 15/15 VA da chia nhanh (3 doi N1, 2 doi N2).
  const [stageFilter, setStageFilter] = useState<'all' | PairingStage>('all');
  const sched = buildFlatSchedule(state);
  const intro = (
    <Card>
      <p className="text-sm text-slate-700">
        <b>{TOURNAMENT.dateLabel}</b> · Khai mạc <b>{TOURNAMENT.openingLabel}</b> · Bắt đầu <b>{TOURNAMENT.startLabel}</b> · Trọng tài chính <b>{TOURNAMENT.referee}</b> · <b>{TOURNAMENT.courts} sân</b> · Vòng nhánh 08:00–10:30, mỗi trận 15 phút; lịch chạy <b>xuyên suốt, không nghỉ trưa</b> — play-off PO-01 và bán kết BK-02 cùng bắt đầu 10:45 (mỗi lượt một sân), bán kết BK-01 lúc 12:45, chung kết 14:10–15:20.
      </p>
      <p className="mt-2 text-sm text-slate-700">
        Giờ hiển thị chỉ là <b>dự kiến</b> — trận có thể nhanh hoặc chậm hơn. Khi trận đầu tiên bắt đầu, giờ bắt đầu thực tế đó làm <b>mốc chuẩn</b> và các trận sau tự dời theo giờ kết thúc thật. Giờ bắt đầu và kết thúc thực tế của mỗi trận được ghi lại vào số liệu.
      </p>
    </Card>
  );
  const schedHeader = (
    <div>
      <span className="mb-3 inline-block rounded-full bg-violet-100 px-3 py-1.5 text-[0.74rem] font-extrabold uppercase tracking-[0.12em] text-[#5011a0]">Lịch thi đấu</span>
      <h2 className="text-[clamp(1.5rem,3.4vw,2.15rem)] font-black leading-tight text-[#2a0657]">32 trận theo dòng thời gian · 8 lượt đấu · 2 sân</h2>
      <p className="mt-2.5 text-[1.02rem] text-[#55496e]">
        Các trận xếp dọc theo mốc giờ trong ngày, màu riêng theo từng vòng, lọc nhanh theo vòng ở đầu tab. Lịch chỉ hiện sau khi bốc đủ 15/15 và đã chia nhánh. Giờ là giờ dự kiến; giờ thật của ngày 05/12 sẽ làm mốc dịch lịch cho các trận sau.
      </p>
    </div>
  );
  if (!sched.ready) {
    const msg = !state.draw_status.done
      ? `Chưa có lịch thi đấu. Lịch chỉ được lập sau khi bốc thăm xong 15/15 lượt và chia nhánh xong. Hiện bốc thăm mới được ${sched.drawnCount}/15 lượt — hãy sang tab Bốc thăm để bốc thăm trước, bốc xong bấm Chia Nhánh thì lịch thi đấu mới hiện ở đây.`
      : 'Đã bốc thăm xong 15/15 lượt nhưng chưa chia nhánh. Hãy sang tab Bốc thăm bấm Chia Nhánh (3 đội Nhánh 1, 2 đội Nhánh 2) — chia nhánh xong lịch thi đấu mới hiện ở đây.';
    return (
      <div className="space-y-4">
        {schedHeader}
        {intro}
        <Card>
          <p className="text-[1.05rem] font-black text-[#2a0657]">Lịch thi đấu chưa hiện — cần bốc đủ 15/15 và đã chia nhánh.</p>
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
  const pct = Math.round((finishedCount / 32) * 100);
  const marks = [
    { t: '08:00', l: 'Vòng nhánh', p: 0 },
    { t: '10:45', l: 'Play-off · BK-02', p: 38 },
    { t: '12:45', l: 'Bán kết 1', p: 65 },
    { t: '14:10', l: 'Chung kết', p: 84 },
    { t: '15:20', l: 'Kết thúc', p: 100 },
  ];
  const stageLabelOf = (p: PairingState): string =>
    p.stage === 'branch' ? `Vòng nhánh · Nhánh ${p.branch === 'N1' ? '1' : '2'}` : p.label;
  const roundCls = (p: PairingState): string =>
    p.stage === 'branch' ? 'r-branch' : p.stage === 'playoff' ? 'r-po' : p.stage === 'semi' ? 'r-bk' : 'r-ck';
  const roundNameOf = (p: PairingState): string =>
    p.stage === 'branch' ? 'Vòng nhánh' : p.stage === 'playoff' ? 'Play-off' : p.stage === 'semi' ? 'Bán kết' : 'Chung kết';
  // Gio hien thi nhu demo: gio du kien + hau to theo trang thai that.
  const timeTextOf = (m: MatchState): string => {
    const base = fmtTimeVN(m.projected_start);
    if (m.status === 'live') return `${base} (bắt đầu thực tế ${fmtTimeVN(m.started_at)})`;
    if (m.status === 'finished' && m.duration_seconds != null) return `${base} (thực tế · ${fmtClock(m.duration_seconds)})`;
    return `${base} (dự kiến)`;
  };
  const matchCard = (p: PairingState, m: MatchState) => {
    const winSide = m.status === 'finished' ? ((m.own_a ?? 0) > (m.own_b ?? 0) ? 'a' : 'b') : null;
    const side = (s: 'a' | 'b') => {
      const teamName = s === 'a' ? p.team_a_name : p.team_b_name;
      const pair = s === 'a' ? m.pair_a : m.pair_b;
      const score = s === 'a' ? (m.match_no === 4 ? m.own_a ?? 0 : m.score_a ?? 0) : (m.match_no === 4 ? m.own_b ?? 0 : m.score_b ?? 0);
      const won = winSide === s;
      return (
        <div className="flex items-center gap-3 pt-2.5">
          <div className="min-w-0 flex-1">
            <span className="block text-[0.8rem] font-black uppercase tracking-wide text-slate-500">{teamName ?? 'Chưa xác định'}</span>
            <span className={`block break-words text-[1.04rem] font-extrabold leading-snug ${won ? 'text-[#2e1065]' : 'text-[#1d1430]'}`}>{pair ?? '—'}</span>
          </div>
          <span className={`min-w-[54px] text-right text-[2rem] font-black leading-none tabular-nums ${won ? 'text-[#b97e04]' : 'text-[#2e1065]'}`}>{score}</span>
        </div>
      );
    };
    return (
      <article
        className={`mc2 mc2-stage-${p.stage} ${p.stage === 'final' ? 'md:col-span-2' : ''} ${m.status === 'live' ? 'border-red-300 bg-red-50/40' : ''}`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-black text-[#2e1065]">{p.id} · Trận {m.match_no}</span>
          <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-extrabold text-violet-700">Sân {m.court}</span>
          <span className="ml-auto"><StatusBadge status={m.status} /></span>
        </div>
        <span className={`mt-2.5 inline-block rounded-full px-2.5 py-1 text-[0.8rem] font-extrabold ${p.stage === 'playoff' ? 'bg-amber-100 text-amber-800' : p.stage === 'semi' ? 'bg-orange-100 text-orange-800' : p.stage === 'final' ? 'bg-amber-400 text-[#3a2700]' : 'bg-violet-100 text-violet-800'}`}>
          {matchContentLabel(m.match_no)} · {stageLabelOf(p)}
        </span>
        {side('a')}
        <p className="mt-1.5 text-center text-[0.68rem] font-extrabold tracking-[0.16em] text-slate-500">— VS —</p>
        {side('b')}
        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-dashed border-violet-100 pt-2.5 text-[0.88rem] font-bold text-[#b97e04]">
          <span className="tabular-nums">{timeTextOf(m)}</span>
          {m.status === 'live' && m.started_at && (
            <span className="font-black tabular-nums text-red-600">
              Đang đấu · {fmtClock(Math.max(0, Math.floor((now - new Date(m.started_at).getTime()) / 1000)))}
            </span>
          )}
          {m.match_no === 4 && m.score_a != null && m.score_b != null && (
            <span className="ml-auto rounded-full bg-[#5011a0] px-2.5 py-0.5 text-[0.76rem] font-extrabold text-white">Tổng {m.score_a}–{m.score_b}</span>
          )}
        </div>
      </article>
    );
  };
  return (
    <div className="space-y-4">
      {schedHeader}
      {intro}
      {/* (1) Thanh tien trinh ngay thi dau 08:00 → 15:20 */}
      <Card>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-[1.12rem] font-black text-[#2a0657]">Ngày thi đấu — Thứ Bảy 05/12/2026</p>
            <p className="text-[0.95rem] font-semibold text-slate-500">Khai mạc 7h30 · Thi đấu 8h00 – 15h20 · Không nghỉ trưa · Trọng tài chính: Nam Kenny</p>
          </div>
          <div className="text-right">
            <b className="block text-2xl font-black leading-none text-[#5011a0] tabular-nums">{finishedCount}/32</b>
            <span className="text-[0.82rem] font-bold text-slate-500">trận đã xong{liveCount ? ` · ${liveCount} trận đang đấu` : ''}</span>
          </div>
        </div>
        <div className="relative mx-2.5 mt-7 h-3 rounded-full bg-[#e7dcfb]">
          <div className="dp-fill h-full rounded-full" style={{ width: `${pct}%` }} />
          {marks.map((mk) => (
            <span key={mk.t} className={`dp-dot${mk.p <= pct ? ' done' : ''}`} style={{ left: `${mk.p}%` }} />
          ))}
        </div>
        <div className="mt-3 flex justify-between gap-1">
          {marks.map((mk) => (
            <div key={mk.t} className="min-w-0 flex-1 text-center first:text-left last:text-right">
              <b className="block text-[0.9rem] text-[#2a0657] tabular-nums">{mk.t}</b>
              <span className="text-[0.72rem] font-bold uppercase tracking-wide text-slate-500">{mk.l}</span>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[0.92rem] font-semibold text-slate-500">
          Giờ trên lịch là giờ dự kiến — trận đầu tiên bắt đầu thật làm mốc chuẩn, các trận sau dịch theo giờ bắt đầu/kết thúc thật của ngày 05/12.
        </p>
      </Card>
      {/* (2) Bo loc nhanh theo vong + chu thich mau */}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Lọc lịch thi đấu theo vòng">
        {(
          [
            ['all', 'Tất cả'],
            ['branch', 'Vòng nhánh'],
            ['playoff', 'Play-off'],
            ['semi', 'Bán kết'],
            ['final', 'Chung kết'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setStageFilter(key)}
            aria-pressed={stageFilter === key}
            className={`sf-btn${stageFilter === key ? (key === 'final' ? ' on-gold' : ' on') : ''}`}
          >
            {label} <span className="ml-1 rounded-full bg-violet-100 px-2 py-0.5 text-[0.78rem] font-black text-violet-700">{stageCounts[key]}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[0.88rem] font-bold text-slate-500">
        <span><span className="mr-1.5 inline-block h-[11px] w-[11px] rounded-[3px] bg-[#5011a0] align-[-1px]" />Vòng nhánh</span>
        <span><span className="mr-1.5 inline-block h-[11px] w-[11px] rounded-[3px] bg-[#f5b921] align-[-1px]" />Play-off</span>
        <span><span className="mr-1.5 inline-block h-[11px] w-[11px] rounded-[3px] bg-[#e8590c] align-[-1px]" />Bán kết</span>
        <span><span className="mr-1.5 inline-block h-[11px] w-[11px] rounded-[3px] bg-[#b97e04] align-[-1px]" />Chung kết</span>
      </div>
      {/* (3) Timeline doc theo moc gio — dien thoai 1 cot, may tinh 2 cot theo san */}
      <div className="tl2 relative space-y-7">
        {groups.map((g) => {
          const rds = new Set(g.items.map(({ p }) => roundCls(p)));
          const mainRd = rds.size === 1 ? [...rds][0] : 'r-branch';
          const courts = [...new Set(g.items.map(({ m }) => m.court))].sort();
          const gsub = `${g.items.length}${g.items.length > 1 ? ' trận song song' : ' trận'} · ${courts.map((c) => `Sân ${c}`).join(' & ')}`;
          const isFinalGroup = g.items.some(({ p }) => p.stage === 'final');
          return (
            <div key={g.time} className="relative">
              <span className="tl2-dot" aria-hidden="true" />
              <div className="flex flex-wrap items-center gap-2.5">
                <span className={`text-2xl font-black leading-none tabular-nums ${isFinalGroup ? 'text-[#b97e04]' : 'text-[#2e1065]'}`}>{g.time}</span>
                <span className="text-[0.9rem] font-bold text-slate-500">{gsub}</span>
                <span className={`ml-auto rounded-full px-2.5 py-1 text-[0.76rem] font-extrabold uppercase tracking-wide ${mainRd === 'r-po' ? 'bg-amber-100 text-amber-800' : mainRd === 'r-bk' ? 'bg-orange-100 text-orange-800' : mainRd === 'r-ck' ? 'bg-amber-400 text-[#3a2700]' : 'bg-violet-100 text-violet-800'}`}>
                  {rds.size === 1 ? roundNameOf(g.items[0].p) : 'Nhiều vòng'}
                </span>
              </div>
              <div className={`mt-3 grid gap-3 ${isFinalGroup ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2'}`}>
                {g.items.map(({ p, m }) => (
                  <div key={m.id}>{matchCard(p, m)}</div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {/* (4) Ket qua tung luot — luot xong co bang vang doi thang o dau the */}
      <h3 className="mb-3.5 mt-8 text-[1.15rem] font-extrabold text-[#2a0657]">Kết quả từng lượt đấu</h3>
      <div className="space-y-4">
        {state.pairings
          .filter((p) => stageFilter === 'all' || p.stage === stageFilter)
          .map((p) => {
            const finished = isTieFinished(p) && p.winner_team_id != null;
            const live = p.matches.some((m) => m.status === 'live');
            return (
              <div key={p.id} className={`overflow-hidden rounded-2xl border bg-white shadow-sm ${finished ? 'border-2 border-amber-400' : 'border-violet-100'}`}>
                <div className={`flex flex-wrap items-center gap-2.5 px-4 py-3.5 text-white ${p.stage === 'branch' ? 'bg-[linear-gradient(120deg,#5011a0,#3a0a78)]' : 'bg-[linear-gradient(120deg,#3a0a78,#2a0657)]'}`}>
                  <span className="text-[1.05rem] font-black tracking-wide">{p.id}</span>
                  <span className="text-[0.9rem] font-semibold text-[#e6dbfc]">
                    {stageLabelOf(p)} · {p.team_a_name ?? 'Chưa xác định'} vs {p.team_b_name ?? 'Chưa xác định'}
                  </span>
                  <span className="ml-auto"><StatusBadge status={finished ? 'finished' : live ? 'live' : 'scheduled'} /></span>
                </div>
                {finished ? (
                  <TieWinnerBanner p={p} />
                ) : (
                  <p className="px-4 py-3 font-semibold text-slate-500">Lượt chưa đấu xong — bảng vàng đội thắng sẽ hiện ở đầu thẻ này ngay khi lượt kết thúc.</p>
                )}
              </div>
            );
          })}
      </div>
    </div>
  );
}

// ---------------- Tab Live Score theo san ----------------
// Moi san co 1 tran hien tai (dang dau hoac sap dau som nhat). Trong tai
// bam "Toi la trong tai tran nay" de mo khoa bam diem cho dung san do;
// 2 san doc lap. Tung xu that ngoai san, ghi ket qua bang wizard 4 buoc.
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
  const finished = all
    .filter(({ m }) => m.status === 'finished' && m.court === court)
    .sort((a, b) => (b.m.ended_at ?? '').localeCompare(a.m.ended_at ?? ''));
  if (finished.length > 0) return { ...finished[0], upcoming: false };
  return null;
}

// Ten cap doi; chi to sang nguoi giao cau hien tai TRONG BANG TI SO LON
// (highlight=true) — danh sach cap phia tren khong to, nhu demo.
function PairNames({ state, p, m, side, highlight = false }: { state: FullState; p: PairingState; m: MatchState; side: 'a' | 'b'; highlight?: boolean }) {
  const teamId = side === 'a' ? p.team_a_id : p.team_b_id;
  const [n1, n2] = pairMemberNames(state, p, m.match_no, teamId);
  if (!n1 && !n2) return <span className="text-slate-400">—</span>;
  const render = (n: string | null) => {
    if (!n) return null;
    // Nguoi giao cau HIEN TAI do server tinh lai sau moi diem (tung xu +
    // lich su rally, luat doi BWF) — khong phai nguoi giao dau tinh.
    const isServer = highlight && m.server_name === n && m.status !== 'finished';
    return (
      <span
        key={n}
        className={
          isServer
            ? 'rounded-md border-2 border-yellow-500 bg-yellow-300 px-1.5 py-0 font-black text-yellow-950'
            : ''
        }
        title={isServer ? 'Người giao cầu hiện tại' : undefined}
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

// Wizard tung xu hien NOI TUYEN trong the san (nhu demo): khung tim
// ngay duoi dong "Che do trong tai", thay vi modal phu man hinh.
// Du 4 buoc: doi thang tung xu -> phat cau truoc/chon san -> ai giao dau
// -> ai nhan dau. Nut Quay lai (buoc >1) + "Huy tung xu" (tat ca che do
// trong tai cua san do).
export function TossWizardInline({
  state,
  wizard,
  setWizard,
  finishWizard,
  onCancel,
}: {
  state: FullState;
  wizard: WizardState;
  setWizard: (w: WizardState | null) => void;
  finishWizard: (firstReceiver: string) => void;
  onCancel: () => void;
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
  // Nut buoc wizard nhu demo: khoi, full-width, chu trai, nen trang.
  const wizBtn =
    'mt-2 block min-h-[3.2rem] w-full rounded-xl border border-violet-200 bg-white px-3 py-3 text-left text-base font-bold text-[#5011a0]';
  const steps = ['Đội thắng tung xu', 'Chọn phát cầu / sân', 'Người giao cầu đầu', 'Người nhận giao đầu'];
  return (
    <div className="mt-3 rounded-xl bg-violet-50 px-3 py-2.5">
      <div className="flex flex-wrap gap-1.5">
        {steps.map((s2, i) => (
          <span key={s2} className={`wstep${wizard.step === i + 1 ? ' on' : wizard.step > i + 1 ? ' done' : ''}`}>
            Bước {i + 1}: {s2}
          </span>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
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
          <button onClick={onCancel} className="rounded-lg border border-violet-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-500">
            Hủy tung xu
          </button>
        </span>
      </div>
      <p className="mt-1 text-xs text-slate-500">Trọng tài tung xu thật ngoài sân, rồi ghi lại kết quả tại đây.</p>
      {wizard.step === 1 && (
        <div>
          <p className="mt-2 text-sm font-bold text-slate-700">Bước 1/4 — Đội nào thắng tung xu?</p>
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
          <p className="mt-2 text-sm font-bold text-slate-700">Bước 2/4 — {winnerName} thắng tung xu, chọn gì?</p>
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
          <p className="mt-2 text-sm font-bold text-slate-700">Bước 3/4 — {serveName} giao cầu trước. Ai giao cầu đầu?</p>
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
          <p className="mt-2 text-sm font-bold text-slate-700">Bước 4/4 — {recvName} nhận giao. Ai nhận giao đầu?</p>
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
  onCancelWizard,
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
  onCancelWizard: (court: number) => void;
  wizard: WizardState | null;
  setWizard: (w: WizardState | null) => void;
  finishWizard: (firstReceiver: string) => void;
}) {
  const drawnCount = state.draw_events.length;
  const schedReady = state.draw_status.done && state.flags.branch_locked;
  const [reviewOpen, setReviewOpen] = useState<Record<string, boolean>>({});
  const found = findCourtMatch(state, court);
  if (!schedReady) {
    return (
      <Card>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-extrabold text-[#2e1065]">Sân {court}</h3>
          <span className="ml-auto rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">Chờ bốc thăm</span>
        </div>
        <p className="mt-2 text-sm font-semibold text-slate-500">
          Thẻ sân sẽ mở sau khi bốc đủ 15/15 và đã chia nhánh. Hiện tại: bốc thăm {drawnCount}/15.
        </p>
      </Card>
    );
  }
  if (!found) {
    return (
      <Card>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-extrabold text-[#2e1065]">Sân {court}</h3>
        </div>
        <p className="mt-2 text-sm font-semibold text-slate-500">Chưa xác định được trận trên sân này — các đội của vòng loại trực tiếp sẽ hiện khi vòng trước kết thúc.</p>
      </Card>
    );
  }
  const { p, m, upcoming } = found;
  const elapsed = m.status === 'live' && m.started_at ? Math.floor((now - new Date(m.started_at).getTime()) / 1000) : null;
  const ready = predecessorsDone(p, m);
  const statusTxt = m.status === 'live' ? 'Đang đấu' : m.status === 'finished' ? 'Đã đấu xong' : 'Sắp đấu';
  const ownA = m.own_a ?? 0;
  const ownB = m.own_b ?? 0;
  // Tran 4: moc thang la 21, hoac 25 khi tran da mo rong (co extended_25
  // do server ghi dung luc tong hoa o 21).
  const m4Target = m.match_no === 4 && m.extended_25 ? 25 : 21;
  const decided = ownA >= m4Target || ownB >= m4Target || m.status === 'finished';
  const m4Locked = m.match_no === 4 && !predecessorsDone(p, m);
  const plusDis = m4Locked || decided;
  // Tran 4: ghi chu cham 80 (nhu demo) — doi nao cham 80 truoc thi khoa,
  // chua ai cham thi hien so diem con thieu cua moi doi. Neu tran 4 da mo
  // rong toi 25 thi hien ro moc 25 + tong hien tai thay vi moc 80 (tong
  // co the da lech sau khi mo rong, nen khong noi "dang hoa" nua).
  const m4Note =
    m.match_no === 4 && m.score_a != null && m.score_b != null
      ? (() => {
          const winnerTotal = p.winner_team_id === p.team_a_id ? m.score_a : p.winner_team_id === p.team_b_id ? m.score_b : null;
          const winnerName = p.winner_team_id === p.team_a_id ? p.team_a_name : p.winner_team_id === p.team_b_id ? p.team_b_name : null;
          if (winnerTotal != null && winnerTotal >= 80 && winnerName) return `${winnerName} đã chạm 80 trước — thắng lượt đã khóa`;
          if (m.extended_25 && m.status !== 'finished') return `Trận 4 đấu tới 25 — tổng ${m.score_a}–${m.score_b}`;
          return `${p.team_a_name ?? '—'} còn cần ${Math.max(0, 80 - m.score_a)} điểm · ${p.team_b_name ?? '—'} còn cần ${Math.max(0, 80 - m.score_b)} điểm để chạm 80`;
        })()
      : null;
  const tossServeName = m.toss ? (m.toss.serveTeam === p.team_a_id ? p.team_a_name : p.team_b_name) : null;
  const tossRecvName = m.toss ? (m.toss.serveTeam === p.team_a_id ? p.team_b_name : p.team_a_name) : null;
  const tossOtherId = m.toss ? (m.toss.winnerTeam === p.team_a_id ? p.team_b_id : p.team_a_id) : null;
  const finishedSiblings = p.matches.filter((x) => x.match_no !== m.match_no && x.status === 'finished');
  return (
    <Card id={`court-card-${court}`} className={m.status === 'live' ? 'border-amber-400' : ''}>
      {/* Header nhu demo: "San 1 · N1-01 · Tran 1 · 08:00" + chip trang thai */}
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-extrabold text-[#2e1065]">
          Sân {court} · {p.id} · Trận {m.match_no} · {fmtTimeVN(m.projected_start)}
        </h3>
        <span className="ml-auto"><StatusBadge status={m.status} /></span>
      </div>
      <p className="mt-1 text-[0.82rem] font-extrabold uppercase tracking-wide text-[#b97e04]">
        {p.label} · {statusTxt}
      </p>
      <p className="mt-1 text-[1.08rem] font-extrabold text-[#1d1430]">
        {p.team_a_name ?? 'Chưa xác định'} vs {p.team_b_name ?? 'Chưa xác định'}
      </p>
      {/* Hop ten cap doi tung ben */}
      <div className="mt-2.5 grid gap-2">
        <div className="rounded-[11px] bg-violet-50 px-3 py-2.5 font-bold">
          <b className="text-[#5011a0]">{p.team_a_name ?? '—'}:</b> <PairNames state={state} p={p} m={m} side="a" />
        </div>
        <div className="rounded-[11px] bg-violet-50 px-3 py-2.5 font-bold">
          <b className="text-[#5011a0]">{p.team_b_name ?? '—'}:</b> <PairNames state={state} p={p} m={m} side="b" />
        </div>
      </div>
      {/* Bang ti so TOI: ten doi + ten cap (to sang nguoi giao hien tai) + diem lon + dong ho */}
      <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-[14px] bg-[#2a0657] px-3 py-4 text-center text-white">
        <div>
          <p className="text-[0.92rem] font-extrabold text-[#e6dbfc]">{p.team_a_name ?? '—'}</p>
          <p className="mt-0.5 text-[0.78rem] font-semibold leading-relaxed text-[#b9a5ea]">
            <PairNames state={state} p={p} m={m} side="a" highlight />
          </p>
          <p className="mt-1 text-[3rem] font-black leading-none tabular-nums">
            <span key={`${m.own_a}-${m.own_b}`} className="score-pop inline-block">{ownA}</span>
          </p>
        </div>
        <span className="font-extrabold text-amber-400">–</span>
        <div>
          <p className="text-[0.92rem] font-extrabold text-[#e6dbfc]">{p.team_b_name ?? '—'}</p>
          <p className="mt-0.5 text-[0.78rem] font-semibold leading-relaxed text-[#b9a5ea]">
            <PairNames state={state} p={p} m={m} side="b" highlight />
          </p>
          <p className="mt-1 text-[3rem] font-black leading-none tabular-nums">
            <span key={`${m.own_a}-${m.own_b}-b`} className="score-pop inline-block">{ownB}</span>
          </p>
        </div>
        {m.status === 'live' && elapsed != null && (
          <p className="col-span-3 text-base font-extrabold tabular-nums text-[#ff6b5e]">Đang đấu · {fmtClock(elapsed)}</p>
        )}
        {m.status === 'finished' && (
          <p className="col-span-3 text-base font-extrabold text-amber-400">
            Đã đấu xong · thời lượng thực tế {m.duration_seconds != null ? fmtClock(m.duration_seconds) : '—'}
          </p>
        )}
      </div>
      {m.match_no === 4 && m.score_a != null && m.score_b != null && m4Note && (
        <p className="mt-2.5 rounded-[11px] border border-amber-200 bg-amber-50 px-3 py-2.5 text-center font-extrabold text-amber-800">
          Trận 4 · Tổng {m.score_a}–{m.score_b} · {m4Note}
        </p>
      )}
      {/* Khu vuc trong tai */}
      <div className="mt-3.5 rounded-[13px] border-[1.5px] border-violet-200 bg-white p-3.5">
        <p className="font-extrabold text-[#2a0657]">Khu vực trọng tài sân {court}</p>
        {m.status === 'finished' ? (
          <p className="mt-2 font-semibold text-slate-500">Trận này đã đấu xong. Xem và sửa điểm ở mục “Nhập điểm (đầy đủ 8 lượt đấu)” bên dưới, hoặc xem lại các trận đã xong của lượt này:</p>
        ) : !isRef ? (
          <>
            <p className="mt-2 font-semibold text-slate-500">Trọng tài của trận này bấm nút dưới đây — wizard tung xu 4 bước sẽ mở ngay. Trận mới trên cùng sân phải bấm lại từ đầu.</p>
            <button onClick={onToggleRef} className="mt-2.5 w-full rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-black text-[#3a2700]">
              Tôi là trọng tài trận này
            </button>
          </>
        ) : wizard && wizard.matchId === m.id ? (
          <TossWizardInline state={state} wizard={wizard} setWizard={setWizard} finishWizard={finishWizard} onCancel={() => onCancelWizard(court)} />
        ) : upcoming ? (
          !m.toss ? (
            // Chua tung xu: chi hien nut mo wizard tung xu — trong tai
            // phai ghi tung xu xong moi thay nut "Bat dau tran".
            <button onClick={() => onOpenWizard(m, p)} className="mt-2.5 w-full rounded-xl bg-[#5011a0] px-4 py-2.5 text-sm font-black text-white">
              Tung xu trước khi bắt đầu
            </button>
          ) : (
            <>
              <p className="mt-2 rounded-xl bg-violet-50 px-3 py-2 text-sm">
                <span className="font-bold text-[#2e1065]">Tung xu:</span> Đội {m.toss.winnerTeam} thắng tung xu · {m.toss.choice === 'serve' ? 'chọn phát cầu trước' : 'chọn sân'} · Giao đầu: <b>{m.toss.firstServer}</b> ({tossServeName}) · Nhận đầu: <b>{m.toss.firstReceiver}</b> ({tossRecvName})
                {m.toss.choice === 'serve' ? ` · Đội ${tossOtherId} chọn sân` : ` · ${tossServeName} phát cầu trước`}
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2.5">
                <button onClick={() => onStartMatch(m, p)} disabled={!ready} title={ready ? '' : 'Chờ trận trước trong lượt kết thúc'} className="flex-1 rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-black text-[#3a2700] disabled:opacity-40">
                  Bắt đầu trận
                </button>
                <button onClick={() => onOpenWizard(m, p)} className="rounded-xl border border-violet-300 bg-white px-4 py-2.5 text-sm font-bold text-[#5011a0]">
                  Tung xu lại
                </button>
              </div>
              {!ready && pendingStartReason(p, m) && <p className="mt-1 text-center text-xs text-slate-500">{pendingStartReason(p, m)}</p>}
            </>
          )
        ) : (
          <>
            {/* Tung xu da ghi (tran dang dau): tom tat + nut sua lai */}
            {m.toss && (
              <p className="mt-2 rounded-xl bg-violet-50 px-3 py-2 text-sm">
                <span className="font-bold text-[#2e1065]">Tung xu:</span> Đội {m.toss.winnerTeam} thắng tung xu · {m.toss.choice === 'serve' ? 'chọn phát cầu trước' : 'chọn sân'} · Giao đầu: <b>{m.toss.firstServer}</b> ({tossServeName}) · Nhận đầu: <b>{m.toss.firstReceiver}</b> ({tossRecvName})
                <button onClick={() => onOpenWizard(m, p)} className="ml-2 font-bold text-violet-700 underline">
                  Sửa lại
                </button>
              </p>
            )}
            {!m.toss && (
              <button onClick={() => onOpenWizard(m, p)} className="mt-2.5 w-full rounded-xl border border-violet-300 bg-white px-4 py-2.5 text-sm font-bold text-[#5011a0]">
                Ghi kết quả tung xu
              </button>
            )}
            {/* Ban bam diem trong tai: luoi 2 cot theo 2 doi — moi cot: ten
                doi o tren, nut +1 TO phia tren, nut −1 ngay duoi +1 cung doi;
                nut Hoan tac tach rieng 1 hang full-width o duoi cung. */}
            {m4Locked && (
              <p className="mt-2.5 rounded-[11px] border border-dashed border-violet-200 bg-[#faf8ff] px-3 py-2.5 text-[0.96rem] font-semibold text-slate-500">
                Bấm điểm trận 4 (+1/−1) chỉ mở khi 3 trận đầu đã kết thúc. Cần nhập hoặc sửa điểm tay thì xuống mục “Nhập điểm (đầy đủ 8 lượt đấu)” bên dưới.
              </p>
            )}
            <div className="mx-auto mt-3 grid max-w-xl grid-cols-2 gap-2">
              <div className="flex min-w-0 flex-col gap-2">
                <p className="text-center text-sm font-extrabold text-violet-700">{p.team_a_name ?? '—'}</p>
                <button disabled={plusDis} onClick={() => act('tapScore', { matchId: m.id, side: 'a', delta: 1 })} className="min-h-[4.6rem] w-full touch-manipulation rounded-xl bg-[#5011a0] text-3xl font-black text-white transition active:scale-[0.97] disabled:opacity-40">+1</button>
                <button disabled={plusDis} onClick={() => act('tapScore', { matchId: m.id, side: 'a', delta: -1 })} className="min-h-[3.1rem] w-full touch-manipulation rounded-xl bg-violet-100 text-xl font-bold text-violet-700 transition active:scale-[0.95] disabled:opacity-40">−1</button>
              </div>
              <div className="flex min-w-0 flex-col gap-2">
                <p className="text-center text-sm font-extrabold text-violet-700">{p.team_b_name ?? '—'}</p>
                <button disabled={plusDis} onClick={() => act('tapScore', { matchId: m.id, side: 'b', delta: 1 })} className="min-h-[4.6rem] w-full touch-manipulation rounded-xl bg-[#5011a0] text-3xl font-black text-white transition active:scale-[0.97] disabled:opacity-40">+1</button>
                <button disabled={plusDis} onClick={() => act('tapScore', { matchId: m.id, side: 'b', delta: -1 })} className="min-h-[3.1rem] w-full touch-manipulation rounded-xl bg-violet-100 text-xl font-bold text-violet-700 transition active:scale-[0.95] disabled:opacity-40">−1</button>
              </div>
            </div>
            <button onClick={() => act('undoLastPoint', { matchId: m.id })} className="mx-auto mt-2 block min-h-11 w-full max-w-xl touch-manipulation rounded-xl bg-violet-100 text-sm font-bold text-violet-700 transition active:scale-[0.95]">Hoàn tác điểm cuối</button>
            {m.status === 'live' && (
              <button onClick={() => act('endMatch', { matchId: m.id })} className="mt-2 w-full rounded-xl bg-[#5011a0] px-4 py-2.5 text-sm font-bold text-white">
                Kết thúc trận
              </button>
            )}
          </>
        )}
        {!isRef && m.status === 'scheduled' && (
          <p className="mt-2.5 rounded-[11px] border border-dashed border-violet-200 bg-[#faf8ff] px-3 py-2.5 text-[0.96rem] font-semibold text-slate-500">
            Trận chưa bắt đầu thì không hiện nút bấm điểm. Hãy bấm “Tôi là trọng tài trận này” → tung xu 4 bước → “Bắt đầu trận”.
          </p>
        )}
      </div>
      {/* Xem lai cac tran da xong trong cung luot */}
      {finishedSiblings.length > 0 && (
        <div className="mt-3 grid gap-2">
          <p className="font-extrabold text-[#2a0657]">Các trận đã xong của lượt {p.id}</p>
          {finishedSiblings.map((x) => {
            const xWin = (x.own_a ?? 0) > (x.own_b ?? 0) ? 'a' : 'b';
            const xWinScore = xWin === 'a' ? (x.own_a ?? 0) : (x.own_b ?? 0);
            const xLoseScore = xWin === 'a' ? (x.own_b ?? 0) : (x.own_a ?? 0);
            const xWinTeam = xWin === 'a' ? p.team_a_name : p.team_b_name;
            return (
              <div key={x.id} className="rounded-[11px] border border-violet-100 px-3 py-2">
                <div className="flex items-center gap-2">
                  <p className="min-w-0 flex-1 truncate text-[0.95rem] font-semibold">
                    Trận {x.match_no} — {xWinTeam ?? '—'} thắng {xWinScore}–{xLoseScore}
                  </p>
                  <button onClick={() => setReviewOpen((r) => ({ ...r, [x.id]: !r[x.id] }))} className="shrink-0 rounded-lg bg-violet-100 px-2 py-1 text-xs font-bold text-violet-700">
                    {reviewOpen[x.id] ? 'Đóng' : 'Xem lại'}
                  </button>
                </div>
                {reviewOpen[x.id] && (
                  <p className="mt-1.5 text-slate-500">
                    Bắt đầu thực tế {fmtTimeVN(x.started_at)} · Thời lượng thực tế {x.duration_seconds != null ? fmtClock(x.duration_seconds) : '—'}
                    {x.toss ? ` · Tung xu: Đội ${x.toss.winnerTeam} thắng, giao cầu đầu ${x.toss.firstServer}, nhận giao đầu ${x.toss.firstReceiver}` : ' · Không ghi tung xu'}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
      <p className="mt-3 text-xs text-slate-500">Nhập điểm tay ở mục “Nhập điểm (đầy đủ 8 lượt đấu)” bên dưới.</p>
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

  // "Huy tung xu" tat ca che do trong tai cua san do (nhu demo).
  const cancelWizard = (court: number) => {
    setWizard(null);
    setRefMode((r) => ({ ...r, [court]: false }));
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

  const fallbackCourt = wizard ? state.pairings.flatMap((pp) => pp.matches).find((x) => x.id === wizard.matchId)?.court ?? null : null;

  return (
    <div className="space-y-4">
      <div>
        <span className="mb-3 inline-block rounded-full bg-violet-100 px-3 py-1.5 text-[0.74rem] font-extrabold uppercase tracking-[0.12em] text-[#5011a0]">Live Score &amp; Nhập điểm</span>
        <h2 className="text-[clamp(1.5rem,3.4vw,2.15rem)] font-black leading-tight text-[#2a0657]">Hai thẻ sân cho trọng tài và bảng nhập điểm đầy đủ</h2>
        <p className="mt-2.5 text-[1.02rem] text-[#55496e]">
          Ở mỗi thẻ sân: bấm “Tôi là trọng tài trận này” để mở wizard tung xu 4 bước, tung xu xong mới bắt đầu trận và bấm điểm. Tên người giao cầu được bôi đen theo luật giao cầu đôi — ghi tung xu để hiện người giao cầu. Mục nhập điểm tay ở dưới thu gọn mặc định — bấm mở là nhập được ngay.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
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
          onCancelWizard={cancelWizard}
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
          onCancelWizard={cancelWizard}
          wizard={wizard}
          setWizard={setWizard}
          finishWizard={finishWizard}
        />
      </div>

      {/* Du phong: wizard dang mo nhung khong the san nao hien tran do
          (vd tran vua ket thuc o dien thoai khac) — van hien wizard de
          trong tai hoan tat hoac huy, tranh ket cung. */}
      {wizard &&
        ![findCourtMatch(state, 1)?.m.id, findCourtMatch(state, 2)?.m.id].includes(wizard.matchId) && (
          <Card id="wizard-fallback-card">
            <TossWizardInline state={state} wizard={wizard} setWizard={setWizard} finishWizard={finishWizard} onCancel={() => cancelWizard(fallbackCourt ?? 1)} />
          </Card>
        )}

      {/* Nhap diem day du — nhu demo: tieu de + doan gioi thieu + nut lon */}
      <Card>
        <h3 className="text-[1.15rem] font-extrabold text-[#2a0657]">Nhập điểm (đầy đủ 8 lượt đấu)</h3>
        <p className="mt-1.5 text-[1.02rem] text-[#55496e]">
          Bảng nhập điểm mặc định thu gọn. Bấm mở là nhập được ngay. Mỗi trận là một thẻ riêng: trận chưa nhập thì mở sẵn; trận nào nhập xong (đã có điểm và đã kết thúc) thì thu gọn thành một dòng tóm tắt — bấm “Mở lại để sửa” khi cần sửa, để danh sách luôn ngắn và dễ tìm trận chưa nhập.
        </p>
        <button onClick={() => setShowEntry(!showEntry)} className="mt-3.5 min-h-12 rounded-xl bg-[#5011a0] px-6 py-3 text-base font-bold text-white transition active:scale-[0.98]">
          {showEntry ? 'Thu gọn bảng nhập điểm' : 'Mở bảng nhập điểm'}
        </button>
        {!showEntry && (
          <p className="mt-2.5 font-bold text-slate-500">Đang thu gọn — bấm nút để mở bảng nhập.</p>
        )}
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
// ---------------- Tab Nhap diem ----------------
function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

// Hang nhap diem tay NOI TUYEN trong the tran (nhu demo): 2 o diem + nut
// Luu. Tran 4 nhap duoc ca diem rieng (0-21) lan tong diem cua luot.
function ManualEntryRow({ m, act, notify, disabled }: { m: MatchState; act: TabProps['act']; notify: TabProps['notify']; disabled?: boolean }) {
  const [inA, setInA] = useState(m.own_a == null ? '' : String(m.own_a));
  const [inB, setInB] = useState(m.own_b == null ? '' : String(m.own_b));
  useEffect(() => {
    setInA(m.own_a == null ? '' : String(m.own_a));
    setInB(m.own_b == null ? '' : String(m.own_b));
  }, [m.own_a, m.own_b]);
  const save = async () => {
    if (inA === '' || inB === '') {
      notify('Hãy nhập đủ điểm hai bên.', true);
      return;
    }
    const a = Number(inA);
    const b = Number(inB);
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0) {
      notify('Điểm phải là số nguyên không âm.', true);
      return;
    }
    // 21-21 khong duoc phep — tru tran 4 dang mo rong toi 25 (tong hoa
    // luc 1 ben cham 21) thi 21-21 la diem giua chung, duoc phep.
    if (a === 21 && b === 21) {
      if (m.match_no === 4) {
        const { ownA, ownB } = match4OwnFromInput(a, b, m.carried_a, m.carried_b);
        if (m.extended_25 || match4WouldExtend(m.carried_a, m.carried_b, ownA, ownB) || match4ExtensionPossible(m.carried_a, m.carried_b, ownA, ownB)) {
          const s = await act('setContentScore', { matchId: m.id, scoreA: a, scoreB: b });
          if (s) notify('Đã lưu điểm tay.');
          return;
        }
      }
      notify('Không thể 21–21: một đội chạm 21 là trận dừng ngay.', true);
      return;
    }
    const s = await act('setContentScore', { matchId: m.id, scoreA: a, scoreB: b });
    if (s) notify('Đã lưu điểm tay.');
  };
  return (
    <div>
      <div className="mt-3.5 grid grid-cols-[1fr_auto_1fr_auto] items-end gap-2 max-[560px]:grid-cols-2">
        <div>
          <label className="mb-1 block text-[0.85rem] font-extrabold text-slate-500">Điểm trái</label>
          <input disabled={disabled} value={inA} onChange={(e) => setInA(e.target.value)} inputMode="numeric" className="w-full rounded-[11px] border-[1.5px] border-violet-200 px-3 py-2.5 font-semibold disabled:opacity-60" />
        </div>
        <div className="pb-3 text-center font-black">–</div>
        <div>
          <label className="mb-1 block text-[0.85rem] font-extrabold text-slate-500">Điểm phải</label>
          <input disabled={disabled} value={inB} onChange={(e) => setInB(e.target.value)} inputMode="numeric" className="w-full rounded-[11px] border-[1.5px] border-violet-200 px-3 py-2.5 font-semibold disabled:opacity-60" />
        </div>
        <button disabled={disabled} onClick={save} className="rounded-[14px] bg-[#5011a0] px-4 py-2.5 font-extrabold text-white disabled:opacity-40 max-[560px]:col-span-2 max-[560px]:w-full">
          Lưu điểm tay
        </button>
      </div>
      {m.match_no === 4 && (
        <p className="mt-2 text-[0.92rem] font-semibold text-slate-500">Nhập tay trận 4 chấp nhận cả điểm riêng (0–21, tới 25 khi tổng đang hòa) lẫn điểm tổng của lượt — nhập số lớn hơn 21 sẽ tự hiểu là điểm tổng.</p>
      )}
    </div>
  );
}

// 1 the tran trong muc Nhap diem (nhu demo): tran da xong TU THU GON
// thanh 1 dong tom tat ("Da nhap xong · ... · Thang tran: Doi N") + nut
// "Mo lai de sua"; the mo co luoi +1/−1 2 cot, nut Hoan tac rong,
// hang nhap tay noi tuyen, nut ket thuc/mo lai/dat lai/sua gio.
function MatchScorer({ m, p, act, notify, now, onStartMatch, anyRef = false, open, onToggle }: { m: MatchState; p: PairingState; act: TabProps['act']; notify: TabProps['notify']; now: number; onStartMatch: (m: MatchState, p: PairingState) => void; anyRef?: boolean; open: boolean; onToggle: () => void }) {
  const [editing, setEditing] = useState(false);
  const [startT, setStartT] = useState(toLocalInput(m.started_at));
  const [endT, setEndT] = useState(toLocalInput(m.ended_at));
  useEffect(() => {
    setStartT(toLocalInput(m.started_at));
    setEndT(toLocalInput(m.ended_at));
  }, [m.started_at, m.ended_at]);
  const elapsed = m.status === 'live' && m.started_at ? Math.floor((now - new Date(m.started_at).getTime()) / 1000) : null;
  // Khoa trong tai: muc Nhap diem day du chi mo bam diem khi it nhat 1
  // san da bat che do trong tai (anyRef tu LiveScoreTab). Chua bat thi
  // nut bam diem / bat dau / ket thuc / mo lai / sua gio / dat lai deu
  // bi vo hieu — chi xem. NHAP DIEM TAY LA NGOAI LE (quyet dinh demo
  // 04/12, da chot): hang nhap tay LUON MO, khong can che do trong tai
  // — mo la nhap duoc ngay, ke ca tran chua bat dau. Chi khoa o tang UI,
  // server van cho phep (thiet ke loose da chot).
  const locked = !anyRef;
  // Ly do khoa nut "Bat dau tran" cua tran 3/4 (tran truoc chua xong).
  const startReason = m.status === 'scheduled' ? pendingStartReason(p, m) : null;
  // Nhan tran nhu demo: "Trận 1 (B1+B2)" … "Trận 4 (A+B2) · Đua 80".
  const md = MATCH_DEFS.find((x) => x.no === m.match_no);
  const compLabel = md
    ? `Trận ${md.no} (${POSITION_LABEL[md.pair[0]]}+${POSITION_LABEL[md.pair[1]]})${md.no === 4 ? ' · Đua 80' : ''}`
    : `Trận ${m.match_no}`;
  const ownA = m.own_a ?? 0;
  const ownB = m.own_b ?? 0;
  // Tran 4: moc thang la 21, hoac 25 khi tran da mo rong (co extended_25
  // do server ghi dung luc tong hoa o 21).
  const m4Target = m.match_no === 4 && m.extended_25 ? 25 : 21;
  const decided = ownA >= m4Target || ownB >= m4Target || m.status === 'finished';
  const m4Locked = m.match_no === 4 && !predecessorsDone(p, m);
  const plusDis = locked || m4Locked || decided;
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
  const winnerSide = ownA > ownB ? 'a' : 'b';
  const winnerPair = winnerSide === 'a' ? m.pair_a : m.pair_b;
  const winnerTeamName = winnerSide === 'a' ? p.team_a_name : p.team_b_name;
  // The da xong THU GON: CHI 1 dong tom tat gon + nut mo lai — khong
  // hien lai header dai + hop tom tat dai nhu truoc (1 tran chiem ca man hinh).
  if (!open && m.status === 'finished') {
    const winScore = winnerSide === 'a' ? ownA : ownB;
    const loseScore = winnerSide === 'a' ? ownB : ownA;
    return (
      <div className="rounded-xl border border-violet-100 px-3 py-2.5">
        <p className="text-[0.95rem] font-bold text-[#2a0657] max-[400px]:text-[0.88rem]">
          {p.id} · Trận {m.match_no} — {winnerTeamName ?? winnerPair ?? '—'} thắng {winScore}–{loseScore}
        </p>
        <div className="mt-1.5 flex justify-end">
          <button onClick={onToggle} className="shrink-0 rounded-lg bg-violet-100 px-2.5 py-1.5 text-xs font-bold text-violet-700">
            Mở lại để sửa
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className={`rounded-xl border border-violet-100 px-4 py-3 ${!open ? 'erow-collapsed' : ''}`}>
      {/* Header gon: 1 dong tieu de + ti so + badge + nut; cap doi moi cap
          1 dong (truncate), khong xep tung tu xuong dong; meta 1 dong. */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="shrink-0 whitespace-nowrap font-bold text-[#2a0657]">
          {p.id} · Trận {m.match_no}
        </span>
        <span className="shrink-0 text-[1.3rem] font-black tabular-nums text-[#2e1065]"><ScoreLine m={m} /></span>
        <span className="ml-auto shrink-0"><StatusBadge status={m.status} /></span>
        <button onClick={onToggle} className="shrink-0 rounded-lg bg-violet-100 px-2.5 py-1.5 text-xs font-bold text-violet-700">
          {open ? 'Thu gọn' : 'Mở lại để sửa'}
        </button>
      </div>
      <p className="mt-1 truncate text-[0.92rem] font-semibold text-[#1d1430]" title={`${m.pair_a ?? 'Chưa xếp đội'} vs ${m.pair_b ?? 'Chưa xếp đội'}`}>
        {m.pair_a ?? 'Chưa xếp đội'}
      </p>
      <p className="truncate text-[0.92rem] font-semibold text-[#1d1430]" title={`${m.pair_a ?? 'Chưa xếp đội'} vs ${m.pair_b ?? 'Chưa xếp đội'}`}>
        <span className="font-bold text-slate-400">vs&nbsp;</span>{m.pair_b ?? 'Chưa xếp đội'}
      </p>
      <p className="mt-0.5 truncate text-[0.85rem] font-medium text-slate-500">
        {matchContentLabel(m.match_no)} · Sân {m.court} · {fmtTimeVN(m.projected_start)}{m.status === 'scheduled' ? ' (dự kiến)' : m.status === 'live' ? ` (bắt đầu thực tế ${fmtTimeVN(m.started_at)})` : m.duration_seconds != null ? ` (thực tế · ${fmtClock(m.duration_seconds)})` : ''}
      </p>
      {open && m.match_no === 4 && (
        <div className="mt-1.5">
          <span className="inline-block rounded-full bg-[#5011a0] px-2.5 py-0.5 text-[0.76rem] font-extrabold text-white">Tổng {m.score_a ?? 0}–{m.score_b ?? 0}</span>
        </div>
      )}
      {open && m.status === 'scheduled' && (
        <>
          <p className="mt-3.5 rounded-[11px] border border-dashed border-violet-200 bg-[#faf8ff] px-3 py-2.5 text-[0.96rem] font-semibold text-slate-500">
            Trận chưa bắt đầu — bấm “Bắt đầu trận” (sau khi tung xu) để mở phần bấm điểm. Nhập điểm tay thì nhập được ngay, không cần chờ.
          </p>
          <div className="mt-2.5 flex flex-wrap gap-2.5">
            <button disabled={locked || !!startReason} onClick={() => onStartMatch(m, p)} className="rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-black text-[#3a2700] disabled:opacity-40">
              Bắt đầu trận
            </button>
          </div>
          {startReason && <p className="mt-1 text-xs text-slate-500">{startReason}</p>}
          {/* Nhap diem tay LUON MO (khong khoa che do trong tai): mo la nhap duoc ngay. */}
          <ManualEntryRow m={m} act={act} notify={notify} />
          <div className="mt-2.5 flex flex-wrap gap-2">
            <TwoClickButton
              label="Đặt lại trận này"
              confirmLabel="Bấm lại để XÁC NHẬN đặt lại trận"
              onConfirm={async () => {
                const s = await act('resetMatch', { matchId: m.id });
                if (s) notify('Đã đặt lại trận này.');
              }}
              disabled={locked}
              className="rounded-lg bg-red-100 px-3 py-1.5 text-xs font-bold text-red-700 disabled:opacity-40"
            />
            <button disabled={locked} onClick={() => setEditing(!editing)} className="rounded-lg bg-violet-100 px-3 py-1.5 text-xs font-bold text-violet-700 disabled:opacity-40">
              Sửa giờ bắt đầu/kết thúc
            </button>
          </div>
        </>
      )}
      {open && m.status !== 'scheduled' && (
        <>
          {m.match_no === 4 && (
            <p className="mt-1 text-sm font-bold text-[#2e1065]">{compLabel} · Sân {m.court}</p>
          )}
          {m.match_no === 4 && !predecessorsDone(p, m) && (
            <p className="mt-1 text-xs text-slate-500">Bấm điểm trận 4 (+1/−1) chỉ mở khi 3 trận đầu đã kết thúc. Nhập điểm tay thì nhập được ngay, không cần chờ.</p>
          )}
          {m.match_no === 4 && (
            <p className="mt-1 text-xs text-slate-500">
              {m4Target === 25
                ? `Trận 4 đấu tới 25 — tổng ${m.score_a ?? 0}–${m.score_b ?? 0} (đã hòa khi một bên chạm 21).`
                : 'Trận 4 chạm 21 là thắng trận. Đội nào chạm 80 tổng trước thì thắng lượt.'}
            </p>
          )}
          {m.status === 'live' && elapsed != null && (
            <p className="mt-1 text-sm font-extrabold text-red-600">Đồng hồ: {fmtClock(elapsed)}</p>
          )}
          {m.status === 'finished' && m.duration_seconds != null && (
            <p className="mt-1 text-sm font-bold text-slate-600">Thời lượng: {fmtClock(m.duration_seconds)}</p>
          )}
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div className="grid gap-2">
              <p className="text-center text-[0.78rem] font-extrabold uppercase tracking-wide text-slate-500">{p.team_a_name ?? '—'}</p>
              <button disabled={plusDis} onClick={() => act('tapScore', { matchId: m.id, side: 'a', delta: 1 })} className="min-h-[76px] rounded-[14px] bg-[#5011a0] text-[1.7rem] font-black text-white transition active:scale-[0.97] disabled:opacity-40">+1</button>
              <button disabled={plusDis} onClick={() => act('tapScore', { matchId: m.id, side: 'a', delta: -1 })} className="min-h-14 rounded-[14px] border-[1.5px] border-violet-100 bg-white text-[1.1rem] font-extrabold text-slate-600 transition active:scale-[0.95] disabled:opacity-40">−1</button>
            </div>
            <div className="grid gap-2">
              <p className="text-center text-[0.78rem] font-extrabold uppercase tracking-wide text-slate-500">{p.team_b_name ?? '—'}</p>
              <button disabled={plusDis} onClick={() => act('tapScore', { matchId: m.id, side: 'b', delta: 1 })} className="min-h-[76px] rounded-[14px] bg-[#5011a0] text-[1.7rem] font-black text-white transition active:scale-[0.97] disabled:opacity-40">+1</button>
              <button disabled={plusDis} onClick={() => act('tapScore', { matchId: m.id, side: 'b', delta: -1 })} className="min-h-14 rounded-[14px] border-[1.5px] border-violet-100 bg-white text-[1.1rem] font-extrabold text-slate-600 transition active:scale-[0.95] disabled:opacity-40">−1</button>
            </div>
          </div>
          <button disabled={locked} onClick={() => act('undoLastPoint', { matchId: m.id })} className="mt-3 w-full rounded-xl bg-violet-100 py-2.5 text-sm font-bold text-violet-700 transition active:scale-[0.95] disabled:opacity-40">
            Hoàn tác điểm cuối
          </button>
          {/* Nhap diem tay LUON MO (khong khoa che do trong tai): mo la nhap duoc ngay. */}
          <ManualEntryRow m={m} act={act} notify={notify} />
          <div className="mt-3 flex flex-wrap gap-2">
            {m.status === 'live' && (
              <button disabled={locked} onClick={() => act('endMatch', { matchId: m.id })} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-bold text-white disabled:opacity-40">
                Kết thúc trận
              </button>
            )}
            {m.status === 'finished' && (
              <button disabled={locked} onClick={() => act('reopenMatch', { matchId: m.id })} className="rounded-lg bg-amber-500 px-3 py-1.5 text-sm font-bold text-white disabled:opacity-40">
                Mở lại trận đã xong
              </button>
            )}
            <TwoClickButton
              label="Đặt lại trận này"
              confirmLabel="Bấm lại để XÁC NHẬN đặt lại trận"
              onConfirm={async () => {
                const s = await act('resetMatch', { matchId: m.id });
                if (s) notify('Đã đặt lại trận này.');
              }}
              disabled={locked}
              className="rounded-lg bg-red-100 px-3 py-1.5 text-xs font-bold text-red-700 disabled:opacity-40"
            />
            <button disabled={locked} onClick={() => setEditing(!editing)} className="rounded-lg bg-violet-100 px-3 py-1.5 text-xs font-bold text-violet-700 disabled:opacity-40">
              Sửa giờ bắt đầu/kết thúc
            </button>
          </div>
        </>
      )}
      {open && editing && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2 text-sm">
          <label className="text-xs">Bắt đầu <input disabled={locked} type="datetime-local" value={startT} onChange={(e) => setStartT(e.target.value)} className="rounded-lg border border-violet-300 px-2 py-1" /></label>
          <label className="text-xs">Kết thúc <input disabled={locked} type="datetime-local" value={endT} onChange={(e) => setEndT(e.target.value)} className="rounded-lg border border-violet-300 px-2 py-1" /></label>
          <button disabled={locked} onClick={saveTimes} className="rounded-lg bg-[#5011a0] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40">Lưu giờ</button>
        </div>
      )}
    </div>
  );
}

// Cong cu doi thang luot o DAU the luot (nhu demo): chon doi + Luu /
// Xoa doi thang da dat / Dat lai ca luot.
function TieWinnerTools({ p, act, notify, disabled }: { p: PairingState; act: TabProps['act']; notify: TabProps['notify']; disabled?: boolean }) {
  const [sel, setSel] = useState(p.winner_manual && p.winner_team_id ? String(p.winner_team_id) : '');
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-violet-100 px-4 pb-3 pt-3 text-sm">
      <span className="font-extrabold text-[#2e1065]">Đổi đội thắng lượt:</span>
      <select
        disabled={disabled}
        value={sel}
        onChange={(e) => setSel(e.target.value)}
        aria-label={`Chọn đội thắng lượt ${p.id}`}
        className="max-w-[300px] rounded-lg border border-violet-300 px-2 py-1.5 disabled:opacity-60"
      >
        <option value="">— Tự động theo tỉ số —</option>
        {p.team_a_id && <option value={p.team_a_id}>{p.team_a_name}</option>}
        {p.team_b_id && <option value={p.team_b_id}>{p.team_b_name}</option>}
      </select>
      <button
        disabled={disabled}
        onClick={async () => {
          const s = await act('setPairingWinner', { pairingId: p.id, teamId: sel === '' ? null : Number(sel) });
          if (s) notify(sel === '' ? `Đã để đội thắng ${p.label} tự động theo tỉ số.` : `Đội thắng ${p.label}: Đội ${sel}.`);
        }}
        className="rounded-lg bg-[#5011a0] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40"
      >
        Lưu đội thắng
      </button>
      {p.winner_manual && (
        <button
          disabled={disabled}
          onClick={async () => {
            const s = await act('setPairingWinner', { pairingId: p.id, teamId: null });
            if (s) notify(`Đã xóa đội thắng đặt tay của lượt ${p.id}.`);
          }}
          className="rounded-lg bg-violet-100 px-3 py-1.5 text-xs font-bold text-violet-700 disabled:opacity-40"
        >
          Xóa đội thắng đã đặt
        </button>
      )}
      <TwoClickButton
        label="Đặt lại cả lượt"
        confirmLabel="Bấm lại để XÁC NHẬN đặt lại lượt"
        onConfirm={async () => {
          const s = await act('resetPairing', { pairingId: p.id });
          if (s) notify(`Đã đặt lại lượt ${p.id}.`);
        }}
        disabled={disabled}
        className="rounded-lg bg-red-100 px-3 py-1.5 text-xs font-bold text-red-700 disabled:opacity-40"
      />
    </div>
  );
}

export function ScoringTab({ state, act, notify, now, onStartMatch, anyRef = false }: TabProps & { onStartMatch: (m: MatchState, p: PairingState) => void; anyRef?: boolean }) {
  // Mo/thu gon tung the tran: mac dinh tran da xong = thu gon, tran chua
  // xong = mo. Ghi de bang tay khi nguoi dung bam nut; ghi de bi xoa khi
  // tran vua ket thuc (the tu thu gon nhu demo).
  const [openMap, setOpenMap] = useState<Record<string, boolean>>({});
  const prevStatuses = useRef<Record<string, MatchState['status']>>({});
  useEffect(() => {
    const prev = prevStatuses.current;
    const next: Record<string, MatchState['status']> = {};
    let changed = false;
    for (const p of state.pairings) {
      for (const m of p.matches) {
        next[m.id] = m.status;
        if (prev[m.id] && prev[m.id] !== 'finished' && m.status === 'finished') {
          setOpenMap((o) => {
            if (!(m.id in o)) return o;
            const n = { ...o };
            delete n[m.id];
            return n;
          });
          changed = true;
        }
      }
    }
    prevStatuses.current = next;
    void changed;
  }, [state.pairings]);
  const isOpen = (m: MatchState) => openMap[m.id] ?? m.status !== 'finished';
  // Ly do Giai Ba: chi hien 1 dong ngan duoi the luot ban ket cua doi
  // duoc Ba, khi ca 2 ban ket da xong (da chot Ba). Khong hien o Vinh danh.
  const thirdNote = thirdPlaceNote(state);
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
          {thirdNote && thirdNote.pairingId === p.id && (
            <p className="mt-2 text-sm font-semibold text-slate-600">
              Giải Ba: {thirdNote.text} — đội thua bán kết có tổng điểm bán kết cao hơn.
            </p>
          )}
          {p.team_a_id && p.team_b_id ? (
            <>
              <TieWinnerTools key={`${p.id}-${p.winner_team_id}-${p.winner_manual}`} p={p} act={act} notify={notify} disabled={!anyRef} />
              <div className="mt-3 space-y-3">
                {p.matches.map((m) => (
                  <MatchScorer
                    key={m.id}
                    m={m}
                    p={p}
                    act={act}
                    notify={notify}
                    now={now}
                    onStartMatch={onStartMatch}
                    anyRef={anyRef}
                    open={isOpen(m)}
                    onToggle={() => setOpenMap((o) => ({ ...o, [m.id]: !isOpen(m) }))}
                  />
                ))}
              </div>
            </>
          ) : (
            <p className="px-4 py-3 text-sm font-semibold text-slate-500">
              Hai đội của lượt này chưa xác định. Đội sẽ hiện khi vòng trước kết thúc.
            </p>
          )}
        </Card>
      ))}
    </div>
  );
}

// ---------------- Tab Xep hang ----------------
// ---------------- Tab Xep hang ----------------
export function StandingsTab({ state }: TabProps) {
  const branches: { id: 'N1' | 'N2'; label: string }[] = [
    { id: 'N1', label: 'Nhánh 1' },
    { id: 'N2', label: 'Nhánh 2' },
  ];
  // Doi vao vong nao sau vong nhanh (theo hang trong nhanh) — chi ma vong.
  const dest = (branch: 'N1' | 'N2', rank: number): string => {
    if (branch === 'N1') return ['BK-01', 'BK-02', 'PO-01'][rank - 1] ?? '—';
    return ['BK-02', 'PO-01'][rank - 1] ?? '—';
  };
  const branchTable = (rows: StandingRow[], branch: 'N1' | 'N2', branchDone: boolean) => (
    <div className="overflow-hidden rounded-2xl border border-violet-100 bg-white shadow-sm">
      <div className="flex flex-wrap items-center gap-2.5 bg-[linear-gradient(120deg,#5011a0,#3a0a78)] px-4 py-3 font-extrabold text-white">
        {branch === 'N1' ? 'Nhánh 1' : 'Nhánh 2'}
        <span className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-extrabold uppercase ${branchDone ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'}`}>
          {branchDone ? 'Đã xong vòng nhánh' : 'Đang đấu / dự kiến'}
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-sm">
          <thead>
            <tr className="border-b-2 border-violet-100 bg-violet-50 text-left text-xs font-bold uppercase tracking-wide text-[#2a1a4e]">
              <th className="py-2 pl-3 pr-2 text-center">Hạng</th>
              <th className="py-2 pr-2">Đội</th>
              <th className="py-2 pr-2 text-center">Đấu</th>
              <th className="py-2 pr-2 text-center">Thắng</th>
              <th className="py-2 pr-2 text-center">Thua</th>
              <th className="py-2 pr-2 text-center">Điểm ghi</th>
              <th className="py-2 pr-2 text-center">Điểm thua</th>
              <th className="py-2 pr-2 text-center">Điểm</th>
              <th className="py-2 pr-3 text-center">Vào vòng</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.team_id} className="border-t border-violet-100">
                <td className="py-2 pl-3 text-center font-black text-[#2e1065]">{i + 1}</td>
                <td>
                  <span className="font-bold">{r.team_name}</span>
                  <span className="block text-xs font-semibold text-slate-500">{teamCaptainName(state, r.team_id)} (đội trưởng)</span>
                </td>
                <td className="text-center">{r.played}</td>
                <td className="text-center font-bold text-emerald-700">{r.won}</td>
                <td className="text-center">{r.lost}</td>
                <td className="text-center">{r.points_for}</td>
                <td className="text-center">{r.points_against}</td>
                <td className="text-center font-bold">{r.diff > 0 ? `+${r.diff}` : r.diff}</td>
                <td className="pr-3 text-center font-bold text-[#2e1065]">{dest(branch, i + 1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
  const prizes = computePrizes(state);
  const byId = new Map(state.overall_standings.map((r) => [r.team_id, r]));
  const noteOf: Record<number, string> = {};
  let overallOrder: number[];
  if (prizes.champion) {
    overallOrder = [prizes.champion.teamId, prizes.runnerUp?.teamId, prizes.third?.teamId, ...(prizes.consolation.map((w) => w.teamId) ?? [])].filter(
      (x): x is number => x != null,
    );
    if (prizes.champion) noteOf[prizes.champion.teamId] = 'Giải Nhất';
    if (prizes.runnerUp) noteOf[prizes.runnerUp.teamId] = 'Giải Nhì';
    if (prizes.third) noteOf[prizes.third.teamId] = 'Giải Ba';
    for (const w of prizes.consolation) noteOf[w.teamId] = 'Khuyến khích';
  } else {
    overallOrder = state.overall_standings.map((r) => r.team_id);
  }
  return (
    <div className="space-y-4">
      <HonorsSection state={state} />
      <div className="mb-6 max-w-[780px]">
        <span className="mb-3 inline-block rounded-full bg-violet-100 px-3 py-1.5 text-[0.74rem] font-extrabold uppercase tracking-[0.12em] text-[#5011a0]">Xếp hạng</span>
        <h2 className="text-[clamp(1.5rem,3.4vw,2.15rem)] font-black leading-tight text-[#2a0657]">Bảng xếp hạng theo điểm</h2>
        <p className="mt-2.5 text-[1.02rem] text-[#55496e]">Xếp theo: điểm (thắng lượt +1 / thua lượt −1) → tổng điểm ghi. Vinh danh chỉ hiện khi chung kết CK-01 đã có đội thắng.</p>
      </div>
      {!state.flags.branch_locked ? (
        <Card>
          <p className="font-bold">Chưa có bảng xếp hạng — hãy bốc đủ 15/15 và chia nhánh ở tab Bốc thăm trước.</p>
        </Card>
      ) : (
        <>
          <div className="space-y-4">
            {branches.map((b) => {
              const rows = state.standings.filter((s) => s.branch === b.id);
              const ties = state.pairings.filter((p) => p.branch === b.id);
              const done = ties.length > 0 && ties.every((p) => isTieFinished(p) && p.winner_team_id != null);
              return rows.length === 0 ? (
                <Card key={b.id}>
                  <p className="text-sm font-bold text-[#2e1065]">{b.label}</p>
                  <p className="text-sm text-slate-500">Chưa xếp nhánh.</p>
                </Card>
              ) : (
                <div key={b.id}>{branchTable(rows, b.id, done)}</div>
              );
            })}
          </div>
          <p className="text-xs text-slate-500">
            Xếp theo: điểm (+1 thắng lượt / −1 thua lượt) → tổng điểm ghi. Nhất Nhánh 1 vào bán kết 1, nhì vào bán kết 2, ba vào play-off; nhất Nhánh 2 vào bán kết 2, nhì vào play-off.
          </p>
          {/* Bang tong toan giai */}
          <div className="overflow-hidden rounded-2xl border border-violet-100 bg-white shadow-sm">
            <div className="bg-[linear-gradient(120deg,#5011a0,#3a0a78)] px-4 py-3 font-extrabold text-white">Xếp hạng tổng toàn giải</div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <thead>
                  <tr className="border-b-2 border-violet-100 bg-violet-50 text-left text-xs font-bold uppercase tracking-wide text-[#2a1a4e]">
                    <th className="py-2 pl-3 pr-2 text-center">Hạng</th>
                    <th className="py-2 pr-2">Đội</th>
                    <th className="py-2 pr-2">Đội trưởng</th>
                    <th className="py-2 pr-2 text-center">Đấu</th>
                    <th className="py-2 pr-2 text-center">Thắng</th>
                    <th className="py-2 pr-2 text-center">Thua</th>
                    <th className="py-2 pr-2 text-center">Điểm ghi</th>
                    <th className="py-2 pr-2 text-center">Điểm</th>
                    <th className="py-2 pr-3">Ghi chú</th>
                  </tr>
                </thead>
                <tbody>
                  {overallOrder.map((tid, i) => {
                    const r = byId.get(tid) ?? { team_id: tid, team_name: `Đội ${tid}`, played: 0, won: 0, lost: 0, points_for: 0, points_against: 0, diff: 0 };
                    const isChamp = prizes.champion?.teamId === tid;
                    return (
                      <tr key={tid} className={`border-t border-violet-100 ${isChamp ? 'bg-amber-50 font-extrabold' : ''}`}>
                        <td className="py-2 pl-3 text-center font-black text-[#2e1065]">{i + 1}</td>
                        <td className="font-bold">{r.team_name}</td>
                        <td>{teamCaptainName(state, tid)}</td>
                        <td className="text-center">{r.played}</td>
                        <td className="text-center font-bold text-emerald-700">{r.won}</td>
                        <td className="text-center">{r.lost}</td>
                        <td className="text-center">{r.points_for}</td>
                        <td className="text-center font-bold">{r.diff > 0 ? `+${r.diff}` : r.diff}</td>
                        <td className="pr-3 font-bold">{noteOf[tid] ?? 'Đang thi đấu'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          <p className="text-xs text-slate-500">Xếp theo: điểm (+1 thắng lượt / −1 thua lượt) → tổng điểm ghi, tính trên mọi lượt đã đấu (vòng nhánh, play-off, bán kết, chung kết).</p>
          {/* The giai thuong o duoi */}
          <Card>
            <h3 className="text-[1.08rem] font-extrabold text-[#2a0657]">Giải thưởng</h3>
            {prizes.champion ? (
              <p className="mt-2 font-bold">
                Nhất: Đội {prizes.champion.teamId} · Nhì: Đội {prizes.runnerUp?.teamId} · Ba: Đội {prizes.third?.teamId} · Khuyến khích: Đội {prizes.consolation.map((w) => w.teamId).join(' và Đội ')}. Xem sân khấu vinh danh ở đầu trang này và tab Tổng quan.
              </p>
            ) : (
              <p className="mt-2 font-semibold text-slate-500">
                Giải Nhất: Cúp + Huy Chương · Giải Nhì: Huy Chương · Giải Ba: Huy Chương · Giải Khuyến khích: Huy Chương. Vinh danh chỉ hiện khi CK-01 có đội thắng.
              </p>
            )}
          </Card>
        </>
      )}
    </div>
  );
}

// ---------------- So do xuong ca (nhu demo) ----------------
// The 1 luot: ten doi + tong diem (diem rieng tung tran), doi thang nen
// vang + chip THANG; trang thai o goc phai tieu de the.
// ---------------- So do thi dau (nhu demo): 4 cot + cot noi ----------------
// The 1 luot: ma + khoang gio, ten doi (hoac nhan hat giong) + ten thanh
// vien ben duoi, "— VS —" o giua, chip THANG vang cho doi thang; the
// chung ket chua dong "VO DICH: DOI X — doi truong" BEN TRONG the.
function BkCard({ p, state, isFinal = false }: { p: PairingState; state: FullState; isFinal?: boolean }) {
  const m1 = p.matches.find((m) => m.match_no === 1);
  const m4 = p.matches.find((m) => m.match_no === 4);
  // Khoang gio: gio bat dau tran 1 → gio KET THUC tran 4 (truoc day
  // dung gio bat dau tran 4 nen the chung ket ghi 15:05 thay vi 15:20).
  const timeTxt = m1 && m4 && m1.projected_start ? `${fmtTimeVN(m1.projected_start)} – ${fmtTimeVN(m4.projected_end ?? m4.projected_start)}` : '—';
  // Nhan vong nhu demo: "Vong nhanh · Nhanh 1" thay vi "Nhanh 1 · Luot 1".
  const bkLabel = p.stage === 'branch' ? `Vòng nhánh · Nhánh ${p.branch === 'N1' ? '1' : '2'}` : p.label;
  const seedLabel: Record<string, [string, string]> = {
    'PO-01': ['Ba N1', 'Nhì N2'],
    'BK-01': ['Nhất N1', 'Thắng PO-01'],
    'BK-02': ['Nhì N1', 'Nhất N2'],
    'CK-01': ['Thắng BK-01', 'Thắng BK-02'],
  };
  const side = (s: 'a' | 'b') => {
    const teamId = s === 'a' ? p.team_a_id : p.team_b_id;
    if (teamId == null) {
      const label = seedLabel[p.id]?.[s === 'a' ? 0 : 1] ?? 'Chưa xác định';
      return <div className="seed">{label}</div>;
    }
    const team = state.teams.find((t) => t.id === teamId);
    const members = team
      ? POSITIONS.map((pos) => team.members.find((x) => x.position === pos)?.name)
          .filter((n): n is string => !!n)
          .join(' · ')
      : '';
    const isW = p.winner_team_id != null && p.winner_team_id === teamId;
    return (
      <div className={`seed${isW ? ' winrow' : ''}`}>
        Đội {teamId}
        {isW && <span className="win-chip">THẮNG</span>}
        {members && <small>{members}</small>}
      </div>
    );
  };
  const champion = isFinal && p.winner_team_id != null && isTieFinished(p) ? p.winner_team_id : null;
  return (
    <div className={`bk-card2${isFinal ? ' final' : ''}${p.winner_team_id != null ? ' is-win' : ''}`}>
      <span className="code">{p.id} · {bkLabel}</span>
      <span className="time tabular-nums">{timeTxt}</span>
      {side('a')}
      <div className="vsline">— VS —</div>
      {side('b')}
      {champion != null && (
        <div className="champ">VÔ ĐỊCH: ĐỘI {champion} — {teamCaptainName(state, champion)} (đội trưởng)</div>
      )}
    </div>
  );
}

function ConnCol() {
  return (
    <div className="bk-conn2">
      <svg viewBox="0 0 44 170" preserveAspectRatio="none" aria-hidden="true">
        <polyline points="0,42 22,42 22,85 44,85" fill="none" stroke="#5011a0" strokeWidth="2.5" />
        <polyline points="0,128 22,128 22,85" fill="none" stroke="#5011a0" strokeWidth="2.5" />
      </svg>
      <span className="arr">↓</span>
    </div>
  );
}

export function BracketTab({ state }: TabProps) {
  const byId = new Map(state.pairings.map((p) => [p.id, p]));
  const ck = byId.get('CK-01');
  const tieOrder = ['N1-01', 'N2-01', 'N1-02', 'N1-03', 'PO-01', 'BK-01', 'BK-02', 'CK-01'];
  return (
    <div className="space-y-4">
      <div>
        <span className="mb-3 inline-block rounded-full bg-violet-100 px-3 py-1.5 text-[0.74rem] font-extrabold uppercase tracking-[0.12em] text-[#5011a0]">Sơ đồ giải đấu</span>
        <h2 className="text-[clamp(1.5rem,3.4vw,2.15rem)] font-black leading-tight text-[#2a0657]">Đường đi từ vòng nhánh tới chung kết</h2>
      </div>
      <Card>
        {/* Chu thich xep hang nhanh — 2 cot, dat rieng phia tren so do */}
        <div className="mb-1.5 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3">
          <p className="text-xs font-black uppercase tracking-widest text-[#5011a0]">Xếp hạng nhánh — đội nào đi tiếp vòng nào</p>
          <p className="mt-1 font-semibold text-slate-500">Chú thích đường đi tiếp theo thứ hạng vòng nhánh. Đội thắng từng lượt được tô vàng và gắn chip THẮNG trên sơ đồ.</p>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-[11px] bg-violet-100/70 px-3.5 py-2.5 font-bold">
              <b className="text-[#5011a0]">Nhánh 1</b> (3 đội, vòng tròn 3 lượt)
              <ol className="ml-5 mt-1.5 list-decimal space-y-0.5 font-semibold">
                <li>Nhất N1 → Bán kết BK-01</li>
                <li>Nhì N1 → Bán kết BK-02</li>
                <li>Ba N1 → Play-off PO-01</li>
              </ol>
            </div>
            <div className="rounded-[11px] bg-violet-100/70 px-3.5 py-2.5 font-bold">
              <b className="text-[#5011a0]">Nhánh 2</b> (2 đội, 1 lượt)
              <ol className="ml-5 mt-1.5 list-decimal space-y-0.5 font-semibold">
                <li>Nhất N2 → Bán kết BK-02</li>
                <li>Nhì N2 → Play-off PO-01</li>
                <li>Thắng PO-01 → Bán kết BK-01</li>
              </ol>
            </div>
          </div>
        </div>
        <div className="bracket-grid">
          <div className="bk-col2">
            <div className="bk-col-h2">Vòng nhánh</div>
            {['N1-01', 'N2-01', 'N1-02', 'N1-03'].map((id) => byId.get(id) && <BkCard key={id} p={byId.get(id)!} state={state} />)}
          </div>
          <ConnCol />
          <div className="bk-col2">
            <div className="bk-col-h2">Play-off</div>
            {byId.get('PO-01') && <BkCard p={byId.get('PO-01')!} state={state} />}
          </div>
          <ConnCol />
          <div className="bk-col2">
            <div className="bk-col-h2">Bán kết</div>
            {byId.get('BK-01') && <BkCard p={byId.get('BK-01')!} state={state} />}
            {byId.get('BK-02') && <BkCard p={byId.get('BK-02')!} state={state} />}
          </div>
          <ConnCol />
          <div className="bk-col2">
            <div className="bk-col-h2">Chung kết</div>
            {ck && <BkCard p={ck} state={state} isFinal />}
          </div>
        </div>
      </Card>
      <h3 className="mb-3.5 mt-8 text-[1.15rem] font-extrabold text-[#2a0657]">Danh sách 8 lượt đấu</h3>
      <div className="space-y-2.5">
        {tieOrder.map((id) => {
          const p = byId.get(id);
          if (!p) return null;
          const finished = isTieFinished(p) && p.winner_team_id != null;
          const live = p.matches.some((m) => m.status === 'live');
          const [totA, totB] = tieTotalsOf(p);
          return (
            <div key={id} className="flex flex-wrap items-center gap-x-3.5 gap-y-2 rounded-2xl border border-violet-100 bg-white px-4 py-3.5 shadow-sm">
              <b className="text-[#5011a0]">{id}</b>
              <span className="font-bold">{p.team_a_name ?? 'Chưa xác định'} vs {p.team_b_name ?? 'Chưa xác định'}</span>
              <span className="font-semibold text-slate-500">Tổng điểm {totA} – {totB}</span>
              {finished && <span className="font-extrabold text-[#b97e04]">Thắng: Đội {p.winner_team_id}</span>}
              <span className="ml-auto"><StatusBadge status={finished ? 'finished' : live ? 'live' : 'scheduled'} /></span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------- Tab Dieu le ----------------
// ---------------- Tab Dieu le ----------------
export function RulesTab() {
  const rules: { no: string; title: string; body: React.ReactNode }[] = [
    {
      no: '§1',
      title: 'Thể thức',
      body: (
        <>
          <p>
            Giải gồm <b>5 đội</b>, mỗi đội 4 VĐV (A, B1, B2 và Nữ — đội trưởng). 5 đội được chia thành <b>Nhánh 1 (3 đội)</b> và <b>Nhánh 2 (2 đội)</b>. Nhánh 1 đánh vòng tròn (3 lượt), Nhánh 2 đánh 1 lượt. Sau vòng nhánh là vòng loại trực tiếp: play-off PO-01, hai bán kết BK-01 và BK-02, chung kết CK-01.
          </p>
          <p>
            Mỗi lượt đấu gồm <b>4 trận đôi</b>: Trận 1 (B1 + B2), Trận 2 (A + Nữ), Trận 3 (B1 + Nữ), Trận 4 (A + B2). Tất cả các trận đều là trận đôi, không có trận đơn.
          </p>
        </>
      ),
    },
    {
      no: '§2',
      title: 'Cách tính điểm từng lượt',
      body: (
        <>
          <p>
            Mỗi trận đánh đến <b>chạm 21 điểm riêng</b>, không áp dụng thắng cách biệt 2 điểm. Trận 4 <b>đánh đến chạm 21 như Vòng Loại</b> — tức tính điểm riêng của trận 4 như 3 trận đầu.
          </p>
          <p>
            Điểm của 4 trận trong một lượt được <b>cộng dồn</b>. Đội nào <b>chạm tổng 80 điểm trước</b> thì thắng lượt đấu, và kết quả này được <b>khóa ngay tại thời điểm chạm 80</b> dù tổng điểm cuối cùng có thay đổi thế nào. Nếu trận 4 kết thúc mà chưa đội nào chạm 80, đội có <b>tổng điểm cao hơn</b> thắng lượt. Nếu <b>tổng điểm hai đội bằng nhau</b> khi một bên chạm 21 ở trận 4, trận 4 đấu tiếp tới <b>chạm 25 điểm riêng</b> để phân thắng bại (không cần cách biệt 2 điểm); đội chạm 25 thắng lượt.
          </p>
        </>
      ),
    },
    {
      no: '§3',
      title: 'Xếp hạng nhánh',
      body: (
        <>
          <p>
            Trong mỗi nhánh, các đội được xếp hạng theo <b>điểm</b>: thắng một lượt được <b>+1 điểm</b>, thua một lượt bị <b>−1 điểm</b>. Nếu hai đội bằng điểm, xét tiếp <b>tổng điểm ghi</b> (tổng số điểm ghi được trong các trận của nhánh) — đội ghi nhiều điểm hơn xếp trên.
          </p>
          <ul className="ml-5 mt-1.5 list-disc space-y-1">
            <li>Nhánh 1: Nhất vào BK-01, Nhì vào BK-02, Ba vào play-off PO-01.</li>
            <li>Nhánh 2: Nhất vào BK-02, Nhì vào play-off PO-01.</li>
          </ul>
        </>
      ),
    },
    {
      no: '§4',
      title: 'Bốc thăm',
      body: (
        <>
          <p>
            5 VĐV nữ là <b>đội trưởng cố định</b> của 5 đội, không tham gia bốc thăm. 15 VĐV nam được bốc thăm xếp đội theo thứ tự hạng <b>A → B1 → B2</b>, mỗi hạng bốc lần lượt cho Đội 1 đến Đội 5. Mỗi lượt bốc chọn <b>ngẫu nhiên đều</b> giữa các VĐV còn lại của hạng đó, không ưu tiên bất kỳ ai.
          </p>
          <p>
            Sau khi bốc đủ 15/15, các đội được <b>chia nhánh ngẫu nhiên</b>: 3 đội vào Nhánh 1, 2 đội vào Nhánh 2, rồi khóa nhánh cho tới hết giải.
          </p>
        </>
      ),
    },
    {
      no: '§5',
      title: 'Đồng hồ và lịch đấu',
      body: (
        <p>
          Khai mạc <b>7h30</b>, bắt đầu thi đấu <b>8h00</b> ngày 05/12/2026, thi đấu liên tục <b>không nghỉ trưa</b> trên 2 sân. Giờ trên lịch là <b>giờ dự kiến</b>: chỉ giờ bắt đầu/kết thúc <b>thật của ngày 05/12</b> mới được tính — trận đầu tiên bắt đầu thật làm mốc, các trận sau dịch theo giờ kết thúc thật của các trận trước. Mỗi trận có đồng hồ đếm lên ghi lại thời lượng thật; mốc 15 phút chỉ là tham chiếu, trận không tự kết thúc theo giờ.
        </p>
      ),
    },
    {
      no: '§6',
      title: 'Sửa sai trong lúc đấu',
      body: (
        <>
          <p>
            Trọng tài và Ban tổ chức được sửa sai ngay trong lúc đấu: <b>hoàn tác điểm cuối</b>, mở lại trận đã kết thúc, đặt lại một trận hoặc một lượt, sửa giờ bắt đầu/kết thúc bằng tay, và đổi hoặc xóa đội thắng lượt khi có nhầm lẫn. Mọi sửa đổi đều áp dụng ngay cho tỉ số, xếp hạng và sơ đồ.
          </p>
          <p>
            Trước mỗi trận, trọng tài thực hiện <b>tung xu 4 bước</b>: xác định đội thắng tung xu, đội thắng tung xu chọn phát cầu trước hoặc chọn sân, sau đó xác định người giao cầu đầu và người nhận giao đầu.
          </p>
        </>
      ),
    },
    {
      no: '§7',
      title: 'Giải thưởng',
      body: (
        <>
          <p>
            Giải Nhất: <b>Cúp + Huy Chương</b>. Giải Nhì: <b>Huy Chương</b>. Giải Ba: <b>Huy Chương</b>. Giải Khuyến khích: <b>Huy Chương</b>.
          </p>
          <p>
            Giải Ba <b>chỉ tính trong vòng bán kết</b>: trong hai đội thua bán kết, đội có <b>tổng điểm bán kết cao hơn</b> được Giải Ba; nếu bằng tổng điểm thì xét <b>hiệu số trong trận bán kết đó</b> (tổng ghi trừ tổng thua), đội có hiệu số tốt hơn được Giải Ba; nếu vẫn bằng nhau, đội thua <b>BK-01</b> được Giải Ba. <b>Không đá trận tranh hạng 3.</b> Hai đội nhận Khuyến khích là đội thua bán kết còn lại và đội thua PO-01. <b>Từ play-off trở đi, thua là bị loại</b> (loại trực tiếp).
          </p>
        </>
      ),
    },
  ];
  return (
    <div className="space-y-4">
      <div className="mb-6 max-w-[780px]">
        <span className="mb-3 inline-block rounded-full bg-violet-100 px-3 py-1.5 text-[0.74rem] font-extrabold uppercase tracking-[0.12em] text-[#5011a0]">Điều lệ giải</span>
        <h2 className="text-[clamp(1.5rem,3.4vw,2.15rem)] font-black leading-tight text-[#2a0657]">Điều lệ Giải Nội Bộ Phúc Long Badminton lần 2 — 2026</h2>
        <p className="mt-2.5 text-[1.02rem] text-[#55496e]">Toàn văn 7 mục điều lệ áp dụng cho ngày thi đấu 05/12/2026.</p>
      </div>
      <div className="grid gap-3.5">
        {rules.map((r) => (
          <article key={r.no} className="rounded-2xl border border-violet-100 bg-white px-5 py-5 shadow-sm">
            <h3 className="mb-2 text-[1.06rem] font-extrabold text-[#2a0657]">
              <span className="mr-2 text-[#b97e04]">{r.no}</span>
              {r.title}
            </h3>
            <div className="space-y-2 text-base leading-relaxed text-slate-600 [&_b]:text-[#1d1430]">{r.body}</div>
          </article>
        ))}
      </div>
    </div>
  );
}
