import { FREE_PETS, PLUS_PETS, PLUS_RM, REWARD, SPONSOR, passedOn } from './fund.js';
import { AREAS, NO_ANIMAL, POSSIBLE, STRONG, label, samePhoto, square } from './match.js';

const REFRESH = 5000;
const $ = (s, from = document) => from.querySelector(s);
const el = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; };

// ---- server
async function api(method, path, input) {
  let r, answer;
  try {
    r = await fetch(`/api/${path}`, { method, ...(input && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) }) });
    answer = await r.json();
  } catch { throw new Error('No connection to Way Home. Please try again.'); }
  if (!r.ok) throw new Error(answer.error);
  return answer;
}
const base64 = (blob) => new Promise((ok, fail) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = () => fail(r.error); r.readAsDataURL(blob); });

// ---- matcher, in a worker: only the 384 numbers and a smaller photo are sent
const worker = new Worker('./vision.js', { type: 'module' }), waiting = new Map();
let jobs = 0;
worker.onmessage = ({ data: { id, result, error } }) => { const [ok, fail] = waiting.get(id); waiting.delete(id); error ? fail(new Error(error)) : ok(result); };
worker.onerror = () => { waiting.forEach(([, fail]) => fail(new Error('The matcher could not start.'))); waiting.clear(); };
const ask = (blob) => new Promise((ok, fail) => { waiting.set(++jobs, [ok, fail]); worker.postMessage({ id: jobs, blob }); });

// A smaller fresh copy: quick to send, and hidden photo details such as the place are dropped.
async function shrink(file, box) {
  let bitmap;
  try { bitmap = await createImageBitmap(file); } catch { throw new Error('This file could not be read as a photo.'); }
  const { left, top, side } = box ? square(bitmap.width, bitmap.height, box) : { left: 0, top: 0 }, w = side ?? bitmap.width, h = side ?? bitmap.height;
  const k = Math.min(1, 640 / Math.max(w, h)), c = el('canvas', { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) });
  c.getContext('2d').drawImage(bitmap, left, top, w, h, 0, 0, c.width, c.height);
  bitmap.close();
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', .88));
}

// Asks the person to put a box around the animal. Gives the box, or null if they cancel.
function zoom(file, title, help, box) {
  const dialog = $('#zoom'), stage = $('.stage', dialog), img = $('img', stage), mark = $('span', stage), size = $('input', dialog);
  const place = (change) => {
    Object.assign(box, change);
    const { left, top, side } = square(img.clientWidth, img.clientHeight, box);
    Object.assign(box, { x: (left + side / 2) / img.clientWidth, y: (top + side / 2) / img.clientHeight });
    Object.assign(mark.style, { left: `${left}px`, top: `${top}px`, width: `${side}px`, height: `${side}px` });
  };
  const point = (e) => { const r = img.getBoundingClientRect(); place({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }); };
  $('h2', dialog).textContent = title;
  $('p', dialog).textContent = help;
  size.value = box.size * 100;
  size.oninput = () => place({ size: size.value / 100 });
  stage.onpointerdown = (e) => { stage.setPointerCapture(e.pointerId); point(e); };
  stage.onpointermove = (e) => { if (e.buttons) point(e); };
  stage.onkeydown = (e) => {
    const step = { ArrowLeft: [-.03, 0], ArrowRight: [.03, 0], ArrowUp: [0, -.03], ArrowDown: [0, .03] }[e.key];
    if (step) { e.preventDefault(); place({ x: box.x + step[0], y: box.y + step[1] }); }
  };
  img.ondragstart = () => false;
  img.onload = () => place({});
  img.src = URL.createObjectURL(file);
  const resized = () => place({});
  addEventListener('resize', resized);
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((ok) => { dialog.onclose = () => { removeEventListener('resize', resized); URL.revokeObjectURL(img.src); ok(dialog.returnValue === 'use' ? box : null); }; });
}
// Finds the animal in a photo, with the person's help if needed. The fingerprint stays that of the whole photo, so another part of
// the same photo is not a new one for the sponsor.
async function find(file, which) {
  const box = { x: .5, y: .5, size: .5 };
  let photo = await shrink(file), seen = await ask(photo), help = 'We could not find a cat or dog. Tap it, then make the box just fit.';
  const { hash } = seen;
  while (!seen.found) {
    if (!await zoom(file, `Where is the animal${which}?`, help, box)) return { found: false };
    photo = await shrink(file, box);
    seen = await ask(photo);
    help = 'Still no cat or dog found. Try a tighter or a wider box, or cancel and use another photo.';
  }
  return { ...seen, hash, photo };
}

