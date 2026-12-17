// YB-Mail — 두 Google 계정(학교·개인)을 한 화면에서 쓰는 메일 앱
import './style.css';
import { getTheme, setTheme, isDark } from './theme.js';
import * as auth from './auth.js';
import * as gm from './gmail.js';
import * as people from './people.js';
import * as cache from './cache.js';
import * as srch from './search.js';
import * as ai from './ai.js';
import { setupEditor, extractInline, toolbarHtml, paletteHtml, format, activeEditor, sanitize } from './editor.js';
import { buildRaw, parseAddrList, validEmail, escHtml, textToHtml, htmlToText, b64ToBytes } from './mime.js';
import { ACCOUNT_COLORS, PEOPLE_SCOPES } from './config.js';

const VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';
const PARAMS = new URLSearchParams(location.search);
const DEMO = PARAMS.has('demo');
const CPWIN = PARAMS.get('cpwin'); // 별도 창에서 메일 쓰기
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = escHtml;
const PFX = DEMO ? 'ybm-demo-' : 'ybm-';
const DESK = window.ybDesktop || null; // YB-Mail.exe(데스크톱 프로그램) 안에서 실행 중
const pref = {
  get: (k, d) => { try { const v = localStorage.getItem(PFX + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(PFX + k, JSON.stringify(v)); } catch { /* 무시 */ } },
};

/* 왼쪽 편지함 아이콘: 선 굵기 1.75 단색 선 아이콘 (글자색을 따라감 → 다크 모드·선택 색 자동) */
const svgI = (d, extra = '') => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/>${extra}</svg>`;
const ICONS = {
  INBOX: svgI('M3 13.5h4.5l1.5 2.5h6l1.5-2.5H21M5.2 5.6 3 13.5V18a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4.5l-2.2-7.9A2 2 0 0 0 16.9 4H7.1a2 2 0 0 0-1.9 1.6Z'),
  UNIFIED: svgI('M3 14.5h4.2l1.4 2.3h6.8l1.4-2.3H21M5 7.8 3 14.5V18a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3.5l-2-6.7M6.5 4h11'),
  STARRED: svgI('m12 3.5 2.6 5.3 5.9.9-4.25 4.1 1 5.85L12 16.9l-5.25 2.75 1-5.85L3.5 9.7l5.9-.9Z'),
  DRAFT: svgI('M13 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M18.4 3.6a2 2 0 0 1 2.9 2.9L12.5 15.3l-3.8.9.9-3.8Z'),
  SENT: svgI('M21 3 10.5 13.5M21 3l-6.5 18-4-7.5L3 9.5Z'),
  ALL: svgI('M4 8.5V18a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8.5M10 12.5h4', '<rect x="2.75" y="4" width="18.5" height="4.5" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.75"/>'),
  SPAM: svgI('M12 3 4 6v5.5c0 4.6 3.4 8.4 8 9.5 4.6-1.1 8-4.9 8-9.5V6Zm0 5.5v4m0 3.2v.1'),
  TRASH: svgI('M3.5 6.5h17M9 6.5V4.8A1.3 1.3 0 0 1 10.3 3.5h3.4A1.3 1.3 0 0 1 15 4.8v1.7m3.5 0-.8 12.1A2 2 0 0 1 15.7 20.5H8.3a2 2 0 0 1-2-1.9L5.5 6.5m4.5 4.5v5.5m4-5.5v5.5'),
  LABEL: svgI('M20.4 13.6 13.6 20.4a1.9 1.9 0 0 1-2.7 0L3.5 13V3.5H13l7.4 7.4a1.9 1.9 0 0 1 0 2.7Z', '<circle cx="8" cy="8" r="1.4" fill="currentColor" stroke="none"/>'),
};
Object.assign(ICONS, {
  REPLY: svgI('M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11'),
  REPLYALL: svgI('M7.5 14 2.5 9l5-5M12 14 7 9l5-5M7 9h9.5a5 5 0 0 1 0 10H14'),
  FORWARD: svgI('m15 14 5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13'),
  MAIL: svgI('m3.5 7.5 8.5 6 8.5-6', '<rect x="3" y="5" width="18" height="14" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.75"/>'),
  MAILOPEN: svgI('M3 10.2 12 4l9 6.2V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Zm0 0 9 6 9-6'),
  RESTORE: svgI('M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5M3.5 3.5v5h5'),
  PRINT: svgI('M6.5 9V3.5h11V9M6.5 17.5h-2a1.5 1.5 0 0 1-1.5-1.5v-5.5A1.5 1.5 0 0 1 4.5 9h15a1.5 1.5 0 0 1 1.5 1.5V16a1.5 1.5 0 0 1-1.5 1.5h-2M6.5 14h11v6.5h-11Z'),
  SUN: svgI('M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4', '<circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="1.75"/>'),
  MOON: svgI('M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11Z'),
  STARFILL: svgI('m12 3.5 2.6 5.3 5.9.9-4.25 4.1 1 5.85L12 16.9l-5.25 2.75 1-5.85L3.5 9.7l5.9-.9Z').replace('fill="none"', 'fill="currentColor"'),
});
/* 첨부 아이콘: 종이 모양 + 확장자 배지 (HWP·PDF·XLS…) */
const EXT_STYLE = [
  [/^hwpx?$|^hwt$/, 'HWP', '#1f6fd1'], [/^pdf$/, 'PDF', '#e0443e'], [/^xlsx?$|^xlsm$|^csv$/, 'XLS', '#1e8e4e'],
  [/^docx?$|^rtf$|^odt$/, 'DOC', '#2f5bb7'], [/^pptx?$|^ppsx?$/, 'PPT', '#d9632b'], [/^zip$|^7z$|^rar$|^alz$|^egg$/, 'ZIP', '#8a6d3b'],
  [/^jpe?g$/, 'JPG', '#8b5cf6'], [/^png$/, 'PNG', '#8b5cf6'], [/^gif$|^webp$|^bmp$|^heic$/, 'IMG', '#8b5cf6'],
  [/^txt$|^md$/, 'TXT', '#64748b'], [/^mp4$|^mov$|^avi$|^wmv$/, 'VID', '#db2777'], [/^mp3$|^wav$|^m4a$/, 'AUD', '#0891b2'],
];
function fileIcon(type = '', name = '') {
  let ext = (/\.([a-z0-9]{1,6})$/i.exec(name) || [])[1]?.toLowerCase() || '';
  if (!ext) ext = /pdf/.test(type) ? 'pdf' : /^image\//.test(type) ? (type.split('/')[1] || 'img') : /zip/.test(type) ? 'zip' : '';
  const hit = EXT_STYLE.find(([re]) => re.test(ext));
  const label = hit ? hit[1] : (ext ? ext.slice(0, 4).toUpperCase() : 'FILE');
  const color = hit ? hit[2] : '#64748b';
  return `<span class="fbadge" style="--fc:${color}"><svg viewBox="0 0 24 28" width="22" height="26" aria-hidden="true"><path d="M5 1.5h9.5L20 7v18a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 25V3A1.5 1.5 0 0 1 5.5 1.5Z" fill="var(--pane)" stroke="currentColor" stroke-width="1.4"/><path d="M14.5 1.5V7H20" fill="none" stroke="currentColor" stroke-width="1.4"/></svg><b>${esc(label)}</b></span>`;
}
const CHEV = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
const FOLDERS = {
  INBOX: ['받은편지함', ICONS.INBOX],
  STARRED: ['별표', ICONS.STARRED],
  DRAFT: ['임시메일함', ICONS.DRAFT],
  SENT: ['보낸편지함', ICONS.SENT],
  ALL: ['전체 보관함', ICONS.ALL],
  SPAM: ['스팸', ICONS.SPAM],
  TRASH: ['휴지통', ICONS.TRASH],
};
const ALL_FOLDERS = ['INBOX', 'STARRED', 'DRAFT', 'SENT', 'ALL', 'SPAM', 'TRASH'];
const ACC_MAIN = ['INBOX', 'DRAFT', 'SENT', 'SPAM'];
const ACC_MORE = ['STARRED', 'ALL', 'TRASH'];
const ALL_MAIN = ['INBOX', 'STARRED', 'DRAFT', 'SENT', 'SPAM'];

const state = {
  folder: pref.get('folder', { scope: 'all', label: 'INBOX' }),
  q: '',
  search: srch.emptySearch(), // 검색 조건 (검색창 = '포함')
  items: [],
  pages: {},          // email → 다음 쪽 토큰(null이면 끝)
  loading: false,
  loadSeq: 0,
  sel: null,          // 읽는 중인 스레드 key
  checked: new Set(), // 선택(복수)한 스레드 key
  anchor: null,       // Shift 범위 선택 기준
  cursor: null,       // 키보드로 넓혀 가는 끝 (Shift·Ctrl+↑↓)
  base: new Set(),    // 범위 선택 전에 Ctrl+클릭으로 모아 둔 선택 (범위와 합쳐 유지)
  thread: null,
  unread: {},
  labels: {},
  expanded: new Set(pref.get('expanded', [])),
  showImages: pref.get('showImages', true),
  undoSec: pref.get('undoSec', 30),
  zoom: pref.get('zoom', 100),       // 글자 배율 (상단 바) — 틀 너비는 그대로, 글이 다시 줄바꿈
  fscale: pref.get('fscale', 1),     // 창 배율 (본문 좌우 핸들) — 틀 전체가 비율 그대로 커짐
  prefetchN: pref.get('prefetchN', 200),
};

/* ───────── 공용 ───────── */
const accs = () => auth.accounts();
const acc = (email) => accs().find((a) => a.email === email) || { email, color: '#888', label: '?' };
/** '끊김'(다시 연결 필요) — 데스크톱은 조용한 갱신이 실패했을 때만 */
const isOff = (email) => !auth.token(email) && !auth.isRefreshing(email) && auth.needsReconnect(email);
const connected = () => accs().filter((a) => !isOff(a.email));
const accLabel = (a) => a.label || a.email.split('@')[0];
const folderKey = (f = state.folder) => `${f.scope}|${f.label}`;
const sigHtml = (a) => a.signatureHtml ?? (a.signature ? textToHtml(a.signature) : '');

let toastTimer;
function toast(msg, ms = 3200, action) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button>${esc(action.label)}</button>` : ''}`;
  t.hidden = false;
  if (action) t.querySelector('button').onclick = () => { t.hidden = true; action.run(); };
  clearTimeout(toastTimer);
  if (ms) toastTimer = setTimeout(() => (t.hidden = true), ms);
}
let syncLock = '';
function setSync(s, text) { const el = $('#sync'); el.dataset.s = s; el.textContent = text; }
function fail(e, where = '') {
  console.warn('[YB-Mail]', where, e);
  if (e instanceof auth.AuthError) { renderBanner(); renderSide(); return; }
  toast(e.message || String(e), 5000);
}

const DOW = ['일', '월', '화', '수', '목', '금', '토'];
const pad = (n) => String(n).padStart(2, '0');
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
function shortDate(ms) {
  const d = new Date(ms), now = new Date();
  if (sameDay(d, now)) return `${d.getHours() < 12 ? '오전' : '오후'} ${(d.getHours() % 12) || 12}:${pad(d.getMinutes())}`;
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (sameDay(d, y)) return '어제';
  if (d.getFullYear() === now.getFullYear()) return `${d.getMonth() + 1}. ${d.getDate()}.(${DOW[d.getDay()]})`;
  return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`;
}
function longDate(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.(${DOW[d.getDay()]}) ${d.getHours() < 12 ? '오전' : '오후'} ${(d.getHours() % 12) || 12}:${pad(d.getMinutes())}`;
}
function dayGroup(ms) {
  const d = new Date(ms), now = new Date();
  if (sameDay(d, now)) return '오늘';
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (sameDay(d, y)) return '어제';
  const w = new Date(now); w.setDate(now.getDate() - 6); w.setHours(0, 0, 0, 0);
  if (d >= w) return '이번 주';
  if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()) return '이번 달';
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월`;
}
const sizeText = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)}MB` : n >= 1024 ? `${Math.round(n / 1024)}KB` : `${n}B`);
const initial = (from) => { const a = parseAddrList(from)[0]; const s = (a?.name || a?.email || '?').replace(/["']/g, '').trim(); return s.slice(0, 1).toUpperCase(); };
const isMine = (from) => { const a = parseAddrList(from)[0]; return !!a && accs().some((x) => x.email === a.email.toLowerCase()); };
// 새 창 아이콘 (겹친 창)
const WIN_ICON = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="4.5" y="1.5" width="10" height="9" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M11.5 12v1a1.5 1.5 0 0 1-1.5 1.5H3A1.5 1.5 0 0 1 1.5 13V6A1.5 1.5 0 0 1 3 4.5h1" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';
const PALETTE = ['#5b7fbf', '#3f9b7a', '#c0703a', '#8f5fbf', '#bf5b7f', '#4d9bb3', '#9a8a3a', '#6b7a8f'];
function colorOf(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return PALETTE[h % PALETTE.length]; }

/* ───────── 연락처 (받는 사람 자동 완성) ───────── */
const contacts = new Map(Object.entries(pref.get('contacts', {})));
let contactsDirty = false;
function learn(list, weight = 1) {
  for (const { name, email } of parseAddrList(list)) {
    const e = email.toLowerCase();
    if (!validEmail(e) || /no-?reply|mailer-daemon/i.test(e)) continue;
    const c = contacts.get(e) || { n: '', c: 0 };
    if (name && !/^"?\s*$/.test(name)) c.n = name;
    c.c += weight;
    contacts.set(e, c);
    contactsDirty = true;
  }
}
setInterval(() => {
  if (!contactsDirty) return;
  contactsDirty = false;
  const top = [...contacts.entries()].sort((a, b) => b[1].c - a[1].c).slice(0, 600);
  pref.set('contacts', Object.fromEntries(top));
}, 10_000);

/* ───────── 팝업 메뉴 (우클릭 등) ───────── */
let popOpener = null; // 메뉴를 연 단추 (그 단추를 다시 누른 것은 '바깥 클릭'으로 보지 않음)
function showPop(at, html, onPick) {
  const p = $('#pop');
  popOpener = at instanceof Element ? at : null;
  p.innerHTML = html;
  p.hidden = false;
  const w = p.offsetWidth, h = p.offsetHeight;
  let x, y;
  if (at instanceof Element) { const r = at.getBoundingClientRect(); x = r.left; y = r.bottom + 6; if (y + h > innerHeight) y = r.top - h - 6; }
  else { x = at.x; y = at.y; if (y + h > innerHeight - 8) y = Math.max(8, at.y - h); }
  p.style.left = `${Math.max(8, Math.min(x, innerWidth - w - 8))}px`;
  p.style.top = `${Math.max(8, Math.min(y, innerHeight - h - 8))}px`;
  p.onclick = (e) => {
    const b = e.target.closest('[data-k]');
    if (!b || b.disabled) return;
    closePop();
    onPick?.(b.dataset.k, b);
  };
}
const closePop = () => { $('#pop').hidden = true; popOpener = null; };
const mi = (k, label, { icon = '', dis = false, cls = '', hint = '' } = {}) => `<button data-k="${k}" class="${cls}"${dis ? ' disabled' : ''}><span class="pi">${icon}</span>${label}${hint ? `<span class="k">${hint}</span>` : ''}</button>`;

/* ───────── 1열: 편지함 ───────── */
function folderName(f = state.folder) {
  if (ALL_FOLDERS.includes(f.label)) return FOLDERS[f.label][0];
  return state.labels[f.scope]?.find((l) => l.id === f.label)?.name || '라벨';
}
function fItem(scope, label, name, icon, n) {
  const on = state.folder.scope === scope && state.folder.label === label;
  return `<button class="f-item${on ? ' active' : ''}" data-scope="${esc(scope)}" data-label="${esc(label)}"><span class="ic">${icon}</span><span class="nm">${esc(name)}</span>${n ? `<span class="n">${n}</span>` : ''}</button>`;
}
function renderSide() {
  const list = accs();
  const total = list.reduce((s, a) => s + (state.unread[a.email] || 0), 0);
  let h = '';
  if (list.length > 1) {
    h += `<div class="f-sec"><div class="f-sec-h"><span class="em">모든 계정</span></div>`;
    for (const k of ALL_MAIN) h += fItem('all', k, k === 'INBOX' ? '통합 받은편지함' : FOLDERS[k][0], k === 'INBOX' ? ICONS.UNIFIED : FOLDERS[k][1], k === 'INBOX' ? total : 0);
    h += '</div>';
  }
  for (const a of list) {
    const off = isOff(a.email);
    const exp = state.expanded.has(a.email);
    h += `<div class="f-sec" style="--acc:${a.color}"><div class="f-sec-h"><span class="dot" style="background:${a.color}"></span><span class="em" title="${esc(a.email)}">${esc(a.email)}</span>${off ? `<button class="acc-state off" data-reconnect="${esc(a.email)}" title="눌러서 다시 연결">연결</button>` : ''}</div>`;
    for (const k of ACC_MAIN) h += fItem(a.email, k, FOLDERS[k][0], FOLDERS[k][1], k === 'INBOX' ? state.unread[a.email] : 0);
    h += `<button class="f-more" data-expand="${esc(a.email)}"><span class="chev${exp ? ' open' : ''}">${CHEV}</span>${exp ? '접기' : '별표·전체 보관함·휴지통·라벨'}</button>`;
    if (exp) {
      h += '<div class="f-sub">';
      for (const k of ACC_MORE) h += fItem(a.email, k, FOLDERS[k][0], FOLDERS[k][1]);
      for (const l of state.labels[a.email] || []) h += fItem(a.email, l.id, l.name, ICONS.LABEL);
      h += '</div>';
    }
    h += '</div>';
  }
  $('#folders').innerHTML = h;
  document.title = total ? `(${total}) YB-Mail` : 'YB-Mail';
  updateBadge();
}

/* ───────── 작업표시줄 숫자: 창을 보지 않는 동안 새로 온 메일 수 (두 계정 합계) ───────── */
var newMail = Number(pref.get('newMail', 0)) || 0;
var shownBadge = -1;
function viewing() { return document.hasFocus() && document.visibilityState === 'visible'; }
function addNewMail(n) { if (n > 0 && !viewing()) { newMail += n; pref.set('newMail', newMail); updateBadge(); } }
function clearNewMail() { if (newMail) { newMail = 0; pref.set('newMail', 0); } updateBadge(); }
/** 숫자 그림 (A안: 남색 둥근 사각 + 흰 숫자 + 얇은 흰 테두리), px = 16·24·32 */
function badgeImage(n, px) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = px;
  const c = cv.getContext('2d');
  const s = px / 16;
  const txt = n > 99 ? '99+' : String(n);
  let fs = txt.length > 2 ? 8.2 : txt.length > 1 ? 10 : 11, tw;
  do { c.font = `700 ${fs * s}px "Segoe UI", "Malgun Gothic", sans-serif`; tw = c.measureText(txt).width; fs -= 0.2; } while (tw + 3 * s > px - s && fs > 5);
  const h = 13 * s, w = Math.min(px - s, Math.max(h, tw + 5 * s));
  const x = px - w - 0.5 * s, y = px - h - 0.5 * s;
  c.beginPath();
  c.roundRect(x, y, w, h, 3.5 * s);
  c.fillStyle = '#243E6B'; c.fill();
  c.lineWidth = s; c.strokeStyle = 'rgba(255,255,255,.9)'; c.stroke();
  c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(txt, x + w / 2, y + h / 2 + 0.6 * s);
  return cv.toDataURL('image/png');
}
function updateBadge() {
  if (CPWIN || newMail === shownBadge) return;
  shownBadge = newMail;
  if (DESK) { DESK.setBadge(newMail, newMail ? { 1: badgeImage(newMail, 16), 1.5: badgeImage(newMail, 24), 2: badgeImage(newMail, 32) } : null).catch(() => {}); return; }
  try { if (newMail) navigator.setAppBadge?.(newMail); else navigator.clearAppBadge?.(); } catch { /* 무시 */ }
}

async function selectFolder(scope, label) {
  if (scope !== 'all' && !accs().some((a) => a.email === scope)) scope = 'all';
  if (scope === 'all' && !ALL_FOLDERS.includes(label)) label = 'INBOX';
  state.folder = { scope, label };
  pref.set('folder', state.folder);
  state.sel = null;
  state.thread = null;
  state.checked.clear();
  document.body.classList.remove('drawer');
  renderSide();
  renderReader();
  // 기기 저장본으로 먼저 보여 주고, 서버에서 새로 확인
  const seq = ++state.loadSeq;
  const cached = !srch.isActive(state.search) ? await cache.getList(folderKey()) : null;
  if (seq !== state.loadSeq) return;
  state.items = (cached || []).filter((t) => accs().some((a) => a.email === t.account)).filter(notBuried);
  state.pages = {};
  renderList();
  loadList({ silent: state.items.length > 0 });
}

/* ───────── 검색 조건: 펼침판 + 칩 ───────── */
function renderSearchChips() {
  const box = $('#search-chips');
  if (!box) return;
  const c = srch.chips(state.search);
  box.hidden = !c.length;
  const info = state.searchInfo ? `<span class="sc-info">결과 ${state.items.length}건${state.searchInfo.local ? ` · PC 저장본 부분 일치 포함` : ''}</span>` : '';
  box.innerHTML = c.map(([k, t]) => `<button class="sc" data-sc="${k}" title="이 조건 빼기">${esc(t)} <b>✕</b></button>`).join('') +
    (c.length > 1 ? '<button class="sc sc-all" data-sc="*">모두 지우기</button>' : '') + info;
}
/** 조건 → 화면 입력칸 */
function syncSearchUI() {
  const s = state.search, P = $('#search-adv');
  $('#search').value = s.text;
  if (P) {
    $('#sa-text', P).value = s.text; $('#sa-phrase', P).value = s.phrase; $('#sa-exclude', P).value = s.exclude;
    $('#sa-from', P).value = s.from; $('#sa-to', P).value = s.to;
    $$('[name="sa-where"]', P).forEach((r) => (r.checked = r.value === s.where));
    $('#sa-period', P).value = s.period; $('#sa-after', P).value = s.after; $('#sa-before', P).value = s.before;
    $('#sa-dates', P).hidden = s.period !== 'custom';
    $('#sa-attach', P).checked = s.attach; $('#sa-unread', P).checked = s.unread; $('#sa-starred', P).checked = s.starred;
    $$('[name="sa-scope"]', P).forEach((r) => (r.checked = r.value === s.scope));
  }
  $('#btn-adv').classList.toggle('active', srch.isActive(state.search) && !srch.chips(state.search).every(([k]) => k === 'text'));
  renderSearchChips();
}
/** 화면 입력칸 → 조건 */
function readSearchUI() {
  const P = $('#search-adv');
  Object.assign(state.search, {
    text: $('#sa-text', P).value, phrase: $('#sa-phrase', P).value, exclude: $('#sa-exclude', P).value,
    from: $('#sa-from', P).value, to: $('#sa-to', P).value,
    where: $('[name="sa-where"]:checked', P)?.value || 'all',
    period: $('#sa-period', P).value, after: $('#sa-after', P).value, before: $('#sa-before', P).value,
    attach: $('#sa-attach', P).checked, unread: $('#sa-unread', P).checked, starred: $('#sa-starred', P).checked,
    scope: $('[name="sa-scope"]:checked', P)?.value || 'folder',
  });
}
function clearSearch() { state.search = srch.emptySearch(); syncSearchUI(); loadList(); }
function bindSearchPanel() {
  const P = $('#search-adv');
  $('#btn-adv').onclick = () => { P.hidden = !P.hidden; syncSearchUI(); if (!P.hidden) $('#sa-text', P).focus(); };
  $('#sa-period', P).onchange = () => { $('#sa-dates', P).hidden = $('#sa-period', P).value !== 'custom'; };
  $('#sa-go', P).onclick = () => { readSearchUI(); P.hidden = true; syncSearchUI(); loadList(); };
  $('#sa-reset', P).onclick = () => { P.hidden = true; clearSearch(); };
  P.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); $('#sa-go', P).click(); } if (e.key === 'Escape') { e.stopPropagation(); P.hidden = true; } });
  $('#search-chips').onclick = (e) => {
    const b = e.target.closest('[data-sc]'); if (!b) return;
    const k = b.dataset.sc, d = srch.emptySearch();
    if (k === '*') { clearSearch(); return; }
    if (k === 'period') { state.search.period = ''; state.search.after = ''; state.search.before = ''; }
    else state.search[k] = d[k];
    syncSearchUI(); loadList();
  };
}

/* ───────── 2열: 목록 ───────── */
function renderBanner() {
  // 데스크톱은 저장된 연결로 조용히 갱신부터 시도 → 그래도 안 될 때만 '끊김' 표시 (몇 초 깜박임 방지)
  const off = accs().filter((a) => {
    if (auth.token(a.email)) return false;
    if (auth.isRefreshing(a.email)) return false;
    if (!auth.needsReconnect(a.email)) { auth.ensureToken(a.email); return false; }
    return true;
  });
  const b = $('#banner');
  if (!off.length || !accs().length) { b.hidden = true; return; }
  b.hidden = false;
  b.innerHTML = off.map((a) => `<div><span class="dot" style="background:${a.color}"></span><span>${esc(a.email)} 연결이 끊겼습니다</span><button data-reconnect="${esc(a.email)}">다시 연결</button></div>`).join('');
}

function listTitle() {
  const f = state.folder;
  const where = f.scope === 'all' ? (f.label === 'INBOX' ? '' : ' · 모든 계정') : ` · ${accLabel(acc(f.scope))}`;
  return (f.scope === 'all' && f.label === 'INBOX' ? '통합 받은편지함' : folderName()) + where;
}

function renderList() {
  $('#list-title').textContent = listTitle();
  $('#chip-unread').classList.toggle('active', state.search.unread);
  renderSearchChips();
  const ul = $('#list');
  if (state.loading && !state.items.length) {
    ul.innerHTML = Array.from({ length: 7 }, () => '<li class="skeleton"><i style="width:40%"></i><i style="width:85%"></i><i style="width:65%"></i></li>').join('');
    return;
  }
  if (!state.items.length) {
    ul.innerHTML = `<li class="empty">${!connected().length ? '연결된 계정이 없습니다.' : srch.isActive(state.search) ? '조건에 맞는 메일이 없습니다.<br><small>PC에 저장된 메일은 단어 일부(예: para)로도, 오래된 메일은 온전한 단어로 찾습니다.</small>' : '메일이 없습니다.'}</li>`;
    return;
  }
  const multi = state.folder.scope === 'all';
  const draft = state.folder.label === 'DRAFT';
  const sent = state.folder.label === 'SENT' || draft;
  const trash = state.folder.label === 'TRASH';
  let h = `<li class="col-h"><span>${sent ? '받는 사람' : '보낸 사람'}</span><span>제목</span><span></span><span>${sent ? '보낸 시각' : '받은 시각'}</span></li>`, grp = '';
  for (const t of state.items) {
    const g = dayGroup(t.date);
    if (g !== grp) { grp = g; h += `<li class="day-h">${g}</li>`; }
    const a = acc(t.account);
    const who = sent ? `받는 사람: ${gm.shortName(t.to) || '(없음)'}` : (t.senders.length > 1 ? t.senders.slice(-3).join(', ') : gm.shortName(t.from) || t.senders[0] || '(알 수 없음)');
    const cls = [t.unread && 'unread', t.key === state.sel && 'active', state.checked.has(t.key) && 'sel'].filter(Boolean).join(' ');
    h += `<li class="item ${cls}" data-key="${esc(t.key)}" style="--acc:${a.color}">
      <div class="i-main">
        <div class="i-row"><span class="i-from">${esc(who)}</span>${t.count > 1 ? `<span class="i-cnt">${t.count}</span>` : ''}<span class="i-tags">${t.hasAttach ? '📎' : ''}${t.starred ? '<span class="i-star">★</span>' : ''}</span><span class="i-date">${shortDate(t.date)}</span></div>
        <div class="i-row">${draft ? '<span class="draft-tag">임시</span>' : ''}<span class="i-subj">${esc(t.subject)}</span>${multi ? `<span class="acc-tag">${esc(accLabel(a))}</span>` : ''}</div>
        <div class="i-snip">${esc(t.snippet)}</div>
      </div>
      <div class="i-acts">
        ${state.folder.label === 'INBOX' ? `<button data-iact="archive" title="보관">${ICONS.ALL}</button>` : ''}
        <button data-iact="${trash ? 'untrash' : 'trash'}" title="${trash ? '복원' : '삭제'}">${trash ? ICONS.RESTORE : ICONS.TRASH}</button>
        <button data-iact="${t.unread ? 'read' : 'unread'}" title="${t.unread ? '읽음으로' : '읽지 않음으로'}">${t.unread ? ICONS.MAILOPEN : ICONS.MAIL}</button>
      </div>
    </li>`;
  }
  if (Object.values(state.pages).some(Boolean)) h += `<li><button class="btn-ghost more" id="btn-more">${state.loading ? '불러오는 중…' : '더 보기'}</button></li>`;
  ul.innerHTML = h;
}

function query() {
  const q = srch.gmailQuery(state.search);
  const label = state.folder.label;
  const wide = srch.isActive(state.search) && state.search.scope === 'all';
  return { labelIds: label === 'ALL' || wide ? undefined : [label], q };
}

async function loadList({ append = false, silent = false } = {}) {
  const seq = append ? state.loadSeq : ++state.loadSeq;
  const f = state.folder;
  const targets = (f.scope === 'all' ? accs() : accs().filter((a) => a.email === f.scope)).filter((a) => !isOff(a.email));
  if (!append && !silent) { state.items = []; state.pages = {}; }
  state.loading = true;
  if (!silent) renderList();
  if (!syncLock) setSync('pending', '● 확인 중…');
  const { labelIds, q } = query();
  // 검색 중이면 PC 저장본에서 부분 일치(띄어쓰기 무시)로도 찾아 서버 결과와 합침
  const searching = srch.isActive(state.search);
  const localP = searching && !append
    ? cache.allThreads().then((recs) => srch.localSearch(recs, state.search, { accounts: new Set((f.scope === 'all' ? accs() : accs().filter((a) => a.email === f.scope)).map((a) => a.email)), label: f.label })).catch(() => [])
    : Promise.resolve([]);
  const res = await Promise.allSettled(targets.map(async (a) => {
    if (append && !state.pages[a.email]) return null;
    const r = await gm.listThreads(a.email, { labelIds, q, pageToken: append ? state.pages[a.email] : undefined });
    return { email: a.email, ...r };
  }));
  const localHits = await localP;
  if (seq !== state.loadSeq) return;
  state.loading = false;
  let err = 0;
  const keep = append ? [...state.items] : [];
  const pages = append ? { ...state.pages } : {};
  for (const [i, r] of res.entries()) {
    if (r.status === 'rejected') { err++; fail(r.reason, 'list'); if (silent && !append) keep.push(...state.items.filter((t) => t.account === targets[i].email)); continue; }
    if (!r.value) continue;
    const { email, threads, nextPageToken } = r.value;
    if (silent && !append) {
      const oldest = threads.length ? Math.min(...threads.map((t) => t.date)) : Infinity;
      const keys = new Set(threads.map((t) => t.key));
      const older = nextPageToken ? state.items.filter((t) => t.account === email && t.date < oldest && !keys.has(t.key)) : [];
      keep.push(...threads, ...older);
      pages[email] = older.length ? state.pages[email] ?? nextPageToken : nextPageToken;
    } else {
      const have = new Set(keep.map((t) => t.key));
      keep.push(...threads.filter((t) => !have.has(t.key)));
      pages[email] = nextPageToken;
    }
    for (const t of threads) learn(t.from, 0.2);
  }
  // 연결이 끊긴 계정의 저장본은 그대로 보여 줌
  if (!append) for (const a of accs()) if (!targets.some((x) => x.email === a.email) && (f.scope === 'all' || f.scope === a.email)) keep.push(...state.items.filter((t) => t.account === a.email));
  // 검색: 저장본 부분 일치 결과 합치기
  if (localHits.length) { const have = new Set(keep.map((t) => t.key)); keep.push(...localHits.filter((t) => !have.has(t.key))); }
  state.searchInfo = searching ? { local: localHits.length } : null;
  // '안읽음'만 보기: 지금 읽고 있는 메일은 읽음 처리돼도 목록에서 빼지 않음
  if (state.search.unread && state.sel && !keep.some((t) => t.key === state.sel)) { const cur = state.items.find((t) => t.key === state.sel); if (cur) keep.push(cur); }
  const uniq = new Map(keep.filter(notBuried).map((t) => [t.key, t]));
  state.items = [...uniq.values()].sort((a, b) => b.date - a.date);
  state.pages = pages;
  for (const k of [...state.checked]) if (!uniq.has(k)) state.checked.delete(k);
  renderList();
  renderBanner();
  if (!searching && !append) cache.putList(folderKey(f), state.items);
  queueVisible();
  if (syncLock) return;
  if (!navigator.onLine) setSync('offline', '● 오프라인 (저장본 표시 중)');
  else if (err) setSync('error', `● 일부 계정 오류 (${err})`);
  else setSync('ok', `● ${new Date().toTimeString().slice(0, 5)} 확인`);
}

async function refreshCounts() {
  const list = accs().filter((a) => !isOff(a.email));
  await Promise.allSettled(list.map(async (a) => {
    state.unread[a.email] = await gm.unreadCount(a.email, 'INBOX');
    if (!state.labels[a.email]) state.labels[a.email] = await gm.listLabels(a.email);
  }));
  pref.set('unread', state.unread);
  renderSide();
}

/* ───────── 미리 받기 (기기 저장) ───────── */
const bg = { queue: [], busy: 0, running: false, stop: false };
/** 지금 목록에 보이는 앞쪽 메일 본문을 먼저 받아 둠 */
function queueVisible() {
  const top = state.items.slice(0, 40).filter((t) => auth.token(t.account));
  bg.queue = [...top.map((t) => t.key), ...bg.queue.filter((k) => !top.some((t) => t.key === k))].slice(0, 200);
  pump();
}
function queueNear(key) {
  const i = state.items.findIndex((t) => t.key === key);
  if (i < 0) return;
  const near = [state.items[i + 1], state.items[i + 2], state.items[i - 1], state.items[i + 3]].filter(Boolean).map((t) => t.key);
  bg.queue = [...near, ...bg.queue.filter((k) => !near.includes(k))];
  pump();
}
async function pump() {
  while (bg.busy < 2 && bg.queue.length) {
    const key = bg.queue.shift();
    const [email, id] = key.split('|');
    if (!auth.token(email)) continue;
    bg.busy++;
    (async () => {
      try {
        if (!(await gm.hasFull(email, id))) { const raw = await gm.fetchFull(email, id); await gm.prefetchInline(email, raw); }
      } catch { /* 무시 */ } finally { bg.busy--; pump(); }
    })();
  }
}
async function runPrefetch() {
  if (bg.running || !state.prefetchN || DEMO && bg.ranOnce) return;
  bg.running = true; bg.ranOnce = true;
  try {
    for (const a of connected()) {
      await gm.prefetch(a.email, {
        limit: state.prefetchN,
        shouldStop: () => !auth.token(a.email),
        onProgress: (d, n) => {
          if (d < n) { syncLock = 'prefetch'; setSync('pending', `● 미리 받기 ${accLabel(a)} ${d}/${n}`); }
          else { syncLock = ''; setSync('ok', `● ${new Date().toTimeString().slice(0, 5)} 확인 · 저장 완료`); }
        },
      }).catch((e) => console.warn('prefetch', e));
    }
  } finally { bg.running = false; syncLock = ''; }
}

/* ───────── 3열: 읽기 ───────── */
const current = () => state.items.find((t) => t.key === state.sel) || null;
const checkedItems = () => state.items.filter((t) => state.checked.has(t.key));

function setReadButtons() {
  const t = current();
  const on = !!state.thread;
  $$('.read-head [data-act]').forEach((b) => (b.disabled = !on));
  const star = $('.read-head [data-act="star"]');
  star.classList.toggle('on', !!t?.starred);
  star.innerHTML = t?.starred ? ICONS.STARFILL : ICONS.STARRED;
  const tr = $('.read-head [data-act="trash"]');
  tr.innerHTML = state.folder.label === 'TRASH' ? ICONS.RESTORE : ICONS.TRASH;
  tr.title = state.folder.label === 'TRASH' ? '휴지통에서 복원' : '삭제 (Del) — 휴지통으로';
  $('.read-head [data-act="archive"]').hidden = state.folder.label !== 'INBOX';
  $('#btn-print').disabled = !on;
}

function renderMulti() {
  const n = state.checked.size;
  $('#reader').hidden = false;
  $('#empty-read').hidden = true;
  $$('.read-head [data-act]').forEach((b) => (b.disabled = true));
  const trash = state.folder.label === 'TRASH';
  $('#reader').innerHTML = `<div class="multi">
    <div class="multi-n">${n}</div><p>개의 대화를 선택했습니다</p>
    <div class="multi-acts">
      ${state.folder.label === 'INBOX' ? '<button class="btn-ghost" data-bulk="archive">🗄 보관</button>' : ''}
      <button class="btn-ghost" data-bulk="${trash ? 'untrash' : 'trash'}">${trash ? '♻ 복원' : '🗑 삭제'}</button>
      <button class="btn-ghost" data-bulk="read">읽음으로</button>
      <button class="btn-ghost" data-bulk="unread">읽지 않음으로</button>
      <button class="btn-ghost" data-bulk="star">★ 별표</button>
      <button class="btn-ghost" data-bulk="clear">선택 해제</button>
    </div>
    <p class="multi-tip">Ctrl+클릭: 하나씩 더하기·빼기 · Shift+클릭·Shift(Ctrl)+↑↓: 범위 넓히기 · Ctrl+A: 모두 · 오른쪽 클릭: 메뉴</p>
  </div>`;
}

function renderReader() {
  if (state.checked.size > 1) { renderMulti(); return; }
  const th = state.thread;
  setReadButtons();
  $('#reader').hidden = !th;
  $('#empty-read').hidden = !!th;
  if (!th) { $('#reader').innerHTML = ''; return; }
  const a = acc(th.account);
  const inTrash = state.folder.label === 'TRASH';
  // 대화 중 하나만 지운 메일은 휴지통에서만 보임
  const msgs = th.messages.filter((m) => inTrash ? m.labelIds.includes('TRASH') : !m.labelIds.includes('TRASH'));
  const subject = (msgs[0] || th.messages[0])?.subject || '(제목 없음)';
  let h = `<h2 class="r-subject">${esc(subject)}<span class="acc-tag" style="--acc:${a.color}">${esc(a.email)}</span></h2>`;
  const lastReal = msgs.map((m) => !m.labelIds.includes('DRAFT')).lastIndexOf(true);
  msgs.forEach((m, i) => {
    if (m.labelIds.includes('DRAFT')) {
      h += `<article class="msg draft-msg" data-mid="${esc(m.id)}"><div class="draft-bar"><span class="draft-tag">임시 저장</span><span class="draft-snip">${esc(m.snippet || '(내용 없음)')}</span><button class="btn-primary btn-sm" data-draft="edit">이어 쓰기</button><button class="btn-ghost btn-sm" data-draft="del">지우기</button></div></article>`;
      return;
    }
    const last = i === lastReal || lastReal < 0;
    const open = last || m.labelIds.includes('UNREAD') || th.open?.has(m.id);
    const fa = parseAddrList(m.from)[0] || { name: '', email: '' };
    const mine = isMine(m.from);
    const toLine = [m.to && `받는 사람: ${m.to}`, m.cc && `참조: ${m.cc}`].filter(Boolean).join('  ·  ');
    const rc = rcptHtml(m, toLine, th.rcpt?.has(m.id));
    const files = m.attachments.filter((x) => !x.inline || !(m.html || '').includes(`cid:${x.contentId}`));
    h += `<article class="msg${open ? '' : ' collapsed'}" data-mid="${esc(m.id)}">
      <div class="m-head" data-toggle>
        <div class="avatar" style="background:${mine ? a.color : colorOf(fa.email)}">${esc(initial(m.from))}</div>
        <div class="m-who">
          <div class="m-from">${esc(fa.name || fa.email)}${fa.name ? `<small>&lt;${esc(fa.email)}&gt;</small>` : ''}</div>
          ${rc.line}
          <div class="m-snip">${files.length ? '📎 ' : ''}${esc(m.snippet)}</div>
        </div>
        <div class="m-date">${longDate(m.date)}</div>
        <div class="m-quick"><button class="mq-dark" data-mact="bodydark"${isDark() ? '' : ' hidden'} title="본문 밝게·어둡게">${msgDark(m) ? ICONS.SUN : ICONS.MOON}</button><button class="mq-txt" data-mact="reply" title="이 메일에 답장">답장</button><button data-mact="${inTrash ? 'untrash1' : 'trash1'}" title="${inTrash ? '이 메일만 복원' : '이 메일만 삭제 (대화의 다른 메일은 그대로)'}">${inTrash ? ICONS.RESTORE : ICONS.TRASH}</button><button data-mact="more" title="더 보기">⋯</button></div>
      </div>
      ${rc.box}
      <div class="m-body">
        ${files.length ? `<div class="atts atts-top">${files.map((x) => attChip(m, x)).join('')}${files.length > 1 ? `<button class="btn-ghost btn-sm att-all" data-attall title="모든 첨부를 고른 폴더에 저장">⬇ 모두 받기 (${files.length})</button>` : ''}</div>` : ''}
        <div class="m-imgnote"></div>
        <div class="m-trnote"></div>
        <div class="m-frame-wrap">
          <i class="zh zh-l" data-zh="-1" title="끌어서 메일 창 전체 확대·축소 (두 번 누르면 원래 크기)"></i>
          <iframe class="m-frame" sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" referrerpolicy="no-referrer" title="메일 본문"></iframe>
          <i class="zh zh-r" data-zh="1" title="끌어서 메일 창 전체 확대·축소 (두 번 누르면 원래 크기)"></i>
          <b class="zh-tip" hidden></b>
        </div>
      </div>
    </article>`;
  });
  const split = (k, label) => `<span class="split"><button class="btn-ghost" data-act="${k}">${label}</button><button class="btn-ghost sp-pop" data-popact="${k}" data-lbl="${label}" title="${altInfo(label).title}">${altInfo(label).icon}</button></span>`;
  h += `<div class="r-reply">${split('reply', '답장')}${split('replyAll', '전체 답장')}${split('forward', '전달')}</div>`;
  $('#reader').innerHTML = h;
  applyZoom();
  fitRcpt();
  $$('#reader .msg:not(.draft-msg)').forEach((el) => { if (!el.classList.contains('collapsed')) fillBody(el); });
}

/* 받는 사람·참조 한 줄 + 끝에 "… (N명) ▾" → 누르면 전체 목록 펼치기 */
function rcptHtml(m, toLine, open) {
  const groups = [['받는 사람', m.to], ['참조', m.cc], ['숨은 참조', m.bcc]]
    .map(([k, v]) => [k, v ? parseAddrList(v) : []]).filter(([, l]) => l.length);
  const n = groups.reduce((t, [, l]) => t + l.length, 0);
  if (!n) return { line: '', box: '' };
  const full = groups.map(([k, l]) => `<div class="rf-row"><b class="rf-k">${k} <small>${l.length}</small></b><span class="rf-v">${l.map((a) => `<span class="rf-a" title="${esc(a.email)}">${a.name ? `${esc(a.name)} <small>&lt;${esc(a.email)}&gt;</small>` : esc(a.email)}</span>`).join('')}</span></div>`).join('');
  return { line: `<div class="m-to${open ? ' open' : ''}${n > 1 ? '' : ' one'}"><span class="m-to-txt" title="${esc(toLine)}">${esc(toLine)}</span><span class="m-to-sum">${groups.map(([k, l]) => `${k} ${l.length}명`).join(' · ')}</span><button class="m-to-more" data-rcpt title="${open ? '접기' : '받는 사람·참조 모두 보기'}"><span class="mtm-n">… (${n}명)</span><span class="mtm-ar">▾</span></button></div>
