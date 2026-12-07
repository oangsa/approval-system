import type { UserRole } from "@workflow/contracts";
import type { TranslationKey } from "~/lib/i18n";

export interface INavigationItem
{
    to: string;
    label: string;
    labelKey: TranslationKey;
    /** Roles allowed to see this link; empty means every authenticated role. */
    roles: readonly UserRole[];
    section?: "workspace" | "administration";
}

/** Only links to routes that actually ship in this feature are declared here. */
export const navigationItems: readonly INavigationItem[] = [
    { to: "/dashboard", label: "Dashboard", labelKey: "nav.dashboard", roles: [], section: "workspace" },
    { to: "/requests", label: "My Requests", labelKey: "nav.myRequests", roles: ["REQUESTER"], section: "workspace" },
    { to: "/reviews", label: "My Reviews", labelKey: "nav.myReviews", roles: ["REVIEWER"], section: "workspace" },
    { to: "/delegations", label: "Delegations", labelKey: "nav.delegations", roles: ["REVIEWER"], section: "workspace" },
    { to: "/notifications", label: "Notifications", labelKey: "nav.notifications", roles: [], section: "workspace" },
    { to: "/reports", label: "Reports", labelKey: "nav.reports", roles: [], section: "workspace" },
    { to: "/admin/users", label: "Users", labelKey: "nav.users", roles: ["ADMINISTRATOR"], section: "administration" },
    { to: "/admin/departments", label: "Departments", labelKey: "nav.departments", roles: ["ADMINISTRATOR"], section: "administration" },
    { to: "/admin/escalations", label: "Escalations", labelKey: "nav.escalations", roles: ["ADMINISTRATOR"], section: "administration" },
    { to: "/admin/request-types", label: "Request Types", labelKey: "nav.requestTypes", roles: ["ADMINISTRATOR"], section: "administration" },
    { to: "/admin/approval-policies", label: "Approval Policies", labelKey: "nav.approvalPolicies", roles: ["ADMINISTRATOR"], section: "administration" },
    { to: "/admin/reviewer-assignments", label: "Reviewer Assignments", labelKey: "nav.reviewerAssignments", roles: ["ADMINISTRATOR"], section: "administration" },
    { to: "/admin/budget-policies", label: "Budget Policies", labelKey: "nav.budgetPolicies", roles: ["ADMINISTRATOR"], section: "administration" },
    { to: "/settings", label: "Settings", labelKey: "nav.settings", roles: [], section: "workspace" },
];

/** Role-aware filtering: an item is visible only when its role grant matches the current union. */
export function visibleNavigation(items: readonly INavigationItem[], roles: readonly UserRole[]): INavigationItem[]
{
    return items.filter((item) => item.roles.length === 0 || item.roles.some((role) => roles.includes(role)));
}
