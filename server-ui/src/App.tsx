import React, { useEffect, useMemo, useState } from 'react';
import { Callout, Caption, Closing, FileCard, Group, Header } from './ui';
import { useLocalStorage } from './useLocalStorage';
import { defaultConfig, solveOnServer, type Config, type Result, type Task } from './engineClient';
import { dateAt, labelDate, migratePeople, parseAvailability } from './availability';
import { errorAttrs, FieldError, PeopleEditor, PresenceCalendar } from './PeopleEditor';
import { readSaved, STORAGE_KEY, type Saved, type TaskRow } from './rosterStorage';

const SAMPLE_PEOPLE = `דנה: 3,4,5
יוסי: 8,9
מיכל
אורי
נועה: 11,12,13
עומר
רוני: 1,2
תמר
גל
איתי: 6,7
ליאור
שירה: 10,11
אלון
מאיה
עידו: 2,3
הדר`;
const SAMPLE_TASKS: TaskRow[] = [
    { name: 'קבלת קהל', req: 2, allDay: true, from: '00:00', to: '00:00', shiftLen: 8, daysText: '' },
    { name: 'מענה לפניות', req: 1, allDay: true, from: '00:00', to: '00:00', shiftLen: 8, daysText: '' },
    { name: 'עדכון תכנים', req: 1, allDay: false, from: '22:00', to: '06:00', shiftLen: 8, daysText: '', restBefore: 4, restAfter: 10 },
    { name: 'הכנת סדנה', req: 2, allDay: false, from: '14:00', to: '17:30', shiftLen: 3.5, daysText: '4' },
];
const WEEKDAYS = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'];
const hh = (t: string) => { const [h, m] = t.split(':').map(Number); return (h || 0) + (m || 0) / 60; };
const fmt = (x: number) => { const m = Math.round((x % 24) * 60); return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };

const EXAMPLE: Saved = { rows: migratePeople(SAMPLE_PEOPLE), taskRows: SAMPLE_TASKS, maxRest: true, cfg: { ...defaultConfig } };

