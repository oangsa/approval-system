export function startVisiblePolling(intervalMs: number, initial: () => void, refresh: () => void): () => void
{
    let timer: number | undefined;

    function stop(): void
    {
        window.clearInterval(timer);
        timer = undefined;
    }

    function update(poll: () => void): void
    {
        stop();
        if (document.visibilityState === "visible")
        {
            timer = window.setInterval(() =>
            {
                if (document.visibilityState === "visible") refresh();
            }, intervalMs);
            poll();
        }
    }

    const onVisibilityChange = () => update(refresh);
    update(initial);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () =>
    {
        document.removeEventListener("visibilitychange", onVisibilityChange);
        stop();
    };
}
