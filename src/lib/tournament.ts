// Dinh nghia giai dau + logic thuan (khong phu thuoc database).
// Giai Noi Bo Phuc Long Badminton lan 2 nam 2026 — the thuc Cuoc Dua 80 Diem.

export type Position = 'A' | 'B1' | 'B2' | 'Nu';
export const POSITIONS: Position[] = ['A', 'B1', 'B2', 'Nu'];
export const POSITION_LABEL: Record<Position, string> = {
  A: 'A',
  B1: 'B1',
  B2: 'B2',
  Nu: 'Nữ',
};

// Action doi boc tham can ma PIN quan tri: chi "Boc lai 1 luot"
// (redrawDraw) moi lan bam deu hoi ma — cac nut boc tham khac giu
// nguyen nhu cu. PIN o bien moi truong DRAW_ADMIN_PIN phia server,
// khong co trong repo. Danh sach nay dung chung cho server (chan).
export const DRAW_ADMIN_ACTIONS: string[] = ['redrawDraw', 'resetDraw', 'swapPlayers'];

export const TOURNAMENT = {
  name: 'Giải nội bộ Phúc Long Badminton lần 2 năm 2026',
  format: 'Cuộc Đua 80 Điểm',
  dateLabel: 'Thứ bảy, 05/12/2026',
  openingLabel: '7h30',
  startLabel: '8h00',
  // ISO co mui gio +07:00
  startISO: '2026-12-05T08:00:00+07:00',
  referee: 'Nam Kenny',
  teams: 5,
  playersPerTeam: 4,
  totalPlayers: 20,
  branches: 2,
  pairings: 8,
  matchesPerPairing: 4,
  totalMatches: 32,
  courts: 2,
  matchRefMinutes: 15,
  breakMinutes: 5,
  breakBeforeDeciderMinutes: 10,
  expectedFinish: '~15:20',
};

export const CLUB = {
  name: 'Phúc Long Badminton',
  since: 'Since 2025',
  system: 'Hệ thống sân cầu Phúc Long Badminton',
  youtube: 'https://www.youtube.com/@Phuclong.badminton',
  branches: [
    '35/76 An Dương, Tây Hồ, Hà Nội',
    '39/76 An Dương, Tây Hồ, Hà Nội',
    '27 Lê Văn Lương, Thanh Xuân, Hà Nội',
    '6 Lê Văn Thiêm, Thanh Xuân, Hà Nội',
    '460 Trần Quý Cáp, Đống Đa, Hà Nội',
  ],
};

// 20 VDV goc (seed). Nu giu doi 1..5 tu dau (doi truong); nam chua xep doi.
export const SEED_PLAYERS: { name: string; position: Position; teamId: number | null }[] = [
  { name: 'Khánh Toàn', position: 'A', teamId: null },
  { name: 'Hòa Giang', position: 'A', teamId: null },
  { name: 'Đức Chính', position: 'A', teamId: null },
  { name: 'Minh Anh', position: 'A', teamId: null },
  { name: 'Quang Khánh', position: 'A', teamId: null },
  { name: 'Hoài Sơn', position: 'B1', teamId: null },
  { name: 'Duy Bubadu', position: 'B1', teamId: null },
  { name: 'Minh Tâm', position: 'B1', teamId: null },
  { name: 'Tuấn Nam', position: 'B1', teamId: null },
  { name: 'Đạt Nguyễn', position: 'B1', teamId: null },
  { name: 'Phi Anh', position: 'B2', teamId: null },
  { name: 'Xuân Phúc', position: 'B2', teamId: null },
  { name: 'Hoàng Long', position: 'B2', teamId: null },
  { name: 'Thanh Tùng', position: 'B2', teamId: null },
  { name: 'Tô Năng', position: 'B2', teamId: null },
  { name: 'Phương Mai', position: 'Nu', teamId: 1 },
  { name: 'Khánh Ly', position: 'Nu', teamId: 2 },
  { name: 'Thu Huyền', position: 'Nu', teamId: 3 },
  { name: 'Ngọc Trâm', position: 'Nu', teamId: 4 },
  { name: 'Thanh Huyền', position: 'Nu', teamId: 5 },
];

