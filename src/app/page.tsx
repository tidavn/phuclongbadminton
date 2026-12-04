// Trang chinh: khung web + thanh tab + nap state + goi action.
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { isMatchWon, tieWinnerByHigherTotal, tieWinnerByTotal, TOURNAMENT, type FullState } from '@/lib/tournament';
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
    const win = isMatchWon(m.match_no, ownA, ownB);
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
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === 'visible' && inflight.current === 0) load();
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
    <div className="min-h-full bg-[#f8f7fb]">
      <Fireworks burstKey={fireKey} />
      <header className="site-header sticky top-0 z-40">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-3 py-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={LOGO_DATA_URI} alt="Logo Phúc Long Badminton" className="h-11 w-11 flex-none rounded-xl bg-white object-cover shadow-[0_0_0_2px_rgba(255,255,255,0.28),0_4px_12px_rgba(0,0,0,0.35)]" />
          <div className="min-w-0">
            <p className="truncate text-base font-extrabold uppercase leading-tight tracking-wide text-white">
              Phúc Long Badminton <span className="ml-1 rounded-md bg-amber-400 px-1.5 py-0.5 align-middle text-[0.7rem] font-black text-[#451a03]">2.0</span>
            </p>
            <p className="truncate text-xs font-medium text-[#ddd0f7]">{TOURNAMENT.name}</p>
          </div>
          {state?.db_mode === 'memory' && (
            <span className="ml-auto shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-700">Bản chạy thử (chưa có database)</span>
          )}
        </div>
        {/* Thanh muc: MOT hang duy nhat, keo ngang de chon — an thanh cuon;
            muc dang chon tu truot vao giua khi chuyen tab. */}
        <nav ref={navRef} className="mx-auto max-w-5xl overflow-x-auto px-3 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="flex flex-nowrap gap-1.5 whitespace-nowrap">
            {TABS.map((t) => (
              <button
                key={t.id}
                data-tab={t.id}
                onClick={() => setTab(t.id)}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-sm font-semibold uppercase tracking-wide ${
                  tab === t.id
                    ? 'border-white bg-white text-[#43108a] shadow-[0_3px_10px_-4px_rgba(76,29,149,0.4)]'
                    : 'border-white/25 bg-white/10 text-[#ece4fd]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </nav>
      </header>

      <main className="mx-auto max-w-5xl px-3 py-4 pb-16">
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

      <footer className="site-footer py-4 text-center text-xs font-medium">
        PhucLong 2.0 · Phúc Long Badminton · {TOURNAMENT.name} · {TOURNAMENT.dateLabel} {TOURNAMENT.startLabel} · Trọng tài chính {TOURNAMENT.referee}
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
