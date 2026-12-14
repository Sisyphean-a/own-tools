const test = require('node:test');
const assert = require('node:assert/strict');

const { renderDailyReportHtml } = require('../src/ui/dailyReportView');

function createProject(overrides = {}) {
  return {
    repoPath: 'f:/repo/main',
    branch: 'main',
    totalActiveTimeMs: 7_200_000,
    totalLocAdded: 20,
    totalLocDeleted: 5,
    trackedLocAdded: 14,
    trackedLocDeleted: 5,
    untrackedLocAdded: 6,
    untrackedLocDeleted: 0,
    locByFileType: {
      js: { locAdded: 12, locDeleted: 3 },
      vue: { locAdded: 8, locDeleted: 2 }
    },
    sessions: [],
    ...overrides
  };
}

test('renders only non-zero day rows', () => {
  const html = renderDailyReportHtml({
    periodType: 'month',
    periodLabel: '本月',
    dateRangeStart: '2026-04-01',
    dateRangeEnd: '2026-04-09',
    projects: {
      'f:/repo/main||main': createProject()
    },
    days: [
      { date: '2026-04-01', totalActiveTimeMs: 3_433_000, totalLocAdded: 10, totalLocDeleted: 2, totalLoc: 12 },
      { date: '2026-04-02', totalActiveTimeMs: 3_219_000, totalLocAdded: 6, totalLocDeleted: 4, totalLoc: 10 },
      { date: '2026-04-03', totalActiveTimeMs: 0, totalLocAdded: 0, totalLocDeleted: 0, totalLoc: 0 }
    ]
  });

  assert.match(html, /2026-04-01/);
  assert.match(html, /2026-04-02/);
  assert.doesNotMatch(html, /2026-04-03/);
  assert.match(html, /\+10\/-2/);
  assert.match(html, /\+6\/-4/);
});

test('limits session detail rows to the most recent entries', () => {
  const sessions = Array.from({ length: 25 }).map((_, index) => {
    const day = String(index + 1).padStart(2, '0');
    return {
      branch: 'main',
      startTime: Date.parse(`2026-04-${day}T01:00:00.000Z`),
      endTime: Date.parse(`2026-04-${day}T02:00:00.000Z`),
      durationMs: 1_000 + index,
      locAdded: index + 1,
      locDeleted: 1
    };
  });

  const html = renderDailyReportHtml({
    periodType: 'month',
    periodLabel: '本月',
    dateRangeStart: '2026-04-01',
    dateRangeEnd: '2026-04-30',
    projects: {
      'f:/repo/main||main': createProject({
        sessions,
        totalActiveTimeMs: 50_000,
        totalLocAdded: 200,
        totalLocDeleted: 25
      })
    },
    days: [
      { date: '2026-04-25', totalActiveTimeMs: 2_000, totalLocAdded: 25, totalLocDeleted: 1, totalLoc: 26 }
    ]
  });

  assert.match(html, /2026-04-25/);
  assert.match(html, /2026-04-06/);
  assert.doesNotMatch(html, /2026-04-05/);
});

test('handles empty data', () => {
  const html = renderDailyReportHtml(null);
  assert.match(html, /暂无统计数据/);
});