// --- Cap dau ---
// Nhanh 1: 3 doi vong tron (3 cap). Nhanh 2: 2 doi (1 cap).
// Play-off: hang 3 nhanh 1 vs hang 2 nhanh 2, thang lay suat ban ket thu 4.
// BK-01: nhat nhanh 1 vs thang PO-01. BK-02: nhi nhanh 1 vs nhat nhanh 2.
// CK-01: thang BK-01 vs thang BK-02.
export type PairingStage = 'branch' | 'playoff' | 'semi' | 'final';
export interface PairingDef {
  id: string;
  stage: PairingStage;
  branch: 'N1' | 'N2' | null;
  label: string;
  slotA: string;
  slotB: string;
}
export const PAIRING_DEFS: PairingDef[] = [
  { id: 'N1-01', stage: 'branch', branch: 'N1', label: 'Nhánh 1 · Lượt 1', slotA: 'N1T1', slotB: 'N1T2' },
  { id: 'N1-02', stage: 'branch', branch: 'N1', label: 'Nhánh 1 · Lượt 2', slotA: 'N1T1', slotB: 'N1T3' },
  { id: 'N1-03', stage: 'branch', branch: 'N1', label: 'Nhánh 1 · Lượt 3', slotA: 'N1T2', slotB: 'N1T3' },
  { id: 'N2-01', stage: 'branch', branch: 'N2', label: 'Nhánh 2 · Lượt 1', slotA: 'N2T1', slotB: 'N2T2' },
  { id: 'PO-01', stage: 'playoff', branch: null, label: 'Play-off', slotA: 'N1#3', slotB: 'N2#2' },
  { id: 'BK-01', stage: 'semi', branch: null, label: 'Bán kết 1', slotA: 'N1#1', slotB: 'PO-01W' },
  { id: 'BK-02', stage: 'semi', branch: null, label: 'Bán kết 2', slotA: 'N1#2', slotB: 'N2#1' },
  { id: 'CK-01', stage: 'final', branch: null, label: 'Chung kết', slotA: 'BK-01W', slotB: 'BK-02W' },
];
export const PAIRING_ORDER = PAIRING_DEFS.map((d) => d.id);
export const STAGE_LABEL: Record<PairingStage, string> = {
  branch: 'Vòng nhánh',
  playoff: 'Play-off',
  semi: 'Bán kết',
  final: 'Chung kết',
};

// Tran trong cap: cap doi ghep theo vi tri — ca 2 ben deu dung cung cap.
// 1: (B1+B2), 2: (A+Nu), 3: (B1+Nu), 4: (A+B2) (Dua 80).
export interface MatchDef {
  no: number;
  pair: [Position, Position];
  label: string;
  decider: boolean;
}
export const MATCH_DEFS: MatchDef[] = [
  { no: 1, pair: ['B1', 'B2'], label: 'Trận 1 · B1 + B2', decider: false },
  { no: 2, pair: ['A', 'Nu'], label: 'Trận 2 · A + Nữ', decider: false },
  { no: 3, pair: ['B1', 'Nu'], label: 'Trận 3 · B1 + Nữ', decider: false },
  { no: 4, pair: ['A', 'B2'], label: 'Trận 4 · A + B2 (Đua 80)', decider: true },
];

// Nhan NOI DUNG tran dau (loai doi + vi tri), suy tu cap doi cua tran —
// hien canh moi tran trong lich thi dau thay vi chi "Tran 1/2/3/4":
// 1 (B1+B2) = "Đôi Nam B1 + B2"; 2 (A+Nữ) = "Đôi Nam Nữ A + Nữ";
// 3 (B1+Nữ) = "Đôi Nam Nữ B1 + Nữ"; 4 (A+B2) = "Đôi Nam A + B2".
export function matchContentLabel(matchNo: number): string {
  const def = MATCH_DEFS.find((d) => d.no === matchNo);
  if (!def) return '';
  const [p1, p2] = def.pair;
  if (p1 === 'Nu' || p2 === 'Nu') {
    const other = p1 === 'Nu' ? p2 : p1;
    return `Đôi Nam Nữ ${POSITION_LABEL[other]} + Nữ`;
  }
  return `Đôi Nam ${POSITION_LABEL[p1]} + ${POSITION_LABEL[p2]}`;
}

// Danh sach lich thi dau PHANG theo dung thu tu thi dau: toan bo 32 tran
// xep theo gio bat dau du kien tang dan (cung gio thi San 1 truoc San 2,
// roi den so tran). Lich chi SAN SANG sau khi boc tham xong 15/15 VA da
// chia nhanh (3 doi Nhanh 1, 2 doi Nhanh 2) — truoc do tab Lich thi dau
// chi bao trang thai, khong hien lich voi doi chua xac dinh.
export interface FlatScheduleItem {
  p: PairingState;
  m: MatchState;
}
export function buildFlatSchedule(state: FullState): {
  ready: boolean;
  drawnCount: number;
  items: FlatScheduleItem[];
} {
  const c = state.draw_status.counts;
  const drawnCount = (c.A ?? 0) + (c.B1 ?? 0) + (c.B2 ?? 0);
  const n1 = state.teams.filter((t) => t.branch === 'N1').length;
  const n2 = state.teams.filter((t) => t.branch === 'N2').length;
  const ready = state.draw_status.done && n1 === 3 && n2 === 2;
  if (!ready) return { ready, drawnCount, items: [] };
  const items: FlatScheduleItem[] = [];
  for (const p of state.pairings) {
    for (const m of p.matches) items.push({ p, m });
  }
  items.sort((a, b) => {
    const sa = a.m.projected_start ?? '9999';
    const sb = b.m.projected_start ?? '9999';
    if (sa !== sb) return sa < sb ? -1 : 1;
    if (a.m.court !== b.m.court) return a.m.court - b.m.court;
    return a.m.match_no - b.m.match_no;
  });
  return { ready, drawnCount, items };
}

