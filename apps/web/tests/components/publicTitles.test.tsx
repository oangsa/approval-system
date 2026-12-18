import { render } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { expect, test, vi } from "vitest";
import Home from "../../app/routes/home";
import Login from "../../app/routes/auth/login";
import InvalidUrl from "../../app/routes/invalid-url";
import Unauthorized from "../../app/routes/unauthorized";
import { translate } from "../../app/lib/i18n";

vi.mock("../../app/modules/auth/sessionContext", () => ({
    useSession: () => ({ status: "anonymous", generation: 1 }),
}));

test.each([
    [Home, "home.title"],
    [Login, "auth.login.documentTitle"],
    [InvalidUrl, "root.invalidUrl"],
    [Unauthorized, "unauthorized.documentTitle"],
] as const)("updates %s title only on the client", (Page, key) =>
{
    const page = <MemoryRouter><Page /></MemoryRouter>;
    const previous = document.title;
    try
    {
        document.title = "SSR";
        expect(renderToString(page)).toBeTruthy();
        expect(document.title).toBe("SSR");
        render(page);
        expect(document.title).toBe(translate("en", key));
    }
    finally
    {
        document.title = previous;
    }
});
