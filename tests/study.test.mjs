import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const s = loadFunctions(
  ['stUrl', 'stAddDays', 'stFmtMin', 'stWeekStats', 'stCourseMinutes', 'stCourseProgress', 'stFileKind', 'stPace', 'ST_REVIEW_GAPS', 'stReviewPlan', 'stReviewsDue', 'stCanComplete', 'stAudioExt', 'stMapPath', 'stNormalize'],
  { URL },
  'study.js',
);
const J = (x) => JSON.parse(JSON.stringify(x));

test('stUrl: só https', () => {
  assert.equal(s.stUrl('https://curso.com/a'), 'https://curso.com/a');
  assert.equal(s.stUrl('http://x.com'), '');
  assert.equal(s.stUrl('curso'), '');
});

test('stFmtMin e estatísticas da semana', () => {
  assert.equal(s.stFmtMin(45), '45 min');
  assert.equal(s.stFmtMin(80), '1 h 20 min');
  assert.equal(s.stFmtMin(120), '2 h');
  // 2026-12-23 é quarta: a semana começa em 2026-12-21
  const sess = [
    { courseId: 'a', date: '2026-12-20', minutes: 60 },
    { courseId: 'a', date: '2026-12-21', minutes: 30 },
    { courseId: 'b', date: '2026-12-23', minutes: 45 },
  ];
  assert.deepEqual(J(s.stWeekStats(sess, '2026-12-23')), { minutes: 75, sessions: 2 });
  assert.equal(s.stCourseMinutes(sess, 'a'), 90);
});

test('stCourseProgress usa o maior entre total informado e aulas cadastradas', () => {
  const lessons = [{ courseId: 'a', done: true }, { courseId: 'a', done: false }, { courseId: 'b', done: true }];
  assert.deepEqual(J(s.stCourseProgress(lessons, 'a', 10)), { done: 1, total: 10, pct: 10 });
  assert.deepEqual(J(s.stCourseProgress(lessons, 'a', 0)), { done: 1, total: 2, pct: 50 });
  assert.deepEqual(J(s.stCourseProgress([], 'z', 0)), { done: 0, total: 0, pct: 0 });
});

test('arquivos: tipo e caminho no Storage (pasta do usuário)', () => {
  assert.equal(s.stFileKind('mapa.PNG', ''), 'image');
  assert.equal(s.stFileKind('x', 'application/pdf'), 'pdf');
  assert.equal(s.stFileKind('x.exe', 'application/x-msdownload'), '');
  assert.equal(s.stMapPath('u-1', 'l 2/../x', 'image', 123), 'u-1/l2x-123.jpg');
  assert.equal(s.stMapPath('u-1', 'l2', 'pdf', 5), 'u-1/l2-5.pdf');
});

test('stNormalize: completa a forma sem perder dados', () => {
  const n = J(s.stNormalize({ courses: [{ id: 'a', name: 'X' }, null], lessons: [{ id: 'l', title: 'T' }] }));
  assert.equal(n.courses.length, 1);
  assert.deepEqual(n.lessons[0].maps, []);
  assert.equal(n.shortcut, 'Foco Estudo');
  assert.deepEqual(J(s.stNormalize(undefined)).sessions, []);
});

test('stPace: ritmo até o prazo', () => {
  const p = { done: 2, total: 18 };
  assert.deepEqual(J(s.stPace(p, '2027-01-05', '2026-12-21')), { daysLeft: 16, remaining: 16, perDay: 1, late: false });
  assert.equal(s.stPace(p, '', '2026-12-21'), null);
  assert.equal(J(s.stPace(p, '2026-12-20', '2026-12-21')).late, true);
  assert.equal(J(s.stPace({ done: 18, total: 18 }, '2026-12-20', '2026-12-21')).late, false);
});

test('revisão espaçada: 1, 3 e 7 dias; só as vencidas aparecem', () => {
  assert.deepEqual(J(s.stReviewPlan('2026-12-28')), [
    { on: '2026-12-29', done: false },
    { on: '2026-12-31', done: false },
    { on: '2027-01-04', done: false },
  ]);
  const lessons = [
    { id: 'a', title: 'A1', courseId: 'c', done: true, rev: [{ on: '2026-12-29', done: true }, { on: '2026-12-31', done: false }, { on: '2027-01-04', done: false }] },
    { id: 'b', title: 'B1', courseId: 'c', done: false, rev: [{ on: '2026-12-01', done: false }] },
  ];
  const due = J(s.stReviewsDue(lessons, '2026-12-31'));
  assert.equal(due.length, 1);
  assert.equal(due[0].idx, 1);
  assert.equal(due[0].lessonId, 'a');
  assert.equal(s.stReviewsDue(lessons, '2026-12-30').length, 0);
});

test('conclusão exige recordação e ação; extensão do áudio; caminho do áudio', () => {
  assert.equal(s.stCanComplete({ recall: 'x', action: 'y' }), true);
  assert.equal(s.stCanComplete({ recall: 'x', action: '  ' }), false);
  assert.equal(s.stCanComplete(null), false);
  assert.equal(s.stAudioExt('audio/mp4;codecs=mp4a.40.2'), 'm4a');
  assert.equal(s.stAudioExt('audio/webm;codecs=opus'), 'webm');
  assert.equal(s.stAudioExt(''), 'webm');
  assert.equal(s.stMapPath('u1', 'l1', 'audio', 5, 'm4a'), 'u1/l1-5.m4a');
  assert.equal(s.stMapPath('u1', 'l1', 'audio', 5, '../x'), 'u1/l1-5.webm');
  assert.equal(s.stMapPath('u1', 'l1', 'pdf', 5), 'u1/l1-5.pdf');
});
