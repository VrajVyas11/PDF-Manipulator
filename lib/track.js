/** Counts that a tool was used. Never pass a file name or anything from inside a file. */
export function track(event) {
  window.gtag?.("event", event, { tool: window.location.pathname.slice(1) || "home" });
}
