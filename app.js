import { createGiftStore } from './gift-store.js';
import { createOpenedHistory, mergeGiftRecords, upsertSavedGift } from './gift-history.js';
import { rankFoods } from './food-rankings.js';

const state = { gifts: [], filter: 'all', openingAll: false, hasLoaded: false, loading: true, connected: false, saving: false, error: null };
const giftStore = createGiftStore();
const openedHistory = createOpenedHistory();
const $ = selector => document.querySelector(selector);
const grid = $('#gift-grid');
const composeDialog = $('#compose-dialog');
const letterDialog = $('#letter-dialog');
const form = $('#gift-form');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let toastTimer;
let letterReturnId;
let composeReturnFocus;
let pendingSubmission;
let stopListening;
let connectionAttempt = 0;
let initialLoadTimer;

function updateConnectionState() {
  const visible = state.loading || !state.connected || Boolean(state.error);
  $('#storage-status').hidden = !visible;
  $('#storage-status').classList.toggle('connection-error', Boolean(state.error));
  $('#storage-message').textContent = state.error
    ? '선물 목록에 연결하지 못했어요. 잠시 후 다시 연결해 주세요.'
    : state.loading ? '도착한 선물을 불러오고 있어요.'
      : '연결을 기다리고 있어요. 이미 불러온 선물은 계속 볼 수 있어요.';
  $('#retry-storage').hidden = state.loading || state.connected;
  $('#submit-gift').disabled = state.saving || !state.connected;
  $('#submit-gift-label').textContent = state.saving ? '선물을 저장하고 있어요…' : '포장해서 선물 보내기';
  $('#submit-gift').setAttribute('aria-busy', String(state.saving));
  $('#save-note').textContent = state.connected
    ? '보내주신 음식은 새로고침해도 사라지지 않아요.'
    : '저장소에 연결되면 선물을 보낼 수 있어요.';
  $('#retry-save-connection').hidden = state.connected || state.loading || state.saving;
  form.querySelectorAll('input').forEach(input => { input.disabled = state.saving; });
  if (!state.saving) $('#sender-name').disabled = $('#anonymous').checked;
}

async function connectStorage() {
  const attempt = ++connectionAttempt;
  stopListening?.();
  state.loading = true;
  state.connected = false;
  state.error = null;
  render();
  const failed = error => {
    if (attempt !== connectionAttempt) return;
    clearTimeout(initialLoadTimer);
    state.loading = false;
    state.connected = false;
    state.error = error;
    console.warn('Gift storage connection failed:', error?.code || 'unknown');
    render();
  };
  clearTimeout(initialLoadTimer);
  initialLoadTimer = setTimeout(() => failed({ code: 'load-timeout' }), 25000);
  try {
    const stop = await giftStore.subscribe((records, metadata) => {
      if (attempt !== connectionAttempt) return;
      if (!metadata.fromCache) {
        clearTimeout(initialLoadTimer);
        state.gifts = mergeGiftRecords(records, state.gifts, openedHistory);
        state.hasLoaded = true;
      } else if (!state.hasLoaded && records.length) {
        state.gifts = mergeGiftRecords(records, state.gifts, openedHistory);
        state.hasLoaded = true;
      }
      state.loading = !state.hasLoaded;
      state.connected = !metadata.fromCache;
      state.error = null;
      render();
    }, failed);
    if (attempt !== connectionAttempt) stop();
    else stopListening = stop;
  } catch (error) { failed(error); }
}

const palettes = {
  red: { body: '#b04a40', lid: '#bd5b4e', side: '#953b33', ribbon: '#e3d3a7', ribbonLight: '#f0e2bf', ribbonShade: '#c5b282', print: '#f8e8c8', pattern: 'dots' },
  green: { body: '#3c604a', lid: '#4b7055', side: '#2c4c38', ribbon: '#c5a66a', ribbonLight: '#d9bf88', ribbonShade: '#a78c56', print: '#b5c3a1', pattern: 'lines' },
  gold: { body: '#ceb47a', lid: '#dac58f', side: '#b79d64', ribbon: '#42634a', ribbonLight: '#5c7a57', ribbonShade: '#324f3b', print: '#f9edc8', pattern: 'stars' },
  cream: { body: '#e7ddc3', lid: '#eee5d0', side: '#d1c5a7', ribbon: '#586d4e', ribbonLight: '#7b8b63', ribbonShade: '#3d553c', print: '#b4a57f', pattern: 'dots' },
  rose: { body: '#cb9d8b', lid: '#d7ad9a', side: '#b88977', ribbon: '#99463c', ribbonLight: '#b45c4d', ribbonShade: '#7d342e', print: '#f6e9d1', pattern: 'lines' },
  sage: { body: '#8d9d80', lid: '#9cab8e', side: '#73876b', ribbon: '#dfcc9d', ribbonLight: '#ecddb7', ribbonShade: '#baa674', print: '#eff0db', pattern: 'stars' },
};
const coverTitles = ['당신을 위한 맛있는 선물', '어떤 크리스마스가 담겼을까요?', '설레는 마음을 포장했어요', '작은 상자 속, 따뜻한 한 끼'];

