const sampleGifts = [
  { id: 'gift-1', sender: '지우', food: '따끈한 오븐 라자냐', wrap: 'red', date: '2026.12.02' },
  { id: 'gift-2', sender: '익명의 산타', food: '딸기 생크림 케이크', wrap: 'green', date: '2026.12.02' },
  { id: 'gift-3', sender: '수민', food: '로즈메리 로스트 치킨', wrap: 'gold', date: '2026.12.02' },
  { id: 'gift-4', sender: '겨울을 좋아하는 사람', food: '버섯 크림 리소토', wrap: 'cream', date: '2026.12.01' },
  { id: 'gift-5', sender: '익명의 산타', food: '따뜻한 뱅쇼와 치즈 플래터', wrap: 'rose', date: '2026.12.01' },
  { id: 'gift-6', sender: '유진', food: '버터 향 가득한 감자 그라탱', wrap: 'sage', date: '2026.12.01' },
  { id: 'gift-7', sender: '민서', food: '진저브레드 쿠키와 핫초코', wrap: 'red', date: '2026.12.01' },
  { id: 'gift-8', sender: '익명의 산타', food: '함께 구워 먹는 소고기 스테이크', wrap: 'green', date: '2026.12.01' },
];

// UI 단계에서는 메모리만 사용합니다. 추후 Firebase 연동 시 이 데이터 경계를 교체합니다.
const state = { gifts: sampleGifts.map(gift => ({ ...gift, opened: false })), filter: 'all' };
const $ = selector => document.querySelector(selector);
const grid = $('#gift-grid');
const composeDialog = $('#compose-dialog');
const letterDialog = $('#letter-dialog');
const form = $('#gift-form');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let toastTimer;
let letterReturnId;
let composeReturnFocus;

const palettes = {
  red: { body: '#b04a40', lid: '#bd5b4e', side: '#953b33', ribbon: '#e3d3a7', ribbonLight: '#f0e2bf', ribbonShade: '#c5b282', print: '#f8e8c8', pattern: 'dots' },
  green: { body: '#3c604a', lid: '#4b7055', side: '#2c4c38', ribbon: '#c5a66a', ribbonLight: '#d9bf88', ribbonShade: '#a78c56', print: '#b5c3a1', pattern: 'lines' },
  gold: { body: '#ceb47a', lid: '#dac58f', side: '#b79d64', ribbon: '#42634a', ribbonLight: '#5c7a57', ribbonShade: '#324f3b', print: '#f9edc8', pattern: 'stars' },
  cream: { body: '#e7ddc3', lid: '#eee5d0', side: '#d1c5a7', ribbon: '#586d4e', ribbonLight: '#7b8b63', ribbonShade: '#3d553c', print: '#b4a57f', pattern: 'dots' },
  rose: { body: '#cb9d8b', lid: '#d7ad9a', side: '#b88977', ribbon: '#99463c', ribbonLight: '#b45c4d', ribbonShade: '#7d342e', print: '#f6e9d1', pattern: 'lines' },
  sage: { body: '#8d9d80', lid: '#9cab8e', side: '#73876b', ribbon: '#dfcc9d', ribbonLight: '#ecddb7', ribbonShade: '#baa674', print: '#eff0db', pattern: 'stars' },
};
const coverTitles = ['당신을 위한 맛있는 선물', '어떤 크리스마스가 담겼을까요?', '설레는 마음을 포장했어요', '작은 상자 속, 따뜻한 한 끼'];

