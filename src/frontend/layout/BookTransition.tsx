"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import Image from "@/frontend/ui/ResponsiveImage";
import { usePathname } from "next/navigation";
import { useBookNavigation, showReadyBook, BOOK_TURN_DURATION_MS } from "./book-navigation";
import { useAccessibility } from "@/frontend/providers/AccessibilityProvider";
import "@/frontend/styles/book-transitions.css";

const sectionNames: Record<string, string> = {
    yazilar: "Yazılar", yazarlar: "Yazarlar", kategoriler: "Kategoriler",
    fotografhane: "Fotoğrafhane", iletisim: "İletişim", arsiv: "Arşiv",
    "bakis-dergisi": "Bakış Dergisi", hakkimizda: "Hakkımızda",
    "misafir-yazarlar": "Misafir Yazıları", "eski-yazilar": "Eski Yazılar",
};

function BookImprint() {
    return (
        <>
            <span className="book-seal">
                <Image src="/amblem.webp" alt="" width={80} height={80} loading="eager" />
            </span>
            <span className="book-eyebrow">HAYATIN ENGELSİZ TARAFI</span>
            <span className="book-brand">Hayattan.Net</span>
            <span className="book-rule" />
            <span className="book-section">Kültür · Sanat · Edebiyat</span>
        </>
    );
}

export function BookTransition() {
    const pathname = usePathname();
    const { settings, isReady } = useAccessibility();
    const navigation = useBookNavigation();
    const previousPath = useRef(pathname);
    const routeTitle = pathname === "/" ? "Ana Sayfa" : sectionNames[pathname.split("/")[1]] ?? "Hayattan Seçkiler";
    const title = navigation.phase !== "idle"
        ? sectionNames[new URL(navigation.href, "http://local").pathname.split("/")[1]] ?? navigation.label
        : routeTitle;
    useEffect(() => {
        if (previousPath.current !== pathname) {
            previousPath.current = pathname;
            if (!pathname.startsWith("/admin")) showReadyBook(pathname, routeTitle);
        }
    }, [pathname, routeTitle]);
    const reducedMotion = !isReady || settings.motion === "reduced";

    if (pathname.startsWith("/admin")) return null;

    return (
            <div key={`${navigation.id}:${navigation.phase}`} className="book-scene" data-phase={navigation.phase} style={{ "--book-turn-duration": `${BOOK_TURN_DURATION_MS}ms` } as CSSProperties} hidden={navigation.phase === "idle" || reducedMotion} aria-hidden="true" inert>
                <div className="book-object">
                    <div className="book-paper book-left">
                        <BookImprint />
                        <span className="book-folio">HAYATTAN SEÇKİLER</span>
                    </div>
                    <div className="book-paper book-right">
                        <span className="book-eyebrow">HAYATTAN KİTAPLIĞI</span>
                        <span className="book-heading">{title}</span>
                        <span className="book-rule" />
                        <span className="book-section">{navigation.phase === "waiting" ? `${title} açılıyor…` : "Keyifli okumalar."}</span>
                        {navigation.phase === "waiting" && <span className="book-ink-track"><span className="book-ink-flow" /></span>}
                        <span className="book-folio">HAYATTAN.NET</span>
                    </div>
                    <div className="book-leaf">
                        <div className="book-face book-front">
                            <span className="book-eyebrow">HAYATTAN.NET</span>
                            <span className="book-heading">{navigation.phase === "waiting" ? title : "Hayattan.Net"}</span>
                            <span className="book-rule" />
                            <span className="book-section">{navigation.phase === "waiting" ? "Sayfa hazırlanıyor…" : "Yeni bir bölüme geçiyoruz."}</span>
                            {navigation.phase === "waiting" && <span className="book-ink-track"><span className="book-ink-flow" /></span>}
                        </div>
                        <div className="book-face book-back">
                            <BookImprint />
                        </div>
                    </div>
                    <div className="book-binding" />
                    <div className="book-ribbon" />
                </div>
            </div>
    );
}
