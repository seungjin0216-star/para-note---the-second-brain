"""✏️ 연습장 손글씨 → 와꾸 (26-12-23)
사장님 「내가 적은 와꾸를 알아보고 진짜 와꾸화시킬 수 있어? 내 그림과 내 머리속을 보고」

  cd 제2의뇌/tools
  python3 paper_waku.py read <폴더> [장]     손글씨 노트를 그림(png)으로 — 읽기만. 장 = 0부터 (3 = 4장 차입원가)
  python3 paper_waku.py put <장> <파일.json>  와꾸 넣기 (wdef|재무회계|장) — 전 것은 <파일>.before.json 으로 남김

파일 꼴: {"sheet":{"head":블록(공통 조건),"cols":[{"t":"왼쪽 이름","b":[블록…]},{"t":"오른쪽","b":[…]}],"foot":블록(합치기)}}
  블록 = {"k":"자리이름(한 번 정하면 바꾸지 말 것 · 오답이 여기 붙음)","l":"고르기 이름","n":"1)","m":"큰 줄","x":"식","fr":["분자","분모"],"r":[{"t":"함정","c":"r"},{"t":"더한 것","c":"b"}]}
  사장님 틀: 좌우로 가르기 → 1) 2) 3) 순서 식 → T자로 잔액 맞추기 → 함정은 그 자리에 빨강
🔴 그림·와꾸 내용을 저장소에 넣지 말 것 (공개) — 폴더는 저장소 밖으로
🔴 손글씨 그대로 옮길 것 (줄 순서·빨강). 내가 더한 것은 꼭 "b"(파랑) · 기준서와 다르면 고치지 말고 ⚠ 로 알려 줄 것
"""
import warnings, sys, json, base64, gzip, os, hashlib, time
warnings.filterwarnings('ignore'); sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import todo, requests

F = todo.Firestore(); URL = f"{F.base}/homes/main/paperBk"
val = lambda d: {k: next(iter(v.values())) for k, v in d['fields'].items()}

def records():
    D, tok = {}, None
    while True:
        r = requests.get(URL, headers=F.h, params={'pageSize': 20, **({'pageToken': tok} if tok else {})}, timeout=40); r.raise_for_status(); r = r.json()
        for d in r.get('documents', []):
            x = val(d)
            if x['who'] == 'me': D.setdefault(x['id'], {})[int(x['i'])] = x
        tok = r.get('nextPageToken')
        if not tok: break
    out = []
    for p in D.values():
        if 0 not in p or len(p) != int(p[0]['n']): continue
        z = ''.join(p[j]['z'] for j in range(len(p))); b = base64.b64decode(z[1:]); out.append(json.loads(gzip.decompress(b) if z[0] == 'g' else b))
    return out

def read(folder, ch=None, K=1.5):
    from PIL import Image, ImageDraw
    os.makedirs(folder, mode=0o700, exist_ok=True)
    for p in sorted(records(), key=lambda p: p.get('created', 0)):
        if p['kind'] != 'note' or not p['strokes']: continue
        q = p['qs'][0]
        if ch is not None and q.get('ch') != ch: continue
        h = max(s['p'][i] for s in p['strokes'] for i in range(1, len(s['p']), 3)) + 40
        im = Image.new('RGB', (int(1000 * K), int(h * K)), 'white'); d = ImageDraw.Draw(im)
        for s in sorted(p['strokes'], key=lambda s: s['t'] != 'hl'):
            a = s['p']; pts = [(a[i] * K, a[i + 1] * K) for i in range(0, len(a) - 1, 3)]; w = max(2, int(s['w'] * K * .8)); c = '#fff2a8' if s['t'] == 'hl' else s['c']
            if len(pts) > 1: d.line(pts, fill=c, width=w, joint='curve')
            else: x, y = pts[0]; d.ellipse((x - w / 2, y - w / 2, x + w / 2, y + w / 2), fill=c)
        fn = os.path.join(folder, f"{q.get('ch')}_{q.get('q')}_{p['id'][-4:]}.png"); im.save(fn); print(q.get('subj'), fn, im.size)

def put(ch, path):
    d = json.load(open(path, encoding='utf-8')); sh = d['sheet']; assert sh['cols'] and all(b['m'] for c in sh['cols'] for b in c['b']), '빈 와꾸'
    i = f'wdef|재무회계|{ch}'; doc = f"{URL}/me_{hashlib.sha256(i.encode()).hexdigest()[:24]}_0"; now = int(time.time() * 1000)
    old = requests.get(doc, headers=F.h, timeout=20)
    if old.ok: json.dump(val(old.json()), open(path + '.before.json', 'w'), ensure_ascii=False)
    elif old.status_code != 404: old.raise_for_status()
    z = 'j' + base64.b64encode(json.dumps({'id': i, 'kind': 'waku', 'created': now, 'upd': now, 'def': d}, ensure_ascii=False).encode()).decode()
    S, I = (lambda v: {'stringValue': v}), (lambda v: {'integerValue': str(v)})
    r = requests.patch(doc, headers=F.h, timeout=20, params={'currentDocument.exists': 'true' if old.ok else 'false'},
                       json={'fields': {'who': S('me'), 'id': S(i), 'upd': I(now), 'i': I(0), 'n': I(1), 'z': S(z)}})
    r.raise_for_status(); print('넣음', i, '(고침)' if old.ok else '(새로)')

if __name__ == '__main__':
    a = sys.argv[1:]
    if a[:1] == ['read'] and len(a) >= 2: read(os.path.expanduser(a[1]), int(a[2]) if len(a) > 2 else None)
    elif a[:1] == ['put'] and len(a) == 3: put(int(a[1]), a[2])
    else: print(__doc__)
