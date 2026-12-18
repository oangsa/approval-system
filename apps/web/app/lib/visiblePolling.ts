type Poll = () => void | Promise<void>;

/** Skip busy ticks. Coalesce visibility restores into one refresh after settlement.
 * Callbacks own error reporting. A failure leaves the next tick eligible to retry.
 */
export function startVisiblePolling(intervalMs: number, initial: Poll, refresh: Poll): () => void
{
    let timer: number | undefined;
    let busy = false;
    let pendingRestore = false;

    async function run(poll: Poll): Promise<void>
    {
        if (busy || timer === undefined || document.visibilityState !== "visible") return;
        busy = true;
        try
        {
            const result = poll();
            if (result) await result;
        }
        catch
        {
            return;
        }
        finally
        {
            busy = false;
            if (pendingRestore)
            {
                pendingRestore = false;
                void run(refresh);
            }
        }
    }

    function stop(): void
    {
        window.clearInterval(timer);
        timer = undefined;
        pendingRestore = false;
    }

    function update(poll: Poll): void
    {
        stop();
        if (document.visibilityState === "visible")
        {
            timer = window.setInterval(() => void run(refresh), intervalMs);
            if (busy) pendingRestore = true;
            else void run(poll);
        }
    }

    const onVisibilityChange = () => update(refresh);
    document.addEventListener("visibilitychange", onVisibilityChange);
    update(initial);
    return () =>
    {
        document.removeEventListener("visibilitychange", onVisibilityChange);
        stop();
    };
}
