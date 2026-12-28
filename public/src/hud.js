// Everything written over the picture.
import * as C from '../shared/config.js';
import { BELLS, COLS, DEPTH, PLAN, ROWS, SHIP, WIDTH, spots } from '../shared/map.js';
import { LINES, NARRATED } from '../shared/script.js';
import { COAT_CSS } from './actors.js';

const $ = (id) => document.getElementById(id);
const put = (el, text) => { if (el.textContent !== text) el.textContent = text; };
const fill = (el, k) => { const v = `scaleX(${Math.max(0, Math.min(1, k)).toFixed(3)})`; if (el.style.transform !== v) el.style.transform = v; };
const NESTS = spots('N').length;

export class Hud {
  constructor() {
    this.acts = Object.fromEntries([...document.querySelectorAll('#bar [data-do]')].map((b) => [b.dataset.do, b]));
    this.touch = matchMedia('(pointer: coarse)').matches;
    this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.arrows = [];
    this.sayT = 0;
    this.bigT = 0;
    this.lines = [];
    this.map = $('map').getContext('2d');
    this.base = this.paintMap();
    this.mapT = 0;
  }

  show(on) { $('hud').hidden = !on; document.body.classList.toggle('playing', on); }

  clear() {
    this.sayT = this.bigT = 0;
    this.lines = [];
    $('say').hidden = true;
    $('big').classList.remove('on');
    $('over').hidden = true;
    $('boss').hidden = true;
    $('taskList').replaceChildren();
    $('friends').replaceChildren();
    for (const a of this.arrows) a.el.remove();
    this.arrows = [];
    document.body.classList.remove('turned');
  }

  say(key) { this.lines.push(key); }
  big(title, text = '', t = 3) { put($('big').firstElementChild, title); put($('big').lastElementChild, text); $('big').classList.add('on'); this.bigT = t; }

  waiting(title, text = '') {
    $('wait').hidden = !title;
    put($('waitTitle'), title || '');
    put($('waitText'), text);
    $('wait').querySelector('button').hidden = !text;
  }

  /** wait: seconds until push, pull and throw are there again; away: the katana is in the air. */
  frame(dt, { snap, you, me, pause, wait, away }) {
    const mine = snap.wardens.find((w) => w[0] === you), turned = snap.turned;
    document.body.classList.toggle('turned', turned);
    fill($('health').firstElementChild, me.hp / C.HP);
    put($('health').lastElementChild, me.state === 'down' ? 'Down' : me.state === 'lost' ? 'Lost' : String(me.hp));
    $('health').classList.toggle('low', me.hp < 35);
    this.act('cut', 1, false);
    this.acts.cut.classList.toggle('wait', away);
    this.act('throw', away ? 0 : 1 - wait.throw / C.THROW.pause, !away && wait.throw <= 0);
    this.acts.throw.classList.toggle('wait', away || wait.throw > 0);
    for (const k of ['push', 'pull']) { this.act(k, 1 - wait[k] / C[k.toUpperCase()].pause, wait[k] <= 0); this.acts[k].classList.toggle('wait', wait[k] > 0); }
    this.act('toll', me.toll / 100, me.toll >= 100);
    this.act('dash', 1 - pause / C.DASH_PAUSE, false);
    this.act('order', 1, false);
    const back = me.order && !turned, how = back ? 'Recall your army' : me.post ? 'Post a soldier here, or call one back' : 'Send your army', b = this.acts.order;
    if (b.dataset.how !== how) { b.dataset.how = how; b.querySelector('use').setAttribute('href', back ? '#i-recall' : '#i-send'); b.title = how; b.setAttribute('aria-label', b.title); }
    this.acts.order.classList.toggle('dead', turned);
    this.friends(snap.wardens.filter((q) => q[0] !== you));
    this.tasks(snap, mine, me);

    const boss = snap.units.find((u) => u[1] === C.CANTOR) || (turned && snap.units.find((u) => u[1] === C.UMBER && u[5] !== C.S_KNEEL));
    $('boss').hidden = !boss;
    if (boss) { put($('boss').firstElementChild, boss[1] === C.CANTOR ? 'The Cantor' : 'Captain Umber'); fill($('boss').querySelector('i'), boss[6] / 20); }

    this.sayT -= dt;
    if (this.sayT <= 0) {
      const k = this.lines.shift();
      $('say').hidden = !k;
      if (k) {
        put($('say').firstElementChild, NARRATED.has(k) ? '' : 'Captain Umber');
        put($('say').lastElementChild, LINES[k]);
        this.sayT = this.lines.length ? 2.6 : 2 + LINES[k].length * 0.055;
      }
    }
    this.bigT -= dt;
    if (this.bigT <= 0) $('big').classList.remove('on');
  }

  act(name, k, ready) { const b = this.acts[name]; b.style.setProperty('--full', Math.max(0, Math.min(1, k)).toFixed(2)); b.classList.toggle('ready', ready); }

