'use strict';

const main = document.querySelector('#main');
const root = '#/';
const storageKey = 'french-reading-v1';
const emptyProgress = () => ({ viewedMaterials: [], exercises: {} });
let progress = emptyProgress();
let lessons, lesson, app, lessonPath, exercisePath;
const combosById = new Map();
let currentAudio;
let session;
const failedAudio = new Set();
const examplesById = new Map();

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('aria-') || key === 'role' || key === 'scope') node.setAttribute(key, value);
    else node[key] = value;
  }
  node.append(...children.flat().filter(child => child != null));
  return node;
}

const p = (value, className = '') => el('p', { className }, value);
const fr = value => el('span', { lang: 'fr' }, value);

function segmented(value, segments) {
  return fr(segments && lesson.combos
    ? segments.map(({ t, c }) => c ? comboSpan(t, c) : t)
    : value);
}

function comboSpan(text, id) {
  const span = el('span', { className: `combo combo-${id}` }, text);
  span.style.setProperty('--combo-bg', `var(--combo-${id}-bg)`);
  span.style.setProperty('--combo-fg', `var(--combo-${id}-fg)`);
  return span;
}

function colorLegend() {
  if (!lesson.combos) return null;
  return el('aside', { className: 'panel color-legend', 'aria-label': app.legendTitle },
    el('strong', {}, app.legendTitle),
    el('ul', { className: 'color-chips' }, lesson.combos.map(combo =>
      el('li', {}, segmented(combo.name, [{ t: combo.name, c: combo.id }]), combo.sound))),
    app.legendLead ? p(app.legendLead, 'legend-lead') : null);
}
const button = (label, action, className = 'button', props = {}) =>
  el('button', { type: 'button', className, onclick: action, ...props }, label);
const link = (label, href, className = '') => el('a', { href, className }, label);
const count = (value, total) => `${value} ${app.of} ${total}`;

function ruleText(value) {
  return (value ?? '').split(/(\[[^\]]+\])/u).map((part, index) =>
    index % 2 ? el('span', { className: 'ipa' }, part) : part);
}

function loadProgress() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(saved?.viewedMaterials)) progress.viewedMaterials = saved.viewedMaterials;
    if (saved?.exercises && typeof saved.exercises === 'object') progress.exercises = saved.exercises;
  } catch {
    // Продолжение урока доступно и при отключённом хранилище.
  }
}

function saveProgress() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(progress));
  } catch {
    // Прогресс остаётся доступен до закрытия страницы.
  }
}

function stopAudio() {
  currentAudio?.pause();
  currentAudio = null;
}

function audioButton(filename, label, visibleLabel = '', actionLabel = app.listen) {
  const unavailable = () => el('span', { className: 'audio-note', role: 'status' }, app.audioUnavailable);
  if (!filename || failedAudio.has(filename)) return unavailable();
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('aria-hidden', 'true');
  const triangle = document.createElementNS(icon.namespaceURI, 'path');
  triangle.setAttribute('d', 'M9 5.5v13L19 12z');
  icon.append(triangle);
  const control = button([icon, visibleLabel], async () => {
    stopAudio();
    const audio = new Audio('audio/' + encodeURIComponent(filename));
    currentAudio = audio;
    const markUnavailable = () => {
      if (currentAudio === audio) stopAudio();
      failedAudio.add(filename);
      control.replaceWith(unavailable());
    };
    audio.addEventListener('error', markUnavailable, { once: true });
    try {
      await audio.play();
    } catch (error) {
      if (error.name !== 'AbortError') markUnavailable();
    }
  }, visibleLabel ? 'audio audio-labeled' : 'audio', {
    'aria-label': label ? `${actionLabel}: ${label}` : actionLabel
  });
  return control;
}

function audioOf(id) {
  return id ? examplesById.get(id)?.audio ?? id + '.mp3' : null;
}

function cover(title, lead, kicker, extra) {
  return el('section', { className: 'cover' }, kicker, el('h1', {}, title), p(lead), extra);
}

function toneClass(tone, entry = lesson) {
  return entry.id === 'lesson-2' ? `lesson-two-tone-${tone % 4}` : `tone-${tone}`;
}

