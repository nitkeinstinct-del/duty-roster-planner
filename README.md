# Duty roster prototype: Python server variant

This branch preserves the other live sites and adds a separate server deployment.
Run `python3 server.py` with Python 3.10+ (no external packages). It binds to
0.0.0.0 on PORT (default 8000). In Render select branch `server-engine`, Python,
Free instance, build command `true`, start command `python3 server.py`.
No database, persistent disk or paid service is required.

`server.py` serves a compressed, prebuilt React UI embedded in the file. Its UI
calls POST /api/solve. All roster computation runs in a Python server process;
there is no Pyodide or browser solver in that UI. GET /api/health returns
`{"ok": true, "engine": "python-server"}`. The Python engine remains in
public/roster_engine.py. The inherited src/ directory is the old browser variant
and is not used by the server deployment. The current server UI source is in
`server-ui/`; the numbered archives are older snapshots. To rebuild:

```sh
cd server-ui
npm ci
npm run build
python3 embed-ui.py
```

No Node build is needed on Render.

## Availability calendar

- Pick the first calendar date for the planning window, then choose relative
  absence days or listed dates for each fictional person. In listed-dates mode,
  an empty list means unavailable, not always available. Switching mode keeps
  the old entries so they can be restored by switching back.
- An optional arrival time applies to the first date; an optional departure time
  applies to the final date. When omitted, availability starts at the beginning
  of the first date and ends after the entire last date. A shift can end exactly
  at departure but cannot start then. A same-day period needs departure after
  arrival. A shift must fit entirely, including any portion after midnight.
  Adjacent periods that meet at midnight form one continuous window. Overlapping
  dates are rejected.
- The calendar and the schedule use local calendar labels and civil hours (each
  day is 24 modeled hours, including daylight-saving transitions). This prototype
  does not calculate elapsed durations across clock changes. Changing dates
  does not alter relative absence-day numbers.
- Existing local saves retain their prior absence-day behavior. The browser reads
  the older save without overwriting it, then writes the new format on edits.
  Calendar periods and dates are sent only to the existing calculation endpoint.
- The allocator, constraint checker, infeasibility checks and daily calendar use
  the same Python availability windows. Fairness uses days with any availability, as before;
  an arrival day counts as one day, even when it is partial.

## Boundaries
This is an experimental heuristic, not a proven-optimal or operational system.
Only fictional sample data is appropriate. Full coverage, presence, no overlap,
and max(previous rest-after, next rest-before, global rest) remain hard rules.
There is no rest validation outside the schedule horizon. Night and one-off
windows and minimum-rest rules follow the existing Python engine.

Inputs are saved in browser localStorage and sent over HTTPS to Render for each
calculation. Application code does not persist input or output or log their
contents. Hosting-provider infrastructure may process traffic and metadata.
No login or multi-device sync is implemented. Do not enter real personnel or
operational information. This public endpoint can be used by anyone.

The API rejects malformed fields rather than truncating names or changing dates.
Limits: 256 KiB body, 31 days, 200 people, 100 tasks, 2000 shifts, 5000 positions,
80000 iterations. Two concurrent calculations, no waiting queue; each computation
is terminated after 45 seconds. Oversized requests receive an error, not a partial
valid result. This is basic prototype protection, not a production security audit.

Render free instances sleep after 15 idle minutes and can take roughly one minute
to wake: https://render.com/docs/free . No payment is needed for this change.

## Tests

```sh
python3 tests/test_engine.py
python3 -m unittest discover -s tests -p 'test_server.py'
python3 -m unittest discover -s tests -p 'test_availability.py'
```

Use fictional examples only. Run the rebuilt server locally to review the
Hebrew right-to-left editor, mobile layout, browser save migration, and daily
calendar before deploying.
