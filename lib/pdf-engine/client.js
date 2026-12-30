// Main-thread side of the editor engine. Renders are queued by priority, and a newer render of the
// same surface replaces an older one that has not started. If the worker dies, it is restarted with
// the same document, because all edits live on this side.

class EngineError extends Error {
  constructor({ message, password }) {
    super(message);
    this.password = !!password;
  }
}

export class Superseded extends Error {}

/** Loads the engine's files, so that a later engine starts from the browser's cache. */
export async function warmEngine() {
  const engine = new EditorEngine();
  await engine.ready;
  engine.dispose();
}

export class EditorEngine {
  constructor() {
    this.pending = new Map();
    this.next = 1;
    this.renders = [];
    this.active = 0;
    this.assets = new Map();
    this.spawn();
  }

  spawn() {
    this.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = ({ data }) => this.receive(data);
    this.worker.onerror = (event) => {
      event.preventDefault?.();
      this.crash(event.message);
    };
    this.ready = this.post('warm', { origin: window.location.origin }).catch(() => {});
  }

  receive({ id, value, error, progress }) {
    this.started = true;
    const entry = this.pending.get(id);
    if (!entry) return;
    if (progress !== undefined) {
      entry.onProgress?.(progress);
      return;
    }
    this.pending.delete(id);
    if (!error) entry.resolve(value);
    else {
      entry.reject(new EngineError(error));
      if (error.fatal) this.crash(error.message);
    }
  }

  crash(message) {
    this.worker.terminate();
    const lost = [...this.pending.values()];
    this.pending.clear();
    this.crashes = (this.crashes || 0) + 1;
    if (this.closed) return;
    if (this.crashes <= 3) {
      this.spawn();
      if (this.source) {
        this.post('open', this.source).catch(() => {});
        for (const [id, asset] of this.assets) this.post('asset', { id, ...asset }).catch(() => {});
      }
    } else if (!this.source) this.closed = true; // It never ran, so a later file gets a new engine.
    const reason = this.started ? message || 'The PDF engine stopped and was restarted. Please try again.' : 'The PDF engine could not start.';
    lost.forEach((entry) => entry.reject(new EngineError({ message: reason })));
  }

  post(op, args, { transfer = [], onProgress } = {}) {
    return new Promise((resolve, reject) => {
      const id = this.next++;
      this.pending.set(id, { resolve, reject, onProgress });
      this.worker.postMessage({ id, op, args }, transfer);
    });
  }

  call(op, args, options) {
    return this.post(op, args, options);
  }

  async open(bytes, password) {
    const info = await this.post('open', { bytes, password });
    this.source = { bytes, password };
    this.crashes = 0;
    this.descriptions = new Map();
    return info;
  }

  /** Page geometry and elements, fetched once per page. */
  describe(index) {
    this.descriptions ||= new Map();
    if (!this.descriptions.has(index)) {
      const request = this.call('describe', { index });
      this.descriptions.set(index, request);
      request.catch(() => this.descriptions.delete(index));
    }
    return this.descriptions.get(index);
  }

  addAsset(id, asset) {
    this.assets.set(id, asset);
    return this.call('asset', { id, ...asset });
  }

  /**
   * @param {string} surface identifies what is being drawn; only the latest request per surface matters
   * @param {number} priority lower runs first
   */
  render(surface, args, priority = 5) {
    const old = this.renders.findIndex((r) => r.surface === surface);
    if (old >= 0) this.renders.splice(old, 1)[0].reject(new Superseded());
    return new Promise((resolve, reject) => {
      this.renders.push({ surface, args, priority, order: this.next++, resolve, reject });
      this.pump();
    });
  }

  cancel(surface) {
    const at = this.renders.findIndex((r) => r.surface === surface);
    if (at >= 0) this.renders.splice(at, 1)[0].reject(new Superseded());
  }

  pump() {
    if (this.active || !this.renders.length) return;
    this.renders.sort((a, b) => a.priority - b.priority || a.order - b.order);
    const { args, resolve, reject } = this.renders.shift();
    this.active = 1;
    this.call('render', args)
      .then(resolve, reject)
      .finally(() => {
        this.active = 0;
        this.pump();
      });
  }

  export(state, onProgress) {
    return this.call('export', { state }, { onProgress });
  }

  dispose() {
    this.closed = true;
    this.renders.splice(0).forEach((r) => r.reject(new Superseded()));
    this.worker.terminate();
    this.pending.forEach((entry) => entry.reject(new Superseded()));
    this.pending.clear();
  }
}