// --- Luat tinh diem ---
// Moi tran (ke ca tran 4) danh nhu vong loai: cham 21 diem RIENG cua tran
// do la thang tran, khong can cach 2. Tran 4 khong ket thuc o 80 tong.
// Neu ca 2 ben deu >= moc thang (chi xay ra khi nhap tay sai, vi bam +1
// dung ngay khi 1 ben cham moc) thi ben co diem cao hon thang; bang nhau
// thi chua phan thang.
//
// NGOAI LE TRAN 4 — TONG HOA THI DAU TOI 25: khi 1 ben cham 21 diem
// rieng o tran 4 ma TONG DIEM 2 ben dang BANG NHAU (vi du 77–77, 71–71,
// 79–79 — bat ky tong hoa nao, khong rieng 77–77) va chua ben nao cham
// 80 tong truoc, tran 4 KHONG ket thuc o 21 ma dau tiep toi cham 25
// diem rieng de phan thang bai, van khong can cach 2 (25–24 la thang).
// Moc 25 chi kich hoat trong truong hop tong hoa nay; moi truong hop
// khac tran 4 van dung o 21.
//
// Trang thai mo rong PHAI DUOC GHI LAI (cot extended_25 cua tran):
// thoi diem kich hoat phu thuoc lich su — chi biet chac tong co hoa
// dung luc 1 ben cham 21 hay khong ngay tai thoi diem do. Doan tu diem
// so hien tai la sai: vi du A khoa 80 truoc (17-0), B cham 21 voi tong
// 80–76 — tong chua tung hoa, khong mo rong — nhung cong thuc doan tu
// diem so lai nham thanh mo rong. Vi vay server ghi co extended_25
// dung luc phat hien tong hoa o 21, va moi noi doc co nay (khong doan).
export function match4WouldExtend(carriedA: number, carriedB: number, ownA: number, ownB: number): boolean {
  // Chi xet dung thoi diem 1 ben VUA cham 21 diem rieng: ben kia phai
  // dang o DUNG muc de tong hoa — ownT = 21 + goc dan - goc thua, va
  // 0 <= ownT <= 20 (ben thua luc do chua the o 21, vi ben dan cham 21
  // TRUOC), tong luc do < 80 (da co ben cham 80 truoc thi khoa 80 giu).
  // Diem hien tai 21-21 KHONG kich hoat: tong hien tai hoa khong co
  // nghia la tong hoa dung luc cham 21 (vd. goc 0/0, nhap 21-21 thi tong
  // 21-21 nhung luc ben dau cham 21 ben kia chi o <= 20, tong lech).
  const cases: { carriedL: number; carriedT: number; leaderOwn: number; trailerOwn: number }[] = [
    { carriedL: carriedA, carriedT: carriedB, leaderOwn: ownA, trailerOwn: ownB },
    { carriedL: carriedB, carriedT: carriedA, leaderOwn: ownB, trailerOwn: ownA },
  ];
  for (const c of cases) {
    if (c.leaderOwn !== 21) continue;
    if (c.carriedL + 21 >= 80) continue;
    const trailerOwnAt21 = 21 + c.carriedL - c.carriedT;
    if (trailerOwnAt21 < 0 || trailerOwnAt21 > 20) continue;
    if (c.trailerOwn === trailerOwnAt21) return true;
  }
  return false;
}

// Nhap tay 1 lan diem CUOI tran 4: khong biet thu tu ghi diem, chi biet
// diem cuoi — nen khong the dung match4WouldExtend (chi dung luc 1 ben
// VUA cham 21). CHI DUNG khi diem nhap CHUNG TO tran da vuot qua 21
// (diem rieng vuot 21, hoac ca 2 ben deu o 21): luc do mo rong chac chan
// da kich hoat neu ton tai lich su hop le ma tong HOA dung luc 1 ben
// cham 21. Khong dung cho diem ket thuc dung o 21 (vd. 21-19): trong
// tai dang bao tran da dung o 21, khong duoc suy dien mo rong tu mot
// lich su "co the" khac.
// cham 21 TRUOC, voi diem rieng cua ben kia luc do = 21 + goc(L) -
// goc(T) nam trong [0, 20] (ben kia chua cham 21 truoc), khong vuot
// diem rieng cuoi cua ben kia (diem chi tang), ben L phai thuc su cham
// 21 (diem cuoi cua L >= 21 — vd. goc 63-49, nhap 25-10: ben B chi o
// 10 cuoi, khong the tung cham 21, nen khong co luc hoa), va goc(L) +
// 21 < 80 (chua ben nao khoa 80 truoc). Dung cho nhap tay; duong bam
// +1 van dung match4WouldExtend (biet chinh xac thu tu).
export function match4ExtensionPossible(carriedA: number, carriedB: number, ownA: number, ownB: number): boolean {
  const cases: { carriedL: number; carriedT: number; leaderOwn: number; trailerOwn: number }[] = [
    { carriedL: carriedA, carriedT: carriedB, leaderOwn: ownA, trailerOwn: ownB },
    { carriedL: carriedB, carriedT: carriedA, leaderOwn: ownB, trailerOwn: ownA },
  ];
  for (const c of cases) {
    if (c.leaderOwn < 21) continue;
    if (c.carriedL + 21 >= 80) continue;
    const trailerOwnAt21 = 21 + c.carriedL - c.carriedT;
    if (trailerOwnAt21 < 0 || trailerOwnAt21 > 20) continue;
    if (c.trailerOwn < trailerOwnAt21) continue;
    return true;
  }
  return false;
}

