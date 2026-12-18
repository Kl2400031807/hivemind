// In-memory stand-in for Hindsight Cloud, for automated tests only.
export function fakeHindsight() {
  const banks = new Map();
  const calls = [];
  const texts = (bank) => [...(banks.get(bank)?.values() || [])];
  return {
    banks,
    calls,
    async createBank(bank, options) {
      calls.push(['createBank', bank, options]);
      if (!banks.has(bank)) banks.set(bank, new Map());
    },
    async retainBatch(bank, items) {
      calls.push(['retainBatch', bank, items]);
      for (const item of items) banks.get(bank).set(item.document_id, item.content);
    },
    async deleteBank(bank) {
      calls.push(['deleteBank', bank]);
      banks.delete(bank);
    },
    async recall(bank, query) {
      calls.push(['recall', bank, query]);
      return {
        results: texts(bank).map((text, i) => ({ id: `memory-${i}`, text, type: 'world' })),
      };
    },
    async reflect(bank, query, options) {
      calls.push(['reflect', bank, query, options]);
      const text = texts(bank).join('\n');
      if (!options.responseSchema) return { text };
      const preferences = JSON.parse(
        banks.get(bank).get('preparation-preferences').split('preferences): ')[1],
      );
      return {
        text,
        structured_output: {
          summary: `Remembered context for ${bank}.`,
          talkingPoints: ['Discuss the revised pilot scope.'],
          questions: ['What should we decide today?'],
          watchouts: ['Pilot data must stay in India.'],
          approach: preferences.instructions || 'A practical, focused agenda.',
        },
      };
    },
  };
}
