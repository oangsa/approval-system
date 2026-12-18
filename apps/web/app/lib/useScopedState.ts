import { useState } from "react";

export function useScopedState<T>(scope: string, initial: T)
{
    const [previousScope, setPreviousScope] = useState(scope);
    const [value, setValue] = useState<T>(initial);
    if (previousScope !== scope)
    {
        setPreviousScope(scope);
        setValue(initial);
    }
    return [value, setValue] as const;
}
