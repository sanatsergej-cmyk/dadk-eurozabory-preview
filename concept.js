const { models: modelNames, meters, readProject, describeProject, projectHref } = DadkBrief;
const search = new URLSearchParams(location.search);
let importedProject = readProject(search);
const plannerLinks = [...document.querySelectorAll('[data-planner-link]')];
const requestIntent = document.querySelector('#measure-intent');
const requestLabels = {
  measure: ['Заявка на замер еврозабора', 'Хочу заказать замер участка для еврозабора.'],
  order: ['Смета и заказ еврозабора', 'Хочу получить смету и обсудить заказ еврозабора.'],
  gate: ['Ворота и калитка', 'Хочу обсудить ворота или калитку для участка.']
};

const buttonsForModel = [...document.querySelectorAll('[data-select]')];
const measureModel = document.querySelector('#measure-model');
const selectionBar = document.querySelector('#selection-bar');
const selectionStatus = document.querySelector('#selection-status');
const referenceImage = document.querySelector('#reference-image');
const referenceCaption = document.querySelector('#reference-caption');
const measureForm = document.querySelector('#measure-form');
const messageOptions = document.querySelector('#message-options');
const quickForm = document.querySelector('#quick-calc');
let quickDraft;
window.addEventListener('DOMContentLoaded',()=>connectProject(document.querySelector('#quick-result .actions'),()=>quickDraft));
const quickResult = document.querySelector('#quick-result');

quickForm.addEventListener('input', () => { quickResult.hidden = true; document.querySelector('#quick-chat').href='dialog.html'; });
quickForm.addEventListener('submit', event => {
  event.preventDefault();
  const fields = new FormData(quickForm);
  const project = {
    shape: 'line', lengths: [Number(fields.get('length'))], height: Number(fields.get('height')),
    town: fields.get('town').trim(), model: Object.hasOwn(modelNames, measureModel.value) ? measureModel.value : 'shokolad',
    openings: [], top: 'solid', fill: 'solid', ground: '', access: '', installation: fields.has('installation'), delivery: true
  };
  quickDraft=project;
  project.painted=fields.get('finish')==='paint';
  project.color='terra';
  document.querySelector('#quick-chat').href=projectHref('dialog.html',project);
  const geometry = DadkCalculator.calculateProject(project);
  const estimate = DadkPricing.calculateEstimate(project, geometry);
  const price = (estimate.minimum ? 'от ' : '') + DadkPricing.rubles(estimate.total);
  const pending = [project.installation ? 'доставка и условия монтажа уточняются' : 'доставка уточняется',

    ...(geometry.reserveSections?['неполный пролёт согласуем на замере']:[])].join(' · ');
  document.querySelector('#quick-total').textContent = (estimate.unpriced?'Готовые цветные плиты с завода · '+estimate.unpriced+' шт. по запросу. Такой же комплект в сером бетоне '+(estimate.minimum?'от ':'')+DadkPricing.rubles(estimate.grayTotal):price)+' · '+pending+'.';
  document.querySelector('#quick-project').href = projectHref('planner.html', project);
  document.querySelector('#quick-measure').href = projectHref('index.html#measure', project, { intent: 'measure' });
  quickResult.hidden = false;
});

function selectModel(id) {
  const name = modelNames[id];
  if (importedProject && !name) {
    selectModel(importedProject.project.model);
    return;
  }
  measureModel.value = id;
  quickResult.hidden = true; document.querySelector('#quick-chat').href='dialog.html';
  selectionBar.hidden = !name;
  selectionStatus.textContent = name ? 'Вы выбрали: ' + name : '';

  for (const button of buttonsForModel) {
    const selected = button.dataset.select === id;
    button.setAttribute('aria-pressed', String(selected));
    button.textContent = selected ? 'Выбрано' : 'Выбрать';
  }

  referenceImage.src = 'assets/field/' + (name ? id : 'shokolad') + '.webp';
  referenceImage.alt = 'Фактура ограждения «' + (name || modelNames.shokolad) + '»';
  referenceCaption.textContent = name || modelNames.shokolad;
  for (const link of plannerLinks) {
    const section = link.hasAttribute('data-planner-estimate') ? '#estimate' : '';
    const args = link.hasAttribute('data-planner-openings') ? { openings: '1' } : {};
    if (name) args.model = id;
    link.href = projectHref('planner.html' + section, importedProject ? { ...importedProject.project, model: name ? id : importedProject.project.model } : null, args);
  }
  if (importedProject && name) showImportedProject(id);
  messageOptions.hidden = true;
}

