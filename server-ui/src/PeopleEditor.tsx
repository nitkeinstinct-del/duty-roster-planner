import React from 'react';
import type { PresenceDay } from './engineClient';
import { MAX_PERIODS, dateAt, labelDate, makePerson, type FieldErrors, type PersonRow, type Period } from './availability';

export function FieldError({ field, message }: { field: string; message?: string }) {
    return message ? <small className="rp-field-error" id={`${field}-error`}>{message}</small> : null;
}

export const errorAttrs = (field: string, errors: FieldErrors) => ({
    'aria-invalid': errors[field] ? true : undefined,
    'aria-describedby': errors[field] ? `${field}-error` : undefined,
});

export function PeopleEditor({ rows, errors, onChange }: { rows: PersonRow[]; errors: FieldErrors; onChange: (rows: PersonRow[]) => void }) {
    const edit = (id: string, patch: Partial<PersonRow>) => onChange(rows.map((p) => p.id === id ? { ...p, ...patch } : p));
    const periodField = (p: PersonRow, i: number, period: Period, k: 'fromDate' | 'toDate' | 'arrivalTime' | 'departureTime', title: string) => {
        const field = `${p.id}.${period.id}.${k}`;
        return <label className="rp-av-field">{title}
            <input className="rp-i" type={k.endsWith('Time') ? 'time' : 'date'} value={period[k] ?? ''} aria-label={`${title}, תקופה ${i + 1}, ${p.name || 'ללא שם'}`} {...errorAttrs(field, errors)}
                onChange={(e) => edit(p.id, { periods: p.periods.map((q) => q.id === period.id ? { ...q, [k]: e.target.value } : q) })} />
            <FieldError field={field} message={errors[field]} />
        </label>;
    };
    return <section aria-labelledby="roster-people-heading">
        <h3 id="roster-people-heading">אנשים וזמינות</h3>
        <p className="rp-sm">השתמשו בשמות בדויים. לכל אדם בוחרים אם הזמינות נקבעת לפי ימי היעדרות יחסיים או לפי תאריכים בלוח.</p>
        <div className="rp-people">
            {rows.map((p, i) => <fieldset className="rp-person" key={p.id}>
                <legend>אדם {i + 1}{p.name.trim() ? `: ${p.name.trim()}` : ''}</legend>
                <div className="rp-person-controls">
                    <label className="rp-av-field">שם בדוי<input className="rp-i" value={p.name} {...errorAttrs(`${p.id}.name`, errors)} onChange={(e) => edit(p.id, { name: e.target.value })} /><FieldError field={`${p.id}.name`} message={errors[`${p.id}.name`]} /></label>
                    <label className="rp-av-field">שיטת זמינות<select className="rp-i" value={p.mode} onChange={(e) => edit(p.id, { mode: e.target.value === 'calendar' ? 'calendar' : 'legacy' })}>
                        <option value="legacy">ימי היעדרות יחסיים</option><option value="calendar">רק בתאריכים שאגדיר</option>
                    </select></label>
                    <button className="file-button is-compact" data-variant="secondary" aria-label={`הסר אדם ${i + 1}${p.name ? `: ${p.name}` : ''}`} onClick={() => onChange(rows.filter((row) => row.id !== p.id))}>הסר אדם</button>
                </div>
                {p.mode === 'legacy'
                    ? <label className="rp-av-field rp-leave-field">ימי היעדרות בלוח (למשל 2, 5; ריק = זמין בכל הימים)
                        <input className="rp-i" dir="ltr" value={p.leaveText} {...errorAttrs(`${p.id}.leave`, errors)} onChange={(e) => edit(p.id, { leaveText: e.target.value })} /><FieldError field={`${p.id}.leave`} message={errors[`${p.id}.leave`]} />
                    </label>
                    : <div className="rp-periods">
                        <p className={p.periods.length === 0 ? "rp-calendar-empty" : "rp-sm"}>{p.periods.length === 0 ? 'אין תקופות: האדם לא זמין באף יום.' : 'בלי שעות, הזמינות מתחילה בחצות בתחילת התקופה ונמשכת עד סוף יום הסיום.'}</p>
                        {p.periods.map((period, j) => <div key={period.id} className="rp-period">
                            {periodField(p, j, period, 'fromDate', 'מתאריך')}
                            {periodField(p, j, period, 'toDate', 'עד תאריך')}
                            {periodField(p, j, period, 'arrivalTime', 'שעת הגעה (לא חובה)')}
                            {periodField(p, j, period, 'departureTime', 'שעת עזיבה (לא חובה)')}
                            <button className="file-button is-compact" data-variant="secondary" aria-label={`הסר תקופה ${j + 1}, ${p.name || `אדם ${i + 1}`}`} onClick={() => edit(p.id, { periods: p.periods.filter((q) => q.id !== period.id) })}>הסר תקופה</button>
                        </div>)}
                        <button className="file-button is-compact" data-variant="secondary" disabled={p.periods.length >= MAX_PERIODS} onClick={() => edit(p.id, { periods: [...p.periods, { id: crypto.randomUUID(), fromDate: '', toDate: '', arrivalTime: '', departureTime: '' }] })}>הוסף תקופה</button>
                    </div>}
            </fieldset>)}
        </div>
        <button className="file-button is-compact" data-variant="secondary" disabled={rows.length >= 200} onClick={() => onChange([...rows, makePerson(crypto.randomUUID())])}>הוסף אדם</button>
    </section>;
}

const minuteLabel = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;

export function PresenceCalendar({ rows, start, data, hasErrors }: { rows: PersonRow[]; start: number | null; data?: PresenceDay[]; hasErrors: boolean }) {
    if (start === null) return <p className="rp-sm">בחרו תאריך התחלה כדי להציג לוח זמינות לפי תאריכים.</p>;
    if (hasErrors) return <p className="rp-sm">יש לתקן את שדות הזמינות לפני הצגת הלוח.</p>;
    if (!rows.length) return <p className="rp-sm">הוסיפו אנשים כדי להציג לוח זמינות.</p>;
    if (!data) return <p className="rp-sm">לוח הזמינות יוצג כשהחישוב בשרת יסיים.</p>;
    return <section className="rp-calendar" aria-labelledby="presence-calendar-heading">
        <h3 id="presence-calendar-heading">לוח זמינות יומי</h3>
        <p className="rp-sm">אלה האנשים הזמינים בכל יום ושעות ההגעה והעזיבה, אם הוגדרו. זו לא רשימת המשובצים.</p>
        <ol className="rp-calendar-days">
            {data.map((present, day) => {
                const date = dateAt(start, day);
                return <li className="rp-calendar-day" key={date}>
                    <h4>יום {day + 1} · <time dateTime={date} dir="ltr">{labelDate(date)}</time></h4>
                    {present.length ? <ul>{present.map(({ person, fromMinute, toMinute }) => <li key={rows[person].id}>{rows[person].name}{fromMinute > 0 && <> · מ־<time dir="ltr">{minuteLabel(fromMinute)}</time></>}{toMinute < 1440 && <> · עד <time dir="ltr">{minuteLabel(toMinute)}</time></>}</li>)}</ul> : <p>אין אנשים זמינים.</p>}
                </li>;
            })}
        </ol>
    </section>;
}
