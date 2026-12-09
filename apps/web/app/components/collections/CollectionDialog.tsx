import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { useI18n } from "~/lib/i18n";
import { X } from "lucide-react";
import { ActionButton } from "~/components/actions/ActionButton";

interface ICollectionDialogProps
{
    title: string;
    description: string;
    children: ReactNode;
    closeLabel?: string;
    onClose(): void;
}

export function trapDialogTab(event: KeyboardEvent<HTMLDialogElement>): void
{
    if (event.key !== "Tab") return;
    const dialog = event.currentTarget;
    const targetElement = event.target instanceof Element
        ? event.target
        : event.target instanceof Node
            ? event.target.parentElement
            : null;
    if (targetElement && targetElement.closest("dialog") !== dialog) return;
    event.stopPropagation();
    const controls = Array.from(
        dialog.querySelectorAll<HTMLElement>("button, input, select, textarea, a[href], [tabindex]:not([tabindex='-1'])"),
    ).filter((element) =>
    {
        if (element.closest("dialog") !== dialog) return false;
        if (element.matches(":disabled")) return false;
        if (element instanceof HTMLInputElement && element.type === "hidden") return false;
        if (element.tabIndex < 0) return false;
        if (element.closest("[inert]")) return false;
        let node: HTMLElement | null = element;
        while (node && node !== dialog)
        {
            if (node.hidden) return false;
            const style = window.getComputedStyle(node);
            if (style.display === "none" || style.visibility === "hidden") return false;
            node = node.parentElement;
        }
        return true;
    });
    if (controls.length === 0)
    {
        event.preventDefault();
        return;
    }
    const first = controls[0]!;
    const last = controls[controls.length - 1]!;
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || active === dialog || !dialog.contains(active))
    {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
        return;
    }
    if (event.shiftKey && active === first)
    {
        event.preventDefault();
        last.focus();
    }
    else if (!event.shiftKey && active === last)
    {
        event.preventDefault();
        first.focus();
    }
}

export function CollectionDialog({ title, description, children, onClose, closeLabel }: ICollectionDialogProps)
{
    const { t } = useI18n();
    const ref = useRef<HTMLDialogElement>(null);
    const id = useId();
    useEffect(() =>
    {
        const previous = document.activeElement;
        const dialog = ref.current;
        dialog?.showModal();
        return () =>
        {
            dialog?.close();
            if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
        };
    }, []);
    return <dialog ref={ref} aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`}
        onKeyDown={trapDialogTab}
        onCancel={(event) =>
        {
            if (event.target !== event.currentTarget) return;
            event.preventDefault();
            event.stopPropagation();
            onClose();
        }} onClick={(event) =>
        {
            if (event.target !== event.currentTarget) return;
            event.stopPropagation();
            onClose();
        }} className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-3xl overflow-y-auto overscroll-contain rounded-xl border bg-background p-0 text-foreground shadow-xl backdrop:bg-black/45 motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-[0.98] motion-safe:duration-150">
        <div className="flex items-start justify-between gap-4 border-b p-4 sm:px-6 sm:py-5">
            <div><h2 id={`${id}-title`} className="text-lg font-semibold">{title}</h2><p id={`${id}-description`} className="mt-1 max-w-xl text-sm leading-relaxed text-muted-foreground">{description}</p></div>
            <ActionButton variant="ghost" size="icon" type="button" onClick={onClose} aria-label={closeLabel ?? t("collection.closeFilters")}><X aria-hidden="true" className="size-4" /></ActionButton>
        </div>
        {children}
    </dialog>;
}
