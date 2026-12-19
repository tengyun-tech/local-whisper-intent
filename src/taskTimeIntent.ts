import type { TaskItem } from './types';
import { formatLocalDate, getOffsetDateString, parseDueLabelToDateTime, taskDueDate } from './taskDates';

const DAY_PATTERN = /今天|今日|今晚|明天|明日|大后天|后天|[本这下]?(?:周|星期)[一二三四五六日天]|\d{4}-\d{1,2}-\d{1,2}|(?:\d{4}年)?\d{1,2}月\d{1,2}[日号]/;
const PERIOD_PATTERN = /凌晨|早上|上午|中午|下午|傍晚|晚上/;
export const TIME_PATTERN = /(\d{1,2})[:：](\d{2})|(\d{1,2}|十[一二]?|[零一二两三四五六七八九])点(?:(半)|(\d{1,2})分?)?/;

const chineseHours: Record<string, number> = {
  零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10,
  十一: 11, 十二: 12,
};

/** A reminder command or punctuation can separate the date, period and time. */
export function parseTaskTime(clause: string, hasTaskKeyword: boolean, now = new Date()) {
  const clock = clause.match(TIME_PATTERN);
  // A later date in the task description (e.g. “九点提醒我预订明天下午的车票”) is not the deadline.
  const beforeClock = clause.slice(0, clock?.index);
  const day = beforeClock.match(DAY_PATTERN)?.[0];
  if (!clock && !(day && hasTaskKeyword)) return null;
  const period = clock && beforeClock.match(PERIOD_PATTERN)?.[0];
  let dayLabel = (day || '今天').replace(/今日|今晚/, '今天').replace('明日', '明天');
  let hour = 18;
  let minute = 0;
  if (clock) {
    const [, colonHour, colonMinute, pointHour, half, pointMinute] = clock;
    hour = chineseHours[pointHour] ?? Number(colonHour ?? pointHour);
    minute = half ? 30 : Number(colonMinute ?? pointMinute ?? 0);
    if (period === '凌晨' && hour === 12) {
      hour = 0;
    } else if ((period === '晚上' || day === '今晚') && hour === 12) {
      const date = parseDueLabelToDateTime(dayLabel, now).date;
      if (date) dayLabel = getOffsetDateString(1, new Date(date + 'T00:00:00'));
      hour = 0;
    } else if (hour > 0 && hour < 12 &&
      (day === '今晚' || period === '下午' || period === '傍晚' || period === '晚上' || (period === '中午' && hour < 6))) {
      hour += 12;
    }
  }

  const date = parseDueLabelToDateTime(dayLabel, now).date;
  const group = date && date <= formatLocalDate(now) ? 'today' as const : 'upcoming' as const;
  const dueLabel = dayLabel + ' ' + String(hour).padStart(2, '0') + ':' + String(minute).padStart(2, '0');
  const matchedWords = [day, period, clock?.[0]].filter((part): part is string => Boolean(part));
  return { dueLabel, group, matchedWords };
}

/** Exact dates and calendar weeks are independent of the UI's overdue/upcoming groups. */
export function taskDateFilter(text: string, now = new Date()) {
  const day = text.match(DAY_PATTERN)?.[0];
  const week = text.match(/[本这下](?:周|星期)/)?.[0];
  if (day || week) {
    const start = parseDueLabelToDateTime(day || week + '一', now).date;
    const end = day ? start : parseDueLabelToDateTime(week + '日', now).date;
    return {
      label: day || week,
      matches(task: TaskItem) {
        const date = taskDueDate(task);
        return Boolean(date) && start <= date && date <= end;
      },
    };
  }
  if (/即将|后续/.test(text)) {
    const today = formatLocalDate(now);
    return { label: '即将到来的', matches: (task: TaskItem) => taskDueDate(task) > today };
  }
  return null;
}
