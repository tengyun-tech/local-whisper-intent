import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDueLabelToDateTime } from '../src/taskDates';
import { parseTaskTime } from '../src/taskTimeIntent';

test('parses Chinese relative day, period and half-hour clock', () => {
  const now = new Date('2026-12-19T10:00:00');
  const res = parseTaskTime('明天下午三点半开会', true, now);
  assert.ok(res);
  assert.equal(res.dueLabel, '明天 15:30');
  assert.equal(res.group, 'upcoming');
  assert.deepEqual(parseDueLabelToDateTime(res.dueLabel, now), { date: '2026-12-20', time: '15:30' });
});

test('parses colon clock and evening period', () => {
  const now = new Date('2026-12-19T10:00:00');
  const res = parseTaskTime('今晚 9:15 提交代码', true, now);
  assert.ok(res);
  assert.equal(res.dueLabel, '今天 21:15');
  assert.equal(res.group, 'today');
  assert.deepEqual(parseDueLabelToDateTime(res.dueLabel, now), { date: '2026-12-19', time: '21:15' });
});

test('returns null when clause has no time or task keyword', () => {
  const now = new Date('2026-12-19T10:00:00');
  const res = parseTaskTime('随便聊聊天气', false, now);
  assert.equal(res, null);
});