export function App() {
    const [st, setSt, saved] = useLocalStorage<Saved>(STORAGE_KEY, EXAMPLE, readSaved);
    const { rows, taskRows, maxRest, cfg } = st;
    const edit = (patch: Partial<Saved>) => { if (saved.ready) { setOutcome({ status: 'loading', result: null, message: 'מחשב מחדש בשרת...' }); setSt({ ...st, ...patch }); } };
    const setTaskRows = (f: (r: TaskRow[]) => TaskRow[]) => edit({ taskRows: f(taskRows) });
    const setMaxRest = (v: boolean) => edit({ maxRest: v });
    const [run, setRun] = useState(0);
    const [outcome, setOutcome] = useState<{ status: 'loading' | 'ready' | 'error'; result: Result | null; message: string }>({ status: 'loading', result: null, message: '' });
    const availability = useMemo(() => parseAvailability(rows, cfg), [rows, cfg]);
    const { people, errors, start, config } = availability;
    const hasErrors = Object.keys(errors).length > 0;
    const tasks: Task[] = useMemo(() => taskRows.filter((t) => t.name.trim()).map((t) => ({
        name: t.name.trim(), req: Math.max(1, Math.min(10, t.req || 1)), shiftLen: Math.max(0.5, t.shiftLen || 8),
        from: t.allDay ? 0 : hh(t.from), to: t.allDay ? 24 : (hh(t.to) === hh(t.from) ? hh(t.from) + 24 : hh(t.to)),
        days: t.daysText.trim() ? t.daysText.split(/[ ,]+/).map((x) => parseInt(x, 10) - 1).filter((x) => !isNaN(x)) : undefined,
        restBefore: Math.max(0, Math.min(72, t.restBefore || 0)), restAfter: Math.max(0, Math.min(72, t.restAfter || 0)),
    })).map((t) => ({ ...t, to: t.to > 24 && t.from === 0 && !t.days ? 24 : t.to })), [taskRows]);
    const payload = useMemo(() => ({ cfg: config, people, tasks, maxRest }), [config, people, tasks, maxRest]);
    useEffect(() => {
        if (!saved.ready || hasErrors || !people.length || (!tasks.length && start === null)) { setOutcome({ status: 'ready', result: null, message: '' }); return; }
        let cancelled = false;
        setOutcome({ status: 'loading', result: null, message: 'מחשב מחדש בשרת...' });
        const t = setTimeout(() => {
            solveOnServer(payload, (s) => { if (!cancelled) setOutcome((o) => ({ ...o, status: 'loading', message: s })); })
                .then((result) => { if (!cancelled) setOutcome({ status: 'ready', result, message: '' }); })
                .catch((e) => { if (!cancelled) setOutcome({ status: 'error', result: null, message: String(e && e.message || e) }); });
        }, 300);
        return () => { cancelled = true; clearTimeout(t); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [payload, run, saved.ready, hasErrors, start]);
    const result = outcome.result;
    const set = (k: keyof Config, v: number) => edit({ cfg: { ...cfg, [k]: v } });
    const upd = (i: number, patch: Partial<TaskRow>) => setTaskRows((r) => r.map((t, j) => (j === i ? { ...t, ...patch } : t)));

    return <FileCard>
        <div dir="rtl" className="rp">
            <Header title="שיבוץ משמרות 24/7" fact="אב-טיפוס עם נתונים לדוגמה" intro="מגדירים זמינות ומשימות עם שעות, והאפליקציה מנסה למצוא שיבוץ שמכסה את כולן תוך שמירה על זמני מנוחה." />
            <Callout title="שיטה: היוריסטיקה, לא אופטימום מוכח" tone="warning">החישוב הוא שיפור הדרגתי (חמדני + חישול מדומה). כללים קשיחים נבדקים בנפרד, אבל איכות החלוקה והמנוחה אינה מוכחת כמיטבית. שיבוץ בלי כיסוי מלא מסומן כלא תקין. שמות הדוגמה בדויים.</Callout>

            <Group label="קלט" heading>
                <aside className="callout warn" aria-labelledby="example-data-title">
                    <strong id="example-data-title">לנתוני דוגמה בלבד</strong>
                    <div id="example-data-details">זהו אב־טיפוס פתוח ללא כניסה לחשבון. אל תזינו שמות אמיתיים, מיקומים או פרטים מזהים. העריכות עשויות להישמר בדפדפן הזה ונשלחות אוטומטית לשרת לחישוב.</div>
                </aside>
                {saved.readError && <Callout title="לא ניתן לקרוא את הקלט השמור" tone="warning">{saved.message}</Callout>}
                <label className="rp-l rp-start-date">תאריך התחלת הלוח
                    <input className="rp-i" type="date" value={cfg.startDate ?? ''} {...errorAttrs('startDate', errors)} onChange={(e) => edit({ cfg: { ...cfg, startDate: e.target.value } })} />
                    <FieldError field="startDate" message={errors.startDate} />
                </label>
                <PeopleEditor rows={rows} errors={errors} onChange={(v) => edit({ rows: v })} />
                <PresenceCalendar rows={rows} start={start} data={result?.presenceDays} hasErrors={hasErrors} />
                <div className="rp-l">משימות. לכל משימה: כמה אנשים, שעות פעילות מדויקות, אורך משמרת, וימים (ריק = כל הימים)
                    {taskRows.map((t, i) => <div key={i} className="rp-task">
                        <input className="rp-i" aria-label={`שם משימה ${i + 1}`} value={t.name} onChange={(e) => upd(i, { name: e.target.value })} />
                        <label className="rp-sm">אנשים <input className="rp-i rp-n" type="number" min={1} max={10} value={t.req} onChange={(e) => upd(i, { req: +e.target.value })} /></label>
                        <label className="rp-sm"><input type="checkbox" checked={t.allDay} onChange={(e) => upd(i, { allDay: e.target.checked })} /> 24/7 ברצף</label>
                        {!t.allDay && <><label className="rp-sm">מ-<input className="rp-i" type="time" value={t.from} onChange={(e) => upd(i, { from: e.target.value })} /></label>
                            <label className="rp-sm">עד <input className="rp-i" type="time" value={t.to} onChange={(e) => upd(i, { to: e.target.value })} /></label></>}
                        <label className="rp-sm">אורך משמרת (שעות) <input className="rp-i rp-n" type="number" min={0.5} max={24} step={0.5} value={t.shiftLen} onChange={(e) => upd(i, { shiftLen: +e.target.value })} /></label>
                        <label className="rp-sm">ימים <input className="rp-i rp-d" placeholder="הכול" value={t.daysText} onChange={(e) => upd(i, { daysText: e.target.value })} /></label>
                        <label className="rp-sm">מנוחה חובה לפני (שעות) <input className="rp-i rp-n" type="number" min={0} max={72} step={0.5} value={t.restBefore ?? 0} onChange={(e) => upd(i, { restBefore: +e.target.value })} /></label>
                        <label className="rp-sm">מנוחה חובה אחרי (שעות) <input className="rp-i rp-n" type="number" min={0} max={72} step={0.5} value={t.restAfter ?? 0} onChange={(e) => upd(i, { restAfter: +e.target.value })} /></label>
                        <button className="file-button is-compact" data-variant="secondary" aria-label={`הסר משימה ${i + 1}${t.name.trim() ? `: ${t.name.trim()}` : ''}`} onClick={() => setTaskRows((r) => r.filter((_, j) => j !== i))}>הסר</button>
                    </div>)}
                    <button className="file-button is-compact" data-variant="secondary" onClick={() => setTaskRows((r) => [...r, { name: 'משימה חדשה', req: 1, allDay: false, from: '08:00', to: '16:00', shiftLen: 8, daysText: '', restBefore: 0, restAfter: 0 }])}>הוסף משימה</button>
                    <p className="rp-sm">מנוחה לפני/אחרי היא חובה, לא העדפה. בין משימה א' למשימה ב' של אותו אדם נדרש הפער הגדול מבין: המנוחה אחרי א', המנוחה לפני ב', והמנוחה המינימלית הכללית (לא סכום שלהן). אם אי אפשר לכסות הכול בלי להפר את הדרישות, לא יוצג שיבוץ תקין.</p>
                </div>
                <div className="rp-grid">
                    <label className="rp-l">ימים בלוח<input className="rp-i" type="number" min={1} max={31} value={cfg.days} onChange={(e) => set('days', Math.max(1, Math.min(31, +e.target.value || 1)))} /></label>
                    <label className="rp-l">מנוחה מינימלית נדרשת (שעות, חובה)<input className="rp-i" type="number" min={0} max={48} value={cfg.minRest} onChange={(e) => set('minRest', Math.max(0, +e.target.value || 0))} /></label>
                    <label className="rp-l">מנוחה רצויה (שעות, העדפה)<input className="rp-i" type="number" min={0} max={72} value={cfg.comfortRest} onChange={(e) => set('comfortRest', Math.max(0, +e.target.value || 0))} /></label>
                    <label className="rp-l">היום בשבוע של יום 1
                        <select className="rp-i" disabled={start !== null} value={config.firstWeekday} onChange={(e) => set('firstWeekday', +e.target.value)}>{WEEKDAYS.map((w, i) => <option key={i} value={i}>{w}</option>)}</select></label>
                </div>
                <label className="rp-sm"><input type="checkbox" checked={maxRest} onChange={(e) => setMaxRest(e.target.checked)} /> מקסם את המנוחה המינימלית אוטומטית (כיסוי מלא קודם, אחר כך כמה שיותר מנוחה)</label>
                <label className="rp-l">איזון: מנוחה ארוכה ← → חלוקה שווה ({Math.round(cfg.balance * 100)}% חלוקה שווה)
                    <input type="range" min={0} max={1} step={0.05} value={cfg.balance} onChange={(e) => set('balance', +e.target.value)} /></label>
                <button className="file-button" onClick={() => { set('seed', cfg.seed + 1); setRun(run + 1); }}>שיבוץ חלופי</button>
                <button className="file-button is-compact" data-variant="secondary" onClick={() => edit(EXAMPLE)}>אפס לנתוני הדוגמה</button>
                <Caption>{saved.ready ? 'הקלט נשמר בדפדפן הזה בלבד, ונשלח לשרת רק לצורך החישוב. קוד האפליקציה משתמש בו לחישוב בלבד ולא שומר או מתעד את תוכנו; ספק האירוח מעבד את התעבורה. למרות זאת מומלץ להשתמש בשמות בדויים או כינויים ולא בפרטי אנשים אמיתיים.' : 'טוען קלט שמור...'} {saved.message}</Caption>
            </Group>

            {hasErrors && <Callout title="יש לתקן את שדות הזמינות" tone="warning">השיבוץ לא יחושב עד שהקלט יהיה תקין.</Callout>}
            {outcome.status === 'error'  && <Group label="תוצאה" heading>
                <Callout title="החישוב בשרת נכשל" tone="warning">{`השיבוץ באתר הזה מחושב במנוע פייתון שרץ בשרת, והחישוב נכשל: ${outcome.message}. שירות האירוח החינמי נרדם כשאין תנועה - אם זו הפעלה ראשונה אחרי שקט, המתן כדקה ורענן את הדף.`}</Callout>
            </Group>}
            {outcome.status === 'loading' && !result && <Group label="תוצאה" heading>
                <Callout title="מחשב...">{outcome.message || 'טוען...'}</Callout>
            </Group>}
            {result && tasks.length > 0 && (() => {
                const valid = result.feasibility === 'full' && result.violations.length === 0;
                const byDay = Array.from({ length: cfg.days }, (_, d) => result.slots.filter((s) => s.day === d));
                const grid = <>{byDay.map((list, d) => {
                    if (list.length === 0) return null;
                    const taskIds = Array.from(new Set(list.map((s) => s.task))).sort((a, b) => a - b);
                    const byTask = taskIds.map((t) => list.filter((s) => s.task === t).sort((a, b) => a.start - b.start));
                    const rows = Math.max(...byTask.map((l) => l.length));
                    return <section key={d} className="rp-daytbl">
                        <h3 id={`roster-day-${d + 1}`}>יום {d + 1} ({WEEKDAYS[(config.firstWeekday + d) % 7]}){start !== null && <> · <time dateTime={dateAt(start, d)} dir="ltr">{labelDate(dateAt(start, d))}</time></>}</h3>
                        <div className="rp-scroll"><table className="rp-tb" aria-labelledby={`roster-day-${d + 1}`}>
                            <thead><tr>{taskIds.map((t) => <th key={t} scope="col">{tasks[t].name}</th>)}</tr></thead>
                            <tbody>{Array.from({ length: rows }, (_, i) => <tr key={i}>{byTask.map((slots, j) => {
                                const s = slots[i];
                                if (!s) return <td key={j}></td>;
                                return <td key={j}><div dir="ltr" className="rp-hours">{fmt(s.start)}-{fmt(s.end)}{s.end > (d + 1) * 24 ? ' (+1)' : ''}</div><div>{result.assign[s.id].map((p) => p < 0 ? '—' : people[p].name).join(', ')}</div></td>;
                            })}</tr>)}</tbody>
                        </table></div>
                    </section>;
                })}</>;
                const minRest = Math.min(...result.stats.map((s) => s.minGap ?? Infinity));
                return <>
                    <Group label="תוצאה" heading>
                        <Caption>{`חושב במנוע פייתון שרץ בשרת (אירוח חינמי ב-Render)${result.engine === 'python-server' ? '' : ' - אזהרה: סימון המנוע חסר'}.${outcome.status === 'loading' ? ' ' + outcome.message : ''}`}</Caption>
                        {valid
                            ? <Callout title="שיבוץ תקין: כל המשימות מכוסות במלואן">{`נבדק בנפרד: כל אדם זמין במשך כל המשמרת שלו, אין חפיפות, ובין כל שתי משמרות של אותו אדם נשמר הפער הנדרש - הגדול מבין המינימום הכללי (${result.minRestUsed} שעות) ודרישות המנוחה לפני/אחרי של המשימות.`}</Callout>
                            : <Callout title="אין שיבוץ תקין: הכיסוי אינו מלא" tone="warning">{result.feasibility === 'proven-infeasible' ? `הוכח שאי אפשר לכסות עם הנתונים האלה: ${result.reason}.` : `${result.reason || 'נמצאו הפרות של כללים.'} חסרות ${result.uncovered} עמדות.`} השיבוץ החלקי למטה אינו תקין ואין להשתמש בו. אפשר ללחוץ "שיבוץ חלופי", להוסיף אנשים או לקצר את המנוחה המינימלית.</Callout>}
                        {valid && isFinite(minRest) && <p className="rp-sm">{`המנוחה הקצרה ביותר בין שתי משמרות של אותו אדם: ${Math.round(minRest * 10) / 10} שעות. זו תוצאה של חיפוש היוריסטי: ייתכן ששיבוץ עם יותר מנוחה קיים ולא נמצא.`}</p>}
                        {valid ? grid : <details><summary>הצג שיבוץ חלקי (לא תקין)</summary>{grid}</details>}
                    </Group>
                    {valid && <Group label="חלוקה הוגנת?" heading>
                        <div className="rp-scroll"><table className="rp-tb">
                            <thead><tr><th scope="col">שם</th><th scope="col">שעות</th><th scope="col">יעד</th><th scope="col">לילה</th><th scope="col">סופ"ש</th><th scope="col">מנוחה מינ'</th><th scope="col">ימים ללא זמינות</th></tr></thead>
                            <tbody>{result.stats.map((s, i) => <tr key={rows[i].id}><th scope="row">{s.name}</th><td>{s.hours}</td><td>{s.target}</td><td>{s.nights}</td><td>{s.weekendHours}</td><td>{s.minGap ?? '-'}</td><td>{s.leaveDays}</td></tr>)}</tbody></table></div>
                        <p className="rp-sm">היעד מתחשב במספר הימים שבהם האדם זמין, אפילו אם הוא זמין רק בחלק מהיום. "לילה" = שעות בין 22:00 ל-06:00.</p>
                    </Group>}
                </>;
            })()}
            <Closing>גרסת server-engine: האלגוריתם כתוב בפייתון ורץ בשרת (לא בדפדפן). הקלט נשלח לשרת לצורך החישוב בלבד. קוד האפליקציה אינו שומר או מתעד את תוכנו, וספק האירוח מעבד את התעבורה; בדפדפן הוא נשמר מקומית כרגיל. שירות האירוח חינמי ונרדם אחרי רבע שעה ללא תנועה - טעינה ראשונה אחרי שקט עלולה לקחת כדקה. מנוחה לפני המשמרת הראשונה בלוח ואחרי המשמרת האחרונה לא נבדקת, כי אין נתוני שיבוץ מחוץ ללוח. עדיין לא מוגדר: מגבלות ימים רצופים, וכשירויות לפי משימה.</Closing>
        </div>
    </FileCard>;
}
