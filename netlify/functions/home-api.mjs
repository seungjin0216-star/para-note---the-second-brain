/* ═══════════════════════════════════════════════════════════
   우리집 — 화면이 부르는 곳
     GET  ?a=config    Firebase 웹 설정 (Netlify 환경변수 VITE_FIREBASE_* 에서. 코드에 안 적음)
     GET  ?a=vapid     알림 공개키
     GET  ?a=health    환경변수가 들어 있나만 (값은 안 보여줌)
     POST {a:'workout', token, who}   운동 다 함 → 상대 + 탭에 알림 (하루 한 번)
     POST {a:'test', token}           내 폰으로 시험 알림
     📚 26-10-29 세무사 박나은 (공부)
     POST {a:'stIn'|'stPause'|'stOut', token}   공부 시작·일시정지·끝 — 박나은 study · 장승진 studyMe · 시각은 서버가 찍음
     ✏️ 26-12-22 연습장 잇기 (연습장은 다른 주소 github.io 라 구글 로그인 대신 짝짓기 번호)
     POST {a:'paperCode', token}      로그인한 사람의 번호 8자리 (10분 · 한 번)
     POST {a:'paperPair', code}       번호 → 그 아이패드 전용 표(토큰) · 서버에는 표의 지문(sha256)만 남김
     POST {a:'paper', pt, data}       연습장 요약 → homes/main/paper/{who}  (표로는 이 쓰기만 됨 · 읽기 안 됨)
     POST {a:'bkPut'|'bkList'|'bkGet', pt, …}  🛟 노트 백업 (자기 것만)
     POST {a:'cheer', token, text}    📣 응원 — 상대 폰으로 (cheers/{id} 에 남김)
   🔴 POST 는 로그인 토큰을 확인하고, 우리집 두 사람 이메일일 때만 합니다
   ═══════════════════════════════════════════════════════════ */
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { admin, HOME, vapidPublic, whoByToken, push, partner, members, nameOf } from './_home.mjs';
import { kst } from '../../public/home/core.js';
import { stDay, applySt, isOpen, isPaused, hm, dur, dayMin } from '../../public/home/study.js';

const H = { 'content-type': 'application/json', 'cache-control': 'no-store' };
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: H });

/* ✏️ 연습장 */
const PAPER_ORIGIN = 'https://seungjin0216-star.github.io';
const sha = s => createHash('sha256').update(String(s)).digest('hex');
const 글 = (s, n) => String(s ?? '').slice(0, n), 수 = (v, max) => Math.min(max, Math.max(0, Math.round(+v || 0))), 날 = s => /^\d{4}-\d{2}-\d{2}$/.test(s);
const 번호들 = v => (Array.isArray(v) ? v : []).map(x => 수(x, 999)).filter(Boolean).slice(0, 400);
/** 연습장이 보낸 것 중 정한 칸만, 정한 크기만 받음 */
export function cleanPaper(d) {
  d = d || {}; const days = {}, arr = x => Array.isArray(x) ? x : [];
  Object.entries(d.days || {}).filter(([k]) => 날(k)).sort().slice(-62).forEach(([k, v]) => { days[k] = { ok: 수(v && v.ok, 999), ng: 수(v && v.ng, 999), sec: 수(v && v.sec, 86400) }; });
  return {
    days, notes: 수(d.notes, 99999),
    waku: arr(d.waku).slice(0, 40).map(w => ({ subj: 글(w && w.subj, 20), t: 글(w && w.t, 60),
      br: arr(w && w.br).slice(0, 40).map(b => ({ t: 글(b && b.t, 60), s: ['r', 'y', 'g'].includes(b && b.s) ? b.s : 'w', n: 수(b && b.n, 999), m: 글(b && b.m, 300) })) })),
    pr: Object.fromEntries(Object.entries(d.pr || {}).slice(0, 60).map(([k, v]) => [글(k, 30), { o: 번호들(v && v.o), x: 번호들(v && v.x) }])),
    nc: arr(d.nc).slice(0, 60).map(x => ({ t: 글(x && x.t, 60), n: 수(x && x.n, 9999) })),
    due: arr(d.due).filter(x => x && 날(x.d)).slice(0, 60).map(x => ({ l: 글(x.l, 60), d: x.d })),
  };
}
async function paper(body) {
  const { db } = admin();
  if (body.a === 'paperPair') {
    const code = String(body.code || '').toUpperCase(), bad = { ok: false, error: '번호가 틀렸거나 10분이 지났습니다 — 새 번호를 만들어 주세요' };
    if (!/^[A-Z2-9]{8}$/.test(code)) return J(bad, 400);
    const pt = randomBytes(24).toString('hex'), ref = db.doc(`homeSecrets/paperCode_${code}`);
    const who = await db.runTransaction(async t => {
      const c = (await t.get(ref)).data();
      if (!c || c.used || c.exp < Date.now()) return null;
      t.set(ref, { used: Date.now() }, { merge: true });
      t.set(db.doc(`homeSecrets/paperTok_${sha(pt)}`), { who: c.who, at: Date.now() });
      return c.who;
    });
    if (!who) return J(bad, 400);
    return J({ ok: true, pt, name: nameOf(await members(db), who) });
  }
  if (!/^[0-9a-f]{48}$/.test(body.pt || '')) return J({ ok: false, unlink: true, error: '이어지지 않은 연습장입니다' }, 403);
  const k = (await db.doc(`homeSecrets/paperTok_${sha(body.pt)}`).get()).data();
  if (!k || k.off) return J({ ok: false, unlink: true, error: '이어지지 않은 연습장입니다' }, 403);
  if (body.a === 'paper') { await db.doc(`${HOME}/paper/${k.who}`).set({ ...cleanPaper(body.data), at: Date.now() }); return J({ ok: true }); }
  /* 🛟 26-12-23 노트 백업 — 사장님 「기존 오답노트가 다 사라짐 머야」 (저장 공간이 다른 화면으로 연 것으로 봄)
     글씨까지 통째로 (압축) homes/main/paperBk/{who}_{지문}_{조각} · 자기 표로 자기 것만 넣고 꺼냄 · 지우는 길은 없음 */
  const B = db.collection(`${HOME}/paperBk`);
  if (body.a === 'bkList') {
    const s = await B.where('who', '==', k.who).select('id', 'upd', 'i', 'n').get(), list = [];
    s.forEach(d => { const x = d.data(); if (x.i === 0) list.push({ id: x.id, upd: x.upd, n: x.n }); });
    return J({ ok: true, list });
  }
  const id = 글(body.id, 80), i = 수(body.i, 40); if (!id) return J({ ok: false, error: '이름 없음' }, 400);
  const ref = B.doc(`${k.who}_${sha(id).slice(0, 24)}_${i}`);
  if (body.a === 'bkGet') { const x = (await ref.get()).data(); return x ? J({ ok: true, upd: x.upd, n: x.n, z: x.z }) : J({ ok: false, error: '없음' }, 404); }
  if (typeof body.z !== 'string' || body.z.length > 800000) return J({ ok: false, error: '너무 큽니다' }, 413);
  await ref.set({ who: k.who, id, upd: Math.max(0, Math.round(+body.upd || 0)), i, n: 수(body.n, 41), z: body.z });
  return J({ ok: true });
}

