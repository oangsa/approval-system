import {
    createRemoteJWKSet,
    errors,
    importJWK,
    jwtVerify,
    type JWK,
    type JWTPayload,
    type JWTVerifyGetKey,
    type RemoteJWKSetOptions,
} from "jose";
import type { ISchedulerIdentity, ISchedulerIdentityVerifier } from "../../Domains/Sla/Ports";
import { SchedulerIdentityError } from "../../Domains/Sla/SchedulerIdentityError";

export const GOOGLE_OIDC_JWKS_URL = new URL("https://www.googleapis.com/oauth2/v3/certs");
const TRUSTED_GOOGLE_ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
const ALLOWED_OIDC_ALGORITHMS = ["RS256", "ES256"];
const MAX_CLOCK_TOLERANCE_SECONDS = 30;
const TRANSIENT_NETWORK_CODES = new Set([
    "ECONNREFUSED",
    "ECONNRESET",
    "ETIMEDOUT",
    "ENOTFOUND",
    "EHOSTUNREACH",
    "ERR_JWKS_TIMEOUT",
]);

export interface ISchedulerIdentityVerifierOptions
{
    audience?: string;
    serviceAccountEmail?: string;
    jwksUrl?: URL;
    jwksOptions?: RemoteJWKSetOptions;
    keyResolver?: JWTVerifyGetKey;
    publicJwk?: JWK;
    now?: () => Date;
}

function isTransientJwksError(error: unknown): boolean
{
    if (error instanceof errors.JWKSTimeout || error instanceof TypeError)
    {
        return true;
    }
    if (error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError"))
    {
        return true;
    }
    if (error instanceof Error && /Expected 200 OK/i.test(error.message))
    {
        return true;
    }
    let current: unknown = error;
    for (let depth = 0; depth < 5 && current && typeof current === "object"; depth++)
    {
        const candidate = current as { code?: unknown; cause?: unknown };
        if (typeof candidate.code === "string" && TRANSIENT_NETWORK_CODES.has(candidate.code))
        {
            return true;
        }
        current = candidate.cause;
    }
    return false;
}

export class SchedulerIdentityVerifier implements ISchedulerIdentityVerifier
{
    private readonly audience?: string;
    private readonly serviceAccountEmail?: string;
    private readonly now: () => Date;
    private readonly getKey: JWTVerifyGetKey;

    constructor(options: ISchedulerIdentityVerifierOptions)
    {
        this.audience = options.audience?.trim() || undefined;
        this.serviceAccountEmail = options.serviceAccountEmail?.trim() || undefined;
        this.now = options.now ?? (() => new Date());

        if (options.keyResolver)
        {
            this.getKey = options.keyResolver;
        }
        else if (options.publicJwk)
        {
            const keyPromise = importJWK(options.publicJwk, options.publicJwk.alg);
            this.getKey = () => keyPromise;
        }
        else
        {
            this.getKey = createRemoteJWKSet(options.jwksUrl ?? GOOGLE_OIDC_JWKS_URL, options.jwksOptions);
        }
    }

    public async Verify(authorizationHeader: string | null): Promise<ISchedulerIdentity>
    {
        if (!this.audience || !this.serviceAccountEmail)
        {
            throw new SchedulerIdentityError("IDENTITY_UNAVAILABLE");
        }

        const match = /^Bearer ([^\s]+)$/i.exec(authorizationHeader ?? "");
        if (!match)
        {
            throw new SchedulerIdentityError("INVALID_IDENTITY");
        }

        let payload: JWTPayload;
        try
        {
            const verified = await jwtVerify(match[1]!, this.getKey, {
                algorithms: ALLOWED_OIDC_ALGORITHMS,
                issuer: TRUSTED_GOOGLE_ISSUERS,
                clockTolerance: MAX_CLOCK_TOLERANCE_SECONDS,
                currentDate: this.now(),
                requiredClaims: ["exp", "sub"],
            });
            payload = verified.payload;
        }
        catch (error)
        {
            if (isTransientJwksError(error))
            {
                throw new SchedulerIdentityError("IDENTITY_UNAVAILABLE");
            }
            if (error instanceof errors.JOSEError)
            {
                throw new SchedulerIdentityError("INVALID_IDENTITY");
            }
            throw new SchedulerIdentityError("INVALID_IDENTITY");
        }

        const audienceMatches = typeof payload.aud === "string"
            ? payload.aud === this.audience
            : Array.isArray(payload.aud) && payload.aud.length === 1 && payload.aud[0] === this.audience;
        if (!audienceMatches)
        {
            throw new SchedulerIdentityError("DISALLOWED_IDENTITY");
        }

        const email = payload.email;
        const emailVerified = payload.email_verified;
        if (
            emailVerified !== true
            || typeof email !== "string"
            || email.toLowerCase() !== this.serviceAccountEmail.toLowerCase()
        )
        {
            throw new SchedulerIdentityError("DISALLOWED_IDENTITY");
        }

        if (typeof payload.sub !== "string" || payload.sub.length === 0)
        {
            throw new SchedulerIdentityError("INVALID_IDENTITY");
        }

        return { subject: payload.sub, email };
    }
}