function giftIllustration(wrap, index) {
  const p = palettes[wrap] || palettes.red;
  const patternId = `pattern-${index}`;
  const shape = index % 3;
  const transform = shape === 1 ? 'translate(13 -9) scale(.87 1.08)' : shape === 2 ? 'translate(-8 20) scale(1.08 .86)' : '';
  let pattern;
  if (p.pattern === 'dots') pattern = `<pattern id="${patternId}" width="15" height="15" patternUnits="userSpaceOnUse"><circle cx="5" cy="5" r="1.3" fill="${p.print}" opacity=".6"/></pattern>`;
  else if (p.pattern === 'lines') pattern = `<pattern id="${patternId}" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(-35)"><path d="M0 0v12" stroke="${p.print}" stroke-width="1.4" opacity=".37"/></pattern>`;
  else pattern = `<pattern id="${patternId}" width="28" height="25" patternUnits="userSpaceOnUse"><path d="m10 5 1.2 4 4 1.2-4 1.2-1.2 4-1.2-4-4-1.2 4-1.2Z" fill="${p.print}" opacity=".75"/></pattern>`;
  return `<svg class="gift-illustration" viewBox="0 0 200 180" fill="none" aria-hidden="true"><defs>${pattern}</defs><ellipse cx="101" cy="164" rx="61" ry="6" fill="#a5a68a" opacity=".13"/><g transform="${transform}"><g class="gift-body"><path d="M45 79h111v78H45z" fill="${p.body}"/><path d="M45 79h111v78H45z" fill="url(#${patternId})"/><path d="M146 79h10v78h-10z" fill="${p.side}"/><path d="M45 83h111v5H45z" fill="${p.side}" opacity=".4"/><path d="M91 79h20v78H91z" fill="${p.ribbon}"/><path d="M95 79h4v78h-4z" fill="${p.ribbonLight}" opacity=".65"/></g><g class="gift-lid"><path d="M37 65h127v20H37z" fill="${p.lid}"/><path d="M37 65h127v20H37z" fill="url(#${patternId})"/><path d="M37 82h127v3H37z" fill="${p.side}" opacity=".35"/><path d="M91 65h20v20H91z" fill="${p.ribbon}"/><path d="M95 65h4v20h-4z" fill="${p.ribbonLight}"/></g><g class="gift-bow"><path d="M99 66C84 47 62 34 58 48c-6 17 22 22 41 18Z" fill="${p.ribbon}" stroke="${p.ribbonShade}" stroke-width="1.3"/><path d="M92 62c-12-1-25-7-25-13 9 1 18 7 25 13Z" fill="${p.ribbonShade}"/><path d="M103 65c9-21 29-35 37-22 9 16-14 25-37 22Z" fill="${p.ribbonLight}" stroke="${p.ribbonShade}" stroke-width="1.3"/><path d="M110 60c8-10 17-16 23-14-1 6-10 12-23 14Z" fill="${p.ribbonShade}" opacity=".8"/><path d="M97 64C88 78 78 89 66 93l4-12-10-4c14-1 24-8 33-16" fill="${p.ribbon}"/><path d="M106 64c11 10 19 24 22 39l7-11 11 3c-5-16-17-29-35-34" fill="${p.ribbonLight}"/><path d="m94 60 12-1 5 10-17 2z" fill="${p.ribbon}" stroke="${p.ribbonShade}" stroke-width=".8"/></g></g><g opacity=".85"><path d="m160 40 1.5 5 5 1.5-5 1.5-1.5 5-1.5-5-5-1.5 5-1.5Z" fill="#b69d65"/><path d="m35 105 1 3.5 3.5 1-3.5 1-1 3.5-1-3.5-3.5-1 3.5-1Z" fill="#9aa380"/><circle cx="48" cy="48" r="1.6" fill="#b29b68"/><circle cx="169" cy="113" r="1.3" fill="#b29b68"/></g>${wrap === 'cream' ? '<g transform="translate(137 77) rotate(-15)"><path d="M0 0 8-23" stroke="#496a46"/><path d="M3-8c-12 0-14-9-10-13 8 1 10 7 10 13Zm2-6c12 0 14-8 10-12-7 0-10 7-10 12Z" fill="#71835a"/><circle cx="0" cy="-3" r="3" fill="#a9473b"/><circle cx="5" cy="-3" r="3" fill="#b95b45"/></g>' : ''}</svg>`;
}

