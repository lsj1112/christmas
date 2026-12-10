import { supabaseConfig } from './storage-config.js';

const WRAPS = new Set(['red', 'green', 'gold']);
const GIFT_ID = /^gift-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SERVER_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const PAGE_SIZE = 500;

export class GiftStorageError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'GiftStorageError';
    this.code = code;
  }
}

function publicKey(key) {
  if (typeof key !== 'string') return false;
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return true;
  try {
    const parts = key.split('.');
    return parts.length === 3 && JSON.parse(atob(parts[1].replaceAll('-', '+').replaceAll('_', '/'))).role === 'anon';
  } catch { return false; }
}

function connectionSettings(config) {
  let url;
  try { url = new URL(config?.url); } catch { /* Report missing configuration below. */ }
  if (!url || url.protocol !== 'https:' || !/^[a-z0-9-]+\.supabase\.co$/i.test(url.hostname)
    || url.port || url.username || url.password || url.pathname !== '/' || url.search || url.hash
    || !publicKey(config?.publishableKey)) {
    throw new GiftStorageError('not-configured', '공유 저장소 연결이 아직 준비되지 않았어요.');
  }
  return { url: url.origin, publishableKey: config.publishableKey };
}

export function validateGiftDraft(draft) {
  const food = typeof draft?.food === 'string' ? draft.food.trim() : '';
  const sender = typeof draft?.sender === 'string' ? draft.sender.trim() : '';
  if (!GIFT_ID.test(draft?.id || '')) throw new GiftStorageError('invalid-id', '선물 번호를 확인해 주세요.');
  if (!food || food.length > 40) throw new GiftStorageError('invalid-food', '음식 이름은 1~40자로 적어 주세요.');
  if (!sender || sender.length > 20) throw new GiftStorageError('invalid-sender', '이름은 1~20자로 적어 주세요.');
  if (!WRAPS.has(draft.wrap)) throw new GiftStorageError('invalid-wrap', '선물 포장을 선택해 주세요.');
  return { id: draft.id, food, sender, wrap: draft.wrap };
}

export function giftFromRow(row) {
  if (!row || !SERVER_DATE.test(row.created_at)) return null;
  const createdAt = Date.parse(row.created_at);
  if (!Number.isFinite(createdAt)) return null;
  try {
    const draft = validateGiftDraft(row);
    return {
      ...draft,
      createdAt,
      date: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date(createdAt)).replaceAll('-', '.'),
    };
  } catch { return null; }
}

