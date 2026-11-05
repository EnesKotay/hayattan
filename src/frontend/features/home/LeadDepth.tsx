"use client";

import { useCallback, useEffect, useRef, type PointerEvent, type ReactNode } from "react";
import styles from "./LeadDepth.module.css";

const DESKTOP_POINTER = "(min-width: 1024px) and (hover: hover) and (pointer: fine)";

/** Pointer position is visual state: update at most once per frame without re-rendering the slider. */
export function LeadDepth({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<number | null>(null);
  const positionRef = useRef({ x: 0, y: 0 });

  const reset = useCallback(() => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    const stage = stageRef.current;
    if (!stage) return;
    delete stage.dataset.depthActive;
    stage.style.removeProperty("--depth-x");
    stage.style.removeProperty("--depth-y");
  }, []);

  useEffect(() => {
    const query = window.matchMedia(DESKTOP_POINTER);
    const onChange = () => { if (!query.matches) reset(); };
    if (!enabled) reset();
    query.addEventListener("change", onChange);
    window.addEventListener("blur", reset);
    return () => {
      query.removeEventListener("change", onChange);
      window.removeEventListener("blur", reset);
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    };
  }, [enabled, reset]);

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!enabled || event.pointerType !== "mouse" || !window.matchMedia(DESKTOP_POINTER).matches) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    positionRef.current = {
      x: Math.max(-1, Math.min(1, ((event.clientX - bounds.left) / bounds.width - 0.5) * 2)),
      y: Math.max(-1, Math.min(1, ((event.clientY - bounds.top) / bounds.height - 0.5) * 2)),
    };
    if (frameRef.current !== null) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;
      const stage = stageRef.current;
      if (!stage) return;
      stage.dataset.depthActive = "true";
      stage.style.setProperty("--depth-x", String(positionRef.current.x));
      stage.style.setProperty("--depth-y", String(positionRef.current.y));
    });
  }

  return (
    <div ref={stageRef} className={styles.stage} data-depth-enabled={enabled}
      onPointerMove={handlePointerMove} onPointerLeave={reset} onPointerCancel={reset}>
      {children}
    </div>
  );
}
