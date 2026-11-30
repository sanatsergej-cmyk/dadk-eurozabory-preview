(() => {
  'use strict';

  const { calculateProject, SHAPES, SIDE_LABELS } = DadkCalculator;
  const { models, meters, readProject, describeProject, projectHref } = DadkBrief;
  const { calculateEstimate, rubles } = DadkPricing;
  const find = selector => document.querySelector(selector);
  const form = find('#planner-form');
  const fields = form.elements;
  const panels = [...form.querySelectorAll('[data-panel]')];
  const progress = [...form.querySelectorAll('.planner-progress li')];
  const sides = [...form.querySelectorAll('[data-side]')];
  const viewButtons = [...document.querySelectorAll('[data-view]')];
  const status = find('#planner-status');
  const resultBody = find('#result-sides');
  const priceBody = find('#price-rows');
  const pricePendingList = find('#price-pending-list');
  const resultLinks = [find('#estimate-measure'), find('#estimate-order')];
  const headerRequest = find('.header-action');
  const saveButton = find('#save-plan');
  const canvas = find('#plot-scene');
  const scene = makeDadkPlotScene(canvas);
  const contextFlag = find('#show-context');
  let currentPanel = 0;
  let currentProject;
  let currentResult;

  const transferParams = new URLSearchParams(location.search);
  const incoming = readProject(transferParams)?.project;
  const startModel = transferParams.get('model');
  if (Object.hasOwn(models, startModel)) fields.model.value = startModel;
  if (incoming) {
    for (const key of ['model', 'shape', 'height', 'town', 'ground', 'access', 'top', 'fill',
      'gatePreset', 'wicketPreset', 'deliveryPrice']) fields[key].value = incoming[key] ?? '';
    for (const key of ['installation', 'delivery']) fields[key].checked = incoming[key];
    incoming.lengths.forEach((length, i) => { fields['side' + i].value = length; });
    for (const hole of incoming.openings) {
      fields[hole.type].checked = true;
      fields[hole.type + 'Start'].value = hole.start;
      fields[hole.type + 'Width'].value = hole.width;
      fields[hole.type + 'Side'].dataset.wanted = hole.side;
    }
  }

  function syncFields() {
    const shape = fields.shape.value;
    const count = SHAPES[shape];
    const closed = shape === 'closed';
    find('#closed-note').hidden = !closed;
    sides.forEach((label, i) => {
      const input = fields['side' + i];
      input.disabled = i >= count;
      input.readOnly = closed && i >= 2;
      if (input.readOnly) input.value = fields['side' + (i - 2)].value;
      label.hidden = input.disabled;
    });
    for (const kind of ['gate', 'wicket']) {
      const group = find('#' + kind + '-fields');
      group.hidden = !fields[kind].checked;
      for (const field of group.querySelectorAll('input,select')) field.disabled = group.hidden;
      const sideSelect = fields[kind + 'Side'];
      if (sideSelect.options.length !== count) {
        const selected = sideSelect.dataset.wanted || sideSelect.value || '0';
        sideSelect.replaceChildren(...SIDE_LABELS.slice(0, count).map((label, index) => new Option('Сторона ' + label, index)));
        sideSelect.value = Number(selected) < count ? selected : '0';
        delete sideSelect.dataset.wanted;
      }
    }
    fields.deliveryPrice.disabled = !fields.delivery.checked;
    find('#delivery-price-field').hidden = fields.deliveryPrice.disabled;
    contextFlag.disabled = !closed || Number(fields.side0.value) < 8 || Number(fields.side1.value) < 8;
  }

  function readForm() {
    const shape = fields.shape.value;
    const openings = ['gate', 'wicket'].filter(kind => fields[kind].checked).map(kind => ({
      type: kind,
      side: Number(fields[kind + 'Side'].value),
      start: fields[kind + 'Start'].value === '' ? NaN : Number(fields[kind + 'Start'].value),
      width: Number(fields[kind + 'Width'].value)
    }));
    return {
      shape, height: Number(fields.height.value), model: fields.model.value, openings,
      lengths: sides.slice(0, SHAPES[shape]).map((_, index) => Number(fields['side' + index].value)),
      town: fields.town.value.trim(), ground: fields.ground.value, access: fields.access.value,
      top: fields.top.value, fill: fields.fill.value,
      gatePreset: fields.gatePreset.value, wicketPreset: fields.wicketPreset.value,
      installation: fields.installation.checked, delivery: fields.delivery.checked,
      deliveryPrice: fields.delivery.checked && fields.deliveryPrice.validity.valid && fields.deliveryPrice.value
        ? fields.deliveryPrice.valueAsNumber : null
    };
  }

  function showEstimate(estimate) {
    priceBody.replaceChildren();
    pricePendingList.replaceChildren();
    find('#price-total-label').textContent = estimate?.pending.length ? 'Известная часть сметы' : 'Учтённые позиции';
    find('#price-total').textContent = estimate?.rows.length
      ? (estimate.minimum ? 'от ' : '') + rubles(estimate.total) : '—';
    find('#price-pending').hidden = !estimate?.pending.length;
    if (!estimate) return;
    for (const { label, quantity, unitPrice, unit, amount, minimum } of estimate.rows) {
      const row = priceBody.insertRow();
      const pricePrefix = minimum ? 'от ' : '';
      for (const value of [label, quantity + ' ' + unit, pricePrefix + rubles(unitPrice), pricePrefix + rubles(amount)]) {
        row.insertCell().textContent = value;
      }
    }
    for (const item of estimate.pending) {
      const li = document.createElement('li');
      li.textContent = item;
      pricePendingList.append(li);
    }
  }

  function setResult(project, result, error = '') {
    currentResult = result;
    currentProject = result ? project : null;
    status.hidden = !error;
    status.textContent = error;
    find('#result-length').textContent = result ? meters(result.totalLengthMm) : '—';
    find('#result-sections').textContent = result?.sections ?? '—';
    find('#result-plates').textContent = result?.plates ?? '—';
    find('#result-posts').textContent = result?.postsBySide ?? '—';
    const notes = [];
    if (result?.adjustmentRuns.length) {
      notes.push('Целых секций: ' + result.wholeSections + '. Запас в смете: ' + result.reserveSections +
        '. Отрезки, отмеченные охрой, согласуем на замере. Все плиты идут целиком.');
    }
    if (result?.cornerSupportAssumption) {
      notes.push('В смете заложены раздельные опоры на поворотах. На схеме угол показан общим узлом.');
    }
    find('#layout-note').textContent = result ? notes.join(' ') : 'Исправьте размеры или проёмы, чтобы получить комплектацию.';
    resultBody.replaceChildren();
    if (result) {
      for (const side of result.sides) {
        const row = resultBody.insertRow();
        const whole = side.runs.reduce((n, run) => n + run.wholeSections, 0);
        const total = side.runs.reduce((n, run) => n + run.sections, 0);
        const holes = side.openings.map(hole => (hole.type === 'gate' ? 'Ворота ' : 'Калитка ') + meters(hole.width)).join(', ');
        for (const value of [side.label, meters(side.lengthMm), holes || '—', whole, total, side.posts]) {
          row.insertCell().textContent = value;
        }
      }
    }
    showEstimate(result ? calculateEstimate(project, result) : null);
    resultLinks.forEach((link, i) => {
      link.hidden = !result;
      if (result) link.href = projectHref('index.html#measure', project, { intent: i ? 'order' : 'measure' });
    });
    headerRequest.href = result ? resultLinks[0].href : 'index.html#measure';
    saveButton.disabled = !result;
    scene.update(result, { model: project.model, context: contextFlag.checked && !contextFlag.disabled });
  }

  function refresh() {
    syncFields();
    const project = readForm();
    const name = models[project.model];
    const photo = find('#planner-model-image');
    const source = 'assets/editorial/' + project.model + '.webp';
    if (photo.getAttribute('src') !== source) photo.src = source;
    photo.alt = 'Фактура «' + name + '»';
    find('#planner-model-caption').textContent = name;
    try {
      setResult(project, calculateProject(project));
      return true;
    } catch (error) {
      setResult(project, null, error.message);
      return false;
    }
  }

  function showPanel(index, focus = true) {
    currentPanel = index;
    panels.forEach((panel, i) => { panel.hidden = i !== index; });
    progress.forEach((item, i) => {
      if (i === index) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    });
    if (focus) panels[index].querySelector('input,select').focus({ preventScroll: true });
  }

  function advance() {
    const invalid = panels[currentPanel].querySelector(':invalid');
    if (invalid) {
      invalid.reportValidity();
      return;
    }
    if (currentPanel === 2 && !refresh()) return;
    showPanel(currentPanel + 1);
  }

  form.addEventListener('input', refresh);
  contextFlag.addEventListener('change', refresh);
  for (const button of form.querySelectorAll('[data-next]')) button.addEventListener('click', advance);
  for (const button of form.querySelectorAll('[data-back]')) button.addEventListener('click', () => showPanel(currentPanel - 1));
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (currentPanel < panels.length - 1) {
      advance();
      return;
    }
    if (refresh()) find('#estimate').scrollIntoView();
  });
  const markView = view => viewButtons.forEach(button =>
    button.setAttribute('aria-pressed', String(button.dataset.view === view))
  );
  for (const button of viewButtons) button.addEventListener('click', () => {
    markView(button.dataset.view);
    scene.setView(button.dataset.view);
  });
  for (const button of document.querySelectorAll('[data-turn]')) button.addEventListener('click', () => {
    markView('orbit');
    scene.rotate(Number(button.dataset.turn));
  });
  canvas.addEventListener('sceneorbit', () => markView('orbit'));

  saveButton.addEventListener('click', () => {
    if (!currentResult) return;
    const lines = ['Комплектация еврозабора · ДАДК', '', ...describeProject(currentProject, currentResult),
      '', 'Предварительный расчёт. Количество и стоимость подтверждаются после проверки участка.'];
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'dadk-smeta.txt';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  refresh();
  if (transferParams.get('openings') === '1') showPanel(2, false);
})();
