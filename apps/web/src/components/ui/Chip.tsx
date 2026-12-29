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
    "inline-flex items-center justify-center gap-1 rounded-full border min-h-11 select-none transition-colors " +
    "focus-visible:outline-3 active:scale-[0.98]";
  const sz = size === "lg" ? "px-4 text-base font-medium" : "px-3 text-sm";
  const state = pressed
    ? "bg-brand border-brand text-white shadow-sm"
    : "bg-white border-stone-300 text-ink hover:border-brand";
  return (
    <button type="button" aria-pressed={pressed} aria-label={label} class={`${base} ${sz} ${state}`} onClick={onClick}>
      {pressed && size === "sm" && <span aria-hidden="true">✓</span>}
      {children}
    </button>
  );
}
