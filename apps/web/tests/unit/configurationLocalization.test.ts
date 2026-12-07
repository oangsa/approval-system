import { expect, test, vi } from "vitest";
import { formatSelectionLabel, lookupConfiguration, lookupSelection } from "../../app/services/configurationService";
import { readAdminRequestType, searchAdminRequestTypes } from "../../app/services/requestTypeService";
import { translate } from "../../app/lib/i18n";

vi.mock("../../app/services/requestTypeService", () => ({
    readAdminRequestType: vi.fn(),
    searchAdminRequestTypes: vi.fn(),
}));

test("configuration type lookups use the selected locale with English fallback", async () =>
{
    vi.mocked(searchAdminRequestTypes).mockResolvedValue({
        items: [
            { id: "one", code: "ONE", name: { en: "One", th: "หนึ่ง" } },
            { id: "two", code: "TWO", name: { en: "Two" } },
        ],
        pagination: { currentPage: 1, pageSize: 10, totalPages: 1, totalCount: 2, hasPrevious: false, hasNext: false },
    } as Awaited<ReturnType<typeof searchAdminRequestTypes>>);
    vi.mocked(readAdminRequestType).mockResolvedValue({ code: "ONE", draft: { name: { en: "One", th: "หนึ่ง" } } } as Awaited<ReturnType<typeof readAdminRequestType>>);

    const result = await lookupConfiguration("types", "", 1, undefined, 7, "th");
    expect(result.items.map((item) => item.label)).toEqual(["ONE — หนึ่ง", "TWO — Two"]);
    expect(result.items.map((item) => formatSelectionLabel(item, "en"))).toEqual(["ONE — One", "TWO — Two"]);
    expect(result.items.map((item) => formatSelectionLabel(item, "th"))).toEqual(["ONE — หนึ่ง", "TWO — Two"]);
    const selection = await lookupSelection("types", "one", undefined, 7, "th");
    expect(selection.label).toBe("ONE — หนึ่ง");
    expect(formatSelectionLabel(selection, "en")).toBe("ONE — One");
    expect(formatSelectionLabel(selection, "th")).toBe("ONE — หนึ่ง");
    expect((await lookupSelection("types", "one")).label).toBe("ONE — One");
    expect(formatSelectionLabel({ id: "missing", label: "", labelKey: "admin.chooseAgain" }, "th")).toBe(translate("th", "admin.chooseAgain"));
});
