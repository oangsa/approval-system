import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";

type SearchParamGroup = string | readonly string[];
type ParseQuery<T> = (params: URLSearchParams) => T | null;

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
        const names = groups.flat();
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

function copyValue(target: URLSearchParams, source: URLSearchParams, name: string)
{
    const value = source.get(name);
    if (value === null) target.delete(name); else target.set(name, value);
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
        const names = groups.flat();
        for (const key of proposed.keys()) if (!names.includes(key)) result.delete(key);
    }

    for (const group of groups)
    {
        const names = typeof group === "string" ? [group] : group;
        const isolated = new URLSearchParams();
        for (const name of names) copyValue(isolated, proposed, name);
        if (names.every((name) => isUnambiguous(proposed, name)) && parse(isolated) !== null) continue;

        const repaired = new URLSearchParams();
        for (const name of names) copyValue(repaired, prior, name);
        for (const name of names)
        {
            if (!isUnambiguous(proposed, name)) continue;
            const candidate = new URLSearchParams(repaired);
            copyValue(candidate, proposed, name);
            if (parse(candidate) !== null) copyValue(repaired, proposed, name);
        }
        for (const name of names) copyValue(result, repaired, name);
    }

    if (parse(result) === null)
    {
        for (const name of groups.flat()) copyValue(result, prior, name);
    }
    return result;
}
