// 🔐 26-12-27 AI 네 가지(ai-*.js)의 로그인 확인 — 전에는 아무나 불러 AI 요금을 쓰고, ai-weekly 는 보내온 uid 의 기록을 읽어 줬음
// 화면은 src/firebase.js aiFetch 가 로그인 표를 붙여 보냄 · 등록된 계정(homes/main members)만
// 🔴 .mjs(_home.mjs)를 부르지 말 것 — Netlify 가 ai-*.js 를 require 꼴로 바꿔 돌려 .mjs 를 못 부름 (26-12-27 그래서 502 로 멈췄음)
import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';

export function admin() {
  if (!getApps().length) initializeApp({ credential: cert(JSON.parse(Buffer.from(process.env.FIREBASE_SERVICE_ACCOUNT || '', 'base64').toString())) });
  return { db: getFirestore(), auth: getAuth() };
}
const members = async (db) => { const d = await db.doc('homes/main').get(); return (d.exists && d.data().members) || {}; };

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
