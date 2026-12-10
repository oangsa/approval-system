import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";

interface IDateRangeParams
{
    names: readonly string[];
    bounds: readonly [string, string];
}

type SearchParamGroup = string | readonly string[] | IDateRangeParams;
type ParseQuery<T> = (params: URLSearchParams) => T | null;

export function dateRangeParams(from: string, to: string, ...related: string[]): IDateRangeParams
{
    return { names: [...related, from, to], bounds: [from, to] };
}

function isDateRange(group: SearchParamGroup): group is IDateRangeParams
{
    return typeof group === "object" && "bounds" in group;
}

function groupNames(group: SearchParamGroup): readonly string[]
{
    return typeof group === "string" ? [group] : isDateRange(group) ? group.names : group;
}

function isUnambiguous(params: URLSearchParams, name: string)
{
    return params.getAll(name).length < 2 && params.get(name) !== "";
}

export function useRecoverableSearchParams<T>(
    parse: ParseQuery<T>,
    groups: readonly SearchParamGroup[],
    scope: string | number,
    enabled = true,
    rejectUnknown = false,
)
{
    const [params, setParams] = useSearchParams();
    const { pathname, state, hash } = useLocation();
    const navigate = useNavigate();
    const serialized = params.toString();
    const pageScope = JSON.stringify([pathname, scope]);
    const previous = useRef<{ scope: string; search: string } | null>(null);
    const [noticeScope, setNoticeScope] = useState<string | null>(null);
    const query = useMemo(() =>
    {
        const proposed = new URLSearchParams(serialized);
        const names = groups.flatMap(groupNames);
        if (names.some((name) => !isUnambiguous(proposed, name))) return null;
        if (rejectUnknown && [...proposed.keys()].some((name) => !names.includes(name))) return null;
        return parse(proposed);
    }, [groups, parse, rejectUnknown, serialized]);

    useEffect(() =>
    {
        if (!enabled) return;
        if (query !== null)
        {
            previous.current = { scope: pageScope, search: serialized };
            return;
        }
        const prior = new URLSearchParams(previous.current?.scope === pageScope ? previous.current.search : "");
        const proposed = new URLSearchParams(serialized);
        const corrected = recoverSearchParams(proposed, prior, groups, parse, rejectUnknown);
        if (corrected.toString() === serialized) return;

        setNoticeScope(pageScope);
        const search = corrected.toString();
        void navigate({ pathname, search: search ? `?${search}` : "", hash }, { replace: true, state, preventScrollReset: true });
    }, [enabled, groups, hash, navigate, pageScope, parse, pathname, query, rejectUnknown, serialized, state]);

    return { params, setParams, query, recovered: enabled && noticeScope === pageScope, dismiss: () => setNoticeScope(null) };
}

function setValue(target: URLSearchParams, name: string, value: string | null)
{
    if (value === null) target.delete(name); else target.set(name, value);
}

function repairGroup<T>(proposed: URLSearchParams, prior: URLSearchParams, names: readonly string[], parse: ParseQuery<T>)
{
    const supplied = names.map((name) => proposed.get(name));
    const unambiguous = names.map((name) => isUnambiguous(proposed, name));
    const choices = names.map((name, index) =>
    {
        const value = supplied[index] ?? null;
        if (value === null) return [null];
        const previous = prior.get(name);
        return [...new Set([...(unambiguous[index] ? [value] : []), previous, null])];
    });
    const candidates = choices.reduce<(string | null)[][]>(
        (combinations, values) => combinations.flatMap((combination) => values.map((value) => [...combination, value])),
        [[]],
    );
    const ranked = candidates.map((values) =>
    {
        const retained = values.map((value, index) => Number(unambiguous[index] && value === supplied[index]));
        return { values, count: retained.filter(Boolean).length, order: retained.join("") };
    });
    // Stable sorting keeps prior-before-default order for the same retained keys.
    ranked.sort((first, second) => second.count - first.count || second.order.localeCompare(first.order));
    for (const { values } of ranked)
    {
        const query = new URLSearchParams();
        names.forEach((name, index) => setValue(query, name, values[index] ?? null));
        if (parse(query) !== null) return query;
    }
    return prior;
}

function recoverSearchParams<T>(
    proposed: URLSearchParams,
    prior: URLSearchParams,
    groups: readonly SearchParamGroup[],
    parse: ParseQuery<T>,
    rejectUnknown = false,
)
{
    const result = new URLSearchParams(proposed);
    if (rejectUnknown)
    {
        const names = groups.flatMap(groupNames);
        for (const key of proposed.keys()) if (!names.includes(key)) result.delete(key);
    }

    for (const group of groups)
    {
        const names = groupNames(group);
        const isolated = new URLSearchParams();
        for (const name of names)
        {
            if (isUnambiguous(proposed, name)) setValue(isolated, name, proposed.get(name));
        }
        if (names.every((name) => isUnambiguous(proposed, name)) && parse(isolated) !== null) continue;

        const source = new URLSearchParams(proposed);
        if (isDateRange(group))
        {
            const [from, to] = group.bounds;
            const start = isolated.get(from), end = isolated.get(to);
            if (start && end && start > end && parse(new URLSearchParams([[from, start]])) !== null &&
                parse(new URLSearchParams([[to, end]])) !== null)
            {
                for (const name of group.bounds) setValue(source, name, prior.get(name));
            }
        }
        const repaired = repairGroup(source, prior, names, parse);
        for (const name of names) setValue(result, name, repaired.get(name));
    }

    if (parse(result) === null)
    {
        for (const name of groups.flatMap(groupNames)) setValue(result, name, prior.get(name));
    }
    return result;
}
