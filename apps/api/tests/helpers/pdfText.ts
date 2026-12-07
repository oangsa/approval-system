import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

export interface IParsedPdfText
{
    numPages: number;
    pages: string[];
    fullText: string;
}

export async function extractPdfText(bytes: Uint8Array): Promise<IParsedPdfText>
{
    const data = new Uint8Array(bytes.byteLength);
    data.set(bytes);
    const loadingTask = getDocument({ data, verbosity: 0 });
    const document = await loadingTask.promise;
    try
    {
        const pages: string[] = [];
        for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++)
        {
            const page = await document.getPage(pageNumber);
            const content = await page.getTextContent();
            const text = content.items
                .map((item) => ("str" in item ? item.str : ""))
                .join(" ")
                .replace(/\s+/g, " ")
                .trim();
            pages.push(text.normalize("NFC").replace(/\u0E4D([\u0E48-\u0E4B])?\u0E32/g, "$1\u0E33"));
        }
        return {
            numPages: document.numPages,
            pages,
            fullText: pages.join("\n"),
        };
    }
    finally
    {
        await loadingTask.destroy();
    }
}
