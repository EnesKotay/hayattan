"use client";

import { usePathname } from "next/navigation";
import "@/frontend/styles/book-transitions.css";

export default function Template({ children }: { children: React.ReactNode }) {
    const pathname = usePathname();
    if (pathname.startsWith("/admin")) return <>{children}</>;
    return <div className="book-route">{children}</div>;
}
