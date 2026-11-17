// Runs Cal.com's own slot code (cal/*.mjs, generated from components/calcom) for the World's booking pages.
// webui/api/calcom/__init__.py starts it, with TZ=UTC as Cal.com's servers and tests run, and one JSON object on stdin:
//   tz            the host's time zone
//   availability  [{days: [0-6, Sunday 0], start: "09:00", end: "17:00"} | {date: "2026-12-25", start, end}]
//                 weekly hours and date overrides, as Cal.com's Availability rows (a day off is 00:00 to 00:00)
//   travel        [{start: ISO, end: ISO, tz}]   away on a trip: the hours apply in that zone
//   away          ["2026-12-24", ...]            time off: Cal.com's out-of-office dates
//   busy          [[startISO, endISO], ...]      busy times, buffers already added (__init__.busy_times)
//   from, to      ISO times: the window asked for
//   length, frequency, notice                    minutes
//   now           ms: the moment the free times are "as of" (the clock is set to it, for the minimum notice)
// and writes {ok: true, slots: ["2026-12-01T09:00:00Z", ...], ranges: n} on stdout, or {ok: false, error}.
//
// What it calls is Cal.com's: buildDateRanges and subtract (packages/features/schedules/lib/date-ranges.ts), then
// getSlots (slots.ts), the way getUserAvailability.ts and the slots service put them together. The slots are lined up
// in the host's zone (Cal.com lines them up in the booker's): the page and the check made when booking must agree.
import { setClock } from './clock.mjs';
import dayjs from './cal/calcom-dayjs.mjs';
import { buildDateRanges, subtract } from './cal/date-ranges.mjs';
import getSlots from './cal/slots.mjs';

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function time(hhmm) {
  if (!HHMM.test(hhmm)) throw new Error(`${hhmm} isn't a time like 09:00`);
  return new Date(`1970-01-01T${hhmm}:00.000Z`);   // Cal.com keeps hours as a time on 1970-01-01 in UTC
}

function availabilityRows(rows) {
  return rows.map((row) => {
    if (row.date !== undefined) {
      if (!DAY.test(row.date)) throw new Error(`${row.date} isn't a date like 2026-12-25`);
      return { date: new Date(`${row.date}T00:00:00.000Z`), startTime: time(row.start), endTime: time(row.end) };
    }
    return { days: row.days.map(Number), startTime: time(row.start), endTime: time(row.end) };
  });
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

function main(raw) {
  const ask = JSON.parse(raw);
  setClock(Number(ask.now));
  const timeZone = String(ask.tz);
  const dateFrom = dayjs.utc(ask.from).tz(timeZone);
  const dateTo = dayjs.utc(ask.to).tz(timeZone);
  const outOfOffice = Object.fromEntries((ask.away || []).map((d) => {
    if (!DAY.test(d)) throw new Error(`${d} isn't a date like 2026-12-24`);
    return [d, { fromUser: null, toUser: null, reason: null, emoji: null }];
  }));
  const { oooExcludedDateRanges } = buildDateRanges({
    availability: availabilityRows(ask.availability || []),
    timeZone,
    dateFrom,
    dateTo,
    travelSchedules: (ask.travel || []).map((t) => ({ startDate: dayjs(t.start), endDate: dayjs(t.end), timeZone: String(t.tz) })),
    outOfOffice,
  });
  const busy = (ask.busy || []).map(([start, end]) => ({ start: dayjs(start), end: dayjs(end) }));
  const dateRanges = subtract(oooExcludedDateRanges, busy);
  const slots = getSlots({
    inviteeDate: dateFrom,
    frequency: Number(ask.frequency),
    minimumBookingNotice: Number(ask.notice),
    dateRanges,
    eventLength: Number(ask.length),
  });
  const last = dateTo.valueOf();
  return {
    ok: true,
    slots: slots.map((s) => s.time).filter((t) => t.valueOf() <= last).map((t) => t.utc().format('YYYY-MM-DDTHH:mm:ss[Z]')),
    ranges: dateRanges.length,
  };
}

readStdin().then(
  (raw) => process.stdout.write(JSON.stringify(main(raw))),
  (err) => {
    process.stdout.write(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }));
    process.exitCode = 1;
  },
).catch((err) => {
  process.stdout.write(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }));
  process.exitCode = 1;
});