`, box: `<div class="m-rcpt"${open ? '' : ' hidden'}>${full}</div>` };
}

/** 한 줄에 다 들어가면 "… (N명) ▾" 숨김 (펼친 상태는 그대로) */
function fitRcpt() {
  $$('#reader .m-to:not(.open)').forEach((el) => {
    el.classList.remove('fits');
    const t = el.querySelector('.m-to-txt');
    if (t && t.scrollWidth <= t.clientWidth + 1) el.classList.add('fits');
  });
}

function attChip(m, x) {
  const idx = m.attachments.indexOf(x);
  return `<button class="att" data-att="${idx}" title="${esc(x.filename)} — 누르면 바로 열기·다운로드 선택, 두 번 누르면 바로 열기"><span class="a-ic">${fileIcon(x.mimeType, x.filename)}</span><span class="a-nm">${esc(x.filename)}</span><span class="a-sz">${sizeText(x.size)}</span><span class="a-dd">▾</span></button>`;
}

// 서식 없는 메일은 쓰기 화면과 같은 글꼴(맑은 고딕 14.5px)로 표시
const MAIL_FONT = "'Malgun Gothic','맑은 고딕','Apple SD Gothic Neo',sans-serif";
const FRAME_CSS = `body{margin:0;padding:8px 12px 10px;font-family:${MAIL_FONT};font-size:14.5px;line-height:1.6;color:#16202b;word-break:break-word;overflow-wrap:anywhere;overflow-x:auto}
img{max-width:100%;height:auto}table{max-width:100%}pre{white-space:pre-wrap}
blockquote{margin:0 0 0 .8ex;border-left:2px solid #c9d1db;padding-left:1ex;color:#4a5560}
a{color:#1a56c4}.ybm-quote-toggle{display:inline-block;margin:6px 0;padding:0 8px;border:1px solid #ccd3dc;border-radius:8px;background:#eef1f5;color:#5a6774;font-size:13px;cursor:pointer;line-height:18px}`;

/** 메일 본문 HTML 정리: 스크립트·외부 실행 요소 제거, 외부 그림 처리 */
function cleanHtml(m, showImages, { foldQuote = true } = {}) {
  const src = m.html || `<div style="white-space:normal">${textToHtml(m.text || '')}</div>`;
  const d = new DOMParser().parseFromString(src, 'text/html');
  d.querySelectorAll('script,iframe,object,embed,frame,frameset,meta[http-equiv],link:not([rel~="stylesheet"]),base').forEach((n) => n.remove());
  d.querySelectorAll('*').forEach((n) => { for (const at of [...n.attributes]) if (/^on/i.test(at.name) || /^\s*javascript:/i.test(at.value)) n.removeAttribute(at.name); });
  let blocked = 0;
  if (!showImages) {
    d.querySelectorAll('img[src^="http"], img[srcset]').forEach((img) => { img.dataset.src = img.getAttribute('src') || ''; img.removeAttribute('src'); img.removeAttribute('srcset'); blocked++; });
  }
  const q = foldQuote && m.html ? d.querySelector('.gmail_quote, #divRplyFwdMsg, #appendonsend, blockquote[type="cite"]') : null;
  if (q && q.parentNode) {
    const wrap = d.createElement('details');
    const sum = d.createElement('summary');
    sum.className = 'ybm-quote-toggle';
    sum.textContent = '⋯ 이전 내용';
    wrap.append(sum);
    q.parentNode.insertBefore(wrap, q);
    while (wrap.nextSibling) wrap.append(wrap.nextSibling);
    // 예전 방식(원문 뒤 서명)으로 보낸 메일도 서명은 접지 않고 보이게
    const sig = wrap.querySelector('.ybm-signature');
    if (sig) { wrap.after(sig); const br = d.createElement('br'); sig.before(br); }
  }
  const styles = [...d.querySelectorAll('style, link[rel~="stylesheet"]')].map((s) => s.outerHTML).join('');
  const bodyStyle = d.body.getAttribute('style') || '';
  const bg = d.body.getAttribute('bgcolor');
  return { html: `${styles}<div style="${esc(bodyStyle)}${bg ? `;background:${esc(bg)}` : ''}">${d.body.innerHTML}</div>`, blocked };
}

async function inlineCid(m, html) {
  const cids = m.attachments.filter((x) => x.contentId && html.includes(`cid:${x.contentId}`));
  for (const x of cids) {
    try {
      const data = x.data || await gm.getAttachment(m.account, m.id, x.attachmentId, { name: x.filename, size: x.size });
      x.data = data;
      const b64 = data.replace(/-/g, '+').replace(/_/g, '/');
      html = html.split(`cid:${x.contentId}`).join(`data:${x.mimeType};base64,${b64}`);
    } catch (e) { console.warn('cid', e); }
  }
  return html;
}

/* ───────── 본문 스마트 다크: 다크 모드에서 글자색·배경색만 어두운 테마에 맞게 (그림·인쇄·답장은 원래 색) ───────── */
const bodyDarkOn = () => isDark() && pref.get('bodyDark', true);
const msgDark = (m) => bodyDarkOn() && !(state.thread?.bodyLight?.has(m.id));
function parseRGB(c) {
  const r = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/.exec(c || '');
  return r ? [+r[1] / 255, +r[2] / 255, +r[3] / 255, r[4] == null ? 1 : +r[4]] : null;
}
function rgb2hsl([r, g, b]) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}
const hslCss = (h, s, l, a = 1) => `hsla(${Math.round(h * 360)},${Math.round(s * 100)}%,${Math.round(l * 100)}%,${a})`;
const DARK_PAPER = '#1f2328', DARK_INK = '#e3e7eb';
function darkenDoc(doc) {
  const win = doc.defaultView;
  doc.documentElement.style.setProperty('background', DARK_PAPER, 'important');
  doc.body.style.setProperty('color', DARK_INK);
  const set = (el, prop, val) => el.style.setProperty(prop, val, 'important');
  for (const el of doc.body.querySelectorAll('*')) {
    if (/^(IMG|SVG|VIDEO|CANVAS|PICTURE|IFRAME)$/i.test(el.tagName)) continue;
    const cs = win.getComputedStyle(el);
    // 배경: 밝은 배경 → 어둡게 (색조는 유지, 채도는 조금 낮춤) / 배경 그림이 있으면 그대로
    const bg = parseRGB(cs.backgroundColor);
    if (bg && bg[3] > 0.05 && cs.backgroundImage === 'none') {
      const [h, sat, l] = rgb2hsl(bg);
      if (l > 0.5) set(el, 'background-color', hslCss(h, sat * 0.6, 0.11 + (1 - l) * 0.32, bg[3]));
    }
    // 글자: 어두운 글자 → 밝게, 색 있는 글자는 밝은 톤으로
    const fg = parseRGB(cs.color);
    if (fg) {
      const [h, sat, l] = rgb2hsl(fg);
      if (l < 0.6) set(el, 'color', hslCss(h, Math.min(sat, 0.75), sat > 0.25 ? Math.max(0.68, 0.9 - l * 0.4) : 0.9 - l * 0.35, fg[3]));
    }
    // 테두리: 밝은 선 → 어두운 회색 계열
    for (const side of ['top', 'right', 'bottom', 'left']) {
      if (cs[`border-${side}-style`] === 'none' || parseFloat(cs[`border-${side}-width`]) === 0) continue;
      const bc = parseRGB(cs[`border-${side}-color`]);
      if (bc) { const [h, sat, l] = rgb2hsl(bc); if (l > 0.55) set(el, `border-${side}-color`, hslCss(h, sat * 0.5, 0.32, bc[3])); }
    }
  }
}
/** 열린 메일 본문을 지금 테마로 다시 그림 */
function refillBodies() { $$('#reader .msg:not(.collapsed):not(.draft-msg)').forEach((el) => fillBody(el)); syncBodyDarkBtns(); }
function syncBodyDarkBtns() {
  const on = bodyDarkOn();
  $$('#reader .msg').forEach((el) => {
    const b = el.querySelector('[data-mact="bodydark"]'); if (!b) return;
    b.hidden = !on && !isDark();
    const m = state.thread?.messages.find((x) => x.id === el.dataset.mid);
    const dark = m && msgDark(m);
    b.innerHTML = dark ? ICONS.SUN : ICONS.MOON;
    b.title = dark ? '이 메일 본문을 원래 색(흰 종이)으로 보기' : '이 메일 본문도 어둡게 보기';
  });
}

async function fillBody(el, showImages = state.showImages) {
  const m = state.thread?.messages.find((x) => x.id === el.dataset.mid);
  if (!m) return;
  const frame = $('.m-frame', el);
  let { html, blocked } = cleanHtml(m, showImages);
  const note = $('.m-imgnote', el);
  note.innerHTML = blocked ? `<p class="img-note">🖼 외부 그림 ${blocked}개를 숨겼습니다.<button data-showimg>표시</button></p>` : '';
  html = await inlineCid(m, html);
  frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><meta name="referrer" content="no-referrer"><style>${FRAME_CSS}</style></head><body>${html}</body></html>`;
  frame.onload = () => {
    const doc = frame.contentDocument;
    if (!doc) return;
    // 본문 실제 높이(배율 반영)에 맞춤 — scrollHeight는 틀 높이 이상으로만 커져 줄어들지 않으므로 사용하지 않음
    const fit = () => { frame.style.height = Math.max(60, Math.ceil(doc.body.getBoundingClientRect().height) + 12) + 'px'; };
    frame._fit = fit;
    doc.documentElement.style.zoom = (state.zoom / 100) * state.fscale;
    const dk = msgDark(m);
    frame.classList.toggle('dark', dk);
    if (dk) { try { darkenDoc(doc); } catch (er) { console.warn('[YB-Mail] 본문 다크', er); } }
    applyTrans(m, doc);
    renderTrNote(el, m);
    fit();
    doc.addEventListener('wheel', onZoomWheel, { passive: false });
    doc.addEventListener('pointerdown', () => { if (!$('#pop').hidden) closePop(); });
    try { new ResizeObserver(fit).observe(doc.body); } catch { /* 무시 */ }
    doc.querySelectorAll('img').forEach((im) => im.addEventListener('load', fit));
    doc.querySelectorAll('details').forEach((dt) => dt.addEventListener('toggle', fit));
    doc.addEventListener('click', (e) => {
      const a = e.target.closest?.('a[href]');
      if (!a) return;
      const href = a.getAttribute('href') || '';
      if (/^mailto:/i.test(href)) {
        e.preventDefault();
        const u = new URL(href);
        openCompose({ mode: 'new', account: m.account, to: decodeURIComponent(u.pathname), subject: u.searchParams.get('subject') || '', body: u.searchParams.get('body') || '' });
      } else if (href.startsWith('#')) { /* 문서 안 이동 */ } else if (!/^https?:/i.test(href)) e.preventDefault();
    });
    doc.addEventListener('keydown', onKey);
    // 본문 오른쪽 클릭 → ⋯ 메뉴와 같은 메뉴 (선택한 글·링크가 있으면 복사 항목 추가)
    doc.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const r = frame.getBoundingClientRect();
      const k = frame.clientWidth ? r.width / frame.clientWidth : 1;
      const sel = String(doc.getSelection?.() || '').trim();
      const a = e.target.closest?.('a[href]');
      const href = a && /^(https?|mailto):/i.test(a.getAttribute('href') || '') ? a.href : '';
      msgMenu({ x: r.left + e.clientX * k + 2, y: r.top + e.clientY * k + 2 }, m, { sel, href });
    });
  };
}

async function openThread(key, { scroll = false } = {}) {
  const t = state.items.find((x) => x.key === key);
  if (!t) return;
  state.sel = key;
  if (!state.checked.has(key) || state.checked.size > 1) { state.checked = new Set([key]); }
  state.anchor = key; state.cursor = key; state.base = new Set();
  $$('#list .item').forEach((li) => { li.classList.toggle('active', li.dataset.key === key); li.classList.toggle('sel', state.checked.has(li.dataset.key)); });
  if (scroll) $('#list .item.active')?.scrollIntoView({ block: 'nearest' });
  if (!cp.open || cp.float) $('#app').dataset.view = 'read';
  else if (!CPWIN) { setSplit(true); $('#cp-side').hidden = false; }
  const cachedFirst = await gm.hasFull(t.account, t.id);
  if (!cachedFirst) {
    state.thread = null;
    setReadButtons();
    $('#reader').hidden = false;
    $('#empty-read').hidden = true;
    $('#reader').innerHTML = '<div class="empty">불러오는 중…</div>';
  }
  try {
    const th = await gm.getThread(t.account, t.id);
    if (state.sel !== key) return;
    state.thread = th;
    th.messages.forEach((m) => { learn(m.from, 1); if (isMine(m.from)) { learn(m.to, 2); learn(m.cc, 1); } });
    renderReader();
    $('#read-wrap').scrollTop = 0;
    if (t.unread) actOn('read', [t], { quiet: true, keep: true }); // '안읽음'만 보기에서도 지금 읽는 메일은 목록에 남김
    queueNear(key);
  } catch (e) {
    fail(e, 'thread');
    if (state.sel === key) $('#reader').innerHTML = `<div class="empty">메일을 불러오지 못했습니다.<br>${esc(e.message || '')}</div>`;
  }
}

/* ───────── 보관·삭제·읽음·별표 (하나·여러 개 공통) ───────── */
const LABEL_OPS = {
  read: [[], ['UNREAD']], unread: [['UNREAD'], []],
  star: [['STARRED'], []], unstar: [[], ['STARRED']],
  archive: [[], ['INBOX']], spam: [['SPAM'], ['INBOX']], notspam: [['INBOX'], ['SPAM']],
};
const REVERSE = { archive: 'unarchive', trash: 'untrash', untrash: 'trash', spam: 'notspam', notspam: 'spam', read: 'unread', unread: 'read', star: 'unstar', unstar: 'star' };
LABEL_OPS.unarchive = [['INBOX'], []];

/* 방금 옮긴(삭제·보관·스팸) 대화 기억 — Gmail 목록은 변경 직후 몇 초~몇 분간 옛 결과를 돌려줄 수 있어,
   그 사이 새로 고침이 와도 다시 나타나지 않게 함. 그 뒤 새 메일이 붙은 대화는 정상 표시 */
const TOMB_KINDS = new Set(['trash', 'untrash', 'archive', 'spam', 'notspam']);
const TOMB_MS = 10 * 60_000;
const tomb = new Map(); // key → { kind, at, date }
function buryItems(kind, list) { if (TOMB_KINDS.has(kind)) for (const t of list) tomb.set(t.key, { kind, at: Date.now(), date: t.date }); }
function unbury(list) { for (const t of list) tomb.delete(t.key); }
function notBuried(t) {
  const b = tomb.get(t.key);
  if (!b) return true;
  if (Date.now() - b.at > TOMB_MS || t.date > b.date) { tomb.delete(t.key); return true; }
  return !leavesFolder(b.kind, t);
}

function leavesFolder(kind, t) {
  const L = state.folder.label;
  if (kind === 'trash') return L !== 'TRASH';
  if (kind === 'untrash') return L === 'TRASH';
  if (kind === 'archive') return L === 'INBOX';
  if (kind === 'spam') return L !== 'SPAM';
  if (kind === 'notspam') return L === 'SPAM';
  if (kind === 'unstar') return L === 'STARRED';
  if (kind === 'unread' || kind === 'read') return state.search.unread && kind === 'read';
  if (kind.startsWith('label:')) return false;
  return false;
}

async function actOn(kind, items, { quiet = false, undo = true, keep = false } = {}) {
  items = items.filter(Boolean);
  if (!items.length) return;
  if (kind === 'trash' && state.folder.label === 'DRAFT') { deleteDraftItems(items); return; }
  const snapshot = items.map((t) => ({ t, idx: state.items.indexOf(t), unread: t.unread, starred: t.starred, labels: [...t.labelIds] }));
  // 화면 먼저 바꾸기
  for (const t of items) {
    if (kind === 'read' || kind === 'unread') {
      if (t.unread !== (kind === 'unread') && t.labelIds.includes('INBOX')) state.unread[t.account] = Math.max(0, (state.unread[t.account] || 0) + (kind === 'unread' ? 1 : -1));
      t.unread = kind === 'unread';
    }
    if (kind === 'star' || kind === 'unstar') t.starred = kind === 'star';
    if ((kind === 'archive' || kind === 'trash' || kind === 'spam') && t.unread && t.labelIds.includes('INBOX')) state.unread[t.account] = Math.max(0, (state.unread[t.account] || 1) - 1);
    if (kind === 'archive') t.labelIds = t.labelIds.filter((l) => l !== 'INBOX');
    if (kind.startsWith('label:') && !t.labelIds.includes(kind.slice(6))) t.labelIds.push(kind.slice(6));
  }
  const leaving = keep ? [] : items.filter((t) => leavesFolder(kind, t));
  buryItems(kind, items);
  if (leaving.length) dropItems(leaving);
  else { renderList(); if (state.sel && items.some((t) => t.key === state.sel)) setReadButtons(); }
  renderSide();
  // 서버 반영 (계정별)
  const byAcc = new Map();
  for (const t of items) { if (!byAcc.has(t.account)) byAcc.set(t.account, []); byAcc.get(t.account).push(t.id); }
  try {
    for (const [email, ids] of byAcc) {
      if (kind === 'trash') await gm.trashMany(email, ids);
      else if (kind === 'untrash') await gm.untrashMany(email, ids);
      else if (kind.startsWith('label:')) await gm.modifyMany(email, ids, [kind.slice(6)], []);
      else { const [add, rem] = LABEL_OPS[kind]; await gm.modifyMany(email, ids, add, rem); }
    }
    if (quiet) return;
    const n = items.length > 1 ? `${items.length}개 대화를 ` : '';
    const msg = { archive: `${n}보관했습니다.`, trash: `${n}휴지통으로 옮겼습니다.`, untrash: `${n}복원했습니다.`, spam: `${n}스팸으로 신고했습니다.`, notspam: `${n}받은편지함으로 옮겼습니다.` }[kind]
      || (kind.startsWith('label:') ? `${n}라벨을 붙였습니다.` : null);
    if (msg) toast(msg, 6000, undo && REVERSE[kind] ? { label: '되돌리기', run: () => undoAct(kind, snapshot) } : null);
  } catch (e) {
    fail(e, kind);
    restoreItems(snapshot);
  }
}
async function undoAct(kind, snapshot) {
  restoreItems(snapshot);
  const byAcc = new Map();
  for (const { t } of snapshot) { if (!byAcc.has(t.account)) byAcc.set(t.account, []); byAcc.get(t.account).push(t.id); }
  try {
    for (const [email, ids] of byAcc) {
      const r = REVERSE[kind];
      if (r === 'untrash') await gm.untrashMany(email, ids);
      else if (r === 'trash') await gm.trashMany(email, ids);
      else { const [add, rem] = LABEL_OPS[r]; await gm.modifyMany(email, ids, add, rem); }
    }
    toast('되돌렸습니다.');
    refreshCounts();
  } catch (e) { fail(e, 'undo'); }
}
function restoreItems(snapshot) {
  unbury(snapshot.map((x) => x.t));
  for (const s of snapshot.sort((a, b) => a.idx - b.idx)) {
    Object.assign(s.t, { unread: s.unread, starred: s.starred, labelIds: s.labels });
    if (!state.items.includes(s.t)) state.items.splice(Math.max(0, Math.min(s.idx, state.items.length)), 0, s.t);
  }
  renderList();
}
function dropItems(list) {
  const keys = new Set(list.map((t) => t.key));
  const firstIdx = state.items.findIndex((t) => keys.has(t.key));
  state.items = state.items.filter((t) => !keys.has(t.key));
  if (!srch.isActive(state.search)) cache.putList(folderKey(), state.items); // 저장본 목록에서도 바로 빼기
  for (const k of keys) state.checked.delete(k);
  if (state.sel && keys.has(state.sel)) {
    const next = state.items[firstIdx] || state.items[firstIdx - 1];
    state.sel = null; state.thread = null;
    if (next && innerWidth > 860 && list.length === 1) { renderList(); openThread(next.key); return; }
    if (innerWidth <= 860) $('#app').dataset.view = 'list';
  }
  renderList();
  renderReader();
}
function closeReader() {
  state.sel = null;
  state.thread = null;
  state.checked.clear();
  $('#app').dataset.view = 'list';
  renderReader();
  renderList();
}
const targets = () => (state.checked.size ? checkedItems() : [current()].filter(Boolean));

/* ───────── 본문 확대·축소 ───────── */
function setZoom(z) {
  state.zoom = Math.max(60, Math.min(200, Math.round(z / 5) * 5));
  pref.set('zoom', state.zoom);
  $('#zoom-range').value = state.zoom;
  $('#zoom-val').textContent = `${state.zoom}%`;
  applyZoom();
}
/**
 * 두 배율 적용
 *  · 글자 배율(상단 바): 틀 너비는 그대로, 글자만 커지고 다시 줄바꿈
 *  · 창 배율(본문 좌우 핸들): 줄바꿈 없이 용지 전체가 비율 그대로 커짐 → 읽기 영역 너비도 함께 커짐(넘치면 가로 스크롤)
 */
function applyZoom() {
  const reader = $('#reader');
  const z = state.zoom / 100, sc = state.fscale;
  if (!reader) return;
  // 100% 기준 너비 재기
  reader.style.width = ''; reader.style.maxWidth = '';
  const frames = $$('#reader .m-frame');
  frames.forEach((f) => { const d = f.contentDocument; if (d) d.documentElement.style.width = ''; });
  const R0 = reader.offsetWidth;
  const w = $('#reader .msg:not(.collapsed) .m-frame-wrap');
  const W0 = w ? w.offsetWidth : Math.max(200, R0 - 68);
  const chip = $('#fscale-chip');
  if (chip) { chip.hidden = sc === 1; chip.textContent = `창 ${Math.round(sc * 100)}% ↺`; }
  if (sc !== 1) {
    reader.style.maxWidth = 'none';
    reader.style.width = `${Math.round(W0 * sc + (R0 - W0))}px`;
  }
  frames.forEach((f) => {
    const d = f.contentDocument;
    if (!d) return;
    d.documentElement.style.zoom = z * sc;
    // 창 배율일 때는 본문 배치 너비를 100% 때와 같게 고정 → 줄바꿈 그대로
    d.documentElement.style.width = sc === 1 ? '' : `${W0 / z}px`;
    f._fit?.(); setTimeout(() => f._fit?.(), 60);
  });
}
function setFrameScale(v) {
  state.fscale = Math.max(0.6, Math.min(2, Math.round(v * 20) / 20));
  pref.set('fscale', state.fscale);
  applyZoom();
}
/** 본문 좌우 핸들: 바깥으로 끌면 메일 창 전체가 비율 그대로 커지고, 안쪽으로 끌면 작아짐 */
function bindZoomHandles() {
  const reader = $('#reader');
  reader.addEventListener('pointerdown', (e) => {
    const h = e.target.closest('.zh');
    if (!h) return;
    e.preventDefault();
    const wrap = h.closest('.m-frame-wrap');
    const tip = $('.zh-tip', wrap);
    const dir = Number(h.dataset.zh); // 오른쪽 +1, 왼쪽 -1
    const startX = e.clientX, startS = state.fscale, width = wrap.getBoundingClientRect().width || 600;
    h.setPointerCapture(e.pointerId);
    document.body.classList.add('zooming');
    tip.hidden = false;
    const move = (ev) => {
      const dx = (ev.clientX - startX) * dir; // 바깥쪽으로 끈 거리
      setFrameScale(startS * (1 + (2 * dx) / width));
      tip.textContent = `창 ${Math.round(state.fscale * 100)}%`;
    };
    const up = () => {
      h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up);
      document.body.classList.remove('zooming');
      setTimeout(() => (tip.hidden = true), 600);
    };
    h.addEventListener('pointermove', move); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
  });
  reader.addEventListener('dblclick', (e) => { if (e.target.closest('.zh')) setFrameScale(1); });
  window.addEventListener('resize', () => { if (state.fscale !== 1) applyZoom(); });
}
function onZoomWheel(e) {
  if (!e.ctrlKey) return;
  e.preventDefault();
  setZoom(state.zoom + (e.deltaY < 0 ? 10 : -10));
}

/* ───────── 인쇄 (A4 세로) ───────── */
async function printThread(only = null) {
  const th = state.thread;
  if (!th) return;
  const inTrash = state.folder.label === 'TRASH';
  const msgs = only ? [only] : th.messages.filter((m) => !m.labelIds.includes('DRAFT') && (inTrash ? m.labelIds.includes('TRASH') : !m.labelIds.includes('TRASH')));
  toast('인쇄 준비 중…', 0);
  let body = '';
  for (const m of msgs) {
    const files = m.attachments.filter((x) => !x.inline || !(m.html || '').includes(`cid:${x.contentId}`));
    let html = cleanHtml(m, true, { foldQuote: false }).html;
    html = await inlineCid(m, html);
    body += `<section class="pm"><table class="ph">
      <tr><th>보낸 사람</th><td>${esc(m.from)}</td></tr>
      <tr><th>받는 사람</th><td>${esc(m.to)}</td></tr>
      ${m.cc ? `<tr><th>참조</th><td>${esc(m.cc)}</td></tr>` : ''}
      <tr><th>날짜</th><td>${longDate(m.date)}</td></tr>
      ${files.length ? `<tr><th>첨부</th><td>${files.map((x) => `${esc(x.filename)} (${sizeText(x.size)})`).join(', ')}</td></tr>` : ''}
    </table><div class="pb">${html}</div></section>`;
  }
  const doc = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(msgs[0]?.subject || '메일')}</title><style>
    @page { size: A4 portrait; margin: 15mm 14mm; }
    body { margin: 0; font-family: ${MAIL_FONT}; font-size: 10.5pt; line-height: 1.6; color: #000; word-break: keep-all; overflow-wrap: anywhere; }
    h1 { font-size: 15pt; margin: 0 0 4mm; padding-bottom: 2mm; border-bottom: 1.2pt solid #243e6b; }
    .pm { margin-bottom: 6mm; }
    .pm + .pm { page-break-before: auto; border-top: 0.6pt dashed #999; padding-top: 4mm; }
    .ph { width: 100%; border-collapse: collapse; margin-bottom: 3mm; font-size: 9.5pt; }
    .ph th { width: 22mm; text-align: left; vertical-align: top; color: #444; font-weight: 700; padding: 0.6mm 2mm 0.6mm 0; white-space: nowrap; }
    .ph td { padding: 0.6mm 0; }
    .pb img { max-width: 100%; height: auto; }
    .pb table { max-width: 100%; }
    .pb blockquote { margin: 0 0 0 2mm; padding-left: 3mm; border-left: 1pt solid #bbb; color: #333; }
    .foot { margin-top: 4mm; font-size: 8pt; color: #777; text-align: right; }
  </style></head><body><h1>${esc(msgs[0]?.subject || '(제목 없음)')}</h1>${body}<p class="foot">${esc(th.account)} · YB-Mail에서 인쇄 ${longDate(Date.now())}</p></body></html>`;
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.append(f);
  f.srcdoc = doc;
  await new Promise((r) => (f.onload = r));
  await Promise.all([...f.contentDocument.images].map((im) => (im.complete ? 0 : new Promise((r) => { im.onload = im.onerror = r; }))));
  $('#toast').hidden = true;
  f.contentWindow.focus();
  f.contentWindow.print();
  setTimeout(() => f.remove(), 60_000);
}

/* ───────── 번역 (받은 메일) — 기본 Google, 마음에 안 들면 AI로 다시. 글 조각만 바꿔 서식 그대로 ───────── */
function textNodes(doc) {
  const out = [];
  const w = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (/^(SCRIPT|STYLE|NOSCRIPT|TITLE)$/i.test(n.parentNode?.nodeName || '') || !n.nodeValue.trim() ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
  while (w.nextNode()) out.push(w.currentNode);
  return out;
}
const trOf = (m) => state.thread?.trans?.get(m.id);
const trOn = (m) => !!state.thread?.transOn?.has(m.id);
function applyTrans(m, doc) {
  const t = trOf(m);
  if (!t || !trOn(m)) return;
  const nodes = textNodes(doc);
  if (nodes.length !== t.parts.length) return;
  nodes.forEach((n, i) => { n.nodeValue = t.parts[i]; });
}
function renderTrNote(el, m, busy = '') {
  const box = el?.querySelector('.m-trnote'); if (!box) return;
  const t = trOf(m);
  if (busy) { box.innerHTML = `<p class="tr-note busy">🌐 ${esc(busy)}</p>`; return; }
  const other = t && (t.engine === 'ai' ? '<button data-tr="google">Google 번역으로</button>' : '<button data-tr="ai">AI로 다시 번역</button>');
  box.innerHTML = t && trOn(m) ? `<p class="tr-note">🌐 ${ai.engineName(t.engine)} (${esc(ai.langName(t.target))}) — 서식은 원문 그대로 <span class="sp"></span><button data-tr="orig">원문 보기</button>${other}</p>`
    : t ? `<p class="tr-note off">원문 표시 중 <span class="sp"></span><button data-tr="show">번역 보기</button></p>` : '';
}
function msgEl(m) { return $(`#reader .msg[data-mid="${CSS.escape(m.id)}"]`); }
const trTarget = (text) => (ai.looksKorean(text) ? (ai.cfg().writeLang === 'ko' ? 'en' : ai.cfg().writeLang) : ai.cfg().readLang);
/** 받은 메일 번역 — engine 생략 시 기본 엔진(Google) */
async function translateMsg(m, engine = null) {
  const el = msgEl(m); const th = state.thread; if (!el || !th) return;
  th.trans = th.trans || new Map(); th.transOn = th.transOn || new Set();
  const cached = trOf(m);
  engine = engine || cached?.engine || ai.defaultEngine();
  if (cached && cached.engine === engine) { th.transOn.add(m.id); fillBody(el); return; }
  if (!ai.engineReady(engine)) { openAiSettings(engine); return; }
  if (el.classList.contains('collapsed')) { el.classList.remove('collapsed'); await fillBody(el); await new Promise((r) => setTimeout(r, 300)); }
  // 번역이 보이는 중이면 원문으로 되돌린 뒤 글 조각을 읽음
  if (trOn(m)) { th.transOn.delete(m.id); await fillBody(el); await new Promise((r) => setTimeout(r, 300)); }
  const doc = el.querySelector('.m-frame')?.contentDocument; if (!doc?.body) return;
  const parts = textNodes(doc).map((n) => n.nodeValue);
  if (!parts.length) { toast('번역할 글이 없습니다.'); return; }
  const target = cached?.target || trTarget(parts.join(' '));
  const label = `${ai.engineName(engine)}: ${ai.langName(target)}로 번역하는 중…`;
  renderTrNote(el, m, label);
  try {
    const out = await ai.translatePartsBy(engine, parts, target, (p) => renderTrNote(el, m, `${label} ${Math.round(p * 100)}%`));
    th.trans.set(m.id, { engine, target, parts: out });
    th.transOn.add(m.id);
    fillBody(el);
  } catch (e) { renderTrNote(el, m); toast(e.message || String(e), 8000); }
}
function showTransOrig(m, on) {
  const th = state.thread; if (!th) return;
  th.transOn = th.transOn || new Set();
  on ? th.transOn.add(m.id) : th.transOn.delete(m.id);
  const el = msgEl(m); if (el) fillBody(el);
}
async function translateSelection(text) {
  const target = trTarget(text);
  let engine = ai.defaultEngine();
  if (!ai.engineReady(engine)) { openAiSettings(engine); return; }
  const w = modal(`<h3>🌐 선택 부분 번역 <small>→ ${esc(ai.langName(target))}</small></h3>
    <div class="tr-src">${esc(text).replace(/\n/g, '<br>')}</div>
    <div class="tr-out"></div>
    <div class="modal-foot"><button class="btn-ghost" data-other></button><button class="btn-ghost" data-copy disabled>번역 복사</button><button class="btn-primary" data-close>닫기</button></div>`);
  w.classList.add('modal-tr');
  w.addEventListener('click', (e) => { if (e.target === w || e.target.closest('[data-close]')) w.remove(); });
  let out = '';
  const run = async () => {
    const box = w.querySelector('.tr-out'), c = w.querySelector('[data-copy]'), o = w.querySelector('[data-other]');
    box.innerHTML = `<span class="tr-ph">${ai.engineName(engine)}로 번역하는 중…</span>`; c.disabled = true; o.hidden = true;
    try {
      out = await ai.translateTextBy(engine, text, target);
      box.innerHTML = `<div class="tr-eng">${ai.engineName(engine)}</div>${esc(out).replace(/\n/g, '<br>')}`;
      c.disabled = false;
    } catch (e) { box.innerHTML = `<span class="tr-err">${esc(e.message || String(e))}</span>`; }
    o.hidden = false; o.textContent = engine === 'ai' ? 'Google 번역으로' : 'AI로 다시 번역';
  };
  w.querySelector('[data-copy]').onclick = () => navigator.clipboard.writeText(out).then(() => toast('번역을 복사했습니다.'), () => toast('복사하지 못했습니다.'));
  w.querySelector('[data-other]').onclick = () => { const next = engine === 'ai' ? 'google' : 'ai'; if (!ai.engineReady(next)) { openAiSettings(next); return; } engine = next; run(); };
  run();
}

/* ───────── 번역 (쓰는 메일) — 나란히 확인 후 본문에 넣기 ───────── */
async function openComposeTranslate() {
  const ed = $('#cp-editor');
  if (!ed.textContent.trim()) { toast('번역할 내용을 먼저 쓰세요.'); return; }
  const c = ai.cfg();
  const eng0 = ai.defaultEngine();
  if (!ai.engineReady(eng0)) { openAiSettings(eng0); return; }
  const orig = ed.innerHTML;
  const w = modal(`<h3>🌐 쓰는 메일 번역</h3>
    <div class="tr-opts">
      <label>번역 <select class="sel" id="tr-eng">${ai.ENGINES.map(([k, v]) => `<option value="${k}"${k === eng0 ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
      <label>언어 <select class="sel" id="tr-lang">${ai.LANGS.map(([k, v]) => `<option value="${k}"${k === c.writeLang ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
      <label class="tr-tone">어조 <select class="sel" id="tr-tone">${ai.TONES.map(([k, v]) => `<option value="${k}"${k === c.tone ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
      <button class="btn-primary" id="tr-go">번역하기</button>
      <button class="btn-ghost" id="tr-ai" hidden>AI로 다시 번역</button>
    </div>
    <div class="tr-cols">
      <div><div class="tr-h">원문</div><div class="tr-pane src">${sanitize(orig)}</div></div>
      <div><div class="tr-h">번역 <small>(바로 고칠 수 있음)</small> <span class="tr-eng-tag"></span></div><div class="tr-pane out" contenteditable="true" spellcheck="false"><p class="tr-ph">[번역하기]를 누르세요. 서명·아래 원문(답장 인용)은 번역하지 않습니다.</p></div></div>
    </div>
    <label class="chk-row"><input type="checkbox" id="tr-keep"> 원문도 번역문 아래에 함께 넣기</label>
    <div class="modal-foot"><button class="btn-ghost" data-close>닫기</button><button class="btn-primary" id="tr-put" disabled>본문에 넣기</button></div>`);
  w.classList.add('modal-tr', 'modal-trw');
  w.addEventListener('click', (e) => { if (e.target === w || e.target.closest('[data-close]')) w.remove(); });
  const out = w.querySelector('.tr-pane.out');
  const sel = w.querySelector('#tr-eng');
  const syncTone = () => { w.querySelector('.tr-tone').classList.toggle('dim', sel.value !== 'ai'); w.querySelector('#tr-tone').disabled = sel.value !== 'ai'; };
  sel.onchange = syncTone; syncTone();
  const go = async () => {
    const engine = sel.value, lang = w.querySelector('#tr-lang').value, tone = w.querySelector('#tr-tone').value;
    if (!ai.engineReady(engine)) { openAiSettings(engine); return; }
    ai.setCfg({ writeLang: lang, tone });
    const b = w.querySelector('#tr-go'); b.disabled = true;
    out.innerHTML = `<p class="tr-ph">${ai.engineName(engine)}로 번역하는 중…</p>`;
    try {
      out.innerHTML = sanitize(await ai.translateHtmlBy(engine, orig, lang, tone));
      w.querySelector('.tr-eng-tag').textContent = `· ${ai.engineName(engine)}${engine === 'ai' ? ` · ${ai.TONES.find((t) => t[0] === tone)?.[1] || ''}` : ''}`;
      w.querySelector('#tr-put').disabled = false;
      w.querySelector('#tr-ai').hidden = engine === 'ai';
    } catch (er) { out.innerHTML = `<p class="tr-err">${esc(er.message || String(er))}</p>`; }
    b.disabled = false; b.textContent = '다시 번역';
  };
  w.querySelector('#tr-go').onclick = go;
  w.querySelector('#tr-ai').onclick = () => { sel.value = 'ai'; syncTone(); go(); };
  w.querySelector('#tr-put').onclick = () => {
    const keep = w.querySelector('#tr-keep').checked;
    const before = ed.innerHTML;
    ed.innerHTML = out.innerHTML + (keep ? `<div><br></div><div style="color:#666">──────── 원문 ────────</div>${orig}` : '');
    ed.dispatchEvent(new Event('input', { bubbles: true }));
    cp.dirty = true;
    w.remove();
    toast('번역문을 본문에 넣었습니다.', 8000, { label: '되돌리기', run: () => { ed.innerHTML = before; ed.dispatchEvent(new Event('input', { bubbles: true })); } });
  };
}

/* ───────── 번역 설정 (Google 키 + Claude 키) ───────── */
function openAiSettings(need = '') {
  const c = ai.cfg();
  const w = modal(`<h3>🌐 번역 설정</h3>
    ${need ? `<p class="modal-tip ai-need">${need === 'ai' ? 'AI 번역(Claude)' : 'Google 번역'} API 키를 먼저 등록하세요.</p>` : ''}
    <p class="modal-tip">기본은 <b>Google 번역</b>(빠르고 저렴)이고, 결과가 마음에 안 들 때만 <b>AI로 다시 번역</b>합니다. 번역할 때만 그 글이 Google 또는 Anthropic으로 전송되며, 키는 <b>이 기기에만</b> 저장됩니다.</p>
    <div class="ai-form">
      <label>Google 번역 API 키 <small>Google Cloud 콘솔 → Cloud Translation API 사용 설정 → 사용자 인증 정보 → API 키</small><input id="g-key" type="password" class="inp" placeholder="AIza…" value="${esc(ai.getGKey())}" autocomplete="off"></label>
      <label>Claude API 키 (AI 번역) <small>console.anthropic.com → API Keys</small><input id="ai-key" type="password" class="inp" placeholder="sk-ant-…" value="${esc(ai.getKey())}" autocomplete="off"></label>
      <label>기본 번역<select id="ai-eng" class="sel">${ai.ENGINES.map(([k, v]) => `<option value="${k}"${k === c.engine ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
      <label>받은 메일을 이 언어로<select id="ai-rl" class="sel">${ai.LANGS.map(([k, v]) => `<option value="${k}"${k === c.readLang ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
      <label>AI 모델 — 받은 메일<select id="ai-rm" class="sel">${ai.MODELS.map(([k, v]) => `<option value="${k}"${k === c.readModel ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
      <label>AI 모델 — 쓰는 메일<select id="ai-wm" class="sel">${ai.MODELS.map(([k, v]) => `<option value="${k}"${k === c.writeModel ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
    </div>
    <p class="modal-tip ai-msg"></p>
    <div class="modal-foot"><button class="btn-ghost" id="ai-test">키 확인</button><button class="btn-ghost" data-close>닫기</button><button class="btn-primary" id="ai-save">저장</button></div>`);
  w.addEventListener('click', (e) => { if (e.target === w || e.target.closest('[data-close]')) w.remove(); });
  const save = () => {
    ai.setGKey(w.querySelector('#g-key').value); ai.setKey(w.querySelector('#ai-key').value);
    ai.setCfg({ engine: w.querySelector('#ai-eng').value, readLang: w.querySelector('#ai-rl').value, readModel: w.querySelector('#ai-rm').value, writeModel: w.querySelector('#ai-wm').value });
  };
  w.querySelector('#ai-save').onclick = () => { save(); w.remove(); toast('번역 설정을 저장했습니다.'); };
  w.querySelector('#ai-test').onclick = async () => {
    save(); const m = w.querySelector('.ai-msg'); m.textContent = '확인 중…';
    const res = [];
    if (ai.hasGKey()) { try { await ai.gTestKey(); res.push('Google ✓'); } catch (e) { res.push(`Google ✗ ${e.message || e}`); } }
    if (ai.hasKey()) { try { await ai.testKey(); res.push('Claude ✓'); } catch (e) { res.push(`Claude ✗ ${e.message || e}`); } }
    m.textContent = res.length ? res.join(' · ') : '등록된 키가 없습니다.';
  };
}

function toggleBodyDark(m, el) {
  const th = state.thread; if (!th) return;
  th.bodyLight = th.bodyLight || new Set();
  if (!bodyDarkOn()) { pref.set('bodyDark', true); th.bodyLight.clear(); refillBodies(); toast('다크 모드에서 메일 본문도 어둡게 봅니다 (⚙에서 끌 수 있음).'); return; }
  th.bodyLight.has(m.id) ? th.bodyLight.delete(m.id) : th.bodyLight.add(m.id);
  if (el) fillBody(el); syncBodyDarkBtns();
}

/* ───────── 메일 카드 메뉴 (⋯ 단추와 본문 오른쪽 클릭 공통) ───────── */
const safeName = (m) => (m.subject || 'mail').replace(/[\\/:*?"<>|]/g, '_').slice(0, 60);
function msgMenu(at, m, ctx = {}) {
  const top = (ctx.sel ? mi('copy', '복사', { icon: '⧉', hint: 'Ctrl+C' }) + mi('trsel', '선택 부분 번역', { icon: '🌐' }) : '')
    + (ctx.href ? mi('copylink', '링크 주소 복사', { icon: '🔗' }) : '')
    + (ctx.sel || ctx.href ? '<hr>' : '');
  const t0 = trOf(m);
  const trItem = (t0 && trOn(m) ? mi('trorig', '번역 끄기 (원문 보기)', { icon: '🌐' }) : mi('trmsg', t0 ? '번역 보기' : '번역', { icon: '🌐' }))
    + (t0?.engine === 'ai' ? mi('trgoogle', 'Google 번역으로', { icon: '🔤' }) : mi('trai', t0 ? 'AI로 다시 번역' : 'AI로 번역', { icon: '✨' }));
  showPop(at, top + mi('reply', '답장', { icon: '↩' }) + mi('replyAll', '전체 답장', { icon: '⤶' }) + mi('forward', '전달', { icon: '↪' })
    + '<hr>' + trItem
    + (isDark() ? '<hr>' + mi('bodydark', msgDark(m) ? '본문 원래 색(흰 종이)으로 보기' : '본문도 어둡게 보기', { icon: msgDark(m) ? '☀' : '🌙' }) : '')
    + '<hr>' + mi('filter1', ctx.sel ? '선택한 문구로 걸러내기…' : '이런 메일 걸러내기…', { icon: '🧹' })
    + '<hr>' + mi('print1', '이 메일 인쇄', { icon: '🖨' })
    + '<hr>' + mi('src', '원본 보기 (발신 인증·헤더)', { icon: '🔎' })
    + (m.html ? mi('htmlsrc', 'HTML 소스 보기', { icon: '&lt;/&gt;' }) : '')
    + mi('eml', '원본(.eml) 저장', { icon: '🧾' }) + mi('orig', 'Gmail 웹에서 열기', { icon: '🌐' }), async (x) => {
    if (x === 'copy') navigator.clipboard.writeText(ctx.sel).then(() => toast('복사했습니다.'), () => toast('복사하지 못했습니다.'));
    else if (x === 'copylink') navigator.clipboard.writeText(ctx.href).then(() => toast('링크 주소를 복사했습니다.'), () => toast('복사하지 못했습니다.'));
    else if (x === 'trsel') translateSelection(ctx.sel);
    else if (x === 'trmsg') translateMsg(m);
    else if (x === 'trai') translateMsg(m, 'ai');
    else if (x === 'trgoogle') translateMsg(m, 'google');
    else if (x === 'trorig') showTransOrig(m, false);
    else if (x === 'filter1') openFilterDialog({ account: m.account, from: (parseAddrList(m.from)[0]?.email || '').toLowerCase(), subject: ctx.sel ? '' : (m.subject || ''), words: ctx.sel ? `"${ctx.sel.replace(/\s+/g, ' ').slice(0, 80)}"` : '' });
    else if (x === 'print1') printThread(m);
    else if (x === 'bodydark') toggleBodyDark(m, $(`#reader .msg[data-mid="${CSS.escape(m.id)}"]`));
    else if (x === 'orig') window.open(gmailWebUrl(m), '_blank');
    else if (x === 'src') showOriginal(m);
    else if (x === 'htmlsrc') showHtmlSource(m);
    else if (x === 'eml') { try { const d = await gm.getRawEml(m.account, m.id); saveToDownloads(new Blob([b64ToBytes(d)], { type: 'message/rfc822' }), `${safeName(m)}.eml`); } catch (er) { fail(er, 'eml'); } }
    else openCompose({ mode: x, msg: m });
  });
}

/** HTML 소스 보기 — 보낸 쪽이 만든 본문 HTML 그대로 (줄 번호·복사·저장) */
function showHtmlSource(m) {
  const src = m.html || '';
  const lines = src.split(/\r?\n/);
  const w = modal(`<h3>&lt;/&gt; HTML 소스 <small>${esc(m.subject || '')}</small></h3>
    <p class="modal-tip">보낸 쪽이 만든 본문 HTML입니다 (${lines.length.toLocaleString()}줄 · ${sizeText(new Blob([src]).size)}). 화면에는 스크립트·외부 요소를 걸러 표시합니다.</p>
    <div class="hs-bar"><label><input type="checkbox" id="hs-wrap" checked> 긴 줄 접기</label></div>
    <pre class="hs-pre wrap">${lines.map((l, i) => `<span class="ln">${i + 1}</span>${esc(l)}`).join('\n')}</pre>
    <div class="modal-foot"><button class="btn-ghost" data-copy>소스 복사</button><button class="btn-ghost" data-save>.html 저장</button><button class="btn-primary" data-close>닫기</button></div>`);
  w.classList.add('modal-src');
  w.addEventListener('click', (e) => { if (e.target === w || e.target.closest('[data-close]')) w.remove(); });
  w.querySelector('#hs-wrap').onchange = (e) => w.querySelector('.hs-pre').classList.toggle('wrap', e.target.checked);
  w.querySelector('[data-copy]').onclick = () => navigator.clipboard.writeText(src).then(() => toast('HTML 소스를 복사했습니다.'), () => toast('복사하지 못했습니다.'));
  w.querySelector('[data-save]').onclick = () => saveToDownloads(new Blob([src], { type: 'text/html;charset=utf-8' }), `${safeName(m)}.html`);
}

/** 새로고침 — 쓰는 중인 메일·발송 대기 메일이 있으면 확인 */
function reloadApp() {
  if ((cp.open && cp.dirty) || outbox.length) { if (!confirm('작성 중이거나 발송 대기 중인 메일이 있습니다. 그래도 새로고침할까요?')) return; cp.dirty = false; }
  location.reload();
}

/* ───────── 쓰기 화면 확대·축소 (Ctrl+휠, Ctrl +/−/0) — 화면 표시만, 보내는 메일 글자 크기는 그대로 ───────── */
let cpZoom = pref.get('cpZoom', 100);
function setCpZoom(z) {
  cpZoom = Math.max(60, Math.min(200, Math.round(z / 5) * 5));
  pref.set('cpZoom', cpZoom);
  const body = $('.cp-body');
  if (body) body.style.zoom = cpZoom / 100;
  const chip = $('#cp-zchip');
  if (chip) { chip.hidden = cpZoom === 100; chip.textContent = `${cpZoom}% ↺`; }
  edMain?.hide(); edSig?.hide();
}
const inCompose = (t) => cp.open && !$('#compose').hidden && ($('#compose').contains(t) || CPWIN);

/* ───────── 밝게/어둡게 ───────── */
function syncThemeIcon() {
  const b = $('#btn-theme');
  const dark = isDark();
  b.innerHTML = dark ? ICONS.SUN : ICONS.MOON;
  b.title = dark ? '밝게 보기로 전환' : '어둡게 보기로 전환';
}

/** 대화 중 메일 하나만 휴지통으로 (나머지는 그대로) */
async function trashOne(m, restore = false) {
  const t = current();
  const th = state.thread;
  if (!th) return;
  const visible = th.messages.filter((x) => (state.folder.label === 'TRASH' ? x.labelIds.includes('TRASH') : !x.labelIds.includes('TRASH')));
  if (visible.length <= 1) { actOn(restore ? 'untrash' : 'trash', [t]); return; } // 마지막 하나면 대화 전체 처리
  try {
    await (restore ? gm.untrashMessage(m.account, m.id) : gm.trashMessage(m.account, m.id));
    m.labelIds = restore ? m.labelIds.filter((l) => l !== 'TRASH') : [...m.labelIds.filter((l) => l !== 'INBOX'), 'TRASH'];
    renderReader();
    toast(restore ? '이 메일을 복원했습니다.' : '이 메일만 휴지통으로 옮겼습니다.', 6000, restore ? null : { label: '되돌리기', run: async () => { await gm.untrashMessage(m.account, m.id); m.labelIds = m.labelIds.filter((l) => l !== 'TRASH'); renderReader(); } });
    // 목록 정보(개수·미리보기) 새로
    const raw = await gm.fetchFull(m.account, th.id, { force: true });
    const fresh = gm.parseThread(m.account, raw);
    if (state.thread?.id === th.id) { state.thread.messages.forEach((x) => { const f = fresh.messages.find((y) => y.id === x.id); if (f) x.labelIds = f.labelIds; }); }
    loadList({ silent: true });
  } catch (e) { fail(e, 'trash1'); }
}

/* ───────── 첨부파일: 바로 열기 · 다운로드(위치 지정) ───────── */
async function attBlob(m, x) {
  const data = x.data || await gm.getAttachment(m.account, m.id, x.attachmentId, { name: x.filename, size: x.size });
  return new Blob([b64ToBytes(data)], { type: x.mimeType || 'application/octet-stream' });
}
const viewable = (x) => /^image\/|pdf|^text\/plain/.test(x.mimeType) || /\.pdf$/i.test(x.filename);
function saveToDownloads(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
const attBytes = async (m, x) => new Uint8Array(await (await attBlob(m, x)).arrayBuffer());
/** 바로 열기: 다운로드 폴더에 저장 + (PDF·그림은) 새 탭에서 열기 — 프로그램에서는 저장 후 연결된 프로그램으로 바로 실행 */
async function attOpen(m, x) {
  if (DESK) {
    try {
      toast(`'${x.filename}' 받는 중…`, 0);
      const r = await DESK.saveOpen(x.filename, await attBytes(m, x));
      toast(r.error ? `다운로드 폴더에 저장했지만 열지 못했습니다: ${r.error}` : `다운로드 폴더에 저장하고 열었습니다.`, 5000, { label: '폴더 보기', run: () => DESK.showFile(r.path) });
    } catch (e) { fail(e, 'att'); }
    return;
  }
  const win = viewable(x) ? window.open('', '_blank') : null;
  try {
    toast(`'${x.filename}' 받는 중…`, 0);
    const blob = await attBlob(m, x);
    saveToDownloads(blob, x.filename);
    if (win) { const u = URL.createObjectURL(blob); win.location.href = u; setTimeout(() => URL.revokeObjectURL(u), 120_000); }
    toast(viewable(x) ? `다운로드 폴더에 저장하고 새 탭에서 열었습니다.` : `다운로드 폴더에 저장했습니다. 브라우저 아래(또는 위)의 다운로드 표시를 눌러 여세요.`, 5000);
  } catch (e) { win?.close(); fail(e, 'att'); }
}
/** 다운로드: 저장할 위치·이름 고르기 */
async function attSaveAs(m, x) {
  if (DESK) {
    try {
      const bytes = await attBytes(m, x);
      const p = await DESK.saveAs(x.filename, bytes);
      if (p) toast(`저장했습니다: ${p}`, 5000, { label: '폴더 보기', run: () => DESK.showFile(p) });
    } catch (e) { fail(e, 'saveAs'); }
    return;
  }
  if (!window.showSaveFilePicker) { toast('이 브라우저는 저장 위치 선택을 지원하지 않아 다운로드 폴더에 저장합니다.'); attBlob(m, x).then((b) => saveToDownloads(b, x.filename)).catch((e) => fail(e, 'att')); return; }
  let handle;
  try { handle = await window.showSaveFilePicker({ suggestedName: x.filename, id: 'ybm-att', startIn: 'downloads' }); }
  catch (e) { if (e.name !== 'AbortError') fail(e, 'saveAs'); return; }
  try {
    toast(`'${x.filename}' 저장 중…`, 0);
    const blob = await attBlob(m, x);
    const w = await handle.createWritable();
    await w.write(blob); await w.close();
    toast(`저장했습니다: ${handle.name}`);
  } catch (e) { fail(e, 'saveAs'); }
}
/** 모두 받기: 폴더 고르기 → 첨부 전부 저장 */
async function attSaveAll(m) {
  const files = m.attachments.filter((x) => !x.inline || !(m.html || '').includes(`cid:${x.contentId}`));
  if (DESK) {
    const dir = await DESK.pickDir(); if (!dir) return;
    try {
      let i = 0, last = '';
      for (const x of files) { toast(`저장 중… ${++i}/${files.length}`, 0); last = await DESK.write(dir, x.filename, await attBytes(m, x)); }
      toast(`${files.length}개 파일을 저장했습니다.`, 5000, { label: '폴더 보기', run: () => DESK.showFile(last) });
    } catch (e) { fail(e, 'saveAll'); }
    return;
  }
  if (!window.showDirectoryPicker) {
    for (const x of files) { const b = await attBlob(m, x); saveToDownloads(b, x.filename); }
    toast(`${files.length}개 파일을 다운로드 폴더에 저장했습니다.`);
    return;
  }
  let dir;
  try { dir = await window.showDirectoryPicker({ id: 'ybm-att', mode: 'readwrite', startIn: 'downloads' }); }
  catch (e) { if (e.name !== 'AbortError') fail(e, 'dir'); return; }
  try {
    let i = 0;
    for (const x of files) {
      toast(`저장 중… ${++i}/${files.length}`, 0);
      const fh = await dir.getFileHandle(x.filename.replace(/[\\/:*?"<>|]/g, '_'), { create: true });
      const w = await fh.createWritable();
      await w.write(await attBlob(m, x)); await w.close();
    }
    toast(`${files.length}개 파일을 '${dir.name}' 폴더에 저장했습니다.`);
  } catch (e) { fail(e, 'saveAll'); }
}
function attMenu(at, m, x) {
  const files = m.attachments.filter((y) => !y.inline || !(m.html || '').includes(`cid:${y.contentId}`));
  showPop(at, `<div class="pop-h">${esc(x.filename)} · ${sizeText(x.size)}</div>
    ${mi('open', '바로 열기', { icon: '▶', hint: '다운로드 폴더' })}
    ${mi('save', '다운로드…', { icon: '⬇', hint: '위치 지정' })}
    ${files.length > 1 ? '<hr>' + mi('all', `첨부 모두 받기 (${files.length}개)…`, { icon: '🗂' }) : ''}`, (k) => {
    if (k === 'open') attOpen(m, x);
    if (k === 'save') attSaveAs(m, x);
    if (k === 'all') attSaveAll(m);
  });
}

/* ───────── 메일 쓰기 (읽기 영역 전체 사용) ───────── */
const cp = { open: false, float: pref.get('cpFloat', false), mode: 'new', account: null, threadId: null, inReplyTo: '', references: '', quoteHtml: '', quoteText: '', files: [], origAtts: [], dirty: false, prevView: 'list' };
let edMain = null, edSig = null;

function fromOptions(sel) {
  return accs().map((a) => `<option value="${esc(a.email)}"${a.email === sel ? ' selected' : ''}>${esc(a.name ? `${a.name} <${a.email}>` : a.email)}${isOff(a.email) ? ' (연결 필요)' : ''}</option>`).join('');
}
const prefix = (p, s) => (new RegExp(`^\\s*(${p}|${p === 'Re' ? '회신|답장|RE' : '전달|FW|Fw'})\\s*:`, 'i').test(s) ? s : `${p}: ${s}`);
const withoutMe = (list, me) => parseAddrList(list).filter((x) => x.email.toLowerCase() !== me && !accs().some((a) => a.email === x.email.toLowerCase()));
const joinAddr = (arr) => arr.map((x) => (x.name ? `${x.name} <${x.email}>` : x.email)).join(', ');

async function quoteParts(m, fwd) {
  let body = m.html ? cleanHtml(m, true, { foldQuote: false }).html : textToHtml(m.text || '');
  body = await inlineCid(m, body);
  const text = m.text || htmlToText(m.html || '');
  if (fwd) {
    const head = `---------- 전달된 메일 ----------\n보낸 사람: ${m.from}\n날짜: ${longDate(m.date)}\n제목: ${m.subject}\n받는 사람: ${m.to}${m.cc ? `\n참조: ${m.cc}` : ''}\n`;
    return { html: `<div class="gmail_quote"><div>${textToHtml(head)}</div><br>${body}</div>`, text: `${head}\n${text}` };
  }
  const line = `${longDate(m.date)}, ${m.from} 님이 작성:`;
  return {
    html: `<div class="gmail_quote"><div>${esc(line)}</div><blockquote class="gmail_quote" style="margin:0 0 0 .8ex;border-left:1px solid #ccc;padding-left:1ex">${body}</blockquote></div>`,
    text: `${line}\n${text.split(/\r?\n/).map((l) => '> ' + l).join('\n')}`,
  };
}

function setCpFloat(f) {
  cp.float = f;
  pref.set('cpFloat', f);
  const c = $('#compose');
  c.classList.toggle('float', f);
  c.classList.remove('min');
  // 떠 있는 창은 화면 전체 기준, 꽉 찬 창은 읽기 영역 안
  if (f || CPWIN) document.body.append(c); else $('.pane-read').append(c);
  $('#cp-float').textContent = f ? '크게' : '작은 창';
  $('#cp-float').title = f ? '읽기 영역 전체로 크게' : '작은 창으로 띄우기';
  if (f) setSplit(false);
  $('#cp-min').hidden = !f;
}

/* ───────── 메일 쓰기 창 열기: 기본은 별도 창(팝업), 설정에서 '읽기 영역 안'으로 바꿀 수 있음 ───────── */
const usePopup = () => !CPWIN && innerWidth > 860 && pref.get('cpMode', 'popup') === 'popup';
/* ⧉ 보조 단추 = 설정과 '반대 방식'으로 쓰기 (설정이 별도 창이면 읽기 영역 안, 읽기 영역 안이면 별도 창) */
const popDefault = () => pref.get('cpMode', 'popup') === 'popup';
const PANE_ICON = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="1.5" y="2.5" width="13" height="11" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.5"/><rect x="8" y="4" width="5" height="8" rx=".8" fill="currentColor"/></svg>';
function altInfo(label = '') {
  return popDefault()
    ? { icon: PANE_ICON, title: `${label ? label + ' — ' : ''}읽기 영역 안에서 쓰기 (기본은 별도 창)` }
    : { icon: WIN_ICON, title: `${label ? label + ' — ' : ''}새 창에서 쓰기 (메일을 보면서 작성, 기본은 읽기 영역 안)` };
}
function altCompose(opts) {
  if (CPWIN) { openComposeHere(opts); return; }
  if (popDefault()) openComposeHere(opts); else popOut(() => openComposeHere(opts));
}
function syncAltBtns() {
  const b = $('#btn-compose-pop'); if (b) { const a = altInfo('새 메일'); b.innerHTML = a.icon; b.title = a.title; }
  const c = $('#btn-compose'); if (c) c.title = `새 메일 (C) — ${popDefault() ? '별도 창' : '읽기 영역 안'}`;
  $$('[data-popact]').forEach((x) => { const a = altInfo(x.dataset.lbl || ''); x.innerHTML = a.icon; x.title = a.title; });
}
function openCompose(opts = {}) {
  if (usePopup()) return popOut(() => openComposeHere(opts));
  return openComposeHere(opts);
}

async function openComposeHere({ mode = 'new', msg = null, account, to = '', subject = '', body = '', snapshot = null } = {}) {
  if (cp.open && cp.dirty) {
    $('#compose').classList.remove('min');
    const r = await askUnsaved();
    if (r === 'cancel') return;
    if (r === 'save' && !(await saveDraft({ quiet: true }))) return;
  }
  const th = state.thread;
  const m = msg || (th && mode !== 'new' ? th.messages[th.messages.length - 1] : null);
  const scopeAcc = state.folder.scope !== 'all' ? state.folder.scope : null;
  const from = snapshot?.from || account || m?.account || th?.account || scopeAcc || connected()[0]?.email || accs()[0]?.email;
  if (!from) { toast('먼저 계정을 추가하세요.'); return; }
  Object.assign(cp, { open: true, mode, account: from, threadId: null, inReplyTo: '', references: '', quoteHtml: '', quoteText: '', quoteOrig: null, quoteMode: 'on', files: [], origAtts: [], dirty: false, draftId: null, draftAccount: null });
  let cc = '';
  if (m && mode !== 'new' && !snapshot) {
    const me = from;
    const mine = isMine(m.from);
    if (mode === 'reply') to = mine ? m.to : (m.replyTo || m.from);
    if (mode === 'replyAll') {
      const first = mine ? parseAddrList(m.to) : parseAddrList(m.replyTo || m.from);
      const rest = mine ? [] : withoutMe(m.to, me);
      const seen = new Set();
      const tos = [...first, ...rest].filter((x) => !seen.has(x.email.toLowerCase()) && seen.add(x.email.toLowerCase()));
      to = joinAddr(tos);
      cc = joinAddr(withoutMe(m.cc, me).filter((x) => !seen.has(x.email.toLowerCase())));
    }
    subject = mode === 'forward' ? prefix('Fwd', m.subject || '') : prefix('Re', m.subject || '');
    if (mode !== 'forward') {
      cp.threadId = m.threadId;
      cp.inReplyTo = m.messageId;
      cp.references = [m.references, m.messageId].filter(Boolean).join(' ');
    } else {
      cp.origAtts = m.attachments.filter((x) => !x.inline).map((x) => ({ ...x, msgId: m.id, account: m.account, keep: true }));
    }
  }
  if (snapshot) Object.assign(cp, { account: snapshot.account || from, mode: snapshot.mode, threadId: snapshot.threadId, inReplyTo: snapshot.inReplyTo, references: snapshot.references, quoteHtml: snapshot.quoteHtml, quoteText: snapshot.quoteText, files: snapshot.files, origAtts: snapshot.origAtts, draftId: snapshot.draftId || null, draftAccount: snapshot.draftAccount || null });
  setCpFloat(cp.float);
  $('#cp-title').textContent = (cp.draftId ? '임시 저장 메일 · ' : '') + ({ new: '새 메일', reply: '답장', replyAll: '전체 답장', forward: '전달' }[cp.mode] || '새 메일');
  $('#cp-side').hidden = !state.thread || CPWIN || cp.float;
  $('#cp-from').innerHTML = fromOptions(from);
  $('#cp-to').value = snapshot?.to ?? to;
  $('#cp-cc').value = snapshot?.cc ?? cc;
  $('#cp-bcc').value = snapshot?.bcc ?? '';
  $$('#compose [data-cc]').forEach((r) => (r.hidden = !$('#cp-cc').value && !$('#cp-bcc').value));
  $('#cp-subject').value = snapshot?.subject ?? subject;
  $('#cp-editor').innerHTML = snapshot?.html ?? `<div>${body ? textToHtml(body) : '<br>'}</div><div><br></div>`;
  $('#cp-sig').innerHTML = snapshot?.sig ?? sigHtml(acc(from));
  syncSigBox();
  $('#cp-quote').hidden = true;
  $('#cp-msg').textContent = ''; $('#cp-msg').className = 'cp-msg';
  renderCpAtts();
  cp.prevView = $('#app').dataset.view;
  if (!cp.float) $('#app').dataset.view = 'read';
  $('#compose').hidden = false;
  $('#compose').classList.remove('min');
  const focusEl = $('#cp-to').value ? $('#cp-editor') : $('#cp-to');
  focusEl.focus();
  if (focusEl === $('#cp-editor')) { const r = document.createRange(); r.setStart($('#cp-editor'), 0); r.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(r); }
  if (snapshot) cp.dirty = true;
  // 원문 인용 (본문 속 그림 포함) — 늦게 채워짐
  cp.quotePending = null;
  if (cp.quoteHtml) showQuote();
  else if (m && mode !== 'new' && !snapshot) {
    cp.quotePending = (async () => {
      const q = await quoteParts(m, mode === 'forward');
      if (!cp.open) return;
      cp.quoteHtml = q.html; cp.quoteText = q.text;
      showQuote();
    })();
    await cp.quotePending;
  }
}

/* ───────── 서식 도구함 ───────── */
function bindToolbar(box, getEd) {
  box.addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); }); // 편집기 선택 유지
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const ed = getEd();
    if (b.dataset.pal) {
      showPop(b, paletteHtml(b.dataset.pal), (k) => {
        const [cmd, val] = k.split('|');
        format(ed, cmd, val);
        b.querySelector('.fmt-bar').style.background = val || 'transparent';
      });
      return;
    }
    if (b.dataset.fmt) format(ed, b.dataset.fmt);
  });
  box.addEventListener('change', (e) => { const sel = e.target.closest('select[data-fmt]'); if (sel) format(getEd(), sel.dataset.fmt, sel.value); });
}
const cpEditor = () => { const a = activeEditor(); return a && (a.el.id === 'cp-editor' || a.el.id === 'cp-sig') ? a : edMain; };

/* ───────── 쓰면서 메일 보기: 왼쪽 메일 · 오른쪽 쓰기 ───────── */
function setSplit(on) {
  on = on && cp.open && !cp.float && !CPWIN && innerWidth > 860;
  $('.pane-read').classList.toggle('split', on);
  $('#cp-side').textContent = on ? '쓰기만 크게' : '메일과 나란히';
  if (on) $('#app').dataset.view = 'read';
}

/* ───────── 별도 창에서 쓰기 (메일을 보면서 작성) ───────── */
const drafts = new Map();
window.__ybmTakeDraft = (id) => { const d = drafts.get(id); drafts.delete(id); return d; };
window.__ybmQueueSend = (job) => queueSend(job);
/** 쓰기 창을 창 닫기(X)로 닫았을 때: 내용을 받아 임시메일함에 자동 저장 */
window.__ybmRescue = (snap) => { let copy; try { copy = structuredClone(snap); } catch { copy = { ...snap, files: [] }; } setTimeout(() => rescueDraft(copy), 0); };
async function rescueDraft(snap) {
  if (cp.open) { toast('닫은 쓰기 창의 내용이 있습니다.', 0, { label: '열기', run: () => openCompose({ snapshot: snap }) }); return; }
  $('#compose').classList.add('prep');
  try {
    await openComposeHere({ snapshot: snap });
    // 닫힌 창의 첨부파일은 읽을 수 없을 수 있음 → 읽히는 것만
    const ok = [];
    for (const f of cp.files) { try { await f.slice(0, 1).arrayBuffer(); ok.push(f); } catch { /* 제외 */ } }
    const lost = cp.files.length - ok.length;
    cp.files = ok;
    const saved = await saveDraft({ quiet: true });
    const keep = { ...snapshotCompose(), draftId: cp.draftId, draftAccount: cp.draftAccount };
    cp.dirty = false;
    await closeCompose(true);
    if (saved) toast(`닫은 쓰기 창의 내용을 임시메일함에 저장했습니다.${lost ? ` (첨부 ${lost}개는 다시 넣어 주세요)` : ''}`, 9000, { label: '이어 쓰기', run: () => openCompose({ snapshot: keep }) });
    else toast('닫은 쓰기 창의 내용을 저장하지 못했습니다.', 0, { label: '열기', run: () => openCompose({ snapshot: keep }) });
  } finally { $('#compose').classList.remove('prep'); }
}
/** 지금 쓰는 메일을 새 창으로 떼어 냄 — 클릭 즉시 창을 열어야 팝업 차단을 피함 */
async function popOut(prepare) {
  const id = Math.random().toString(36).slice(2, 10);
  const b = pref.get('cpWin', null);
  const feat = b ? `popup=yes,width=${b.w},height=${b.h},left=${b.x},top=${b.y}` : `popup=yes,width=860,height=900,left=${Math.max(0, screenX + outerWidth - 900)},top=${Math.max(0, screenY + 40)}`;
  const w = window.open('', `ybm-cp-${id}`, feat);
  if (!w) { toast('팝업이 차단되었습니다. 주소창 오른쪽에서 팝업을 허용해 주세요.', 6000); return; }
  try { w.document.title = '메일 쓰기 – YB-Mail'; w.document.body.innerHTML = '<p style="font-family:sans-serif;color:#888;padding:20px">여는 중…</p>'; } catch { /* 무시 */ }
  $('#compose').classList.add('prep'); // 본 창에는 잠깐도 보이지 않게
  try {
    if (prepare) await prepare();
    if (cp.quotePending) await cp.quotePending;
  } catch (e) { $('#compose').classList.remove('prep'); w.close(); fail(e, 'popout'); return; }
  if (!cp.open) { $('#compose').classList.remove('prep'); w.close(); return; }
  drafts.set(id, snapshotCompose());
  cp.dirty = false;
  await closeCompose(true);
  $('#compose').classList.remove('prep');
  w.location.href = `${location.pathname}?cpwin=${id}${DEMO ? '&demo' : ''}`;
}
/* ───────── 원문: 포함(on) · 직접 편집(edit) · 빼기(off) ───────── */
function showQuote() {
  cp.quoteOrig = cp.quoteOrig || { html: cp.quoteHtml, text: cp.quoteText };
  setQuoteMode('on');
}
function renderQuoteView(open = false) {
  const v = $('#cp-quote-view');
  v.hidden = !open;
  $('#cpq-toggle').textContent = `${open ? '▾' : '▸'} 원문 포함됨 (눌러서 ${open ? '접기' : '보기'})`;
  if (!open) return;
  // 원문 서식(style)이 앱 화면에 번지지 않도록 별도 틀 안에 표시
  const f = document.createElement('iframe');
  f.className = 'm-frame';
  f.setAttribute('sandbox', 'allow-same-origin');
  f.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><style>${FRAME_CSS}</style></head><body>${cp.quoteHtml}</body></html>`;
  f.onload = () => { const d = f.contentDocument; if (d) f.style.height = Math.max(60, d.documentElement.scrollHeight + 4) + 'px'; };
  v.replaceChildren(f);
}
function setQuoteMode(mode) {
  const box = $('#cp-quote');
  const ed = $('#cp-quote-edit');
  if (cp.quoteMode === 'edit' && mode !== 'edit') { cp.quoteHtml = `<div class="gmail_quote">${ed.innerHTML}</div>`; cp.quoteText = htmlToText(ed.innerHTML); }
  cp.quoteMode = mode;
  box.hidden = !cp.quoteOrig && !cp.quoteHtml;
  box.dataset.mode = mode;
  $('#cpq-toggle').hidden = mode !== 'on';
  $('#cpq-edit').hidden = mode !== 'on';
  $('#cpq-remove').hidden = mode === 'off';
  $('#cpq-restore').hidden = mode !== 'off';
  ed.hidden = mode !== 'edit';
  if (mode === 'on') renderQuoteView(false);
  else $('#cp-quote-view').hidden = true;
  if (mode === 'edit') { ed.innerHTML = sanitize(cp.quoteHtml); if (!edQuote) edQuote = setupEditor(ed); }
  $('#cpq-off-note').hidden = mode !== 'off';
}
/** 지금 보낼 원문 (모드 반영) */
function currentQuote() {
  if (cp.quoteMode === 'off') return { html: '', text: '' };
  if (cp.quoteMode === 'edit') { const ed = $('#cp-quote-edit'); return { html: `<div class="gmail_quote">${ed.innerHTML}</div>`, text: htmlToText(ed.innerHTML) }; }
  return { html: cp.quoteHtml, text: cp.quoteText };
}
let edQuote = null;
function syncSigBox() { $('#cp-sigwrap').classList.toggle('empty', !$('#cp-sig').textContent.trim() && !$('#cp-sig img')); }

function renderCpAtts() {
  const all = [...cp.origAtts.map((x, i) => (x.keep ? { name: x.filename, size: x.size, type: x.mimeType, k: `o${i}` } : null)).filter(Boolean),
    ...cp.files.map((f, i) => ({ name: f.name, size: f.size, type: f.type, k: `f${i}` }))];
  $('#cp-atts').innerHTML = all.map((x) => `<span class="att"><span class="a-ic">${fileIcon(x.type, x.name)}</span><span class="a-nm">${esc(x.name)}</span><span class="a-sz">${sizeText(x.size)}</span><button class="a-x" data-rm="${x.k}" title="빼기" aria-label="빼기">✕</button></span>`).join('');
  $('#cp-atts').hidden = !all.length;
}
function addFiles(list) {
  for (const f of list) cp.files.push(f);
  cp.dirty = true;
  renderCpAtts();
}

async function closeCompose(force = false) {
  if (!force && cp.dirty) {
    const r = await askUnsaved();
    if (r === 'cancel') return false;
    if (r === 'save' && !(await saveDraft())) return false;
  }
  cp.open = false;
  setSplit(false);
  if (CPWIN) { cp.dirty = false; window.close(); return; }
  $('#compose').hidden = true;
  $('#suggest').hidden = true;
  edMain?.hide(); edSig?.hide();
  if (!cp.float && innerWidth <= 860) $('#app').dataset.view = state.thread ? 'read' : cp.prevView || 'list';
  return true;
}

function snapshotCompose() {
  return {
    account: cp.account,
    from: $('#cp-from').value, to: $('#cp-to').value, cc: $('#cp-cc').value, bcc: $('#cp-bcc').value, subject: $('#cp-subject').value,
    html: $('#cp-editor').innerHTML, sig: $('#cp-sig').innerHTML,
    mode: cp.mode, threadId: cp.threadId, inReplyTo: cp.inReplyTo, references: cp.references, quoteHtml: currentQuote().html, quoteText: currentQuote().text,
    files: [...cp.files], origAtts: cp.origAtts.map((x) => ({ ...x })),
    draftId: cp.draftId, draftAccount: cp.draftAccount,
  };
}

const cpSay = (t, err) => { const el = $('#cp-msg'); el.textContent = t || ''; el.className = 'cp-msg' + (err ? ' err' : ''); };

/** 쓰기 창 내용 → 메일 원문 (보내기·임시 저장 공용) */
async function buildMessage({ draft = false } = {}) {
  const from = $('#cp-from').value;
  const fields = { to: $('#cp-to').value, cc: $('#cp-cc').value, bcc: $('#cp-bcc').value };
  const all = Object.values(fields).flatMap(parseAddrList);
  const bad = all.filter((x) => !validEmail(x.email));
  if (!draft && !all.length) { $('#cp-to').focus(); throw new Error('받는 사람을 입력하세요.'); }
  if (!draft && bad.length) throw new Error(`주소 확인: ${bad.map((x) => x.email).join(', ')}`);
  if (isOff(from)) throw new Error(`${from} 연결이 필요합니다. 왼쪽 '연결'을 누른 뒤 다시 시도하세요.`);
  const subject = $('#cp-subject').value.trim();
  const snap = snapshotCompose();
  const a = acc(from);
  cpSay('첨부 준비 중…');
  const attachments = [];
  for (const f of cp.files) attachments.push({ name: f.name, type: f.type || 'application/octet-stream', bytes: new Uint8Array(await f.arrayBuffer()) });
  for (const x of cp.origAtts.filter((o) => o.keep)) {
    const data = x.data || await gm.getAttachment(x.account, x.msgId, x.attachmentId, { name: x.filename, size: x.size });
    attachments.push({ name: x.filename, type: x.mimeType, bytes: b64ToBytes(data) });
  }
  const editorHtml = $('#cp-editor').innerHTML;
  const sig = $('#cp-sig').innerHTML.trim();
  const sigOn = $('#cp-sig').textContent.trim() || $('#cp-sig img');
  const STYLE = `font-family:${MAIL_FONT};font-size:14.5px;line-height:1.6;color:#222`;
  // 받는 사람 화면: 내 글 → 서명 → (원문)
  const q = currentQuote();
  const combined = `<div class="ybm-body" style="${STYLE}">${editorHtml}</div>` +
    (sigOn ? `<br><div class="ybm-signature" style="${STYLE}">${sig}</div>` : '') +
    (q.html ? `<br>${q.html}` : '');
  const { html, inline } = extractInline(combined);
  const total = [...attachments, ...inline].reduce((n, f) => n + f.bytes.length, 0);
  if (total > 24 * 1024 * 1024) throw new Error(`첨부·그림 합계 ${sizeText(total)} — Gmail 한도(25MB)를 넘습니다.`);
  const plain = [htmlToText(editorHtml), sigOn ? htmlToText(sig) : '', q.text].filter(Boolean).join('\n\n');
  const sameThread = from === cp.account;
  const raw = buildRaw({
    from: { name: a.name, email: from }, ...fields, subject, text: plain, html,
    inReplyTo: sameThread ? cp.inReplyTo : '', references: sameThread ? cp.references : '', attachments, inline,
  });
  return { from, fields, subject, raw, threadId: sameThread ? cp.threadId : null, snap };
}

async function sendCompose() {
  const btn = $('#cp-send');
  if (!$('#cp-subject').value.trim() && !confirm('제목 없이 보낼까요?')) return;
  btn.disabled = true;
  try {
    const m = await buildMessage();
    learn(m.fields.to, 3); learn(m.fields.cc, 2); learn(m.fields.bcc, 1);
    const draft = cp.draftId ? { id: cp.draftId, account: cp.draftAccount } : null;
    cp.dirty = false;
    await closeCompose(true);
    queueSend({ from: m.from, raw: m.raw, threadId: m.threadId, subject: m.subject || '(제목 없음)', snap: m.snap, draft });
  } catch (e) {
    cpSay(e.message || '보내기 준비 실패', true);
    if (e instanceof auth.AuthError) fail(e, 'send');
  } finally { btn.disabled = false; }
}

/** 임시 저장 (Gmail 임시보관함 = 임시메일함) */
async function saveDraft({ quiet = false } = {}) {
  const btn = $('#cp-draft');
  btn.disabled = true;
  try {
    const m = await buildMessage({ draft: true });
    if (cp.draftId && cp.draftAccount !== m.from) { await gm.deleteDraft(cp.draftAccount, cp.draftId).catch(() => {}); cp.draftId = null; }
    const r = cp.draftId ? await gm.updateDraft(m.from, cp.draftId, m.raw, m.threadId) : await gm.createDraft(m.from, m.raw, m.threadId);
    cp.draftId = r.id; cp.draftAccount = m.from;
    cp.dirty = false;
    cpSay(`임시 저장됨 ${new Date().toTimeString().slice(0, 5)}`);
    if (!quiet) toast('임시메일함에 저장했습니다.');
    if (state.folder.label === 'DRAFT') loadList({ silent: true });
    return true;
  } catch (e) {
    cpSay(e.message || '임시 저장 실패', true);
    if (e instanceof auth.AuthError) fail(e, 'draft');
    return false;
  } finally { btn.disabled = false; }
}

/** 저장하지 않은 메일 닫기: 임시 저장 / 저장 안 함 / 취소 */
function askUnsaved() {
  return new Promise((res) => {
    const w = modal(`<h3>작성 중인 메일이 있습니다</h3>
      <p class="modal-tip">임시메일함에 저장하면 나중에 이어 쓸 수 있습니다.</p>
      <div class="modal-foot"><button class="btn-ghost" data-r="cancel">취소</button><button class="btn-ghost danger-ghost" data-r="discard">저장 안 함</button><button class="btn-primary" data-r="save">임시 저장</button></div>`);
    w.classList.add('modal-sm');
    const done = (r) => { w.remove(); document.removeEventListener('keydown', key, true); res(r); };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done('cancel'); } };
    document.addEventListener('keydown', key, true);
    w.addEventListener('click', (e) => { const b = e.target.closest('[data-r]'); if (b) done(b.dataset.r); else if (e.target === w) done('cancel'); });
    $('[data-r="save"]', w).focus();
  });
}

/** 임시메일함의 메일을 쓰기 창으로 */
async function openDraftMsg(m, thread) {
  try {
    toast('임시 저장 메일 여는 중…', 0);
    const draftId = await gm.draftIdOf(m.account, m.id);
    let html = m.html || `<div>${textToHtml(m.text || '')}</div>`;
    html = await inlineCid(m, html);
    const d = new DOMParser().parseFromString(html, 'text/html');
    const sigEl = d.querySelector('.ybm-signature');
    const quoteEl = d.querySelector('.gmail_quote');
    sigEl?.remove(); quoteEl?.remove();
    const bodyEl = d.querySelector('.ybm-body');
    let body = (bodyEl ? bodyEl.innerHTML : d.body.innerHTML).replace(/(<br\s*\/?>\s*)+$/i, '');
    const others = (thread?.messages || []).filter((x) => x.id !== m.id && !x.labelIds.includes('DRAFT'));
    $('#toast').hidden = true;
    await openComposeHere({ snapshot: {
      account: m.account, from: m.account, to: m.to, cc: m.cc, bcc: m.bcc, subject: m.subject, html: body || '<div><br></div>', sig: sigEl ? sigEl.innerHTML : '',
      mode: others.length ? 'reply' : 'new', threadId: others.length ? m.threadId : null, inReplyTo: m.inReplyTo, references: m.references,
      quoteHtml: quoteEl ? quoteEl.outerHTML : '', quoteText: quoteEl ? htmlToText(quoteEl.outerHTML) : '',
      files: [], origAtts: m.attachments.filter((x) => !x.contentId || !html.includes('data:')).filter((x) => !x.inline).map((x) => ({ ...x, msgId: m.id, account: m.account, keep: true })),
      draftId, draftAccount: m.account,
    } });
    cp.dirty = false;
    cpSay('임시 저장된 메일을 열었습니다.');
  } catch (e) { fail(e, 'draft-open'); }
}
/** 임시메일함에서 지우기 (되돌릴 수 없음) */
async function deleteDraftItems(items) {
  if (!confirm(`임시 저장 메일 ${items.length}개를 지울까요? (되돌릴 수 없습니다)`)) return;
  dropItems(items);
  let n = 0;
  for (const t of items) {
    try {
      const th = await gm.getThread(t.account, t.id, { force: true });
      for (const m of th.messages.filter((x) => x.labelIds.includes('DRAFT'))) {
        const id = await gm.draftIdOf(t.account, m.id);
        if (id) { await gm.deleteDraft(t.account, id); n++; }
      }
    } catch (e) { fail(e, 'draft-del'); }
  }
  toast(`임시 저장 메일 ${n}개를 지웠습니다.`);
}
/** 임시메일함 목록에서 누르면 바로 쓰기 창으로 */
async function openDraftItem(t) {
  state.checked = new Set([t.key]); state.anchor = t.key; state.cursor = t.key; state.base = new Set(); state.sel = t.key;
  renderList();
  if (usePopup()) { popOut(() => loadDraftItem(t)); return; }
  return loadDraftItem(t);
}
async function loadDraftItem(t) {
  try {
    const th = await gm.getThread(t.account, t.id, { force: true });
    const drafts = th.messages.filter((m) => m.labelIds.includes('DRAFT'));
    if (!drafts.length) { toast('임시 저장 메일을 찾지 못했습니다.'); return; }
    state.thread = th;
    await openDraftMsg(drafts[drafts.length - 1], th);
  } catch (e) { fail(e, 'draft'); }
}
async function deleteDraftMsg(m) {
  if (!confirm('이 임시 저장 메일을 지울까요?')) return;
  try {
    const id = await gm.draftIdOf(m.account, m.id);
    if (id) await gm.deleteDraft(m.account, id);
    toast('임시 저장 메일을 지웠습니다.');
    const t = current();
    if (t) { const th = await gm.getThread(t.account, t.id, { force: true }).catch(() => null); if (th?.messages.length) { state.thread = th; renderReader(); } else dropItems([t]); }
  } catch (e) { fail(e, 'draft-del'); }
}

/* ───────── 발송 취소 (보내기 후 최대 30초 대기) ───────── */
const outbox = [];
function queueSend(job) {
  // 별도 창에서 보낸 경우: 본 창이 발송 취소 막대를 맡고 이 창은 닫음
  if (CPWIN && window.opener && !window.opener.closed && window.opener.__ybmQueueSend) {
    try { window.opener.__ybmQueueSend(job); cp.dirty = false; window.close(); return; } catch { /* 본 창이 없으면 여기서 처리 */ }
  }
  job.id = Math.random().toString(36).slice(2);
  job.deadline = Date.now() + state.undoSec * 1000;
  outbox.push(job);
  if (state.undoSec <= 0) { flushSend(job); return; }
  job.timer = setTimeout(() => flushSend(job), state.undoSec * 1000);
  renderSendbar();
}
async function flushSend(job) {
  const i = outbox.indexOf(job);
  if (i < 0) return;
  clearTimeout(job.timer);
  outbox.splice(i, 1);
  renderSendbar();
  try {
    await gm.sendMime(job.from, job.raw, job.threadId);
    if (job.draft) gm.deleteDraft(job.draft.account, job.draft.id).catch(() => {});
    toast(`보냈습니다: ${job.subject}`);
    if (state.thread && job.threadId && state.thread.id === job.threadId) { await gm.fetchFull(job.from, job.threadId, { force: true }); if (state.sel) openThread(state.sel); }
    else if (state.folder.label === 'SENT') loadList({ silent: true });
  } catch (e) {
    fail(e, 'send');
    toast(`보내지 못했습니다: ${job.subject}`, 0, { label: '다시 쓰기', run: () => openCompose({ snapshot: job.snap }) });
  }
}
function cancelSend(id) {
  const job = outbox.find((j) => j.id === id);
  if (!job) return;
  clearTimeout(job.timer);
  outbox.splice(outbox.indexOf(job), 1);
  renderSendbar();
  openCompose({ snapshot: job.snap });
  toast('발송을 취소했습니다. 메일을 다시 열었습니다.');
}
function renderSendbar() {
  const bar = $('#sendbar');
  bar.hidden = !outbox.length;
  bar.innerHTML = outbox.map((j) => {
    const left = Math.max(0, Math.ceil((j.deadline - Date.now()) / 1000));
    const pct = Math.max(0, Math.min(100, ((j.deadline - Date.now()) / (state.undoSec * 1000)) * 100));
    return `<button class="sb-item" data-cancel="${j.id}" title="눌러서 발송 취소"><span class="sb-t"><b>메일 발송 취소:</b> ${esc(j.subject)}</span><span class="sb-s">${left}초</span><i style="width:${pct}%"></i></button>`;
  }).join('');
}
setInterval(() => { if (outbox.length) renderSendbar(); }, 500);
window.addEventListener('beforeunload', (e) => {
  const opener = CPWIN && window.opener && !window.opener.closed;
  if (outbox.length || (cp.open && cp.dirty && !opener)) { e.preventDefault(); e.returnValue = ''; }
});
// 별도 쓰기 창: 창 닫기(X)로 닫히면 본 창이 내용을 임시 저장 / 창 크기·위치 기억
if (CPWIN) {
  window.addEventListener('pagehide', () => {
    try { pref.set('cpWin', { w: outerWidth, h: outerHeight, x: screenX, y: screenY }); } catch { /* 무시 */ }
    try { if (cp.open && cp.dirty && window.opener && !window.opener.closed) window.opener.__ybmRescue(snapshotCompose()); } catch { /* 무시 */ }
  });
}

/* 받는 사람 자동 완성: 주고받은 기록 + 주소록(학교 디렉터리·내 연락처·기타 연락처) */
let sugTarget = null, sugIdx = 0, sugSeq = 0, sugTimer = 0;
const sugTerm = (v) => v.slice(Math.max(v.lastIndexOf(','), v.lastIndexOf(';')) + 1).trim();
/** 이름 동그라미 글자: 한글 이름은 뒤 두 글자(김남수 → 남수), 영문은 머리글자 */
function initials(name, email) {
  const n = String(name || '').replace(/["']/g, '').trim();
  if (/^[가-힣]{2,4}$/.test(n)) return n.length >= 3 ? n.slice(-2) : n; // 사람 이름
  const w = n.split(/\s+/).filter(Boolean);
  if (w.length && /^[가-힣]/.test(w[0])) return w[0].slice(0, 2); // '학사팀 박○○' → 학사
  if (w.length) return (w[0][0] + (w[1]?.[0] || '')).toUpperCase();
  return (email || '?')[0].toUpperCase();
}
function hlName(text, term) {
  const i = text.toLowerCase().indexOf(term.toLowerCase());
  if (!term || i < 0) return esc(text);
  return `${esc(text.slice(0, i))}<b>${esc(text.slice(i, i + term.length))}</b>${esc(text.slice(i + term.length))}`;
}
const peopleAccs = () => connected().filter((a) => auth.hasPeople(a.email));
const peopleMissing = () => connected().filter((a) => !auth.hasPeople(a.email) && !pref.get(`peopleSkip-${a.email}`, false));
function rankSuggest(term, remote) {
  const t = term.toLowerCase();
  const map = new Map();
  for (const [e, c] of contacts) if (e.includes(t) || (c.n || '').toLowerCase().includes(t)) map.set(e, { email: e, name: c.n || '', photo: '', c: c.c, src: 'mail' });
  for (const r of remote) {
    const x = map.get(r.email) || { email: r.email, name: '', photo: '', c: 0, src: r.source };
    if (r.name && (!x.name || x.src === 'mail')) x.name = r.name;
    if (r.photo && !x.photo) x.photo = r.photo;
    if (x.src === 'mail') x.src = r.source;
    map.set(r.email, x);
  }
  const score = (x) => Math.min(x.c, 50) * 2 + ((x.name || '').toLowerCase().startsWith(t) || x.email.startsWith(t) ? 6 : 0) + (x.src === 'dir' || x.src === 'contact' ? 1 : 0);
  return [...map.values()].sort((a, b) => score(b) - score(a) || (a.name || a.email).localeCompare(b.name || b.email, 'ko')).slice(0, 12);
}
function renderSuggest(input, term, list) {
  const box = $('#suggest');
  const miss = peopleMissing();
  if (!list.length && !miss.length) { box.hidden = true; return; }
  sugTarget = input;
  sugIdx = Math.min(sugIdx, Math.max(0, list.length - 1));
  box.innerHTML = list.map((x, i) => `<li data-e="${esc(x.email)}" data-n="${esc(x.name)}" class="sug${i === sugIdx ? ' on' : ''}">
      <span class="sug-av" style="background:${colorOf(x.email)}">${x.photo ? `<img src="${esc(x.photo)}" alt="" referrerpolicy="no-referrer" loading="lazy" onerror="this.remove()">` : ''}<i>${esc(initials(x.name, x.email))}</i></span>
      <span class="sug-tx"><span class="sug-n">${hlName(x.name || x.email, term)}</span>${x.name ? `<small>${hlName(x.email, term)}</small>` : ''}</span></li>`).join('')
    + (list.length ? '' : '<li class="sug-none">주고받은 기록에 없는 이름입니다</li>')
    + miss.map((a) => `<li class="sug-enable" data-people="${esc(a.email)}" title="계정마다 한 번 동의(읽기 전용)">🔍 <b>${esc(accLabel(a))}</b> 주소록에서도 찾기 — 켜기<span class="sug-x" data-skip="${esc(a.email)}" title="다시 묻지 않기">✕</span></li>`).join('');
  const r = input.getBoundingClientRect();
  box.style.left = `${Math.max(8, Math.min(r.left, innerWidth - 400))}px`;
  box.style.top = `${r.bottom + 4}px`;
  box.style.maxHeight = `${Math.max(160, innerHeight - r.bottom - 16)}px`;
  box.hidden = false;
}
function suggest(input) {
  const term = sugTerm(input.value);
  const box = $('#suggest');
  clearTimeout(sugTimer);
  const seq = ++sugSeq;
  if (!term) { box.hidden = true; return; }
  sugIdx = 0;
  renderSuggest(input, term, rankSuggest(term, []));
  const accsP = peopleAccs();
  if (!accsP.length) return;
  sugTimer = setTimeout(async () => {
    const res = (await Promise.all(accsP.map((a) => people.search(a.email, term, auth.grantedScopes(a.email)).catch(() => [])))).flat();
    if (seq !== sugSeq || sugTerm(input.value) !== term || document.activeElement !== input) return;
    renderSuggest(input, term, rankSuggest(term, res));
  }, 200);
}
async function enablePeople(email) {
  $('#suggest').hidden = true;
  try {
    let ok;
    try { ok = await auth.grantPeople(email); } catch (e) {
      // 학교 관리자 정책으로 디렉터리 권한이 막혔으면 연락처만이라도
      if (!/관리자|admin/i.test(e.message)) throw e;
      ok = await auth.grantPeople(email, PEOPLE_SCOPES.slice(0, 2));
      toast('학교 디렉터리 검색은 관리자 정책으로 막혀 있어, 연락처만 검색합니다.', 6000);
    }
    if (!ok) { toast(DESK ? '주소록 권한을 받지 못했습니다. 최신 설치판(1.2.0 이상)이 필요합니다.' : '주소록 권한 항목이 체크되지 않았습니다.', 6000); return; }
    toast(`${email} 주소록 검색을 켰습니다.`);
    if (sugTarget) { sugTarget.focus(); suggest(sugTarget); }
  } catch (e) { toast(`주소록 연결 실패: ${e.message}`, 6000); }
}
function pickSuggest(li, ev) {
  const input = sugTarget;
  if (!input || !li) return;
  if (ev?.target.closest?.('[data-skip]')) { pref.set(`peopleSkip-${li.dataset.people}`, true); suggest(input); return; }
  if (li.dataset.people) { enablePeople(li.dataset.people); return; }
  if (!li.dataset.e) return;
  const v = input.value;
  const cut = Math.max(v.lastIndexOf(','), v.lastIndexOf(';'));
  const addr = li.dataset.n ? `${li.dataset.n} <${li.dataset.e}>` : li.dataset.e;
  input.value = (cut >= 0 ? v.slice(0, cut + 1) + ' ' : '') + addr + ', ';
  if (li.dataset.n) learn(addr, 1); // 고른 사람은 다음에 먼저
  $('#suggest').hidden = true;
  input.focus();
}

/* ───────── 처음 설정·계정 연결 화면 ───────── */
function gate(kind) {
  const g = $('#gate');
  const card = $('#gate-card');
  if (!kind) { g.hidden = true; return; }
  g.hidden = false;
  const icon = '<img src="icons/icon.svg" alt="" width="72" height="72" />';
  if (kind === 'client') {
    card.innerHTML = `${icon}<h2>YB-Mail 처음 설정</h2>
      <p>Google Cloud에서 만든 <b>OAuth 클라이언트 ID</b>를 붙여넣으세요.<br>(한 번만 하면 이 기기에 기억됩니다)</p>
      <input id="gate-cid" placeholder="123456789-xxxx.apps.googleusercontent.com" />
      <button class="btn-primary" id="gate-cid-ok">저장</button>
      <p class="gate-msg" id="gate-msg"></p>`;
  } else if (kind === 'add') {
    card.innerHTML = `${icon}<h2>YB-Mail</h2>
      <p>학교 계정과 개인 계정을 차례로 추가하면<br>두 계정 메일을 한 화면에서 봅니다.${DESK ? '<br><small>누르면 기본 브라우저에서 Google 로그인 창이 열립니다.</small>' : ''}</p>
      <button class="btn-primary" id="gate-add">Google 계정 추가</button>
      <p class="gate-msg" id="gate-msg"></p>
      <button class="btn-text" id="gate-cid-reset">클라이언트 ID 다시 입력</button>`;
  } else if (kind === 'connect') {
    card.innerHTML = `${icon}<h2>계정 연결</h2>
      <p>${DESK ? '계정마다 <b>연결</b>을 누르면 기본 브라우저에서 Google 로그인 창이 열립니다.<br>로그인 후 YB-Mail로 돌아오면 됩니다(이후 자동 유지).' : (auth.keepOn() ? '계정마다 <b>연결</b>을 한 번 누르고 Google 동의를 마치면, 이후에는 이 기기에서 계속 연결됩니다.' : '연결은 1시간마다 새로 받습니다(⚙ → 연결 유지 설정으로 계속 연결 가능).<br>계정마다 <b>연결</b>을 눌러 주세요.')}</p>
      <div class="gate-accs">${accs().map((a) => `<div class="gate-acc" style="--acc:${a.color}"><span>${esc(a.email)}</span>${auth.token(a.email) ? '<b class="ok">✓ 연결됨</b>' : `<button class="btn-primary" data-reconnect="${esc(a.email)}">연결</button>`}</div>`).join('')}</div>
      <p class="gate-msg" id="gate-msg"></p>
      <button class="btn-text" id="gate-skip">저장된 메일만 보기 (연결 없이 열기)</button>`;
  }
}
function gateMsg(t) { const el = $('#gate-msg'); if (el) el.textContent = t || ''; }

async function doReconnect(email) {
  try {
    await auth.reconnect(email);
    toast(`${email} 연결됨`);
    afterConnect();
  } catch (e) { gateMsg(e.message); toast(e.message, 6000); }
}
async function doAdd() {
  try {
    const email = await auth.addAccount();
    toast(`${email} 추가됨`);
    afterConnect();
  } catch (e) { gateMsg(e.message); toast(e.message, 6000); }
}
let started = false, gateSkipped = false;
function afterConnect() {
  renderBanner();
  renderSide();
  if (!accs().length) { gate('add'); return; }
  if (!connected().length && !gateSkipped) { gate('connect'); }
  else if (!$('#gate').hidden && accs().some((a) => !auth.token(a.email)) && !gateSkipped) gate('connect');
  else gate(null);
  if (!started) { started = true; selectFolder(state.folder.scope, state.folder.label); }
  else loadList({ silent: true });
  if (connected().length) { refreshCounts(); setTimeout(runPrefetch, 2500); setTimeout(checkNewMail, 1500); }
  syncNotifAsk();
}

/* ───────── 설정 메뉴 ───────── */
let installEvt = null;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: minimal-ui)').matches || navigator.standalone;
const inAppBrowser = () => /Electron|Claude/i.test(navigator.userAgent); // Claude 앱 안의 브라우저 등 (설치 불가)
let installedApp = false;
installEvt = window.__bip || null;
/** 프로그램 창으로 열려 있지 않으면 [설치하기] 단추 표시 (브라우저가 설치 안내를 안 줘도 방법 안내) */
function syncInstall() { const off = isStandalone() || installedApp || !!CPWIN || !!DESK; for (const id of ['#btn-install', '#btn-install2']) { const b = $(id); if (b) b.hidden = off; } }
window.addEventListener('ybm-bip', () => { installEvt = window.__bip; syncInstall(); });
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; syncInstall(); });
window.addEventListener('appinstalled', () => { installEvt = null; installedApp = true; syncInstall(); toast('YB-Mail을 프로그램으로 설치했습니다. 바탕화면·시작 메뉴에서 여세요.', 7000); });
(async () => { try { const r = await navigator.getInstalledRelatedApps?.(); if (r?.length) { installedApp = true; syncInstall(); } } catch { /* 무시 */ } })();
async function doInstall() {
  if (installEvt) {
    installEvt.prompt();
    const r = await installEvt.userChoice.catch(() => ({ outcome: 'dismissed' }));
    if (r.outcome !== 'accepted') toast('설치를 취소했습니다. 언제든 [설치하기]를 다시 누르면 됩니다.');
    installEvt = null; window.__bip = null;
    return;
  }
  const url = location.origin + location.pathname;
  if (inAppBrowser()) {
    try { await navigator.clipboard.writeText(url); } catch { /* 무시 */ }
    await askChoice('설치하기', `<p class="modal-tip">지금 화면(Claude 앱 안의 브라우저)에서는 프로그램 설치가 되지 않습니다.<br><b>Chrome</b>이나 <b>Edge</b>를 열고 주소창에 아래 주소를 붙여넣은 뒤 [설치하기]를 누르세요. (주소는 복사해 두었습니다)</p><p class="inst-url">${esc(url)}</p>`, [['ok', '확인', 'btn-primary']]);
    return;
  }
  await askChoice('설치하기', `<p class="modal-tip">브라우저가 아직 설치 준비를 알려 주지 않았습니다. 아래 방법으로 바로 설치할 수 있습니다.</p>
    <ol class="inst-steps"><li><b>Chrome</b>: 주소창 오른쪽 끝의 <b>설치 아이콘(⊕ 모니터 모양)</b> 누르기<br>또는 메뉴 <b>⋮ → 캐스팅, 저장, 공유 → 페이지를 앱으로 설치</b><br>그 항목이 없으면 <b>⋮ → 캐스팅, 저장, 공유 → 바로가기 만들기… → '창으로 열기' 체크 → 만들기</b> (같은 프로그램 창으로 설치됨)</li>
    <li><b>Edge</b>: 메뉴 <b>… → 앱 → 이 사이트를 앱으로 설치</b></li>
    <li>이미 설치했다면: 바탕화면·시작 메뉴의 <b>YB-Mail</b> 아이콘으로 여세요.</li></ol>`, [['ok', '확인', 'btn-primary']]);
}

/* ───────── 새 메일 알림 (받은편지함만, 앱이 열려 있는 동안) ───────── */
const notif = {
  on: pref.get('notifOn', true),
  seen: new Set(pref.get('notifSeen', [])), // 이미 본(알린) 대화 key
  primed: new Set(),                          // 첫 확인을 마친 계정 (켜자마자 예전 메일로 알림 폭탄 방지)
  busy: false,
};
const notifSupported = () => 'Notification' in window;
function syncNotifAsk() {
  const ask = $('#notif-ask');
  ask.hidden = !(notif.on && notifSupported() && Notification.permission === 'default' && !pref.get('notifLater', false) && connected().length && !CPWIN);
}
async function enableNotif() {
  if (!notifSupported()) { toast('이 브라우저는 알림을 지원하지 않습니다.'); return false; }
  const p = await Notification.requestPermission();
  if (p === 'granted') { notif.on = true; pref.set('notifOn', true); toast('새 메일 알림을 켰습니다.'); }
  else toast('알림이 차단되어 있습니다. 주소창 왼쪽 자물쇠(사이트 설정) → 알림 → 허용으로 바꿔 주세요.', 9000);
  syncNotifAsk();
  return p === 'granted';
}
function saveSeen() { pref.set('notifSeen', [...notif.seen].slice(-800)); }
async function checkNewMail() {
  if (notif.busy || CPWIN) return; // 알림을 꺼도 새 메일 수(작업표시줄 숫자)는 셈
  notif.busy = true;
  try {
    for (const a of connected()) {
      const r = await gm.listThreads(a.email, { labelIds: ['INBOX'], q: 'is:unread', max: 15 }).catch(() => null);
      if (!r) continue;
      const fresh = r.threads.filter((t) => !notif.seen.has(`${t.key}|${t.count}`));
      r.threads.forEach((t) => notif.seen.add(`${t.key}|${t.count}`));
      if (!notif.primed.has(a.email)) { notif.primed.add(a.email); continue; } // 첫 확인은 기록만
      if (!fresh.length) continue;
      addNewMail(fresh.length);
      state.unread[a.email] = await gm.unreadCount(a.email, 'INBOX').catch(() => state.unread[a.email]);
      renderSide();
      if (state.folder.label === 'INBOX' && (state.folder.scope === 'all' || state.folder.scope === a.email)) loadList({ silent: true });
      if (notif.on && notifSupported() && Notification.permission === 'granted' && !(document.hasFocus() && document.visibilityState === 'visible')) {
        for (const t of fresh.slice(0, 3).reverse()) showMailNotif(a, t);
        if (fresh.length > 3) new Notification(`YB-Mail · ${accLabel(a)}`, { body: `새 메일 ${fresh.length}통이 왔습니다.`, icon: 'icons/icon-192.png', tag: `ybm-many-${a.email}` });
      }
    }
    saveSeen();
  } finally { notif.busy = false; }
}
function showMailNotif(a, t) {
  const who = gm.shortName(t.from) || t.senders[0] || '보낸 사람';
  const n = new Notification(`${who} · ${accLabel(a)}`, {
    body: `${t.subject}\n${t.snippet}`.slice(0, 180),
    icon: 'icons/icon-192.png',
    badge: 'icons/favicon-64.png',
    tag: t.key,
    silent: false,
  });
  n.onclick = async () => {
    DESK?.show().catch(() => {});
    window.focus();
    n.close();
    if (!state.items.some((x) => x.key === t.key)) { state.items.unshift(t); renderList(); }
    openThread(t.key, { scroll: true });
  };
}

let deskInfo = {};
async function openMenu(anchor) {
  const usage = await cache.usage();
  if (DESK) deskInfo = await DESK.info().catch(() => ({}));
  showPop(anchor, `
    <div class="pop-row">화면 <select id="m-theme" class="sel"><option value="system">기기 설정 따름</option><option value="light">밝게</option><option value="dark">어둡게</option></select></div>
    ${mi('img', `${state.showImages ? '☑' : '☐'} 메일 속 외부 그림 바로 표시`)}
    ${mi('notif', `${notif.on && notifSupported() && Notification.permission === 'granted' ? '☑' : '☐'} 새 메일 알림 (받은편지함)`)}
    <hr>
    ${mi('aiset', `번역 설정 (Google·AI)${ai.hasGKey() || ai.hasKey() ? '' : ' — 키 필요'}`, { icon: '🌐' })}
    ${mi('bodydark', `${pref.get('bodyDark', true) ? '☑' : '☐'} 다크 모드에서 메일 본문도 어둡게`, { icon: '🌙' })}
    ${mi('cpmode', `${pref.get('cpMode', 'popup') === 'popup' ? '☑' : '☐'} 메일 쓰기는 별도 창으로 (끄면 읽기 영역 안에서)`, { icon: '🗗' })}
    ${mi('sig', '서명 만들기·고치기', { icon: '✍' })}
    ${mi('acc', '계정 설정 (이름·색·순서)', { icon: '👤' })}
    ${DESK ? '' : mi('keep', `연결 유지 설정${auth.keepOn() ? ' — 켜짐' : ' — 1시간마다 연결 중'}`, { icon: '🔑' })}
    ${mi('filters', '필터 관리 (내용 필터·차단)', { icon: '🧹' })}
    ${mi('blocked', '차단한 주소 (스팸 필터)', { icon: '⛔' })}
    ${connected().map((a) => mi(`people:${a.email}`, `${auth.hasPeople(a.email) ? '☑' : '☐'} 주소록 검색 · ${esc(accLabel(a))}`, { icon: '🔍' })).join('')}
    ${mi('add', '계정 추가', { icon: '＋' })}
    <div class="pop-row">발송 취소 대기 <select id="m-undo" class="sel"><option value="0">끄기</option><option value="5">5초</option><option value="10">10초</option><option value="20">20초</option><option value="30">30초 (최대)</option></select></div>
    <hr>
    <div class="pop-row">기기 저장 <select id="m-pre" class="sel"><option value="0">미리 받지 않음</option><option value="100">계정별 최근 100통</option><option value="200">계정별 최근 200통</option><option value="500">계정별 최근 500통</option></select></div>
    ${mi('prefetch', '지금 미리 받기', { icon: '⟳', hint: `사용 ${sizeText(usage)}` })}
    ${mi('wipe', '이 기기 저장본 모두 지우기', { icon: '🧹', cls: 'danger' })}
    <hr>
    ${!isStandalone() ? mi('install', installEvt ? '앱으로 설치 (바탕화면·작업표시줄)' : '앱으로 설치하는 방법', { icon: '⬇' }) : ''}
    ${DESK ? mi('autostart', `${deskInfo.autoStart ? '☑' : '☐'} Windows 시작할 때 자동 실행`, { icon: '🖥' }) : mi('cid', '클라이언트 ID 바꾸기', { icon: '🔑' })}
    ${DESK ? mi('reload', '새로고침 (최신 버전 반영)', { icon: '↻', hint: 'F5' }) : ''}
    ${mi('update', `새 버전 확인 (v${VERSION}${DESK && deskInfo.version ? ` · 프로그램 ${deskInfo.version}` : ''})`, { icon: '⟳' })}`, async (k) => {
    if (k === 'notif') {
      if (notif.on && Notification.permission === 'granted') { notif.on = false; pref.set('notifOn', false); toast('새 메일 알림을 껐습니다.'); }
      else { notif.on = true; pref.set('notifOn', true); pref.set('notifLater', false); enableNotif(); }
    }
    if (k === 'img') { state.showImages = !state.showImages; pref.set('showImages', state.showImages); if (state.thread) renderReader(); toast(state.showImages ? '외부 그림을 바로 표시합니다.' : '외부 그림을 숨깁니다(메일마다 표시 가능).'); }
    if (k === 'sig') openSigSettings();
    if (k === 'acc') openAccSettings();
    if (k === 'blocked') openBlocked();
    if (k === 'filters') openFilters();
    if (k === 'keep') openKeepSettings();
    if (k.startsWith('people:')) { const em = k.slice(7); if (auth.hasPeople(em)) toast('이미 켜져 있습니다. 끄려면 Google 계정 → 보안 → 타사 앱에서 YB-Mail 권한을 조정하세요.', 6000); else { pref.set(`peopleSkip-${em}`, false); enablePeople(em); } }
    if (k === 'add') doAdd();
    if (k === 'prefetch') { bg.ranOnce = false; runPrefetch(); }
    if (k === 'wipe' && confirm('이 기기에 저장한 메일 사본을 모두 지울까요?\n(Gmail 서버의 메일은 그대로이며, 다시 미리 받습니다)')) { await cache.clearAll(); toast('기기 저장본을 지웠습니다.'); }
    if (k === 'install') doInstall();
    if (k === 'aiset') openAiSettings();
    if (k === 'bodydark') { const v = !pref.get('bodyDark', true); pref.set('bodyDark', v); if (state.thread) state.thread.bodyLight = new Set(); refillBodies(); toast(v ? '다크 모드에서 메일 본문도 어둡게 봅니다.' : '메일 본문은 항상 원래 색(흰 종이)으로 봅니다.'); }
    if (k === 'cpmode') { const v = pref.get('cpMode', 'popup') === 'popup' ? 'inline' : 'popup'; pref.set('cpMode', v); syncAltBtns(); toast(v === 'popup' ? '메일 쓰기를 별도 창으로 엽니다.' : '메일 쓰기를 읽기 영역 안에서 엽니다.'); }
    if (k === 'reload') reloadApp();
    if (k === 'autostart') { await DESK.setAutoStart(!deskInfo.autoStart); toast(!deskInfo.autoStart ? 'Windows를 시작할 때 YB-Mail이 트레이에서 자동 실행됩니다.' : '자동 실행을 껐습니다.'); }
    if (k === 'cid') { const v = prompt('OAuth 클라이언트 ID', auth.clientId()); if (v != null) { auth.setClientId(v); toast('저장했습니다. 계정을 다시 연결하세요.'); } }
    if (k === 'update') navigator.serviceWorker?.getRegistration().then((r) => r?.update()).then(() => toast('확인했습니다. 새 버전이 있으면 안내가 뜹니다.'));
  });
  const p = $('#pop');
  const s = $('#m-theme', p); s.value = getTheme(); s.onchange = () => { setTheme(s.value); syncThemeIcon(); refillBodies(); };
  const u = $('#m-undo', p); u.value = String(state.undoSec); u.onchange = () => { state.undoSec = Number(u.value); pref.set('undoSec', state.undoSec); };
  const pr = $('#m-pre', p); pr.value = String(state.prefetchN); pr.onchange = () => { state.prefetchN = Number(pr.value); pref.set('prefetchN', state.prefetchN); if (state.prefetchN) { bg.ranOnce = false; runPrefetch(); } };
}

/* Gmail 웹 주소: /u/<메일>/ 형식은 그 브라우저에 해당 계정이 없으면 404 → authuser 방식 */
const gmailWebUrl = (m) => `https://mail.google.com/mail/?authuser=${encodeURIComponent(m.account)}#all/${m.threadId}`;

/* ───────── 원본 보기: 발신 인증(SPF·DKIM·DMARC)·주요 헤더·링크·원문 ───────── */
function parseRawHeaders(bytes) {
  let end = bytes.length;
  for (let i = 0; i < bytes.length - 3; i++) if (bytes[i] === 13 && bytes[i + 1] === 10 && bytes[i + 2] === 13 && bytes[i + 3] === 10) { end = i; break; }
  if (end === bytes.length) for (let i = 0; i < bytes.length - 1; i++) if (bytes[i] === 10 && bytes[i + 1] === 10) { end = i; break; }
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, end)).replace(/\r?\n[ \t]+/g, ' ');
  const list = [];
  head.split(/\r?\n/).forEach((ln) => { const k = ln.indexOf(':'); if (k > 0) list.push([ln.slice(0, k).trim(), ln.slice(k + 1).trim()]); });
  return list;
}
const authOf = (txt, key) => {
  const r = new RegExp(`\\b${key}=([a-z]+)([^;]*)`, 'i').exec(txt || '');
  if (!r) return null;
  const d = /header\.(?:d|i|from)=@?([^\s;]+)/i.exec(r[2]) || /smtp\.mailfrom=(?:[^@\s;]*@)?([^\s;]+)/i.exec(r[2]);
  return { v: r[1].toLowerCase(), d: d ? d[1].replace(/^@/, '') : '' };
};
const domOf = (addr) => ((/@([^>\s]+)/.exec(addr || '') || [])[1] || '').toLowerCase();
const sameOrg = (a, b) => { if (!a || !b) return false; const t = (x) => x.split('.').slice(-2).join('.'); return a === b || a.endsWith('.' + b) || b.endsWith('.' + a) || t(a) === t(b); };

async function showOriginal(m) {
  const w = modal(`<h3>🔎 원본 보기</h3><p class="modal-tip">원본을 불러오는 중…</p>`);
  w.classList.add('modal-src');
  w.addEventListener('click', (e) => { if (e.target === w || e.target.closest('[data-close]')) w.remove(); });
  let bytes;
  try { bytes = b64ToBytes(await gm.getRawEml(m.account, m.id)); } catch (e) { w.remove(); fail(e, 'eml'); return; }
  const H = parseRawHeaders(bytes);
  const get = (k) => H.filter(([n]) => n.toLowerCase() === k.toLowerCase()).map(([, v]) => v);
  const ar = get('Authentication-Results')[0] || get('ARC-Authentication-Results')[0] || '';
  const fromDom = domOf(get('From')[0] || m.from);
  const rows = [['SPF', authOf(ar, 'spf'), '보낸 서버가 그 도메인이 허용한 서버인지'], ['DKIM', authOf(ar, 'dkim'), '메일에 도메인의 전자 서명이 있고 변조되지 않았는지'], ['DMARC', authOf(ar, 'dmarc'), '보낸 사람 주소(From)의 도메인과 인증 도메인이 일치하는지']];
  const ok = (r) => r && r.v === 'pass';
  const bad = rows.some(([, r]) => r && /fail|softfail|permerror/.test(r.v));
  const allOk = rows.every(([, r]) => ok(r));
  const aligned = rows.some(([, r]) => ok(r) && sameOrg(r.d, fromDom));
  const verdict = !ar ? ['warn', '인증 결과 기록이 없습니다', '받는 서버(Gmail)의 판정 줄이 없어 판단할 수 없습니다. 아래 헤더를 직접 확인하세요.']
    : bad ? ['bad', '위조 의심', '인증에 실패한 항목이 있습니다. 링크를 누르지 말고 스팸 신고·차단을 권합니다.']
    : allOk && aligned ? ['ok', '발신 도메인 인증 통과', `보낸 사람 도메인(${esc(fromDom)})이 실제로 보낸 메일일 가능성이 높습니다. 다만 내용이 맞는지는 해당 서비스 앱에서 따로 확인하세요.`]
    : ['warn', '일부만 확인됨', '모두 통과하지는 않았습니다. 보낸 사람 도메인과 인증 도메인을 비교해 보세요.'];
  const badge = (r) => !r ? '<span class="sv sv-none">기록 없음</span>' : `<span class="sv ${r.v === 'pass' ? 'sv-ok' : /fail/.test(r.v) ? 'sv-bad' : 'sv-warn'}">${esc(r.v.toUpperCase())}</span>`;
  const recv = get('Received').map((v) => { const f = /from\s+(\S+)(?:\s+\(([^)]*)\))?/i.exec(v); const b = /by\s+(\S+)/i.exec(v); return `${f ? esc(f[1]) + (f[2] ? ` <small>(${esc(f[2].slice(0, 60))})</small>` : '') : '?'} → ${b ? esc(b[1]) : '?'}`; }).reverse();
  const links = {}; (m.html || '').replace(/href\s*=\s*["']?(https?:\/\/[^"'\s>]+)/gi, (_, u) => { try { const h = new URL(u).hostname.toLowerCase(); links[h] = (links[h] || 0) + 1; } catch { /* 무시 */ } });
  const lk = Object.entries(links).sort((a, b) => b[1] - a[1]);
  const kv = [['From', get('From')[0]], ['Return-Path', get('Return-Path')[0]], ['Reply-To', get('Reply-To')[0]], ['Sender', get('Sender')[0]], ['Message-ID', get('Message-ID')[0] || get('Message-Id')[0]]].filter(([, v]) => v);
  let raw = new TextDecoder('utf-8').decode(bytes.length > 400000 ? bytes.subarray(0, 400000) : bytes);
  if (bytes.length > 400000) raw += '\n\n… (앞부분 400KB만 표시 — 전체는 [.eml 저장])';
  w.querySelector('.modal-card').innerHTML = `<h3>🔎 원본 보기 <small>${esc(m.subject || '')}</small></h3>
    <div class="src-verdict v-${verdict[0]}"><b>${verdict[1]}</b><span>${verdict[2]}</span></div>
    <table class="src-tbl"><thead><tr><th>검사</th><th>결과</th><th>인증 도메인</th><th>의미</th></tr></thead><tbody>
      ${rows.map(([k, r, d]) => `<tr><th>${k}</th><td>${badge(r)}</td><td>${r?.d ? esc(r.d) + (sameOrg(r.d, fromDom) ? ' <small class="al">From과 일치</small>' : ' <small class="mis">From과 다름</small>') : '—'}</td><td class="mn">${d}</td></tr>`).join('')}
    </tbody></table>
    <h4>주요 헤더</h4>
    <table class="src-tbl kv"><tbody>${kv.map(([k, v]) => `<tr><th>${k}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table>
    ${recv.length ? `<h4>전달 경로 <small>(처음 → Gmail)</small></h4><ol class="src-recv">${recv.map((x) => `<li>${x}</li>`).join('')}</ol>` : ''}
    ${lk.length ? `<h4>본문 링크 도메인 <small>(누르지 말고 이름만 확인)</small></h4><div class="src-links">${lk.map(([h, n]) => `<span class="${sameOrg(h, fromDom) ? 'al' : ''}">${esc(h)}${n > 1 ? ` ×${n}` : ''}</span>`).join('')}</div>` : ''}
    <details class="src-raw"><summary>원문 전체 (헤더·본문 소스)</summary><pre>${esc(raw)}</pre></details>
    <div class="modal-foot"><button class="btn-ghost" data-copy>원문 복사</button><button class="btn-ghost" data-eml>.eml 저장</button><button class="btn-ghost" data-gweb>Gmail 웹에서 열기</button><button class="btn-primary" data-close>닫기</button></div>`;
  w.querySelector('[data-copy]').onclick = () => navigator.clipboard.writeText(raw).then(() => toast('원문을 복사했습니다.'), () => toast('복사하지 못했습니다.'));
  w.querySelector('[data-eml]').onclick = () => saveToDownloads(new Blob([bytes], { type: 'message/rfc822' }), `${(m.subject || 'mail').replace(/[\\/:*?"<>|]/g, '_').slice(0, 60)}.eml`);
  w.querySelector('[data-gweb]').onclick = () => window.open(gmailWebUrl(m), '_blank');
}

function modal(html) {
  const wrap = document.createElement('div');
  wrap.className = 'modal';
  wrap.innerHTML = `<div class="modal-card">${html}</div>`;
  document.body.append(wrap);
  return wrap;
}

function openSigSettings() {
  const list = accs();
  if (!list.length) { toast('먼저 계정을 추가하세요.'); return; }
  const w = modal(`<h3>✍ 서명</h3>
    <p class="modal-tip">계정마다 서명을 만들면 새 메일·답장·전달의 <b>맨 아래</b>에 자동으로 들어갑니다. 로고 등 그림도 붙여넣을 수 있습니다(모서리를 잡아 크기 조절).</p>
    ${list.map((a) => `<div class="acc-edit" style="--acc:${a.color}" data-e="${esc(a.email)}">
      <div class="ae-h"><span class="dot" style="background:${a.color}"></span><span>${esc(a.email)}</span></div>
      <div class="sig-tools">${toolbarHtml()}</div>
      <div class="sig-ed" contenteditable="true" data-sig>${sigHtml(a)}</div>
    </div>`).join('')}
    <div class="modal-foot"><button class="btn-ghost" data-close>취소</button><button class="btn-primary" data-save>저장</button></div>`);
  const eds = $$('[data-sig]', w).map((el) => setupEditor(el));
  $$('[data-e]', w).forEach((box, i) => bindToolbar($('.sig-tools', box), () => eds[i]));
  w.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]') || e.target === w) { eds.forEach((x) => x.hide()); w.remove(); }
    if (e.target.closest('[data-save]')) {
      $$('[data-e]', w).forEach((box) => {
        const el = $('[data-sig]', box);
        const empty = !el.textContent.trim() && !el.querySelector('img');
        auth.updateAccount(box.dataset.e, { signatureHtml: empty ? '' : el.innerHTML, signature: '' });
      });
      eds.forEach((x) => x.hide());
      w.remove();
      toast('서명을 저장했습니다.');
    }
  });
}

function openAccSettings() {
  const w = modal('');
  const card = $('.modal-card', w);
  const draw = () => {
    const list = accs();
    card.innerHTML = `<h3>계정 설정</h3>
      ${list.map((a, i) => `<div class="acc-edit" style="--acc:${a.color}" data-e="${esc(a.email)}">
        <div class="ae-h"><span class="dot" style="background:${a.color}"></span><span>${esc(a.email)}</span>
          <button class="icon-btn" data-mv="-1" ${i ? '' : 'disabled'} title="위로">↑</button><button class="icon-btn" data-mv="1" ${i < list.length - 1 ? '' : 'disabled'} title="아래로">↓</button></div>
        <div class="ae-row"><label>짧은 표시 (목록 꼬리표)<input data-f="label" value="${esc(a.label || '')}" maxlength="8"></label>
        <label>보내는 사람 이름<input data-f="name" value="${esc(a.name || '')}" placeholder="예: 김영배" maxlength="40"></label></div>
        <div class="ae-row" style="align-items:center"><label>색<select data-f="color" class="sel">${ACCOUNT_COLORS.concat(PALETTE).filter((c, k, arr) => arr.indexOf(c) === k).map((c) => `<option value="${c}" ${c === a.color ? 'selected' : ''} style="color:${c}">■ ${c}</option>`).join('')}</select></label>
        <button class="btn-ghost" data-rm style="color:var(--danger);align-self:flex-end;margin-bottom:8px">계정 빼기</button></div>
      </div>`).join('')}
      <div class="modal-foot"><button class="btn-ghost" data-sig>✍ 서명 설정</button><button class="btn-primary" data-close>닫기</button></div>`;
  };
  draw();
  w.addEventListener('change', (e) => {
    const box = e.target.closest('[data-e]'); const f = e.target.dataset.f;
    if (box && f) { auth.updateAccount(box.dataset.e, { [f]: e.target.value }); renderSide(); renderList(); if (f === 'color') draw(); }
  });
  w.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]') || e.target === w) { w.remove(); return; }
    if (e.target.closest('[data-sig]')) { w.remove(); openSigSettings(); return; }
    const box = e.target.closest('[data-e]');
    if (!box) return;
    const mv = e.target.closest('[data-mv]');
    if (mv) { auth.moveAccount(box.dataset.e, Number(mv.dataset.mv)); draw(); renderSide(); }
    if (e.target.closest('[data-rm]') && confirm(`${box.dataset.e} 계정을 YB-Mail에서 뺄까요?\n(Gmail의 메일은 지워지지 않습니다)`)) {
      auth.removeAccount(box.dataset.e);
      delete state.unread[box.dataset.e];
      state.items = state.items.filter((t) => t.account !== box.dataset.e);
      if (state.folder.scope === box.dataset.e) selectFolder('all', 'INBOX');
      renderSide(); renderList(); renderBanner();
      if (!accs().length) { w.remove(); gate('add'); return; }
      draw();
    }
  });
}

/* ───────── 오른쪽 클릭 메뉴 ───────── */
function listMenu(pt) {
  const items = targets();
  if (!items.length) return;
  const one = items.length === 1 ? items[0] : null;
  const L = state.folder.label;
  const anyUnread = items.some((t) => t.unread), anyStar = items.some((t) => t.starred);
  const sameAcc = items.every((t) => t.account === items[0].account);
  const labels = sameAcc ? state.labels[items[0].account] || [] : [];
  const head = one ? '' : `<div class="pop-h">${items.length}개 대화 선택됨</div>`;
  showPop(pt, `${head}
    ${one ? mi('open', '열기', { icon: '📖', hint: 'Enter' }) + mi('reply', '답장', { icon: '↩', hint: 'R' }) + mi('replyAll', '전체 답장', { icon: '⤶', hint: 'A' }) + mi('forward', '전달', { icon: '↪', hint: 'F' }) + '<hr>' : ''}
    ${anyUnread ? mi('read', '읽음으로 표시', { icon: '✉', hint: 'U' }) : mi('unread', '읽지 않음으로 표시', { icon: '✉', hint: 'U' })}
    ${anyStar ? mi('unstar', '별표 해제', { icon: '☆', hint: 'S' }) : mi('star', '별표', { icon: '★', hint: 'S' })}
    ${labels.length ? mi('label', '라벨 붙이기…', { icon: '🏷' }) : ''}
    <hr>
    ${L === 'INBOX' ? mi('archive', '보관 (받은편지함에서 빼기)', { icon: '🗄', hint: 'E' }) : ''}
    ${L === 'TRASH' ? mi('untrash', '휴지통에서 복원', { icon: '♻' }) : mi('trash', '삭제', { icon: '🗑', hint: 'Del', cls: 'danger' })}
    ${L === 'SPAM' ? mi('notspam', '스팸 아님', { icon: '✅' }) : mi('spam', '스팸 신고', { icon: '⚠' })}
    ${one && L !== 'DRAFT' ? mi('filter', '이런 메일 걸러내기…', { icon: '🧹' }) : ''}
    ${L === 'DRAFT' ? '' : mi('block', items.length > 1 ? '보낸 사람들 차단…' : '보낸 사람 차단…', { icon: '⛔', cls: 'danger' })}
    ${one ? '<hr>' + mi('fromAll', '보낸 사람 메일 모두 보기', { icon: '🔎' }) + mi('newTo', '보낸 사람에게 새 메일', { icon: '✎' }) + mi('copyAddr', '보낸 사람 주소 복사', { icon: '📋' }) + mi('eml', '원본(.eml) 저장', { icon: '🧾' }) + mi('web', 'Gmail 웹에서 열기', { icon: '🌐' }) : ''}
    ${items.length > 1 ? '<hr>' + mi('clear', '선택 해제', { icon: '✕', hint: 'Esc' }) : ''}`, async (k) => {
    const sender = one && parseAddrList(one.from)[0];
    if (k === 'open') openThread(one.key);
    else if (k === 'filter') openFilterDialog({ account: one.account, from: sender?.email || '', subject: one.subject || '' });
    else if (['reply', 'replyAll', 'forward'].includes(k)) { if (state.sel !== one.key) await openThread(one.key); openCompose({ mode: k }); }
    else if (k === 'label') labelMenu(pt, items, labels);
    else if (k === 'fromAll' && sender) { state.search = { ...srch.emptySearch(), from: sender.email }; syncSearchUI(); loadList(); }
    else if (k === 'newTo' && sender) openCompose({ mode: 'new', account: one.account, to: sender.name ? `${sender.name} <${sender.email}>` : sender.email });
    else if (k === 'copyAddr' && sender) { await navigator.clipboard.writeText(sender.email).catch(() => {}); toast(`복사했습니다: ${sender.email}`); }
    else if (k === 'eml') saveEml(one);
    else if (k === 'web') window.open(gmailWebUrl({ account: one.account, threadId: one.id }), '_blank');
    else if (k === 'clear') { state.checked.clear(); renderList(); renderReader(); }
    else if (k === 'block') blockSenders(items);
    else actOn(k, items);
  });
}
/** 보낸 사람 차단: Gmail 필터로 앞으로 오는 메일을 스팸함으로 */
async function blockSenders(items) {
  const pairs = [];
  for (const t of items) {
    const a = parseAddrList(t.from)[0];
    if (a && !accs().some((x) => x.email === a.email.toLowerCase()) && !pairs.some((p) => p.account === t.account && p.email === a.email.toLowerCase())) pairs.push({ account: t.account, email: a.email.toLowerCase(), name: a.name });
  }
  if (!pairs.length) { toast('차단할 보낸 사람이 없습니다(내 계정은 차단 불가).'); return; }
  const r = await askChoice('보낸 사람 차단',
    `<p class="modal-tip">앞으로 아래 주소에서 오는 메일은 <b>스팸함</b>으로 갑니다(Gmail 필터). 차단 해제는 ⚙ → 차단한 주소에서 할 수 있습니다.</p>
     <ul class="blk-list">${pairs.map((p) => `<li><span class="dot" style="background:${acc(p.account).color}"></span>${esc(p.name ? `${p.name} <${p.email}>` : p.email)}</li>`).join('')}</ul>
     <label class="chk-row"><input type="checkbox" id="blk-old" checked> 이미 받은 메일도 스팸함으로 옮기기</label>`,
    [['cancel', '취소', 'btn-ghost'], ['ok', '차단', 'btn-primary danger-bg']], (w) => ({ old: $('#blk-old', w).checked }));
  if (r.k !== 'ok') return;
  let n = 0, dup = 0, moved = 0, toTrash = false;
  try {
    for (const p of pairs) {
      const f = await gm.blockSender(p.account, p.email);
      if (f.to === 'TRASH' && !f.existing) toTrash = true;
      if (f.existing) dup++; else n++;
      if (r.old) moved += await gm.moveFromSender(p.account, p.email, f.to);
    }
    const parts = [n && `${n}개 주소를 차단했습니다`, dup && `${dup}개는 이미 차단된 주소입니다`].filter(Boolean).join(' · ');
    toast(`${parts}${moved ? ` · 기존 메일 ${moved}개 이동` : ''}${toTrash ? ' (스팸함 지정이 거부되어 휴지통으로 가도록 설정)' : ''}.`, 7000);
    loadList({ silent: true }); refreshCounts();
  } catch (e) {
    if (e instanceof auth.AuthError) { toast('필터 권한이 필요합니다. 계정을 다시 연결(동의)한 뒤 시도하세요.', 8000); renderBanner(); renderSide(); }
    else fail(e, 'block');
  }
}
/* ───────── 내용 필터: 보낸 사람은 받되 특정 내용만 걸러내기 (Gmail 서버 필터) ───────── */
const FILTER_ACTS = [['spam', '스팸함으로'], ['trash', '휴지통으로'], ['archive', '보관 (받은편지함 건너뛰기)']];
/** 필터 한 줄 설명 */
function filterDesc(f, labels = []) {
  const c = f.criteria || {}, a = f.action || {};
  const cond = [c.from && `보낸 사람: ${c.from}`, c.to && `받는 사람: ${c.to}`, c.subject && `제목: ${c.subject}`, c.query && `포함: ${c.query}`, c.negatedQuery && `제외: ${c.negatedQuery}`, c.hasAttachment && '첨부 있음'].filter(Boolean);
  const add = a.addLabelIds || [], rem = a.removeLabelIds || [];
  const acts = [add.includes('SPAM') ? '스팸함' : add.includes('TRASH') ? '휴지통' : rem.includes('INBOX') ? '보관' : '',
    rem.includes('UNREAD') && '읽음', ...add.filter((l) => !['SPAM', 'TRASH'].includes(l)).map((l) => `라벨 ${labels.find((x) => x.id === l)?.name || l}`), a.forward && `전달 → ${a.forward}`].filter(Boolean);
  return { cond: cond.join(' · ') || '(조건 없음)', act: acts.join(' · ') || '(동작 없음)' };
}
/** 필터에서 화면 입력값 되살리기 (수정용) */
function filterSpecOf(f) {
  const c = f.criteria || {}, a = f.action || {};
  const add = a.addLabelIds || [], rem = a.removeLabelIds || [];
  return { from: c.from || '', subject: c.subject || '', words: c.query || '', exclude: c.negatedQuery || '', attach: !!c.hasAttachment,
    act: add.includes('SPAM') ? 'spam' : add.includes('TRASH') ? 'trash' : 'archive', read: rem.includes('UNREAD'), label: add.find((l) => !['SPAM', 'TRASH'].includes(l)) || '' };
}

/**
 * 필터 만들기·수정 창
 * @param {{account:string, from?:string, subject?:string, words?:string, exclude?:string, attach?:boolean, act?:string, read?:boolean, label?:string}} pre
 * @param {{id:string, account:string}=} editing 수정할 기존 필터 (저장하면 새로 만들고 옛 것은 지움)
 */
async function openFilterDialog(pre, editing = null, onDone = null) {
  const list = connected();
  if (!list.length) { toast('연결된 계정이 없습니다.'); return; }
  const acc0 = pre.account && list.some((a) => a.email === pre.account) ? pre.account : list[0].email;
  const labelsOf = (em) => state.labels[em] || [];
  const w = modal(`<h3>🧹 ${editing ? '필터 수정' : '이런 메일 걸러내기'}</h3>
    <p class="modal-tip">아래 조건을 <b>모두</b> 만족하는 메일만 처리합니다. 보낸 사람의 다른 메일은 그대로 받습니다. 필터는 Gmail 서버에 저장되어 Gmail 웹·휴대폰에서도 적용됩니다.</p>
    <div class="flt-form">
      <label>계정<select class="sel" id="fl-acc"${editing ? ' disabled' : ''}>${list.map((a) => `<option value="${esc(a.email)}"${a.email === acc0 ? ' selected' : ''}>${esc(a.email)}</option>`).join('')}</select></label>
      <label>보낸 사람<input class="inp" id="fl-from" value="${esc(pre.from || '')}" placeholder="주소 또는 도메인 (비우면 모든 사람)"></label>
      <label>제목에 포함<input class="inp" id="fl-subj" value="${esc(pre.subject || '')}" placeholder="예: 광고, [Webinar]"></label>
      <label>본문·제목에 포함<input class="inp" id="fl-words" value="${esc(pre.words || '')}" placeholder="예: 수신거부 · 문구는 &quot;따옴표&quot;로 묶기 · 여럿 중 하나면 OR"></label>
      <label>제외 단어<input class="inp" id="fl-excl" value="${esc(pre.exclude || '')}" placeholder="이 단어가 있으면 걸러내지 않음 (예: 견적)"></label>
      <label class="chk-row"><input type="checkbox" id="fl-att"${pre.attach ? ' checked' : ''}> 첨부가 있는 메일만</label>
    </div>
    <div class="flt-act">
      <div class="flt-h">처리</div>
      ${FILTER_ACTS.map(([k, v]) => `<label class="chk-row"><input type="radio" name="fl-act" value="${k}"${(pre.act || 'spam') === k ? ' checked' : ''}> ${v}</label>`).join('')}
      <label class="chk-row"><input type="checkbox" id="fl-read"${pre.read ? ' checked' : ''}> 읽음으로 표시</label>
      <label class="chk-row">라벨 붙이기 <select class="sel" id="fl-label"></select></label>
    </div>
    <div class="flt-prev"><span id="fl-count">조건을 입력하면 해당 메일 수를 보여 줍니다.</span></div>
    <label class="chk-row"><input type="checkbox" id="fl-old" checked> 이미 받은 메일에도 적용 (최대 200개 대화)</label>
    ${!editing && list.length > 1 ? '<label class="chk-row"><input type="checkbox" id="fl-all"> 다른 계정에도 같은 필터 만들기 (라벨 제외)</label>' : ''}
    <div class="modal-foot"><button class="btn-ghost" data-close>취소</button><button class="btn-primary" id="fl-save">${editing ? '수정 저장' : '필터 만들기'}</button></div>`);
  w.classList.add('modal-flt');
  w.addEventListener('click', (e) => { if (e.target === w || e.target.closest('[data-close]')) w.remove(); });
  const $w = (q) => w.querySelector(q);
  const fillLabels = async () => {
    const em = $w('#fl-acc').value;
    if (!state.labels[em]) { try { state.labels[em] = await gm.listLabels(em); } catch { /* 무시 */ } }
    $w('#fl-label').innerHTML = `<option value="">(붙이지 않음)</option>${labelsOf(em).map((l) => `<option value="${esc(l.id)}"${l.id === pre.label ? ' selected' : ''}>${esc(l.name)}</option>`).join('')}`;
  };
  const spec = () => ({ from: $w('#fl-from').value.trim(), subject: $w('#fl-subj').value.trim(), words: $w('#fl-words').value.trim(), exclude: $w('#fl-excl').value.trim(),
    attach: $w('#fl-att').checked, act: w.querySelector('[name="fl-act"]:checked').value, read: $w('#fl-read').checked, label: $w('#fl-label').value });
  const hasCond = (s) => !!(s.from || s.subject || s.words || s.exclude || s.attach);
  let tm = 0, seq = 0;
  const preview = () => {
    clearTimeout(tm);
    tm = setTimeout(async () => {
      const s = spec(), my = ++seq, box = $w('#fl-count');
      if (!hasCond(s)) { box.textContent = '조건을 입력하면 해당 메일 수를 보여 줍니다.'; return; }
      if (!s.subject && !s.words && !s.exclude && !s.attach) { box.innerHTML = '⚠ 보낸 사람만 지정하면 그 사람의 <b>모든 메일</b>이 걸러집니다 (차단과 같음).'; }
      else box.textContent = '해당 메일 세는 중…';
      try {
        const r = await gm.countMatching($w('#fl-acc').value, gm.filterQuery(s));
        if (my !== seq) return;
        const warn = !s.subject && !s.words && !s.exclude && !s.attach ? ' ⚠ 보낸 사람의 모든 메일이 걸러집니다.' : '';
        box.textContent = `지금 받은 메일 중 조건에 맞는 대화: ${r.n}${r.more ? '개 이상' : '개'} (스팸·휴지통 제외).${warn}`;
      } catch (e) { if (my === seq) box.textContent = `미리 보기 실패: ${e.message || e}`; }
    }, 500);
  };
  w.querySelectorAll('input, select').forEach((el) => el.addEventListener(el.type === 'text' || el.tagName === 'INPUT' && !el.type ? 'input' : 'change', preview));
  w.querySelectorAll('.inp').forEach((el) => el.addEventListener('input', preview));
  $w('#fl-acc').addEventListener('change', fillLabels);
  await fillLabels();
  preview();
  $w('#fl-save').onclick = async () => {
    const s = spec();
    if (!hasCond(s)) { toast('조건을 하나 이상 입력하세요.'); return; }
    const btn = $w('#fl-save'); btn.disabled = true; btn.textContent = '저장 중…';
    const accts = [$w('#fl-acc').value, ...($w('#fl-all')?.checked ? list.map((a) => a.email).filter((e) => e !== $w('#fl-acc').value) : [])];
    const res = [];
    try {
      for (const em of accts) {
        const sp = em === accts[0] ? s : { ...s, label: '' };
        const f = await gm.createFilter(em, sp);
        let moved = 0;
        if ($w('#fl-old').checked) moved = await gm.applyFilterToExisting(em, { ...sp, act: f.act });
        res.push({ em, ...f, moved });
      }
      if (editing && !res[0].dup) await gm.deleteFilter(editing.account, editing.id).catch(() => {});
      w.remove();
      const parts = res.map((r) => `${r.em.split('@')[0]}: ${r.dup ? '같은 필터가 이미 있음' : editing ? '수정함' : '만듦'}${r.moved ? ` · 기존 ${r.moved}개 처리` : ''}${r.act !== s.act ? ' (스팸함 지정이 거부되어 휴지통으로)' : ''}`);
      toast(`필터 ${parts.join(' / ')}`, 8000);
      loadList({ silent: true }); refreshCounts();
      onDone?.();
    } catch (e) {
      btn.disabled = false; btn.textContent = editing ? '수정 저장' : '필터 만들기';
      if (e instanceof auth.AuthError) toast('필터 권한이 필요합니다. 계정을 다시 연결(동의)한 뒤 시도하세요.', 8000);
      else fail(e, 'filter');
    }
  };
}

/** ⚙ → 연결 유지 설정 (웹): Apps Script 열쇠 교환소 주소 */
function openKeepSettings() {
  const w = modal(`<h3>🔑 연결 유지 설정</h3>
    <p class="modal-tip">브라우저·안드로이드에서도 설치 프로그램처럼 <b>계속 연결</b>되게 합니다. youngpeace 계정에 배포한 Apps Script <b>열쇠 교환소</b>의 웹 앱 주소를 넣으세요. 비밀값은 Apps Script 안에만 있고, 갱신 열쇠는 이 기기에만 저장됩니다.</p>
    <div class="ai-form"><label>열쇠 교환소 주소 (https://script.google.com/macros/s/…/exec)<input id="kp-url" class="inp" value="${esc(auth.relayUrl())}" placeholder="https://script.google.com/macros/s/…/exec"></label></div>
    <p class="modal-tip kp-msg"></p>
    <div class="modal-foot"><button class="btn-ghost" id="kp-test">확인</button><button class="btn-ghost" data-close>닫기</button><button class="btn-primary" id="kp-save">저장</button></div>`);
  w.addEventListener('click', (e) => { if (e.target === w || e.target.closest('[data-close]')) w.remove(); });
  const msg = w.querySelector('.kp-msg');
  w.querySelector('#kp-test').onclick = async () => {
    auth.setRelayUrl(w.querySelector('#kp-url').value); msg.textContent = '확인 중…';
    try { const j = await auth.relayPing(); msg.textContent = j.configured ? '✓ 열쇠 교환소가 정상입니다. 저장한 뒤 계정마다 [다시 연결]을 한 번 눌러 주세요.' : '✗ 교환소는 응답하지만 비밀값(스크립트 속성)이 설정되지 않았습니다.'; } catch (er) { msg.textContent = `✗ ${er.message || er}`; }
  };
  w.querySelector('#kp-save').onclick = () => {
    auth.setRelayUrl(w.querySelector('#kp-url').value); w.remove();
    if (auth.keepOn()) { toast('저장했습니다. 계정마다 [다시 연결]을 한 번 누르면 이후 계속 연결됩니다.', 8000); for (const a of accs()) auth.dropToken(a.email); renderBanner(); renderSide(); }
    else toast('연결 유지를 껐습니다 (1시간마다 연결).');
  };
}

/** ⚙ → 필터 관리: 계정별 Gmail 필터 목록 (보낸 사람 차단 포함) */
async function openFilters() {
  const w = modal('<h3>🧹 필터 관리</h3><p class="modal-tip">Gmail 서버에 저장된 필터입니다 (보낸 사람 차단 포함). 수정하면 새 필터로 바꿔 저장합니다.</p><div id="flt-body" class="empty">불러오는 중…</div><div class="modal-foot"><button class="btn-ghost" id="flt-new">＋ 새 필터</button><button class="btn-primary" data-close>닫기</button></div>');
  w.classList.add('modal-flt');
  const cache = {};
  const render = async () => {
    let h = '';
    for (const a of connected()) {
      try {
        if (!state.labels[a.email]) state.labels[a.email] = await gm.listLabels(a.email).catch(() => []);
        const fl = cache[a.email] = await gm.listFilters(a.email);
        h += `<div class="blk-acc"><div class="ae-h"><span class="dot" style="background:${a.color}"></span>${esc(a.email)} <small>${fl.length}개</small></div>${fl.length ? `<ul class="flt-list">${fl.map((f) => { const d = filterDesc(f, state.labels[a.email]); return `<li><div class="fl-txt"><div class="fl-c">${esc(d.cond)}</div><div class="fl-a">→ ${esc(d.act)}</div></div><button class="btn-ghost btn-sm" data-fedit="${esc(a.email)}|${esc(f.id)}">수정</button><button class="btn-ghost btn-sm danger-ghost" data-fdel="${esc(a.email)}|${esc(f.id)}">삭제</button></li>`; }).join('')}</ul>` : '<p class="modal-tip">필터가 없습니다.</p>'}</div>`;
      } catch (e) {
        h += `<div class="blk-acc"><div class="ae-h"><span class="dot" style="background:${a.color}"></span>${esc(a.email)}</div><p class="modal-tip">${e instanceof auth.AuthError ? '필터 권한이 없습니다. 계정을 다시 연결(동의)해 주세요.' : esc(e.message)}</p></div>`;
      }
    }
    const body = w.querySelector('#flt-body');
    if (body) { body.className = ''; body.innerHTML = h || '<p class="modal-tip">연결된 계정이 없습니다.</p>'; }
  };
  w.addEventListener('click', async (e) => {
    if (e.target === w || e.target.closest('[data-close]')) { w.remove(); return; }
    if (e.target.closest('#flt-new')) { openFilterDialog({ account: state.folder.scope !== 'all' ? state.folder.scope : '' }, null, render); return; }
    const ed = e.target.closest('[data-fedit]');
    if (ed) { const [em, id] = ed.dataset.fedit.split('|'); const f = (cache[em] || []).find((x) => x.id === id); if (f) openFilterDialog({ account: em, ...filterSpecOf(f) }, { account: em, id }, render); return; }
    const del = e.target.closest('[data-fdel]');
    if (del) {
      const [em, id] = del.dataset.fdel.split('|');
      if (!confirm('이 필터를 지울까요? (이미 옮겨진 메일은 그대로입니다)')) return;
      try { await gm.deleteFilter(em, id); del.closest('li').remove(); toast('필터를 지웠습니다.'); } catch (er) { fail(er, 'filter'); }
    }
  });
  render();
}

async function openBlocked() {
  const w = modal('<h3>⛔ 차단한 주소</h3><div id="blk-body" class="empty">불러오는 중…</div><div class="modal-foot"><button class="btn-primary" data-close>닫기</button></div>');
  w.addEventListener('click', async (e) => {
    if (e.target.closest('[data-close]') || e.target === w) { w.remove(); return; }
    const u = e.target.closest('[data-unblock]');
    if (u) {
      const [account, id] = u.dataset.unblock.split('|');
      try { await gm.unblock(account, id); u.closest('li').remove(); toast('차단을 풀었습니다.'); } catch (er) { fail(er, 'unblock'); }
    }
  });
  let h = '';
  for (const a of connected()) {
    try {
      const list = await gm.listBlocked(a.email);
      h += `<div class="blk-acc"><div class="ae-h"><span class="dot" style="background:${a.color}"></span>${esc(a.email)}</div>${list.length ? `<ul class="blk-list">${list.map((f) => `<li><span>${esc(f.from)}</span><small>${f.to === 'SPAM' ? '스팸함' : '휴지통'}</small><button class="btn-ghost btn-sm" data-unblock="${esc(a.email)}|${esc(f.id)}">차단 해제</button></li>`).join('')}</ul>` : '<p class="modal-tip">차단한 주소가 없습니다.</p>'}</div>`;
    } catch (e) {
      h += `<div class="blk-acc"><div class="ae-h"><span class="dot" style="background:${a.color}"></span>${esc(a.email)}</div><p class="modal-tip">${e instanceof auth.AuthError ? '필터 권한이 없습니다. 계정을 다시 연결(동의)해 주세요.' : esc(e.message)}</p></div>`;
      if (e instanceof auth.AuthError) { renderBanner(); renderSide(); }
    }
  }
  const body = $('#blk-body', w);
  if (body) { body.className = ''; body.innerHTML = h || '<p class="modal-tip">연결된 계정이 없습니다.</p>'; }
}
/** 버튼 여러 개 고르는 창 → { k, ...extra } */
function askChoice(title, html, buttons, extra) {
  return new Promise((res) => {
    const w = modal(`<h3>${title}</h3>${html}<div class="modal-foot">${buttons.map(([k, l, c]) => `<button class="${c}" data-r="${k}">${l}</button>`).join('')}</div>`);
    w.classList.add('modal-sm');
    w.addEventListener('click', (e) => {
      const b = e.target.closest('[data-r]');
      if (b) { const x = extra ? extra(w) : {}; w.remove(); res({ k: b.dataset.r, ...x }); }
      else if (e.target === w) { w.remove(); res({ k: 'cancel' }); }
    });
  });
}
function labelMenu(pt, items, labels) {
  showPop(pt, `<div class="pop-h">라벨 붙이기</div>${labels.map((l) => mi(`label:${l.id}`, esc(l.name), { icon: '🏷' })).join('')}`, (k) => actOn(k, items));
}
async function saveEml(t) {
  try {
    const raw = await gm.fetchFull(t.account, t.id);
    const last = raw.messages[raw.messages.length - 1];
    const data = await gm.getRawEml(t.account, last.id);
    saveToDownloads(new Blob([b64ToBytes(data)], { type: 'message/rfc822' }), `${(t.subject || 'mail').replace(/[\\/:*?"<>|]/g, '_').slice(0, 60)}.eml`);
  } catch (e) { fail(e, 'eml'); }
}
function folderMenu(pt, scope, label) {
  const emails = scope === 'all' ? connected().map((a) => a.email) : [scope];
  showPop(pt, `${mi('open', '열기', { icon: '📂' })}${mi('readAll', '모두 읽음으로 표시', { icon: '✉' })}${mi('refresh', '새로 고침', { icon: '⟳' })}`, async (k) => {
    if (k === 'open') selectFolder(scope, label);
    if (k === 'refresh') { if (state.folder.scope !== scope || state.folder.label !== label) selectFolder(scope, label); else { loadList({ silent: true }); refreshCounts(); } }
    if (k === 'readAll') {
      if (!confirm(`${scope === 'all' ? '모든 계정' : scope}의 '${ALL_FOLDERS.includes(label) ? FOLDERS[label][0] : '라벨'}'을 모두 읽음으로 표시할까요?`)) return;
      toast('처리 중…', 0);
      let n = 0;
      try { for (const e of emails) n += await gm.markAllRead(e, label); } catch (err) { fail(err, 'readAll'); }
      toast(`${n}개 대화를 읽음으로 표시했습니다.`);
      if (state.folder.scope === scope && state.folder.label === label) { state.items.forEach((t) => (t.unread = false)); renderList(); }
      refreshCounts();
    }
  });
}

/* ───────── 칸 너비 조절 ───────── */
function applyWidths() {
  const ws = pref.get('wSide', 236), wl = pref.get('wList', 420);
  document.documentElement.style.setProperty('--w-side', `${ws}px`);
  document.documentElement.style.setProperty('--w-list', `${wl}px`);
}
function bindGutter(el, key, min, max, def) {
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const startX = e.clientX, start = pref.get(key, def);
    el.setPointerCapture(e.pointerId);
    document.body.classList.add('resizing');
    const move = (ev) => {
      const v = Math.max(min, Math.min(max, start + ev.clientX - startX));
      document.documentElement.style.setProperty(key === 'wSide' ? '--w-side' : '--w-list', `${v}px`);
      el._v = v;
    };
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); document.body.classList.remove('resizing'); if (el._v) pref.set(key, el._v); };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
  });
  el.addEventListener('dblclick', () => { pref.set(key, def); applyWidths(); });
}

