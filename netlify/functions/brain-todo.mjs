/* ═══════════════════════════════════════════════════════════
   🗓 할 일 다이어리 서버 (26-12-31) — 구글 시트 「해야할일」을 읽고 고침
   흐름   클로드 대화방 /해야할일 → 시트 「전체기록」 → 제2의뇌 첫 화면 (체크하면 시트도 완료)
   자리   homeSecrets/brainTodo { sheetId, exam:{t,d}, goal }  ← 저장소가 Public 이라 시트 번호·목표 금액을 코드에 안 적음
   ⚠️ 장승진(me)만. 줄을 지우지 않음 — 상태만 바꿈 (CLAUDE.md ④)
   ⚠️ 「지금할일」 탭은 계산식이라 건드리지 않음. 「전체기록」만
   ═══════════════════════════════════════════════════════════ */
import { createSign } from 'node:crypto';
import { admin, whoByToken } from './_home.mjs';

const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const TAB = '전체기록';
const p2 = n => String(n).padStart(2, '0');
const 오늘 = () => new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);
export const norm = v => { const m = String(v ?? '').match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/); return m ? `${m[1]}-${p2(m[2])}-${p2(m[3])}` : ''; };
const 날짜꼴 = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && !isNaN(Date.parse(d)) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;
/* 계산식·숫자·날짜로 바뀌지 않게 — 모든 글 앞에 ' (시트에는 안 보임) */
const 글 = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n); return t ? `'${t}` : ''; };

let tok = null;
async function token() {
  if (tok && tok.exp > Date.now() + 60e3) return tok.v;
  const sa = JSON.parse(Buffer.from(process.env.FIREBASE_SERVICE_ACCOUNT || '', 'base64').toString());
  const b = o => Buffer.from(JSON.stringify(o)).toString('base64url'), t = Math.floor(Date.now() / 1000);
  const m = `${b({ alg: 'RS256', typ: 'JWT' })}.${b({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/spreadsheets', aud: 'https://oauth2.googleapis.com/token', iat: t, exp: t + 3600 })}`;
  const sig = createSign('RSA-SHA256').update(m).sign(sa.private_key, 'base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${m}.${sig}` }) });
  const d = await r.json(); if (!d.access_token) throw new Error('구글 연결 실패');
  tok = { v: d.access_token, exp: Date.now() + 3500e3 }; return tok.v;
}
async function 시트(id, path, method = 'GET', body) {
  const r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${id}/values${path}`, { method, headers: { authorization: `Bearer ${await token()}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const m = (d.error && d.error.message) || ''; const e = new Error(/has not been used|disabled/.test(m) ? 'api_off' : r.status === 403 || r.status === 404 ? 'not_shared' : 'sheet_' + r.status); throw e; }
  return d;
}
export const 줄로 = values => (values || []).map((v, i) => ({ row: i + 1, no: String(v[0] ?? ''), t: String(v[1] ?? ''), d: norm(v[2]), s: String(v[3] ?? ''), end: norm(v[5]), n: Number(v[6]) || 0, m: String(v[7] ?? '') })).slice(1).filter(x => x.t);
const 읽기 = async id => 줄로((await 시트(id, `/${encodeURIComponent(TAB + '!A1:H2000')}`)).values);

export default async req => {
  try {
    if (req.method !== 'POST') return J({ ok: true });
    const raw = await req.text(); if (raw.length > 5000) return J({ ok: false, error: 'too_big' }, 413);
    const b = JSON.parse(raw);
    let who = null; try { who = await whoByToken(b.token || ''); } catch (e) {}
    if (who !== 'me') return J({ ok: false, error: 'no_auth' }, 403);
    const { db } = admin(), set = (await db.doc('homeSecrets/brainTodo').get()).data();
    if (!set || !set.sheetId) return J({ ok: false, error: 'no_setting' }, 500);
    const id = set.sheetId;
    const 보내기 = async () => J({ ok: true, rows: (await 읽기(id)).filter(r => r.s === '열림' || r.s === '완료'), exam: set.exam || null, goal: set.goal || '' });
    if (b.a === 'list') return await 보내기();

    if (b.a === 'add') {
      const t = 글(b.t, 120); if (!t || !날짜꼴(b.d)) return J({ ok: false, error: 'bad' }, 400);
      const rows = await 읽기(id);
      if (rows.some(r => r.s === '열림' && r.t === t.slice(1))) return J({ ok: false, error: 'dup' }, 409);
      const no = Math.max(0, ...rows.map(r => Number(r.no) || 0)) + 1;
      await 시트(id, `/${encodeURIComponent(TAB + '!A1:H1')}:append?valueInputOption=USER_ENTERED&insertDataOption=OVERWRITE`, 'POST', { values: [[no, t, b.d, '열림', 오늘(), '', 0, 글(b.m, 300)]] });
      return await 보내기();
    }
    /* 고치기 — 직전에 다시 읽어 번호와 이름이 같은 줄이 딱 하나일 때만 */
    const f = (await 읽기(id)).filter(r => r.no === String(b.no) && r.t === String(b.t));
    if (f.length !== 1) return J({ ok: false, error: 'moved' }, 409);
    const x = f[0], 칸 = (c, v) => ({ range: `${TAB}!${c}${x.row}`, values: [[v]] });
    let data;
    if (b.a === 'done' || b.a === 'drop') data = [칸('D', b.a === 'done' ? '완료' : '버림'), 칸('F', 오늘())];
    else if (b.a === 'reopen') data = [칸('D', '열림'), 칸('F', '')];
    else if (b.a === 'move' && 날짜꼴(b.d)) data = [칸('C', b.d), 칸('G', Math.max(0, x.n + (b.undo ? -1 : 1)))];
    else return J({ ok: false, error: 'bad' }, 400);
    await 시트(id, ':batchUpdate', 'POST', { valueInputOption: 'USER_ENTERED', data });
    return await 보내기();
  } catch (e) { return J({ ok: false, error: /^(api_off|not_shared|sheet_\d+)$/.test(e.message) ? e.message : 'fail' }, 502); }
};
