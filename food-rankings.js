const foodNameOrder = new Intl.Collator('ko-KR', { numeric: true, sensitivity: 'base' });

export function rankFoods(gifts) {
  const foods = new Map();
  for (const gift of gifts) {
    if (typeof gift?.food !== 'string') continue;
    const name = gift.food.normalize('NFC').trim().replace(/\s+/gu, ' ');
    if (!name) continue;
    const key = name.replace(/\s/gu, '').toLocaleLowerCase('ko-KR');
    const existing = foods.get(key);
    if (existing) {
      existing.count++;
      // Pick the same spelling even after the gifts are shuffled.
      const comparison = foodNameOrder.compare(name, existing.name);
      if (comparison < 0 || (comparison === 0 && name < existing.name)) existing.name = name;
    } else foods.set(key, { name, count: 1 });
  }
  return [...foods.values()].sort((a, b) => b.count - a.count || foodNameOrder.compare(a.name, b.name) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}
