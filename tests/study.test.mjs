import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFunctions } from './load-functions.mjs';

const s = loadFunctions(
  ['stUrl', 'stAddDays', 'stFmtMin', 'stWeekStats', 'stCourseMinutes', 'stCourseProgress', 'stWeekRange', 'stWeekReport', 'stCourseReport', 'stCourseInstruction', 'stNotesLines', 'stPdfText', 'stPdfBuild', 'stParseEdital', 'stEditalProgress', 'stSplitTopics', 'stExamInstruction', 'stFileKind', 'stPace', 'ST_REVIEW_GAPS', 'stReviewPlan', 'stReviewsDue', 'stCanComplete', 'stAudioExt', 'stMapPath', 'stNormalize'],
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

test('stWeekRange: segunda a domingo (domingo pertence à semana que termina)', () => {
  assert.deepEqual(J(s.stWeekRange('2026-12-23')), { start: '2026-12-21', end: '2026-12-27' });
  assert.deepEqual(J(s.stWeekRange('2026-12-27')), { start: '2026-12-21', end: '2026-12-27' });
  assert.deepEqual(J(s.stWeekRange('2026-12-21')), { start: '2026-12-21', end: '2026-12-27' });
});

test('stWeekReport: só a semana atual, com anotações e aulas trabalhadas', () => {
  const study = {
    courses: [{ id: 'c', name: 'Vendas' }],
    lessons: [
      { id: 'a', courseId: 'c', title: 'Aula 1', done: true, doneAt: '2026-12-22', insights: 'i', recall: 'r', action: 'x', key: 'k', maps: [{}], audios: [], rev: [{ on: '2026-12-23', done: true }] },
      { id: 'b', courseId: 'c', title: 'Aula antiga', done: true, doneAt: '2026-12-10', maps: [], audios: [] },
    ],
    sessions: [
      { date: '2026-12-22', courseId: 'c', lessonId: 'a', minutes: 45, notes: 'nota' },
      { date: '2026-12-10', courseId: 'c', lessonId: 'b', minutes: 99 },
    ],
    scripts: [{ title: 'Está caro', kind: 'Objeção', practiced: 3 }, { title: 'Nada', kind: 'Outro', practiced: 0 }],
  };
  const r = J(s.stWeekReport(study, '2026-12-27'));
  assert.deepEqual(r.semana, { inicio: '2026-12-21', fim: '2026-12-27' });
  assert.equal(r.resumo.minutos_estudados, 45);
  assert.equal(r.resumo.sessoes, 1);
  assert.equal(r.resumo.aulas_concluidas, 1);
  assert.equal(r.resumo.revisoes_feitas, 1);
  assert.equal(r.sessoes[0].anotacoes, 'nota');
  assert.equal(r.sessoes[0].aula, 'Aula 1');
  assert.equal(r.aulas_trabalhadas.length, 1);
  assert.equal(r.aulas_trabalhadas[0].mapas_mentais, 1);
  assert.equal(r.roteiros_praticados.length, 1);
  assert.match(r.instrucao_para_ia, /questionário/);
  assert.equal(J(s.stWeekReport(null, '2026-12-27')).resumo.sessoes, 0);
});

test('edital: parse, progresso e preservação do estudado', () => {
  const a = J(s.stParseEdital('1. Crase\n- Concordância verbal\n• crase\n\n  Pontuação  '));
  assert.deepEqual(a.map((e) => e.text), ['Crase', 'Concordância verbal', 'Pontuação']);
  a[0].done = true;
  const b = J(s.stParseEdital('Crase\nPontuação\nSintaxe', a));
  assert.equal(b[0].done, true);
  assert.equal(b[0].id, a[0].id);
  assert.equal(b[1].done, false);
  assert.deepEqual(J(s.stEditalProgress(b)), { total: 3, done: 1, pct: 33 });
  assert.deepEqual(J(s.stEditalProgress(null)), { total: 0, done: 0, pct: 0 });
});

test('stSplitTopics: separa, limpa e não repete', () => {
  assert.deepEqual(J(s.stSplitTopics('crase, Concordância verbal;\ncrase\n , ')), ['crase', 'Concordância verbal']);
});

test('instrução de prova usa banca, cargo e número de questões', () => {
  const t = s.stExamInstruction({ banca: 'FCC', cargo: 'Analista' }, 'Português', 20);
  assert.match(t, /20 questões no estilo da banca FCC para o cargo de Analista/);
  assert.match(t, /Português/);
  assert.match(s.stExamInstruction(null, '', 1), /5 questões no estilo de provas de concurso/);
});

test('relatório por matéria: só a matéria, com tópicos, resumos e edital', () => {
  const study = {
    exam: { name: 'TRT 2', banca: 'FCC', cargo: 'Analista', date: '2027-03-01' },
    courses: [
      { id: 'p', name: 'Português', kind: 'materia', edital: [{ text: 'Crase', done: true }, { text: 'Pontuação', done: false }] },
      { id: 'm', name: 'Matemática', kind: 'materia', edital: [] },
    ],
    lessons: [{ id: 'l1', courseId: 'p', title: 'Português · 22/12', maps: [{}], audios: [] }],
    sessions: [
      { date: '2026-12-22', courseId: 'p', lessonId: 'l1', minutes: 50, notes: 'n', topics: ['Crase'], summary: 'Crase antes de feminino' },
      { date: '2026-12-22', courseId: 'm', minutes: 30, topics: ['Porcentagem'], summary: 'x' },
    ],
  };
  const r = J(s.stWeekReport(study, '2026-12-27', 'p', 20));
  assert.equal(r.materia, 'Português');
  assert.equal(r.concurso.banca, 'FCC');
  assert.equal(r.resumo.minutos_estudados, 50);
  assert.deepEqual(r.topicos_estudados_na_semana, ['Crase']);
  assert.equal(r.resumos_das_sessoes[0].resumo, 'Crase antes de feminino');
  assert.deepEqual(r.edital, { total: 2, estudados: 1, pendentes: ['Pontuação'] });
  assert.match(r.instrucao_para_ia, /20 questões no estilo da banca FCC/);
  assert.equal(r.aulas_trabalhadas.length, 1);
  const all = J(s.stWeekReport(study, '2026-12-27'));
  assert.equal(all.resumo.sessoes, 2);
  assert.equal(all.materia, undefined);
});

test('stCourseReport: módulos, professor, assunto, mapas e instrução', () => {
  const study = {
    exam: { name: 'TRT', banca: 'FCC' },
    courses: [{ id: 'c', name: 'Vende-C', kind: 'curso', notes: 'geral', totalLessons: 5 }],
    lessons: [
      { id: 'l1', courseId: 'c', title: 'M1 · Funil', module: 'M1', teacher: 'Flávio', subject: 'Funil', insights: 'x', maps: [{ name: 'Mapa 1', kind: 'img', data: 'data:image/jpeg;base64,AA' }, { name: 'P', kind: 'pdf' }] },
      { id: 'l2', courseId: 'c', title: 'M2 · Preço', module: 'M2', done: true, maps: [] },
      { id: 'x', courseId: 'outro', title: 'z', maps: [] },
    ],
    sessions: [{ courseId: 'c', lessonId: 'l1', date: '2026-12-20', minutes: 30, notes: 'n', topics: ['a'], summary: 'r' }],
  };
  const r = J(s.stCourseReport(study, 'c', 20));
  assert.equal(r.curso.tipo, 'curso');
  assert.equal(r.concurso, undefined);
  assert.equal(r.modulos.length, 2);
  assert.equal(r.modulos[0].aulas[0].professor, 'Flávio');
  assert.equal(r.modulos[0].aulas[0].mapas_mentais[0].imagem_base64, 'data:image/jpeg;base64,AA');
  assert.equal(r.modulos[0].aulas[0].mapas_mentais[1].observacao, 'arquivo não incluído');
  assert.equal(r.sessoes[0].resumo, 'r');
  assert.match(r.instrucao_para_ia, /20 perguntas/);
  assert.equal(s.stCourseReport(study, 'nada'), null);
  study.courses[0].kind = 'materia';
  assert.equal(J(s.stCourseReport(study, 'c', 10)).concurso.banca, 'FCC');
});

test('stCourseInstruction: questionário, mapa mental ou os dois', () => {
  assert.match(s.stCourseInstruction('Vendas', 15), /15 perguntas/);
  assert.doesNotMatch(s.stCourseInstruction('Vendas', 15, 'quiz'), /Mermaid/);
  const m = s.stCourseInstruction('Vendas', 15, 'map');
  assert.match(m, /Mermaid/);
  assert.doesNotMatch(m, /perguntas/);
  const b = s.stCourseInstruction('Vendas', 15, 'both');
  assert.match(b, /Mermaid[\s\S]*15 perguntas/);
});

test('PDF das anotações: linhas, acentos e estrutura válida', () => {
  const study = {
    courses: [{ id: 'c', name: 'Vendas (B2B)', kind: 'curso', notes: 'geral\nsegunda linha', totalLessons: 3 }],
    lessons: [{ id: 'l1', courseId: 'c', title: 'Funil', module: 'Módulo 1', teacher: 'Flávio', subject: 'Prospecção', key: 'ideia', insights: 'a\nb', maps: [] }],
    sessions: [{ courseId: 'c', lessonId: 'l1', date: '2026-12-20', minutes: 30, notes: 'n', topics: ['x'], summary: 'r' }],
  };
  const lines = J(s.stNotesLines(s.stCourseReport(study, 'c', 10)));
  assert.equal(lines[0].k, 'title');
  assert.ok(lines.some((l) => l.k === 'h1' && l.t === 'Módulo 1'));
  assert.ok(lines.some((l) => l.k === 'label' && l.t === 'Insights'));
  assert.equal(s.stPdfText('Ação — “ok” 😀 ✓'), 'A\u00e7\u00e3o \x97 \x93ok\x94  ');
  assert.equal(s.stPdfText('ĉ'), '?');
  const pdf = s.stPdfBuild(lines);
  assert.ok(pdf.startsWith('%PDF-1.4') && pdf.endsWith('%%EOF'));
  assert.match(pdf, /\/Count 1/);
  assert.ok(pdf.includes('(Vendas \\(B2B\\)) Tj'));
  const start = Number(/startxref\n(\d+)/.exec(pdf)[1]);
  assert.ok(pdf.slice(start).startsWith('xref'));
  // muitas linhas → várias páginas, com contagem coerente
  const many = Array.from({ length: 300 }, (_, i) => ({ k: 'body', t: 'linha ' + i }));
  const big = s.stPdfBuild(many);
  const n = Number(/\/Count (\d+)/.exec(big)[1]);
  assert.ok(n >= 4);
  assert.equal((big.match(/\/Type \/Page /g) || []).length, n);
});
