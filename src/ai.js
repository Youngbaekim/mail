// 번역: 기본 Google Cloud 번역(빠르고 저렴) + 선택 시 AI(Claude) 번역
// 키는 이 기기에만 저장, 메일 내용은 번역할 때만 Google 또는 Anthropic으로 전송
const K_KEY = 'ybm-ai-key';
const K_GKEY = 'ybm-gtr-key';
const GAPI = 'https://translation.googleapis.com/language/translate/v2';
const K_CFG = 'ybm-ai-cfg';
const API = 'https://api.anthropic.com/v1/messages';

export const MODELS = [
  ['claude-haiku-5-5', 'Claude Haiku 5.5 — 빠르고 저렴'],
  ['claude-sonnet-5-5', 'Claude Sonnet 5.5 — 품질·속도 균형'],
  ['claude-opus-5-5', 'Claude Opus 5.5 — 최고 품질, 느리고 비쌈'],
];
export const LANGS = [
  ['ko', '한국어'], ['en', '영어'], ['zh', '중국어(간체)'], ['ja', '일본어'], ['vi', '베트남어'],
  ['es', '스페인어'], ['fr', '프랑스어'], ['de', '독일어'], ['ru', '러시아어'], ['id', '인도네시아어'], ['mn', '몽골어'], ['uz', '우즈베크어'],
];
export const TONES = [
  ['plain', '원문 어조 그대로'],
  ['formal', '정중한 비즈니스 문체'],
  ['concise', '간결하게'],
  ['friendly', '친근하게'],
];
const LANG_EN = { ko: 'Korean', en: 'English', zh: 'Simplified Chinese', ja: 'Japanese', vi: 'Vietnamese', es: 'Spanish', fr: 'French', de: 'German', ru: 'Russian', id: 'Indonesian', mn: 'Mongolian', uz: 'Uzbek' };
const TONE_EN = {
  plain: 'Keep the tone and register of the original.',
  formal: 'Use a polite, professional business-email register appropriate for a university administrator writing to external partners.',
  concise: 'Make it concise and clear while keeping every fact, date, number and request.',
  friendly: 'Use a warm, friendly but still professional tone.',
};
export const langName = (c) => (LANGS.find((l) => l[0] === c) || [c, c])[1];

const ls = {
  get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 무시 */ } },
};
export const getKey = () => ls.get(K_KEY, '');
export const setKey = (v) => ls.set(K_KEY, String(v || '').trim());
export const hasKey = () => !!getKey();
export const getGKey = () => ls.get(K_GKEY, '');
export const setGKey = (v) => ls.set(K_GKEY, String(v || '').trim());
export const hasGKey = () => !!getGKey();
export const ENGINES = [['google', 'Google 번역'], ['ai', 'AI 번역 (Claude)']];
export const engineName = (e) => (e === 'ai' ? 'AI 번역' : 'Google 번역');
export const cfg = () => ({ readModel: 'claude-haiku-5-5', writeModel: 'claude-sonnet-5-5', readLang: 'ko', writeLang: 'en', tone: 'formal', engine: 'google', ...ls.get(K_CFG, {}) });
/** 기본 엔진 (Google 키가 없고 Claude 키만 있으면 AI) */
export function defaultEngine() {
  const e = cfg().engine;
  if (e === 'google' && !hasGKey() && hasKey()) return 'ai';
  if (e === 'ai' && !hasKey() && hasGKey()) return 'google';
  return e;
}
export const engineReady = (e) => (e === 'ai' ? hasKey() : hasGKey());
export const setCfg = (patch) => ls.set(K_CFG, { ...cfg(), ...patch });

export class AiError extends Error {}

