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

const quickModel = document.querySelector('#quick-model');
for (const [value, label] of Object.entries(modelNames)) quickModel.add(new Option(label, value));

function straightProject(length, height, model, installation, painted, town) {
  return { shape: 'line', lengths: [length], height, town, model, installation, painted,
    openings: [], top: 'solid', fill: 'solid', ground: '', access: '', delivery: true, color: 'terra' };
}
function priceText(estimate, amount) {
  return (estimate.minimum ? 'от ' : '') + DadkPricing.rubles(amount);
}

const example = straightProject(10.2, 2, 'shokolad', true, false, '');
const sample = DadkPricing.calculateEstimate(example, DadkCalculator.calculateProject(example));
const exampleLink = document.querySelector('#example-estimate');
document.querySelector('#example-price').textContent = priceText(sample, sample.total);
exampleLink.href = projectHref('planner.html#estimate', example, {sample: 1});
exampleLink.hidden = false;

function clearQuickResult() {
  quickDraft = null;
  quickResult.hidden = true;
  document.querySelector('#quick-chat').href = 'dialog.html';
}
const quickLength = quickForm.elements.namedItem('length');
quickForm.addEventListener('input', () => {
  quickLength.setCustomValidity('');
  clearQuickResult();
});
quickModel.addEventListener('change', () => selectModel(quickModel.value));
quickForm.addEventListener('submit', event => {
  event.preventDefault();
  const fields = new FormData(quickForm);
  const rawLength = fields.get('length').trim().replace(',', '.');
  const length = Number(rawLength);
  if (!/^(?:\d+\.?\d*|\.\d+)$/.test(rawLength) || length < .1 || length > 200) {
    quickLength.setCustomValidity('Укажите длину от 0,1 до 200 м, например 20,4.');
    quickLength.reportValidity();
    return;
  }
  const project = straightProject(length, Number(fields.get('height')),
    quickModel.value, fields.has('installation'), fields.get('finish') === 'paint', fields.get('town').trim());
  quickDraft = project;
  document.querySelector('#quick-chat').href = projectHref('dialog.html', project);
  const geometry = DadkCalculator.calculateProject(project);
  const estimate = DadkPricing.calculateEstimate(project, geometry);
  const pending = [project.installation ? 'Доставку и условия монтажа уточним отдельно.' : 'Доставка считается отдельно.'];
  if (geometry.reserveSections) pending.push('Неполный пролёт согласуем на замере.');
  const title = document.createElement('strong');
  const caption = document.createElement('span');
  const details = document.createElement('span');
  title.textContent = estimate.unpriced ? 'Цветные плиты по запросу' : priceText(estimate, estimate.total);
  caption.textContent = estimate.unpriced
    ? 'Такой же комплект в сером бетоне ' + priceText(estimate, estimate.grayTotal)
    : project.installation ? 'Плиты, столбы и базовый монтаж' : 'Комплект без монтажа';
  details.textContent = [modelNames[project.model], 'плит ' + geometry.plates + ' шт.', 'опор ' + geometry.postsBySide + ' шт.'].join(' · ');
  document.querySelector('#quick-total').replaceChildren(title, caption, details, pending.join(' '));
  document.querySelector('#quick-project').href = projectHref('planner.html', project);
  document.querySelector('#quick-measure').href = projectHref('index.html#measure', project, { intent: 'measure' });
  quickResult.hidden = false;
  if (quickResult.getBoundingClientRect().bottom > innerHeight) quickResult.scrollIntoView({ block: 'nearest' });
});