function heading(title, lead, tone) {
  const className = tone === undefined ? 'page-heading' : `page-heading card-heading ${toneClass(tone)}`;
  return el('header', { className }, el('h1', {}, title), p(lead));
}

function progressBar(value, total, labels = app) {
  const percent = total ? Math.round(value / total * 100) : 0;
  return el('div', { className: 'progress' },
    el('div', { className: 'progress-label' }, el('span', {}, labels.progressLabel), el('strong', {}, percent + '%')),
    el('progress', { max: 100, value: percent, 'aria-label': labels.progressLabel }));
}

function lessonProgress(entry = lesson) {
  const materials = entry.sections.flatMap(section => section.materials);
  const viewed = materials.filter(material => progress.viewedMaterials.includes(material.id)).length;
  const done = entry.exercises.filter(exercise => progress.exercises[exercise.id]?.done).length;
  return progressBar(viewed + done, materials.length + entry.exercises.length, entry.app);
}

function tile({ title, href, lead, tone = 0, top, extra, featured = false, entry = lesson }) {
  return el('a', { href, className: `tile ${toneClass(tone, entry)}${featured ? ' featured' : ''}` },
    top ? p(top, 'kicker') : null, el('h2', {}, title), lead ? p(lead) : null, extra,
    el('span', { className: 'tile-arrow', 'aria-hidden': 'true' }));
}

function breadcrumbs(ancestors, current) {
  return el('nav', { className: 'breadcrumbs', 'aria-label': 'Путь к странице' },
    ...ancestors.map(([label, href]) => link(label, href)),
    el('span', { 'aria-current': 'page' }, current));
}

function show(ancestors, title, ...content) {
  main.replaceChildren(ancestors.length ? breadcrumbs(ancestors, title) : '', ...content);
  document.title = title === app.name ? title : `${title} — ${app.name}`;
  window.scrollTo(0, 0);
  const titleNode = main.querySelector('h1');
  titleNode.tabIndex = -1;
  titleNode.focus({ preventScroll: true });
}

function materialContent(material) {
  if (material.layout === 'alphabet-grid') {
    return el('div', { className: 'alphabet' }, material.examples.map(example =>
      el('article', { className: 'letter-card' },
        el('strong', { className: 'letter' }, fr(example.word)),
        el('span', { className: 'letter-name' }, fr(example.name)),
        el('span', {}, ruleText(example.ipa)),
        audioButton(example.audio, example.name ?? example.word))));
  }
  return material.tables.map(table => {
    const scroller = el('div', { className: 'table-scroll', tabIndex: 0, role: 'region',
      'aria-label': table.title || app.examples },
      el('table', {},
        el('thead', {}, el('tr', {},
          [app.lettersCol, app.soundCol, app.exampleCol, app.translationCol, app.listen]
            .map(label => el('th', { scope: 'col' }, label)))),
        el('tbody', {}, table.rows.map(({ letters, lettersSegments, ipa, example }) => el('tr', {},
          el('th', { scope: 'row' }, lesson.combos ? segmented(letters, lettersSegments) : ruleText(letters)),
          el('td', {}, lesson.combos ? ipa : ruleText(ipa)),
          el('td', {}, el('strong', {}, segmented(example.word, example.segments)),
            el('span', { className: 'example-detail' }, ruleText(example.ipa))),
          el('td', {}, example.ru), el('td', {}, audioButton(example.audio, example.word)))))));
    return el('section', { className: 'panel rule-table' }, table.title ? el('h2', {}, ruleText(table.title)) : null, scroller);
  });
}

