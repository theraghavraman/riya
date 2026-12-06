"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { publicAsset } from "@/lib/sitePaths";
import { APP_SHELL } from "@/lib/appShell";

type InstallEvent = Event & { prompt(): Promise<unknown>; userChoice: Promise<{outcome: "accepted" | "dismissed"}> };
type Status = { prompt: InstallEvent | null; installed: boolean; online: boolean; worker: "checking" | "ready" | "unavailable"; update: boolean };
const initial: Status = {prompt: null, installed: false, online: true, worker: "checking", update: false};
const PwaContext = createContext<{status: Status; install: () => Promise<void>}>({status: initial, install: async () => {}});
export function PwaProvider({children}: {children: ReactNode}) {
  const [status, setStatus] = useState(initial);
  useEffect(() => {
    let active = true;
    const display = window.matchMedia("(display-mode: standalone)");
    const sync = () => setStatus(s => ({...s, online: navigator.onLine, installed: display.matches || (navigator as Navigator & {standalone?: boolean}).standalone === true || s.installed}));
    const capture = (event: Event) => {event.preventDefault(); setStatus(s => ({...s, prompt: event as InstallEvent}));};
    const installed = () => setStatus(s => ({...s, installed: true, prompt: null}));
    window.addEventListener("beforeinstallprompt", capture);
    window.addEventListener("appinstalled", installed);
    window.addEventListener("online", sync); window.addEventListener("offline", sync);
    display.addEventListener?.("change", sync); sync();
    let registration: ServiceWorkerRegistration | undefined;
    const inspect = () => {if (active && registration?.waiting && navigator.serviceWorker.controller) setStatus(s => ({...s, update: true}));};
    const updateFound = () => { const worker = registration?.installing; worker?.addEventListener("statechange", () => { inspect(); if (active && worker.state === "redundant" && !registration?.active && !registration?.waiting) setStatus(s => ({...s,worker:"unavailable"})); }); };
    if (process.env.NODE_ENV === "production" && !APP_SHELL && window.isSecureContext && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register(publicAsset("/sw.js"), {scope: publicAsset("/"), updateViaCache: "none"}).then(reg => {
        if (!active) return;
        registration = reg; reg.addEventListener("updatefound", updateFound); updateFound(); inspect();
        return navigator.serviceWorker.ready.then(() => {if(active)setStatus(s=>({...s,worker:"ready"}));});
      }).catch(() => {if(active)setStatus(s=>({...s,worker:"unavailable"}));});
    } else setStatus(s=>({...s,worker:"unavailable"}));
    return () => {active=false; registration?.removeEventListener("updatefound",updateFound); display.removeEventListener?.("change",sync); window.removeEventListener("beforeinstallprompt",capture);window.removeEventListener("appinstalled",installed);window.removeEventListener("online",sync);window.removeEventListener("offline",sync);};
  }, []);
  async function install() {
    const event = status.prompt;
    if (!event) return;
    setStatus(s => ({...s,prompt:null}));
    try {await event.prompt(); await event.userChoice;} catch { /* manual instructions remain available */ }
  }
  return <PwaContext.Provider value={{status,install}}>{children}</PwaContext.Provider>;
}
export function InstallPanel() {
  const {status,install}=useContext(PwaContext);
  return <section className="riya-card mt-6" aria-labelledby="install-status-title">
    <h2 id="install-status-title" className="type-wide text-xl">App status</h2>
    <p className="mt-2 text-sm text-muted" role="status" aria-live="polite" data-testid="pwa-status">{status.installed ? "Running as an installed app." : "Running in your browser."} {status.online ? "Online." : "Offline."} {status.worker === "ready" ? "Offline cache is available." : status.worker === "checking" ? "Checking offline support…" : "Offline cache is not available in this browser or preview."}</p>
    {status.prompt && !status.installed && <button type="button" className="riya-primary mt-4" onClick={() => void install()}>Install Riya</button>}
    {status.update && <p className="mt-3 text-sm text-muted" role="status">An update is ready. Finish your game, export anything you need, then close every Riya tab and installed window and reopen the app.</p>}
  </section>;
}
