import moment from 'moment-timezone';
import { type Moment, type MomentFormatSpecification, type MomentInput } from 'moment';

export const ISRAEL_TIMEZONE = 'Asia/Jerusalem';

type IlMoment = {
  (input?: MomentInput, format?: MomentFormatSpecification, strict?: boolean): Moment;
  max: (...moments: Moment[]) => Moment;
  min: (...moments: Moment[]) => Moment;
  HTML5_FMT: typeof moment.HTML5_FMT;
};

/**
 * Create a moment in the Israeli timezone, regardless of the host process timezone.
 *
 * This wrapper intentionally avoids `moment.tz.setDefault()`, which mutates the
 * global moment instance for the entire host application.
 */
const ilMoment = ((input?: MomentInput, format?: MomentFormatSpecification, strict?: boolean): Moment => {
  if (format === undefined) {
    return input === undefined ? moment.tz(ISRAEL_TIMEZONE) : moment.tz(input, ISRAEL_TIMEZONE);
  }

  return moment.tz(input as string, format, strict ?? false, ISRAEL_TIMEZONE);
}) as IlMoment;

ilMoment.max = moment.max;
ilMoment.min = moment.min;
ilMoment.HTML5_FMT = moment.HTML5_FMT;

export { ilMoment };
export type { Moment };

export default function getAllMonthMoments(startMoment: Moment | string, futureMonths?: number) {
  let monthMoment = ilMoment(startMoment).startOf('month');

  const allMonths: Moment[] = [];
  let lastMonth = ilMoment().startOf('month');
  if (futureMonths && futureMonths > 0) {
    lastMonth = lastMonth.add(futureMonths, 'month');
  }
  while (monthMoment.isSameOrBefore(lastMonth)) {
    allMonths.push(monthMoment);
    monthMoment = ilMoment(monthMoment).add(1, 'month');
  }

  return allMonths;
}
