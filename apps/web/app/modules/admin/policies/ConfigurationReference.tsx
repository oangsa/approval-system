import { useScopedState } from "~/lib/useScopedState";
import { useEffect } from "react";
import { useI18n } from "~/lib/i18n";
import { useSession } from "~/modules/auth/sessionContext";
import { formatSelectionLabel, lookupSelection, type ISelection, type LookupKind } from "~/services/configurationService";
interface IConfigurationReferenceProps
{
    kind: LookupKind;
    id: string;
}
type ReferenceState = { status: "loading" } | { status: "ready"; item: ISelection } | { status: "unavailable" };
export function ConfigurationReference({ kind, id }: IConfigurationReferenceProps)
{
    const { generation } = useSession();
    const { t, locale } = useI18n();
    const loadScope = JSON.stringify([kind, id, generation]);
    const [state, setState] = useScopedState<ReferenceState>(loadScope, { status: "loading" });
    useEffect(() =>
    {
        const controller = new AbortController();
        void lookupSelection(kind, id, controller.signal, generation).then((item) =>
        {
            if (!controller.signal.aborted) setState({ status: "ready", item });
        }).catch(() =>
        {
            if (!controller.signal.aborted) setState({ status: "unavailable" });
        });
        return () => controller.abort();
    }, [kind, id, generation, setState]);
    return <span>{state.status === "loading" ? t("admin.loading") : state.status === "unavailable" ? t("admin.unavailableSelection") : formatSelectionLabel(state.item, locale)}</span>;
}
