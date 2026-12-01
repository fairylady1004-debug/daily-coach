// 나의 다이어트 코치. 서버 없이 휴대폰 안(localStorage)에만 저장한다. 비용 0원.
(function () {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const KEY = 'diet-coach-v1';
  const FOODS = window.FOODS, COACH = window.COACH;
  const FOOD_BY = Object.fromEntries(FOODS.map((f) => [f.n, f]));
  const SLOTS = ['아침', '점심', '저녁', '간식'];
  const OUT_CHECKS = [
    ['메뉴 고르기', '샤브샤브·생선구이·쌈밥·보쌈이 좋아요. 짜장·돈가스·크림 파스타는 피해요.'],
    ['"밥은 반 공기만" 말하기', '배달이면 밥을 반만 덜어 두고 나머지는 냉장고로.'],
    ['채소 먼저, 천천히', '쌈채소·샐러드부터 5분. 20분 이상 천천히 먹어요.'],
    ['먹고 나서 15분 걷기', '외식한 날은 집까지 한 정거장 걸어도 좋아요.'],
  ];
  // 외식 선택 상태: null(아직 안 고름) / '없어요' / '점심 외식' / '저녁 외식' / '배달'
  const outSel = (d) => (!d.out ? null : !d.out.slot ? '없어요' : d.out.slot.includes('배달') ? '배달' : d.out.slot + ' 외식');
  const CHECK_SVG = '<svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg>';

  // ---------- 날짜 ----------
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const today = () => ymd(new Date());
  const addDays = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return ymd(d); };
  const diffDays = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000);
  const md = (s) => { const d = new Date(s + 'T00:00:00'); return `${d.getMonth() + 1}월 ${d.getDate()}일`; };
  const WD = ['일', '월', '화', '수', '목', '금', '토'];
  const wd = (s) => WD[new Date(s + 'T00:00:00').getDay()];
  const hourNow = () => { const d = new Date(); return d.getHours() + d.getMinutes() / 60; };
  const r1 = (n) => Math.round(n * 10) / 10;
  // "떡 개" 같은 단위는 "떡 11개"로, 나머지는 "0.5공기"로 보여 준다
  function qtyLabel(un, q, big) {
    const m = String(un).match(/^(\S+) ([가-힣]{1,2})$/);
    const num = big ? `<span>${q}</span>` : q;
    const unit = (u) => (big ? `<span style="font-size:1rem;font-weight:600">${esc(u)}</span>` : esc(u));
    return m ? `${unit(m[1] + ' ')}${num}${unit(m[2])}` : `${num}${unit(un)}`;
  }

  // ---------- 저장 ----------
  const DEFAULT_NOTIFY = [
    { time: '08:30', title: '☀️ 아침 명상 3분 + 물 한 컵', body: '몸무게를 재고 앱에 기록해요.' },
    { time: '11:00', title: '💧 오전 물·운동 체크', body: '물 3잔 마셨나요? 의자 다리 펴기 10번!' },
    { time: '13:00', title: '🍽️ 점심 기록하기', body: '채소 → 단백질 → 밥 순서로. 먹고 나서 15분 걷기.' },
    { time: '16:00', title: '💧 오후 물·운동 체크', body: '물 3잔 더! 간식은 견과류 한 줌까지.' },
    { time: '19:30', title: '🌙 저녁 기록 + 물·운동 체크', body: '저녁 기록하고 식후 걷기 해요.' },
    { time: '22:00', title: '✅ 하루 마감', body: '오늘 기록을 마무리하고 주방 문을 닫아요.' },
  ];
  function fresh() {
    return { v: 1, setup: false, profile: null, days: {}, cycle: { last: '', len: 28 }, notify: DEFAULT_NOTIFY.map((n) => ({ ...n })), recent: [] };
  }
  let S;
  try { S = JSON.parse(localStorage.getItem(KEY)) || fresh(); } catch { S = fresh(); }
  if (!S.notify) S.notify = DEFAULT_NOTIFY.map((n) => ({ ...n }));
  if (!S.recent) S.recent = [];
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { toast('저장 공간 문제로 저장하지 못했어요. 설정에서 백업해 주세요.'); }
  }
  try { navigator.storage?.persist?.(); } catch {}
  const dayOf = (k = today()) => { S.days[k] = S.days[k] || { w: null, meals: [], water: 0, checks: {}, poop: null, note: '' }; return S.days[k]; };
  const peek = (k) => S.days[k] || null;
  // 대변 기록: good 시원하게 / little 조금만 / rabbit 토끼똥 / none 못 감 (예전 true·false도 읽음)
  const POOP = { good: '💩 시원하게', little: '🤏 조금만', rabbit: '🐰 토끼똥', none: '✋ 못 갔어요' };
  const pz = (d) => { const v = d?.poop; return v === true ? 'good' : v === false ? 'none' : v || null; };
  const poopBad = (v) => v === 'little' || v === 'rabbit' || v === 'none';
  // 오늘(기록 없으면 어제)부터 거꾸로 세어 변비 같은 날이 며칠 이어졌는지
  function poopStreak(k = today()) {
    let n = 0, i = pz(peek(k)) ? 0 : 1;
    for (; i < 30; i++) { const v = pz(peek(addDays(k, -i))); if (poopBad(v)) n++; else break; }
    return n;
  }
  function poopCoach(k = today()) {
    const v = pz(peek(k)), n = poopStreak(k);
    let bad7 = 0; for (let i = 0; i < 7; i++) if (poopBad(pz(peek(addDays(k, -i))))) bad7++;
    if (!v && !n) return null;
    if (v === 'good') return { tone: 'good', title: '👍 장이 잘 움직이고 있어요', items: ['지금처럼 물 6~8잔, 채소 매 끼니, 식후 걷기를 이어가요.'] };
    const items = [];
    let title;
    if (v === 'little' && n <= 1) {
      title = '🤏 조금만 나온 날';
      items.push('다이어트로 먹는 양이 줄면 변 양도 줄어요. 매일 조금씩 나오면 괜찮아요.', '오늘은 물 8잔, 채소·나물 두 접시를 채워요.');
    } else if (v === 'rabbit' && n <= 1) {
      title = '🐰 토끼똥(딱딱하고 동글동글)이 나온 날';
      items.push('장에 오래 머물러 물기를 빼앗긴 변이에요. 물이 가장 먼저예요. 오늘은 평소보다 2잔 더.', '키위 2개나 푸룬 3~5알, 샐러드에 올리브유 1작은술을 곁들여요.');
    } else {
      title = n >= 2 ? `🚽 변비 ${n}일째예요` : '✋ 오늘은 아직이에요';
      items.push('아침에 일어나자마자 미지근한 물 2컵', '키위 2개, 채소·잡곡을 매 끼니', '식후 걷기 20분 (장이 같이 움직여요)', '아침 먹고 같은 시간에 5분 화장실에 앉기. 발밑에 낮은 받침대를 놓으면 훨씬 쉬워요.');
    }
    if (n >= 3) items.push('배꼽 둘레를 시계 방향으로 5분 문질러요(누워서 무릎 세우고).', '푸룬 5알이나 푸룬주스 한 컵, 차전자피(실리엄)는 물을 충분히 같이 마셔야 해요.');
    if (n >= 5 || bad7 >= 5) items.push('5일 넘게 이어지면 약국에서 상담해요(변비약은 약사와 상의해서 짧게만).');
    if (n >= 7) items.push('일주일 넘게 이어지거나 배가 많이 아프거나 피가 보이면 꼭 병원(내과)에 가요.');
    return { tone: n >= 3 ? 'warn' : 'info', title, items };
  }
  const hasRecord = (d) => d && (d.w || d.meals.length || d.water || Object.values(d.checks).some(Boolean) || d.poop !== null);

  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2800);
  }

  // ---------- 계산 ----------
  const P = () => S.profile;
  const dayNo = () => diffDays(P().start, today()) + 1;
  const weekNo = () => Math.ceil(dayNo() / 7);
  function latestWeight() {
    const ks = Object.keys(S.days).filter((k) => S.days[k].w).sort();
    return ks.length ? { k: ks[ks.length - 1], w: S.days[ks[ks.length - 1]].w } : { k: P().start, w: P().startWeight };
  }
  function avgWeight(endK, n = 7) {
    const ws = [];
    for (let i = 0; i < n; i++) { const d = peek(addDays(endK, -i)); if (d?.w) ws.push(d.w); }
    return ws.length ? ws.reduce((a, b) => a + b, 0) / ws.length : null;
  }
  // 7일 평균이 그 전 7일보다 0.2kg 넘게 안 줄었으면 정체로 본다 (각각 3번 이상 잰 경우만)
  function weightStall(endK = today()) {
    const ws = (from) => { const a = []; for (let i = 0; i < 7; i++) { const d = peek(addDays(from, -i)); if (d?.w) a.push(d.w); } return a; };
    const now = ws(endK), prev = ws(addDays(endK, -7));
    if (now.length < 3 || prev.length < 3) return null;
    const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
    const diff = avg(now) - avg(prev);
    return diff > -0.2 ? r1(diff) : null;
  }
  // 뼈 때리는 한마디: 정체 → 칼로리 초과 → 단것·빨간 음식 → 탄수화물 순으로 하나만
  function boneLine(d, endK = today()) {
    const t = dayTotals(d), target = P().kcal, B = COACH.bones;
    if (!B) return null;
    if (weightStall(endK) !== null) return { why: '일주일 평균 몸무게가 줄지 않았어요', text: pick(B.stall, 1) };
    if (t.kcal > target + 100) return { why: `목표보다 ${t.kcal - target}kcal 더 먹었어요`, text: pick(B.over, 2) };
    if (t.r >= 2 || t.sugar >= 2) return { why: '빨간 음식·단 음식이 많았어요', text: pick(B.sweet, 3) };
    if (t.carbK >= 400) return { why: '밥·면·떡이 많았어요', text: pick(B.carb, 4) };
    return null;
  }
  const boneHtml = (b) => b ? `<div class="bone"><b>🔥 뼈 때리는 한마디</b><p class="bone-t">${esc(b.text)}</p><p class="small muted">${esc(b.why)}</p></div>` : '';
  function activeGoal() {
    const lw = latestWeight().w;
    const goals = P().goals;
    for (let i = 0; i < goals.length; i++) if (lw > goals[i].w) return { ...goals[i], idx: i };
    return null; // 모든 목표 달성 → 유지 모드
  }
  const maintaining = () => !activeGoal();
  function phase() {
    if (maintaining()) return { name: '유지 모드', warn: false };
    const n = dayNo();
    if (n <= 14) return { name: `${weekNo()}주차 · 출발`, warn: false };
    if (n <= 28) return { name: `${weekNo()}주차 · 고비 구간`, warn: true };
    return { name: `${weekNo()}주차 · 습관 만들기`, warn: false };
  }
  function entryRating(f, kcal) {
    if (f.r === 'y' && kcal >= 450) return 'r';
    if (f.r === 'g' && kcal >= 600) return 'y';
    return f.r;
  }
  function dayTotals(d) {
    const t = { kcal: 0, g: 0, y: 0, r: 0, gk: 0, yk: 0, rk: 0, carbK: 0, prot: 0, veg: 0, sugar: 0, fat: 0, slots: new Set() };
    for (const m of d?.meals || []) {
      t.kcal += m.k; t[m.r]++; t[m.r + 'k'] += m.k; t.slots.add(m.slot);
      if (m.t.includes('c')) t.carbK += m.k;
      if (m.t.includes('p')) t.prot++;
      if (m.t.includes('v')) t.veg++;
      if (m.t.includes('s')) t.sugar++;
      if (m.t.includes('f')) t.fat++;
    }
    return t;
  }
  function cycleInfo() {
    const c = S.cycle;
    if (!c.last) return null;
    const since = diffDays(c.last, today()); // 기록한 시작일로부터 며칠 지났나
    let next = addDays(c.last, c.len);
    while (diffDays(next, today()) > 5) next = addDays(next, c.len);
    const to = diffDays(today(), next);
    if (since >= 0 && since <= 5) return { kind: 'period', next, day: since + 1 };
    if (to >= 1 && to <= 7) return { kind: 'pms', to, next };
    if (to <= 0 && to >= -5) return { kind: 'period', next, day: 1 - to };
    return { kind: 'none', to, next };
  }
  function lastRecordBefore(k) {
    for (let i = 1; i <= 60; i++) { const kk = addDays(k, -i); if (kk < P().start) return null; if (hasRecord(peek(kk))) return kk; }
    return null;
  }
  const pick = (arr, salt = 0) => (arr && arr.length ? arr[(diffDays('2026-01-01', today()) + salt) % arr.length] : '');

  // ---------- 다음 끼니 코치 ----------
  function nextMeal() {
    const d = dayOf(), t = dayTotals(d), h = hourNow(), target = P().kcal;
    const remain = target - t.kcal;
    const next = h < 10.5 ? (t.slots.has('아침') ? '점심' : '아침') : h < 15 ? (t.slots.has('점심') ? '저녁' : '점심') : h < 21 ? (t.slots.has('저녁') ? '내일 아침' : '저녁') : '내일 아침';
    const tips = [];
    if (d.out?.slot && !t.slots.has(d.out.slot.replace(' 배달', ''))) {
      const os = d.out.slot, label = os.includes('배달') ? os : os + ' 외식';
      if (os.startsWith('저녁') && next !== '저녁' && next !== '내일 아침') tips.push(`오늘 ${label}이 있으니 ${next}은 가볍게(샐러드 + 단백질) 먹어 두세요.`);
      if (next === os.replace(' 배달', '')) tips.push(`${next}은 ${os.includes('배달') ? '배달' : '외식'}이에요. 아래 "외식 체크"를 먼저 보고 주문하세요.`);
    }
    if (h >= 21) tips.push('주방은 이제 문 닫아요. 양치를 하면 야식 생각이 줄어들어요.');
    if (t.kcal > target) tips.push(`🔥 ${pick(COACH.bones?.over, 2)} 오늘 목표(${target}kcal)를 넘었어요. 지금은 물 한 컵 마시고, 내일 아침부터 다시 시작해요.`);
    else if (t.kcal && remain < 350 && next !== '내일 아침') tips.push(`남은 양이 약 ${remain}kcal예요. ${next}은 가볍게: 샐러드 + 두부·달걀·닭가슴살.`);
    if (t.carbK >= 400) tips.push(`밥·면·떡 같은 탄수화물이 많았어요(약 ${t.carbK}kcal). ${next}은 밥 3숟가락 이하로 줄이고 단백질 + 채소 위주로.`);
    if (t.kcal && !t.prot && h >= 12) tips.push(`아직 단백질이 없어요. ${next}에는 손바닥 크기의 고기·생선·두부·달걀을 꼭 넣어요.`);
    if (t.kcal && !t.veg) tips.push(`채소가 없었어요. ${next}에는 채소 한 접시를 먼저 먹어요.`);
    if (t.r >= 2) tips.push(`빨간 음식이 ${t.r}개예요. 오늘은 식후 걷기를 10분 더 해요.`);
    if (t.sugar >= 2) tips.push('단 음식이 여러 번 있었어요. 오늘 간식은 여기까지, 단 게 당기면 물이나 보리차를 마셔요.');
    if (t.fat >= 2) tips.push('기름진 음식이 많았어요(콜레스테롤 주의). 다음 끼니는 굽거나 찐 요리로.');
    const ci = cycleInfo();
    if (ci?.kind === 'pms' && h < 17) tips.push('생리 전 주간이에요. 오후 3시 간식(그릭요거트·견과류 한 줌·다크초콜릿 2칸)을 미리 정해 두세요.');
    const MENU = {
      '아침': ['라떼 + 삶은 달걀 2개', '라떼 + 그릭요거트 + 블루베리', '통밀빵 1장 + 달걀프라이 + 라떼', '라떼 + 방울토마토 10개 + 삶은 달걀 1개'],
      '점심': ['잡곡밥 반 공기 + 생선구이 + 나물 2가지 + 된장국', '두부 반 모 부침 + 잡곡밥 반 공기 + 김치 + 쌈채소', '닭가슴살 샐러드 + 고구마 반 개', '비빔밥(밥 반, 나물 많이, 달걀) + 미역국', '제육볶음 반 인분 + 쌈채소 듬뿍 + 잡곡밥 1/3 공기'],
      '저녁': ['연어나 고등어 + 브로콜리 + 잡곡밥 3숟가락', '샤브샤브(고기·채소) — 칼국수 사리는 빼기', '계란찜 + 나물 + 두부조림, 밥은 3숟가락', '닭가슴살 + 양배추 + 버섯볶음', '수육 5점 + 쌈채소 + 김치, 밥 없이'],
    };
    const slotKey = next === '내일 아침' ? '아침' : next;
    const menu = slotKey === '저녁' ? pick(dinnerSets(dinnerBudget(d).ok)) : pick(MENU[slotKey]);
    return { next, tips, menu, remain, t };
  }

  // ---------- 저녁 계산 ----------
  // 오늘 목표에서 아침·점심·간식을 빼고, 저녁에 먹을 수 있는 양과 그 양에 맞는 메뉴를 보여 준다.
  const DINNER_SETS = [
    { max: 250, items: ['두부 반 모 부침 + 나물 + 김치 (약 220kcal)', '닭가슴살 1팩 + 샐러드(오리엔탈 1숟가락) (약 200kcal)', '계란찜 + 브로콜리 + 버섯볶음 (약 210kcal)'] },
    { max: 400, items: ['생선구이 + 나물 2가지 + 잡곡밥 3숟가락 (약 380kcal)', '샤브샤브 고기·채소, 칼국수·죽은 빼기 (약 350kcal)', '수육 5점 + 쌈채소 + 김치, 밥 없이 (약 330kcal)'] },
    { max: 9999, items: ['잡곡밥 반 공기 + 고등어구이 + 나물 + 된장국 (약 500kcal)', '제육볶음 반 인분 + 쌈채소 듬뿍 + 잡곡밥 1/3공기 (약 480kcal)', '닭가슴살 샐러드 + 고구마 반 개 + 삶은 달걀 1개 (약 430kcal)'] },
  ];
  function dinnerBudget(d) {
    const target = P().kcal;
    const before = (d.meals || []).filter((m) => m.slot !== '저녁').reduce((a, m) => a + m.k, 0);
    const room = target - before;
    // 저녁은 아무리 남아도 550kcal까지만 권하고, 넘쳤어도 채소·단백질 150kcal는 먹게 한다
    const ok = Math.max(150, Math.min(550, room));
    return { target, before, room, ok };
  }
  function dinnerSets(ok) { return (DINNER_SETS.find((x) => ok <= x.max) || DINNER_SETS[2]).items; }
  function dinnerCard(d) {
    const t = dayTotals(d);
    const ate = (sl) => (d.meals || []).filter((m) => m.slot === sl).reduce((a, m) => a + m.k, 0);
    const b = dinnerBudget(d);
    const line = (n, k) => `<div class="row between"><span>${n}</span><b class="num">${k ? `− ${k}kcal` : '—'}</b></div>`;
    if (t.slots.has('저녁')) {
      const left = b.target - t.kcal;
      return `<div class="card next stack" style="gap:6px">
        <h3 style="margin:0">🧮 오늘 남은 칼로리</h3>
        <div class="row between"><span>목표 ${b.target} − 먹은 ${t.kcal}</span><b class="num" style="font-size:1.5rem;color:${left >= 0 ? 'var(--g)' : 'var(--r)'}">${left >= 0 ? `${left}kcal 남음` : `${-left}kcal 넘음`}</b></div>
        <p class="small">${left >= 0 ? '저녁까지 잘 마쳤어요! 이제 주방은 문 닫고, 배고프면 물이나 보리차를 마셔요.' : '괜찮아요. 저녁 먹고 15분 걷고, 내일 아침부터 다시 시작해요.'}</p>
      </div>`;
    }
    const msg = b.room <= 150
      ? `오늘 목표를 거의 다 채웠어요. 그래도 굶지 말고 <b>채소 + 두부·달걀로 150kcal 정도</b>만 가볍게 드세요.`
      : b.room > 550
        ? `여유가 있지만 저녁은 <b>${b.ok}kcal까지만</b> 드세요. 저녁을 가볍게 먹어야 다음 날 아침 몸무게가 잘 내려가요.`
        : `저녁은 <b>${b.ok}kcal 안에서</b> 드시면 오늘 목표를 지켜요.`;
    return `<div class="card next stack" style="gap:8px">
      <h3 style="margin:0">🧮 저녁은 얼마나 먹을까?</h3>
      <div class="stack small" style="gap:2px">
        <div class="row between"><span>오늘 목표</span><b class="num">${b.target}kcal</b></div>
        ${line('아침', ate('아침'))}${line('점심', ate('점심'))}${ate('간식') ? line('간식', ate('간식')) : ''}
      </div>
      <div class="row between" style="border-top:1px solid var(--line);padding-top:8px"><b>오늘 남은 칼로리</b><b class="num" style="font-size:1.15rem">${b.room}kcal</b></div>
      <div class="row between"><b>저녁에 먹을 수 있는 양</b><b class="num" style="font-size:1.6rem;color:var(--r)">${b.ok}kcal</b></div>
      <p class="small">${msg}</p>
      <div><b class="small">이 양에 맞는 저녁</b><ul class="small" style="margin:4px 0 0;padding-left:20px">${dinnerSets(b.ok).map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
    </div>`;
  }

  // ---------- 화면 공통 ----------
  let VIEW = 'today';
  function header() {
    if (!S.setup) { $('#dayLabel').textContent = ''; $('#headline').textContent = '나의 다이어트 코치'; $('#phasePill').hidden = true; return; }
    const k = today();
    $('#dayLabel').textContent = `${md(k)} (${wd(k)}) · 시작 ${dayNo()}일째`;
    const g = activeGoal(), lw = latestWeight().w;
    $('#headline').textContent = g ? `${g.w}kg까지 −${r1(lw - g.w).toFixed(1)}kg` : `유지 중 · ${lw}kg`;
    const ph = phase();
    const pill = $('#phasePill'); pill.hidden = false; pill.textContent = ph.name; pill.classList.toggle('warn', ph.warn);
  }
  function go(v) {
    if (v === 'meal' && VIEW !== 'meal') mealDay = null;
    VIEW = v;
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
    render();
    window.scrollTo(0, 0);
  }
  function render() {
    header();
    $('#tabs').hidden = !S.setup;
    if (!S.setup) return renderSetup();
    ({ today: renderToday, meal: renderMeal, coach: renderCoach, weight: renderWeight, settings: renderSettings })[VIEW]();
  }
  document.querySelectorAll('#tabs button').forEach((b) => { b.onclick = () => go(b.dataset.v); });

  // ---------- 처음 설정 ----------
  function renderSetup(edit) {
    const p = S.profile || {};
    const sw = p.startWeight || '';
    $('#view').innerHTML = `
      <div class="stack">
        <div class="card">
          <h2>${edit ? '내 정보 고치기' : '처음 한 번만 적어 주세요'}</h2>
          <p class="muted small" style="margin-top:4px">이 정보와 기록은 이 휴대폰 안에만 저장돼요. 인터넷으로 보내지 않아요.</p>
        </div>
        <div class="card stack">
          <div class="grid2">
            <label class="f">키 (cm)<input type="number" id="sHeight" inputmode="decimal" value="${p.height || ''}"></label>
            <label class="f">시작 몸무게 (kg)<input type="number" id="sWeight" inputmode="decimal" step="0.1" value="${sw}"></label>
          </div>
          <div class="grid2">
            <label class="f">1단계 목표 (kg)<input type="number" id="g1" inputmode="decimal" step="0.1" value="${p.goals?.[0]?.w || ''}"></label>
            <label class="f">언제까지<input type="date" id="g1d" value="${p.goals?.[0]?.by || addDays(today(), 77)}"></label>
          </div>
          <div class="grid2">
            <label class="f">2단계 목표 (kg)<input type="number" id="g2" inputmode="decimal" step="0.1" value="${p.goals?.[1]?.w || ''}"></label>
            <label class="f">언제까지<input type="date" id="g2d" value="${p.goals?.[1]?.by || addDays(today(), 151)}"></label>
          </div>
          <label class="f">하루 칼로리 목표 (kcal)<input type="number" id="sKcal" inputmode="numeric" step="50" value="${p.kcal || 1250}"></label>
          <p class="muted small">목표는 한 달에 약 2kg(일주일 0.5kg) 속도가 안전해요. 체구가 작은 여성은 보통 하루 1,200~1,300kcal + 매일 걷기면 이 속도가 나와요.</p>
          ${edit ? '' : `<label class="f">마지막 생리 시작일 (모르면 비워 두세요)<input type="date" id="sCycle"></label>`}
          <p class="err" id="sErr" style="color:var(--r);font-weight:700"></p>
          <button class="btn wide" id="sGo">${edit ? '저장하기' : '시작하기'}</button>
          ${edit ? '<button class="btn ghost wide" id="sBack">취소</button>' : ''}
        </div>
      </div>`;
    const w = $('#sWeight');
    w.oninput = () => {
      const v = Number(w.value);
      if (!edit && v > 30) { $('#g1').value = Math.round(v * 0.92); $('#g2').value = Math.round(v * 0.88); }
    };
    if (edit) $('#sBack').onclick = () => go('settings');
    $('#sGo').onclick = () => {
      const height = Number($('#sHeight').value), startWeight = Number($('#sWeight').value);
      const g1 = Number($('#g1').value), g2 = Number($('#g2').value), kcal = Number($('#sKcal').value);
      if (!(height > 100 && startWeight > 30 && g1 > 30 && kcal >= 900)) { $('#sErr').textContent = '키, 몸무게, 1단계 목표, 칼로리를 확인해 주세요.'; return; }
      if (kcal < 1100) { $('#sErr').textContent = '하루 1,100kcal 아래는 근육이 빠지고 요요가 오기 쉬워요. 1,100 이상으로 정해 주세요.'; return; }
      const goals = [{ w: g1, by: $('#g1d').value }];
      if (g2 > 30 && g2 < g1) goals.push({ w: g2, by: $('#g2d').value });
      S.profile = { ...(S.profile || {}), height, startWeight, goals, kcal, start: S.profile?.start || today() };
      if (!edit) {
        dayOf().w = startWeight;
        const cy = $('#sCycle').value; if (cy) S.cycle.last = cy;
      }
      S.setup = true; save();
      toast(edit ? '저장했어요.' : '시작해요! 오늘이 1일째예요.');
      go(edit ? 'settings' : 'today');
    };
  }

  // ---------- 오늘 ----------
  function banners() {
    const out = [];
    const k = today(), n = dayNo();
    const last = lastRecordBefore(k);
    const st = weightStall(k);
    if (st !== null) out.push(`<div class="banner warn"><b>🔥 뼈 때리는 한마디</b><span style="font-weight:700">${esc(pick(COACH.bones?.stall, 1))}</span><br><span class="small">일주일 평균 몸무게가 지난주보다 ${st > 0 ? `${st}kg 늘었어요` : '거의 그대로예요'}. 이번 주는 저녁 밥을 3숟가락으로 줄이고, 식후 걷기를 매일 해요.</span></div>`);
    if (n > 2 && last && diffDays(last, k) >= 3 && !hasRecord(peek(k))) {
      out.push(`<div class="banner warn"><b>다시 오셨네요! 그게 제일 중요해요 👏</b>${diffDays(last, k) - 1}일 동안 기록이 없었어요. 지난 건 잊고, 오늘은 <b style="display:inline">몸무게 + 한 끼만</b> 기록해도 성공이에요.</div>`);
    }
    if (n >= 15 && n <= 28 && !maintaining()) {
      out.push(`<div class="banner warn"><b>⚠️ 3주 고비 구간 (${n}일째)</b>예전에 관리가 느슨해지던 시기예요. 이번엔 다르게 해요.<ul><li>알림은 끄지 않기</li><li>바쁜 날은 한 줄만이라도 기록하기</li><li>이번 주 "계획된 맛있는 날" 하루를 미리 정하기</li></ul></div>`);
    }
    const ci = cycleInfo();
    if (ci?.kind === 'pms') out.push(`<div class="banner info"><b>🌙 생리 예정 ${ci.to}일 전</b>과자·초콜릿이 당기는 주간이에요. 의지 탓이 아니에요. 오후 3시 간식을 미리 정해 두고, 이 주에는 몸무게가 0.5~1kg 늘어도 부기라서 괜찮아요.</div>`);
    if (ci?.kind === 'period') out.push(`<div class="banner info"><b>🌙 생리 ${ci.day}일째</b>몸이 붓고 피곤할 수 있어요. 운동은 가볍게 걷기만, 따뜻한 물을 자주 드세요.</div>`);
    const ps = poopStreak(k);
    if (ps >= 3) out.push(`<div class="banner warn"><b>🚽 변비 ${ps}일째예요</b>아래 화장실 칸의 코치 안내를 오늘 하나씩 해 봐요.</div>`);
    if (maintaining()) {
      const final = P().goals[P().goals.length - 1].w, a = avgWeight(k);
      if (a && a > final + 1) out.push(`<div class="banner warn"><b>🔔 유지 경보</b>일주일 평균이 ${r1(a)}kg으로 목표(${final}kg)보다 1kg 넘게 늘었어요. 이번 주는 다시 "감량 모드"로 기록을 꼼꼼히 해요.</div>`);
      else out.push(`<div class="banner good"><b>🎉 목표 달성! 유지 모드예요</b>${final}kg ± 1kg를 지키면 돼요. 몸무게와 저녁 기록만 꾸준히 해요.</div>`);
    }
    return out.join('');
  }

  function renderToday() {
    const k = today(), d = dayOf(), t = dayTotals(d), h = hourNow();
    const ex = COACH.exercise(weekNo());
    const prevW = (() => { for (let i = 1; i < 30; i++) { const p = peek(addDays(k, -i)); if (p?.w) return p.w; } return null; })();
    const target = P().kcal;
    const pct = (x) => Math.min(100, (x / Math.max(target, t.kcal)) * 100);
    const nm = nextMeal();
    const cyc = cycleInfo();
    const tasks = [
      { id: 'med', t: '아침 명상 3분', when: '08:30', d: pick(COACH.meditations) },
      { id: 'home', t: '무릎 편한 근력 운동', when: '오전', d: ex.home },
      { id: 'walkL', t: `점심 먹고 걷기 ${ex.walk}분`, when: '13:00~', d: '식후 바로 걸으면 혈당이 덜 올라요.' },
      { id: 'walkD', t: `저녁 먹고 걷기 ${ex.walk}분`, when: '19:30~', d: '집 근처 한 바퀴, 실내 제자리 걷기도 OK.' },
    ];
    const done = (id) => Boolean(d.checks[id]);
    const score = [d.w, t.slots.size >= 2, d.water >= 6, done('walkL') || done('walkD'), done('med'), d.poop !== null].filter(Boolean).length;
    const cups = (from, n, label) => `<div class="cupgroup"><span>${label}</span><div class="cups">${Array.from({ length: n }, (_, i) => `<button class="cup ${d.water > from + i ? 'on' : ''}" data-cup="${from + i}" aria-label="물 ${from + i + 1}잔째"></button>`).join('')}</div></div>`;

    $('#view').innerHTML = `
      <div class="stack">
        ${banners()}
        ${COACH.mindset ? `<div class="card mind"><b>🌱 오늘의 마음 한 줄</b><p>${esc(pick(COACH.mindset))}</p></div>` : ''}
        <div class="card">
          <h3>⚖️ 오늘 몸무게</h3>
          ${d.w && !renderToday.editW ? `
            <div class="row between"><div><span class="kcal-big num">${d.w}kg</span>
            ${prevW ? `<span class="muted" style="margin-left:8px;font-weight:600">지난번보다 ${d.w - prevW <= 0 ? '−' : '+'}${Math.abs(r1(d.w - prevW)).toFixed(1)}kg</span>` : ''}</div>
            <button class="linkbtn" id="wEdit">고치기</button></div>
            <p class="muted small" style="margin-top:4px">하루하루는 오르내려요. 일주일 평균을 보세요.</p>` : `
            <div class="wt-input"><input type="number" id="wIn" inputmode="decimal" step="0.1" placeholder="${prevW || P().startWeight}" value="${d.w || ''}"><span style="font-weight:700">kg</span><button class="btn" id="wSave">기록</button></div>
            <p class="muted small" style="margin-top:6px">하루 한 번, <b>아침에 화장실 다녀온 뒤 먹기 전</b>에 재요. 저녁에 재면 먹은 것·물 때문에 0.5~1kg 더 나와서 비교가 헷갈려요. 아침을 놓쳤으면 저녁에 재도 괜찮아요.</p>`}
        </div>

        <div class="card">
          <div class="row between"><h3 style="margin:0">🍽️ 오늘 먹은 양</h3><button class="btn sm" id="goMeal">+ 식사 기록</button></div>
          <div class="row between" style="margin:10px 0 6px"><span><span class="kcal-big num">${t.kcal}</span> <span class="muted">/ ${target}kcal</span></span>
          <span class="dots3 num"><span><i class="dot g" style="display:inline-block"></i> ${t.g}</span><span><i class="dot y" style="display:inline-block"></i> ${t.y}</span><span><i class="dot r" style="display:inline-block"></i> ${t.r}</span></span></div>
          <div class="kbar"><i class="g" style="width:${pct(t.gk)}%"></i><i class="y" style="width:${pct(t.yk)}%"></i><i class="r" style="width:${pct(t.rk)}%"></i></div>
          <p class="small muted" style="margin-top:6px">${t.kcal ? `기록한 끼니: ${[...t.slots].join(', ')}` : '아직 기록이 없어요. 먹기 전에 기록하면 덜 먹게 돼요.'}</p>
        </div>

        ${t.slots.has('아침') || t.slots.has('점심') ? dinnerCard(d) : ''}
        <div class="card next">
          <h3>🧭 ${esc(nm.next)}은 이렇게</h3>
          <p><b>추천:</b> ${esc(nm.menu)}</p>
          ${nm.tips.length ? `<ul>${nm.tips.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="muted small" style="margin-top:4px">지금까지 아주 좋아요! 이대로만 가요.</p>'}
        </div>

        <div class="card">
          <div class="row between"><h3 style="margin:0">💧 물 ${d.water} / 8잔 ${d.water >= 8 ? '<span style="color:var(--g)">최고!</span>' : d.water >= 6 ? '<span style="color:var(--g)">기본 달성</span>' : ''}</h3><span class="muted small">한 잔 = 종이컵 1개(200ml)</span></div>
          <div class="row" style="gap:10px;margin-top:10px;align-items:flex-start">${cups(0, 3, '아침')}${cups(3, 3, '점심')}${cups(6, 2, '저녁')}</div>
        </div>

        <div class="card">
          <h3>✅ 오늘 할 일</h3>
          ${tasks.map((x) => `<div class="task ${done(x.id) ? 'done' : ''}"><button class="ck" data-ck="${x.id}" aria-label="${esc(x.t)} 완료">${CHECK_SVG}</button><span class="t">${esc(x.t)}</span><span class="when">${x.when}</span><span class="d">${esc(x.d)}</span></div>`).join('')}
          ${ex.note ? `<p class="small" style="margin-top:8px;font-weight:600;color:var(--accent)">${esc(ex.note)}</p>` : ''}
        </div>

        <div class="card">
          <h3>🍜 오늘 외식·배달 있어요?</h3>
          <div class="slots">${['없어요', '점심 외식', '저녁 외식', '배달'].map((o) => `<button data-out="${o}" class="${outSel(d) === o ? 'on' : ''}">${o.replace(' 외식', '')}</button>`).join('')}</div>
          ${d.out?.slot ? `<p class="small muted" style="margin-top:8px">미리 체크하면 덜 먹게 돼요.</p>${OUT_CHECKS.map((c, i) => `<div class="task ${d.out.checks?.[i] ? 'done' : ''}"><button class="ck" data-oc="${i}" aria-label="${esc(c[0])} 완료">${CHECK_SVG}</button><span class="t">${esc(c[0])}</span><span></span><span class="d">${esc(c[1])}</span></div>`).join('')}` : ''}
        </div>

        <div class="card">
          <h3>🌙 생리</h3>
          ${cyc ? `<p>${cyc.kind === 'period' ? `지금 생리 ${cyc.day}일째예요. 다음 예정일은 ${md(addDays(S.cycle.last, S.cycle.len))}쯤이에요.` : `다음 예정일 <b style="display:inline">${md(cyc.next)}</b> (${cyc.to}일 남음)`}</p>` : '<p class="muted small">시작일을 알려 주시면 생리 전 주간에 간식 주의 안내를 드려요.</p>'}
          <p style="font-weight:600;font-size:.92rem;margin-top:10px">생리 시작한 날</p>
          <div class="row" style="gap:8px;margin-top:4px;flex-wrap:nowrap">
            <input type="date" id="periodDate" max="${k}" value="${S.cycle.last}" style="flex:1;min-width:0">
            <button class="btn sm ghost" data-pd="-1">어제</button><button class="btn sm ghost" data-pd="0">오늘</button>
          </div>
          ${S.cycle.last ? `<p class="small muted" style="margin-top:6px">기록된 시작일: ${md(S.cycle.last)}</p>` : ''}
        </div>

        <div class="card">
          <h3>🚽 오늘 화장실(대변)은 어땠나요?</h3>
          <div class="yn poop4">${Object.entries(POOP).map(([key, label]) => `<button data-poop="${key}" class="${pz(d) === key ? 'on' : ''}">${label}</button>`).join('')}</div>
          ${(() => { const pc = poopCoach(k); return pc ? `<div class="banner ${pc.tone}" style="margin-top:10px"><b>${pc.title}</b><ul>${pc.items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''; })()}
        </div>

        <div class="card">
          <h3>🌙 하루 마감 ${h >= 20 ? '' : '<span class="muted small">(밤 10시 알림)</span>'}</h3>
          <p style="font-weight:700">오늘 점수 ${'★'.repeat(score)}${'☆'.repeat(6 - score)} <span class="muted small">(${score}/6)</span></p>
          <p class="muted small">몸무게 · 두 끼 이상 기록 · 물 6잔 · 걷기 · 명상 · 화장실 체크</p>
          <label class="f" style="margin-top:10px">오늘 한 줄 (잘한 점이나 내일 다짐)<textarea id="note" placeholder="예) 떡볶이 먹었지만 떡 10개만! 내일은 점심에 생선">${esc(d.note)}</textarea></label>
          <p class="small" style="margin-top:8px;color:var(--navy);font-weight:600">${esc(pick(COACH.cheers, 3))}</p>
        </div>
      </div>`;

    const wSave = $('#wSave');
    if (wSave) wSave.onclick = () => {
      const v = Number($('#wIn').value);
      if (!(v > 30 && v < 200)) return toast('몸무게를 숫자로 적어 주세요. 예) 54.2');
      d.w = r1(v); renderToday.editW = false; save(); toast('몸무게를 기록했어요.'); render();
    };
    const wEdit = $('#wEdit'); if (wEdit) wEdit.onclick = () => { renderToday.editW = true; renderToday(); };
    $('#goMeal').onclick = () => go('meal');
    document.querySelectorAll('[data-cup]').forEach((b) => b.onclick = () => {
      const i = Number(b.dataset.cup);
      d.water = d.water > i ? i : i + 1; save(); renderToday();
      if (d.water === 8) toast('물 8잔 달성! 최고예요 💧');
      else if (d.water === 6) toast('6잔, 기본 달성! 2잔 더 마시면 변비에 더 좋아요.');
    });
    document.querySelectorAll('[data-ck]').forEach((b) => b.onclick = () => {
      const id = b.dataset.ck; d.checks[id] = !d.checks[id]; save(); renderToday();
      if (d.checks[id]) toast('잘했어요! 👏');
    });
    document.querySelectorAll('[data-out]').forEach((b) => b.onclick = () => {
      const o = b.dataset.out;
      if (o === '없어요') d.out = { slot: '', checks: {} };
      else if (o === '배달') d.out = { slot: (hourNow() < 15 ? '점심' : '저녁') + ' 배달', checks: {} };
      else d.out = { slot: o.replace(' 외식', ''), checks: d.out?.checks || {} };
      save(); renderToday();
    });
    document.querySelectorAll('[data-oc]').forEach((b) => b.onclick = () => { const i = b.dataset.oc; d.out.checks = d.out.checks || {}; d.out.checks[i] = !d.out.checks[i]; save(); renderToday(); });
    const setPeriod = (v) => {
      if (!v || v > today()) return toast('오늘이나 지난 날짜로 골라 주세요.');
      S.cycle.last = v; save(); toast(`${md(v)} 생리 시작으로 기록했어요. 몸 따뜻하게 하세요.`); render();
    };
    $('#periodDate').onchange = (e) => setPeriod(e.target.value);
    document.querySelectorAll('[data-pd]').forEach((b) => b.onclick = () => setPeriod(addDays(today(), Number(b.dataset.pd))));
    document.querySelectorAll('[data-poop]').forEach((b) => b.onclick = () => { d.poop = pz(d) === b.dataset.poop ? null : b.dataset.poop; save(); renderToday(); });
    const note = $('#note'); note.oninput = () => { d.note = note.value; clearTimeout(note.t); note.t = setTimeout(save, 400); };
  }

  // ---------- 식사 기록 ----------
  let mealSlot = null, mealCat = 'recent', mealQ = '', mealDay = null;
  const autoSlot = () => { const h = hourNow(); return h < 10.5 ? '아침' : h < 15 ? '점심' : h < 17.5 ? '간식' : h < 21 ? '저녁' : '간식'; };
  function foodGridHtml() {
    const key = mealQ.replace(/\s/g, '');
    const list = FOODS.filter((f) => {
      if (key) return (f.n + (f.k || '')).replace(/\s/g, '').includes(key);
      if (mealCat === 'recent') return S.recent.includes(f.n);
      if (mealCat === 'all') return true;
      return f.c === mealCat;
    });
    if (mealCat === 'recent' && !key) list.sort((a, b) => S.recent.indexOf(a.n) - S.recent.indexOf(b.n));
    return list.map((f) => `<button class="food" data-food="${esc(f.n)}"><i class="dot ${f.r}"></i>${esc(f.n)}</button>`).join('')
      || '<p class="muted" style="grid-column:1/-1">찾는 음식이 없어요. 아래 "직접 입력"을 눌러 주세요.</p>';
  }
  // 지난 날 코치 한마디: 잘한 것 / 더 노력할 것 / 주의할 것
  function dayReview(d) {
    const t = dayTotals(d), target = P().kcal, ck = d.checks || {}, water = d.water || 0;
    const good = [], more = [], warn = [];
    const has = (sl) => t.slots.has(sl);
    if (!t.kcal) more.push('식사 기록이 없어요. 바쁜 날도 한 줄만 적어 두면 코치가 도와줄 수 있어요.');
    else if (t.kcal <= target && t.kcal >= target * 0.7) good.push(`칼로리 ${t.kcal}kcal로 목표(${target}) 안에서 잘 먹었어요.`);
    else if (t.kcal < target * 0.7) warn.push(`${t.kcal}kcal로 너무 적게 먹었어요(빠진 기록이 있으면 아래에서 추가해 주세요). 굶으면 다음 날 폭식이 와요.`);
    else if (t.kcal <= target + 200) more.push(`목표보다 ${t.kcal - target}kcal 조금 넘었어요. 간식 하나만 줄이면 딱 맞아요.`);
    else warn.push(`목표보다 ${t.kcal - target}kcal 많이 먹었어요. 다음 날은 저녁 밥을 3숟가락으로 줄여요.`);
    if (t.kcal && t.veg >= 2) good.push('채소를 여러 번 챙겨 먹었어요. 혈당이 덜 올라요.');
    else if (t.kcal) more.push('채소가 부족했어요. 끼니마다 채소·나물을 먼저 한 접시 먹어요.');
    if (t.kcal && t.prot >= 2) good.push('단백질(고기·생선·달걀·두부)을 잘 챙겼어요.');
    else if (t.kcal) more.push('단백질이 적었어요. 점심·저녁에 손바닥 크기 단백질을 넣어요.');
    if (t.kcal && !t.r) good.push('빨간 음식 없이 하루를 보냈어요. 최고예요!');
    if (t.r >= 2) warn.push(`빨간 음식이 ${t.r}개였어요. 하루 1개까지로 줄여요.`);
    if (t.carbK >= 400) warn.push(`밥·면·떡 같은 탄수화물이 약 ${t.carbK}kcal로 많았어요(혈당 주의).`);
    if (t.sugar >= 2) warn.push('단 음식이 여러 번 있었어요. 단 게 당기면 견과류나 다크초콜릿 2칸으로 바꿔요.');
    if (t.fat >= 2) warn.push('기름진 음식이 많았어요(LDL 콜레스테롤 주의). 굽거나 찐 요리로 바꿔요.');
    if (t.kcal && !has('아침') && !has('점심')) more.push('아침·점심 기록이 없어요. 낮에 잘 먹어야 저녁 과식이 줄어요.');
    if (has('간식') && t.kcal > target) more.push('간식이 목표를 넘기게 했어요. 간식은 오후 3시에 한 번만 정해 두고 먹어요.');
    if (water >= 8) good.push(`물 ${water}잔, 최고예요!`);
    else if (water >= 6) good.push(`물 ${water}잔으로 기본을 채웠어요.`);
    else more.push(`물이 ${water}잔이었어요. 6잔은 채워요(변비에도 좋아요).`);
    if (ck.walkL || ck.walkD) good.push(`식후 걷기를 했어요(${[ck.walkL && '점심', ck.walkD && '저녁'].filter(Boolean).join('·')}). 혈당 관리에 가장 좋은 습관이에요.`);
    else more.push('식후 걷기를 못 했어요. 밥 먹고 15분만 걸어도 혈당이 덜 올라요.');
    if (ck.home) good.push('무릎 편한 근력 운동까지 했어요.');
    if (ck.med) good.push('아침 명상으로 하루를 시작했어요.');
    if (d.w) good.push('몸무게를 기록했어요. 꾸준히 재는 게 감량의 시작이에요.');
    else more.push('몸무게 기록이 없어요. 아침 화장실 다녀와서 한 번만 재요.');
    const pv = pz(d);
    if (pv === 'good') good.push('화장실도 시원하게 다녀왔어요.');
    else if (pv === 'none') warn.push('화장실을 못 갔어요. 물을 더 마시고 채소·키위를 챙겨요.');
    else if (pv === 'rabbit') warn.push('토끼똥이 나왔어요. 물이 부족하다는 신호예요. 다음 날은 물 2잔 더.');
    else if (pv === 'little') more.push('변이 조금만 나왔어요. 채소·잡곡과 물을 조금 더 챙겨요.');
    const ci = cycleInfo();
    if (ci?.kind === 'pms' && t.sugar) warn.push('생리 전 주간이라 단 게 당겨요. 의지 탓이 아니에요. 간식을 미리 정해 두세요.');
    if (!good.length) good.push('그래도 기록을 남긴 것 자체가 잘한 일이에요.');
    if (!more.length) more.push('이대로만 하면 돼요! 같은 하루를 한 번 더 만들어 봐요.');
    if (!warn.length) warn.push('특별히 주의할 건 없었어요. 잘하고 있어요.');
    return { good: good.slice(0, 4), more: more.slice(0, 3), warn: warn.slice(0, 3) };
  }
  function reviewCard(d) {
    const v = dayReview(d);
    const sec = (title, color, list) => `<div><b style="color:${color}">${title}</b><ul style="margin:4px 0 0;padding-left:20px">${list.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
    return `<div class="card next stack" style="gap:10px">
      <h3 style="margin:0">💬 코치 한마디</h3>
      ${boneHtml(boneLine(d, mealDay || today()))}
      ${sec('👍 잘한 것', 'var(--g)', v.good)}
      ${sec('💪 더 노력할 것', 'var(--accent)', v.more)}
      ${sec('⚠️ 주의할 것', 'var(--r)', v.warn)}
    </div>`;
  }
  function pastSummary(d) {
    const t = dayTotals(d), target = P().kcal, left = target - t.kcal;
    const ck = d.checks || {};
    const walk = [ck.walkL && '점심 후', ck.walkD && '저녁 후'].filter(Boolean).join('·');
    const row = (n, v) => `<div class="row between" style="padding-block:4px;border-top:1px solid var(--line)"><span class="muted">${n}</span><b>${v}</b></div>`;
    return `<div class="card">
      <h3>📋 그날 한눈에</h3>
      <div class="row between" style="margin-bottom:6px"><span>먹은 칼로리</span><b class="num" style="font-size:1.3rem;color:${t.kcal && left < 0 ? 'var(--r)' : 'var(--g)'}">${t.kcal} / ${target}kcal</b></div>
      ${row('몸무게', d.w ? `${d.w}kg` : '기록 없음')}
      ${row('물', `${d.water || 0}잔${(d.water || 0) >= 8 ? ' 최고!' : (d.water || 0) >= 6 ? ' 기본 달성' : ''}`)}
      ${row('걷기', walk ? `${walk} ✔` : '안 함')}
      ${row('근력 운동 · 명상', `${ck.home ? '운동 ✔' : '운동 ✘'} · ${ck.med ? '명상 ✔' : '명상 ✘'}`)}
      ${row('화장실', pz(d) ? POOP[pz(d)] : '기록 없음')}
      ${d.note ? `<p class="small" style="margin-top:6px">📝 ${esc(d.note)}</p>` : ''}
    </div>`;
  }
  function renderMeal() {
    if (!mealSlot) mealSlot = autoSlot();
    const k0 = today();
    if (!mealDay || mealDay > k0) mealDay = k0;
    const isToday = mealDay === k0;
    const d = peek(mealDay) || { w: null, meals: [], water: 0, checks: {}, poop: null, note: '' };
    const t = dayTotals(d);
    const ago = -diffDays(k0, mealDay);
    const dayName = isToday ? '오늘' : ago === 1 ? '어제' : ago === 2 ? '그저께' : `${ago}일 전`;
    if (mealCat === 'recent' && !S.recent.length) mealCat = 'all';
    const cats = [...(S.recent.length ? [['recent', '⭐ 자주 먹는']] : []), ['all', '전체'], ...window.FOOD_CATS];
    $('#view').innerHTML = `
      <div class="stack">
        <div class="card datebar">
          <button class="dnav" id="dPrev" aria-label="하루 전">◀</button>
          <label class="dmid"><b>${dayName}</b><span class="num">${md(mealDay)} (${wd(mealDay)}) ▾</span>
            <input type="date" id="dPick" max="${k0}" value="${mealDay}" aria-label="날짜 고르기"></label>
          <button class="dnav" id="dNext" aria-label="하루 뒤" ${isToday ? 'disabled' : ''}>▶</button>
        </div>
        ${isToday ? '' : `<div class="banner info"><b>${md(mealDay)} 기록을 보고 있어요</b>깜빡한 음식은 여기서 추가하면 ${md(mealDay)}에 들어가요. <button class="linkbtn" id="dToday">오늘로 돌아가기 →</button></div>`}
        ${isToday ? '' : pastSummary(d)}
        ${isToday ? '' : reviewCard(d)}
        <div class="card stack" style="gap:10px;order:${isToday ? 0 : 2}">
          ${isToday ? '' : `<h3 style="margin:0">➕ ${md(mealDay)}에 깜빡한 음식 추가</h3>`}
          <div class="slots">${SLOTS.map((s) => `<button data-slot="${s}" class="${s === mealSlot ? 'on' : ''}">${s}</button>`).join('')}</div>
          <input type="text" id="q" placeholder="음식 이름 찾기 (예: 떡볶이)" value="${esc(mealQ)}">
          <div class="chips">${cats.map(([k, n]) => `<button class="chip ${k === mealCat && !mealQ ? 'on' : ''}" data-cat="${k}">${n}</button>`).join('')}</div>
          <div class="foods" id="foodGrid">${foodGridHtml()}</div>
          <button class="btn ghost wide" id="custom">✏️ 목록에 없어요 · 직접 입력</button>
          <p class="muted small"><i class="dot g" style="display:inline-block"></i> 마음껏 &nbsp; <i class="dot y" style="display:inline-block"></i> 양 조절 &nbsp; <i class="dot r" style="display:inline-block"></i> 혈당·콜레스테롤 주의</p>
        </div>
        <div class="card" style="order:${isToday ? 0 : 1}">
          <div class="row between"><h3 style="margin:0">${dayName} 기록</h3><b class="num">${t.kcal} / ${P().kcal}kcal</b></div>
          ${SLOTS.map((s) => {
            const ms = d.meals.filter((m) => m.slot === s);
            if (!ms.length) return '';
            return `<div class="slot-h"><span>${s}</span><span class="num slot-k">${ms.reduce((a, m) => a + m.k, 0)}kcal</span></div>` + ms.map((m) => `
              <div class="entry"><i class="dot ${m.r}"></i><div><div class="n">${esc(m.f)}</div><div class="q">${m.custom ? esc(m.u) : qtyLabel(m.u, m.q)}</div></div><span class="k num">${m.k}kcal</span><button class="x" data-del="${m.id}" aria-label="${esc(m.f)} 지우기">×</button></div>`).join('');
          }).join('') || '<p class="muted" style="margin-top:6px">아직 기록이 없어요.</p>'}
        </div>
        ${isToday && d.meals.length ? dinnerCard(d) : ''}
      </div>`;
    const moveDay = (k) => { mealDay = k > k0 ? k0 : k; renderMeal(); window.scrollTo(0, 0); };
    $('#dPrev').onclick = () => moveDay(addDays(mealDay, -1));
    $('#dNext').onclick = () => moveDay(addDays(mealDay, 1));
    $('#dPick').onchange = (e) => { if (e.target.value) moveDay(e.target.value); };
    const dt = $('#dToday'); if (dt) dt.onclick = () => moveDay(k0);
    document.querySelectorAll('[data-slot]').forEach((b) => b.onclick = () => { mealSlot = b.dataset.slot; renderMeal(); });
    document.querySelectorAll('[data-cat]').forEach((b) => b.onclick = () => { mealCat = b.dataset.cat; mealQ = ''; renderMeal(); });
    const q = $('#q');
    // 한글 조합이 끊기지 않게 입력칸은 그대로 두고 아래 목록만 바꾼다
    q.oninput = () => {
      mealQ = q.value.trim();
      $('#foodGrid').innerHTML = foodGridHtml();
      document.querySelectorAll('[data-cat]').forEach((b) => b.classList.toggle('on', !mealQ && b.dataset.cat === mealCat));
    };
    q.onkeydown = (e) => { if (e.key === 'Enter') q.blur(); };
    $('#foodGrid').onclick = (e) => { const b = e.target.closest('[data-food]'); if (b) foodSheet(FOOD_BY[b.dataset.food]); };
    $('#custom').onclick = customSheet;
    document.querySelectorAll('[data-del]').forEach((b) => b.onclick = () => {
      d.meals = d.meals.filter((m) => m.id !== b.dataset.del); save(); renderMeal(); toast('지웠어요.');
    });
  }

  function openSheet(html) { $('#sheet').innerHTML = html; $('#sheet').hidden = false; $('#sheetBg').hidden = false; }
  function closeSheet() { $('#sheet').hidden = true; $('#sheetBg').hidden = true; }
  $('#sheetBg').onclick = closeSheet;
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });

  const VERDICT = {
    g: '좋아요! 마음 편히 드세요.',
    y: '괜찮아요. 양만 지키면 돼요.',
    r: '혈당·콜레스테롤 주의! 먹는다면 채소 먼저, 먹고 나서 15분 걷기.',
  };
  function foodSheet(f) {
    let ui = 0, q = f.u[0][2];
    const stepOf = () => (f.u[ui][1] >= 150 ? 0.5 : 1);
    const draw = () => {
      const [un, uk] = f.u[ui];
      const kcal = Math.round(uk * q);
      const r = entryRating(f, kcal);
      openSheet(`
        <div class="stack" style="gap:12px">
          <div class="row between"><h2><i class="dot ${f.r}" style="display:inline-block;margin-right:6px"></i>${esc(f.n)}</h2><button class="x" id="shX" aria-label="닫기">×</button></div>
          ${f.u.length > 1 ? `<div><p class="muted small" style="text-align:center;margin-bottom:6px">무엇으로 셀까요?</p><div class="unit-row">${f.u.map((u, i) => `<button class="chip ${i === ui ? 'on' : ''}" data-u="${i}">${esc(u[0])}</button>`).join('')}</div></div>` : ''}
          <div class="stepper"><button id="minus" aria-label="줄이기">−</button><div class="v num">${qtyLabel(un, q, true)}</div><button id="plus" aria-label="늘리기">+</button></div>
          <p style="text-align:center" class="muted">${esc(un)} 1개 ≈ ${uk}kcal</p>
          <div class="verdict ${r}"><b class="num" style="font-size:1.2rem">약 ${kcal}kcal</b><br>${VERDICT[r]}${f.tip ? `<br><span class="small">💡 ${esc(f.tip)}</span>` : ''}</div>
          <button class="btn wide" id="add">${mealSlot}에 추가하기</button>
        </div>`);
      $('#shX').onclick = closeSheet;
      document.querySelectorAll('[data-u]').forEach((b) => b.onclick = () => { ui = Number(b.dataset.u); q = f.u[ui][2]; draw(); });
      $('#minus').onclick = () => { q = Math.max(stepOf(), r1(q - stepOf())); draw(); };
      $('#plus').onclick = () => { q = r1(q + stepOf()); draw(); };
      $('#add').onclick = () => addEntry({ f: f.n, u: un, q, k: kcal, r, t: f.t });
    };
    draw();
  }
  function customSheet() {
    let r = 'y';
    const draw = () => {
      openSheet(`
        <div class="stack" style="gap:12px">
          <div class="row between"><h2>직접 입력</h2><button class="x" id="shX" aria-label="닫기">×</button></div>
          <label class="f">음식 이름<input type="text" id="cN" placeholder="예) 엄마표 잡채"></label>
          <div class="grid2">
            <label class="f">양<input type="text" id="cQ" placeholder="예) 반 접시"></label>
            <label class="f">칼로리(모르면 비움)<input type="number" id="cK" inputmode="numeric" placeholder="kcal"></label>
          </div>
          <div><p style="font-weight:600;font-size:.92rem;margin-bottom:6px">어떤 음식에 가까워요?</p>
          <div class="yn"><button data-r="g" class="${r === 'g' ? 'on' : ''}">🟢 채소·단백질</button><button data-r="y" class="${r === 'y' ? 'on' : ''}">🟡 보통</button><button data-r="r" class="${r === 'r' ? 'on' : ''}">🔴 밀가루·단것·튀김</button></div></div>
          <button class="btn wide" id="add">${mealSlot}에 추가하기</button>
        </div>`);
      $('#shX').onclick = closeSheet;
      document.querySelectorAll('[data-r]').forEach((b) => b.onclick = () => { const n = $('#cN').value, qq = $('#cQ').value, kk = $('#cK').value; r = b.dataset.r; draw(); $('#cN').value = n; $('#cQ').value = qq; $('#cK').value = kk; });
      $('#add').onclick = () => {
        const n = $('#cN').value.trim();
        if (!n) return toast('음식 이름을 적어 주세요.');
        const k = Number($('#cK').value) || ({ g: 100, y: 250, r: 400 })[r];
        addEntry({ f: n, u: $('#cQ').value.trim() ? ` (${$('#cQ').value.trim()})` : '', q: '', k: Math.round(k), r, t: r === 'r' ? 'cs' : r === 'g' ? 'v' : '' , custom: true });
      };
    };
    draw();
  }
  function addEntry(e) {
    const isToday = !mealDay || mealDay === today();
    const d = dayOf(isToday ? today() : mealDay);
    d.meals.push({ id: Math.random().toString(36).slice(2, 9), slot: mealSlot, ...e });
    if (!e.custom) { S.recent = [e.f, ...S.recent.filter((x) => x !== e.f)].slice(0, 12); }
    save(); closeSheet();
    const t = dayTotals(d);
    if (!isToday) toast(`${md(mealDay)}에 기록했어요 · 그날 ${t.kcal}kcal`);
    else toast(e.r === 'r' ? `기록했어요 · 먹고 나서 15분 걷기! (오늘 ${t.kcal}kcal)` : `기록했어요 · 오늘 ${t.kcal}kcal`);
    renderMeal();
  }

  // ---------- 코치 ----------
  function renderCoach() {
    const nm = nextMeal(), ex = COACH.exercise(weekNo());
    $('#view').innerHTML = `
      <div class="stack">
        <div class="card next">
          <h3>🧭 ${esc(nm.next)}은 이렇게</h3>
          <p><b>추천:</b> ${esc(nm.menu)}</p>
          ${nm.tips.length ? `<ul>${nm.tips.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
        </div>
        <div class="card">
          <h3>🏃 ${weekNo()}주차 운동</h3>
          <p><b>식후 걷기 ${ex.walk}분</b> (점심·저녁)</p>
          <p><b>근력:</b> ${esc(ex.home)}</p>
          ${ex.note ? `<p class="small" style="color:var(--accent);font-weight:600;margin-top:4px">${esc(ex.note)}</p>` : ''}
        </div>
        <div class="card">
          <h3>🧘 오늘의 아침 명상 (3분)</h3>
          <p>${esc(pick(COACH.meditations))}</p>
          <p style="margin-top:10px"><b>🌱 오늘의 마음 한 줄</b><br><span style="color:var(--navy);font-weight:600">${esc(pick(COACH.mindset))}</span></p>
          <p class="small muted" style="margin-top:6px">명상 끝에 1년 뒤 건강하고 가벼워진 나의 하루를 3가지만 떠올려 봐요. 무엇을 입고, 어디를 걷고, 누구와 웃고 있나요?</p>
        </div>
        ${COACH.guides.map((g, i) => `<details class="card tipcard"${i === 0 ? ' open' : ''}><summary>${esc(g.t)}</summary><ul>${g.b.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>`).join('')}
        <p class="muted small">이 안내는 당뇨 전 단계·콜레스테롤 관리의 일반 원칙이에요. 약을 먹게 되거나 몸에 이상이 있으면 꼭 의사와 상의하세요.</p>
      </div>`;
  }

  // ---------- 몸무게 ----------
  function weightChart() {
    const p = P();
    const pts = Object.keys(S.days).filter((k) => S.days[k].w).sort().map((k) => ({ k, w: S.days[k].w }));
    const lastGoal = p.goals[p.goals.length - 1];
    const endK = [lastGoal.by, today()].sort().pop();
    const startK = p.start;
    const span = Math.max(14, diffDays(startK, endK));
    const plan = [{ k: startK, w: p.startWeight }, ...p.goals.map((g) => ({ k: g.by, w: g.w }))];
    const all = [...pts.map((x) => x.w), ...plan.map((x) => x.w)];
    const lo = Math.floor(Math.min(...all) - 1), hi = Math.ceil(Math.max(...all) + 1);
    const W = 340, H = 200, L = 34, R = 10, T = 10, B = 26;
    const x = (k) => L + (diffDays(startK, k) / span) * (W - L - R);
    const y = (w) => T + ((hi - w) / (hi - lo)) * (H - T - B);
    const grid = [];
    const stepW = hi - lo > 8 ? 2 : 1;
    for (let w = lo; w <= hi; w += stepW) grid.push(`<line x1="${L}" x2="${W - R}" y1="${y(w)}" y2="${y(w)}" stroke="var(--line)"/><text x="${L - 6}" y="${y(w) + 4}" text-anchor="end" font-size="10" fill="var(--muted)">${w}</text>`);
    const months = [];
    for (let i = 0; i <= span; i++) { const k = addDays(startK, i); if ((k.endsWith('-01') && i >= 10) || i === 0) months.push(`<text x="${x(k)}" y="${H - 8}" font-size="10" fill="var(--muted)" text-anchor="${i === 0 ? 'start' : 'middle'}">${Number(k.slice(5, 7))}월</text>`); }
    const planLine = `<polyline points="${plan.map((q) => `${x(q.k)},${y(q.w)}`).join(' ')}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-dasharray="5 4"/>`;
    const goalDots = p.goals.map((g) => `<circle cx="${x(g.by)}" cy="${y(g.w)}" r="4" fill="var(--accent)"/><text x="${x(g.by)}" y="${y(g.w) - 8}" font-size="10.5" font-weight="700" fill="var(--accent)" text-anchor="end">${g.w}kg</text>`).join('');
    const avg = pts.map((q) => ({ k: q.k, w: avgWeight(q.k) }));
    const avgLine = avg.length > 1 ? `<polyline points="${avg.map((q) => `${x(q.k)},${y(q.w)}`).join(' ')}" fill="none" stroke="var(--navy)" stroke-width="2.5" stroke-linejoin="round"/>` : '';
    const dots = pts.map((q) => `<circle cx="${x(q.k)}" cy="${y(q.w)}" r="2.6" fill="var(--navy)" opacity=".45"><title>${md(q.k)} ${q.w}kg</title></circle>`).join('');
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="몸무게 변화 그래프">${grid.join('')}${months.join('')}${planLine}${goalDots}${dots}${avgLine}</svg>`;
  }
  function weekRows() {
    const rows = [];
    const p = P();
    for (let w = 0; w < 8; w++) {
      const s = addDays(p.start, w * 7);
      if (s > today()) break;
      let ws = [], kc = [], water = [], walk = 0, rec = 0, out = 0;
      for (let i = 0; i < 7; i++) {
        const k = addDays(s, i); if (k > today()) break;
        const d = peek(k); if (!d) continue;
        if (d.w) ws.push(d.w);
        if (d.meals.length) kc.push(dayTotals(d).kcal);
        water.push(d.water || 0);
        if (d.checks.walkL || d.checks.walkD) walk++;
        if (d.out?.slot) out++;
        if (hasRecord(d)) rec++;
      }
      const av = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
      rows.push({ w: w + 1, s, wt: av(ws), kc: av(kc), water: av(water), walk, rec, out });
    }
    return rows.reverse().slice(0, 6);
  }
  function renderWeight() {
    const p = P(), lw = latestWeight(), a = avgWeight(today());
    const lost = r1(p.startWeight - lw.w);
    const rows = weekRows();
    const goalBars = p.goals.map((g, i) => {
      const prevW = i === 0 ? p.startWeight : p.goals[i - 1].w;
      const pct = Math.max(0, Math.min(100, ((prevW - lw.w) / (prevW - g.w)) * 100));
      return `<div style="margin-top:10px"><div class="row between small" style="font-weight:700"><span>${i + 1}단계 ${g.w}kg (${md(g.by)}까지)</span><span>${Math.round(pct)}%</span></div><div class="progress"><i style="width:${pct}%"></i></div></div>`;
    }).join('');
    const thisWeek = rows[0], lastWeek = rows[1];
    let review = '';
    if (thisWeek && lastWeek && thisWeek.wt && lastWeek.wt) {
      const dw = r1(thisWeek.wt - lastWeek.wt);
      review = dw <= -0.2 ? `지난주보다 평균 ${Math.abs(dw)}kg 줄었어요! 지금 속도 그대로 가요.` : dw < 0.3 ? '지난주와 비슷해요. 정체기는 누구에게나 와요. 걷기를 5분만 늘려 봐요.' : `지난주보다 평균 ${dw}kg 늘었어요. 생리 전 부기일 수 있어요. 이번 주는 저녁 밥을 3숟가락으로 줄여 봐요.`;
    }
    if (thisWeek) review += (review ? ' ' : '') + (thisWeek.out >= 3 ? `이번 주 외식·배달이 ${thisWeek.out}번이에요. 다음 주는 2번 이하로 줄여 봐요.` : thisWeek.out ? `이번 주 외식·배달 ${thisWeek.out}번, 잘 지키고 있어요.` : '');
    $('#view').innerHTML = `
      <div class="stack">
        <div class="card">
          <div class="stat3 num">
            <div><b>${p.startWeight}</b><span>시작 (kg)</span></div>
            <div><b>${lw.w}</b><span>최근 (kg)</span></div>
            <div><b style="color:${lost >= 0 ? 'var(--g)' : 'var(--r)'}">${Math.abs(lost) < 0.05 ? '' : lost > 0 ? '−' : '+'}${Math.abs(lost).toFixed(1)}</b><span>변화 (kg)</span></div>
          </div>
          ${goalBars}
          ${a ? `<p class="small muted" style="margin-top:10px">최근 7일 평균 <b>${r1(a)}kg</b></p>` : ''}
        </div>
        <div class="card chart">
          <h3>📈 몸무게 변화</h3>
          ${weightChart()}
          <p class="small muted" style="margin-top:6px"><span style="color:var(--navy);font-weight:700">━ 일주일 평균</span> · <span style="color:var(--accent);font-weight:700">┅ 목표 계획선</span> · 점은 매일 잰 값</p>
        </div>
        ${review ? `<div class="card next"><h3>🗓️ 주간 점검</h3><p>${esc(review)}</p></div>` : ''}
        <div class="card">
          <h3>주별 기록</h3>
          <table class="wk num"><thead><tr><th>주</th><th>평균 체중</th><th>평균 kcal</th><th>물</th><th>걷기</th><th>기록</th></tr></thead>
          <tbody>${rows.map((r) => `<tr><td>${r.w}주</td><td>${r.wt ? r1(r.wt) : '-'}</td><td>${r.kc ? Math.round(r.kc) : '-'}</td><td>${r.water !== null ? r1(r.water) + '잔' : '-'}</td><td>${r.walk}일</td><td>${r.rec}일</td></tr>`).join('')}</tbody></table>
        </div>
      </div>`;
  }

  // ---------- 설정 ----------
  let installEvt = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; if (VIEW === 'settings') renderSettings(); });
  function icsFile() {
    const pad = (n) => String(n).padStart(2, '0');
    const stamp = (() => { const d = new Date(); return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`; })();
    const day = today().replace(/-/g, '');
    const escI = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
    const enc = new TextEncoder();
    const fold = (line) => { // 한 줄 75바이트 넘으면 접기(달력 앱 규칙)
      const out = []; let cur = '', bytes = 0;
      for (const ch of line) {
        const b = enc.encode(ch).length;
        if (bytes + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; bytes = 0; }
        cur += ch; bytes += b;
      }
      out.push(cur);
      return out.join('\r\n ');
    };
    const url = location.href.split('#')[0];
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//diet-coach//KO', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:다이어트 코치',
      'BEGIN:VTIMEZONE', 'TZID:Asia/Seoul', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0900', 'TZOFFSETTO:+0900', 'TZNAME:KST', 'END:STANDARD', 'END:VTIMEZONE'];
    S.notify.forEach((n, i) => {
      const hm = n.time.replace(':', '');
      lines.push('BEGIN:VEVENT', `UID:diet-coach-${i}-${hm}@coach`, `DTSTAMP:${stamp}`, `DTSTART;TZID=Asia/Seoul:${day}T${hm}00`, 'DURATION:PT10M', 'RRULE:FREQ=DAILY',
        `SUMMARY:${escI(n.title)}`, `DESCRIPTION:${escI(n.body + '\n앱 열기: ' + url)}`, `URL:${url}`, 'TRANSP:TRANSPARENT',
        'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escI(n.title)}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.map(fold).join('\r\n') + '\r\n';
  }
  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function renderSettings() {
    const p = P(), ci = cycleInfo();
    $('#view').innerHTML = `
      <div class="stack">
        <div class="card">
          <div class="row between"><h3 style="margin:0">👤 내 정보</h3><button class="linkbtn" id="editP">고치기</button></div>
          <p style="margin-top:6px">키 ${p.height}cm · 시작 ${p.startWeight}kg (${md(p.start)})</p>
          <p>${p.goals.map((g, i) => `${i + 1}단계 ${g.w}kg (${md(g.by)})`).join(' → ')}</p>
          <p>하루 ${p.kcal}kcal</p>
        </div>

        <div class="card stack" style="gap:10px">
          <h3 style="margin:0">🌙 생리 주기</h3>
          <div class="grid2">
            <label class="f">마지막 시작일<input type="date" id="cyLast" value="${S.cycle.last}"></label>
            <label class="f">주기 (일)<input type="number" id="cyLen" inputmode="numeric" value="${S.cycle.len}"></label>
          </div>
          <button class="btn ghost" id="cyToday">오늘 생리 시작했어요</button>
          <p class="muted small">${ci ? `다음 예정일: ${md(ci.next)} — 그 일주일 전부터 간식 주의 알림이 떠요.` : '시작일을 넣으면 생리 전 주간에 미리 알려 드려요.'}</p>
        </div>

        <div class="card stack" style="gap:10px">
          <h3 style="margin:0">🔔 매일 알림</h3>
          <p class="small">휴대폰 <b>시계 앱 → 알람</b>에 아래 시간을 한 번만 넣어 두면 매일 울려요. 따로 받을 파일은 없어요.</p>
          <ol class="small" style="padding-left:20px;margin:0">
            <li><b>시계</b> 앱을 열고 아래 <b>알람</b> 탭 → 오른쪽 위 <b>＋</b></li>
            <li>시간을 맞추고 <b>일 월 화 수 목 금 토</b>를 모두 눌러 매일 반복</li>
            <li><b>알람 이름</b>에 아래 이름을 적고 <b>저장</b></li>
          </ol>
          ${S.notify.map((n, i) => `<div class="grid2" style="grid-template-columns:150px 1fr;align-items:center"><input type="time" style="padding:10px 8px" data-nt="${i}" value="${n.time}"><span style="font-weight:600;font-size:.92rem">${esc(n.title)}</span></div>`).join('')}
          <p class="muted small">시간을 바꾸면 여기 적어 두고, 시계 앱의 알람도 같이 바꿔 주세요. 알람이 울리면 이 앱을 열어 기록해요.</p>
        </div>

        <div class="card stack" style="gap:10px">
          <h3 style="margin:0">📱 홈 화면에 앱처럼 추가</h3>
          ${installEvt ? '<button class="btn wide" id="install">홈 화면에 추가하기</button>' : '<p class="small">크롬에서 오른쪽 위 <b>⋮</b> → <b>홈 화면에 추가</b>(또는 <b>앱 설치</b>)를 누르면 아이콘이 생겨요. 삼성 인터넷은 아래 <b>≡</b> → <b>현재 페이지 추가</b> → <b>홈 화면</b>.</p>'}
        </div>

        <div class="card stack" style="gap:10px">
          <h3 style="margin:0">💾 기록 백업</h3>
          <p class="small">기록은 <b>이 휴대폰의 이 브라우저</b>에만 있어요. 한 달에 한 번 백업 파일을 저장해 두면, 휴대폰을 바꾸거나 브라우저 기록을 지워도 되살릴 수 있어요.</p>
          <div class="grid2"><button class="btn ghost" id="bak">백업 저장</button><button class="btn ghost" id="res">백업 불러오기</button></div>
          <input type="file" id="resFile" accept=".json,application/json" hidden>
        </div>

        <button class="linkbtn" id="reset" style="color:var(--r)">모든 기록 지우고 처음부터</button>
      </div>`;
    $('#editP').onclick = () => renderSetup(true);
    $('#cyLast').onchange = (e) => { S.cycle.last = e.target.value; save(); renderSettings(); };
    $('#cyLen').onchange = (e) => { const v = Number(e.target.value); if (v >= 20 && v <= 45) { S.cycle.len = v; save(); renderSettings(); } else toast('주기는 20~45일 사이로 적어 주세요.'); };
    $('#cyToday').onclick = () => { S.cycle.last = today(); save(); toast('기록했어요. 몸 따뜻하게 하세요.'); renderSettings(); };
    document.querySelectorAll('[data-nt]').forEach((inp) => inp.onchange = () => { S.notify[Number(inp.dataset.nt)].time = inp.value; save(); });
    const ins = $('#install'); if (ins) ins.onclick = async () => { installEvt.prompt(); await installEvt.userChoice; installEvt = null; renderSettings(); };
    $('#bak').onclick = () => download(`다이어트코치-백업-${today()}.json`, JSON.stringify({ app: 'diet-coach', exportedAt: new Date().toISOString(), data: S }), 'application/json');
    $('#res').onclick = () => $('#resFile').click();
    $('#resFile').onchange = async (e) => {
      const file = e.target.files[0]; if (!file) return;
      try {
        const j = JSON.parse(await file.text());
        if (j.app !== 'diet-coach' || !j.data?.profile) throw new Error();
        if (!confirm('지금 기록을 백업 파일 내용으로 바꿀까요?')) return;
        S = j.data; save(); toast('백업을 불러왔어요.'); go('today');
      } catch { toast('이 앱의 백업 파일이 아니에요.'); }
    };
    $('#reset').onclick = () => {
      if (!confirm('모든 기록이 지워지고 되돌릴 수 없어요. 정말 처음부터 할까요?')) return;
      S = fresh(); save(); go('today');
    };
  }

  // 자정이 지나거나 다시 열었을 때 화면 새로 그리기
  let lastDay = today();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && today() !== lastDay) { lastDay = today(); render(); } });
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    // 새 버전이 깔리면 화면을 한 번 새로 고쳐서 바로 보이게 한다
    const hadOld = Boolean(navigator.serviceWorker.controller);
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadOld && !reloaded) { reloaded = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => r.update()).catch(() => {});
  }

  go('today');
})();
