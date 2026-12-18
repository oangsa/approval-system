import { useScopedState } from "~/lib/useScopedState";
import { useI18n } from "~/lib/i18n";
import { presentLocalizedFailure } from "~/lib/i18n/errors";
import { useCallback, useEffect, useState } from "react";
import type { PublishedRequestType } from "@workflow/contracts";
import { readRequestTypeSelection } from "~/services/requestService";

export type RequestTypeSelection = Pick<PublishedRequestType, "id" | "name" | "code">;

interface ISelectionFailureState
{
    id: string;
    generation: number;
    unavailable?: boolean;
    cause?: unknown;
}

/** The parent remounts for each account generation; metadata never enters browser persistence. */
export function useRequestTypeSelection(typeId: string, generation: number)
{
    const { locale, t } = useI18n();
    const [known, setKnown] = useState<{ generation: number; types: Record<string, RequestTypeSelection> }>({ generation, types: {} });
    const [attempt, setAttempt] = useState(0);
    const loadScope = JSON.stringify([generation, typeId, attempt]);
    const [failure, setFailure] = useScopedState<ISelectionFailureState | null>(loadScope, null);
    const remember = useCallback((type: RequestTypeSelection) =>
    {
        setKnown((current) => current.generation === generation
            ? { generation, types: { ...current.types, [type.id]: type } }
            : { generation, types: { [type.id]: type } });
    }, [generation]);
    const selection = known.generation === generation ? known.types[typeId] : undefined;
    useEffect(() =>
    {
        if (!typeId || selection) return;
        const controller = new AbortController();
        readRequestTypeSelection(typeId, controller.signal, generation).then((type) =>
        {
            if (controller.signal.aborted) return;
            if (type) remember(type);
            else setFailure({ id: typeId, generation, unavailable: true });
        }).catch((error: unknown) =>
        {
            if (controller.signal.aborted) return;
            setFailure({ id: typeId, generation, cause: error ?? new Error("Request failed") });
        });
        return () => controller.abort();
    }, [typeId, selection, generation, attempt, remember, setFailure]);

    let activeFailure: { id: string; message: string; requestId?: string; terminal: boolean } | null = null;
    if (failure && failure.id === typeId && failure.generation === generation && !selection)
    {
        if (failure.unavailable)
        {
            activeFailure = { id: typeId, message: t("requests.selectionUnavailable"), terminal: true };
        }
        else
        {
            const presented = presentLocalizedFailure(failure.cause, t("requests.selectionError"), locale);
            activeFailure = {
                id: typeId,
                message: presented.status === 404 ? t("requests.selectionUnavailable") : presented.message,
                ...(presented.requestId ? { requestId: presented.requestId } : {}),
                terminal: presented.terminal,
            };
        }
    }

    return {
        selection,
        remember,
        failure: activeFailure,
        retry: () => setAttempt((value) => value + 1),
    };
}
