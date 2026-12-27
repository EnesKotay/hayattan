"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { LinkPendingIndicator } from "./ProgressBar";

/**
 * Preserve Next Link behavior and confirm slow content navigation without replacing the page.
 * Prefetching is off by default: it made about 30 extra requests per page view, which
 * is what exhausts free hosting quotas.
 */
export default function PublicLink({ children, prefetch = false, ...props }: ComponentProps<typeof Link>) {
    return (
        <Link prefetch={prefetch} {...props}>
            {children}
            <LinkPendingIndicator showDot={false} />
        </Link>
    );
}
