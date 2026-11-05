"use client";

import { useLinkStatus } from "next/link";
import { createPortal } from "react-dom";
import { useEffect, useId, useRef } from "react";
import { beginBookNavigation, finishBookNavigation } from "@/frontend/layout/book-navigation";
import "@/frontend/styles/navigation-feedback.css";

/** Render inside a Next Link: pending ends when navigation commits, not on a timer. */
export function LinkPendingIndicator({ showDot = true }: { showDot?: boolean }) {
    const { pending } = useLinkStatus();
    const id = useId();
    const markerRef = useRef<HTMLSpanElement>(null);
    useEffect(() => {
        if (!pending) { finishBookNavigation(id); return; }
        const anchor = markerRef.current?.closest("a");
        if (!anchor) return;
        beginBookNavigation(id, anchor.href, anchor.textContent?.trim().slice(0, 100) || "Hayattan.Net");
    }, [pending, id]);
    return (
        <>
            <span ref={markerRef} className={showDot ? "nav-pending-dot" : "sr-only"} data-nav-pending={pending} aria-hidden="true" />
            {pending && createPortal(
                <div className="navigation-progress" role="status" aria-live="polite">
                    <span className="navigation-progress-line" aria-hidden="true" />
                    <span className="sr-only">Sayfa hazırlanıyor</span>
                </div>,
                document.body,
            )}
        </>
    );
}