function showImportedProject(model) {
  const { project, result } = importedProject;
  const draft = { ...project, model };
  const { rows, pending, total, minimum, unpriced } = DadkPricing.calculateEstimate(draft, result);
  const details = [draft.layout?'Индивидуальная раскладка':modelNames[model], meters(result.totalLengthMm), result.plates + ' плит',
    result.postsBySide + ' бетонных столбов'];
  if(project.interest) details.push('Подобрать дом '+(project.houseSize||''));
  if (rows.length) {
    details.push(unpriced?'цена цветных плит по запросу':(pending.length ? 'учтено ' : 'ориентир ') + (minimum ? 'от ' : '') + DadkPricing.rubles(total));
  }
  document.querySelector('#imported-summary').textContent = details.join(' · ');
  document.querySelector('#edit-project').href = projectHref('planner.html', draft);
  document.querySelector('#imported-project').hidden = false;
}

for (const button of buttonsForModel) {
  button.addEventListener('click', () => selectModel(button.dataset.select));
}
measureModel.addEventListener('change', () => selectModel(measureModel.value));

const filterButtons = [...document.querySelectorAll('[data-filter]')];
const cards = [...document.querySelectorAll('[data-category]')];
for (const button of filterButtons) {
  button.addEventListener('click', () => {
    const category = button.dataset.filter;
    for (const item of filterButtons) item.setAttribute('aria-pressed', String(item === button));
    for (const card of cards) card.hidden = category !== 'all' && card.dataset.category !== category;
  });
}

const photoDialog = document.querySelector('#photo-dialog');
const dialogImage = document.querySelector('#dialog-image');
const dialogTitle = document.querySelector('#photo-title');
for (const button of document.querySelectorAll('[data-photo], [data-photo-title]')) {
  button.addEventListener('click', () => {
    const thumbnail = button.querySelector('img');
    dialogTitle.textContent = button.dataset.photoTitle || modelNames[button.dataset.photo];
    dialogImage.src = thumbnail.src;
    dialogImage.alt = thumbnail.alt;
    photoDialog.showModal();
  });
}

const plotImage = document.querySelector('#compare-image');
const plotCaption = document.querySelector('#compare-caption');
const fileInput = document.querySelector('#plot-file');
const fileStatus = document.querySelector('#file-status');
const removePlot = document.querySelector('#remove-plot');
const defaultFileStatus = fileStatus.textContent;
const defaultPlot = { src: plotImage.getAttribute('src'), alt: plotImage.alt, caption: plotCaption.textContent };
let uploadUrl = '';

removePlot.addEventListener('click', () => {
  plotImage.src = defaultPlot.src;
  plotImage.alt = defaultPlot.alt;
  plotCaption.textContent = defaultPlot.caption;
  removePlot.hidden = true;
  URL.revokeObjectURL(uploadUrl);
  uploadUrl = '';
  fileInput.value = '';
  fileStatus.textContent = defaultFileStatus;
  fileInput.focus();
});

fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  if (!file) return;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 15 * 1024 * 1024) {
    fileStatus.textContent = 'Выберите фото JPG, PNG или WebP размером до 15 МБ.';
    fileInput.value = '';
    return;
  }

  const candidateUrl = URL.createObjectURL(file);
  const candidate = new Image();
  candidate.src = candidateUrl;
  try {
    await candidate.decode();
  } catch {
    URL.revokeObjectURL(candidateUrl);
    if (fileInput.files[0] === file) {
      fileStatus.textContent = 'Не удалось открыть изображение. Попробуйте другой файл.';
      fileInput.value = '';
    }
    return;
  }

  if (fileInput.files[0] !== file) {
    URL.revokeObjectURL(candidateUrl);
    return;
  }
  if (uploadUrl) URL.revokeObjectURL(uploadUrl);
  uploadUrl = candidateUrl;
  plotImage.src = uploadUrl;
  plotImage.alt = 'Ваше фото или эскиз участка';
  plotCaption.textContent = 'Ваше фото или эскиз';
  removePlot.hidden = false;
  fileStatus.textContent = 'Фото готово к сравнению. Оно остаётся в браузере.';
});

const measureSteps = [...measureForm.querySelectorAll('[data-measure-step]')];
const measureProgress = [...measureForm.querySelectorAll('.form-progress li')];
let currentMeasureStep = 0;

function showMeasureStep(index, focus = true) {
  currentMeasureStep = index;
  for (const [position, panel] of measureSteps.entries()) {
    panel.hidden = position !== index;
    measureProgress[position].toggleAttribute('data-complete', position < index);
    if (position === index) measureProgress[position].setAttribute('aria-current', 'step');
    else measureProgress[position].removeAttribute('aria-current');
  }
  messageOptions.hidden = true;
  if (focus) measureSteps[index].querySelector('input, select').focus({ preventScroll: true });
}