  friends(list) {
    const ul = $('friends');
    document.body.classList.toggle('crew', list.length > 0);
    while (ul.children.length > list.length) ul.lastChild.remove();
    list.forEach((w, i) => {
      let li = ul.children[i];
      if (!li) { li = document.createElement('li'); li.innerHTML = '<span></span><div class="bar"><i></i></div>'; ul.append(li); }
      put(li.firstChild, w[2] + ({ down: ' is down', lost: ' is lost', safe: ' is safe' }[w[6]] || ''));
      li.style.color = COAT_CSS[w[1]];
      li.className = w[6] === 'lost' ? 'out' : '';
      li.querySelector('i').style.background = COAT_CSS[w[1]];
      fill(li.querySelector('i'), w[6] === 'down' ? w[13] : w[7] / C.HP);
    });
  }

  tasks(snap, mine, me) {
    const rows = [], [hold, nests, choir] = snap.bells;
    let title = '';
    if (snap.stage <= C.CONQUEST) {
      title = 'Take the valley';
      const ring = 'Ring the bell';
      const kept = (name, b) => `${name}: ${b[5] ? `raided, ${b[4]} defending` : `${b[4]} posted`}`, falling = (b) => (b[6] > 0 ? b[6] : null);
      rows.push([hold[0] === 3 ? kept('Harbour bell', hold) : `Harbour bell: ${hold[0] === 2 ? 'ring it again' : hold[3] ? 'stay until it wakes' : 'hold the square'}`, hold[0] === 3 && !hold[5], hold[0] === 3 ? falling(hold) : hold[0] === 2 ? hold[2] : hold[1]]);
      rows.push([nests[0] === 3 ? kept('Kiln bell', nests) : `Kiln bell: ${nests[0] === 2 ? ring.toLowerCase() : `break the nests, ${Math.round((1 - nests[1]) * NESTS)} left`}`, nests[0] === 3 && !nests[5], nests[0] === 2 ? nests[2] : nests[0] === 3 ? falling(nests) : nests[1]]);
      rows.push([choir[0] === 3 ? 'Chapel bell' : `Chapel bell: ${choir[0] === 0 ? 'ring the other two first' : choir[0] === 2 ? ring.toLowerCase() : 'silence the Cantor'}`, choir[0] === 3, choir[0] === 2 ? choir[2] : null, choir[0] === 0]);
    } else if (snap.stage === C.TRIUMPH) title = 'The valley is yours';
    else if (snap.stage === C.ORDER) title = '';
    else if (snap.stage === C.ESCAPE) {
      title = 'Reach your ship';
      if (snap.castoff > 0) rows.push(['Hold the deck', false, snap.castoff]);
      else rows.push([`Next hunters in ${Math.max(0, snap.next)} s`, false, null]);
    }
    put($('taskTitle'), title);
    const ul = $('taskList');
    while (ul.children.length > rows.length) ul.lastChild.remove();
    rows.forEach(([text, done, k, idle], i) => {
      let li = ul.children[i];
      if (!li) { li = document.createElement('li'); li.innerHTML = '<span></span><div class="bar"><i></i></div>'; ul.append(li); }
      put(li.firstChild, text);
      li.className = done ? 'done' : idle ? 'idle' : '';
      li.lastChild.hidden = k === null;
      if (k !== null) fill(li.querySelector('i'), k);
    });
    const p = $('purse');
    if (snap.stage >= C.ESCAPE) {
      if (!p.firstChild?.tagName) p.innerHTML = '<b></b><span></span>';
      put(p.firstChild, String(mine?.[11] ?? 0));
      put(p.lastChild, me.state === 'lost' ? ' seals, lost with you' : ' seals, yours if you get out');
    } else put(p, snap.stage <= C.CONQUEST ? `${snap.army} soldiers with you` : '');
  }

