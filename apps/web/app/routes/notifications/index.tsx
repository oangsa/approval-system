import { NotificationsPage } from "~/modules/notifications/NotificationsPage";
import { useNavigation } from "react-router";

export function meta()
{
    return [{ title: "Notifications · Workflow and Approval System" }];
}

export default function NotificationsRoute()
{
    const navigation = useNavigation();
    return <NotificationsPage navigationPending={navigation.state !== "idle"} />;
}