async function ask({ model, system, user, maxTokens = 8000 }) {
  const key = getKey();
  if (!key) throw new AiError('AI 번역용 API 키가 없습니다. ⚙ → AI 번역 설정에서 등록하세요.');
  const r = await fetch(API, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true', // 서버 없이 브라우저에서 직접 호출
    },
    body: JSON.stringify({ model, max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }] }),
  });
  if (!r.ok) {
    let msg = `${r.status}`;
    try { const j = await r.json(); msg = j.error?.message || msg; } catch { /* 무시 */ }
    if (r.status === 401) throw new AiError('API 키가 올바르지 않습니다. ⚙ → AI 번역 설정에서 확인하세요.');
    if (r.status === 429) throw new AiError('AI 사용량 한도에 걸렸습니다. 잠시 뒤 다시 시도하세요.');
    if (r.status === 400 && /credit|balance|billing/i.test(msg)) throw new AiError('Anthropic 계정의 크레딧(잔액)이 부족합니다.');
    throw new AiError(`AI 번역 오류: ${msg}`);
  }
  const j = await r.json();
  return (j.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('');
}

/** 한글 비율로 대략 판단 */
export function looksKorean(text) {
  const t = String(text || '').replace(/\s+/g, '');
  if (!t) return false;
  const ko = (t.match(/[가-힣]/g) || []).length;
  return ko / t.length > 0.3;
}

/**
 * 받은 메일 본문: 글 조각 목록을 같은 순서·같은 개수로 번역 (서식은 화면에서 그대로 유지)
 * @param {string[]} parts
 */
export async function translateParts(parts, target, onProgress) {
  const out = new Array(parts.length);
  // 너무 길면 나눠 보냄 (조각 경계 유지)
  const chunks = []; let cur = [], len = 0;
  parts.forEach((p, i) => { if (len + p.length > 9000 && cur.length) { chunks.push(cur); cur = []; len = 0; } cur.push(i); len += p.length; });
  if (cur.length) chunks.push(cur);
  let done = 0;
  for (const idx of chunks) {
    const src = idx.map((i) => parts[i]);
    const system = `You translate email text into ${LANG_EN[target] || target}. You receive a JSON array of text fragments taken in order from one HTML email. Return ONLY a JSON array of strings with exactly the same length and order, each element the translation of the matching fragment. Keep leading/trailing spaces, numbers, dates, URLs, email addresses, product and proper names. If a fragment is already in the target language or is only symbols, return it unchanged. No commentary.`;
    const txt = await ask({ model: cfg().readModel, system, user: JSON.stringify(src), maxTokens: Math.min(32000, 1000 + Math.ceil(src.join('').length * 2.5)) });
    let arr;
    try { arr = JSON.parse(txt.slice(txt.indexOf('['), txt.lastIndexOf(']') + 1)); } catch { throw new AiError('번역 결과를 읽지 못했습니다. 다시 시도하세요.'); }
    if (!Array.isArray(arr) || arr.length !== src.length) throw new AiError('번역 결과의 조각 수가 맞지 않습니다. 다시 시도하세요.');
    idx.forEach((i, k) => { out[i] = String(arr[k] ?? parts[i]); });
    done += idx.length; onProgress?.(done / parts.length);
  }
  return out;
}

/** 선택한 글만 번역 (일반 텍스트) */
export async function translateText(text, target) {
  const system = `Translate the user's text into ${LANG_EN[target] || target}. Output only the translation, preserving line breaks. No commentary.`;
  return (await ask({ model: cfg().readModel, system, user: text, maxTokens: Math.min(16000, 500 + text.length * 3) })).trim();
}

/** 쓰는 메일: 본문 HTML을 서식 그대로 번역 (그림은 자리표시로 바꿔 보내고 되돌림) */
export async function translateHtml(html, target, tone) {
  const imgs = [];
  const safe = html.replace(/<img\b[^>]*>/gi, (m) => { imgs.push(m); return `<img data-ybm-keep="${imgs.length - 1}">`; });
  const system = `You translate the body of an email the user is writing into ${LANG_EN[target] || target}. ${TONE_EN[tone] || TONE_EN.plain}
Input is an HTML fragment from a rich-text editor. Return ONLY the translated HTML fragment: keep every tag, attribute, inline style, line break (<br>, <div>) and <img data-ybm-keep="…"> placeholder exactly where they are; translate only the human-readable text. Keep names, numbers, dates, URLs and email addresses accurate. Do not add greetings, signatures or explanations that are not in the source. No code fences.`;
  let out = (await ask({ model: cfg().writeModel, system, user: safe, maxTokens: Math.min(32000, 1500 + safe.length * 3) })).trim();
  out = out.replace(/^```(?:html)?\s*/i, '').replace(/```\s*$/, '');
  return out.replace(/<img data-ybm-keep="(\d+)"\s*\/?>/g, (_, i) => imgs[Number(i)] || '');
}

