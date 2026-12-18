import { renderHook } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { startVisiblePolling } from "../../app/lib/visiblePolling";

afterEach(() =>
{
    vi.restoreAllMocks();
    vi.useRealTimers();
});

test.each(["hidden", "visible"] as const)("polling starts %s and stops on unmount", (visibility) =>
{
    vi.useFakeTimers();
    const state = vi.spyOn(document, "visibilityState", "get").mockReturnValue(visibility);
    const initial = vi.fn();
    const refresh = vi.fn();
    const { unmount } = renderHook(() => useEffect(() => startVisiblePolling(100, initial, refresh), []));
    expect(initial).toHaveBeenCalledTimes(visibility === "visible" ? 1 : 0);
    vi.advanceTimersByTime(100);
    expect(refresh).toHaveBeenCalledTimes(visibility === "visible" ? 1 : 0);
    refresh.mockClear();
    state.mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(300);
    expect(refresh).not.toHaveBeenCalled();
    state.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(refresh).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(200);
    expect(refresh).toHaveBeenCalledTimes(4);
    unmount();
    document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(300);
    expect(refresh).toHaveBeenCalledTimes(4);
    expect(vi.getTimerCount()).toBe(0);
});

test.each(["ticks", "restore", "cleanup", "reject"] as const)("single-flight polling handles %s", async (scenario) =>
{
    vi.useFakeTimers();
    const state = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    let settle!: () => void;
    const pending = new Promise<void>((resolve, reject) =>
    {
        settle = scenario === "reject" ? () => reject(new Error("offline")) : resolve;
    });
    const refresh = vi.fn();
    const stop = startVisiblePolling(100, () => pending, refresh);
    try
    {
        await vi.advanceTimersByTimeAsync(350);
        if (scenario === "restore" || scenario === "cleanup")
        {
            for (const visibility of ["hidden", "visible", "hidden", "visible"] as const)
            {
                state.mockReturnValue(visibility);
                document.dispatchEvent(new Event("visibilitychange"));
            }
        }
        expect(refresh).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(1);
        if (scenario === "cleanup") stop();
        settle();
        await vi.advanceTimersByTimeAsync(0);
        expect(refresh).toHaveBeenCalledTimes(scenario === "restore" ? 1 : 0);
        await vi.advanceTimersByTimeAsync(100);
        expect(refresh).toHaveBeenCalledTimes(scenario === "cleanup" ? 0 : scenario === "restore" ? 2 : 1);
    }
    finally
    {
        stop();
    }
    expect(vi.getTimerCount()).toBe(0);
});
