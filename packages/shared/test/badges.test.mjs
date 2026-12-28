import test from 'node:test';
import assert from 'node:assert/strict';
import { BADGE_RULES } from '../dist/index.js';

const NONE = { spotSessions: 0, onebackSessions: 0, gamesTried: [], fullGoalDays: 0, bestStreak: 0, totalMinutes: 0 };
const facts = (stats = {}, totalSessions = 0) => ({ totalSessions, badgeStats: { ...NONE, ...stats } });
const earned = (p) => Object.keys(BADGE_RULES).filter((id) => BADGE_RULES[id](p));

test('nine badges, in display order', () => {
  assert.deepEqual(Object.keys(BADGE_RULES), ['first', 'spot10', 'oneback10', 'allGames', 'firstFullDay', 'fullDays10', 'streak7', 'minutes60', 'sessions50']);
});

test('a new patient has none', () => {
  assert.deepEqual(earned(facts()), []);
});

test('each rule turns on exactly at its threshold', () => {
  const cases = [
    ['first', facts({}, 0), facts({}, 1)],
    ['spot10', facts({ spotSessions: 9 }), facts({ spotSessions: 10 })],
    ['oneback10', facts({ onebackSessions: 9 }), facts({ onebackSessions: 10 })],
    ['allGames', facts({ gamesTried: ['spot', 'oneback'] }), facts({ gamesTried: ['spot', 'oneback', 'maze'] })],
    ['firstFullDay', facts({ fullGoalDays: 0 }), facts({ fullGoalDays: 1 })],
    ['fullDays10', facts({ fullGoalDays: 9 }), facts({ fullGoalDays: 10 })],
    ['streak7', facts({ bestStreak: 6 }), facts({ bestStreak: 7 })],
    ['minutes60', facts({ totalMinutes: 59 }), facts({ totalMinutes: 60 })],
    ['sessions50', facts({}, 49), facts({}, 50)],
  ];
  for (const [id, below, at] of cases) {
    assert.equal(BADGE_RULES[id](below), false, `${id} below`);
    assert.equal(BADGE_RULES[id](at), true, `${id} at`);
  }
});

test('trying every game means every game open to play, the maze too', () => {
  assert.equal(BADGE_RULES.allGames(facts({ gamesTried: ['oneback', 'spot', 'maze'] })), true);
  assert.equal(BADGE_RULES.allGames(facts({ gamesTried: ['oneback', 'spot'] })), false);
});

test('rules read only cumulative or best values: a long-ago streak still counts', () => {
  assert.deepEqual(earned(facts({ bestStreak: 12, spotSessions: 3 }, 3)), ['first', 'streak7']);
});
