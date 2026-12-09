import { firebaseConfig } from './firebase-config.js';
import { getApps, initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import { collection, doc, getDocFromServer, getFirestore, onSnapshot, orderBy, query, runTransaction, serverTimestamp } from 'firebase/firestore';

const WRAPS = new Set(['red', 'green', 'gold']);

export class GiftStorageError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'GiftStorageError';
    this.code = code;
  }
}

async function loadFirebaseSdk() {
  return { getApps, initializeApp, getAuth, signInAnonymously, collection, doc, getDocFromServer, getFirestore, onSnapshot, orderBy, query, runTransaction, serverTimestamp };
}

function withTimeout(promise, milliseconds) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new GiftStorageError('deadline-exceeded', '저장소 응답을 기다리는 시간이 길어지고 있어요.')), milliseconds);
    }),
  ]).finally(() => clearTimeout(timer));
}

export function validateGiftDraft(draft) {
  const food = typeof draft?.food === 'string' ? draft.food.trim() : '';
  const sender = typeof draft?.sender === 'string' ? draft.sender.trim() : '';
  if (!/^gift-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(draft?.id || '')) throw new GiftStorageError('invalid-id', '선물 번호를 확인해 주세요.');
  if (!food || food.length > 40) throw new GiftStorageError('invalid-food', '음식 이름은 1~40자로 적어 주세요.');
  if (!sender || sender.length > 20) throw new GiftStorageError('invalid-sender', '이름은 1~20자로 적어 주세요.');
  if (!WRAPS.has(draft.wrap)) throw new GiftStorageError('invalid-wrap', '선물 포장을 선택해 주세요.');
  return { id: draft.id, food, sender, wrap: draft.wrap };
}

export function giftFromSnapshot(snapshot) {
  if (!snapshot.exists() || snapshot.metadata?.hasPendingWrites) return null;
  const data = snapshot.data();
  const createdAt = data.createdAt?.toMillis?.();
  if (!Number.isFinite(createdAt) || typeof data.food !== 'string' || typeof data.sender !== 'string' || !WRAPS.has(data.wrap)) return null;
  return {
    id: snapshot.id,
    food: data.food,
    sender: data.sender,
    wrap: data.wrap,
    createdAt,
    date: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date(createdAt)).replaceAll('-', '.'),
  };
}

export function createGiftStore({ config = firebaseConfig, sdkLoader = loadFirebaseSdk, timeoutMs = 25000 } = {}) {
  let connectionPromise;
  let stopListening;
  let listenerVersion = 0;

  async function connect() {
    if (!config || !['apiKey', 'projectId', 'appId'].every(key => typeof config[key] === 'string' && config[key].trim())) {
      throw new GiftStorageError('not-configured', '공유 저장소 연결이 아직 준비되지 않았어요.');
    }
    if (!connectionPromise) {
      connectionPromise = (async () => {
        const sdk = await sdkLoader();
        const appName = `christmas-table-${config.projectId}`;
        const app = sdk.getApps().find(item => item.name === appName) || sdk.initializeApp(config, appName);
        const auth = sdk.getAuth(app);
        await auth.authStateReady();
        if (!auth.currentUser) await sdk.signInAnonymously(auth);
        return { sdk, auth, db: sdk.getFirestore(app) };
      })().catch(error => {
        connectionPromise = undefined;
        throw error;
      });
    }
    return withTimeout(connectionPromise, timeoutMs);
  }

  async function subscribe(onGifts, onError) {
    const version = ++listenerVersion;
    stopListening?.();
    const { sdk, db } = await connect();
    if (version !== listenerVersion) return () => {};
    let disposed = false;
    const stop = sdk.onSnapshot(
      sdk.query(sdk.collection(db, 'gifts'), sdk.orderBy('createdAt', 'desc')),
      { includeMetadataChanges: true },
      snapshot => {
        if (disposed || version !== listenerVersion) return;
        const gifts = snapshot.docs.map(giftFromSnapshot).filter(Boolean);
        onGifts(gifts, { fromCache: snapshot.metadata.fromCache });
      },
      error => {
        if (!disposed && version === listenerVersion) onError(error);
      },
    );
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      stop();
    };
    stopListening = dispose;
    return () => {
      dispose();
      if (version === listenerVersion) {
        listenerVersion++;
        stopListening = undefined;
      }
    };
  }

  async function saveGift(input) {
    const draft = validateGiftDraft(input);
    const { sdk, auth, db } = await connect();
    const reference = sdk.doc(db, 'gifts', draft.id);
    return withTimeout((async () => {
      await sdk.runTransaction(db, async transaction => {
        const existing = await transaction.get(reference);
        if (existing.exists()) {
          const data = existing.data();
          if (data.food !== draft.food || data.sender !== draft.sender || data.wrap !== draft.wrap) {
            throw new GiftStorageError('id-conflict', '같은 번호의 다른 선물이 있어요.');
          }
          return;
        }
        transaction.set(reference, {
          food: draft.food,
          sender: draft.sender,
          wrap: draft.wrap,
          authorId: auth.currentUser.uid,
          createdAt: sdk.serverTimestamp(),
        });
      });
      const gift = giftFromSnapshot(await sdk.getDocFromServer(reference));
      if (!gift) throw new GiftStorageError('invalid-response', '저장된 선물을 확인하지 못했어요.');
      return gift;
    })(), timeoutMs);
  }

  return { connect, subscribe, saveGift };
}