function render() {
  const visible = state.gifts.filter(gift => state.filter === 'all' || (state.filter === 'opened' ? gift.opened : !gift.opened));
  grid.replaceChildren(...visible.map(createCard));
  const opened = state.gifts.filter(gift => gift.opened).length;
  $('#gift-count').textContent = state.gifts.length;
  $('#all-count').textContent = state.gifts.length;
  $('#opened-count').textContent = opened;
  document.querySelectorAll('[data-filter]').forEach(button => {
    const selected = button.dataset.filter === state.filter;
    button.classList.toggle('active', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  const empty = visible.length === 0;
  $('#empty-state').hidden = !empty;
  grid.hidden = empty;
  if (empty) {
    $('#empty-title').textContent = state.filter === 'opened' ? '아직 열어본 편지가 없어요' : '모든 선물을 열어 보았어요!';
    $('#empty-description').textContent = state.filter === 'opened' ? '마음에 드는 선물 상자를 열어 첫 번째 편지를 만나 보세요.' : '열어본 편지를 다시 읽거나, 당신의 맛있는 마음을 선물해 주세요.';
    $('#empty-action').textContent = state.filter === 'opened' ? '모든 선물 보기' : '열어본 편지 보기';
  }
}

function createCard(gift) {
  const card = document.createElement('article');
  card.className = `gift-card${gift.opened ? ' opened' : ''}`;
  card.dataset.id = gift.id;
  card.dataset.wrap = gift.wrap;
  if (gift.opened) card.append(createLetterPreview(gift));
  else {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'gift-cover';
    button.setAttribute('aria-label', '크리스마스 음식 선물 열기');
    const index = state.gifts.indexOf(gift);
    button.innerHTML = `<span class="card-topline">A GIFT FOR YOU<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 2.7 6.3L22 9l-5.5 4.8 1.6 7.2-6.1-3.7L5.9 21l1.6-7.2L2 9l7.3-.7L12 2Z"/></svg></span>${giftIllustration(gift.wrap, index)}<span class="card-surprise">${coverTitles[index % coverTitles.length]}</span><span class="card-hint"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 12V6a2 2 0 0 1 4 0v5M12 9a2 2 0 0 1 4 0v3M16 11a2 2 0 0 1 4 0v5c0 4-3 6-7 6-3 0-5-2-6-4l-3-5a2 2 0 0 1 3-2l1 1Z"/></svg>눌러서 선물 열기</span>`;
    button.addEventListener('click', () => openGift(gift, card));
    card.append(button);
  }
  return card;
}

function createLetterPreview(gift) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'letter-preview';
  button.setAttribute('aria-label', `${gift.food}, ${gift.sender}의 편지 자세히 보기`);
  button.innerHTML = '<span class="preview-topline">CHRISTMAS POST<span class="mini-stamp" aria-hidden="true">✳</span></span><span class="preview-to">To. 크리스마스를 기다리는 당신</span><span class="preview-intro">올 크리스마스엔 함께 먹어요.</span><span class="preview-food"></span><hr class="preview-rule" /><span class="preview-from"><span></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/></svg></span><span class="preview-wish handwriting">Have a delicious Christmas.</span>';
  button.querySelector('.preview-food').textContent = gift.food;
  button.querySelector('.preview-from span').textContent = `From. ${gift.sender}`;
  button.addEventListener('click', () => showLetter(gift));
  return button;
}

function burst(card) {
  if (reduceMotion.matches) return;
  const container = document.createElement('div');
  container.className = 'burst';
  container.setAttribute('aria-hidden', 'true');
  const colors = ['#ad4940', '#b89a5b', '#5c7d55', '#d8c49a', '#c18770'];
  for (let i = 0; i < 22; i++) {
    const piece = document.createElement('span');
    const angle = (i / 22) * Math.PI * 2;
    const distance = 65 + Math.random() * 65;
    piece.className = `confetti${i % 4 === 0 ? ' star' : ''}`;
    if (i % 4 === 0) piece.textContent = '✦';
    piece.style.setProperty('--x', `${Math.cos(angle) * distance}px`);
    piece.style.setProperty('--y', `${Math.sin(angle) * distance - 25}px`);
    piece.style.setProperty('--rotation', `${Math.random() * 540 - 270}deg`);
    piece.style.setProperty('--confetti-color', colors[i % colors.length]);
    container.append(piece);
  }
  card.append(container);
  setTimeout(() => container.remove(), 950);
}

function openGift(gift, card) {
  if (gift.opened || card.classList.contains('opening')) return;
  const hadFocus = card.contains(document.activeElement);
  card.classList.add('opening');
  burst(card);
  setTimeout(() => {
    gift.opened = true;
    if (!card.isConnected) {
      render();
      $('#announcement').textContent = `${gift.sender}의 선물이 열렸어요. 추천 음식은 ${gift.food}입니다.`;
      return;
    }
    const preview = createLetterPreview(gift);
    preview.classList.add('letter-reveal');
    card.querySelector('.gift-cover')?.remove();
    card.prepend(preview);
    card.classList.remove('opening');
    card.classList.add('opened');
    $('#opened-count').textContent = state.gifts.filter(item => item.opened).length;
    $('#announcement').textContent = `${gift.sender}의 선물이 열렸어요. 추천 음식은 ${gift.food}입니다.`;
    if (hadFocus) preview.focus({ preventScroll: true });
    if (state.filter === 'unopened') {
      // 필터와 표시 항목을 일치시키되, 편지를 읽을 기회는 보장합니다.
      showLetter(gift);
    }
  }, reduceMotion.matches ? 0 : 360);
}

function showLetter(gift) {
  letterReturnId = gift.id;
  $('#letter-title').textContent = gift.food;
  $('#letter-sender').textContent = `From. ${gift.sender}`;
  $('#letter-date').textContent = gift.date;
  if (!letterDialog.open) letterDialog.showModal();
  lockScroll();
}

function closeLetter() { letterDialog.close(); }
letterDialog.addEventListener('close', () => {
  if (state.filter === 'unopened') render();
  unlockScroll();
  const card = [...grid.children].find(item => item.dataset.id === letterReturnId);
  (card?.querySelector('button') || document.querySelector(`[data-filter="${state.filter}"]`))?.focus({ preventScroll: true });
});

function lockScroll() { document.body.style.overflow = 'hidden'; }
function unlockScroll() { if (!composeDialog.open && !letterDialog.open) document.body.style.overflow = ''; }
function openCompose() {
  composeReturnFocus = document.activeElement;
  if (letterDialog.open) letterDialog.close();
  form.reset();
  $('#sender-name').disabled = false;
  $('#sender-name').placeholder = '이름 또는 별명';
  $('#food-count').textContent = '0';
  $('#food-error').hidden = true;
  $('#food-name').removeAttribute('aria-invalid');
  composeDialog.showModal();
  lockScroll();
}

function showToast(message) {
  clearTimeout(toastTimer);
  $('#toast-message').textContent = message;
  $('#toast').classList.add('visible');
  toastTimer = setTimeout(() => $('#toast').classList.remove('visible'), 4200);
}

document.querySelectorAll('[data-compose]').forEach(button => button.addEventListener('click', openCompose));
$('#reply-compose').addEventListener('click', openCompose);
$('#close-compose').addEventListener('click', () => composeDialog.close());
composeDialog.addEventListener('close', () => { unlockScroll(); if (composeReturnFocus?.isConnected && !composeReturnFocus.closest('dialog')) composeReturnFocus.focus({ preventScroll: true }); });
$('#close-letter').addEventListener('click', closeLetter);
$('#letter-done').addEventListener('click', closeLetter);
for (const dialog of [composeDialog, letterDialog]) {
  let pointerStartedOnBackdrop = false;
  dialog.addEventListener('pointerdown', event => {
    const rect = dialog.getBoundingClientRect();
    pointerStartedOnBackdrop = event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
  });
  dialog.addEventListener('click', event => {
    const rect = dialog.getBoundingClientRect();
    const onBackdrop = event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
    if (pointerStartedOnBackdrop && onBackdrop) dialog.close();
    pointerStartedOnBackdrop = false;
  });
}

$('#anonymous').addEventListener('change', event => {
  $('#sender-name').disabled = event.target.checked;
  $('#sender-name').placeholder = event.target.checked ? '익명의 산타' : '이름 또는 별명';
});
$('#food-name').addEventListener('input', event => {
  $('#food-count').textContent = event.target.value.length;
  if (event.target.value.trim()) {
    $('#food-error').hidden = true;
    event.target.removeAttribute('aria-invalid');
  }
});
form.addEventListener('submit', event => {
  event.preventDefault();
  const food = $('#food-name').value.trim();
  if (!food) {
    $('#food-error').hidden = false;
    $('#food-name').setAttribute('aria-invalid', 'true');
    $('#food-name').focus();
    return;
  }
  const sender = $('#anonymous').checked ? '익명의 산타' : ($('#sender-name').value.trim() || '익명의 산타');
  const gift = {
    id: `gift-${crypto.randomUUID()}`,
    food, sender,
    wrap: new FormData(form).get('wrap'),
    date: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date()).replaceAll('-', '.'),
    opened: false,
  };
  state.gifts.unshift(gift);
  state.filter = 'all';
  render();
  composeDialog.close();
  const card = grid.firstElementChild;
  card.classList.add('new-gift');
  $('#gifts').scrollIntoView({ behavior: reduceMotion.matches ? 'instant' : 'smooth', block: 'start' });
  card.querySelector('button').focus({ preventScroll: true });
  showToast('맛있는 마음을 포장했어요. 새 선물이 도착했습니다!');
});

document.querySelectorAll('[data-filter]').forEach(button => button.addEventListener('click', () => {
  state.filter = button.dataset.filter;
  render();
}));
$('#empty-action').addEventListener('click', () => {
  state.filter = state.filter === 'opened' ? 'all' : 'opened';
  render();
  document.querySelector(`[data-filter="${state.filter}"]`).focus({ preventScroll: true });
});
$('#shuffle').addEventListener('click', () => {
  const before = state.gifts.map(gift => gift.id).join();
  for (let i = state.gifts.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [state.gifts[i], state.gifts[j]] = [state.gifts[j], state.gifts[i]];
  }
  if (state.gifts.map(gift => gift.id).join() === before && state.gifts.length > 1) state.gifts.push(state.gifts.shift());
  render();
  $('#shuffle').classList.remove('shuffling');
  void $('#shuffle').offsetWidth;
  $('#shuffle').classList.add('shuffling');
  showToast('선물을 살짝 섞었어요. 새로운 설렘을 찾아보세요.');
});

render();
