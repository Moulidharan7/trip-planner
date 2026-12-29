/** Toggle chip (aria-pressed) with a 44 px tap target. Used by the finder and plan forms. */
import type { ComponentChildren } from "preact";

export interface ChipProps {
  pressed: boolean;
  onClick: () => void;
  children: ComponentChildren;
  /** "lg" = big step chips, "sm" = filter chips */
  size?: "sm" | "lg";
  label?: string;
}

export default function Chip({ pressed, onClick, children, size = "sm", label }: ChipProps) {
  const base =
    "inline-flex items-center justify-center gap-1.5 rounded-full border min-h-11 select-none " +
    "transition duration-150 focus-visible:outline-3 active:scale-[0.97]";
  const sz = size === "lg" ? "px-4 text-base font-semibold" : "px-3.5 text-sm font-medium";
  const state = pressed
    ? "bg-brand border-brand text-white shadow-sm shadow-brand/25"
    : "bg-surface border-line text-ink shadow-xs hover:border-brand-200 hover:bg-brand-50";
  return (
    <button type="button" aria-pressed={pressed} aria-label={label} class={`${base} ${sz} ${state}`} onClick={onClick}>
      {pressed && size === "sm" && <span aria-hidden="true">✓</span>}
      {children}
    </button>
  );
}