export function isMatchWon(
  matchNo: number,
  scoreA: number,
  scoreB: number,
  extended25: boolean = false,
): 'a' | 'b' | null {
  const target = matchNo === 4 && extended25 ? 25 : 21;
  if (scoreA >= target && scoreB >= target) return scoreA > scoreB ? 'a' : scoreB > scoreA ? 'b' : null;
  if (scoreA >= target) return 'a';
  if (scoreB >= target) return 'b';
  return null;
}

// Nhap tay tran 4 chap nhan ca 2 cach: tong diem (lon, da gom diem goc)
// hoac diem rieng tran 4 (nho). Chi hieu la tong khi CA 2 so deu > 21
// (diem rieng hop le khong vuot 21 — tru khi dang mo rong toi 25, luc
// do diem rieng toi da 25) va deu >= diem goc; nguoc lai hieu la diem
// rieng. Dung chung cho server va client de ca 2 hieu giong nhau.
export function match4OwnFromInput(
  totalA: number,
  totalB: number,
  carriedA: number,
  carriedB: number,
): { ownA: number; ownB: number } {
  if (totalA > 21 && totalB > 21 && totalA >= carriedA && totalB >= carriedB) {
    return { ownA: totalA - carriedA, ownB: totalB - carriedB };
  }
  return { ownA: totalA, ownB: totalB };
}

// Doi thang cap theo tong diem khi co doi cham 80: doi co tong cao hon
// thang; neu ca 2 deu >= 80 ma bang tong thi tra null (can lich su diem
// de biet ai cham 80 truoc — truong hop nay duoc giu lai tu lan ghi truoc).
export function tieWinnerByTotal(totalA: number, totalB: number): 'a' | 'b' | null {
  if (totalA >= 80 && totalA > totalB) return 'a';
  if (totalB >= 80 && totalB > totalA) return 'b';
  return null;
}

// Doi thang cap khi tran 4 ket thuc ma chua doi nao cham 80 tong: doi co
// tong cao hon thang. Bang tong thi khong con xay ra voi tran 4 danh that
// (tong hoa o 21 thi tran 4 dau tiep toi 25) — chi con dung cho du lieu
// cu / chot tay truoc khi co luat 25 diem: luc do doi thang tran 4 thang.
export function tieWinnerByHigherTotal(totalA: number, totalB: number, matchWinner: 'a' | 'b' | null): 'a' | 'b' | null {
  if (totalA > totalB) return 'a';
  if (totalB > totalA) return 'b';
  return matchWinner;
}

