export function createOpenedHistory({ storage = () => globalThis.localStorage, key = 'christmas-table-opened:v1' } = {}) {
  let ids = new Set();
  try {
    const saved = JSON.parse(storage()?.getItem(key) || '[]');
    if (Array.isArray(saved)) ids = new Set(saved.filter(id => typeof id === 'string' && id.length <= 80));
  } catch { /* Private browsing can still remember opened gifts for this visit. */ }
  return {
    has: id => ids.has(id),
    remember(gifts) {
      for (const gift of gifts) ids.add(gift.id);
      try { storage()?.setItem(key, JSON.stringify([...ids])); } catch { /* Keep the in-memory history. */ }
    },
  };
}

export function mergeGiftRecords(records, previous, history) {
  const known = new Map(previous.map(gift => [gift.id, gift]));
  return records.map(record => {
    const existing = known.get(record.id);
    if (!existing) return { ...record, opened: history.has(record.id) };
    const opened = existing.opened || history.has(record.id);
    Object.assign(existing, record, { opened });
    return existing;
  });
}

export function upsertSavedGift(records, saved, history) {
  const existing = records.find(gift => gift.id === saved.id);
  if (existing) {
    const opened = existing.opened || history.has(saved.id);
    Object.assign(existing, saved, { opened });
  } else {
    records.push({ ...saved, opened: history.has(saved.id) });
  }
  return records.sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
}
