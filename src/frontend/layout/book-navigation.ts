"use client";

import { useSyncExternalStore } from "react";

export const BOOK_MIN_OPEN_MS = 700;
export const BOOK_TURN_DURATION_MS = 1100;

type Navigation = { phase: "idle" | "waiting" | "turning"; id: string; href: string; label: string };
const idle: Navigation = { phase: "idle", id: "", href: "", label: "" };
let current = idle;
let timer: ReturnType<typeof setTimeout> | undefined;
let openedAt = 0;
const listeners = new Set<() => void>();
function publish(value: Navigation) {
    current = value;
    listeners.forEach(listener => listener());
}
function clearTimer() { clearTimeout(timer); timer = undefined; }
export function beginBookNavigation(id: string, href: string, label: string) {
    clearTimer();
    openedAt = Date.now();
    publish({ phase: "waiting", id, href, label });
}
export function finishBookNavigation(id: string) {
    if (current.id !== id || current.phase !== "waiting") return;
    const destination = new URL(current.href, window.location.origin);
    if (destination.pathname !== window.location.pathname || destination.search !== window.location.search) {
        publish(idle);
        return;
    }
    scheduleTurn(current);
}
function scheduleTurn(navigation: Navigation) {
    const remainingOpenTime = BOOK_MIN_OPEN_MS - (Date.now() - openedAt);
    clearTimer();
    if (remainingOpenTime > 0) {
        timer = setTimeout(() => {
            if (current === navigation) turnBook(navigation);
        }, remainingOpenTime);
    } else {
        turnBook(navigation);
    }
}
function turnBook(navigation: Navigation) {
    clearTimer();
    const turning = { ...navigation, phase: "turning" as const };
    publish(turning);
    timer = setTimeout(() => { if (current === turning) publish(idle); }, BOOK_TURN_DURATION_MS);
}
export function showReadyBook(href: string, label: string) {
    if (current.phase === "waiting") { finishBookNavigation(current.id); return; }
    const target = new URL(href, window.location.origin);
    const active = current.href ? new URL(current.href, window.location.origin) : null;
    if (current.phase === "idle" || !active || active.pathname !== target.pathname || active.search !== target.search) {
        beginBookNavigation(href, href, label);
        // This notification comes after the route commit; usePathname may omit its query.
        scheduleTurn(current);
    }
}
function subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
export function useBookNavigation() { return useSyncExternalStore(subscribe, () => current, () => idle); }