// --- Giai thuong / vinh danh ---
// Doi thua trong 1 cap = doi con lai (khong phai doi thang). Chi tinh khi
// cap da co doi thang.
export interface PrizeWinner {
  teamId: number;
  teamName: string;
}
export interface Prizes {
  champion: PrizeWinner | null; // Vo dich — thang CK-01
  runnerUp: PrizeWinner | null; // Nhi — thua CK-01
  // Ba — 1 doi duy nhat: trong 2 doi thua ban ket, doi nao co TONG DIEM
  // cao hon trong tran ban ket cua minh thi duoc Ba. Chi chot khi CA 2
  // ban ket da xong; neu chi 1 ban ket xong thi chua chot Ba (de tranh
  // gan nham doi thua ban ket do sang nhan "ban ket 1").
  third: PrizeWinner | null;
  // Khuyen khich — 2 doi: doi thua ban ket con lai + doi thua PO-01.
  consolation: PrizeWinner[];
  anyDecided: boolean; // Da co it nhat 1 giai duoc xac dinh
  allDecided: boolean; // Giai da ket thuc (da co vo dich)
}
function isDecided(p: PairingState | undefined): p is PairingState {
  // Chi tinh giai khi cap that su da danh xong: tran 4 ket thuc VA co doi
  // thang. Rieng dieu kien tran 4 la quan trong — trong tai co the chot
  // tay doi thang (setPairingWinner) cho cap chua danh; neu chi dua vao
  // winner_team_id thi muc Vinh danh se hien giai cho cap chua danh xong
  // (ke ca "Giai dau da ket thuc" khi chung ket chua danh).
  if (!p || p.winner_team_id == null) return false;
  return p.matches.find((m) => m.match_no === 4)?.status === 'finished';
}
function loserOf(p: PairingState | undefined): PrizeWinner | null {
  if (!isDecided(p)) return null;
  if (p.winner_team_id === p.team_a_id) {
    return p.team_b_id != null ? { teamId: p.team_b_id, teamName: p.team_b_name ?? `Đội ${p.team_b_id}` } : null;
  }
  if (p.winner_team_id === p.team_b_id) {
    return p.team_a_id != null ? { teamId: p.team_a_id, teamName: p.team_a_name ?? `Đội ${p.team_a_id}` } : null;
  }
  return null;
}
function winnerOf(p: PairingState | undefined): PrizeWinner | null {
  if (!isDecided(p)) return null;
  if (p.winner_team_id === p.team_a_id) return { teamId: p.team_a_id!, teamName: p.team_a_name ?? `Đội ${p.team_a_id}` };
  if (p.winner_team_id === p.team_b_id) return { teamId: p.team_b_id!, teamName: p.team_b_name ?? `Đội ${p.team_b_id}` };
  return null;
}
// Tong diem cua 1 doi trong 1 cap = diem tran 4 dang TONG (score_a/
// score_b cua tran 4: da gom diem mang sang tu tran 1-3 + diem rieng
// tran 4). Tra null neu cap chua xong hoac doi khong co trong cap.
function totalOf(p: PairingState | undefined, teamId: number | null): number | null {
  if (!isDecided(p) || teamId == null) return null;
  const m4 = p.matches.find((m) => m.match_no === 4);
  if (!m4 || m4.score_a == null || m4.score_b == null) return null;
  if (teamId === p.team_a_id) return m4.score_a;
  if (teamId === p.team_b_id) return m4.score_b;
  return null;
}
export function computePrizes(state: FullState): Prizes {
  const byId = new Map(state.pairings.map((p) => [p.id, p]));
  const ck = byId.get('CK-01');
  const bk1 = byId.get('BK-01');
  const bk2 = byId.get('BK-02');
  const po = byId.get('PO-01');
  const champion = winnerOf(ck);
  const runnerUp = loserOf(ck);
  // Giai Ba: so 2 doi thua ban ket, CHI TINH O VONG BAN KET (khong dung
  // diem luy ke): (1) TONG DIEM trong tran ban ket cua minh — cao hon
  // duoc Ba, thap hon xuong Khuyen khich. (2) Bang tong thi xet HIEU SO
  // PHU = hieu so trong tran ban ket do (tong ghi - tong thua cua doi thua
  // so voi doi thang ban ket), hieu so tot hon duoc Ba. (3) Van bang thi
  // doi thua BK-01 duoc Ba (deterministic — tranh truong hop khong co doi
  // nao duoc Ba). Khong dung luy ke vi khong cong bang: Nhanh 1 co 3 doi
  // (moi doi danh 2 luot) con Nhanh 2 chi 2 doi (moi doi danh 1 luot),
  // va chi 1 trong 2 doi thua ban ket danh play-off. Chi chot Ba khi ca
  // 2 ban ket da xong.
  const lose1 = loserOf(bk1);
  const lose2 = loserOf(bk2);
  let third: PrizeWinner | null = null;
  let semiConsolation: PrizeWinner | null = null;
  if (lose1 && lose2) {
    const t1 = totalOf(bk1, lose1.teamId) ?? 0;
    const t2 = totalOf(bk2, lose2.teamId) ?? 0;
    let first = lose1;
    let second = lose2;
    if (t2 > t1) {
      first = lose2;
      second = lose1;
    } else if (t2 === t1) {
      const d1 = t1 - (totalOf(bk1, bk1!.winner_team_id) ?? 0);
      const d2 = t2 - (totalOf(bk2, bk2!.winner_team_id) ?? 0);
      if (d2 > d1) {
        first = lose2;
        second = lose1;
      }
    }
    third = first;
    semiConsolation = second;
  }
  const consolation: PrizeWinner[] = [];
  if (semiConsolation) consolation.push(semiConsolation);
  const poLoser = loserOf(po);
  if (poLoser) consolation.push(poLoser);
  const anyDecided = champion != null || runnerUp != null || third != null || consolation.length > 0;
  return { champion, runnerUp, third, consolation, anyDecided, allDecided: champion != null };
}

// Ghi chu ly do Giai Ba (chi co khi ca 2 ban ket da xong va da chot
// duoc doi Ba): tong diem ban ket + hieu so cua doi duoc Ba trong tran
// ban ket cua minh + ma tran. Dung de hien 1 dong ngan duoi the luot
// ban ket do trong tab Live Score & Nhap diem — KHONG hien trong muc
// Vinh danh (giu buc vinh danh sach, chi ten doi + thanh vien).
export function thirdPlaceNote(state: FullState): { pairingId: string; text: string } | null {
  const prizes = computePrizes(state);
  if (!prizes.third) return null;
  for (const tid of ['BK-01', 'BK-02']) {
    const p = state.pairings.find((x) => x.id === tid);
    if (!p) continue;
    const loserId = p.winner_team_id === p.team_a_id ? p.team_b_id : p.team_a_id;
    if (loserId !== prizes.third.teamId) continue;
    const m4 = p.matches.find((m) => m.match_no === 4);
    if (!m4 || m4.score_a == null || m4.score_b == null) continue;
    const total = loserId === p.team_a_id ? m4.score_a : m4.score_b;
    const winTotal = loserId === p.team_a_id ? m4.score_b : m4.score_a;
    const diff = total - winTotal;
    return { pairingId: tid, text: `Tổng điểm bán kết ${total} · hiệu số ${diff > 0 ? '+' : ''}${diff} (${tid})` };
  }
  return null;
}

