// Keeps the document being edited in this browser, so a closed tab does not lose work.
const DB = 'pdf-studio';
const STORE = 'session';
const LIMIT = 80 * 1024 * 1024;

const open = () =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const run = async (mode, work) => {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request?.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
};

const quiet = async (work) => {
  try {
    return await work();
  } catch {
    // Private windows and full disks: editing works, only recovery is lost.
    return null;
  }
};

/** Very large files and files with a password are not kept. */
export const canKeep = (file) => !file.password && file.bytes.length <= LIMIT;

export const saveFile = (file) => quiet(() => run('readwrite', (s) => s.put(file, 'file')));

export const saveState = (state) => quiet(() => run('readwrite', (s) => s.put({ ...state, at: Date.now() }, 'state')));

export const loadSession = () =>
  quiet(async () => {
    const [file, state] = await Promise.all([run('readonly', (s) => s.get('file')), run('readonly', (s) => s.get('state'))]);
    return file && state && state.file === file.id ? { file, state } : null;
  });

export const clearSession = () => quiet(() => run('readwrite', (s) => s.clear()));
