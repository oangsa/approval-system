export const BUSINESS_TIMEZONE = "Asia/Bangkok";
export const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;
export const BUSINESS_START_MINUTE = 9 * 60;
export const BUSINESS_END_MINUTE = 17 * 60;
export const BUSINESS_MINUTES_PER_DAY = 480;

const MS_PER_MINUTE = 60 * 1000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const BUSINESS_START_MS = BUSINESS_START_MINUTE * MS_PER_MINUTE;
const BUSINESS_END_MS = BUSINESS_END_MINUTE * MS_PER_MINUTE;
const BUSINESS_DAY_MS = BUSINESS_MINUTES_PER_DAY * MS_PER_MINUTE;
const BUSINESS_DAYS_PER_WEEK = 5;

// Pure Bangkok business-time calculation (Mon-Fri, 09:00-17:00, no DST, no holidays) in O(1) time.
export function businessDueAt(start: Date, minutes: number): Date
{
    if (!Number.isFinite(minutes) || minutes <= 0)
    {
        return new Date(start.getTime());
    }

    const bangkok = new Date(start.getTime() + BANGKOK_OFFSET_MS);
    let dayStartUtcMs = Date.UTC(bangkok.getUTCFullYear(), bangkok.getUTCMonth(), bangkok.getUTCDate());
    const day = bangkok.getUTCDay();
    let msOfDay = bangkok.getTime() - dayStartUtcMs;
    let weekdayIndex: number;

    if (day === 6)
    {
        dayStartUtcMs += 2 * MS_PER_DAY;
        weekdayIndex = 0;
        msOfDay = BUSINESS_START_MS;
    }
    else if (day === 0)
    {
        dayStartUtcMs += MS_PER_DAY;
        weekdayIndex = 0;
        msOfDay = BUSINESS_START_MS;
    }
    else if (msOfDay < BUSINESS_START_MS)
    {
        weekdayIndex = day - 1;
        msOfDay = BUSINESS_START_MS;
    }
    else if (msOfDay >= BUSINESS_END_MS)
    {
        dayStartUtcMs += (day === 5 ? 3 : 1) * MS_PER_DAY;
        weekdayIndex = day === 5 ? 0 : day;
        msOfDay = BUSINESS_START_MS;
    }
    else
    {
        weekdayIndex = day - 1;
    }

    const remainingMs = minutes * MS_PER_MINUTE;
    const remainingInDayMs = BUSINESS_END_MS - msOfDay;
    if (remainingMs <= remainingInDayMs)
    {
        return new Date(dayStartUtcMs + msOfDay + remainingMs - BANGKOK_OFFSET_MS);
    }

    const leftoverMs = remainingMs - remainingInDayMs;
    const fullDays = Math.floor(leftoverMs / BUSINESS_DAY_MS);
    const remainderMs = leftoverMs - fullDays * BUSINESS_DAY_MS;
    const businessDaysToAdvance = remainderMs === 0 ? fullDays : fullDays + 1;
    const finalOffsetMs = remainderMs === 0 ? BUSINESS_DAY_MS : remainderMs;

    const targetWeekdayTotal = weekdayIndex + businessDaysToAdvance;
    const calendarDaysToAdd = Math.floor(targetWeekdayTotal / BUSINESS_DAYS_PER_WEEK) * 7
        + (targetWeekdayTotal % BUSINESS_DAYS_PER_WEEK)
        - weekdayIndex;

    return new Date(dayStartUtcMs + calendarDaysToAdd * MS_PER_DAY + BUSINESS_START_MS + finalOffsetMs - BANGKOK_OFFSET_MS);
}

export function isTaskOverdue(status: string, dueAt: Date | null, now: Date): boolean
{
    return status === "ACTIONABLE" && dueAt !== null && now.getTime() >= dueAt.getTime();
}
