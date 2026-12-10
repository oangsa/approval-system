import { FeedbackNotice } from "~/components/feedback/FeedbackNotice";
import { useI18n } from "~/lib/i18n";

interface IUrlParameterNoticeProps
{
    visible: boolean;
    dismiss(): void;
}

export function UrlParameterNotice({ visible, dismiss }: IUrlParameterNoticeProps)
{
    const { t } = useI18n();
    return visible ? <FeedbackNotice tone="warning" onDismiss={dismiss}>{t("root.invalidParameters")}</FeedbackNotice> : null;
}
