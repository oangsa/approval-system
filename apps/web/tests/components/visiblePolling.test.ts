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