function route() {
  stopAudio();
  session = null;
  const [lessonId, part, itemId, ...rest] = location.hash.slice(2).split('/');
  lesson = lessons.get(lessonId) ?? lessons.values().next().value;
  app = lesson.app;
  lessonPath = root + lesson.id;
  exercisePath = lessonPath + '/exercises';
  const home = [app.toHome, root];
  const lessonCrumb = [lesson.kicker, lessonPath];
  if (!lessonId) {
    show([], app.name,
      cover(app.name, app.homeLead, el('p', { className: 'cover-kicker', lang: 'fr' }, app.frenchName)),
      el('div', { className: 'tiles home-tiles' }, [...lessons.values()].map((entry, tone) => tile({
        title: entry.title, href: root + entry.id, top: entry.kicker, lead: entry.tileLead ?? entry.app.lessonTileLead,
        tone, entry, extra: lessonProgress(entry)
      }))));
    return;
  }
  if (lessonId === lesson.id && !part) {
    const sections = lesson.sections.map((section, tone) => tile({
      title: section.title, href: `${lessonPath}/${section.id}`, tone, lead: ruleText(section.lead),
      extra: progressBar(section.materials.filter(material => progress.viewedMaterials.includes(material.id)).length,
        section.materials.length)
    }));
    show([home], lesson.kicker, cover(lesson.title, lesson.intro, p(lesson.kicker, 'cover-kicker'), lessonProgress()),
      colorLegend(), el('div', { className: 'tiles' },
        tile({ title: app.exercises, href: exercisePath, tone: 7, featured: true,
          extra: progressBar(lesson.exercises.filter(exercise => progress.exercises[exercise.id]?.done).length,
            lesson.exercises.length) }), sections),
      button(app.resetProgress, () => {
        if (!window.confirm(app.resetConfirm)) return;
        const materialIds = new Set(lesson.sections.flatMap(section => section.materials.map(material => material.id)));
        progress.viewedMaterials = progress.viewedMaterials.filter(id => !materialIds.has(id));
        for (const exercise of lesson.exercises) delete progress.exercises[exercise.id];
        saveProgress();
        route();
      }, 'button reset'));
    return;
  }
  if (lessonId === lesson.id && part === 'exercises' && !rest.length) {
    if (!itemId) {
      show([home, lessonCrumb], app.exercises, heading(app.exercises, ''),
        el('div', { className: 'tiles' }, lesson.exercises.map((exercise, index) => {
          const saved = progress.exercises[exercise.id];
          return tile({ title: exercise.title, href: `${exercisePath}/${exercise.id}`, tone: index,
            lead: exercise.instruction, extra: p(saved?.done ? app.completed :
              `${app.progressLabel} · ${count(saved?.correct ?? 0, exercise.items.length)}`, 'tile-status') });
        })));
      return;
    }
    const exercise = lesson.exercises.find(entry => entry.id === itemId);
    if (exercise) {
      const exerciseBody = el('div', { id: 'exercise-body' });
      show([home, lessonCrumb, [app.exercises, exercisePath]], exercise.title,
        heading(exercise.title, exercise.instruction, lesson.exercises.indexOf(exercise)), colorLegend(), exerciseBody);
      startExercise(exercise);
      return;
    }
  }
  const tone = lesson.sections.findIndex(section => section.id === part);
  if (lessonId === lesson.id && tone !== -1 && !rest.length) {
    const section = lesson.sections[tone];
    const sectionPath = `${lessonPath}/${section.id}`;
    if (!itemId) {
      show([home, lessonCrumb], section.title, heading(section.title, ruleText(section.lead), tone),
        colorLegend(), el('div', { className: 'tiles' }, section.materials.map(material => tile({
          title: material.title, href: `${sectionPath}/${material.id}`, tone,
          extra: progress.viewedMaterials.includes(material.id) ? p(app.completed, 'tile-status') : null
        }))));
      return;
    }
    const material = section.materials.find(entry => entry.id === itemId);
    if (material) {
      if (!progress.viewedMaterials.includes(material.id)) {
        progress.viewedMaterials.push(material.id);
        saveProgress();
      }
      show([home, lessonCrumb, [section.title, sectionPath]], material.title,
        heading(material.title, ruleText(material.explainer), tone), colorLegend(), ...[materialContent(material)].flat(),
        material.notes?.length ? el('aside', { className: 'notes' }, material.notes.map(note => p(ruleText(note)))) : null);
      return;
    }
  }
  show([home, lessonCrumb], 'Страница не найдена', heading('Страница не найдена', ''), link(app.toLesson, lessonPath, 'button primary'));
}

function startExercise(exercise, items = exercise.items) {
  session = { exercise, items, index: 0, results: [] };
  openTask();
}

