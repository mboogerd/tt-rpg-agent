// Saved games. Each game is one world document, with its exchanges and the last few earlier worlds below it.
const UNDO = 10;
const pad = (n) => String(n).padStart(5, "0");
const clean = (x) => JSON.parse(JSON.stringify(x));

export async function openStore() {
  const [db, user] = await Promise.all([window.claude?.use("db"), window.claude?.use("user")]);
  const uid = user && (await user.id());
  return db && uid ? games(onDb(db, `data/users/${uid}`)) : { ...games(onLocal()), local: true };
}

function onDb(db, base) {
  return {
    get: async (path) => { const s = await db.doc(`${base}/${path}`).get(); return s.exists ? clean(s.data()) : null; },
    set: (path, data) => db.doc(`${base}/${path}`).set(clean(data)),
    del: (path) => db.doc(`${base}/${path}`).delete(),
    list: async (path) => (await db.collection(path ? `${base}/${path}` : base).limit(1000).get()).docs.map((d) => ({ id: d.id, ...clean(d.data()) })),
  };
}

function onLocal() {
  const key = (p) => `seed-to-story/${p}`;
  return {
    get: async (p) => JSON.parse(localStorage.getItem(key(p))),
    set: async (p, d) => localStorage.setItem(key(p), JSON.stringify(d)),
    del: async (p) => localStorage.removeItem(key(p)),
    list: async (p) => Object.keys(localStorage).filter((k) => k.startsWith(key(p ? `${p}/` : "")) && !k.slice(key(p ? `${p}/` : "").length).includes("/")).sort()
      .map((k) => ({ id: k.split("/").pop(), ...JSON.parse(localStorage.getItem(k)) })),
  };
}

function games(kv) {
  const save = (id, world) => kv.set(id, { title: world.title, beat: world.beat, ended: !!world.ended, updated: Date.now(), world });
  return {
    list: async () => (await kv.list("")).filter((g) => g.world).sort((a, b) => b.updated - a.updated),
    load: async (id) => {
      const game = await kv.get(id);
      if (!game) return null;
      const beats = (await kv.list(`${id}/beats`)).filter((b) => b.n <= game.world.beat).sort((a, b) => a.n - b.n);
      return { world: game.world, beats };
    },
    save,
    async saveBeat(id, before, world, beat) {
      await kv.set(`${id}/beats/${pad(beat.n)}`, beat);
      await kv.set(`${id}/undo/${pad(beat.n)}`, { world: before });
      await save(id, world);
      if (beat.n > UNDO) await kv.del(`${id}/undo/${pad(beat.n - UNDO)}`);
    },
    updateBeat: (id, beat) => kv.set(`${id}/beats/${pad(beat.n)}`, beat),
    async undo(id, n) {
      const old = await kv.get(`${id}/undo/${pad(n)}`);
      if (!old) return null;
      await save(id, old.world);
      await kv.del(`${id}/beats/${pad(n)}`);
      await kv.del(`${id}/undo/${pad(n)}`);
      return old.world;
    },
    async remove(id) {
      for (const part of ["beats", "undo"]) for (const d of await kv.list(`${id}/${part}`)) await kv.del(`${id}/${part}/${d.id}`);
      await kv.del(id);
    },
  };
}
