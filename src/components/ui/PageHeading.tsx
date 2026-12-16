import type { ReactNode } from 'react';

export function PageHeading({ title, description, actions }: {
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <header className="page-masthead">
      <div className="min-w-0">
        <h1 className="text-page-title font-normal tracking-tight">{title}</h1>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-600 sm:text-base">{description}</p>
      </div>
      {actions && <div className="page-masthead-actions flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
