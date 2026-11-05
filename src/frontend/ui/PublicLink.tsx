"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { LinkPendingIndicator } from "./ProgressBar";

/** Preserve Next Link behavior and confirm slow content navigation without replacing the page. */
export default function PublicLink({ children, ...props }: ComponentProps<typeof Link>) {
    return (
        <Link {...props}>
            {children}
            <LinkPendingIndicator showDot={false} />
        </Link>
    );
}