export function createGiftStore({
  config = supabaseConfig,
  fetchImpl = (...args) => globalThis.fetch(...args),
  timeoutMs = 25000,
  pollIntervalMs = 15000,
  eventTarget = globalThis,
  documentTarget = globalThis.document,
} = {}) {
  let stopListening;
  let refreshFeed;

  async function request(path, { method = 'GET', body, signal } = {}) {
    const settings = connectionSettings(config);
    const controller = new AbortController();
    const cancel = () => controller.abort(signal.reason);
    if (signal?.aborted) cancel();
    else signal?.addEventListener('abort', cancel, { once: true });
    let abortListener;
    const aborted = new Promise((_, reject) => {
      abortListener = () => reject(controller.signal.reason);
      if (controller.signal.aborted) abortListener();
      else controller.signal.addEventListener('abort', abortListener, { once: true });
    });
    const timer = setTimeout(() => controller.abort(new GiftStorageError('deadline-exceeded', '저장소 응답을 기다리는 시간이 길어지고 있어요.')), timeoutMs);
    try {
      return await Promise.race([
        aborted,
        (async () => {
          const response = await fetchImpl(settings.url + '/rest/v1/' + path, {
            method,
            headers: { apikey: settings.publishableKey, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
            ...(body ? { body: JSON.stringify(body) } : {}),
            signal: controller.signal,
            cache: 'no-store',
          });
          let data;
          try { data = await response.json(); }
          catch { throw new GiftStorageError('invalid-response', '저장소 응답을 확인하지 못했어요.'); }
          if (!response.ok) throw new GiftStorageError(data?.code || `http-${response.status}`, '선물 저장소 요청을 완료하지 못했어요.');
          return data;
        })(),
      ]);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      controller.signal.removeEventListener('abort', abortListener);
    }
  }

  async function listGifts(signal) {
    const gifts = new Map();
    let cursor;
    while (true) {
      const params = new URLSearchParams({ select: 'id,food,sender,wrap,created_at', order: 'created_at.desc,id.desc', limit: String(PAGE_SIZE) });
      if (cursor) params.set('or', `(created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id}))`);
      const rows = await request('gifts?' + params, { signal });
      if (!Array.isArray(rows)) throw new GiftStorageError('invalid-response', '선물 목록을 확인하지 못했어요.');
      for (const row of rows) {
        const gift = giftFromRow(row);
        if (!gift || gifts.has(gift.id)) throw new GiftStorageError('invalid-response', '선물 목록을 확인하지 못했어요.');
        gifts.set(gift.id, gift);
      }
      if (rows.length < PAGE_SIZE) return [...gifts.values()];
      cursor = rows.at(-1);
    }
  }

  function subscribe(onGifts, onError) {
    connectionSettings(config);
    stopListening?.();
    let disposed = false;
    let timer;
    let controller;
    let pending;
    let requestVersion = 0;
    let fingerprint;
    let failed = false;

    const refresh = ({ restart = false } = {}) => {
      if (disposed || (documentTarget?.hidden && fingerprint !== undefined)) return;
      if (pending && !restart) return pending;
      clearTimeout(timer);
      controller?.abort();
      controller = new AbortController();
      const version = ++requestVersion;
      pending = listGifts(controller.signal).then(gifts => {
        if (disposed || version !== requestVersion) return;
        const nextFingerprint = JSON.stringify(gifts);
        if (fingerprint !== nextFingerprint || failed) onGifts(gifts, { fromCache: false });
        fingerprint = nextFingerprint;
        failed = false;
      }).catch(error => {
        if (disposed || version !== requestVersion) return;
        failed = true;
        onError(error);
      }).finally(() => {
        if (disposed || version !== requestVersion) return;
        pending = undefined;
        timer = setTimeout(refresh, pollIntervalMs);
      });
      return pending;
    };
    const refreshOnReturn = () => { void refresh(); };
    const refreshAfterSave = () => { void refresh({ restart: true }); };
    const dispose = () => {
      disposed = true;
      clearTimeout(timer);
      controller?.abort();
      eventTarget?.removeEventListener?.('focus', refreshOnReturn);
      documentTarget?.removeEventListener?.('visibilitychange', refreshOnReturn);
      if (refreshFeed === refreshAfterSave) refreshFeed = undefined;
      if (stopListening === dispose) stopListening = undefined;
    };
    eventTarget?.addEventListener?.('focus', refreshOnReturn);
    documentTarget?.addEventListener?.('visibilitychange', refreshOnReturn);
    stopListening = dispose;
    refreshFeed = refreshAfterSave;
    void refresh();
    return dispose;
  }

  async function saveGift(input) {
    const draft = validateGiftDraft(input);
    const rows = await request('rpc/submit_gift', { method: 'POST', body: { p_id: draft.id, p_food: draft.food, p_sender: draft.sender, p_wrap: draft.wrap } });
    const gift = Array.isArray(rows) && rows.length === 1 ? giftFromRow(rows[0]) : null;
    if (!gift || gift.id !== draft.id || gift.food !== draft.food || gift.sender !== draft.sender || gift.wrap !== draft.wrap) {
      throw new GiftStorageError('invalid-response', '저장된 선물을 확인하지 못했어요.');
    }
    refreshFeed?.();
    return gift;
  }

  return { connect: async () => connectionSettings(config), subscribe, saveGift };
}