/* ───────── 단축키 ───────── */
function onKey(e) {
  if (e.key === 'Escape' && !$('#pop').hidden) { e.preventDefault(); closePop(); return; }
  // 설치 프로그램에는 브라우저 메뉴가 없어 새로고침(F5·Ctrl+R)을 직접 처리
  if (DESK && (e.key === 'F5' || ((e.ctrlKey || e.metaKey) && (e.key === 'r' || e.key === 'R')))) { e.preventDefault(); reloadApp(); return; }
  if ((e.ctrlKey || e.metaKey) && !e.altKey) {
    // 쓰기 화면 안에서는 쓰기 화면 배율, 그 밖에서는 메일 본문 배율
    const cz = inCompose(e.target);
    if (e.key === '=' || e.key === '+') { e.preventDefault(); cz ? setCpZoom(cpZoom + 10) : setZoom(state.zoom + 10); return; }
    if (e.key === '-' || e.key === '_') { e.preventDefault(); cz ? setCpZoom(cpZoom - 10) : setZoom(state.zoom - 10); return; }
    if (e.key === '0') { e.preventDefault(); cz ? setCpZoom(100) : setZoom(100); return; }
    if ((e.key === 'p' || e.key === 'P') && state.thread && !(cp.open && !cp.float)) { e.preventDefault(); printThread(); return; }
  }
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
  if (cp.open && !$('#compose').classList.contains('min') && (typing || $('#compose').contains(e.target))) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); sendCompose(); }
    if (e.key === 'Escape' && !$('#suggest').hidden) { $('#suggest').hidden = true; }
    return;
  }
  if (typing || e.altKey) return;
  const k = e.key;
  if ((e.ctrlKey || e.metaKey) && (k === 'a' || k === 'A')) { e.preventDefault(); state.checked = new Set(state.items.map((t) => t.key)); renderList(); renderReader(); return; }
  // Shift+↑↓ 또는 Ctrl+↑↓: 누른 메일(기준)부터 범위를 넓혀 누적 선택 (Ctrl+클릭으로 모아 둔 선택은 유지)
  if ((e.shiftKey || e.ctrlKey || e.metaKey) && (k === 'ArrowDown' || k === 'ArrowUp')) { e.preventDefault(); extendSel(k === 'ArrowDown' ? 1 : -1); return; }
  if (e.ctrlKey || e.metaKey) return;
  const move = (d) => {
    const i = state.items.findIndex((x) => x.key === state.sel);
    const n = state.items[i < 0 ? 0 : Math.max(0, Math.min(state.items.length - 1, i + d))];
    if (n) openThread(n.key, { scroll: true });
  };
  if (k === 'c') { e.preventDefault(); openCompose({ mode: 'new' }); }
  else if (k === 'j' || k === 'ArrowDown') { e.preventDefault(); move(1); }
  else if (k === 'k' || k === 'ArrowUp') { e.preventDefault(); move(-1); }
  else if (k === '/') { e.preventDefault(); $('#search').focus(); }
  else if (k === 'Delete' || k === '#') { const t = targets(); if (t.length) actOn(state.folder.label === 'TRASH' ? 'untrash' : 'trash', t); }
  else if (k === 'e') { const t = targets(); if (t.length && state.folder.label === 'INBOX') actOn('archive', t); }
  else if (k === 'u') { const t = targets(); if (t.length) actOn(t.some((x) => x.unread) ? 'read' : 'unread', t); }
  else if (k === 's') { const t = targets(); if (t.length) actOn(t.some((x) => x.starred) ? 'unstar' : 'star', t); }
  else if (k === 'Escape') { if (state.checked.size > 1) { state.checked.clear(); renderList(); renderReader(); } else closeReader(); }
  else if (!state.thread) return;
  else if (k === 'r') { e.preventDefault(); openCompose({ mode: 'reply' }); }
  else if (k === 'a') { e.preventDefault(); openCompose({ mode: 'replyAll' }); }
  else if (k === 'f') { e.preventDefault(); openCompose({ mode: 'forward' }); }
}