// ---- shared parts of the page
const places = Object.keys(AREAS), day = (at) => new Date(at).toLocaleDateString();
function status(id, text, bad = false) { const s = $(id); s.textContent = text; s.classList.toggle('bad', bad); }
function card(photo, title, score, line, ...actions) {
  return el('li', { className: `card${score >= STRONG ? ' strong' : ''}` }, el('img', { src: photo, alt: title, loading: 'lazy' }),
    el('div', {}, el('b', { textContent: title }), el('em', { textContent: label(score) }), el('span', { textContent: line }), ...actions));
}
async function busy(form, statusId, work) {
  const buttons = form.querySelectorAll('button');
  buttons.forEach((b) => { b.disabled = true; });
  try { await work(); } catch (e) { status(statusId, e.message, true); }
  buttons.forEach((b) => { b.disabled = false; });
}
function preview(input) {
  const img = $('img', input.parentElement), file = input.files[0];
  img.hidden = !file;
  if (file) img.src = URL.createObjectURL(file);
}
document.querySelectorAll('input[type=file]').forEach((i) => i.addEventListener('change', () => preview(i)));
document.querySelectorAll('select[name=area]').forEach((s) => s.append(...places.map((p) => el('option', { textContent: p }))));

// `target` says who: { thread }, { pet } or { report }
const safety = (target, statusId, done = () => {}) => el('button', { type: 'button', className: 'quiet', textContent: 'Report or block', onclick: () => {
  const box = $('#safety'), reason = $('select', box);
  reason.value = '';
  box.returnValue = '';
  box.showModal();
  box.onclose = async () => {
    if (box.returnValue !== 'block') return;
    try {
      await api('POST', 'blocks', { ...target, ...(reason.value && { reason: reason.value }) });
      done();
      await draw(true).catch(() => {});       // the block is saved; the next refresh hides the conversation
      status(statusId, reason.value ? 'Blocked and reported. A person will check it.' : 'Blocked.');
    } catch (e) { status(statusId, e.message, true); }
  };
} });

// ---- reward: the owner offers it when the pet is home, the finder decides where it goes
Object.assign($('#reward input'), REWARD);
function reward(t, statusId) {
  if (t.owner && t.finder) return '';
  const box = el('div', { className: 'reward' }), say = (textContent) => box.append(el('p', { textContent }));
  const act = (textContent, className, work) => el('button', { type: 'button', textContent, className, onclick: () => busy(box, statusId, async () => { await work(); status(statusId, ''); await draw(true); }) });
  if (!t.reward) {
    if (!t.owner || new Set(t.messages.map((m) => m.mine)).size < 2) return '';
    box.append(el('button', { type: 'button', className: 'plain', textContent: `${t.name} is home: offer a reward`, onclick: () => {
      const dialog = $('#reward'), input = $('input', dialog);
      input.value = dialog.returnValue = '';
      dialog.showModal();
      dialog.onclose = () => dialog.returnValue === 'offer' && busy(box, statusId, async () => { await api('POST', 'rewards', { thread: t.id, amount: Number(input.value) }); status(statusId, ''); await draw(true); });
    } }));
    return box;
  }
  const { amount, passed } = t.reward;
  if (passed !== null) say(`${passed ? `RM ${passed} went to rescuers` : 'Nothing went to rescuers'}, RM ${amount - passed} to ${t.owner ? 'the finder' : 'you'} (test payment).${passed ? ' Thank you!' : ''}`);
  else if (t.owner) { say(`You offered RM ${amount}. You pay nothing until the finder chooses.`); box.append(act('Take it back', 'plain', () => api('DELETE', `rewards/${t.id}`))); }
  else {
    say(`${t.name} is home! The owner offers you RM ${amount} (test payment). Keep it, or help rescuers feed and treat other animals?`);
    const choose = (words, share) => act(words, 'plain', () => api('POST', 'choices', { thread: t.id, amount, share }));
    box.append(el('p', { className: 'row' }, choose('Give all to rescuers', 'all'), choose(`Give RM ${passedOn(amount, 'half')}, keep the rest`, 'half'), choose('Keep it all', 'none')));
  }
  return box;
}