function openTask(focus = false) {
  session.task = { selected: new Set(), placements: new Map(), activeWord: null, step: 0 };
  renderTask(focus ? (session.exercise.type === 'mini-text' ? 'step-title' : 'task-title') : undefined);
}

const apostrophes = value => value.replaceAll('’', "'");
const liaisonLabel = value => value === 'yes' ? app.liaisonYes : app.liaisonNo;
const silentLabel = (item, indices) => indices.length
  ? indices.map(index => item.letters[index]).join(', ') : 'Нет немых букв';

function record(correct, answer, expected, prompt) {
  const item = session.items[session.index];
  session.task.result = { correct, answer, expected, prompt };
  const id = session.exercise.id;
  const previous = progress.exercises[id];
  const answers = { ...previous?.answers, [item.id]: correct };
  const total = session.exercise.items.length;
  progress.exercises[id] = {
    total, answers,
    correct: session.exercise.items.filter(entry => answers[entry.id] === true).length,
    done: Boolean(previous?.done) || session.index === session.items.length - 1
  };
  saveProgress();
}

function answerChoice(item, type, choice) {
  const label = type === 'liaison-yesno' ? liaisonLabel : value => value;
  session.task.choice = choice;
  record(apostrophes(choice) === apostrophes(item.answer), label(choice), label(item.answer),
    item.word ?? item.phrase ?? item.answer);
  renderTask('feedback');
}

function choiceContent(item, type) {
  const task = session.task;
  const liaison = type === 'liaison-yesno';
  const options = liaison ? ['yes', 'no'] : item.options;
  const word = item.phrase ?? item.word;
  return [
    word ? p(fr(word), 'prompt') : null,
    item.audioOf ? audioButton(audioOf(item.audioOf), word, app.listen) : null,
    el('div', { className: 'options' }, options.map(choice => {
      const match = apostrophes(choice) === apostrophes(item.answer);
      const state = task.result && (match ? ' good' : choice === task.choice ? ' bad' : '');
      return button(liaison ? liaisonLabel(choice) : choice, () => answerChoice(item, type, choice),
        'button option' + (state || ''), { disabled: Boolean(task.result) });
    }))
  ];
}

function recordingContent(item) {
  const task = session.task;
  task.recordings ??= shuffle(item.options);
  const label = index => `${app.recording} ${index + 1}`;
  const expected = task.recordings.findIndex(option => option.id === item.answer);
  return [
    p(segmented(item.word, item.segments), 'prompt'),
    el('div', { className: 'recordings' }, task.recordings.map((option, index) => {
      const state = task.result ? (index === expected ? ' good' : index === task.choice ? ' bad' : '') : '';
      return el('div', { className: 'recording' + state },
        audioButton(audioOf(option.audioOf), label(index), label(index)),
        button(app.chooseRecording, () => {
          task.choice = index;
          record(option.id === item.answer, label(index), label(expected), item.word);
          renderTask('feedback');
        }, 'button option', {
          disabled: Boolean(task.result), 'aria-label': `${app.chooseRecording} — ${label(index)}`
        }));
    }))
  ];
}

function stressContent(item) {
  const task = session.task;
  const label = index => `${item.syllables[index]} (${count(index + 1, item.syllables.length)})`;
  return [
    p(fr(item.word), 'prompt'),
    item.audioOf ? audioButton(audioOf(item.audioOf), item.word, app.listen) : null,
    p(app.stressedSyllable),
    el('div', { className: 'options' }, item.syllables.map((syllable, index) => {
      const state = task.result ? (index === item.stress ? ' good' : index === task.choice ? ' bad' : '') : '';
      return button(fr(syllable), () => {
        task.choice = index;
        record(index === item.stress, label(index), label(item.stress), item.word);
        renderTask('feedback');
      }, 'button option syllable' + state, { disabled: Boolean(task.result), 'aria-label': label(index) });
    }))
  ];
}

