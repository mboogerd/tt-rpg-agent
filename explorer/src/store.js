// Saved worlds. A world's types, relations and qualities are one document; every note is a markdown file of its own.
import { isOld } from "./convert.js";
import { fromFiles, toFile } from "./files.js";

const clean = (x) => JSON.parse(JSON.stringify(x));

export async function openStore() {
  const [db, user] = await Promise.all([globalThis.claude?.use("db"), globalThis.claude?.use("user")]);
  const uid = user && (await user.id());
  return db && uid ? worlds(onDb(db, `data/users/${uid}`)) : { ...worlds(onLocal()), local: true };
}

function onDb(db, base) {
  const all = (path) => db.collection(path ? `${base}/${path}` : base);
  return {
    get: async (path) => { const s = await db.doc(`${base}/${path}`).get(); return s.exists ? clean(s.data()) : null; },
    set: (path, data) => db.doc(`${base}/${path}`).set(clean(data)),
    del: (path) => db.doc(`${base}/${path}`).delete(),
    list: async (path) => (await all(path).limit(1000).get()).docs.map((d) => ({ id: d.id, ...clean(d.data()) })),
  };
}

function onLocal() {
  const root = "explorer/";
  return {
    get: async (p) => JSON.parse(localStorage.getItem(root + p)),
    set: async (p, d) => localStorage.setItem(root + p, JSON.stringify(d)),
    del: async (p) => localStorage.removeItem(root + p),
    list: async (p) => {
      const at = root + (p ? `${p}/` : "");
      return Object.keys(localStorage).filter((k) => k.startsWith(at) && !k.slice(at.length).includes("/"))
        .map((k) => ({ id: k.slice(at.length), ...JSON.parse(localStorage.getItem(k)) }));
    },
  };
}

function worlds(files) {
  return {
    list: async () => (await files.list("")).filter((w) => w.types).sort((a, b) => b.updated - a.updated),
    async load(id) {
      const w = await files.get(id);
      if (!w || isOld(w)) return null;
      const { count, updated, ...world } = w;
      return fromFiles(world, await files.list(`${id}/notes`));
    },
    // A world from before the present model, as it was saved.
    old: async (id) => [await files.get(id), await files.list(`${id}/notes`)],
    // Writes only the notes that differ from what was last saved.
    async save(id, world, saved = new Map()) {
      const { notes, ...rest } = world;
      const now = filesOf(world);
      for (const [n, file] of now) if (saved.get(n) !== file) await files.set(`${id}/notes/${n}`, { file });
      for (const n of saved.keys()) if (!now.has(n)) await files.del(`${id}/notes/${n}`);
      await files.set(id, { ...rest, count: notes.length, updated: Date.now() });
      return now;
    },
    async remove(id) {
      for (const n of await files.list(`${id}/notes`)) await files.del(`${id}/notes/${n.id}`);
      await files.del(id);
    },
  };
}
export const filesOf = (world) => new Map(world.notes.map((n) => [n.id, toFile(world, n)]));
