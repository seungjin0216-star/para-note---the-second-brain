// 🔐 26-12-27 AI 네 가지(ai-*.js)의 로그인 확인 — 전에는 아무나 불러 AI 요금을 쓰고, ai-weekly 는 보내온 uid 의 기록을 읽어 줬음
// 화면은 src/firebase.js aiFetch 가 로그인 표를 붙여 보냄 · 등록된 계정(homes/main members)만
import { admin, members } from './_home.mjs';

export async function 로그인(event) {
  try {
    const h = event.headers || {}, token = String(h.authorization || h.Authorization || '').replace(/^Bearer\s+/i, '');
    if (!token) return null;
    const { db, auth } = admin();
    const t = await auth.verifyIdToken(token), email = String(t.email || '').toLowerCase(), m = await members(db);
    if (!email || !Object.values(m).some(x => String(x.email || '').toLowerCase() === email)) return null;
    return { uid: t.uid };
  } catch (e) { return null; }
}
export const 거절 = { statusCode: 401, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: '로그인이 필요합니다' }) };