function thread(t, title, statusId) {
  const box = el('textarea', { name: 'text', rows: 2, maxLength: 300, required: true, ariaLabel: 'Your reply', id: `reply-${t.id}` }), form = el('form', {}, box, el('button', { textContent: 'Reply' }));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    busy(form, statusId, async () => { await api('POST', 'messages', { thread: t.id, text: box.value }); box.value = ''; status(statusId, ''); await draw(true); });
  });
  return el('article', { className: 'thread' }, el('img', { src: t.photo, alt: 'The found animal' }),
    el('div', {}, el('b', { textContent: title }), el('ul', {}, ...t.messages.map((m) => el('li', { className: m.mine ? 'mine' : '', textContent: `${m.mine ? 'You' : 'Them'}: ${m.text}` }))), form, reward(t, statusId),
      t.owner && t.finder ? '' : safety({ thread: t.id }, statusId, () => $(`#result-${t.pet}`)?.remove())));
}

// ---- found a pet
async function search({ file, species, area, km, sampleOf }) {
  $('#results').replaceChildren();
  status('#found-status', 'Looking at the animal. The first time takes longer, while the matcher loads.');
  const sample = sampleOf !== undefined, seen = sample ? await ask(file) : await find(file, '');
  if (!seen.found) throw new Error(NO_ANIMAL);
  const { report, results, compared, place } = await api('POST', 'reports', { species, area, km, vector: seen.vector, hash: seen.hash, ...(sample ? { sample, sampleOf } : { photo: await base64(seen.photo) }) });
  $('#results').replaceChildren(...results.map((r) => Object.assign(card(r.photo, r.name, r.score, `${r.area}, ${r.km} km away`,
    el('button', { type: 'button', textContent: 'This is the one', onclick: (e) => write('Tell the owner?', 'The owner gets your photo and message, not your name or number. Before you hand the pet over, ask them to describe its secret mark.', 'I think I found your pet. It is safe with me.', e.target,
      (text) => sample || r.sample ? 'Sample only, nothing sent' : api('POST', 'threads', { pet: r.pet, report, text }).then(() => 'Sent to the owner')) }),
    r.sample || r.mine ? '' : safety({ pet: r.pet }, '#found-status', () => $(`#result-${r.pet}`)?.remove())), { id: `result-${r.pet}` })));
  status('#found-status', !results.length ? 'No registered pet of this kind in this area yet. Your report stays on, so owners can still find it. You can also search wider.'
    : sample ? (place && place <= results.length ? `Sample: the right answer is number ${place} of ${compared} pets compared.` : 'Sample: the matcher missed this one. The right pet is not in the list.')
      : `${results[0].score >= POSSIBLE ? 'Compare these with the animal' : 'Nothing looks close. These are the nearest'}: ${results.length} of ${compared} pets, best match first. Your report stays on for 90 days, so owners who register later can find it.`);
  await draw(true);
}
$('#found-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  busy(e.target, '#found-status', async () => search({ file: f.get('photo'), species: f.get('species'), area: f.get('area'), km: Number(f.get('km')) }));
});
const samples = await fetch('model/samples.json').then((r) => r.ok ? r.json() : []).catch(() => []);
$('#sample').addEventListener('click', () => {
  const i = Math.floor(Math.random() * samples.length), form = $('#found-form'), url = `model/samples/${i}-0.jpg`, img = $('.drop img', form), { species } = samples[i];
  form.reset();
  img.src = url; img.hidden = false;
  form.species.value = species; form.km.value = '';
  busy(form, '#found-status', async () => search({ file: await (await fetch(url)).blob(), species, area: form.area.value, km: 0, sampleOf: `sample-${i}` }));
});

