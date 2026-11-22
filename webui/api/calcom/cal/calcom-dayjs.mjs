// GENERATED from components/calcom/packages/dayjs/index.ts (calcom/cal.diy at ae027bb70e69, MIT (original LICENSE preserved unchanged))
// by webui/scripts/gen_calcom.mjs, which only erases the TypeScript types and points the imports at the files here.
// Don't edit this file: change the original or the script, and run it again.
/* eslint-disable @calcom/eslint/deprecated-imports */
import dayjs from "../dayjs/index.mjs";
import customParseFormat from "../dayjs/plugin/customParseFormat/index.mjs";
import duration from "../dayjs/plugin/duration/index.mjs";
import isBetween from "../dayjs/plugin/isBetween/index.mjs";
import isToday from "../dayjs/plugin/isToday/index.mjs";
import localizedFormat from "../dayjs/plugin/localizedFormat/index.mjs";
import minmax from "../dayjs/plugin/minMax/index.mjs";
import relativeTime from "../dayjs/plugin/relativeTime/index.mjs";
import timeZone from "../dayjs/plugin/timezone/index.mjs";
import toArray from "../dayjs/plugin/toArray/index.mjs";
import utc from "../dayjs/plugin/utc/index.mjs";
import BusinessDaysPlugin from "./business-days-plugin.mjs";

dayjs.extend(customParseFormat);
dayjs.extend(BusinessDaysPlugin);
dayjs.extend(isBetween);
dayjs.extend(isToday);
dayjs.extend(localizedFormat);
dayjs.extend(relativeTime);
dayjs.extend(utc);
dayjs.extend(timeZone);
dayjs.extend(toArray);
dayjs.extend(minmax);
dayjs.extend(duration);





export default dayjs;
