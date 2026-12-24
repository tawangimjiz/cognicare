import { isTemplateCurrent, withTimeout } from '@cognicare/shared';
import type { FaceTemplate } from '@cognicare/shared';
import { FACE_MODEL_VERSION } from './engine';

// Face data of each patient who uses this device, keyed by patientId. It never leaves this IndexedDB.
const DB_NAME = 'cognicare-face';
const STORE = 'templates';

/** A blocked database must not hold up play. */
const DB_LIMIT_MS = 5000;

function run<T>(mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return withTimeout(transact(mode, op), DB_LIMIT_MS);
}

async function transact<T>(mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'patientId' });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const r = op(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(r.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** null also when the stored one was made by another model version. */
export async function getTemplate(patientId: string): Promise<FaceTemplate | null> {
  const found = await run<FaceTemplate | undefined>('readonly', (s) => s.get(patientId));
  return isTemplateCurrent(found, FACE_MODEL_VERSION) ? found : null;
}

/** Any face data of this patient on this device, also from an older model version. */
export async function hasFaceData(patientId: string): Promise<boolean> {
  return (await run<FaceTemplate | undefined>('readonly', (s) => s.get(patientId))) !== undefined;
}

export async function saveTemplate(template: FaceTemplate): Promise<void> {
  await run('readwrite', (s) => s.put(template));
}

export async function deleteTemplate(patientId: string): Promise<void> {
  await run('readwrite', (s) => s.delete(patientId));
}

// "ไม่ใช้กล้อง" is remembered per patient on this device, so the question is not asked again here.
const declinedKey = (patientId: string) => `cognicare.camera.declined.${patientId}`;

export function cameraDeclined(patientId: string): boolean {
  try { return localStorage.getItem(declinedKey(patientId)) !== null; } catch { return false; }
}

export function rememberCameraDeclined(patientId: string): void {
  try { localStorage.setItem(declinedKey(patientId), '1'); } catch { /* ignore */ }
}
