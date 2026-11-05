"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

const CommandMenu = dynamic(() => import("./CommandMenu").then(module => module.CommandMenu), { ssr: false });

/** Keep cmdk and Auth.js out of the public page's initial bundle. */
export function DeferredCommandMenu() {
  const [open, setOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      setHasOpened(true);
      setOpen(value => !value);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);
  return hasOpened ? <CommandMenu open={open} onOpenChange={setOpen} /> : null;
}
