// @vitest-environment-options {"url":"https://localhost/"}
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { PreferencesProvider, usePreferences } from "../../app/modules/preferences/preferencesContext";

function PreferenceButtons()
{
    const { setLanguage, setTheme } = usePreferences();
    return <><button onClick={() => setTheme("dark")}>Theme</button><button onClick={() => setLanguage("th")}>Language</button></>;
}

test("HTTPS preference updates write Secure cookies", () =>
{
    const cookie = vi.spyOn(document, "cookie", "set");
    render(<PreferencesProvider initialLanguage="en" detectClientLanguage={false}><PreferenceButtons /></PreferencesProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Theme" }));
    fireEvent.click(screen.getByRole("button", { name: "Language" }));
    expect(cookie).toHaveBeenCalledWith("workflow_theme=dark; Path=/; Max-Age=31536000; SameSite=Lax; Secure");
    expect(cookie).toHaveBeenCalledWith("workflow_lang=th; Path=/; Max-Age=31536000; SameSite=Lax; Secure");
    cookie.mockRestore();
});
