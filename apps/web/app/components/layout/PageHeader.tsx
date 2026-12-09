import type { ReactNode } from "react";

interface IPageHeaderProps
{
    title: string;
    description?: string;
    actions?: ReactNode;
}

export function PageHeader({ title, description, actions }: IPageHeaderProps)
{
    return <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0"><h1 className="text-2xl font-semibold tracking-tight">{title}</h1>{description && <p className="mt-1.5 max-w-[65ch] text-sm leading-relaxed text-pretty text-muted-foreground">{description}</p>}</div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>;
}
