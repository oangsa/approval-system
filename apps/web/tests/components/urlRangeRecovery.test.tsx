import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation, useNavigate, useNavigationType } from "react-router";
import { expect, test } from "vitest";
import { dateRangeParams, useRecoverableSearchParams } from "../../app/components/navigation/useRecoverableSearchParams";
import { UrlParameterNotice } from "../../app/components/navigation/UrlParameterNotice";
import { buildRequestQuery } from "../../app/modules/requests/requestListQuery";
import { buildReportQuery } from "../../app/modules/reports/reportQuery";
import { buildReviewQueueQuery } from "../../app/modules/reviews/reviewQueueQuery";
import { parseAdminTaskUrl } from "../../app/modules/admin/escalations/adminTaskQuery";

const parseRequest = (params: URLSearchParams) => buildRequestQuery(params).query ?? null;
const cases = [
    { page: "My Requests", from: "createdFrom", to: "createdTo", key: "priority", value: "HIGH", parse: parseRequest },
    { page: "Reports", from: "createdFrom", to: "createdTo", key: "dimension", value: "TYPE", parse: (p: URLSearchParams) => buildReportQuery(p).query ?? null },
    { page: "My Reviews", from: "dueFrom", to: "dueTo", key: "stage", value: "2", parse: (p: URLSearchParams) => buildReviewQueueQuery(p).query ?? null },
    { page: "Admin Escalations", from: "dueFrom", to: "dueTo", key: "stage", value: "2", parse: parseAdminTaskUrl },
];

function renderRecovery(
    parse: Parameters<typeof useRecoverableSearchParams<unknown>>[0],
    groups: Parameters<typeof useRecoverableSearchParams<unknown>>[1],
    initial: string,
    target: string,
    strict = false,
)
{
    function Probe()
    {
        const navigate = useNavigate();
        const location = useLocation();
        const method = useNavigationType();
        const { recovered, dismiss, query } = useRecoverableSearchParams(parse, groups, 0, true, strict);
        return <>
            <output data-testid="search">{location.search}</output>
            <output data-testid="method">{method}</output>
            <output data-testid="ready">{String(query !== null)}</output>
            <UrlParameterNotice visible={recovered} dismiss={dismiss} />
            <button onClick={() => void navigate(target)}>Navigate</button>
            <button onClick={() => void navigate(-1)}>Back</button>
        </>;
    }
    render(<MemoryRouter initialEntries={[initial]}><Probe /></MemoryRouter>);
    if (initial !== target)
    {
        expect(screen.getByTestId("ready")).toHaveTextContent("true");
        fireEvent.click(screen.getByRole("button", { name: "Navigate" }));
    }
}

async function expectRecovery(expected: string)
{
    await screen.findByText("Invalid URL parameters. Valid settings were restored.");
    expect([...new URLSearchParams(screen.getByTestId("search").textContent!).entries()].sort())
        .toEqual([...new URLSearchParams(expected).entries()].sort());
    expect(screen.getByTestId("method")).toHaveTextContent("REPLACE");
    expect(screen.getByTestId("ready")).toHaveTextContent("true");
}

for (const { page, from, to, key, value, parse } of cases)
{
    const strict = page === "Admin Escalations";
    const groups = [dateRangeParams(from, to), key];
    const bound = (day: string) => "2026-12-" + day + (strict ? "T09:00" : "");
    const search = (start: string, end?: string) =>
    {
        const params = new URLSearchParams({ [key]: value });
        if (start) params.set(from, start);
        if (!strict) params.set("unrelated", "keep");
        if (end) params.set(to, end);
        return "?" + params.toString();
    };
    const query = (source: string) => new URLSearchParams(source);
    for (const [scenario, initialEnd, invalid, recoveredStart, recoveredEnd] of [
        ["keeps the new start and clears the incompatible prior end", "05", "bad", "10", ""],
        ["keeps compatible prior end", "15", "bad", "10", "15"],
        ["treats duplicate end values as invalid", "05", "duplicate", "10", ""],
        ["treats a blank end as invalid", "05", "blank", "10", ""],
        ["direct entry keeps open start", "", "bad", "10", ""],
        ["direct entry clears both reversed bounds", "", "reversed", "", ""],
        ["restores both previous bounds for reversed proposed bounds", "05", "reversed", "01", "05"],
    ] as const)
    {
        test(page + " " + scenario, async () =>
        {
            const target = search(bound("10"), invalid === "reversed" ? bound("08") : invalid === "blank" ? undefined : "bad") +
                (invalid === "duplicate" ? "&" + to + "=" + encodeURIComponent(bound("15")) : invalid === "blank" ? "&" + to + "=" : "");
            const initial = initialEnd ? search(bound("01"), bound(initialEnd)) : target;
            expect(parse(query(search(bound("10"))))).not.toBeNull();
            expect(parse(query(search(bound("10"), bound("05"))))).toBeNull();
            renderRecovery(parse, groups, initial, target, strict);
            await expectRecovery(search(recoveredStart ? bound(recoveredStart) : "", recoveredEnd ? bound(recoveredEnd) : undefined));
            if (initialEnd)
            {
                fireEvent.click(screen.getByRole("button", { name: "Back" }));
                expect(screen.getByTestId("search").textContent).toBe(initial);
            }
        });
    }
}

test.each([
    ["keeps a date instead of restoring an incompatible status", "?submitted=no", "?submitted=invalid&submittedFrom=2026-12-10", "?submittedFrom=2026-12-10"],
    ["prefers submission status when two valid filters conflict", "?submitted=yes", "?submitted=no&submittedFrom=2026-12-10", "?submitted=no"],
    ["keeps independent status when reversing dates clears the range", "", "?submitted=yes&submittedFrom=2026-12-10&submittedTo=2026-12-08", "?submitted=yes"],
    ["keeps an omitted bound omitted while repairing a different group", "?submittedFrom=2026-12-01&submittedTo=2026-12-05", "?submittedFrom=2026-12-10&page=invalid", "?submittedFrom=2026-12-10"],
])("My Requests %s", async (_scenario, previous, target, expected) =>
{
    const groups = [dateRangeParams("submittedFrom", "submittedTo", "submitted"), "page"];
    renderRecovery(parseRequest, groups, previous || target, target);
    await expectRecovery(expected);
});
