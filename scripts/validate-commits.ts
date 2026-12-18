import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const subjectPattern = /^(feat|fix|docs|chore|refactor|test|perf|ci|revert)\(([a-z][a-z0-9]*(?:-[a-z0-9]+)*)\): \S.*$/;
const forbiddenScopes = new Set(["all", "misc", "core"]);

export function validateSubject(subject: string): string | undefined
{
    if (/^Merge (?:pull request #\d+ from |(?:remote-tracking )?branch |branches |tag ).+/.test(subject))
    {
        return;
    }

    const match = subjectPattern.exec(subject);
    if (!match?.[2] || subject.trimEnd() !== subject)
    {
        return "Expected an approved type, lowercase kebab-case scope and message: type(scope): message";
    }
    if (forbiddenScopes.has(match[2]))
    {
        return "Choose a specific subsystem scope";
    }
    if ([...subject].length > 72)
    {
        return "Subject exceeds 72 characters";
    }
    if (subject.endsWith("."))
    {
        return "Remove the trailing period";
    }
}

function readSubjects(args: string[]): string[]
{
    const [mode, value] = args;
    if (args.length === 2 && value)
    {
        if (mode === "--file")
        {
            return [readFileSync(value, "utf8").split(/\r?\n/, 1)[0] ?? ""];
        }
        if (mode === "--range")
        {
            const log = execFileSync("git", ["log", "--format=%s", "--end-of-options", value, "--"], { encoding: "utf8" });
            return log ? log.slice(0, -1).split("\n") : [];
        }
    }
    throw new Error("Usage: npm run check:commits -- --file <path> | --range <revision-range>");
}

if (import.meta.main)
{
    try
    {
        const subjects = readSubjects(process.argv.slice(2));
        for (const subject of subjects)
        {
            const error = validateSubject(subject);
            if (error)
            {
                console.error(`${subject}: ${error}`);
                process.exitCode = 1;
            }
        }
        console.log(`Processed ${subjects.length} commit subjects.`);
    }
    catch (error)
    {
        console.error(error instanceof Error ? error.message : error);
        process.exitCode = 1;
    }
}