  /** Points at places off the screen. marks: [{ key, x, z, color, text }] */
  point(marks, project, w, h) {
    while (this.arrows.length < marks.length) {
      const el = document.createElement('div');
      el.className = 'arrow';
      el.innerHTML = '<i></i><span></span>';
      $('arrows').append(el);
      this.arrows.push({ el });
    }
    const taken = [];
    this.arrows.forEach(({ el }, i) => {
      const m = marks[i];
      if (!m) { el.hidden = true; return; }
      let { x, y, behind } = project(m.x, m.z);
      const rx = w / 2 - Math.min(64, w * 0.12), ry = h / 2 - Math.min(90, h * 0.15);
      let dx = x - w / 2, dy = y - h / 2;
      if (behind) { dx = -dx; dy = Math.abs(dy) + h; }
      const k = Math.max(Math.abs(dx) / rx, Math.abs(dy) / ry);
      el.hidden = !behind && k < 0.94;
      if (el.hidden) return;
      const a = Math.atan2(dy, dx), px = w / 2 + dx / k;
      let py = h / 2 + dy / k;
      if (px > w - $('map').offsetWidth - 70) py = Math.max(py, $('map').offsetHeight + 100); // clear of the map
      if (px < 330 && w > 820) py = Math.max(py, 250); // and of the tasks
      if (this.touch) { // and of the thumbs
        const high = h > 480;
        if (px > w - 340 && (h < w || px > w / 2)) py = Math.min(py, h - (high ? 395 : 225));
        else if (h > w || px < 160) py = Math.min(py, h - (high ? 325 : 180));
      }
      for (const q of taken) if (Math.abs(q.x - px) < 130 && Math.abs(q.y - py) < 34) py = q.y - 34; // two the same way: one above the other
      taken.push({ x: px, y: py });
      el.style.setProperty('--c', m.color);
      el.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`;
      el.firstChild.style.transform = `rotate(${a.toFixed(2)}rad)`;
      put(el.lastChild, m.text);
      el.lastChild.style.left = `${(-Math.cos(a) * 46).toFixed(0)}px`;
      el.lastChild.style.top = `${(-Math.sin(a) * 26).toFixed(0)}px`;
    });
  }

  paintMap() {
    const c = document.createElement('canvas');
    c.width = COLS * 6;
    c.height = ROWS * 6;
    const g = c.getContext('2d');
    PLAN.forEach((row, r) => [...row].forEach((ch, x) => {
      g.fillStyle = ch === '^' ? '#0000' : ch === '~' ? '#1c3b3f' : ch === '#' || ch === 'K' ? '#8d8a74' : ch === '=' || ch === 'S' ? '#a58457' : ',ABCPLF'.includes(ch) ? '#5b6a5c' : '#36483c';
      g.fillRect(x * 6, r * 6, 6, 6);
    }));
    return c;
  }

  drawMap(dt, snap, you, body) {
    if ((this.mapT -= dt) > 0) return;
    this.mapT = 0.12;
    const g = this.map, W = 240, H = 180, X = (x) => ((x + WIDTH / 2) / WIDTH) * W, Y = (z) => ((z + DEPTH / 2) / DEPTH) * H;
    g.clearRect(0, 0, W, H);
    g.drawImage(this.base, 0, 0, W, H);
    const dot = (x, z, r, color) => { g.fillStyle = color; g.beginPath(); g.arc(X(x), Y(z), r, 0, 7); g.fill(); };
    for (const [x, z] of snap.posts) { g.strokeStyle = snap.turned ? '#ff4b33' : '#e8854f'; g.lineWidth = 1.5; g.strokeRect(X(x) - 2.5, Y(z) - 2.5, 5, 5); } // everyone you posted, wherever they are
    for (const u of snap.units) if (u[1] !== C.NEST) dot(u[2], u[3], 1.8, !C.isCast(u[1]) ? '#dff3e8' : snap.turned ? '#ff4b33' : '#e8854f');
    for (const u of snap.units) if (u[1] === C.NEST) dot(u[2], u[3], 4, '#dff3e8');
    for (const d of snap.drops) if (d[3] >= C.CACHE && !d[4]) { g.fillStyle = '#d8a548'; g.fillRect(X(d[1]) - 3, Y(d[2]) - 3, 6, 6); }
    snap.bells.forEach((b, i) => {
      g.strokeStyle = b[0] === 3 ? '#d8a548' : b[0] ? '#fff' : '#9aa';
      g.lineWidth = 3;
      g.beginPath();
      g.arc(X(BELLS[i].x), Y(BELLS[i].z), 6, 0, 7);
      g.stroke();
    });
    if (snap.stage >= C.ESCAPE) { g.strokeStyle = '#ffd98a'; g.lineWidth = 3; g.strokeRect(X(SHIP.x) - 7, Y(SHIP.z) - 9, 14, 18); }
    for (const w of snap.wardens) {
      if (w[6] === 'lost' || w[6] === 'safe') continue;
      const at = w[0] === you && body ? body : { x: w[3], z: w[4] };
      dot(at.x, at.z, 5.5, '#06100e');
      dot(at.x, at.z, 4, COAT_CSS[w[1]]);
    }
  }

  over(snap, you, best) {
    const mine = snap.wardens.find((w) => w[0] === you), safe = mine?.[6] === 'safe';
    put($('overTitle'), safe ? 'You got away' : 'The valley kept you');
    const n = snap.wardens.filter((w) => w[6] === 'safe').length;
    put($('overText'), safe ? `You carry ${mine[11]} seals home.${best ? ' That is your best run.' : ''}` : n ? `The ship left without you, and ${mine?.[11] ?? 0} seals stayed behind.` : `The ship never sailed. ${mine?.[11] ?? 0} seals are lost with you.`);
    $('overRows').replaceChildren(...snap.wardens.map((w) => {
      const tr = document.createElement('tr');
      for (const v of [w[2], w[9], w[10], w[6] === 'safe' ? w[11] : 0, w[6] === 'safe' ? 'Escaped' : 'Lost']) { const td = document.createElement('td'); td.textContent = v; tr.append(td); }
      tr.firstChild.style.color = COAT_CSS[w[1]];
      return tr;
    }));
    $('over').hidden = false;
  }
}