/** 키보드 누적 선택: 기준(anchor) ~ 끝(cursor) 범위 + 앞서 Ctrl+클릭으로 모은 선택 */
function extendSel(d) {
  const keys = state.items.map((x) => x.key);
  if (!keys.length) return;
  let a = keys.indexOf(state.anchor);
  if (a < 0) { a = Math.max(0, keys.indexOf(state.sel)); state.anchor = keys[a]; state.cursor = keys[a]; state.base = new Set(); }
  let c = keys.indexOf(state.cursor);
  if (c < 0) c = a;
  const z = Math.max(0, Math.min(keys.length - 1, c + d));
  state.cursor = keys[z];
  state.checked = new Set([...state.base, ...keys.slice(Math.min(a, z), Math.max(a, z) + 1)]);
  renderList(); renderReader();
  const li = $(`#list .item[data-key="${CSS.escape(state.cursor)}"]`);
  li?.classList.add('cursor');
  li?.scrollIntoView({ block: 'nearest' });
  // 목록 끝에 닿으면 다음 메일을 더 불러옴
  if (d > 0 && z >= keys.length - 2 && !state.loading && Object.values(state.pages).some(Boolean)) loadList({ append: true });
}

/* ───────── 터치: 목록에서 밀기 — 왼쪽 = 휴지통(휴지통에서는 복원), 오른쪽 = 보관(받은편지함에서만) ───────── */
function bindSwipe() {
  const ul = $('#list');
  let s = null;
  const leftKind = () => (state.folder.label === 'TRASH' ? 'untrash' : 'trash');
  const rightOk = () => state.folder.label === 'INBOX';
  const cleanup = () => { if (!s) return; s.bg?.remove(); s.li.classList.remove('swiping', 'sw-anim'); s.li.style.transform = ''; s = null; };
  ul.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1 || s?.busy) return;
    const li = e.target.closest('.item');
    if (!li || e.target.closest('.i-acts')) return;
    const p = e.touches[0];
    s = { li, x0: p.clientX, y0: p.clientY, dx: 0, mode: null, w: li.offsetWidth };
  }, { passive: true });
  ul.addEventListener('touchmove', (e) => {
    if (!s || s.busy) return;
    const p = e.touches[0];
    const dx = p.clientX - s.x0, dy = p.clientY - s.y0;
    if (!s.mode) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      s.mode = Math.abs(dx) > Math.abs(dy) * 1.3 ? 'h' : 'v';
      if (s.mode !== 'h') { s = null; return; }
      s.bg = document.createElement('div');
      s.bg.className = 'sw-bg';
      s.bg.style.top = `${s.li.offsetTop}px`; s.bg.style.height = `${s.li.offsetHeight}px`;
      const lk = leftKind();
      s.bg.innerHTML = `<span class="sw-l-lab">${ICONS.ALL}${rightOk() ? '보관' : '보관 없음'}</span><span class="sw-r-lab">${lk === 'untrash' ? '복원' : '삭제'}${lk === 'untrash' ? ICONS.RESTORE : ICONS.TRASH}</span>`;
      ul.insertBefore(s.bg, s.li);
      s.li.classList.add('swiping');
    }
    e.preventDefault();
    let d = dx;
    if (d > 0 && !rightOk()) d = Math.min(d * 0.25, 40); // 보관이 안 되는 편지함: 살짝만 끌림
    s.dx = d;
    s.li.style.transform = `translateX(${d}px)`;
    const thr = Math.max(80, s.w * 0.28);
    s.armed = Math.abs(d) >= thr && (d < 0 || rightOk());
    s.bg.className = `sw-bg ${d < 0 ? 'l' : rightOk() ? 'r' : 'off'}${s.armed ? ' armed' : ''}`;
  }, { passive: false });
  const end = () => {
    if (!s) return;
    if (s.mode !== 'h') { s = null; return; }
    // 밀기 뒤에 따라오는 '누르기'로 메일이 열리지 않게
    const stop = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
    ul.addEventListener('click', stop, { capture: true, once: true });
    setTimeout(() => ul.removeEventListener('click', stop, { capture: true }), 400);
    const cur = s;
    cur.busy = true;
    cur.li.classList.add('sw-anim');
    if (cur.armed) {
      const kind = cur.dx < 0 ? leftKind() : 'archive';
      cur.li.style.transform = `translateX(${cur.dx < 0 ? -cur.w : cur.w}px)`;
      const t = state.items.find((x) => x.key === cur.li.dataset.key);
      setTimeout(() => { cleanup(); if (t) actOn(kind, [t]); }, 180);
    } else {
      cur.li.style.transform = 'translateX(0)';
      setTimeout(cleanup, 190);
    }
  };
  ul.addEventListener('touchend', end);
  ul.addEventListener('touchcancel', end);
}