function silentContent(item) {
  const task = session.task;
  const groups = [[]];
  item.letters.forEach((letter, index) => {
    if (!letter.trim()) {
      groups.push([]);
      return;
    }
    const selected = task.selected.has(index);
    const expected = item.silent.includes(index);
    const state = task.result ? (expected ? ' good' : selected ? ' bad' : '') : '';
    groups.at(-1).push(button(fr(letter), () => {
      if (selected) task.selected.delete(index);
      else task.selected.add(index);
      renderTask('letter-' + index);
    }, 'button letter-button' + state, {
      id: 'letter-' + index, disabled: Boolean(task.result), 'aria-pressed': selected
    }));
  });
  return [
    p(app.needAllSilent),
    el('div', { className: 'silent-letters' }, groups.map(group => el('div', { className: 'word-group' }, group))),
    task.result ? null : button(app.check, () => {
      const selected = [...task.selected].sort((a, b) => a - b);
      record(selected.length === item.silent.length && selected.every(index => item.silent.includes(index)),
        silentLabel(item, selected), silentLabel(item, item.silent), item.word);
      renderTask('feedback');
    }, 'button primary')
  ];
}

function shuffle(items) {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled;
}

function sortContent(item) {
  const task = session.task;
  task.wordOrder ??= shuffle(item.words.map((_, index) => index));
  const indicesIn = bin => task.wordOrder.filter(index => task.placements.get(index) === bin);
  const labelFor = id => item.bins.find(bin => bin.id === id)?.label;
  const wordChip = index => {
    const word = item.words[index];
    const state = task.sortChecked && !task.changed?.has(index)
      ? task.placements.get(index) === word.bin ? ' good' : ' bad' : '';
    return el('div', { className: 'word-chip' + state },
      button(fr(word.word), () => {
        task.activeWord = task.activeWord === index ? null : index;
        renderTask('word-' + index);
      }, 'button word-button', { id: 'word-' + index, 'aria-pressed': task.activeWord === index,
        disabled: Boolean(task.sortChecked && task.sortCorrect) }),
      audioButton(audioOf(word.audioOf), word.word));
  };
  const pool = indicesIn(undefined);
  return [
    p(item.prompt, 'prompt'),
    task.sortCorrect ? null : p(app.pickWordThenBin),
    el('div', { className: 'word-pool' }, pool.length ? pool.map(wordChip) : p(app.emptyPool)),
    el('div', { className: 'bins' }, item.bins.map(bin => el('section', { className: 'bin' },
      button(bin.label, () => {
        const index = task.activeWord;
        task.placements.set(index, bin.id);
        task.activeWord = null;
        task.changed ??= new Set();
        task.changed.add(index);
        renderTask('word-' + index);
      }, 'button bin-button', { disabled: task.activeWord === null || Boolean(task.sortCorrect),
        'aria-label': 'Корзина ' + bin.label }),
      audioButton(audioOf(bin.audioOf), bin.label, app.listenSample),
      el('div', { className: 'bin-words' }, indicesIn(bin.id).map(wordChip))))),
    task.sortCorrect ? null : button(app.check, () => {
      const wrong = item.words.map((word, index) => ({ word, index }))
        .filter(({ word, index }) => task.placements.get(index) !== word.bin);
      task.sortChecked = true;
      task.sortCorrect = wrong.length === 0;
      task.changed = new Set();
      record(task.sortCorrect,
        wrong.map(({ word, index }) => `${word.word} → ${labelFor(task.placements.get(index))}`).join(', '),
        wrong.map(({ word }) => `${word.word} → ${labelFor(word.bin)}`).join(', '), item.prompt);
      renderTask('feedback');
    }, 'button primary', { disabled: pool.length > 0 })
  ];
}

