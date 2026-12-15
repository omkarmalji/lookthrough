export function PageHeading({ title, description, aside }: { title: string; description?: string; aside?: React.ReactNode }) {
  return <header data-tour="page-heading" className="mb-7 flex flex-wrap items-end justify-between gap-4 border-b pb-5">
    <div>
      <h1 className="font-serif text-4xl leading-tight tracking-tight sm:text-5xl">{title}</h1>
      {description && <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{description}</p>}
    </div>
    {aside}
  </header>;
}

export function EmptyState({ title, description, action }: { title: string; description?: string; action?: React.ReactNode }) {
  return <div className="rounded-lg border bg-card px-6 py-10">
    <h2 className="font-serif text-2xl">{title}</h2>
    {description && <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">{description}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>;
}
