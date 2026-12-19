import type { TaskGroup, TaskItem } from './types';

const pad = (value: number) => String(value).padStart(2, '0');
const unscheduled = '某天 / 随时';
const offsets: Record<string, number> = {
  今天: 0, 今日: 0, 今晚: 0, 明天: 1, 明日: 1, 后天: 2, 大后天: 3,
};

export function formatLocalDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function getOffsetDateString(daysOffset: number, anchor = new Date()): string {
  const date = new Date(anchor);
  date.setDate(date.getDate() + daysOffset);
  return formatLocalDate(date);
}

function resolveDate(label: string, anchor: Date): string {
  const iso = label.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const parts = iso || label.match(/^(?:(\d{4})年)?(\d{1,2})月(\d{1,2})[日号]?$/);
  if (parts) {
    // The old picker omitted the year only for dates in the same year.
    const year = Number(parts[1] || anchor.getFullYear());
    const month = Number(parts[2]);
    const day = Number(parts[3]);
    const date = new Date(year, month - 1, day);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return '';
    return formatLocalDate(date);
  }

  if (!Number.isFinite(anchor.getTime())) return '';
  if (typeof offsets[label] === 'number') return getOffsetDateString(offsets[label], anchor);

  const weekday = label.match(/^([本这下]?)(?:周|星期)([一二三四五六日天])$/);
  if (!weekday) return '';
  // Weeks start on Monday. An unqualified weekday means the next occurrence, including today.
  const target = '一二三四五六日'.indexOf(weekday[2].replace('天', '日'));
  const diff = target - ((anchor.getDay() + 6) % 7);
  const offset = weekday[1] === '下' ? diff + 7 : weekday[1] ? diff : (diff + 7) % 7;
  return getOffsetDateString(offset, anchor);
}

/** Parse known dates only. Sprint names and other free-form labels aren't reminder times. */
export function parseDueLabelToDateTime(dueLabel: string, anchor = new Date()) {
  const raw = typeof dueLabel === 'string' ? dueLabel.trim() : '';
  const clock = raw.match(/(\d{1,2})\s*[:：]\s*(\d{2})$/);
  const day = clock ? raw.slice(0, clock.index).trim().replace(/T$/, '') : raw;
  const date = resolveDate(!day && clock ? '今天' : day, anchor);
  if (!date || !clock) return { date, time: '' };
  let hour = Number(clock[1]);
  if (hour > 23 || Number(clock[2]) > 59) return { date: '', time: '' };
  if (day === '今晚' && hour > 0 && hour < 12) hour += 12;
  return { date, time: `${pad(hour)}:${clock[2]}` };
}

/** Store a local calendar date, never a relative day or a UTC timestamp. */
export function formatDateTimeToDueLabel(date: string, time: string, now = new Date()): {
  dueLabel: string;
  suggestedGroup: TaskGroup;
} {
  const today = formatLocalDate(now);
  const day = date.trim() || (time.trim() ? today : '');
  if (!day) return { dueLabel: unscheduled, suggestedGroup: 'someday' };
  return {
    dueLabel: `${day} ${time.trim()}`.trim(),
    // Keep overdue tasks visible in the today list, but never move their actual due date.
    suggestedGroup: day <= today ? 'today' : 'upcoming',
  };
}

export function normalizeTaskDue<T extends Pick<TaskItem, 'dueLabel' | 'group'>>(
  task: T,
  anchor = new Date(),
  now = anchor
): T {
  if (task.group === 'someday') return task;
  const { date, time } = parseDueLabelToDateTime(task.dueLabel ?? '', anchor);
  if (!date) return task;
  const { dueLabel, suggestedGroup: group } = formatDateTimeToDueLabel(date, time, now);
  return task.dueLabel === dueLabel && task.group === group ? task : { ...task, dueLabel, group };
}

export function taskDateAnchor(task: TaskItem): Date {
  // Legacy relative labels must not drift on a rename, on sync, or when the app reopens.
  return new Date(task.createdAt ?? task.updatedAt ?? NaN);
}

export function taskForCalendar<T extends TaskItem>(task: T, now = new Date()): T {
  return normalizeTaskDue(task, taskDateAnchor(task), now);
}

export function taskDueDate(task: TaskItem): string {
  if (task.group === 'someday') return '';
  return parseDueLabelToDateTime(task.dueLabel ?? '', taskDateAnchor(task)).date;
}

/** Keep overdue work visible, but don't count past completions in today's progress. */
export function dailyTaskSummary<T extends TaskItem>(tasks: T[], now = new Date()) {
  const today = formatLocalDate(now);
  const pendingToday: T[] = [];
  const completedToday: T[] = [];
  for (const task of tasks) {
    const due = taskDueDate(task);
    if (task.completed) {
      if (due === today) completedToday.push(task);
    } else if (due ? due <= today : task.group === 'today') {
      pendingToday.push(task);
    }
  }
  return { pendingToday, completedToday };
}

export function dueLabelForGroup(dueLabel: string, group: TaskGroup, now = new Date()): string {
  if (group === 'someday') return unscheduled;
  const { date, time } = parseDueLabelToDateTime(dueLabel, now);
  const today = formatLocalDate(now);
  const nextDate = group === 'today' ? today : date > today ? date : getOffsetDateString(1, now);
  const nextTime = date ? time : group === 'today' ? '18:00' : '10:00';
  return formatDateTimeToDueLabel(nextDate, nextTime, now).dueLabel;
}

/** Relative dates are presentation only and never get written back by the editor. */
export function formatTaskDueLabel(dueLabel: string, now = new Date()): string {
  if (typeof dueLabel !== 'string') return '';
  const match = dueLabel.match(/^(\d{4})-(\d{2})-(\d{2})( \d{2}:\d{2})?$/);
  if (!match) return dueLabel;
  const date = dueLabel.slice(0, 10);
  const suffix = match[4] || '';
  if (date === formatLocalDate(now)) return '今天' + suffix;
  if (date === getOffsetDateString(1, now)) return '明天' + suffix;
  if (date === getOffsetDateString(2, now)) return '后天' + suffix;
  if (Number(match[1]) !== now.getFullYear()) return dueLabel;
  return `${Number(match[2])}月${Number(match[3])}日${suffix}`;
}