function selectModel(id) {
  const name = modelNames[id];
  if (importedProject && !name) {
    selectModel(importedProject.project.model);
    return;
  }
  measureModel.value = id;
  quickModel.value = name ? id : 'shokolad';
  clearQuickResult();
  selectionBar.hidden = !name;
  selectionStatus.textContent = name ? 'Фактура «' + name + '»' : '';

  for (const button of buttonsForModel) {
    const selected = button.dataset.select === id;
    button.setAttribute('aria-pressed', String(selected));
    button.textContent = 'Рассчитать';
    button.setAttribute('aria-label', 'Рассчитать забор «' + modelNames[button.dataset.select] + '»');
  }

  referenceImage.src = 'assets/field/' + (name ? id : 'shokolad') + '.webp';
  referenceImage.alt = 'Фактура ограждения «' + (name || modelNames.shokolad) + '»';
  referenceCaption.textContent = name || modelNames.shokolad;
  for (const link of plannerLinks) {
    const section = link.hasAttribute('data-planner-estimate') ? '#estimate' : '';
    const args = link.hasAttribute('data-planner-openings') ? { openings: '1' } : {};
    if (link.dataset.mode) args[link.dataset.mode] = '1';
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
  button.addEventListener('click', () => {
    selectModel(button.dataset.select);
    quickForm.scrollIntoView({ block: 'start' });
    quickForm.elements.namedItem('length').focus({ preventScroll: true });
  });
}
measureModel.addEventListener('change', () => selectModel(measureModel.value));

const filterButtons = [...document.querySelectorAll('[data-filter]')];
const cards = [...document.querySelectorAll('[data-category]')];
for (const button of filterButtons) {
  button.addEventListener('click', () => {
    const category = button.dataset.filter;
    document.querySelector('.catalog-grid').classList.add('filtered');
    for (const item of filterButtons) item.setAttribute('aria-pressed', String(item === button));
    for (const card of cards) card.hidden = category !== 'all' && card.dataset.category !== category;
  });
}

function loadWork(placeholder) {
  if (!placeholder.isConnected || !placeholder.dataset.original) return placeholder;
  const image = new Image();
  image.alt = placeholder.dataset.alt;
  image.decoding = 'async';
  image.src = placeholder.dataset.original;
  placeholder.replaceWith(image);
  return image;
}
const workPhotos = document.querySelectorAll('.work-placeholder');
if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      loadWork(entry.target);
      observer.unobserve(entry.target);
    }
  }, {rootMargin:'360px 0px'});
  workPhotos.forEach(image => observer.observe(image));
} else workPhotos.forEach(loadWork);

const photoDialog = document.querySelector('#photo-dialog');
const dialogImage = new Image();
dialogImage.id = 'dialog-image';
const dialogTitle = document.querySelector('#photo-title');
const photoButtons = [...document.querySelectorAll('[data-photo], [data-photo-title]')];
const photoAction = document.querySelector('#photo-action');
let photos = [], position = 0;

function showPhoto(offset) {
  position = (position + offset + photos.length) % photos.length;
  const button = photos[position];
  const model = button.dataset.photo;
  const thumbnail = button.querySelector('img') || loadWork(button.querySelector('.work-placeholder'));
  dialogTitle.textContent = button.dataset.photoTitle || modelNames[model];
  dialogImage.src = thumbnail.currentSrc || thumbnail.src;
  dialogImage.alt = thumbnail.alt;
  if (!dialogImage.isConnected) document.querySelector('#photo-stage').append(dialogImage);
  document.querySelector('#photo-count').textContent = (position + 1) + ' из ' + photos.length;
  for (const control of photoDialog.querySelectorAll('.photo-controls button')) control.hidden = photos.length < 2;
  photoAction.textContent = model ? 'Собрать в 3D' : 'Примерить на фото';
  photoAction.href = model ? projectHref('planner.html', null, { model, plates: 1 })
    : document.querySelector('#projects [data-mode=fit]').href;
}
document.querySelector('#photo-prev').onclick = () => showPhoto(-1);
document.querySelector('#photo-next').onclick = () => showPhoto(1);
photoDialog.addEventListener('keydown', event => {
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    showPhoto(event.key === 'ArrowRight' ? 1 : -1);
  }
});
for (const button of photoButtons) {
  button.addEventListener('click', () => {
    photos = photoButtons.filter(item => Boolean(item.dataset.photo) === Boolean(button.dataset.photo) && !item.closest('[hidden]'));
    position = photos.indexOf(button);
    showPhoto(0);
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
  if (focus) measureSteps[index].querySelector('input, select').focus();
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
  messageOptions.scrollIntoView({ block: 'nearest' });
});

for (const card of cards) {
  const button = card.querySelector('[data-select]');
  const id = button.dataset.select;
  const link = document.createElement('a');
  link.className = 'sample-link';
  link.href = projectHref('planner.html', null, { model: id, plates: 1 });
  link.textContent = 'Собрать в 3D';
  link.setAttribute('aria-label', 'Собрать секцию «' + modelNames[id] + '» в 3D');
  const price = document.createElement('p');
  const unit = document.createElement('span');
  price.className = 'model-rate';
  unit.textContent = 'за серую плиту';
  price.append('от ' + DadkPricing.rubles(DadkPricing.tariff.plates.solid.price), unit);
  const actions = document.createElement('div');
  actions.className = 'model-actions';
  button.textContent = 'Рассчитать';
  button.setAttribute('aria-label', 'Рассчитать забор «' + modelNames[id] + '»');
  actions.append(button, link);
  card.append(price, actions);
}
