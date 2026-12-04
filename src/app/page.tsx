// Trang chinh: khung web + thanh tab + nap state + goi action.
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CLUB, isMatchWon, match4WouldExtend, tieWinnerByHigherTotal, tieWinnerByTotal, TOURNAMENT, type FullState } from '@/lib/tournament';
import { LOGO_DATA_URI } from '@/lib/logo';
import Fireworks from '@/components/Fireworks';
import {
  OverviewTab,
  DrawTab,
  ScheduleTab,
  LiveScoreTab,
  StandingsTab,
  BracketTab,
  RulesTab,
  SiteHero,
} from '@/components/tabs';

const TABS = [
  { id: 'overview', label: 'Tổng quan' },
  { id: 'draw', label: 'Bốc thăm' },
  { id: 'schedule', label: 'Lịch thi đấu' },
  { id: 'live', label: 'Live Score & Nhập điểm' },
  { id: 'standings', label: 'Xếp hạng' },
  { id: 'bracket', label: 'Sơ đồ' },
  { id: 'rules', label: 'Điều lệ' },
];

async function fetchState(): Promise<FullState> {
  const res = await fetch('/api/state', { cache: 'no-store' });
  const j = await res.json();
  if (!res.ok || !j.ok) throw new Error(j.error || 'Không tải được dữ liệu giải.');
  return j.data as FullState;
}

// Cap nhat lac quan cho nut +1/-1: hien ket qua ngay khi bam, server xac
// nhan o nen (loi thi tai lai state that).
function applyTapOptimistic(state: FullState, matchId: string, side: 'a' | 'b', delta: 1 | -1): FullState {
  const next: FullState = JSON.parse(JSON.stringify(state));
  for (const p of next.pairings) {
    const m = p.matches.find((x) => x.id === matchId);
    if (!m) continue;
    const carriedA = p.matches.filter((x) => x.match_no !== 4).reduce((s, x) => s + (x.score_a ?? 0), 0);
    const carriedB = p.matches.filter((x) => x.match_no !== 4).reduce((s, x) => s + (x.score_b ?? 0), 0);
    let ownA = m.own_a ?? 0;
    let ownB = m.own_b ?? 0;
    if (m.status === 'scheduled') {
      ownA = 0;
      ownB = 0;
    }
    if (side === 'a') ownA = Math.max(0, ownA + delta);
    else ownB = Math.max(0, ownB + delta);
    const totalA = m.match_no === 4 ? ownA + carriedA : ownA;
    const totalB = m.match_no === 4 ? ownB + carriedB : ownB;
    m.own_a = ownA;
    m.own_b = ownB;
    m.score_a = totalA;
    m.score_b = totalB;
    if (m.status === 'scheduled' || m.status === 'live') {
      m.status = 'live';
      if (!m.started_at) m.started_at = new Date().toISOString();
    }
    // Tran 4 mo rong toi 25 khi tong hoa dung luc 1 ben cham 21 — tinh
    // lac quan nhu server (co extended_25 se ve cung gia tri tu API).
    const extended = m.match_no === 4 && (m.extended_25 === true || match4WouldExtend(carriedA, carriedB, ownA, ownB));
    if (m.match_no === 4) m.extended_25 = extended;
    const win = isMatchWon(m.match_no, ownA, ownB, extended);
    if (win && m.status !== 'finished') {
      m.status = 'finished';
      m.ended_at = new Date().toISOString();
    } else if (!win && m.status === 'finished') {
      m.status = 'live';
      m.ended_at = null;
    }
    // Doi thang cap chi tinh tu tran 4, theo tong diem (doi cham 80 truoc,
    // hoac tong cao hon khi tran 4 ket thuc ma chua doi nao cham 80).
    // Giu doi da cham 80 truoc (khoa nhu server) ke ca khi doi kia vuot
    // len sau — khong tinh lai tu tong hien tai (se doi thang nham).
    if (m.match_no === 4) {
      const curSide = p.winner_team_id === p.team_a_id ? 'a' : p.winner_team_id === p.team_b_id ? 'b' : null;
      const curTotal = curSide === 'a' ? totalA : curSide === 'b' ? totalB : null;
      let w: 'a' | 'b' | null;
      if (curSide && curTotal != null && curTotal >= 80) {
        w = curSide;
      } else if (m.status !== 'finished' && extended) {
        // Tran 4 dang mo rong toi 25: khong khoa 80 giua chung, luot chi
        // chot khi tran 4 ket thuc o 25 (giong server).
        w = null;
      } else {
        const byTotal = tieWinnerByTotal(totalA, totalB);
        w = byTotal ?? (m.status === 'finished' ? tieWinnerByHigherTotal(totalA, totalB, win) : null);
      }
      p.winner_team_id = w === 'a' ? p.team_a_id : w === 'b' ? p.team_b_id : null;
    }
    break;
  }
  return next;
}

