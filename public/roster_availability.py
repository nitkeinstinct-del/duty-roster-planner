"""Calendar and legacy availability for the fictional shift prototype.

The solver uses civil hours from the start date, not elapsed time across a time
zone transition. Calendar windows and shifts are half-open: [start, end).
"""
import math
import re
from datetime import date

EPS = 1e-9
MAX_PERIODS = 31


class AvailabilityError(ValueError):
    def __init__(self, field, message):
        super().__init__(message)
        self.field = field


def calendar_date(value, field):
    try:
        if not isinstance(value, str) or not re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}', value):
            raise ValueError
        return date.fromisoformat(value)
    except ValueError:
        raise AvailabilityError(field, 'יש להזין תאריך תקין.') from None


def clock_hour(period, name, default, prefix):
    if name not in period and default is None:
        return None
    value = period.get(name, default)
    if not isinstance(value, str) or not re.fullmatch(r'(?:[01][0-9]|2[0-3]):[0-5][0-9]', value):
        raise AvailabilityError(f'{prefix}.{name}', 'יש להזין שעה תקינה (HH:MM).')
    h, m = map(int, value.split(':'))
    return h + m / 60


def calendar_intervals(value, start_date, field):
    """Validate once at request ingress, then convert to sorted relative windows."""
    if not isinstance(value, list) or len(value) > MAX_PERIODS:
        raise AvailabilityError(field, 'אפשר להזין עד 31 תקופות לאדם.')
    periods = []
    for i, p in enumerate(value):
        prefix = f'{field}.{i}'
        if not isinstance(p, dict):
            raise AvailabilityError(prefix, 'תקופה לא תקינה.')
        start = calendar_date(p.get('fromDate'), f'{prefix}.fromDate')
        end = calendar_date(p.get('toDate'), f'{prefix}.toDate')
        if end < start:
            raise AvailabilityError(f'{prefix}.toDate', 'תאריך הסיום לא יכול להיות לפני תאריך ההתחלה.')
        arrival = clock_hour(p, 'arrivalTime', '00:00', prefix)
        departure = clock_hour(p, 'departureTime', None, prefix)
        if start == end and departure is not None and departure <= arrival:
            raise AvailabilityError(f'{prefix}.departureTime', 'שעת העזיבה חייבת להיות אחרי שעת ההגעה באותו יום.')
        first, last = (start - start_date).days, (end - start_date).days
        a = first * 24 + arrival
        b = (last + 1) * 24 if departure is None else last * 24 + departure
        periods.append((first, last, a, b, i))
    intervals = []
    prev_end_day = None
    for first, last, a, b, i in sorted(periods):
        if prev_end_day is not None and first <= prev_end_day:
            raise AvailabilityError(f'{field}.{i}.fromDate', 'תקופות נוכחות לא יכולות לחפוף.')
        if intervals and a == intervals[-1][1]:
            intervals[-1] = (intervals[-1][0], b)
        else:
            intervals.append((a, b))
        prev_end_day = last
    return intervals


def is_available(person, start, end):
    """True only if the person can cover the entire shift, not just its start."""
    if 'availability' in person:
        for a, b in person['availability']:
            if a > start + EPS:
                return False
            if a <= start + EPS and start < b and end <= b + EPS:
                return True
        return False
    if start == end:  # point membership for the concurrent-capacity proof
        return math.floor(start / 24) not in person['leave']
    return all(d not in person['leave']
               for d in range(math.floor(start / 24), math.floor((end - EPS) / 24) + 1))


def windows_on_day(person, day):
    """Intersections with one civil day; explicit periods were normalized at ingress."""
    start, end = day * 24, (day + 1) * 24
    if 'availability' not in person:
        return [(start, end)] if is_available(person, start, end) else []
    return [(max(start, a), min(end, b)) for a, b in person['availability'] if a < end and b > start]


def calendar_readout(people, days):
    """Day cards from the same canonical windows used to test whole shifts."""
    return [[{'person': i, 'fromMinute': round((a - day * 24) * 60),
              'toMinute': round((b - day * 24) * 60)}
             for i, person in enumerate(people) for a, b in windows_on_day(person, day)]
            for day in range(days)]


def available_days(person, days):
    """Current fairness units: days with any presence, within the planning window."""
    if 'availability' not in person:
        return days - len({d for d in person['leave'] if 0 <= d < days})
    return sum(bool(windows_on_day(person, d)) for d in range(days))