/* ───────── 이벤트 연결 ───────── */
function bind() {
  $$('i[data-ic]').forEach((i) => { if (ICONS[i.dataset.ic]) i.outerHTML = ICONS[i.dataset.ic]; });
  document.addEventListener('keydown', onKey);
  try { let w0 = 0; new ResizeObserver(([e]) => { const w = Math.round(e.contentRect.width); if (w !== w0) { w0 = w; fitRcpt(); } }).observe($('#reader')); } catch { /* 무시 */ }
  applyWidths();
  bindGutter($('#gut-side'), 'wSide', 180, 420, 236);
  bindGutter($('#gut-list'), 'wList', 300, 900, 420);

  $('#folders').addEventListener('click', (e) => {
    const f = e.target.closest('.f-item');
    if (f) { selectFolder(f.dataset.scope, f.dataset.label); return; }
    const x = e.target.closest('[data-expand]');
    if (x) { const em = x.dataset.expand; state.expanded.has(em) ? state.expanded.delete(em) : state.expanded.add(em); pref.set('expanded', [...state.expanded]); renderSide(); }
  });
  $('#folders').addEventListener('contextmenu', (e) => {
    const f = e.target.closest('.f-item'); if (!f) return;
    e.preventDefault();
    folderMenu({ x: e.clientX, y: e.clientY }, f.dataset.scope, f.dataset.label);
  });
  document.addEventListener('click', (e) => {
    const r = e.target.closest('[data-reconnect]');
    if (r) { e.preventDefault(); doReconnect(r.dataset.reconnect); }
    // 메뉴 바깥 아무 곳이나 누르면 닫힘 (방금 메뉴를 연 단추는 제외)
    if (!$('#pop').hidden && !e.target.closest('#pop') && !(popOpener && popOpener.contains(e.target))) closePop();
    if (!$('#suggest').hidden && !e.target.closest('#suggest')) $('#suggest').hidden = true;
    const cancel = e.target.closest('[data-cancel]');
    if (cancel) cancelSend(cancel.dataset.cancel);
  });
  document.addEventListener('contextmenu', (e) => { if (!$('#pop').hidden && !e.target.closest('#pop')) closePop(); }, true);
  // 메일 본문(별도 틀) 안을 누르거나, 다른 창으로 가거나, 스크롤하면 메뉴 닫힘
  window.addEventListener('blur', () => { if (!$('#pop').hidden) closePop(); });
  document.addEventListener('scroll', (e) => { if (!$('#pop').hidden && !e.target.closest?.('#pop')) closePop(); }, true);
  $('#btn-side').onclick = () => document.body.classList.add('drawer');
  $('#btn-side-close').onclick = $('#scrim').onclick = () => document.body.classList.remove('drawer');
  $('#btn-compose').onclick = $('#fab').onclick = () => { document.body.classList.remove('drawer'); openCompose({ mode: 'new' }); };
  $('#btn-compose-pop').onclick = () => { document.body.classList.remove('drawer'); altCompose({ mode: 'new' }); };
  syncAltBtns();
  $('#cp-pop').onclick = (e) => { e.stopPropagation(); popOut(); };
  $('#btn-add-acc').onclick = () => doAdd();
  $('#zoom-in').onclick = () => setZoom(state.zoom + 10);
  $('#zoom-out').onclick = () => setZoom(state.zoom - 10);
  $('#zoom-range').oninput = (e) => setZoom(Number(e.target.value));
  bindZoomHandles();
  $('#zoom-val').onclick = () => setZoom(100);
  $('#fscale-chip').onclick = () => setFrameScale(1);
  $('#read-wrap').addEventListener('wheel', onZoomWheel, { passive: false });
  setZoom(state.zoom);
  $('#btn-print').onclick = () => printThread();
  $('#btn-theme').onclick = () => { setTheme(isDark() ? 'light' : 'dark'); syncThemeIcon(); refillBodies(); };
  syncThemeIcon();
  try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { syncThemeIcon(); refillBodies(); }); } catch { /* 무시 */ }
  $('#btn-install').onclick = $('#btn-install2').onclick = () => doInstall();
  $('#notif-yes').onclick = () => enableNotif();
  $('#notif-no').onclick = () => { pref.set('notifLater', true); syncNotifAsk(); };
  $('#btn-menu').onclick = (e) => ($('#pop').hidden ? openMenu(e.currentTarget) : closePop());
  $('#btn-refresh').onclick = () => { loadList({ silent: !!state.items.length }); refreshCounts(); };
  let qTimer;
  $('#search').addEventListener('input', () => { clearTimeout(qTimer); qTimer = setTimeout(() => { state.search.text = $('#search').value; syncSearchUI(); loadList(); }, 450); });
  $('#search').addEventListener('keydown', (e) => { if (e.key === 'Enter') { clearTimeout(qTimer); state.search.text = $('#search').value; syncSearchUI(); loadList(); } if (e.key === 'Escape' && srch.isActive(state.search)) { e.preventDefault(); clearSearch(); } });
  $('#chip-unread').onclick = () => { state.search.unread = !state.search.unread; syncSearchUI(); loadList(); };
  bindSearchPanel();

  // 목록: 클릭·Ctrl+클릭·Shift+클릭·오른쪽 클릭
  $('#list').addEventListener('mousedown', (e) => { if (e.shiftKey) e.preventDefault(); }); // 글자 선택 방지
  $('#list').addEventListener('click', (e) => {
    if (e.target.closest('#btn-more')) { loadList({ append: true }); return; }
    const li = e.target.closest('.item'); if (!li) return;
    const key = li.dataset.key;
    const t = state.items.find((x) => x.key === key);
    const b = e.target.closest('[data-iact]');
    if (b) { e.stopPropagation(); actOn(b.dataset.iact, state.checked.has(key) && state.checked.size > 1 ? checkedItems() : [t]); return; }
    if (e.ctrlKey || e.metaKey) {
      if (state.checked.size <= 1 && state.sel && !state.checked.size) state.checked.add(state.sel);
      state.checked.has(key) ? state.checked.delete(key) : state.checked.add(key);
      state.anchor = key; state.cursor = key;
      state.base = new Set(state.checked); state.base.delete(key); // 이후 Shift·Ctrl+↑↓는 이 메일부터 넓히고, 모아 둔 선택은 유지
      renderList(); renderReader();
      return;
    }
    if (e.shiftKey && state.anchor) {
      const keys = state.items.map((x) => x.key);
      const a = keys.indexOf(state.anchor), z = keys.indexOf(key);
      if (a >= 0 && z >= 0) {
        state.checked = new Set([...state.base, ...keys.slice(Math.min(a, z), Math.max(a, z) + 1)]);
        state.cursor = key;
        renderList(); renderReader();
        return;
      }
    }
    if (state.folder.label === 'DRAFT') { openDraftItem(t); return; }
    openThread(key);
  });
  bindSwipe();
  // 태블릿에 마우스를 연결한 경우: 마우스가 움직이면 '마우스 있음'으로 표시 → 목록 빠른 동작이 뜸 (터치하면 다시 끔)
  document.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') document.body.classList.add('has-mouse'); }, { passive: true });
  document.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') document.body.classList.remove('has-mouse'); }, { passive: true });
  $('#list').addEventListener('dblclick', (e) => { const li = e.target.closest('.item'); if (li && innerWidth > 860) { /* 이미 열림 */ } });
  $('#list').addEventListener('contextmenu', (e) => {
    const li = e.target.closest('.item'); if (!li) return;
    e.preventDefault();
    const key = li.dataset.key;
    if (!state.checked.has(key)) { state.checked = new Set([key]); state.anchor = key; state.cursor = key; state.base = new Set(); renderList(); if (state.sel !== key && state.checked.size <= 1) renderReader(); }
    listMenu({ x: e.clientX, y: e.clientY });
  });
  $('#list').addEventListener('scroll', (e) => {
    const el = e.currentTarget;
    if (!state.loading && el.scrollTop + el.clientHeight > el.scrollHeight - 300 && Object.values(state.pages).some(Boolean)) loadList({ append: true });
  });

  // 읽기 영역
  const pr = document.querySelector('.pane-read');
  pr.addEventListener('click', (e) => {
    if (e.target.closest('#compose')) return;
    const go = e.target.closest('[data-go="list"]');
    if (go) { $('#app').dataset.view = 'list'; return; }
    const pa = e.target.closest('[data-popact]');
    if (pa) { altCompose({ mode: pa.dataset.popact }); return; }
    const bulk = e.target.closest('[data-bulk]');
    if (bulk) { const k = bulk.dataset.bulk; if (k === 'clear') { state.checked.clear(); renderList(); renderReader(); } else actOn(k, checkedItems()); return; }
    const a = e.target.closest('[data-act]');
    if (a && !a.disabled) {
      const k = a.dataset.act;
      const t = current();
      if (['reply', 'replyAll', 'forward'].includes(k)) openCompose({ mode: k });
      else if (k === 'unread') { actOn('unread', [t]); closeReader(); }
      else if (k === 'star') actOn(t?.starred ? 'unstar' : 'star', [t]);
      else if (k === 'trash') actOn(state.folder.label === 'TRASH' ? 'untrash' : 'trash', [t]);
      else actOn(k, [t]);
      return;
    }
    const msgEl = e.target.closest('.msg');
    if (!msgEl) return;
    const m = state.thread?.messages.find((x) => x.id === msgEl.dataset.mid);
    const ma = e.target.closest('[data-mact]');
    if (ma && m) {
      if (ma.dataset.mact === 'trash1' || ma.dataset.mact === 'untrash1') { trashOne(m, ma.dataset.mact === 'untrash1'); return; }
      if (ma.dataset.mact === 'bodydark') { toggleBodyDark(m, msgEl); return; }
      if (ma.dataset.mact === 'reply') openCompose({ mode: 'reply', msg: m });
      else msgMenu(ma, m);
      return;
    }
    const dr = e.target.closest('[data-draft]');
    if (dr && m) { if (dr.dataset.draft === 'edit') { const th = state.thread; if (usePopup()) popOut(() => openDraftMsg(m, th)); else openDraftMsg(m, th); } else deleteDraftMsg(m); return; }
    const trb = e.target.closest('[data-tr]');
    if (trb && m) { const k = trb.dataset.tr; if (k === 'ai' || k === 'google') translateMsg(m, k); else showTransOrig(m, k === 'show'); return; }
    if (e.target.closest('[data-showimg]')) { fillBody(msgEl, true); return; }
    if (e.target.closest('[data-attall]') && m) { attSaveAll(m); return; }
    const att = e.target.closest('[data-att]');
    if (att && m) { if (e.detail >= 2) { closePop(); attOpen(m, m.attachments[Number(att.dataset.att)]); } else attMenu(att, m, m.attachments[Number(att.dataset.att)]); return; }
    if (e.target.closest('[data-rcpt]') && m) {
      const th = state.thread; th.rcpt = th.rcpt || new Set();
      const open = !th.rcpt.has(m.id);
      open ? th.rcpt.add(m.id) : th.rcpt.delete(m.id);
      const line = msgEl.querySelector('.m-to'), box = msgEl.querySelector('.m-rcpt');
      line.classList.toggle('open', open); box.hidden = !open;
      line.querySelector('[data-rcpt]').title = open ? '접기' : '받는 사람·참조 모두 보기';
      if (!open) fitRcpt();
      return;
    }
    if (e.target.closest('.m-rcpt')) return; // 목록 안 누르기·끌어 선택은 메일 접기와 무관
    if (e.target.closest('[data-toggle]')) {
      const opened = msgEl.classList.toggle('collapsed') === false;
      state.thread.open = state.thread.open || new Set();
      if (opened) { state.thread.open.add(m.id); fillBody(msgEl); fitRcpt(); }
    }
  });
  pr.addEventListener('contextmenu', (e) => {
    const att = e.target.closest('[data-att]'); if (!att) return;
    const msgEl = e.target.closest('.msg');
    const m = state.thread?.messages.find((x) => x.id === msgEl?.dataset.mid);
    if (!m) return;
    e.preventDefault();
    attMenu({ x: e.clientX, y: e.clientY }, m, m.attachments[Number(att.dataset.att)]);
  });

  // 쓰기
  edMain = setupEditor($('#cp-editor'), { onFiles: addFiles });
  edSig = setupEditor($('#cp-sig'), { onFiles: () => toast('서명에는 그림만 넣을 수 있습니다.') });
  $('#cp-sig').addEventListener('input', syncSigBox);
  $('#compose').addEventListener('wheel', (e) => { if (!e.ctrlKey) return; e.preventDefault(); setCpZoom(cpZoom + (e.deltaY < 0 ? 10 : -10)); }, { passive: false });
  $('#cp-zchip').onclick = (e) => { e.stopPropagation(); setCpZoom(100); };
  setCpZoom(cpZoom);
  $('#cp-tools').innerHTML = toolbarHtml().replace(/<\/div>\s*$/, '<button type="button" class="fmt-b fmt-tr" id="cp-translate" title="번역 (Google / AI) — 나란히 확인 후 본문에 넣기">🌐 번역</button></div>');
  $('#cp-translate').onclick = () => openComposeTranslate();
  bindToolbar($('#cp-tools'), cpEditor);
  $('#cp-draft').onclick = () => saveDraft();
  $('#cp-side').onclick = (e) => { e.stopPropagation(); setSplit(!$('.pane-read').classList.contains('split')); };
  // 나란히 보기 경계 (쓰기 창 너비)
  (() => {
    const g = $('#gut-cp');
    const set = (v) => document.documentElement.style.setProperty('--w-cp', `${v}px`);
    const saved = pref.get('wCp', 0); if (saved) set(saved);
    g.addEventListener('pointerdown', (e) => {
      e.preventDefault(); g.setPointerCapture(e.pointerId); document.body.classList.add('resizing');
      const right = $('.pane-read').getBoundingClientRect().right, total = $('.pane-read').getBoundingClientRect().width;
      const move = (ev) => { const v = Math.max(360, Math.min(total - 300, right - ev.clientX)); set(v); g._v = v; };
      const up = () => { g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', up); document.body.classList.remove('resizing'); if (g._v) pref.set('wCp', g._v); };
      g.addEventListener('pointermove', move); g.addEventListener('pointerup', up);
    });
    g.addEventListener('dblclick', () => { document.documentElement.style.removeProperty('--w-cp'); pref.set('wCp', 0); });
  })();
  $('#cpq-toggle').onclick = () => renderQuoteView($('#cp-quote-view').hidden);
  $('#cpq-edit').onclick = () => { setQuoteMode('edit'); cp.dirty = true; $('#cp-quote-edit').focus(); };
  $('#cpq-remove').onclick = () => { setQuoteMode('off'); cp.dirty = true; };
  $('#cpq-restore').onclick = () => { cp.quoteHtml = cp.quoteOrig?.html || cp.quoteHtml; cp.quoteText = cp.quoteOrig?.text || cp.quoteText; setQuoteMode('on'); cp.dirty = true; };
  $('#cp-close').onclick = (e) => { e.stopPropagation(); closeCompose(); };
  $('#cp-min').onclick = (e) => { e.stopPropagation(); $('#compose').classList.toggle('min'); edMain.hide(); };
  $('#cp-float').onclick = (e) => { e.stopPropagation(); setCpFloat(!cp.float); edMain.hide(); if (!cp.float) $('#app').dataset.view = 'read'; $('#cp-side').hidden = !state.thread || cp.float; };
  $('.cp-head').onclick = () => $('#compose').classList.remove('min');
  $('#cp-ccbtn').onclick = () => { $$('#compose [data-cc]').forEach((r) => (r.hidden = false)); $('#cp-cc').focus(); };
  $('#cp-send').onclick = sendCompose;
  $('#cp-attach').onclick = () => $('#file-attach').click();
  $('#file-attach').onchange = (e) => { addFiles([...e.target.files]); e.target.value = ''; };
  $('#cp-from').onchange = () => {
    const next = $('#cp-from').value;
    const prevSig = sigHtml(acc(cp.lastFrom || cp.account));
    if ($('#cp-sig').innerHTML === prevSig || !$('#cp-sig').textContent.trim()) $('#cp-sig').innerHTML = sigHtml(acc(next));
    cp.lastFrom = next;
    syncSigBox();
    $('#cp-msg').textContent = next !== cp.account && cp.threadId ? '다른 계정으로 보내면 새 대화로 보내집니다.' : '';
  };
  $('#cp-atts').onclick = (e) => {
    const rm = e.target.closest('[data-rm]')?.dataset.rm; if (!rm) return;
    if (rm[0] === 'f') cp.files.splice(Number(rm.slice(1)), 1); else cp.origAtts[Number(rm.slice(1))].keep = false;
    renderCpAtts();
  };
  $('#compose').addEventListener('input', () => (cp.dirty = true));
  $('#compose').addEventListener('paste', (e) => {
    if (e.target.closest('[contenteditable]')) return; // 편집기가 처리
    const fs = [...(e.clipboardData?.files || [])];
    if (fs.length) { e.preventDefault(); addFiles(fs); }
  });
  for (const id of ['#cp-to', '#cp-cc', '#cp-bcc']) {
    const el = $(id);
    el.addEventListener('input', () => suggest(el));
    el.addEventListener('keydown', (e) => {
      const box = $('#suggest');
      if (box.hidden) return;
      const lis = $$('li.sug', box); // 키보드는 사람 목록만 (주소록 켜기 줄은 마우스로)
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!lis.length) return;
        sugIdx = (sugIdx + (e.key === 'ArrowDown' ? 1 : -1) + lis.length) % lis.length;
        lis[sugIdx].scrollIntoView({ block: 'nearest' });
        lis.forEach((li, i) => li.classList.toggle('on', i === sugIdx));
      } else if ((e.key === 'Enter' || e.key === 'Tab') && lis[sugIdx]) { e.preventDefault(); pickSuggest(lis[sugIdx]); }
    });
    el.addEventListener('blur', () => setTimeout(() => ($('#suggest').hidden = true), 200));
  }
  $('#suggest').addEventListener('mousedown', (e) => { e.preventDefault(); pickSuggest(e.target.closest('li'), e); });

  // 파일 끌어놓기 → 첨부 (편집기 위에 놓은 그림은 본문에 들어감)
  let dragN = 0;
  const dropOff = () => { dragN = 0; $('#drop').hidden = true; };
  document.addEventListener('ybm-drop-done', dropOff);
  window.addEventListener('dragenter', (e) => { if (cp.open && e.dataTransfer?.types?.includes('Files')) { dragN++; $('#drop').hidden = false; } });
  window.addEventListener('dragleave', () => { if (--dragN <= 0) dropOff(); });
  window.addEventListener('dragover', (e) => { if (cp.open) e.preventDefault(); });
  window.addEventListener('drop', (e) => { if (!cp.open) return; e.preventDefault(); dropOff(); addFiles([...e.dataTransfer.files]); });

  // 처음 화면
  $('#gate').addEventListener('click', (e) => {
    if (e.target.id === 'gate-cid-ok') {
      const v = $('#gate-cid').value.trim();
      if (!/\.apps\.googleusercontent\.com$/.test(v)) { gateMsg('형식 확인: …apps.googleusercontent.com 으로 끝나야 합니다.'); return; }
      auth.setClientId(v); gate(accs().length ? 'connect' : 'add');
    }
    if (e.target.id === 'gate-add') doAdd();
    if (e.target.id === 'gate-cid-reset') gate('client');
    if (e.target.id === 'gate-skip') { gateSkipped = true; gate(null); afterConnect(); }
  });

  // 만료 직전이면, 다음 클릭 때 조용히 새 토큰 받기 (팝업은 클릭 안에서만 허용)
  const tried = new Map();
  document.addEventListener('pointerdown', () => {
    if (DEMO || DESK) return;
    for (const a of accs()) {
      const left = auth.tokenLeft(a.email);
      if (auth.canRefresh(a.email)) continue; // 갱신 열쇠가 있으면 화면 없이 자동 갱신
      if (left > 0 && left < 8 * 60_000 && !auth.isReconnecting(a.email) && Date.now() - (tried.get(a.email) || 0) > 5 * 60_000) {
        tried.set(a.email, Date.now());
        auth.reconnect(a.email).then(() => renderBanner()).catch(() => {});
        break;
      }
    }
  }, true);

  auth.onChange(() => { renderSide(); renderBanner(); });
  window.addEventListener('online', () => loadList({ silent: true }));
  window.addEventListener('offline', () => setSync('offline', '● 오프라인 (저장본 표시 중)'));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && started && connected().length) { loadList({ silent: true }); refreshCounts(); } if (viewing()) clearNewMail(); });
  window.addEventListener('focus', () => { if (viewing()) clearNewMail(); }); // 창을 보면 새 메일 수 0
  setInterval(() => {
    if (document.visibilityState !== 'visible' || !started || state.loading) return;
    if (!connected().length) { renderBanner(); renderSide(); return; }
    loadList({ silent: true });
    refreshCounts();
  }, 90_000);
  setInterval(() => { if (!CPWIN && connected().length) { bg.ranOnce = false; runPrefetch(); } }, 15 * 60_000);
  setInterval(() => { if (started && connected().length) checkNewMail(); }, 60_000);
  if (!DEMO) setInterval(() => auth.refreshAllSilently().then(() => { renderBanner(); renderSide(); }), 4 * 60_000); // 설치 프로그램·웹(연결 유지) 공통
  window.__ybmCompose = () => openCompose({ mode: 'new' });
}