export default async (req) => {
  const res = await handle(req);
  if (req.headers.get('origin') === PAPER_ORIGIN) res.headers.set('access-control-allow-origin', PAPER_ORIGIN);
  return res;
};
async function handle(req) {
  const url = new URL(req.url);
  try {
    if (req.method === 'GET') {
      const a = url.searchParams.get('a');
      if (a === 'config') {
        const e = process.env;
        return J({
          apiKey: e.VITE_FIREBASE_API_KEY, authDomain: e.VITE_FIREBASE_AUTH_DOMAIN, projectId: e.VITE_FIREBASE_PROJECT_ID,
          storageBucket: e.VITE_FIREBASE_STORAGE_BUCKET, messagingSenderId: e.VITE_FIREBASE_MESSAGING_SENDER_ID, appId: e.VITE_FIREBASE_APP_ID,
        });
      }
      if (a === 'vapid') return J({ key: await vapidPublic() });
      if (a === 'health') return J({ firebaseWeb: !!process.env.VITE_FIREBASE_API_KEY, serviceAccount: !!process.env.FIREBASE_SERVICE_ACCOUNT, now: kst() });
      return J({ ok: true });
    }
    const raw = await req.text(); if (raw.length > 1000000) return J({ ok: false, error: '너무 큽니다' }, 413);
    const body = JSON.parse(raw);
    if (['paperPair', 'paper', 'bkList', 'bkGet', 'bkPut'].includes(body.a)) return await paper(body);
    const who = await whoByToken(body.token || '');
    if (!who) return J({ ok: false, error: '등록된 두 사람 계정이 아닙니다' }, 403);
    const { db } = admin();

    if (body.a === 'workout') {
      const today = kst().date, w = body.who === 'me' || body.who === 'her' ? body.who : who, key = `workout_${w}`;
      const ref = db.doc(`${HOME}/notified/${today}`);
      const done = (await ref.get()).data() || {};
      if (done[key]) return J({ ok: true, already: true });
      await ref.set({ [key]: Date.now() }, { merge: true });
      const m = await members(db);
      const r = await push(db, [partner(w), 'tab'], `💪 ${nameOf(m, body.who === 'me' || body.who === 'her' ? body.who : who)} 오늘 운동 끝!`, String(body.text || '오늘 할 운동을 다 했어요').slice(0, 120), `workout-${who}`);
      return J({ ok: true, ...r });
    }
    if (body.a === 'poke') {   // 「먹으라고 알림」 — 상대 폰으로 바로
      const m = await members(db), to = body.to === 'me' || body.to === 'her' ? body.to : partner(who);
      const r = await push(db, [to], `💊 ${nameOf(m, who)}: 약 먹어요!`, String(body.text || '').slice(0, 120) || '아직 안 먹은 약이 있어요', `poke-${to}`);
      return J({ ok: true, ...r });
    }
    if (body.a === 'added') {  // 🔔 26-10-09 「할일 등록 시 알림」 — 넣은 사람 말고 상대 (탭에서 넣으면 둘 다)
      const m = await members(db), 탭 = body.from === 'tab';
      const to = 탭 ? ['me', 'her'] : [partner(who)];
      const 누가 = 탭 ? '거실 탭' : nameOf(m, who);
      const r = await push(db, to, `${String(body.title || '🔔 새로 넣음').slice(0, 30)} · ${누가}`, String(body.text || '').slice(0, 120), `added-${Date.now()}`);
      return J({ ok: true, ...r });
    }
    if (body.a === 'msg') {    // ✉️ 26-10-06 「장승진만 쓸 수 있는 것으로 … 박나은 폰에 알림」 — 보내는 사람은 me 만, 받는 사람은 her 만
      if (who !== 'me') return J({ ok: false, error: '보낼 수 없는 계정입니다' }, 403);
      const text = String(body.text || '').trim().slice(0, 120);
      if (!text) return J({ ok: false, error: '보낼 말이 없습니다' }, 400);
      const m = await members(db), at = Date.now(), id = `m${at}`;
      // 📜 앱이 열리면 가운데 「어명」으로 띄우려고 남겨 둡니다 (26-10-06 · 화면이 read:true 로 바꿈)
      await db.doc(`${HOME}/msgs/${id}`).set({ from: 'me', to: 'her', text, at, date: kst().date, read: false });
      const r = await push(db, ['her'], `📜 어명이오! — ${nameOf(m, 'me')}`, text, `msg-${at}`);
      return J({ ok: true, ...r });
    }
    /* 📚 공부 시작·끝 (26-10-29) — 사장님: 「공부 서로서로 같이 하는 용도 · 응원하는 사람이 있다」
       시각은 서버가 찍음 · 시작·끝마다 응원하는 사람 폰에 알림 */
    if (['stIn', 'stPause', 'stOut'].includes(body.a)) {
      const T = who === 'me' ? 'studyMe' : 'study';   // 26-12-23 장승진(1차)도 — 기록은 따로
      const kind = { stIn: 'in', stPause: 'pause', stOut: 'out' }[body.a], at = Date.now();
      let day = stDay(at), ref = db.doc(`${HOME}/${T}/${day}`), doc = (await ref.get()).data() || { date: day, sessions: [] };
      if (kind !== 'in' && !isOpen(doc) && !isPaused(doc)) {   // 새벽 5시 넘어 퇴근 — 어제 것을 닫음
        const y = new Date(Date.parse(day + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10), yr = db.doc(`${HOME}/${T}/${y}`), yd = (await yr.get()).data();
        if (isOpen(yd)) { day = y; ref = yr; doc = yd; }
      }
      const 이어서 = kind === 'in' && isPaused(doc);
      const r = applySt(doc, kind, at);
      if (r.err) return J({ ok: false, error: r.err }, 400);
      r.doc.date = day;
      await ref.set(r.doc);
      if (who === 'me' || kind === 'pause' || 이어서) return J({ ok: true, at, day });   // 일시정지·이어서 하기도 알림 없음 · 장승진 시작·끝은 상대에게 알림 안 보냄 (알림 줄이기)
      const m = await members(db), nm = nameOf(m, 'her');
      const 글 = kind === 'in' ? [`📚 ${nm} 공부 시작 ${hm(at)}`, '응원 한마디 보내 주세요 📣'] : [`🌙 ${nm} 공부 끝 ${hm(at)}`, `오늘 ${dur(dayMin(r.doc))} — 수고했다고 말해 주세요`];
      await push(db, ['me'], 글[0], 글[1], `study-${kind}`).catch(() => {});
      return J({ ok: true, at, day });
    }
    if (body.a === 'cheer') {   // 📣 응원 — 둘 다 보낼 수 있음 (받는 사람 = 상대)
      const text = String(body.text || '').trim().slice(0, 80);
      if (!text) return J({ ok: false, error: '응원 글이 없어요' }, 400);
      const m = await members(db), at = Date.now(), to = partner(who);
      await db.doc(`${HOME}/cheers/c${at}`).set({ from: who, to, text, at, date: kst().date });
      const r = await push(db, [to], `📣 ${nameOf(m, who)}의 응원`, text, `cheer-${at}`);
      return J({ ok: true, ...r });
    }
    if (body.a === 'paperCode') {   // ✏️ 헷갈리는 글자(I·O·0·1)는 뺌
      const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', code = Array.from({ length: 8 }, () => abc[randomInt(abc.length)]).join('');
      await db.doc(`homeSecrets/paperCode_${code}`).set({ who, exp: Date.now() + 10 * 60e3 });
      return J({ ok: true, code });
    }
    if (body.a === 'test') {
      const r = await push(db, [body.to || who], '🔔 세무사 합격비법 알림 시험', '이게 보이면 알림이 잘 옵니다', 'test');
      return J({ ok: true, ...r });
    }
    return J({ ok: false, error: '모르는 요청' }, 400);
  } catch (e) {
    return J({ ok: false, error: e.message }, 500);
  }
}
