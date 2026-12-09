/* GymPulse prototype · shared state and helpers. Sample data only; nothing leaves this browser. */
window.GP = (() => {
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rs = n => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
  const ini = n => String(n || '?').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
  const G = ['g-v', 'g-p', 'g-s', 'g-k', 'g-l', 'g-i'];
  const gr = i => G[Math.abs(i) % G.length];
  const IC = {
    home: 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z', dumb: 'M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12', leaf: 'M5 19c0-8 6-14 15-14 0 9-6 15-14 15M5 19l7-7',
    chart: 'M4 20V10M10 20V4M16 20v-8M22 20H2', user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1', bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
    qr: 'M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15h2M19 15v2M15 19h6', check: 'M5 12.5l4.5 4.5L19 7', back: 'M15 18l-6-6 6-6', users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
    rupee: 'M2 6h20v12H2zM2 10h20M6 15h4', key: 'M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5z', inbox: 'M22 12h-6l-2 3h-4l-2-3H2M5 5h14l3 7v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z', list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
    run: 'M13 4a2 2 0 1 0 0 .01M8 21l3-6 3 2v4M6 12l3-4 4 1 3 3 3 1', kettle: 'M9 7a3 3 0 0 1 6 0M7 10h10l1 9a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2z', flame: 'M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-3 2-4 2-6 1 1 1 2 2 2 0-2 0-4 1-6z',
    trophy: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3', cal: 'M8 2v4M16 2v4M3 8h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
    plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6L6 18', heart: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8z',
    tag: 'M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8zM7 7h.01', funnel: 'M3 4h18l-7 8v6l-4 2v-8z', mega: 'M3 11v2a1 1 0 0 0 1 1h3l5 4V6L7 10H4a1 1 0 0 0-1 1zM16 8a5 5 0 0 1 0 8',
    chat: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z', clip: 'M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11', wallet: 'M21 12V7H5a2 2 0 0 1 0-4h14v4M3 5v14a2 2 0 0 0 2 2h16v-5M18 12a2 2 0 0 0 0 4h4v-4z',
    doc: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 18v-3M12 18v-6M16 18v-4', build: 'M3 21h18M5 21V8l7-5 7 5v13M9 21v-6h6v6',
    gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
    moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z', sun: 'M12 3v2M12 19v2M5 5l1.5 1.5M17.5 17.5L19 19M3 12h2M19 12h2M5 19l1.5-1.5M17.5 6.5L19 5M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', star: 'M12 3l2.7 5.6 6.3.9-4.5 4.4 1 6.2L12 17.2 6.5 20.1l1-6.2L3 9.5l6.3-.9z'
  };
  const svg = (d, s = 22, w = 2) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  const LIB = {
    Legs: ['Back squat', 'Front squat', 'Leg press', 'Romanian deadlift', 'Walking lunges', 'Bulgarian split squat', 'Leg curl', 'Leg extension', 'Calf raises'],
    Chest: ['Bench press', 'Incline dumbbell press', 'Push-ups', 'Cable fly', 'Chest dips'],
    Back: ['Deadlift', 'Lat pulldown', 'Seated row', 'Pull-ups', 'Barbell row', 'Face pull'],
    Shoulders: ['Overhead press', 'Lateral raise', 'Rear delt fly', 'Arnold press'],
    Arms: ['Barbell curl', 'Hammer curl', 'Tricep pushdown', 'Skull crushers', 'Cable curl'],
    Core: ['Plank', 'Hanging leg raise', 'Cable crunch', 'Russian twist'],
    Cardio: ['Treadmill run', 'Cycling', 'Rowing machine', 'Skipping']
  };
  const FOODS = ['Oats', 'Banana', 'Eggs ×2', 'Idli ×3', 'Puttu & kadala', 'Appam & stew', 'Brown rice', 'Chapati ×2', 'Fish curry', 'Chicken breast', 'Dal', 'Thoran', 'Paneer', 'Curd', 'Buttermilk', 'Sprouts', 'Fruit bowl', 'Whey shake', 'Peanut butter', 'Salad'];
  const PLANS = [['Monthly', 1500], ['Quarterly', 3999], ['Half-yearly', 7499], ['Yearly', 12999], ['PT 12 sessions', 6000]];

  function fresh() {
    const M = (id, name, phone, plan, exp, due, st, trainer, code, dev, extra = {}) => ({ id, name, phone, plan, exp, due, st, trainer, code, dev, gender: 'F', goal: 'Fat loss', health: 'None', weight: 74, branch: 0, lastVisit: 'Today', visits14: 9, ...extra });
    return {
      v: 4, theme: 'light',
      gym: { name: 'Iron Temple Fitness', tagline: 'Stronger every visit', short: 'Iron Temple', link: 'irontemple.gympulse.app', devices: 2, off: { Sun: true }, grace: 7, memberColor: '#16181D', trainerColor: '#7C5CFF', memberMode: 'Light', trainerMode: 'Dark',
        holidays: [{ d: '2026-12-25', n: 'Christmas', half: false }, { d: '2027-01-01', n: 'New Year', half: true }, { d: '2027-01-26', n: 'Republic Day', half: false }, { d: '2027-04-14', n: 'Vishu', half: false }] },
      branches: [{ name: 'Iron Temple Fitness', area: 'Kadavanthra', members: 312, manager: 'Reshma (front desk)', type: 'Unisex', hours: '5–11 am, 4–10 pm' }, { name: 'Iron Temple Ladies', area: 'Edappally', members: 148, manager: 'Divya Nair', type: 'Women only', hours: '6–11 am, 4–9 pm' }, { name: 'PowerHouse Gym', area: 'Kakkanad', members: 96, manager: 'Arun B.', type: 'Unisex', hours: '5:30–11 am, 4:30–10:30 pm' }],
      branch: 0,
      members: [
        M('IT-1001', 'Aparna R.', '94460 22871', 'Yearly + PT', '23 Jun 2027', 0, 'Active', 'Neethu', '418203', 1, { goal: 'Fat loss', health: 'Knee pain', weight: 76.2 }),
        M('IT-1101', 'Sneha Menon', '98470 11023', 'Monthly', '28 Dec', 1500, 'Fee due', '—', '552910', 1, { lastVisit: '2 days ago' }),
        M('IT-1044', 'Kiran Das', '90200 88341', 'Quarterly', '14 Dec', 3999, 'Expiring', 'Vishnu', '903114', 2, { gender: 'M', goal: 'Muscle gain', weight: 72 }),
        M('IT-1087', 'Divya P.', '94470 55120', 'Monthly', '4 Dec', 1500, 'In grace', '—', '660472', 1, { lastVisit: 'Yesterday', visits14: 5 }),
        M('IT-1031', 'Ajay K.', '94950 61200', 'Monthly + PT', '18 Dec', 2500, 'Fee due', 'Vishnu', '271846', 1, { gender: 'M', health: 'Back pain', weight: 88, lastVisit: '5 days ago', visits14: 3 }),
        M('IT-0962', 'Joel Mathew', '97450 22981', 'Quarterly', '20 Nov', 3999, 'Inactive', '—', '', 0, { gender: 'M', lastVisit: '19 days ago', visits14: 0 }),
        M('IT-1015', 'Mohammed A.', '99610 44102', 'Half-yearly + PT', '2 Mar', 0, 'Active', 'Vishnu', '734055', 1, { gender: 'M', goal: 'Strength', weight: 81 }),
        M('IT-1056', 'Rahul S.', '98460 77231', 'Quarterly', '30 Jan', 0, 'Active', 'Vishnu', '118520', 1, { gender: 'M', lastVisit: '6 days ago', visits14: 2 }),
        M('IT-1120', 'Anjali V.', '81290 33456', 'Monthly + PT', '5 Jan', 0, 'Active', 'Neethu', '271847', 1, { health: 'Diabetes' }),
        M('IT-1098', 'Fathima N.', '90480 21567', 'Monthly', '20 Dec', 0, 'Frozen', '—', '331209', 1)
      ],
      staff: [
        { name: 'Reshma K.', role: 'Front desk', phone: '94470 11223', branches: ['Iron Temple Fitness'], shift: 'Morning', st: 'On duty', perms: ['collect', 'members', 'codes', 'checkin'] },
        { name: 'Vishnu M.', role: 'Trainer', phone: '98950 44210', branches: ['Iron Temple Fitness'], shift: 'Morning', st: 'On duty', perms: ['workouts', 'members', 'collect', 'codes', 'checklists'] },
        { name: 'Neethu S.', role: 'Trainer', phone: '90480 77351', branches: ['Iron Temple Fitness', 'Iron Temple Ladies'], shift: 'Evening', st: 'On duty', perms: ['workouts', 'members', 'codes'] },
        { name: 'Akhil R.', role: 'Trainer', phone: '97440 28816', branches: ['PowerHouse Gym'], shift: 'Evening', st: 'Off today', perms: ['workouts'] },
        { name: 'Manoj', role: 'Housekeeping', phone: '81130 90457', branches: ['Iron Temple Fitness'], shift: 'Split', st: 'On duty', perms: ['checklists'] },
        { name: 'Divya Nair', role: 'Manager', phone: '99460 55102', branches: ['Iron Temple Ladies'], shift: 'General', st: 'Off today', perms: ['collect', 'members', 'codes', 'reports', 'expenses', 'staff'] }
      ],
      plans: [{ name: 'Monthly', type: 'Membership', price: 1500, len: '1 month', on: true }, { name: 'Quarterly', type: 'Membership', price: 3999, len: '3 months', on: true }, { name: 'Half-yearly', type: 'Membership', price: 7499, len: '6 months', on: true }, { name: 'Yearly', type: 'Membership', price: 12999, len: '12 months', on: true }, { name: 'PT 12 sessions', type: 'PT package', price: 6000, len: '12 sessions', on: true }, { name: 'Locker', type: 'Add-on', price: 300, len: 'per month', on: true }, { name: 'Diet plan', type: 'Add-on', price: 500, len: 'per month', on: true }],
      leads: [
        { id: 1, name: 'Nikhil T.', phone: '98950 11111', src: 'Instagram', goal: 'Muscle gain', st: 'New', next: 'Today' }, { id: 2, name: 'Rinu P.', phone: '94470 22222', src: 'Walk-in', goal: 'Fat loss', st: 'Contacted', next: 'Tomorrow' },
        { id: 3, name: 'Ameen B.', phone: '90370 33333', src: 'Referral', goal: 'Fitness', st: 'Trial', next: 'Trial ends Sat' }, { id: 4, name: 'Sara J.', phone: '81290 44444', src: 'Google', goal: 'Fat loss', st: 'Trial', next: 'Trial ends today' },
        { id: 5, name: 'Arjun N.', phone: '98460 55555', src: 'Walk-in', goal: 'Strength', st: 'Joined', next: 'Make member' }, { id: 6, name: 'Hrithik V.', phone: '99610 66666', src: 'Instagram', goal: 'Muscle gain', st: 'Lost', next: 'Price' }
      ],
      events: [{ id: 1, name: 'Deadlift Day', date: '12 Jan 2027', type: 'Strength competition', fee: 300, cats: 'Men 60–80 kg, Men 80+ kg, Women open', desc: 'Three attempts each. Trophy for the top 3 in each class.', published: true, apps: [{ name: 'Hari P.', cat: 'Men 80+ kg', paid: true, ok: true }, { name: 'Kiran Das', cat: 'Men 60–80 kg', paid: false, ok: false }] },
        { id: 2, name: '10,000 Steps December', date: '1–31 Dec', type: 'Challenge', fee: 0, cats: 'Everyone', desc: 'Hit 10k steps a day. Top 10 win a free month.', published: true, apps: [] }],
      announcements: [{ title: 'Gym closed on 25 Dec', body: 'Merry Christmas! Streaks are safe.', aud: 'All members', reach: 312, when: '6 Dec' }],
      issues: [{ id: 1, who: 'Aparna R.', text: 'Treadmill 3 belt slipping', area: 'Equipment', st: 'Open', to: '' }, { id: 2, who: 'Rahul S.', text: 'Men\'s washroom tap leaking', area: 'Cleanliness', st: 'Assigned', to: 'Manoj' }],
      ratings: [{ who: 'Mohammed A.', stars: 5, text: 'Great trainers, clean floor.', reply: '' }, { who: 'Sneha Menon', stars: 3, text: 'Too crowded at 7 pm.', reply: '' }],
      expenses: [{ cat: 'Rent', amt: 85000, date: '1 Dec', note: 'Kadavanthra building' }, { cat: 'Salaries', amt: 142000, date: '1 Dec', note: '11 staff' }, { cat: 'Electricity', amt: 18400, date: '3 Dec', note: 'KSEB' }, { cat: 'Equipment', amt: 22000, date: '5 Dec', note: 'Cable machine repair' }, { cat: 'Marketing', amt: 6000, date: '7 Dec', note: 'Instagram ads' }],
      tasks: [{ id: 1, name: 'Lights, AC and music on', shift: 'Opening', who: 'Trainer on duty', proof: 'QR', done: true }, { id: 2, name: 'Cables, pins and benches safe', shift: 'Opening', who: 'Trainer on duty', proof: 'QR', done: false }, { id: 3, name: 'Dumbbells racked', shift: 'Opening', who: 'Trainer on duty', proof: 'Photo', done: false }, { id: 4, name: 'Washrooms clean and stocked', shift: 'Opening', who: 'Manoj', proof: 'Photo', done: true }, { id: 5, name: 'Mop gym floor', shift: 'Midday', who: 'Manoj', proof: 'Photo', done: false }, { id: 6, name: 'Restock towels', shift: 'Midday', who: 'Front desk', proof: 'QR', done: false }, { id: 7, name: 'Empty all bins', shift: 'Closing', who: 'Manoj', proof: 'QR', done: false }, { id: 8, name: 'Lock up and set alarm', shift: 'Closing', who: 'Front desk', proof: 'Photo', done: false }],
      automations: { grace3: true, absent5: true, birthday: true, renew7: true, review: false },
      rules: { pin: true, signout: false, strong: true },
      attendance: [{ name: 'Mohammed A.', time: '7:31 pm', how: 'QR scan' }, { name: 'Kiran Das', time: '7:38 pm', how: 'QR scan' }, { name: 'Ameen B.', time: '7:05 pm', how: 'Desk' }, { name: 'Hari P.', time: '6:02 am', how: 'QR scan' }],
      payments: [{ name: 'Mohammed A.', amt: 7499, plan: 'Half-yearly', mode: 'UPI', by: 'Reshma', when: 'Today 10:12 am' }, { name: 'Hari P.', amt: 12999, plan: 'Yearly', mode: 'Card', by: 'Reshma', when: 'Today 8:40 am' }],
      collected: 18500, paidCount: 7, checkins: 86, floor: 34,
      requests: [], approvals: [{ id: 101, kind: 'freeze', who: 'Fathima N.', text: 'Freeze 15 days · travelling', st: 'open' }, { id: 102, kind: 'renew', who: 'Kiran Das', text: 'Wants to renew Quarterly · will pay at the desk', st: 'open' }],
      inbox: { member: [{ t: 'Gym closed this Sunday', d: 'Weekly off. Your streak is safe.', k: 'Gym' }, { t: 'New plan from Neethu', d: 'Leg day now has Romanian deadlifts.', k: 'Trainer' }, { t: 'New Year offer', d: '10% off Quarterly, 1–15 Jan.', k: 'Offers' }], trainer: [{ t: 'Ajay K. missed 2 PT sessions', d: 'Call him today · back pain noted', k: 'Members' }], owner: [] },
      feed: [],
      ownPlan: [{ name: 'Leg day', ex: [['Back squat', 3, 10], ['Leg press', 3, 12]] }, { name: 'Chest', ex: [['Bench press', 3, 8]] }],
      ownDiet: { Breakfast: ['Oats', 'Banana'], Lunch: ['Brown rice', 'Fish curry'], Snack: ['Sprouts'], Dinner: ['Chapati ×2', 'Dal'] },
      coachPlans: [],
      m: { stage: 'splash', installed: false, plat: 'Android', phone: '94460 22871', code: '', err: '', tab: 'home', onb: 0, gender: 'Female', age: 30, weight: 78, height: 168, goal: 'Lose fat', level: 'Intermediate', cond: { 'Knee pain': true }, time: 'Evening', days: '4', trainerPick: 'Neethu S.', lang: 'English', firstTime: true,
        inToday: false, qr: false, streak: 12, sets: {}, kg: {}, done: false, wview: 'today', dview: 'today', meals: { 0: true }, water: 3, weights: [79.8, 79.1, 78.6, 77.9, 77.0, 76.2], wIn: '', away: false, awayFrom: '2026-12-12', awayTo: '2026-12-15', awayWhy: 'Travel', applied: {}, renewPick: 1, renewSent: false, issueText: '', issueArea: 'Equipment', stars: 0, ibk: 'All', newEx: '', newDay: '', addTo: 0, addFood: 'Breakfast', install: true, demo: 'Aparna', prof: { name: 'Aparna R.', email: 'aparna.r@gmail.com', dob: '1996-03-12', emergency: 'Ravi · 94460 11111', height: '168', goal: 'Fat loss · 72 kg' }, r1: true, r2: true, r3: true, n1: true, n2: true, n3: true, n4: false, board: true, lang: 'English' },
      t: { stage: 'login', tab: 'today', called: {}, filter: 'My PT', q: '', detail: '', leave: false, leaveSt: '', leaveFrom: '2026-12-15', leaveTo: '2026-12-17', leaveWhy: 'Personal', cover: 'Neethu', feeWho: 4, feePlan: 0, feeMode: 'Cash', feeDone: '', nm: { name: '', phone: '', goal: 'Fat loss', plan: 'Monthly', pt: true, dob: '', height: '', weight: '', health: {} }, nmDone: '', pq: '', pFor: '', pDays: [{ name: 'Day 1 · Legs', ex: [['Back squat', 3, 10], ['Leg press', 3, 12]] }], pNew: '', pDiet: '', open: true, tn: { 0: true, 1: true, 2: false }, tp: { certs: 'ACE CPT, CPR', spec: 'Strength, fat loss', langs: 'Malayalam, English', bio: '8 years coaching. Loves helping beginners lift safely.' }, ev: { name: '', date: '', type: 'Competition', fee: '', cats: '' }, sub: '' },
      o: { signedIn: false, lmode: 'Mobile', lstep: 'form', lphone: '98470 00001', lemail: 'anand@irontemple.in', lpass: 'password1', pcInstalled: false, received: '2026-12-09', annWhen: 'Now', annAt: '2026-12-12T09:00', rperiod: 'This month', staffSel: -1, brEdit: -1, offers: { ny: true, ref: true, stu: false, couple: false }, devices: 2, alert: 'open', utab: 'Staff',  nm: { name: '', phone: '', gender: 'F', dob: '', height: '', weight: '', health: {}, goal: 'Fat loss', plan: 'Monthly', trainer: '—' }, sel: '', q: '', filter: 'All', feeWho: 'IT-1101', feePlan: 0, feeMode: 'UPI', ref: '', part: false, partAmt: '', addons: {}, feeDone: null, leadForm: false, lf: { name: '', phone: '', src: 'Walk-in', goal: 'Fat loss', gender: 'M', age: '25–35', time: 'Evening', pt: false, temp: 'Warm', follow: '2026-12-10', owner: 'Reshma' }, ann: { title: '', body: '', aud: 'All members', wa: true }, ev: { name: '', date: '', type: 'Competition', fee: '', cats: '', desc: '' }, evForm: false, taskForm: false, tf: { name: '', shift: 'Opening', who: 'Manoj', proof: 'QR' }, staffForm: false, sf: { name: '', phone: '', role: 'Trainer', br: { 'Iron Temple Fitness': true }, perms: { workouts: true, members: true }, shift: 'Morning', pay: 'Monthly', salary: '', commission: '', certs: '' }, planEdit: -1, pf: { name: '', type: 'Membership', price: '', len: '' }, expForm: false, xf: { cat: 'Equipment', amt: '', note: '' }, report: 'Collections', brForm: false, bf: { name: '', area: '', type: 'Unisex', manager: '' }, stab: 'gym', hol: { d: '', n: '' }, deskQ: '', qrB: 0, period: 'today', split: 'time' }
    };
  }
  const KEY = 'gp-proto-v4';
  const plain = x => x && typeof x === 'object' && !Array.isArray(x);
  const fill = (s, d) => { for (const k in d) { if (!(k in s) || s[k] === undefined || s[k] === null && d[k] !== null) s[k] = d[k]; else if (plain(s[k]) && plain(d[k])) fill(s[k], d[k]); } return s; };
  let S;
  try { S = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { S = null; }
  S = (!plain(S) || S.v !== 4) ? fresh() : fill(S, fresh());
  try { localStorage.removeItem('gp-proto-v3'); } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
  const log = (who, text) => { S.feed.unshift({ who, text, at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }); S.feed = S.feed.slice(0, 60); };
  const notify = (to, t, d, k = 'Gym') => { S.inbox[to].unshift({ t, d, k, fresh: true }); };
  const get = (p) => p.split('.').reduce((o, k) => o?.[k], S);
  const set = (p, v) => { const ks = p.split('.'); const last = ks.pop(); const o = ks.reduce((o, k) => o[k], S); o[last] = v; };
  let toastT, toastMsg = '';
  const toast = t => { toastMsg = t; clearTimeout(toastT); toastT = setTimeout(() => { toastMsg = ''; R(); }, 3200); };
  const toastHtml = () => toastMsg ? `<div class="toast" role="status">${toastMsg}</div>` : '';
  const isDark = () => S.theme === 'dark' || (S.theme === 'auto' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  let renderFn = () => '', root, acts = {};
  function R() {
    document.documentElement.classList.toggle('dark', isDark());
    const box = document.querySelector('.scrollbox'), main = document.scrollingElement;
    const keep = [box ? box.scrollTop : 0, main.scrollTop, location.hash];
    const ae = document.activeElement, aid = ae && ae.id, caret = ae && 'selectionStart' in ae ? ae.selectionStart : null;
    let html;
    try { html = renderFn(); } catch (err) { console.error(err); html = `<div style="padding:80px 20px;text-align:center"><div class="card pad col" style="max-width:360px;margin:auto;gap:12px"><b>This screen hit a problem.</b><div class="sm mut">Saved demo data from an older version can cause this.</div><button class="btn b-pri" data-act="reset">Reset demo data</button><a class="btn b-soft" href="index.html">Back to all apps</a></div></div>`; }
    root.innerHTML = html + toastHtml();
    if (R.hash === keep[2]) { const nb = document.querySelector('.scrollbox'); if (nb) nb.scrollTop = keep[0]; main.scrollTop = keep[1]; } else { const nb = document.querySelector('.scrollbox'); if (nb) nb.scrollTop = 0; main.scrollTop = 0; }
    R.hash = keep[2];
    if (aid) { const n = document.getElementById(aid); if (n) { n.focus(); try { if (caret !== null) n.setSelectionRange(caret, caret); } catch (e) {} } }
    save();
  }
  const SBAR = (clear) => `<div class="sbar${clear ? ' clear' : ''}" aria-hidden="true"><span>9:41</span><i class="island"></i><span style="display:flex;gap:6px;align-items:center"><svg width="18" height="12" viewBox="0 0 18 12" fill="currentColor"><rect x="0" y="8" width="3" height="4" rx="1"/><rect x="5" y="5" width="3" height="7" rx="1"/><rect x="10" y="2.5" width="3" height="9.5" rx="1"/><rect x="15" y="0" width="3" height="12" rx="1"/></svg><svg width="16" height="12" viewBox="0 0 16 12" fill="currentColor"><path d="M8 2.5c2.3 0 4.4.9 6 2.4l1.2-1.3A10.4 10.4 0 0 0 8 .7 10.4 10.4 0 0 0 .8 3.6L2 4.9a8.6 8.6 0 0 1 6-2.4zm0 3.6c1.4 0 2.6.5 3.5 1.4l1.3-1.3A6.6 6.6 0 0 0 8 4.3a6.6 6.6 0 0 0-4.8 1.9l1.3 1.3c.9-.9 2.1-1.4 3.5-1.4zM8 9.6a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4z"/></svg><svg width="26" height="12" viewBox="0 0 26 12" fill="none"><rect x=".5" y=".5" width="22" height="11" rx="3.5" stroke="currentColor" opacity=".5"/><rect x="2" y="2" width="17" height="8" rx="2" fill="currentColor"/><rect x="24" y="4" width="1.5" height="4" rx=".7" fill="currentColor" opacity=".5"/></svg></span></div>`;
  const frame = (html, clear) => { const [b, o = ''] = html.split('<!--OVER-->'); return SBAR(clear) + `<div class="scrollbox">${b}</div>` + o + '<div class="hbar" aria-hidden="true"></div>'; };
  const fit = () => { if (document.body.classList.contains('app')) document.body.style.setProperty('--s', Math.min(1, (window.innerHeight - 24) / 872).toFixed(3)); };
  function init(r, a) {
    renderFn = r; acts = a; root = document.getElementById('root');
    document.addEventListener('click', e => { const el = e.target.closest('[data-act]'); if (!el) return; const f = acts[el.dataset.act] || COMMON[el.dataset.act]; if (f) { e.preventDefault(); f(el.dataset.v, el); R(); } });
    document.addEventListener('input', e => { const el = e.target; const p = el.dataset.bind; if (!p) return; let v = el.type === 'checkbox' ? el.checked : el.value; if (el.type === 'range' || el.dataset.num) v = Number(v); set(p, v); if (el.dataset.live !== undefined || el.type === 'range') R(); else save(); });
    document.addEventListener('change', e => { const el = e.target; if (el.dataset.bind && (el.tagName === 'SELECT' || el.type === 'date')) R(); });
    window.addEventListener('hashchange', R);
    fit(); window.addEventListener('resize', fit);
    window.addEventListener('storage', e => { if (e.key === KEY && e.newValue) { try { const n = JSON.parse(e.newValue); if (!plain(n) || n.v !== 4) return; S = fill(n, fresh()); R(); } catch (er) {} } });
    try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => S.theme === 'auto' && R()); } catch (e) {}
    R();
  }
  const COMMON = { theme: v => { S.theme = v; }, reset: () => { S = fresh(); location.hash = ''; toast('Everything reset to the start'); }, go: v => { location.hash = v; } };
  const route = (def) => (location.hash || '').slice(1) || def;
  const go = r => { if (location.hash.slice(1) === r) R(); else location.hash = r; };
  // UI bits
  const chips = (path, opts, cls = '') => `<div class="row wrap ${cls}">${opts.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<button class="chip ${get(path) === v ? 'on' : ''}" data-act="setv" data-p="${path}" data-v="${esc(v)}">${esc(l)}</button>`; }).join('')}</div>`;
  const seg = (path, opts) => `<div class="seg">${opts.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<button class="${get(path) === v ? 'on' : ''}" data-act="setv" data-p="${path}" data-v="${esc(v)}">${esc(l)}</button>`; }).join('')}</div>`;
  const sw = (path, label, note = '') => `<button class="li" data-act="tog" data-p="${path}" role="switch" aria-checked="${!!get(path)}"><span class="grow"><span style="display:block;font-weight:600">${esc(label)}</span>${note ? `<span class="xs mut">${esc(note)}</span>` : ''}</span><span class="sw ${get(path) ? 'on' : ''}"><i></i></span></button>`;
  const inp = (path, ph, extra = '') => `<input class="f" id="i-${path.replace(/\./g, '-')}" data-bind="${path}" placeholder="${esc(ph)}" aria-label="${esc(ph)}" value="${esc(get(path))}" ${extra}>`;
  const themeSeg = () => `<div class="seg">${[['light', 'Light'], ['dark', 'Dark'], ['auto', 'Auto']].map(([v, l]) => `<button class="${S.theme === v ? 'on' : ''}" data-act="theme" data-v="${v}">${l}</button>`).join('')}</div>`;
  COMMON.setv = (v, el) => { const p = el.dataset.p; const cur = get(p); set(p, typeof cur === 'number' ? Number(v) : v); };
  COMMON.tog = (v, el) => { const p = el.dataset.p; set(p, !get(p)); };
  return { frame, get S() { return S; }, set S(v) { S = v; }, esc, rs, ini, gr, IC, svg, LIB, FOODS, PLANS, log, notify, toast, init, R, route, go, chips, seg, sw, inp, themeSeg, isDark, get, set, fresh };
})();
