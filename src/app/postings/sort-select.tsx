"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useId, useTransition } from "react";
import { POSTING_SORTS, type PostingSort } from "@/lib/criteria/postings-list";

/** Order of the New postings list, kept in the address (?sort=newest) so it survives a reload. */
export function SortSelect({ value }: { value: PostingSort }) {
  const id = useId();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex items-center gap-1.5 text-sm text-neutral-500 dark:text-neutral-400">
      <label htmlFor={id}>Sort:</label>
      <select
        id={id}
        value={value}
        aria-busy={pending}
        onChange={(e) => {
          const next = new URLSearchParams(params);
          if (e.target.value === "match") next.delete("sort");
          else next.set("sort", e.target.value);
          const query = next.toString();
          startTransition(() =>
            router.replace(query ? `${pathname}?${query}` : pathname, {
              scroll: false,
            }),
          );
        }}
        className="cursor-pointer rounded-md bg-transparent py-1 pr-1 text-neutral-700 dark:text-neutral-300"
      >
        {Object.entries(POSTING_SORTS).map(([key, label]) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
      </select>
    </div>
  );
}
