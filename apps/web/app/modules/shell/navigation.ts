import type { UserRole } from "@workflow/contracts";

export interface INavigationItem
{
    to: string;
    label: string;
    /** Roles allowed to see this link; empty means every authenticated role. */
    roles: readonly UserRole[];
    section?: "workspace" | "administration";
}

/** Only links to routes that actually ship in this feature are declared here. */
export const navigationItems: readonly INavigationItem[] = [
    { to: "/dashboard", label: "Dashboard", roles: [], section: "workspace" },
    { to: "/requests", label: "My Requests", roles: ["REQUESTER"], section: "workspace" },
    { to: "/reviews", label: "My Reviews", roles: ["REVIEWER"], section: "workspace" },
    { to: "/delegations", label: "Delegations", roles: ["REVIEWER"], section: "workspace" },
    { to: "/notifications", label: "Notifications", roles: [], section: "workspace" },
    { to: "/reports", label: "Reports", roles: [], section: "workspace" },
    { to: "/admin/users", label: "Users", roles: ["ADMINISTRATOR"], section: "administration" },
    { to: "/admin/departments", label: "Departments", roles: ["ADMINISTRATOR"], section: "administration" },
    { to: "/admin/request-types", label: "Request Types", roles: ["ADMINISTRATOR"], section: "administration" },
    { to: "/admin/approval-policies", label: "Approval Policies", roles: ["ADMINISTRATOR"], section: "administration" },
    { to: "/admin/reviewer-assignments", label: "Reviewer Assignments", roles: ["ADMINISTRATOR"], section: "administration" },
    { to: "/admin/budget-policies", label: "Budget Policies", roles: ["ADMINISTRATOR"], section: "administration" },
    { to: "/admin/escalations", label: "Escalations", roles: ["ADMINISTRATOR"], section: "administration" },
    { to: "/settings", label: "Settings", roles: [], section: "workspace" },
];

/** Role-aware filtering: an item is visible only when its role grant matches the current union. */
export function visibleNavigation(items: readonly INavigationItem[], roles: readonly UserRole[]): INavigationItem[]
{
    return items.filter((item) => item.roles.length === 0 || item.roles.some((role) => roles.includes(role)));
}
