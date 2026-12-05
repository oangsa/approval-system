import { useEffect, useState } from "react";
import { useI18n } from "~/lib/i18n";
import { useSession } from "~/modules/auth/sessionContext";
import { lookupSelection, type LookupKind } from "~/services/configurationService";
interface IConfigurationReferenceProps
{
    kind: LookupKind;
    id: string;
}
export function ConfigurationReference({ kind, id }: IConfigurationReferenceProps)
{
    const { generation } = useSession();
    const { t, locale } = useI18n();
    const [label, setLabel] = useState(t("admin.loading"));
    useEffect(() =>
    {
        const controller = new AbortController();
        setLabel(t("admin.loading"));
        void lookupSelection(kind, id, controller.signal, generation, locale).then((item) =>
        {
            if (!controller.signal.aborted) setLabel(item.label);
        }).catch(() =>
        {
            if (!controller.signal.aborted) setLabel(t("admin.unavailableSelection"));
        });
        return () => controller.abort();
    }, [kind, id, generation, t, locale]);
    return <span>{label}</span>;
}
