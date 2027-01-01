import * as React from 'react';

/** A page's name, what is true of it, and what can be done with all of it. */
export function PageHead({
  title,
  facts = [],
  children,
}: {
  title: string;
  /** Left out where there is nothing to say. */
  facts?: readonly string[];
  children?: React.ReactNode;
}) {
  const said = facts.filter(Boolean).join(', ');
  return (
    <header className="mb-5 flex flex-wrap items-end gap-x-6 gap-y-3">
      <div className="min-w-0 flex-1 basis-64">
        <h1 className="truncate font-display text-[28px] leading-[1.25] font-semibold text-fg">
          <bdi>{title}</bdi>
        </h1>
        {said && <p className="mt-1 text-fg-muted tabular-nums">{said}</p>}
      </div>
      {children && <div className="flex shrink-0 items-center gap-2">{children}</div>}
    </header>
  );
}
