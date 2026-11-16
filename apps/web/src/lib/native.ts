/** True inside the Tauri desktop shell (a web view with native APIs), false in a normal browser. */
export const isDesktop = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
