"use client";

import { useState } from "react";

/**
 * Copies `text` and says so for two seconds; `label` names what is copied for screen
 * readers. Where the browser refuses the clipboard, it selects the element `targetId`
 * so the visitor can copy it from the keyboard.
 */
export function CopyButton({
  text,
  label,
  targetId,
}: {
  text: string;
  label: string;
  targetId: string;
}) {
  const [state, setState] = useState<"idle" | "copied" | "selected">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
      setTimeout(() => setState("idle"), 2000);
    } catch {
      const target = document.getElementById(targetId);
      if (target) {
        const range = document.createRange();
        range.selectNodeContents(target);
        window.getSelection()?.removeAllRanges();
        window.getSelection()?.addRange(range);
      }
      setState("selected");
    }
  }

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={`Copy ${label}`}
      className="shrink-0 rounded-md border border-neutral-300 px-2.5 py-1 text-xs font-medium dark:border-neutral-700"
    >
      <span aria-live="polite">
        {state === "copied"
          ? "Copied"
          : state === "selected"
            ? "Selected: copy it with your keyboard"
            : "Copy"}
      </span>
    </button>
  );
}
