import { useNavigation } from "react-router";
import { EscalationsPage } from "~/modules/admin/escalations/EscalationsPage";

export default function EscalationsRoute()
{
    const navigation = useNavigation();
    return <EscalationsPage navigationPending={navigation.state !== "idle"} />;
}