/* ───────── 서비스 워커 (설치·새 버전 안내) ───────── */
function registerSW() {
  if (!('serviceWorker' in navigator) || location.hostname === 'localhost' || location.hostname === '127.0.0.1') return;
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).then((reg) => {
    const ask = (w) => toast('새 버전이 있습니다.', 0, { label: '새로고침', run: () => w.postMessage('skipWaiting') });
    if (reg.waiting && navigator.serviceWorker.controller) ask(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) ask(w); });
    });
    setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
  }).catch((e) => console.warn('[YB-Mail] 서비스 워커', e));
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded && !outbox.length) { reloaded = true; location.reload(); } });
}

/* ───────── 시작 ───────── */
async function boot() {
  $('#version').textContent = DEMO ? `v${VERSION} · 점검용` : `v${VERSION}`;
  state.unread = pref.get('unread', {});
  bind();
  syncInstall();
  document.body.classList.remove('booting');
  if (CPWIN) {
    // 별도 쓰기 창: 본 창에서 넘겨준 내용으로 쓰기 화면만 띄움
    document.body.classList.add('cp-window');
    cp.float = false;
    document.title = '메일 쓰기 – YB-Mail';
    if (DEMO) { const demo = await import('./demo.js'); demo.initDemo(); gm.useBackend(demo.demoBackend); }
    let snap = null;
    try { snap = window.opener?.__ybmTakeDraft?.(CPWIN) || null; } catch { /* 무시 */ }
    await openComposeHere(snap ? { snapshot: snap } : { mode: 'new' });
    cp.dirty = !!snap && snap.mode !== 'new';
    auth.loadGis().catch(() => {});
    return;
  }
  cache.persist();
  if (DEMO) {
    await cache.clearAll();
    const demo = await import('./demo.js');
    demo.initDemo();
    gm.useBackend(demo.demoBackend);
    auth.demoSetup(demo.DEMO_ACCOUNTS);
    window.__ybCheck = checkNewMail;
    people.useDemo((q) => demo.DEMO_PEOPLE.filter((p) => p.name.includes(q) || p.email.includes(q.toLowerCase())));
    afterConnect();
    return;
  }
  if (DESK) {
    document.body.classList.add('desktop');
    await auth.desktopRestore();
    await auth.refreshAllSilently(); // 저장된 연결로 바로 (1시간 재연결 없음)
  } else if (auth.keepOn()) await auth.refreshAllSilently(); // 웹: 갱신 열쇠로 바로 연결
  renderSide();
  renderBanner();
  if (!auth.clientId()) gate('client');
  else if (!accs().length) gate('add');
  else {
    // 연결 전이라도 저장본으로 바로 보여 줌
    started = true;
    selectFolder(state.folder.scope, state.folder.label);
    if (!connected().length) gate('connect'); else afterConnect();
  }
  auth.loadGis().catch((e) => { gateMsg(e.message); toast(e.message, 0); });
  registerSW();
  syncInstall();
  if (new URLSearchParams(location.search).has('compose')) setTimeout(() => openComposeHere({ mode: 'new' }), 600);
}
boot();
