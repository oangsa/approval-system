const DEFAULT_DOWNLOAD_FILE_NAME = "request-report.pdf";
const WINDOWS_RESERVED_CHARS = /[<>:"/\\|?*]/g;
const WINDOWS_RESERVED_DEVICE_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

export function sanitizeDownloadFileName(name: string): string
{
    const baseName = name.replace(/^.*[/\\]/, "");
    let withoutControl = "";
    for (const ch of baseName)
    {
        const code = ch.charCodeAt(0);
        if (code >= 0x20 && (code < 0x7f || code > 0x9f))
        {
            withoutControl += ch;
        }
    }
    const clean = withoutControl
        .replace(WINDOWS_RESERVED_CHARS, "")
        .trim()
        .replace(/^\.+/, "")
        .replace(/[.\s]+$/, "");
    if (!clean || WINDOWS_RESERVED_DEVICE_NAMES.test(clean))
    {
        return "";
    }
    return clean;
}

export function parseContentDispositionFileName(
    header: string | null,
    fallbackFileName = DEFAULT_DOWNLOAD_FILE_NAME,
    defaultFallback = DEFAULT_DOWNLOAD_FILE_NAME,
): string
{
    if (header)
    {
        const extMatch = /filename\*\s*=\s*(?:"([^"]+)"|([^;\s]+))/i.exec(header);
        const extRaw = extMatch?.[1] ?? extMatch?.[2];
        if (extRaw)
        {
            const parts = /^[^']*'[^']*'(.*)$/.exec(extRaw);
            const encoded = parts ? parts[1]! : extRaw;
            try
            {
                const decoded = sanitizeDownloadFileName(decodeURIComponent(encoded));
                if (decoded)
                {
                    return decoded;
                }
            }
            catch
            {
                // Fall back to quoted filename or caller fallback if percent-encoding is malformed.
            }
        }

        const basicMatch = /filename\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^;\s]+))/i.exec(header);
        const basicRaw = basicMatch?.[1] ?? basicMatch?.[2];
        if (basicRaw)
        {
            const unescaped = sanitizeDownloadFileName(basicRaw.replace(/\\(.)/g, "$1"));
            if (unescaped)
            {
                return unescaped;
            }
        }
    }

    return sanitizeDownloadFileName(fallbackFileName) || sanitizeDownloadFileName(defaultFallback) || DEFAULT_DOWNLOAD_FILE_NAME;
}

export function triggerBrowserDownload(blob: Blob, fileName: string): void
{
    const safeName = sanitizeDownloadFileName(fileName) || DEFAULT_DOWNLOAD_FILE_NAME;
    const objectUrl = URL.createObjectURL(blob);
    let anchor: HTMLAnchorElement | null = null;
    try
    {
        anchor = document.createElement("a");
        anchor.href = objectUrl;
        anchor.download = safeName;
        anchor.style.display = "none";
        document.body.appendChild(anchor);
        anchor.click();
    }
    finally
    {
        anchor?.remove();
        URL.revokeObjectURL(objectUrl);
    }
}