/** 키 확인용 짧은 호출 */
export async function testKey() {
  const t = await ask({ model: cfg().readModel, system: 'Reply with OK.', user: 'ping', maxTokens: 10 });
  return !!t;
}

/* ───────── Google Cloud 번역 (v2, API 키) ───────── */
async function gCall(q, target, format) {
  const key = getGKey();
  if (!key) throw new AiError('Google 번역 API 키가 없습니다. ⚙ → 번역 설정에서 등록하세요.');
  const r = await fetch(`${GAPI}?key=${encodeURIComponent(key)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ q, target: target === 'zh' ? 'zh-CN' : target, format }),
  });
  if (!r.ok) {
    let msg = `${r.status}`;
    try { const j = await r.json(); msg = j.error?.message || msg; } catch { /* 무시 */ }
    if (r.status === 400 && /API key/i.test(msg)) throw new AiError('Google 번역 API 키가 올바르지 않습니다.');
    if (r.status === 403) throw new AiError(`Google 번역 권한 오류: ${msg} (Cloud Translation API 사용 설정·결제 계정·키 제한을 확인하세요)`);
    if (r.status === 429) throw new AiError('Google 번역 사용량 한도에 걸렸습니다. 잠시 뒤 다시 시도하세요.');
    throw new AiError(`Google 번역 오류: ${msg}`);
  }
  const j = await r.json();
  return (j.data?.translations || []).map((t) => t.translatedText);
}
const unescapeHtml = (s) => { const t = document.createElement('textarea'); t.innerHTML = s; return t.value; };

/** Google: 글 조각 목록 번역 (요청당 100조각·약 5,000자로 나눔) */
export async function gTranslateParts(parts, target, onProgress) {
  const out = new Array(parts.length);
  const chunks = []; let cur = [], len = 0;
  parts.forEach((p, i) => { if ((len + p.length > 5000 || cur.length >= 100) && cur.length) { chunks.push(cur); cur = []; len = 0; } cur.push(i); len += p.length; });
  if (cur.length) chunks.push(cur);
  let done = 0;
  for (const idx of chunks) {
    const res = await gCall(idx.map((i) => parts[i]), target, 'text');
    idx.forEach((i, k) => {
      // 조각 앞뒤 공백 유지 (Google은 잘라냄)
      const lead = /^\s*/.exec(parts[i])[0], trail = /\s*$/.exec(parts[i])[0];
      out[i] = lead + unescapeHtml(String(res[k] ?? parts[i])).trim() + trail;
    });
    done += idx.length; onProgress?.(done / parts.length);
  }
  return out;
}
export async function gTranslateText(text, target) {
  return unescapeHtml((await gCall([text], target, 'text'))[0] || '');
}
export async function gTranslateHtml(html, target) {
  return (await gCall([html], target, 'html'))[0] || '';
}
export async function gTestKey() { await gCall(['ok'], 'ko', 'text'); return true; }

/* ───────── 엔진 공통 입구 ───────── */
export const translatePartsBy = (engine, parts, target, onProgress) => (engine === 'ai' ? translateParts(parts, target, onProgress) : gTranslateParts(parts, target, onProgress));
export const translateTextBy = (engine, text, target) => (engine === 'ai' ? translateText(text, target) : gTranslateText(text, target));
export const translateHtmlBy = (engine, html, target, tone) => (engine === 'ai' ? translateHtml(html, target, tone) : gTranslateHtml(html, target));
