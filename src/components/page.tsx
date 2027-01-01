import type { ReactNode } from "react";

/** One container for the header and every page, so the left edges line up. */
export const CONTAINER = "mx-auto w-full max-w-5xl px-6";

const WIDTH = {
  /** Uses the whole container: the two-column Analyze page. */
  wide: "",
  /** Comfortable reading width for lists and results. */
  reading: "max-w-3xl",
  /** Forms and settings. */
  form: "max-w-2xl",
} as const;

/** The title block every page starts with, with an optional action on the right. */
export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {title}
        </h1>
        <p className="mt-1.5 text-neutral-600 dark:text-neutral-400">
          {description}
        </p>
      </div>
      {action}
    </div>
  );
}

/**
 * The page frame: the shared container, with the content left-aligned at one of three
 * widths. `className` sets the content's own layout.
 */
export function Page({
  width = "reading",
  className = "flex flex-col gap-6",
  spacious = false,
  children,
}: {
  width?: keyof typeof WIDTH;
  className?: string;
  /** More room above and below, for the home page. */
  spacious?: boolean;
  children: ReactNode;
}) {
  return (
    <main
      className={`${CONTAINER} flex flex-1 flex-col ${spacious ? "py-20" : "py-10"}`}
    >
      <div className={`w-full ${WIDTH[width]} ${className}`}>{children}</div>
    </main>
  );
}
