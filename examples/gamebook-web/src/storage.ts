import { z } from "zod";
import { limits } from "./protocol";

// One object store: "active" holds the session record, "work" the pack and content packs it
// runs on, "r1-backup" the R1 record a migration replaced.
const r1Schema = z.object({
  version: z.literal(1), revision: z.uuid(), source: z.string().max(limits.r1Save),
  save: z.string().max(limits.r1Save), saved_at: z.iso.datetime(),
}).strict();
const activeSchema = z.object({
  version: z.literal(2), revision: z.uuid(), artifact_id: z.string(), session: z.string().max(limits.save), saved_at: z.iso.datetime(),
}).strict();
const kernelSchema = z.object({
  version: z.literal(3), revision: z.uuid(), artifact_id: z.string(),
  execution: z.string().regex(/^execution:[0-9a-f]{32}$/), database: z.string(), saved_at: z.iso.datetime(),
}).strict().refine(value => value.database === `narrata-nodes-${value.execution}`, "kernel database does not match its execution");
const workSchema = z.object({
  version: z.literal(2), artifact_id: z.string(), pack: z.instanceof(Uint8Array).refine(value => value.byteLength <= limits.pack),
  content: z.array(z.string().max(limits.content)).min(1).max(8),
}).strict();
const anyActive = z.union([activeSchema, r1Schema, kernelSchema]);
export type R1Record = z.infer<typeof r1Schema>;
export type ActiveRecord = z.infer<typeof activeSchema>;
export type WorkRecord = z.infer<typeof workSchema>;
export type KernelRecord = z.infer<typeof kernelSchema>;
export type Stored = { kind: "kernel"; active: KernelRecord; work: WorkRecord } | { kind: "r2"; active: ActiveRecord; work: WorkRecord } | { kind: "r1"; record: R1Record };

/** The clock is descriptive metadata. Updating it must not change the work-selection CAS
 * revision or replace a pointer another tab published for another execution. */
export async function confirmedAt(execution: string, time: string): Promise<void> {
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("session", "readwrite"); const store = tx.objectStore("session");
    const current = store.get("active");
    current.onsuccess = () => {
      const record = kernelSchema.safeParse(current.result);
      if (record.success && record.data.execution === execution && record.data.saved_at < time)
        store.put({ ...record.data, saved_at: time }, "active");
    };
    tx.oncomplete = () => resolve(); tx.onabort = () => reject(tx.error); tx.onerror = () => reject(tx.error);
  });
}

let database: Promise<IDBDatabase> | undefined;
function open(): Promise<IDBDatabase> {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open("narrata-gamebook", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("session");
    request.onerror = () => reject(request.error ?? new Error("Unable to open device storage"));
    request.onblocked = () => reject(new Error("Close other story tabs and try again"));
    request.onsuccess = () => { request.result.onversionchange = () => request.result.close(); resolve(request.result); };
  });
  return database;
}

export async function readStored(): Promise<Stored | null> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const store = db.transaction("session", "readonly").objectStore("session");
    const active = store.get("active");
    const work = store.get("work");
    const corrupt = () => reject(new Error("The local save is corrupt. The original record is preserved"));
    active.onerror = () => reject(active.error ?? new Error("Unable to read the local save"));
    work.onerror = () => reject(work.error ?? new Error("Unable to read the local save"));
    work.onsuccess = () => {
      const value: unknown = active.result;
      if (value === undefined) { resolve(null); return; }
      const record = anyActive.safeParse(value);
      if (!record.success) { corrupt(); return; }
      if (record.data.version === 1) { resolve({ kind: "r1", record: record.data }); return; }
      const stored = workSchema.safeParse(work.result);
      if (!stored.success || stored.data.artifact_id !== record.data.artifact_id) { corrupt(); return; }
      if (record.data.version === 3) resolve({ kind: "kernel", active: record.data, work: stored.data });
      else resolve({ kind: "r2", active: record.data, work: stored.data });
    };
  });
}

/** Replaces the active record if it is still at `expectedRevision`, together with the work it
 * runs on and the R1 record it replaces, when given. A kept R1 backup is never overwritten. */
export async function persist(record: KernelRecord, expectedRevision: string | null, extra: { work?: WorkRecord; backup?: R1Record | ActiveRecord } = {}): Promise<void> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("session", "readwrite");
    const store = tx.objectStore("session");
    let failure: Error | null = null;
    const current = store.get("active");
    current.onsuccess = () => {
      const value: unknown = current.result;
      const parsed = value === undefined ? null : anyActive.safeParse(value);
      if (parsed && !parsed.success) { failure = new Error("The local save is corrupt. The original record is preserved"); tx.abort(); return; }
      const revision = parsed?.success ? parsed.data.revision : null;
      if (revision !== expectedRevision) { failure = new Error("Another page updated this journey. Reload saved progress to continue."); tx.abort(); return; }
      store.put(record, "active");
      if (extra.work) store.put(extra.work, "work");
      const backup = extra.backup;
      if (backup) {
        const key = backup.version === 1 ? "r1-backup" : "r2-backup";
        const kept = store.get(key);
        kept.onsuccess = () => { if (kept.result === undefined) store.put(backup, key); };
      }
    };
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(failure ?? tx.error ?? new Error("The storage transaction was canceled before saving"));
    tx.onerror = () => reject(failure ?? tx.error ?? new Error("The device could not save this action"));
  });
}