export function fmtClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export function fmtTimeVN(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' });
}

export function fmtDateTimeVN(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  });
}

export interface SchedInput {
  id: string;
  pairingId: string;
  matchNo: number;
  durationMs: number;
  startedAtMs: number | null;
  endedAtMs: number | null;
}
export interface SchedOutput {
  start: string;
  end: string;
  court: number;
}
// --- Lich thi dau co dinh theo lich nhanh thiet ke lai ---
// Lich nhanh moi (08:00-10:30): bat dau tu Luot 1 (N1-01) luc 08:00,
// moi luot danh lan luot Tran 1 (B1+B2) -> Tran 2 (A+Nu) -> Tran 3
// (B1+Nu) -> Tran 4 (A+B2). San 1 danh Nhanh 1, San 2 danh Nhanh 2;
// Nhanh 2 xong luc 09:00 thi San 2 phu danh Nhanh 1 luon (nhan Luot 3,
// dan xen voi Luot 2 o San 1 sao cho doi chung khong bao gio phai co mat
// o 2 san cung luc) — 4 o "Cho doi chung" la bat kha khang vi doi chung
// dang ban dau o san ben. Khong nghi trua: lich chay xuyen suot.
// Vong knock-out (tu 10:45): PO-01 danh tron tren San 1 (M1->M2->M3->M4),
// BK-02 danh tron tren San 2 cung gio — 2 doi BK-02 da ro sau vong nhanh
// nen danh song song voi PO duoc. BK-01 doi thang PO-01 nen chi danh sau
// khi PO xong (12:45); CK 14:10-15:20. Moi tran trong luot cach nhau
// 30' (tran 15' + nghi 15') de VDV co nghi that: Nu la nguoi duy nhat
// danh 2 tran lien tiep (M2->M3) nen khoang nghi M2->M3 phai >= 15'.
// Lich co dinh (phut tinh tu 08:00) + san co dinh cho moi tran:
const FIXED_SCHEDULE: Record<string, { court: number; startMin: number }> = {
  'N1-01-M1': { court: 1, startMin: 0 },
  'N1-01-M2': { court: 1, startMin: 15 },
  'N1-01-M3': { court: 1, startMin: 30 },
  'N1-01-M4': { court: 1, startMin: 45 },
  'N1-02-M1': { court: 1, startMin: 60 },
  'N1-02-M2': { court: 1, startMin: 75 },
  'N1-02-M3': { court: 1, startMin: 90 },
  'N1-02-M4': { court: 1, startMin: 120 },
  'N1-03-M1': { court: 2, startMin: 75 },
  'N1-03-M2': { court: 2, startMin: 105 },
  'N1-03-M3': { court: 2, startMin: 120 },
  'N1-03-M4': { court: 2, startMin: 135 },
  'N2-01-M1': { court: 2, startMin: 0 },
  'N2-01-M2': { court: 2, startMin: 15 },
  'N2-01-M3': { court: 2, startMin: 30 },
  'N2-01-M4': { court: 2, startMin: 45 },
  'PO-01-M1': { court: 1, startMin: 165 },
  'PO-01-M2': { court: 1, startMin: 195 },
  'PO-01-M3': { court: 1, startMin: 225 },
  'PO-01-M4': { court: 1, startMin: 255 },
  'BK-01-M1': { court: 1, startMin: 285 },
  'BK-01-M2': { court: 2, startMin: 285 },
  'BK-01-M3': { court: 1, startMin: 315 },
  'BK-01-M4': { court: 1, startMin: 340 },
  'BK-02-M1': { court: 2, startMin: 165 },
  'BK-02-M2': { court: 2, startMin: 195 },
  'BK-02-M3': { court: 2, startMin: 225 },
  'BK-02-M4': { court: 2, startMin: 255 },
  'CK-01-M1': { court: 1, startMin: 370 },
  'CK-01-M2': { court: 2, startMin: 370 },
  'CK-01-M3': { court: 1, startMin: 400 },
  'CK-01-M4': { court: 1, startMin: 425 },
};
// San cua tran theo lich co dinh (dung chung cho seed DB + hien thi):
// san mac dinh (M1 -> 1, M2 -> 2, con lai -> 1) chi dung khi tran chua co
// trong lich co dinh.
export function courtForMatch(id: string, matchNo: number): number {
  return FIXED_SCHEDULE[id]?.court ?? (matchNo === 1 ? 1 : matchNo === 2 ? 2 : 1);
}
// Moc san giai doan (phut tu 08:00): giai doan sau khong bat dau som hon
// moc nay ke ca khi giai doan truoc ket thuc som — giu khoang nghi toi
// thieu cho doi vao vong sau (thang PO nghi 15' truoc BK-01, 2 doi vao
// chung ket nghi 15' sau ban ket; doi vua xong luot cuoi vong nhanh
// nghi 15' truoc PO; BK-02 danh song song voi PO tu 10:45 nen moc
// "semi" 285 chi khoa BK-01, khong khoa BK-02).
const STAGE_FLOOR_MIN: Record<PairingStage, number> = {
  branch: 0,
  playoff: 165,
  semi: 285,
  final: 370,
};