function getObjectParticle(value) {
  // Normalize decomposed Korean and ignore decoration after the food name.
  const pronounced = String(value ?? '').trim().normalize('NFC').replace(/[\p{P}\p{S}\p{M}\s]+$/gu, '');
  const last = Array.from(pronounced).at(-1);
  if (!last) return '를';
  const code = last.codePointAt(0);
  if (code >= 0xAC00 && code <= 0xD7A3) return (code - 0xAC00) % 28 === 0 ? '를' : '을';
  if (/[\u11A8-\u11C2ㄱ-ㅎ]/u.test(last)) return '을';
  if (/\d/u.test(last)) return '013678'.includes(last) ? '을' : '를';
  // Common Latin food endings: ham, ramen, bagel, pudding.
  return /(?:[lmn]|ng)$/i.test(pronounced) ? '을' : '를';
}

function formatFoodRecommendation(food) {
  return getObjectParticle(food) + ' 추천해요.';
}

function giftIllustration(wrap, index, namespace = 'gift') {
  const p = palettes[wrap] || palettes.red;
  const patternId = `pattern-${namespace}-${index}`;
  const shape = index % 3;
  const transform = shape === 1 ? 'translate(13 -9) scale(.87 1.08)' : shape === 2 ? 'translate(-8 20) scale(1.08 .86)' : '';
  let pattern;
  if (p.pattern === 'dots') pattern = `<pattern id="${patternId}" width="15" height="15" patternUnits="userSpaceOnUse"><circle cx="5" cy="5" r="1.3" fill="${p.print}" opacity=".6"/></pattern>`;
  else if (p.pattern === 'lines') pattern = `<pattern id="${patternId}" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(-35)"><path d="M0 0v12" stroke="${p.print}" stroke-width="1.4" opacity=".37"/></pattern>`;
  else pattern = `<pattern id="${patternId}" width="28" height="25" patternUnits="userSpaceOnUse"><path d="m10 5 1.2 4 4 1.2-4 1.2-1.2 4-1.2-4-4-1.2 4-1.2Z" fill="${p.print}" opacity=".75"/></pattern>`;
  return `<svg class="gift-illustration" viewBox="0 0 200 180" fill="none" aria-hidden="true"><defs>${pattern}</defs><ellipse cx="101" cy="164" rx="61" ry="6" fill="#a5a68a" opacity=".13"/><g transform="${transform}"><g class="gift-body"><path d="M45 79h111v78H45z" fill="${p.body}"/><path d="M45 79h111v78H45z" fill="url(#${patternId})"/><path d="M146 79h10v78h-10z" fill="${p.side}"/><path d="M45 83h111v5H45z" fill="${p.side}" opacity=".4"/><path d="M91 79h20v78H91z" fill="${p.ribbon}"/><path d="M95 79h4v78h-4z" fill="${p.ribbonLight}" opacity=".65"/></g><g class="gift-lid"><path d="M37 65h127v20H37z" fill="${p.lid}"/><path d="M37 65h127v20H37z" fill="url(#${patternId})"/><path d="M37 82h127v3H37z" fill="${p.side}" opacity=".35"/><path d="M91 65h20v20H91z" fill="${p.ribbon}"/><path d="M95 65h4v20h-4z" fill="${p.ribbonLight}"/></g><g class="gift-bow"><path d="M99 66C84 47 62 34 58 48c-6 17 22 22 41 18Z" fill="${p.ribbon}" stroke="${p.ribbonShade}" stroke-width="1.3"/><path d="M92 62c-12-1-25-7-25-13 9 1 18 7 25 13Z" fill="${p.ribbonShade}"/><path d="M103 65c9-21 29-35 37-22 9 16-14 25-37 22Z" fill="${p.ribbonLight}" stroke="${p.ribbonShade}" stroke-width="1.3"/><path d="M110 60c8-10 17-16 23-14-1 6-10 12-23 14Z" fill="${p.ribbonShade}" opacity=".8"/><path d="M97 64C88 78 78 89 66 93l4-12-10-4c14-1 24-8 33-16" fill="${p.ribbon}"/><path d="M106 64c11 10 19 24 22 39l7-11 11 3c-5-16-17-29-35-34" fill="${p.ribbonLight}"/><path d="m94 60 12-1 5 10-17 2z" fill="${p.ribbon}" stroke="${p.ribbonShade}" stroke-width=".8"/></g></g><g opacity=".85"><path d="m160 40 1.5 5 5 1.5-5 1.5-1.5 5-1.5-5-5-1.5 5-1.5Z" fill="#b69d65"/><path d="m35 105 1 3.5 3.5 1-3.5 1-1 3.5-1-3.5-3.5-1 3.5-1Z" fill="#9aa380"/><circle cx="48" cy="48" r="1.6" fill="#b29b68"/><circle cx="169" cy="113" r="1.3" fill="#b29b68"/></g>${wrap === 'cream' ? '<g transform="translate(137 77) rotate(-15)"><path d="M0 0 8-23" stroke="#496a46"/><path d="M3-8c-12 0-14-9-10-13 8 1 10 7 10 13Zm2-6c12 0 14-8 10-12-7 0-10 7-10 12Z" fill="#71835a"/><circle cx="0" cy="-3" r="3" fill="#a9473b"/><circle cx="5" cy="-3" r="3" fill="#b95b45"/></g>' : ''}</svg>`;
}