export default function Home() {
  const [state, setState] = useState<FullState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState('overview');
  const [now, setNow] = useState(0);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ msg: string; err?: boolean } | null>(null);
  const [confirmBox, setConfirmBox] = useState<{ title: string; text: string; onYes: () => void } | null>(null);
  const [fireKey, setFireKey] = useState(0);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Thanh muc keo ngang: truot muc dang chon vao giua moi khi chuyen tab.
  const navRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const btn = nav.querySelector<HTMLElement>(`[data-tab="${tab}"]`);
    if (btn) btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    // Doi tab thi cuon ve dau trang: neu khong, dong dau cua muc moi
    // nam duoi thanh tab dinh (sticky) nen bi che mat.
    window.scrollTo(0, 0);
  }, [tab]);
  // So request dang bay (bam diem / thao tac): bo qua luot tai lai tu dong
  // 10 giay de khong de state cu (truoc khi bam) de len diem vua bam.
  const inflight = useRef(0);

  const notify = useCallback((msg: string, isError = false) => {
    setToast({ msg, err: isError });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 4000);
  }, []);

  const load = useCallback(async () => {
    try {
      const s = await fetchState();
      setState(s);
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Không tải được dữ liệu giải.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // Dong bo nhe giua cac dien thoai: tai lai state moi 10 giay khi tab dang mo.
  // Bo qua khi dang co thao tac bay HOAC tab Boc tham dang quay ten
  // (co dataset.drawing do DrawTab dat) — de khung quay khong giat giua chung.
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === 'visible' && inflight.current === 0 && document.body.dataset.drawing !== '1') load();
    }, 10000);
    return () => clearInterval(t);
  }, [load]);

  const act = useCallback(
    async (action: string, params: Record<string, unknown> = {}): Promise<FullState | null> => {
      if (action === 'tapScore' && state && typeof params.matchId === 'string') {
        const optimistic = applyTapOptimistic(state, params.matchId, params.side as 'a' | 'b', params.delta as 1 | -1);
        setState(optimistic);
        inflight.current += 1;
        try {
          const res = await fetch('/api/action', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action, ...params }),
          });
          const j = await res.json();
          if (!res.ok || !j.ok) throw new Error(j.error || 'Không lưu được điểm.');
          setState(j.data as FullState);
          return j.data as FullState;
        } catch (e) {
          notify(e instanceof Error ? e.message : 'Không lưu được điểm.', true);
          load();
          return null;
        } finally {
          inflight.current -= 1;
        }
      }
      setBusy(true);
      inflight.current += 1;
      try {
        const res = await fetch('/api/action', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action, ...params }),
        });
        const j = await res.json();
        if (!res.ok || !j.ok) throw new Error(j.error || 'Thao tác thất bại.');
        setState(j.data as FullState);
        return j.data as FullState;
      } catch (e) {
        notify(e instanceof Error ? e.message : 'Thao tác thất bại, thử lại sau.', true);
        return null;
      } finally {
        setBusy(false);
        inflight.current -= 1;
      }
    },
    [state, load, notify],
  );

  const confirm = useCallback((title: string, text: string, onYes: () => void) => {
    setConfirmBox({ title, text, onYes });
  }, []);

  const onDrawn = useCallback(
    (teamId: number, playerName: string) => {
      setFireKey((k) => k + 1);
      notify(`Đội ${teamId} bốc được ${playerName}!`);
    },
    [notify],
  );

  const tabProps = state
    ? { state, now, busy, act, confirm, notify, onDrawn }
    : null;

  return (
    <div className="min-h-full bg-[#faf8ff]">
      <Fireworks burstKey={fireKey} />
      {/* Thanh thuong hieu rieng (nhu demo): logo 52px + ten CLB + nut YouTube trang. */}
      <header className="bg-[linear-gradient(120deg,#4c1d95,#5b21b6_55%,#6d28d9)] text-white">
        <div className="mx-auto flex max-w-[1180px] flex-col items-center justify-center gap-3 px-4 py-3 text-center sm:flex-row sm:flex-wrap">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <span className="flex h-[52px] w-[52px] flex-none items-center justify-center rounded-xl bg-white p-[3px]">
            <img src={LOGO_DATA_URI} alt="Logo Phúc Long Badminton" className="h-full w-full rounded-[9px] object-contain" />
          </span>
          <span className="text-center sm:text-left">
            <span className="block text-[1.05rem] font-black leading-tight tracking-wide text-white">PHÚC LONG BADMINTON</span>
            <span className="block text-[0.7rem] font-bold uppercase tracking-[0.18em] text-[#e6dbfc]">Since 2025 · Hà Nội</span>
          </span>
          <a href={CLUB.youtube} target="_blank" rel="noreferrer" className="inline-flex min-h-12 shrink-0 items-center justify-center rounded-[10px] border border-white/35 bg-white/10 px-3.5 py-2 text-sm font-bold text-white">
            Kênh YouTube của CLB
          </a>
          {state?.db_mode === 'memory' && (
            <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-700">Bản chạy thử (chưa có database)</span>
          )}
        </div>
      </header>

      {/* Hero nhu demo: nam TREN thanh tab, hien tren MOI tab. */}
      <SiteHero now={now} />

      {/* Thanh tab TRANG, dinh tren cung (nhu demo): tab chi ten, khong
          danh so; tab chon la vien tim; can giua tren desktop >=1100px. */}
      <div className="sticky top-0 z-40 border-b border-violet-100 bg-white/95 shadow-[0_8px_20px_-14px_rgba(42,6,87,0.45)]">
        <nav ref={navRef} aria-label="Các mục của trang giải đấu" className="mx-auto flex max-w-[1180px] flex-nowrap gap-2 overflow-x-auto px-4 py-2 [scrollbar-width:none] min-[1100px]:justify-center min-[1100px]:overflow-x-visible [&::-webkit-scrollbar]:hidden">
          {TABS.map((t) => (
            <button
              key={t.id}
              data-tab={t.id}
              onClick={() => setTab(t.id)}
              aria-selected={tab === t.id}
              className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[13px] border-[1.5px] px-4 py-3 text-base font-bold ${
                tab === t.id ? 'tab-on border-[#5011a0] bg-[#5011a0] text-white' : 'border-transparent bg-transparent text-[#55496e] hover:bg-[#f3edfd] hover:text-[#5011a0]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </div>

      <main className="mx-auto max-w-[1180px] px-4 py-8 pb-16">
        {loadError && !state && (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-4">
            <p className="font-bold text-red-700">Không tải được dữ liệu giải</p>
            <p className="mt-1 text-sm text-red-600">{loadError}</p>
            <button onClick={load} className="mt-3 rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white">Thử lại</button>
          </div>
        )}
        {!state && !loadError && <p className="py-10 text-center text-sm text-slate-500">Đang tải dữ liệu giải đấu…</p>}
        {tabProps && tab === 'overview' && <OverviewTab {...tabProps} />}
        {tabProps && tab === 'draw' && <DrawTab {...tabProps} />}
        {tabProps && tab === 'schedule' && <ScheduleTab {...tabProps} />}
        {tabProps && tab === 'live' && <LiveScoreTab {...tabProps} />}
        {tabProps && tab === 'standings' && <StandingsTab {...tabProps} />}
        {tabProps && tab === 'bracket' && <BracketTab {...tabProps} />}
        {tabProps && tab === 'rules' && <RulesTab />}
      </main>

      {/* Chan trang tim dam (nhu demo): logo 64px + mo ta CLB + link YouTube/tab. */}
      <footer className="bg-[linear-gradient(120deg,#4c1d95,#5b21b6_55%,#6d28d9)] py-10 text-[#e6dbfc]">
        <div className="mx-auto max-w-[1180px] px-4">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="flex items-start gap-3.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <span className="flex h-16 w-16 flex-none items-center justify-center rounded-[14px] bg-white p-1">
                <img src={LOGO_DATA_URI} alt="Logo Phúc Long Badminton" className="h-full w-full rounded-[10px] object-contain" />
              </span>
              <span>
                <span className="block text-[1.1rem] font-black text-white">PHÚC LONG BADMINTON</span>
                <p className="mt-2 max-w-[460px] text-[0.95rem] leading-relaxed">
                  Câu lạc bộ Phúc Long Badminton - Since 2025
                </p>
              </span>
            </div>
            <div className="flex flex-col gap-2">
              <a href={CLUB.youtube} target="_blank" rel="noreferrer" className="inline-flex min-h-8 items-center font-semibold text-white">YouTube: @Phuclong.badminton</a>
              <button onClick={() => setTab('draw')} className="text-left font-semibold text-white">Bốc thăm</button>
              <button onClick={() => setTab('schedule')} className="text-left font-semibold text-white">Lịch thi đấu</button>
              <button onClick={() => setTab('live')} className="text-left font-semibold text-white">Live Score &amp; Nhập điểm</button>
            </div>
          </div>
          <div className="mt-7 flex flex-wrap justify-between gap-2 border-t border-white/20 pt-4 text-[0.85rem] text-[#d9ccf7]">
            <span>Phúc Long Badminton · {TOURNAMENT.name}</span>
            <span>Phúc Long Badminton · Since 2025</span>
          </div>
        </div>
      </footer>

      {toast && (
        <div className={`fixed bottom-5 left-1/2 z-[80] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 rounded-2xl px-4 py-3 text-center text-sm font-bold text-white shadow-lg ${toast.err ? 'bg-red-600' : 'bg-[#2e1065]'}`}>
          {toast.msg}
        </div>
      )}

      {confirmBox && (
        <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/40 p-4 sm:items-center" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
            <h3 className="text-lg font-black text-[#2e1065]">{confirmBox.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-700">{confirmBox.text}</p>
            <div className="mt-4 flex gap-2">
              <button
                onClick={() => {
                  const fn = confirmBox.onYes;
                  setConfirmBox(null);
                  fn();
                }}
                className="flex-1 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-bold text-white"
              >
                Xác nhận
              </button>
              <button onClick={() => setConfirmBox(null)} className="flex-1 rounded-xl bg-slate-100 px-4 py-2.5 text-sm font-bold text-slate-700">
                Hủy
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
