// Much of the code is loaded only when it is needed. That fails when the connection is gone,
// and in a tab from before an update, because the server no longer has the old files.

export const isLoadError = (error) =>
  error?.name === "ChunkLoadError" || /load(ing)? chunk|dynamically imported module|module script failed|(reader|engine) could not start/i.test(error?.message);

/** What to do about it. */
export const loadErrorNote = () =>
  navigator.onLine === false
    ? "You are offline. Connect to the internet, reload the page and try again."
    : "The app may have been updated since you opened this tab. Reload the page and try again.";

export const LOAD_ERROR = "A part of the app could not be loaded.";

/** Loads code before it is needed: at the first sign of a visitor who may choose a file. Failures show up when it is used. */
export function warmUp(...loaders) {
  if (navigator.connection?.saveData) return undefined;
  const signs = ["pointermove", "pointerdown", "keydown", "dragenter"];
  const stop = () => signs.forEach((sign) => window.removeEventListener(sign, start));
  const start = () => {
    stop();
    loaders.forEach((load) => Promise.resolve().then(load).catch(() => {}));
  };
  signs.forEach((sign) => window.addEventListener(sign, start, { passive: true }));
  return stop;
}