function updateWrapPreview() {
  const wrap = form.querySelector('input[name="wrap"]:checked')?.value || 'red';
  const labels = { red: '크리스마스 레드', green: '포레스트 그린', gold: '따뜻한 골드' };
  $('#wrap-preview').innerHTML = giftIllustration(wrap, 0, 'preview');
  $('#wrap-preview-name').textContent = (labels[wrap] || labels.red) + ' 포장';
}

function updateOpenAllButton() {
  const count = state.gifts.filter(gift => !gift.opened).length;
  const button = $('#open-all');
  button.disabled = state.openingAll || count === 0;
  button.setAttribute('aria-busy', String(state.openingAll));
  button.setAttribute('aria-label', count ? '선물 ' + count + '개 한 번에 열기' : '선물 한 번에 열기');
  $('#open-all-label').textContent = state.openingAll ? '선물 여는 중…' : '선물 한 번에 열기';
}

function render() {
  const visible = state.gifts.filter(gift => state.filter === 'all' || (state.filter === 'opened' ? gift.opened : !gift.opened));
  grid.replaceChildren(...visible.map(createCard));
  const opened = state.gifts.filter(gift => gift.opened).length;
  $('#gift-count').textContent = state.hasLoaded ? state.gifts.length : '…';
  $('#all-count').textContent = state.hasLoaded ? state.gifts.length : '…';
  $('#opened-count').textContent = opened;
  $('#collection-description').textContent = state.gifts.length === 0
    ? '음식을 직접 추가하면 이곳에 선물 상자가 생겨요.'
    : '어떤 음식이 담겨 있을까요? 선물 상자를 톡, 열어 보세요.';
  $('#collection-footnote').hidden = state.gifts.length === 0;
  document.querySelectorAll('[data-filter]').forEach(button => {
    const selected = button.dataset.filter === state.filter;
    button.classList.toggle('active', selected);
    button.setAttribute('aria-pressed', String(selected));
    button.disabled = state.openingAll || !state.hasLoaded;
  });
  const empty = visible.length === 0;
  $('#empty-state').hidden = !empty || !state.hasLoaded;
  grid.hidden = empty;
  $('#shuffle').hidden = visible.length < 2;
  $('#shuffle').disabled = state.openingAll;
  updateOpenAllButton();
  $('#empty-action').hidden = state.gifts.length === 0;
  updateConnectionState();
  renderRankings();
  if (empty) {
    if (state.gifts.length === 0) {
      $('#empty-title').textContent = '아직 도착한 선물이 없어요';
      $('#empty-description').textContent = '위의 ‘음식 선물하기’를 눌러 첫 번째 음식을 추가해 주세요.';
    } else {
      $('#empty-title').textContent = state.filter === 'opened' ? '아직 열어본 편지가 없어요' : '모든 선물을 열어 보았어요!';
      $('#empty-description').textContent = state.filter === 'opened' ? '마음에 드는 선물 상자를 열어 첫 번째 편지를 만나 보세요.' : '열어본 편지를 다시 읽거나, 당신의 맛있는 마음을 선물해 주세요.';
      $('#empty-action').textContent = state.filter === 'opened' ? '모든 선물 보기' : '열어본 편지 보기';
    }
  }
}