// The one message window, for finders and owners. `send` returns the new text of the button.
function write(title, help, text, button, send) {
  const box = $('#claim'), area = $('textarea', box);
  $('h2', box).textContent = title;
  $('p', box).textContent = help;
  area.value = text;
  box.returnValue = '';
  box.showModal();
  box.onclose = async () => {
    if (box.returnValue !== 'send') return;
    button.disabled = true;
    try { button.textContent = await send(area.value); await draw(true); } catch (e) { button.disabled = false; button.textContent = e.message; }
  };
}

// ---- my pets
$('#buy-plus').textContent = `Get Plus for RM ${PLUS_RM} a year (test payment)`;
$('#pet-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const form = e.target, f = new FormData(form);
  busy(form, '#pet-status', async () => {
    const files = f.getAll('photos');
    if (files.length < 2 || files.length > 3) throw new Error('Please add 2 or 3 photos.');
    status('#pet-status', 'Looking at the photos. The first time takes longer, while the matcher loads.');
    const seen = [];
    for (const [i, file] of files.entries()) {
      seen.push(await find(file, ` in photo ${i + 1}`));
      if (!seen[i].found) throw new Error(`No cat or dog found in photo ${i + 1}. Try one where the whole animal shows.`);
    }
    if (seen.some((s, i) => seen.some((t, j) => j > i && samePhoto(s.hash, t.hash)))) throw new Error('Two of these photos are the same. Please use different ones.');
    const name = f.get('name').trim();
    const { refused } = await api('POST', 'pets', { name, species: f.get('species'), area: f.get('area'), mark: f.get('mark'), photos: await Promise.all(seen.map((s) => base64(s.photo))), vectors: seen.map((s) => s.vector), hashes: seen.map((s) => s.hash) });
    form.reset();
    $('.drop img', form).hidden = true;
    status('#pet-status', `${name} is registered. ${refused ? `No sponsor payment this time: ${refused}.` : `${SPONSOR.name} added RM ${SPONSOR.perPet} to the rescuer fund (test payment).`}`);
    await draw(true);
  });
});
$('#buy-plus').addEventListener('click', () => busy($('#plus'), '#pet-status', async () => { await api('POST', 'plus', {}); status('#pet-status', ''); await draw(true); }));

// The phone number is written by hand, so it is never stored.
async function printPoster(pet) {
  const photo = el('img', { src: pet.photos[0], alt: '' });
  $('#poster').replaceChildren(el('h1', { textContent: 'LOST' }), photo, el('h2', { textContent: pet.name }),
    el('p', { textContent: `Missing near ${pet.area}. Seen this ${pet.species}? Please call.` }), el('p', { className: 'phone', textContent: 'Phone:' }));
  await photo.decode();
  $('#poster').hidden = false;
  print();
  $('#poster').hidden = true;
}
const removal = (path, question, statusId) => el('button', { type: 'button', className: 'plain', textContent: 'Remove', onclick: async () => {
  if (!confirm(question)) return;
  try { await api('DELETE', path); await draw(true); } catch (e) { status(statusId, e.message, true); }
} });
const waitingFor = (threads) => threads.filter((t) => !t.messages.at(-1).mine || (!t.owner && t.reward?.passed === null)).length;
function badge(id, n) { $(id).hidden = !n; $(id).textContent = n; }

