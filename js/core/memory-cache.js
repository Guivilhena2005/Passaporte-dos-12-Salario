// Cache exclusivo da sessão em memória. Nunca grava dados financeiros no navegador.
export function createMemoryCache(fetcher, { maxAge = 60_000 } = {}) {
  const entries = new Map(), flights = new Map(), generations = new Map();
  let epoch = 0;
  let writing = 0, revision = 0;
  const generation = key => generations.get(key) || 0;
  const invalidate = key => {
    entries.delete(key); flights.delete(key);
    generations.set(key, generation(key) + 1);
  };
  function clear() {
    epoch++; revision++; entries.clear(); flights.clear(); generations.clear();
  }
  async function read(key, { fresh = false } = {}) {
    const entry = entries.get(key);
    if (!fresh && entry && Date.now() - entry.at < maxAge) return structuredClone(entry.value);
    let flight = flights.get(key);
    if (!flight) {
      const start = epoch, version = generation(key);
      flight = Promise.resolve().then(() => fetcher(key)).then(value => {
        if (epoch === start && generation(key) === version)
          entries.set(key, {value: structuredClone(value), at: Date.now()});
        return value;
      }).finally(() => { if (flights.get(key) === flight) flights.delete(key); });
      flights.set(key, flight);
    }
    return structuredClone(await flight);
  }
  async function refresh(key, {force = false} = {}) {
    const old = entries.get(key);
    if (!force && old && Date.now()-old.at < 5000) return false;
    const value = await read(key, {fresh: true});
    return !!old && JSON.stringify(old.value) !== JSON.stringify(value);
  }
  async function write(key, fn) {
    writing++; revision++; invalidate(key);
    try { return await fn(); }
    finally { invalidate(key); revision++; writing--; }
  }
  return { read, refresh, write, clear, invalidate, get pending() { return writing; }, get revision() {return revision;} };
}