let rankingFingerprint;
const recommendationNumber = new Intl.NumberFormat('ko-KR');

function renderRankings() {
  const rankings = rankFoods(state.gifts);
  $('#food-rankings').setAttribute('aria-busy', String(state.loading));
  $('#ranking-description').textContent = !state.hasLoaded
    ? state.error ? '선물 목록에 연결되면 음식 순위를 볼 수 있어요.' : '음식별 추천을 모으고 있어요.'
    : rankings.length ? '여러분이 보내주신 맛있는 마음, 가장 많이 추천받은 메뉴예요.' : '아직 추천된 음식이 없어요. 첫 선물이 도착하면 순위가 채워져요.';
  $('#ranking-podium').hidden = !state.hasLoaded;
  $('#ranking-rest').hidden = !state.hasLoaded || rankings.length <= 3;
  $('#ranking-summary').hidden = !state.hasLoaded || !rankings.length;
  $('#ranking-footnote').hidden = !state.hasLoaded || rankings.length < 2;
  $('#ranking-summary').textContent = recommendationNumber.format(rankings.length) + '가지 음식 · ' + recommendationNumber.format(state.gifts.length) + '개의 추천';
  const fingerprint = JSON.stringify(rankings);
  if (rankingFingerprint === fingerprint) return;
  rankingFingerprint = fingerprint;

  $('#ranking-podium').replaceChildren(...Array.from({ length: 3 }, (_, index) => {
    const entry = rankings[index];
    const card = document.createElement('article');
    card.className = 'rank-card' + (entry ? '' : ' rank-card-empty');
    card.innerHTML = '<div class="rank-card-top"><span class="rank-badge"></span><span class="rank-star" aria-hidden="true">✦</span></div><h3 class="rank-food"></h3><p class="rank-count"></p>';
    card.querySelector('.rank-badge').textContent = (index + 1) + '등';
    card.querySelector('.rank-food').textContent = entry?.name || '아직 비어 있어요';
    const count = card.querySelector('.rank-count');
    if (entry) {
      const number = document.createElement('strong');
      number.textContent = recommendationNumber.format(entry.count);
      count.append('추천 ', number, '회');
    } else count.textContent = '맛있는 추천을 기다려요';
    return card;
  }));

  const scroll = $('#ranking-scroll');
  const scrollTop = scroll.scrollTop;
  $('#ranking-list').replaceChildren(...rankings.slice(3).map((entry, index) => {
    const row = document.createElement('li');
    row.className = 'ranking-row';
    row.innerHTML = '<span class="ranking-position"></span><span class="ranking-food"></span><span class="ranking-votes"></span>';
    row.querySelector('.ranking-position').textContent = (index + 4) + '등';
    row.querySelector('.ranking-food').textContent = entry.name;
    row.querySelector('.ranking-votes').textContent = recommendationNumber.format(entry.count) + '회';
    return row;
  }));
  scroll.scrollTop = scrollTop;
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
  button.innerHTML = '<span class="preview-topline">CHRISTMAS POST<span class="mini-stamp" aria-hidden="true">✳</span></span><span class="preview-to">To. 크리스마스를 기다리는 당신</span><span class="preview-message"><span class="preview-food"></span><span class="preview-intro preview-recommendation"></span></span><hr class="preview-rule" /><span class="preview-from"><span></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/></svg></span><span class="preview-wish handwriting">Have a delicious Christmas.</span>';
  button.querySelector('.preview-food').textContent = gift.food;
  button.querySelector('.preview-recommendation').textContent = formatFoodRecommendation(gift.food);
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
    if (gift.opened) return;
    gift.opened = true;
    openedHistory.remember([gift]);
    if (state.openingAll) return;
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
    updateOpenAllButton();
    $('#announcement').textContent = `${gift.sender}의 선물이 열렸어요. 추천 음식은 ${gift.food}입니다.`;
    if (hadFocus) preview.focus({ preventScroll: true });
    if (state.filter === 'unopened') {
      // 필터와 표시 항목을 일치시키되, 편지를 읽을 기회는 보장합니다.
      showLetter(gift);
    }
  }, reduceMotion.matches ? 0 : 360);
}