function miniTextContent(item) {
  const { task } = session;
  const steps = [app.stepRead, app.stepListen, app.stepAloud];
  const hints = [app.stepReadHint, app.stepListenHint, app.stepAloudHint];
  const changeStep = offset => {
    stopAudio();
    task.step += offset;
    renderTask('step-title');
  };
  return [
    el('header', {}, el('h3', { className: 'prompt', lang: 'fr' }, item.title),
      item.ru ? p(item.ru, 'translation') : null),
    el('div', { className: 'text-steps' },
      p(`${app.step} ${count(task.step + 1, steps.length)}`, 'task-number'),
      el('ol', { className: 'step-list' }, steps.map((step, index) =>
        el('li', index === task.step ? { 'aria-current': 'step' } : {}, step)))),
    el('h3', { id: 'step-title', tabIndex: -1 }, steps[task.step]),
    p(hints[task.step]),
    task.step === 1 ? audioButton(audioOf(item.fullAudioOf), item.title, app.listenAll, app.listenAll) : null,
    el('div', { className: 'text-sentences' }, item.sentences.map(sentence =>
      el('div', { className: 'text-sentence' },
        p(segmented(sentence.text, sentence.segments)),
        task.step === 1 && sentence.ru ? p(sentence.ru, 'translation') : null,
        task.step > 0 ? el('div', { className: 'actions' },
          audioButton(audioOf(sentence.audioOf), sentence.text, app.listen),
          task.step === 1 ? audioButton(audioOf(sentence.slowAudioOf), sentence.text, app.listenSlow, app.listenSlow) : null) : null))),
    el('div', { className: 'actions' },
      task.step > 0 ? button(app.backStep, () => changeStep(-1)) : null,
      task.step < 2
        ? button(task.step === 0 ? app.toListen : app.toAloud, () => changeStep(1), 'button primary')
        : button(app.iRead, () => {
          record(true, app.textDone, app.textDone, item.title);
          advance();
        }, 'button primary'))
  ];
}

function gapContent(item) {
  const { task } = session;
  task.options ??= shuffle(item.options);
  return [
    p(app.gapPrompt),
    p(fr([item.prefix, el('span', { className: 'gap-slot' }, task.result ? item.answer : '__'), item.suffix]), 'prompt'),
    // The accessible name must not reveal the missing word before the answer.
    audioButton(audioOf(item.audioOf), task.result ? item.word : null, app.listen),
    el('div', { className: 'options' }, task.options.map(choice => {
      const state = task.result ? (choice === item.answer ? ' good' : choice === task.choice ? ' bad' : '') : '';
      return button(fr(choice), () => answerChoice(item, 'gap-fill-audio', choice), 'button option syllable' + state,
        { disabled: Boolean(task.result) });
    })),
    task.result ? el('div', {}, p(segmented(item.word, item.segments), 'prompt'),
      item.ru ? p(item.ru, 'translation') : null) : null
  ];
}

function findComboContent(item) {
  const { task } = session;
  const target = combosById.get(item.target);
  const needed = item.words.filter(word => word.has).map(word => word.text).join(', ');
  return [
    p([app.combosToFind, ' ', segmented(target.name, [{ t: target.name, c: target.id }])]),
    p(app.selectWords),
    audioButton(audioOf(item.audioOf), null, app.listen, app.listenSentence),
    el('div', { className: 'options' }, item.words.map((word, index) => {
      const selected = task.selected.has(index);
      const state = task.result ? (word.has ? ' good' : selected ? ' bad' : '') : '';
      return button(segmented(word.text, task.result ? word.segments : null), () => {
        if (selected) task.selected.delete(index);
        else task.selected.add(index);
        renderTask('combo-word-' + index);
      }, 'button word-button' + state, {
        id: 'combo-word-' + index, disabled: Boolean(task.result), 'aria-pressed': selected
      });
    })),
    task.result ? null : button(app.check, () => {
      const correct = item.words.every((word, index) => word.has === task.selected.has(index));
      const selected = item.words.filter((_, index) => task.selected.has(index)).map(word => word.text).join(', ');
      record(correct, selected || 'Слова не выбраны', needed, item.text);
      renderTask('feedback');
    }, 'button primary')
  ];
}

function feedback(result, item, type) {
  return el('div', { id: 'feedback', tabIndex: -1, className: 'feedback ' + (result.correct ? 'good' : 'bad') },
    el('strong', {}, result.correct ? app.correct : app.incorrect),
    type === 'find-combo' ? p(`${app.wordsWith} — ${result.expected}`) :
      result.correct ? null : p(`${app.rightAnswer} — ${result.expected}`),
    item.explain ? p(item.explain) : null,
    type === 'find-silent' && item.audioOf ? audioButton(audioOf(item.audioOf), item.word, app.listen) : null);
}

