import unittest

import server
from roster_availability import calendar_readout, is_available


def period(start='2030-04-01', end='2030-04-01', arrival=None, departure=None):
    return dict(fromDate=start, toDate=end, **({'arrivalTime': arrival} if arrival is not None else {}),
                **({'departureTime': departure} if departure is not None else {}))


def task(start, end, length, days=(0,)):
    return {'name': 'Fictional workshop', 'req': 1, 'from': start, 'to': end, 'shiftLen': length, 'days': list(days)}


def payload(periods, tasks=None):
    c = server.roster_engine.default_config()
    c.update(days=2, iterations=150, startDate='2030-04-01', minRest=0)
    return {'cfg': c, 'people': [{'name': 'Alex Demo', 'mode': 'calendar', 'periods': periods}],
            'tasks': tasks or [task(10, 18, 4)], 'maxRest': False}


class AvailabilityTests(unittest.TestCase):
    def validated(self, data):
        status, c, p, t, _ = server.validate_payload(data)
        self.assertEqual(status, 200, c)
        return c, p, t

    def check_result(self, periods, tasks, expected, feasibility):
        c, p, t = self.validated(payload(periods, tasks))
        result = server.roster_engine.solve(c, p, t)
        self.assertEqual(result['assign'], expected)
        self.assertEqual(result['feasibility'], feasibility)
        self.assertEqual(result['violations'], [])
        return result

    def test_arrival_and_end_bounds(self):
        result = self.check_result([period(arrival='14:00')], [task(10, 18, 4)], [[-1], [0]], 'proven-infeasible')
        self.assertEqual(result['stats'][0]['leaveDays'], 1)

    def test_precise_minute_boundary(self):
        self.check_result([period(arrival='14:01')], [task(14, 18, 4)], [[-1]], 'proven-infeasible')
        self.check_result([period(arrival='14:01')], [task(14 + 1/60, 18, 4)], [[0]], 'full')

    def test_overnight_requires_continuous_availability(self):
        self.check_result([period()], [task(22, 2, 4)], [[-1]], 'proven-infeasible')
        self.check_result([period(), period('2030-04-02', '2030-04-02')], [task(22, 2, 4)], [[0]], 'full')
        self.check_result([period(), period('2030-04-02', '2030-04-02', '00:01')], [task(22, 2, 4)], [[-1]], 'proven-infeasible')

    def test_ends_at_midnight_does_not_need_tomorrow(self):
        self.check_result([period()], [task(22, 0, 2)], [[0]], 'full')

    def test_empty_calendar_is_unavailable_and_legacy_is_unchanged(self):
        d = payload([], [task(8, 12, 4)])
        d['people'].append({'name': 'Bea Demo', 'leave': []})
        c, p, t = self.validated(d)
        result = server.roster_engine.solve(c, p, t)
        self.assertEqual(result['assign'], [[1]])
        self.assertEqual([s['target'] for s in result['stats']], [0, 4])
        d['cfg'].pop('startDate')
        d['people'] = [{'name': 'Bea Demo', 'leave': [0]}]
        c, p, t = self.validated(d)
        result = server.roster_engine.solve(c, p, t)
        self.assertEqual(result['assign'], [[-1]])

    def test_validator_shares_same_rule(self):
        c, p, t = self.validated(payload([period(arrival='14:00')]))
        slots = server.roster_engine.build_slots(c, t)
        self.assertEqual(len(server.roster_engine.validate(c, p, t, slots, [[0], [0]])), 1)
        self.assertEqual(server.roster_engine.validate(c, p, t, slots, [[-1], [0]]), [])

    def test_last_day_crossing_horizon_needs_next_date(self):
        self.check_result([period(end='2030-04-02')], [task(22, 2, 4, (1,))], [[-1]], 'proven-infeasible')
        self.check_result([period(end='2030-04-03')], [task(22, 2, 4, (1,))], [[0]], 'full')

    def test_departure_exact_and_immediately_after_cutoff(self):
        allowed = [period(arrival='10:00', departure='14:00')]
        self.check_result(allowed, [task(10, 14, 4)], [[0]], 'full')
        self.check_result(allowed, [task(10, 14 + 1/60, 5)], [[-1]], 'proven-infeasible')
        self.check_result(allowed, [task(14, 18, 4)], [[-1]], 'proven-infeasible')
        c, p, t = self.validated(payload(allowed, [task(14, 18, 4)]))
        slots = server.roster_engine.build_slots(c, t)
        self.assertEqual(len(server.roster_engine.validate(c, p, t, slots, [[0]])), 1)

    def test_departure_on_last_date_limits_overnight_shift(self):
        self.check_result([period(end='2030-04-02', departure='02:00')], [task(22, 2, 4)], [[0]], 'full')
        self.check_result([period(end='2030-04-02', departure='01:59')], [task(22, 2, 4)], [[-1]], 'proven-infeasible')
        self.check_result([period(end='2030-04-02', departure='00:00')], [task(0, 4, 4, (1,))], [[-1]], 'proven-infeasible')

    def test_departure_cannot_be_at_or_before_same_day_arrival(self):
        for p in (period(arrival='14:00', departure='13:59'), period(arrival='14:00', departure='14:00'),
                  period(departure='00:00'), period(departure='24:00')):
            with self.subTest(period=p):
                status, error, *_ = server.validate_payload(payload([p]))
                self.assertEqual(status, 400)
                self.assertEqual(error['field'], 'people.0.periods.0.departureTime')

    def test_window_moves_without_reinterpreting_legacy_days_or_listed_dates(self):
        d = payload([period(start='2030-03-31', end='2030-04-02', arrival='16:00', departure='14:00')])
        d['people'].append({'name': 'Bea Demo', 'leave': [0]})
        saved = dict(d['people'][0]['periods'][0])
        c, p, _ = self.validated(d)
        self.assertEqual(calendar_readout(p, c['days']), [
            [{'person': 0, 'fromMinute': 0, 'toMinute': 1440}],
            [{'person': 0, 'fromMinute': 0, 'toMinute': 840}, {'person': 1, 'fromMinute': 0, 'toMinute': 1440}],
        ])
        d['cfg']['startDate'] = '2030-04-02'
        c, p, _ = self.validated(d)
        self.assertEqual(calendar_readout(p, c['days']), [
            [{'person': 0, 'fromMinute': 0, 'toMinute': 840}],
            [{'person': 1, 'fromMinute': 0, 'toMinute': 1440}],
        ])
        self.assertEqual(d['people'][0]['periods'][0], saved)

    def test_shared_calendar_omits_date_with_no_available_minutes(self):
        c, p, _ = self.validated(payload([period(end='2030-04-02', arrival='14:00', departure='00:00')]))
        self.assertEqual(calendar_readout(p, c['days']), [[{'person': 0, 'fromMinute': 840, 'toMinute': 1440}], []])
        self.assertEqual(calendar_readout([{'availability': []}], c['days']), [[], []])

    def test_overlap_rule_is_by_date_even_when_times_do_not_overlap(self):
        periods = [period(departure='10:00'), period(arrival='14:00')]
        status, error, *_ = server.validate_payload(payload(periods))
        self.assertEqual(status, 400)
        self.assertEqual(error['field'], 'people.0.periods.1.fromDate')

    def test_calendar_can_be_viewed_without_entering_tasks(self):
        d = payload([period(arrival='14:00')])
        d['tasks'] = []
        c, p, t = self.validated(d)
        self.assertEqual(t, [])
        class Reply:
            def send(self, message):
                self.message = message
            def close(self):
                pass
        reply = Reply()
        server.compute(reply, c, p, t, True)
        self.assertEqual(reply.message['presenceDays'], [[{'person': 0, 'fromMinute': 840, 'toMinute': 1440}], []])
        self.assertEqual(reply.message['slots'], [])

    def test_invalid_fields_are_named(self):
        cases = [([period('2030-04-02', '2030-04-01')], 'people.0.periods.0.toDate'),
                 ([period('2030-02-30')], 'people.0.periods.0.fromDate'),
                 ([period(arrival='24:00')], 'people.0.periods.0.arrivalTime'),
                 ([period(), period(arrival='17:00')], 'people.0.periods.1.fromDate'),
                 ([period()] * 32, 'people.0.periods')]
        for periods, field in cases:
            with self.subTest(field=field):
                status, error, *_ = server.validate_payload(payload(periods))
                self.assertEqual(status, 400)
                self.assertEqual(error['field'], field)
        data = payload([])
        del data['cfg']['startDate']
        self.assertEqual(server.validate_payload(data)[1]['field'], 'cfg.startDate')
        data = payload([])
        data['cfg']['startDate'] = '9999-12-31'
        self.assertEqual(server.validate_payload(data)[1]['field'], 'cfg.startDate')
        data = payload([])
        data['people'][0]['leave'] = []
        self.assertEqual(server.validate_payload(data)[1]['field'], 'people.0.periods')

    def test_weekday_from_civil_start_date(self):
        c, p, t = self.validated(payload([period()]))
        self.assertEqual(c['firstWeekday'], 1)  # 2030-04-01 is a Monday

    def test_point_membership_at_midnight_used_in_overlap_proof(self):
        self.assertTrue(is_available({'leave': [0]}, 24, 24))
        self.assertFalse(is_available({'leave': [1]}, 24, 24))
        c, p, t = self.validated(payload([period(end='2030-04-02')], [task(14, 18, 4)] * 2))
        result = server.roster_engine.solve(c, p, t)
        self.assertEqual(result['feasibility'], 'proven-infeasible')
        self.assertIn('במקביל', result['reason'])


if __name__ == '__main__':
    unittest.main()
