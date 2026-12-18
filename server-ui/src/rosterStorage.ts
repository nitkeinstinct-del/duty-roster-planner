import { migratePeople, type PersonRow } from './availability';
import type { Config } from './engineClient';

export type TaskRow = { name: string; req: number; allDay: boolean; from: string; to: string; shiftLen: number; daysText: string; restBefore?: number; restAfter?: number };
export type Saved = { rows: PersonRow[]; taskRows: TaskRow[]; maxRest: boolean; cfg: Config };
export const STORAGE_KEY = 'roster-input.v2';
const obj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === 'string';
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const bool = (v: unknown): v is boolean => typeof v === 'boolean';
const array = <T>(v: unknown, check: (item: unknown) => item is T): v is T[] => Array.isArray(v) && v.every(check);
const task = (v: unknown): v is TaskRow => obj(v) && str(v.name) && str(v.from) && str(v.to) && str(v.daysText) && num(v.req) && num(v.shiftLen) && bool(v.allDay) && (v.restBefore === undefined || num(v.restBefore)) && (v.restAfter === undefined || num(v.restAfter));
const config = (v: unknown): v is Config => obj(v) && num(v.days) && Number.isInteger(v.days) && v.days >= 1 && v.days <= 31 && num(v.minRest) && num(v.comfortRest) && num(v.balance) && num(v.firstWeekday) && array(v.weekendDays, num) && num(v.seed) && num(v.iterations) && (v.startDate === undefined || str(v.startDate));
const person = (v: unknown): v is PersonRow => obj(v) && str(v.id) && str(v.name) && str(v.leaveText) && (v.mode === 'legacy' || v.mode === 'calendar') && Array.isArray(v.periods) && v.periods.length <= 31 && v.periods.every((p: unknown) => obj(p) && str(p.id) && str(p.fromDate) && str(p.toDate) && str(p.arrivalTime) && (p.departureTime === undefined || str(p.departureTime))) && new Set(v.periods.map((p) => p.id)).size === v.periods.length;

export function readSaved(storage: Pick<Storage, 'getItem'>, initial: Saved): Saved {
    const current = storage.getItem(STORAGE_KEY);
    const legacy = current === null ? storage.getItem('roster-input.v1') : null;
    if (current === null && legacy === null) return initial;
    const value: unknown = JSON.parse(current ?? legacy!);
    if (!obj(value) || !config(value.cfg) || !bool(value.maxRest) || !array(value.taskRows, task)) throw new Error('Invalid saved roster');
    const base = { cfg: value.cfg, maxRest: value.maxRest, taskRows: value.taskRows };
    if (current === null && str(value.peopleText)) return { ...base, rows: migratePeople(value.peopleText) };
    if (current !== null && array(value.rows, person) && new Set(value.rows.map((p) => p.id)).size === value.rows.length) return { ...base, rows: value.rows };
    throw new Error('Invalid saved people');
}
