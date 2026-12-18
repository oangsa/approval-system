import { expect, test } from "vitest";
import { validateSubject } from "../../../../scripts/validate-commits";

test.each(["feat", "fix", "docs", "chore", "refactor", "test", "perf", "ci", "revert"])("accepts %s", (type) =>
{
    expect(validateSubject(`${type}(request-api): add decision checks`)).toBeUndefined();
});

test.each([
    "style(ui): align labels",
    "build(api): package server",
    "feat(all): add forms",
    "fix(misc): update tests",
    "test(core): cover rules",
    "fix(UI): align labels",
    "fix(web_app): align labels",
    "fix(web--app): align labels",
    "fix(-web): align labels",
    "fix(web-): align labels",
    "fix(ui): align labels.",
    "fix(ui): ",
    "fix: align labels",
    "",
])("rejects invalid subject %s", (subject) =>
{
    expect(validateSubject(subject)).toBeDefined();
});

test("allows exactly 72 characters", () =>
{
    const subject = "fix(ui): add ".padEnd(72, "x");
    expect(validateSubject(subject)).toBeUndefined();
    expect(validateSubject(subject + "x")).toBeDefined();
});

test.each(["Merge pull request #123 from org/feature", "Merge branch 'dev' into staging"])("skips %s", (subject) =>
{
    expect(validateSubject(subject)).toBeUndefined();
});
