import { useCallback, useEffect, useRef } from 'react';

const DELAY = 200;

/** `apply(patch)` once a slider rests. A patch always goes to the mark it was made for, also when another one gets selected. */
const useApplySoon = (apply) => {
  const waiting = useRef(null);
  const flush = useCallback(() => {
    const next = waiting.current;
    waiting.current = null;
    if (!next) return;
    clearTimeout(next.timer);
    next.apply(next.patch);
  }, []);
  useEffect(() => flush, [flush]);
  return useCallback(
    (patch) => {
      if (waiting.current && waiting.current.apply !== apply) flush();
      clearTimeout(waiting.current?.timer);
      waiting.current = { apply, patch: { ...waiting.current?.patch, ...patch }, timer: setTimeout(flush, DELAY) };
    },
    [apply, flush],
  );
};

export default useApplySoon;