function advanceMeasureStep() {
  if (importedProject && currentMeasureStep === 0) {
    showMeasureStep(2);
    return;
  }
  const invalid = measureSteps[currentMeasureStep].querySelector(':invalid');
  if (invalid) {
    invalid.reportValidity();
    return;
  }
  showMeasureStep(currentMeasureStep + 1);
}

for (const button of measureForm.querySelectorAll('[data-step-next]')) {
  button.addEventListener('click', advanceMeasureStep);
}
for (const button of measureForm.querySelectorAll('[data-step-back]')) {
  button.addEventListener('click', () => showMeasureStep(importedProject ? 0 : currentMeasureStep - 1));
}

for (const link of document.querySelectorAll('[data-request]')) {
  link.addEventListener('click', () => {
    requestIntent.value = link.dataset.request;
    messageOptions.hidden = true;
  });
}

const initialIntent = search.get('intent');
if (Object.hasOwn(requestLabels, initialIntent)) requestIntent.value = initialIntent;

function setImportedFields(disabled) {
  measureForm.elements.namedItem('length').disabled = disabled;
  measureForm.elements.height.disabled = disabled;
  for (const checkbox of measureForm.querySelectorAll('[name="extra"]')) checkbox.disabled = disabled;
}

if (importedProject) {
  const { project, result } = importedProject;
  selectModel(project.model);
  measureForm.elements.town.value = project.town;
  measureForm.elements.namedItem('length').value = result.totalLengthMm / 1000;
  const height = [...measureForm.elements.height.options].find(option => parseFloat(option.value.replace(',', '.')) === result.height);
  if (height) measureForm.elements.height.value = height.value;
  setImportedFields(true);
  measureModel.querySelector('option[value=""]').disabled = true;
  showMeasureStep(2, false);
}

document.querySelector('#detach-project').addEventListener('click', () => {
  importedProject = null;
  document.querySelector('#imported-project').hidden = true;
  setImportedFields(false);
  measureModel.querySelector('option[value=""]').disabled = false;
  selectModel(measureModel.value);
  showMeasureStep(0);
  search.delete('project');
  try {
    const url = new URL(location.href);
    url.search = search.toString();
    history.replaceState(null, '', url.href);
  } catch {
    // Some browsers restrict changing the address of locally opened files.
  }
});

measureForm.addEventListener('input', () => { messageOptions.hidden = true; });
measureForm.addEventListener('submit', event => {
  event.preventDefault();
  if (currentMeasureStep < measureSteps.length - 1) {
    advanceMeasureStep();
    return;
  }
  const fields = new FormData(measureForm);
  const [subject, greeting] = requestLabels[fields.get('intent')];
  const info = ['Здравствуйте! ' + greeting];
  const model = fields.get('model');
  const town = fields.get('town').trim();
  const note = fields.get('note').trim();
  if (importedProject) {
    const { project, result } = importedProject;
    info.push(...describeProject({ ...project, model: model || project.model, town }, result));
  } else {
    const extras = fields.getAll('extra');
    const length = fields.get('length');
    const height = fields.get('height');
    if (modelNames[model]) info.push('Фактура: ' + modelNames[model]);
    if (length) info.push('Примерная длина: ' + length + ' м');
    if (height) info.push('Высота: ' + height);
    if (town) info.push('Населённый пункт: ' + town);
    if (extras.length) info.push('Нужны: ' + extras.join(', '));
  }
  if (note) info.push('Комментарий: ' + note);
  const body = encodeURIComponent(info.join('\n'));
  document.querySelector('#whatsapp-link').href = 'https://wa.me/79782997797?text=' + body;
  document.querySelector('#email-link').href = 'mailto:dadk.bk@yandex.ru?subject=' + encodeURIComponent(subject) + '&body=' + body;
  messageOptions.hidden = false;
});

for(const card of document.querySelectorAll('.model-card')) {
  const id=card.querySelector('[data-select]').dataset.select;
  const link=document.createElement('a');
  link.className='sample-link';
  link.href='planner.html?model='+id+'&plates=1';
  link.textContent='Собрать секцию →';
  const price=document.createElement('p');
  price.className='model-rate';
  price.textContent='Серая плита · от '+DadkPricing.rubles(DadkPricing.tariff.plates.solid.price)+' / шт.';
  card.append(price,link);
}