const taskContent = {
  'listen-choose': choiceContent,
  'mini-text': miniTextContent,
  'gap-fill-audio': gapContent,
  'find-combo': findComboContent,
  'read-choose-audio': recordingContent,
  'find-silent': silentContent,
  'sort-by-sound': sortContent,
  'liaison-yesno': choiceContent,
  'mark-stress': stressContent
};

function renderTask(focusId) {
  const { exercise, items, index, task } = session;
  const item = items[index];
  const type = exercise.type === 'mixed' ? item.type : exercise.type;
  const controls = taskContent[type](item, type);
  const body = document.querySelector('#exercise-body');
  body.replaceChildren(el('section', { className: 'panel task' },
    el('h2', { id: 'task-title', tabIndex: -1, className: 'task-number' }, count(index + 1, items.length)),
    el('div', { className: 'task-controls' }, controls),
    task.result ? feedback(task.result, item, type) : null,
    task.result ? button(app.next, advance, 'button primary') : null));
  if (focusId) document.getElementById(focusId)?.focus();
}

function advance() {
  stopAudio();
  session.results.push(session.task.result);
  session.index++;
  if (session.index < session.items.length) openTask(true);
  else showResults();
}

function showResults() {
  const { exercise, items, results } = session;
  const errors = results.flatMap((result, index) => result.correct ? [] : [{ result, item: items[index] }]);
  const resultTitle = el('h2', { tabIndex: -1 }, exercise.type === 'mini-text'
    ? `Пройдено ${count(results.length, items.length)}`
    : `${app.score} · ${count(items.length - errors.length, items.length)}`);
  document.querySelector('#exercise-body').replaceChildren(el('section', { className: 'panel task' },
    resultTitle,
    errors.length ? el('ul', { className: 'errors' }, errors.map(({ result, item }) =>
      el('li', {}, el('strong', {}, result.prompt),
        p(`${app.yourAnswer} — ${result.answer}`), p(`${app.rightAnswer} — ${result.expected}`),
        item.explain ? p(item.explain) : null))) : null,
    el('div', { className: 'actions' }, button(app.retry, () => {
      startExercise(exercise);
      (document.querySelector('#step-title') ?? document.querySelector('#task-title')).focus();
    }, 'button primary'),
    errors.length ? button('Повторить только ошибки', () => {
      startExercise(exercise, errors.map(({ item }) => item));
      document.querySelector('#task-title').focus();
    }) : null)));
  resultTitle.focus();
}

async function loadLessons() {
  if (location.protocol !== 'file:') {
    try {
      return await Promise.all(['lesson1', 'lesson2'].map(async name => {
        const response = await fetch(`content/${name}.json`);
        if (!response.ok) throw new Error(name);
        return response.json();
      }));
    } catch {
      // Если JSON не загрузились, используем копии уроков.
    }
  }
  await new Promise((resolve, reject) => {
    const script = el('script', { src: 'js/data.js', onload: resolve, onerror: reject });
    document.head.append(script);
  });
  return Object.values(window.lessonsData);
}

async function initialize() {
  try {
    const entries = await loadLessons();
    lessons = new Map(entries.map(entry => [entry.id, entry]));
    document.querySelector('#brand span').textContent = entries[0].app.name;
    for (const entry of entries) {
      const examples = entry.sections.flatMap(section => section.materials).flatMap(material =>
        material.examples ?? material.tables.flatMap(table => table.rows.map(row => row.example)));
      for (const example of [...examples, ...entry.extraExamples]) {
        examplesById.set(example.id, example);
      }
      for (const combo of entry.combos ?? []) {
        combosById.set(combo.id, combo);
        document.documentElement.style.setProperty(`--combo-${combo.id}-bg`, combo.color);
        document.documentElement.style.setProperty(`--combo-${combo.id}-fg`, combo.fg);
      }
    }
    loadProgress();
    route();
    window.addEventListener('hashchange', route);
  } catch {
    main.replaceChildren(el('h1', {}, 'Не удалось открыть урок'),
      p('Обновите страницу. При запуске через локальный сервер убедитесь, что он запущен из папки тренажёра.'));
  }
}

initialize();