function show(me) {
  const mine = me.threads.filter((t) => t.owner), theirs = me.threads.filter((t) => t.finder && !t.owner);
  $('#my-pets').replaceChildren(...me.pets.map((pet) => {
    const talks = mine.filter((t) => t.pet === pet.id);
    return el('article', { className: 'pet' },
      el('header', {}, el('img', { src: pet.photos[0], alt: '' }), el('div', {}, el('b', { textContent: pet.name }), el('small', { textContent: `Registered, near ${pet.area}. Secret mark: ${pet.mark}` })),
        me.plus ? el('button', { type: 'button', textContent: 'Lost poster', onclick: () => printPoster(pet) }) : '',
        removal(`pets/${pet.id}`, `Remove ${pet.name}, its photos and its messages?`, '#pet-status')),
      ...talks.map((t) => thread(t, `Messages about an animal found near ${t.area}`, '#pet-status')),
      pet.alike.length ? el('ol', { className: 'cards' }, ...pet.alike.map((r) => card(r.photo, 'Found animal', r.score, `Near ${r.area}, ${r.km} km from home, ${day(r.at)}`,
        el('button', { type: 'button', textContent: 'This is my pet', onclick: (e) => write('Write to the finder?', 'The finder gets your message, not your name or number. Describe the secret mark so they know the pet is yours.', 'I think this is my pet. ', e.target,
          (text) => api('POST', 'threads', { pet: pet.id, report: r.report, text }).then(() => 'Sent to the finder')) }), me.reports.some((m) => m.id === r.report) ? '' : safety({ report: r.report }, '#pet-status'))))
        : talks.length ? '' : el('p', { textContent: 'No similar found animals reported.' }));
  }));
  $('#my-reports').replaceChildren(...(me.reports.length ? [el('h2', { textContent: 'Animals you found' })] : []), ...me.reports.map((r) => el('article', { className: 'pet' },
    el('header', {}, el('img', { src: r.photo, alt: '' }), el('div', {}, el('b', { textContent: r.species === 'cat' ? 'Cat' : 'Dog' }), el('small', { textContent: `Near ${r.area}, ${day(r.at)}` })),
      removal(`reports/${r.id}`, 'Remove this report, its photo and its messages?', '#found-status')),
    ...theirs.filter((t) => t.report === r.id).map((t) => thread(t, `Messages with the owner of ${t.name}`, '#found-status')))));
  $('#paused').hidden = !me.paused;
  $('#unblock').hidden = !me.blocks;
  $('#unblock').textContent = me.blocks === 1 ? 'Undo your block of 1 person' : `Undo your blocks of ${me.blocks} people`;
  badge('#badge', waitingFor(mine) + me.pets.reduce((s, p) => s + p.alike.length, 0));
  badge('#found-badge', waitingFor(theirs));
  $('#plus-text').textContent = me.plus ? `On until ${day(me.plus)}. Each pet above has a lost poster to print, and you can register up to ${PLUS_PETS} pets.`
    : `Lost posters ready to print, and up to ${PLUS_PETS} pets instead of ${FREE_PETS}. Alerts and messages are always free, with or without Plus.`;
  $('#buy-plus').hidden = Boolean(me.plus);
  $('#total').textContent = me.fund.total;
  $('#sponsor-text').textContent = `${SPONSOR.name} pays RM ${SPONSOR.perPet} for each new pet. RM ${me.fund.left} of RM ${SPONSOR.budget} left.`;
  Object.assign($('#sponsor progress'), { max: SPONSOR.budget, value: SPONSOR.budget - me.fund.left });
  $('#payments').replaceChildren(...me.fund.latest.map((p) => el('li', {}, el('span', { textContent: p.name }), el('span', { textContent: `RM ${p.amount}` }))));
}

// Redraws only when something changed, and never while a reply is being typed.
let shown = '';
async function draw(now = false) {
  const me = await api('GET', 'me'), next = JSON.stringify(me), typing = [...document.querySelectorAll('.thread textarea')].some((t) => t.value || t === document.activeElement);
  if (next === shown || (typing && !now)) return;
  const drafts = [...document.querySelectorAll('.thread textarea')].map((t) => [t.id, t.value]);
  show(me);
  shown = next;
  for (const [id, words] of drafts) { const t = document.getElementById(id); if (t) t.value = words; }
}

$('#unblock').addEventListener('click', async (e) => {
  if (!confirm('Undo all your blocks? You will see these people again, and they will see you.')) return;
  try { await api('DELETE', 'blocks'); await draw(true); } catch (x) { e.target.textContent = x.message; }
});

// ---- pages
function page() {
  const id = ['found', 'pets', 'fund'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'found';
  document.querySelectorAll('main > section').forEach((s) => { s.hidden = s.id !== id; });
  document.querySelectorAll('nav a').forEach((a) => a.hash === `#${id}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  scrollTo(0, 0);
}
addEventListener('hashchange', page);
page();
$('#sample').hidden = $('#credit').hidden = !samples.length;
await draw().catch((e) => status('#found-status', e.message, true));
setInterval(() => { if (!document.hidden) draw().catch(() => {}); }, REFRESH);      // a missed refresh is retried by the next one
ask(null).catch(() => status('#found-status', 'The matcher could not load. Please reload the page.', true));   // warm up