async function openAllGifts() {
  if (state.openingAll) return;
  const gifts = state.gifts.filter(gift => !gift.opened);
  if (gifts.length === 0) return;
  const targetIds = new Set(gifts.map(gift => gift.id));
  const restoreFocus = document.activeElement === $('#open-all');
  state.openingAll = true;
  state.filter = 'all';
  render();
  grid.setAttribute('aria-busy', 'true');
  for (const card of grid.children) {
    if (!targetIds.has(card.dataset.id)) continue;
    card.classList.add('opening');
    burst(card);
  }
  await new Promise(resolve => setTimeout(resolve, reduceMotion.matches ? 0 : 360));
  gifts.forEach(gift => { gift.opened = true; });
  openedHistory.remember(gifts);
  state.openingAll = false;
  render();
  grid.removeAttribute('aria-busy');
  for (const card of grid.children) {
    if (targetIds.has(card.dataset.id)) card.querySelector('.letter-preview')?.classList.add('letter-reveal');
  }
  const message = '선물 ' + gifts.length + '개를 한 번에 열었어요.';
  $('#announcement').textContent = message;
  showToast(message);
  if (restoreFocus && !composeDialog.open && !letterDialog.open) {
    const firstNewCard = Array.from(grid.children).find(card => targetIds.has(card.dataset.id));
    firstNewCard?.querySelector('.letter-preview')?.focus({ preventScroll: true });
  }
}

function showLetter(gift) {
  letterReturnId = gift.id;
  $('#letter-title').textContent = gift.food;
  $('#letter-recommendation').textContent = formatFoodRecommendation(gift.food);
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
  if (state.saving) {
    if (!composeDialog.open) composeDialog.showModal();
    lockScroll();
    return;
  }
  const preserveDraft = pendingSubmission && !$('#save-error').hidden;
  if (!preserveDraft) {
    form.reset();
    $('#sender-name').disabled = false;
    $('#sender-name').placeholder = '이름 또는 별명';
    $('#food-count').textContent = '0';
    $('#food-error').hidden = true;
    $('#save-error').hidden = true;
    $('#food-name').removeAttribute('aria-invalid');
  }
  updateWrapPreview();
  updateConnectionState();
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
$('#open-all').addEventListener('click', openAllGifts);
$('#retry-storage').addEventListener('click', connectStorage);
$('#retry-save-connection').addEventListener('click', connectStorage);
form.addEventListener('change', event => {
  if (event.target.name === 'wrap') updateWrapPreview();
});
$('#close-compose').addEventListener('click', () => composeDialog.close());
composeDialog.addEventListener('close', () => { unlockScroll(); if ((document.activeElement === document.body || composeDialog.contains(document.activeElement)) && composeReturnFocus?.isConnected && !composeReturnFocus.closest('dialog')) composeReturnFocus.focus({ preventScroll: true }); });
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
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (state.saving || !state.connected) return;
  const food = $('#food-name').value.trim();
  if (!food) {
    $('#food-error').hidden = false;
    $('#food-name').setAttribute('aria-invalid', 'true');
    $('#food-name').focus();
    return;
  }
  const sender = $('#anonymous').checked ? '익명의 산타' : ($('#sender-name').value.trim() || '익명의 산타');
  const wrap = new FormData(form).get('wrap');
  const signature = JSON.stringify({ food, sender, wrap });
  if (pendingSubmission?.signature !== signature) {
    pendingSubmission = { signature, id: `gift-${crypto.randomUUID()}` };
  }
  state.saving = true;
  $('#save-error').hidden = true;
  updateConnectionState();
  try {
    const saved = await giftStore.saveGift({ id: pendingSubmission.id, food, sender, wrap });
    const navigateToGift = composeDialog.open;
    state.gifts = upsertSavedGift(state.gifts, saved, openedHistory);
    if (navigateToGift) state.filter = 'all';
    pendingSubmission = undefined;
    render();
    if (composeDialog.open) composeDialog.close();
    if (navigateToGift) {
      const card = Array.from(grid.children).find(item => item.dataset.id === saved.id);
      card?.classList.add('new-gift');
      $('#gifts').scrollIntoView({ behavior: reduceMotion.matches ? 'instant' : 'smooth', block: 'start' });
      card?.querySelector('button')?.focus({ preventScroll: true });
    }
    showToast('맛있는 마음을 저장했어요. 새 선물이 도착했습니다!');
  } catch (error) {
    console.warn('Gift save failed:', error?.code || 'unknown');
    $('#save-error').textContent = '선물을 저장하지 못했어요. 입력한 내용은 그대로 두었으니 다시 시도해 주세요.';
    $('#save-error').hidden = false;
    if (!composeDialog.open) showToast('선물을 저장하지 못했어요. 작성 창에서 다시 시도해 주세요.');
  } finally {
    state.saving = false;
    updateConnectionState();
  }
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

updateWrapPreview();
render();
connectStorage();
window.addEventListener('online', () => { if (!state.connected) connectStorage(); });
