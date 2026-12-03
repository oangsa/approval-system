import { NotificationsPage } from "~/modules/notifications/NotificationsPage";

export function meta()
{
    return [{ title: "Notifications · Workflow and Approval System" }];
}

export default function NotificationsRoute()
{
    return <NotificationsPage />;
}