export function computeSlotSchedule(inputs: SchedInput[], nowMs: number = Date.now()): Map<string, SchedOutput> {
  const out = new Map<string, SchedOutput>();
  // Chi nhan gio that trong ngay thi dau (05/12/2026): gio bat dau/ket thuc
  // con sot tu luc thu truoc ngay thi dau khong duoc keo lich lech ngay.
  const dayStartMs = new Date(`${TOURNAMENT.startISO.slice(0, 10)}T00:00:00+07:00`).getTime();
  const dayEndMs = dayStartMs + 24 * 60 * 60 * 1000;
  const inDay = (t: number | null): number | null => (t != null && t >= dayStartMs && t < dayEndMs ? t : null);
  const base = new Date(TOURNAMENT.startISO).getTime();
  const norm = inputs.map((m) => ({ ...m, startedAtMs: inDay(m.startedAtMs), endedAtMs: inDay(m.endedAtMs) }));
  const stageOf = (pairingId: string): PairingStage =>
    PAIRING_DEFS.find((d) => d.id === pairingId)?.stage ?? 'branch';

  // Gom cac tran thanh slot theo gio du kien (cac tran cung gio = 1 slot).
  const slots = new Map<number, SchedInput[]>();
  for (const m of norm) {
    const fx = FIXED_SCHEDULE[m.id] ?? { court: m.matchNo === 2 ? 2 : 1, startMin: 0 };
    if (!slots.has(fx.startMin)) slots.set(fx.startMin, []);
    slots.get(fx.startMin)!.push(m);
  }
  const ordered = [...slots.entries()].sort((a, b) => a[0] - b[0]);
  let prevNominalEnd = base; // ket thuc du kien cua slot truoc (+15')
  let prevEnd = base; // ket thuc that/du kien cua slot truoc
  let prevStage: PairingStage | null = null;
  for (const [startMin, matches] of ordered) {
    const nominal = base + startMin * 60 * 1000;
    const stage = stageOf(matches[0].pairingId);
    // Khoang nghi du kien giua 2 slot (tinh tu ket thuc du kien slot truoc):
    // slot sau bat dau som nhat = ket thuc that slot truoc + khoang nghi nay.
    const gap = nominal - prevNominalEnd;
    const earliest = prevEnd + gap;
    const isFirstOfStage = stage !== prevStage;
    const floor = base + STAGE_FLOOR_MIN[stage] * 60 * 1000;
    const realStarts = matches.map((m) => m.startedAtMs).filter((x): x is number => x != null);
    // Gio that: tran dau tien bat dau la moc chuan — gio that (som hay muon)
    // thay gio du kien; tran nhanh keo lich som lai, tran cham day lich lui.
    const slotStart = realStarts.length > 0 ? Math.min(...realStarts) : isFirstOfStage ? Math.max(earliest, floor) : earliest;
    let slotEnd = slotStart;
    for (const m of matches) {
      const fx = FIXED_SCHEDULE[m.id] ?? { court: m.matchNo === 2 ? 2 : 1, startMin: 0 };
      const start = m.startedAtMs ?? slotStart;
      let end = m.endedAtMs ?? start + m.durationMs;
      // Tran dang danh ma da qua 15' tham chieu: gio ket thuc du kien khong
      // duoc nam trong qua khu — day toi "bay gio" de cac tran sau doi theo
      // gio that, khong hien gio du kien da qua.
      if (m.startedAtMs != null && m.endedAtMs == null) {
        end = Math.max(end, nowMs);
      }
      out.set(m.id, { start: new Date(start).toISOString(), end: new Date(end).toISOString(), court: fx.court });
      slotEnd = Math.max(slotEnd, end);
    }
    prevNominalEnd = nominal + 15 * 60 * 1000;
    prevEnd = slotEnd;
    prevStage = stage;
  }
  return out;
}

