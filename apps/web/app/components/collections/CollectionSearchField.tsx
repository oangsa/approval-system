import { useId } from "react";
import { Search } from "lucide-react";
import { Input, type IInputProps } from "~/components/ui/input";
import { cn } from "~/lib/utils";

interface ICollectionSearchFieldProps extends IInputProps
{
    label: string;
}

export function CollectionSearchField({ label, id, className, ...props }: ICollectionSearchFieldProps)
{
    const generatedId = useId();
    const inputId = id ?? generatedId;

    return <div className="grid min-w-0 flex-1 basis-52 gap-1.5 text-sm font-medium">
        <label htmlFor={inputId}>{label}</label>
        <div className="relative">
            <Search aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3 my-auto size-4 text-muted-foreground" />
            <Input id={inputId} {...props} className={cn("min-h-11 pl-9 md:min-h-9", className)} />
        </div>
    </div>;
}
