"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { setStatusAction } from "@/app/actions/status";
import {
  APPLICATION_STATUSES,
  STATUS_LABEL,
  type ApplicationStatus,
} from "@/lib/application-status";

/** Application status of one posting; saves on change and refreshes the page. */
export function StatusSelect({
  postingId,
  status,
  className = "",
}: {
  postingId: string;
  status: ApplicationStatus;
  className?: string;
}) {
  const id = useId();
  const router = useRouter();
  const [value, setValue] = useState(status);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  return (
    <div className={`flex flex-col items-end gap-1 ${className}`}>
      <div className="flex items-center gap-2">
        <label
          htmlFor={id}
          className="text-xs text-neutral-500 dark:text-neutral-400"
        >
          Status
        </label>
        <div className="relative">
          <select
            id={id}
            value={value}
            disabled={saving}
            onChange={(e) => {
              const next = e.target.value as ApplicationStatus;
              const previous = value;
              setValue(next);
              setError(null);
              startSaving(async () => {
                const result = await setStatusAction({
                  postingId,
                  status: next,
                });
                if (result.ok) {
                  router.refresh();
                } else {
                  setValue(previous);
                  setError(result.message ?? "Could not save.");
                }
              });
            }}
            className="appearance-none rounded-md border border-neutral-300 bg-transparent py-1 pr-7 pl-2 text-sm disabled:opacity-50 dark:border-neutral-700"
          >
            {APPLICATION_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
          {/* The native arrow ignores padding and sits on the border; draw our own. */}
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            className="pointer-events-none absolute top-1/2 right-2 size-3.5 -translate-y-1/2 text-neutral-500 dark:text-neutral-400"
          >
            <path
              d="M4 6l4 4 4-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </div>
      {error && (
        <p role="alert" className="text-xs text-rose-700 dark:text-rose-300">
          {error}
        </p>
      )}
    </div>
  );
}