// --- Nguoi giao cau hien tai (luat giao cau doi, BWF Law 11) ---
// Mo phong tu ket qua tung xu + lich su rally ('A'/'B' = ben nao thang
// rally, theo thu tu ghi diem): ben thang rally tren cu giao cua minh thi
// doi o phai/trai; ben nhan thang rally thi lay quyen giao (khong doi o).
// Nguoi giao dung o phai khi diem cua ben minh chan, o trai khi le.
export function computeServer(
  toss: TossData | null,
  teamAId: number | null,
  teamBId: number | null,
  history: ('A' | 'B')[],
  pairA: [string | null, string | null],
  pairB: [string | null, string | null],
  scoreA: number,
  scoreB: number,
): string | null {
  if (!toss || teamAId == null || teamBId == null) return null;
  const pairs: Record<'A' | 'B', [string | null, string | null]> = { A: pairA, B: pairB };
  const serveSide: 'A' | 'B' = toss.serveTeam === teamAId ? 'A' : toss.serveTeam === teamBId ? 'B' : 'A';
  const recvSide: 'A' | 'B' = serveSide === 'A' ? 'B' : 'A';
  const partnerOf = (pair: [string | null, string | null], name: string): string | null =>
    pair[0] === name ? pair[1] : pair[0];
  // Vi tri phai/trai ban dau: ben phat: [firstServer, doi tac]; ben nhan:
  // [firstReceiver, doi tac].
  const pos: Record<'A' | 'B', [string | null, string | null]> = {
    [serveSide]: [toss.firstServer, partnerOf(pairs[serveSide], toss.firstServer)],
    [recvSide]: [toss.firstReceiver, partnerOf(pairs[recvSide], toss.firstReceiver)],
  } as Record<'A' | 'B', [string | null, string | null]>;
  let serving: 'A' | 'B' = serveSide;
  for (const w of history) {
    if (w === serving) {
      // Ben giao thang rally: doi o phai/trai trong doi.
      const p = pos[serving];
      pos[serving] = [p[1], p[0]];
    } else {
      // Ben nhan thang rally: lay quyen giao, khong doi o.
      serving = w;
    }
  }
  const sc = serving === 'A' ? scoreA : scoreB;
  const cur = pos[serving];
  return sc % 2 === 0 ? cur[0] : cur[1];
}

// --- Kieu du lieu tra ve cho client ---
export interface Player {
  id: number;
  name: string;
  position: Position;
  is_official: boolean;
  team_id: number | null;
}
export interface Team {
  id: number;
  name: string;
  branch: 'N1' | 'N2' | null;
  members: Player[];
}
// Ket qua tung xu (tung xu that ngoai san, ghi ket qua vao web):
// doi thang tung xu chon "phat cau truoc" hoac "chon san"; doi thua lay
// phan con lai; nguoi giao/nhan dau tien duoc chon o buoc 3-4.
export interface TossData {
  winnerTeam: number; // id doi thang tung xu
  choice: 'serve' | 'court'; // doi thang chon phat cau truoc hay chon san
  serveTeam: number; // id doi phat cau dau tien
  firstServer: string; // ten nguoi giao cau dau tien
  firstReceiver: string; // ten nguoi nhan cau dau tien
}

export interface MatchState {
  id: string;
  pairing_id: string;
  match_no: number;
  court: number;
  // Diem hien thi (tran 4 = tong diem: goc + rieng tran 4).
  score_a: number | null;
  score_b: number | null;
  // Diem rieng cua tran (tran 4: diem danh trong tran 4, cham 21 la thang
  // tran; tran 1-3 bang diem hien thi).
  own_a: number | null;
  own_b: number | null;
  carried_a: number;
  carried_b: number;
  // Tran 4 dang mo rong toi 25 (tong hoa dung luc 1 ben cham 21). Co nay
  // do server ghi dung luc phat hien; UI doc co, khong tu doan.
  extended_25: boolean;
  status: 'scheduled' | 'live' | 'finished';
  started_at: string | null;
  ended_at: string | null;
  duration_seconds: number | null;
  projected_start: string | null;
  projected_end: string | null;
  // Cap doi moi ben ("Ten + Ten"), null khi doi chua xep du.
  pair_a: string | null;
  pair_b: string | null;
  // Tung xu + nguoi giao cau hien tai (theo luat giao cau doi, Law 11).
  toss: TossData | null;
  server_name: string | null;
}
export interface PairingState {
  id: string;
  stage: PairingStage;
  branch: 'N1' | 'N2' | null;
  label: string;
  team_a_id: number | null;
  team_b_id: number | null;
  team_a_name: string | null;
  team_b_name: string | null;
  winner_team_id: number | null;
  winner_manual: boolean; // true = trong tai chot tay (hien nut "Xoa doi thang da dat")
  matches: MatchState[];
}
export interface DrawEvent {
  id: number;
  round: Position;
  turn: number;
  team_id: number;
  player_id: number;
  player_name: string;
  woman_name: string;
  created_at: string;
}
export interface StandingRow {
  team_id: number;
  team_name: string;
  branch: 'N1' | 'N2';
  played: number;
  won: number;
  lost: number;
  points_for: number;
  points_against: number;
  diff: number;
}
// Bang tong toan giai (moi cap da danh, ke ca PO/BK/CK): xep theo DIEM
// (+1 thang luot / -1 thua luot) roi tong diem ghi — giong bang nhanh.
export interface OverallRow {
  team_id: number;
  team_name: string;
  played: number;
  won: number;
  lost: number;
  points_for: number;
  points_against: number;
  diff: number;
}
export interface DrawStatus {
  round: Position | null;
  turn: number;
  done: boolean;
  blocked_reason: string | null;
  counts: Record<Position, number>;
}
export interface FullState {
  meta: { referee: string; start_iso: string; date_label: string };
  players: Player[];
  teams: Team[];
  pairings: PairingState[];
  draw_events: DrawEvent[];
  standings: StandingRow[];
  overall_standings: OverallRow[];
  flags: { branch_locked: boolean; redraw_used: boolean };
  draw_status: DrawStatus;
  db_mode: 'postgres' | 'memory';
}
