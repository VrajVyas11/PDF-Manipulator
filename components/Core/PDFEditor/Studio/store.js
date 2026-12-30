import { createContext, useCallback, useContext, useRef, useSyncExternalStore } from 'react';

const shallow = (a, b) => {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => Object.is(a[k], b[k]));
};

export class Store {
  constructor(state) {
    this.state = state;
    this.listeners = new Set();
    this.subscribe = this.subscribe.bind(this);
  }

  set(patch) {
    this.state = { ...this.state, ...patch };
    if (this.batching) this.batching = 2;
    else this.listeners.forEach((listener) => listener());
  }

  /** Make several changes that show up as one. */
  batch(work) {
    if (this.batching) return work();
    this.batching = 1;
    try {
      return work();
    } finally {
      const changed = this.batching > 1;
      this.batching = 0;
      if (changed) this.listeners.forEach((listener) => listener());
    }
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

export const EditorContext = createContext(null);

export const useEditor = () => useContext(EditorContext);

/** Read part of the editor state. The component re-renders only when that part changes. */
export const useEditorState = (select) => {
  const editor = useEditor();
  const last = useRef(null);
  const selector = useRef(select);
  selector.current = select;
  const read = useCallback(() => {
    const next = selector.current(editor.state);
    if (last.current && shallow(last.current.value, next)) return last.current.value;
    last.current = { value: next };
    return next;
  }, [editor]);
  return useSyncExternalStore(editor.subscribe, read, read);
};
