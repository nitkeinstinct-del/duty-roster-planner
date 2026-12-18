import type { Config, Person } from './engineClient';

const DAY_MS = 86_400_000;
export const MAX_PERIODS = 31;
export type Period = { id: string; fromDate: string; toDate: string; arrivalTime: string; departureTime?: string };
export type PersonRow = { id: string; name: string; mode: 'legacy' | 'calendar'; leaveText: string; periods: Period[] };
export type FieldErrors = Record<string, string>;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export const isoDay = (value: string) => {
    if (!DATE.test(value) || value.startsWith('0000')) return null;
    const n = Date.parse(`${value}T00:00:00Z`);
    return Number.isFinite(n) && new Date(n).toISOString().slice(0, 10) === value ? n : null;
};
export const dateAt = (start: number, offset: number) => new Date(start + offset * DAY_MS).toISOString().slice(0, 10);
export const labelDate = (date: string) => date.split('-').reverse().join('.');
export const makePerson = (id: string, name = '', leaveText = ''): PersonRow => ({ id, name, leaveText, mode: 'legacy', periods: [] });

export function migratePeople(text: string): PersonRow[] {
    return text.split('\n').map((line) => line.trim()).filter(Boolean).map((line, i) => {
        const [name, leaveText = ''] = line.split(':');
        return makePerson(`legacy-${i}`, name.trim(), leaveText.trim());
    });
}

export const daysOff = (text: string) => text.trim().split(/[ ,]+/).filter(Boolean).map((token) => parseInt(token, 10) - 1).filter(Number.isFinite);

export function parseAvailability(rows: PersonRow[], cfg: Config) {
    const errors: FieldErrors = {};
    const inputDate = cfg.startDate ?? '';
    const day = isoDay(inputDate);
    const needsDate = rows.some((p) => p.mode === 'calendar');
    const maxDate = isoDay('9999-12-31')!;
    if ((inputDate || needsDate) && day === null) errors.startDate = 'יש לבחור תאריך התחלה תקין ללוח.';
    if (day !== null && day + (cfg.days - 1) * DAY_MS > maxDate) errors.startDate = 'טווח הלוח חורג מהתאריך האחרון הנתמך.';
    const firstWeekday = day === null ? cfg.firstWeekday : new Date(day).getUTCDay();
    const people: Person[] = [];
    for (const p of rows) {
        const prefix = p.id;
        const name = p.name.trim();
        if (!name || Array.from(name).length > 60) errors[`${prefix}.name`] = 'יש להזין שם בדוי באורך 1 עד 60 תווים.';
        if (p.mode === 'legacy') {
            const leave = daysOff(p.leaveText);
            if (leave.length > 62 || leave.some((d) => d < 0 || d >= cfg.days)) errors[`${prefix}.leave`] = 'ימי ההיעדרות צריכים להיות בטווח הלוח.';
            people.push({ name, leave });
            continue;
        }
        const ranges: { from: string; to: string; id: string }[] = [];
        for (const period of p.periods) {
            const key = `${prefix}.${period.id}`;
            const from = isoDay(period.fromDate), to = isoDay(period.toDate);
            if (from === null) errors[`${key}.fromDate`] = 'יש לבחור תאריך התחלה תקין.';
            if (to === null) errors[`${key}.toDate`] = 'יש לבחור תאריך סיום תקין.';
            if (period.arrivalTime && !TIME.test(period.arrivalTime)) errors[`${key}.arrivalTime`] = 'יש להזין שעת הגעה תקינה.';
            const departure = period.departureTime || '';
            if (departure && !TIME.test(departure)) errors[`${key}.departureTime`] = 'יש להזין שעת עזיבה תקינה.';
            else if (departure && from !== null && from === to && departure <= (period.arrivalTime || '00:00')) errors[`${key}.departureTime`] = 'שעת העזיבה חייבת להיות אחרי שעת ההגעה באותו יום.';
            if (from !== null && to !== null) {
                if (from > to) errors[`${key}.toDate`] = 'תאריך הסיום לא יכול להיות לפני תאריך ההתחלה.';
                else ranges.push({ from: period.fromDate, to: period.toDate, id: period.id });
            }
        }
        let end = '';
        for (const range of ranges.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to))) {
            if (range.from <= end) errors[`${prefix}.${range.id}.fromDate`] = 'תקופות נוכחות לא יכולות לחפוף.';
            if (range.to > end) end = range.to;
        }
        people.push({ name, mode: 'calendar', periods: p.periods.map(({ fromDate, toDate, arrivalTime, departureTime }) => ({ fromDate, toDate, ...(arrivalTime ? { arrivalTime } : {}), ...(departureTime ? { departureTime } : {}) })) });
    }
    // An empty date means the legacy request has no calendar date.
    const { startDate: _, ...rest } = cfg;
    const config = { ...rest, firstWeekday, ...(inputDate ? { startDate: inputDate } : {}) };
    return { config, people, errors, start: errors.startDate ? null : day };
}
