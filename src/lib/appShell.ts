// "app" when Riya is built into the desktop (snap) or Android app; empty for the website.
export const APP_SHELL = process.env.NEXT_PUBLIC_APP_SHELL ?? "";

/**
 * Public page that invite links point to. The apps load Riya from a private address
 * (app://riya or https://localhost) that a friend can't open, so their invite links
 * use the website instead; the website and the apps play together.
 */
export const INVITE_BASE = process.env.NEXT_PUBLIC_INVITE_BASE ?? "";

/** Where Riya keeps games and settings, in words: per browser on the website, per device in the apps. */
export const HERE = APP_SHELL ? "on this device" : "in this browser";
