import { useHydrated } from "~/lib/useHydrated";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { loginRequestSchema } from "@workflow/contracts";
import { ZodError } from "zod";
import { isApiFailure } from "~/api/errors";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { translate, useI18n, type Locale, type TranslationKey } from "~/lib/i18n";
import { presentLocalizedFailure } from "~/lib/i18n/errors";
import { cn } from "~/lib/utils";

export interface ILoginFormProps
{
    onSubmit(credentials: { email: string; password: string }): Promise<void>;
}

interface ILoginFeedback
{
    message: string;
    requestId?: string;
    muted?: boolean;
}

type FieldErrors = Partial<Record<"email" | "password", TranslationKey>>;

function isAbortError(cause: unknown): boolean
{
    if (cause instanceof Error && cause.name === "AbortError")
    {
        return true;
    }
    if (isApiFailure(cause) && cause.cause instanceof Error && cause.cause.name === "AbortError")
    {
        return true;
    }
    return false;
}

function presentLoginFailure(cause: unknown, locale: Locale): ILoginFeedback
{
    if (cause instanceof ZodError)
    {
        return { message: translate(locale, "auth.login.errorValidation") };
    }
    if (isApiFailure(cause))
    {
        if (cause.status === 401)
        {
            return { message: translate(locale, "auth.login.errorCredentials") };
        }
        if (cause.status === 429)
        {
            return {
                message: translate(locale, "auth.login.errorRateLimited"),
                ...(cause.requestId ? { requestId: cause.requestId } : {}),
            };
        }
        if (cause.status === 400 || cause.status === 422)
        {
            return {
                message: translate(locale, "auth.login.errorValidation"),
                ...(cause.requestId ? { requestId: cause.requestId } : {}),
            };
        }
        if (cause.kind === "http")
        {
            return {
                message: presentLocalizedFailure(cause, translate(locale, "errors.UNKNOWN"), locale).message,
                ...(cause.requestId ? { requestId: cause.requestId } : {}),
            };
        }
        return {
            message: presentLocalizedFailure(cause, translate(locale, "auth.login.errorNetwork"), locale).message,
            muted: true,
            ...(cause.requestId ? { requestId: cause.requestId } : {}),
        };
    }
    return {
        message: presentLocalizedFailure(cause, translate(locale, "auth.login.errorNetwork"), locale).message,
        muted: true,
    };
}

export function LoginForm({ onSubmit }: ILoginFormProps)
{
    const { locale, t } = useI18n();
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [revealed, setRevealed] = useState(false);
    const [busy, setBusy] = useState(false);
    const hydrated = useHydrated();
    const [failure, setFailure] = useState<{ cause: unknown } | null>(null);
    const [fields, setFields] = useState<FieldErrors>({});
    const emailRef = useRef<HTMLInputElement>(null);
    const passwordRef = useRef<HTMLInputElement>(null);
    const mountedRef = useRef(true);
    const submitEpochRef = useRef(0);

    useEffect(() =>
    {
        mountedRef.current = true;
        return () =>
        {
            mountedRef.current = false;
            submitEpochRef.current += 1;
        };
    }, []);

    async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void>
    {
        event.preventDefault();
        if (busy) return;
        setFailure(null);
        const result = loginRequestSchema.safeParse({ email, password });
        if (!result.success)
        {
            const next: FieldErrors = {};
            for (const issue of result.error.issues)
            {
                if (issue.path[0] === "email") next.email = "auth.login.emailError";
                if (issue.path[0] === "password") next.password = "auth.login.passwordError";
            }
            setFields(next);
            (next.email ? emailRef : passwordRef).current?.focus();
            return;
        }
        setFields({});
        setBusy(true);
        const epoch = submitEpochRef.current;
        try
        {
            await onSubmit(result.data);
        }
        catch (cause)
        {
            if (!mountedRef.current || epoch !== submitEpochRef.current)
            {
                return;
            }
            if (isAbortError(cause))
            {
                return;
            }
            setFailure({ cause: cause ?? new Error("Request failed") });
        }
        finally
        {
            if (mountedRef.current && epoch === submitEpochRef.current)
            {
                setBusy(false);
            }
        }
    }
    const feedback = failure ? presentLoginFailure(failure.cause, locale) : null;
    return (
        <form method="post" onSubmit={(event) => void handleSubmit(event)} noValidate className="space-y-4">
            <div className="space-y-1.5">
                <label htmlFor="login-email" className="text-sm font-medium">{t("auth.login.emailLabel")}</label>
                <Input ref={emailRef} id="login-email" name="email" type="email" autoComplete="email" required value={email}
                    onChange={(event) =>
                    {
                        setEmail(event.target.value);
                        setFields((old) => ({ ...old, email: undefined }));
                    }}
                    aria-invalid={Boolean(fields.email) || undefined} aria-describedby={fields.email ? "login-email-error" : undefined} />
                {fields.email && <p id="login-email-error" className="text-sm text-destructive">{t(fields.email)}</p>}
            </div>
            <div className="space-y-1.5">
                <label htmlFor="login-password" className="text-sm font-medium">{t("auth.login.passwordLabel")}</label>
                <div className="relative">
                    <Input ref={passwordRef} id="login-password" name="password" type={revealed ? "text" : "password"} autoComplete="current-password" required value={password}
                        onChange={(event) =>
                        {
                            setPassword(event.target.value);
                            setFields((old) => ({ ...old, password: undefined }));
                        }}
                        aria-invalid={Boolean(fields.password) || undefined} aria-describedby={fields.password ? "login-password-error" : undefined} className="pr-10" />
                    <Button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:bg-secondary" aria-label={revealed ? t("auth.login.hidePassword") : t("auth.login.showPassword")} aria-pressed={revealed} onClick={() => setRevealed((value) => !value)}>
                        {revealed ? <EyeOff aria-hidden="true" className="h-4 w-4" /> : <Eye aria-hidden="true" className="h-4 w-4" />}
                    </Button>
                </div>
                {fields.password && <p id="login-password-error" className="text-sm text-destructive">{t(fields.password)}</p>}
            </div>
            {feedback && <div id="login-error" role="alert" className={cn("space-y-1 text-sm", feedback.muted ? "text-muted-foreground" : "text-destructive")}><p>{feedback.message}</p>{feedback.requestId && <p className="text-muted-foreground">{t("collection.requestId")} <span className="select-all">{feedback.requestId}</span></p>}</div>}
            <Button type="submit" disabled={!hydrated || busy} aria-busy={busy} className="flex w-full items-center justify-center gap-2 bg-primary px-4 py-2 text-primary-foreground hover:opacity-90">
                {busy && <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />}{busy ? t("auth.login.submitting") : t("auth.login.submit")}
            </Button>
        </form>
    );
}
