(() => {
  'use strict';

  const { calculateProject, SHAPES, SIDE_LABELS } = DadkCalculator;
  const { models, meters, readProject, describeProject, projectHref } = DadkBrief;
  const { calculateEstimate, rubles } = DadkPricing;
  const find = selector => document.querySelector(selector);
  const form = find('#planner-form');
  const fields = form.elements;
  const panels = [...form.querySelectorAll('[data-panel]')];
  const page = find('.planner-page');
  const progress = [...document.querySelectorAll('.planner-progress li')];
  const choices = ['shape','height','model','top','fill','finish'].flatMap(name =>
    [...form.querySelectorAll('button[data-' + name + ']')].map(button => ({name, button})));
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

  const transferParams = new URLSearchParams(location.hash.startsWith('#project=') ? location.hash.slice(1) : location.search);
  function getStored(key) { try {return JSON.parse(localStorage.getItem(key));} catch {return null;} }
  const saved=transferParams.has('project')||transferParams.has('model')?null:getStored('kz-draft');
  const incoming = readProject(transferParams)?.project || (saved?.project && readProject(new URLSearchParams({project:JSON.stringify(saved.project)}))?.project);
  let sampleParcel=!incoming?.points;
  let layout=incoming?.layout, painted=incoming?.painted||false, touched=!!incoming && !transferParams.has('sample');
  const fit=makeFitting(()=>[currentProject,currentResult]);
  if(incoming && transferParams.has('project')) {
    try { history.replaceState(null,'','planner.html'+(location.hash.startsWith('#project=')?'':location.hash)); } catch {}
  }
  const startModel = transferParams.get('model');
  if (Object.hasOwn(models, startModel)) {
    fields.model.value = startModel;
    touched=true;
    try{history.replaceState(null,'','planner.html'+(location.hash.startsWith('#project=')?'':location.hash));}catch{}
  }
  if (incoming) {
    fields.color.value=incoming.color;
    if(incoming.points) find('#coordinates').value=incoming.points.map(p=>p.join(' ')).join('\n');
    fields.road.dataset.wanted=String(incoming.road||0);
    fields.houseSize.value=incoming.houseSize||'';
    fields.building.value=incoming.building||'';
    fields.interest.checked=!!incoming.interest;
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

  function readPoints(){
    return find('#coordinates').value.trim().split(/\n+/).slice(0,17).map(l=>l.trim().replaceAll(',','.').split(/\s+/).map(Number));
  }
  function syncFields() {
    const shape = fields.shape.value;
    const parcel=shape==='parcel';
    const count = parcel?Math.min(16,readPoints().length):SHAPES[shape];
    find('#parcel-controls').hidden=!parcel;
    find('[data-panel="0"] [data-next]').textContent=parcel?'К плану участка →':'К размерам →';
    find('#size-title').textContent=parcel?'План участка и высота':shape==='line'?'Длина и высота':'Длины сторон и высота';
    find('#lengths').hidden=parcel;
    const land=parcel||shape==='closed';
    find('#land').hidden=!land;
    find('#house-choice').hidden=!fields.building.value;
    find('#house-lead').hidden=fields.building.value==='house';
    if(fields.road.options.length!==count){
      const old=Number(fields.road.dataset.wanted || fields.road.value || 0);
      fields.road.replaceChildren(...SIDE_LABELS.slice(0,count).map((v,i)=>new Option(v,i)));
      fields.road.value=old<count?old:0;
      delete fields.road.dataset.wanted;
    }
    const closed = shape === 'closed';
    find('#closed-note').hidden = !closed;
    sides.forEach((label, i) => {
      const input = fields['side' + i];
      input.disabled = parcel || i >= count;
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
    contextFlag.disabled=!land || !fields.houseSize.value || !fields.building.value;
    contextFlag.parentElement.hidden=contextFlag.disabled;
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
      points:shape==='parcel'?readPoints():undefined,
      ...(['closed','parcel'].includes(shape)?{road:+fields.road.value,building:fields.building.value,
        houseSize:fields.building.value?fields.houseSize.value:'',interest:fields.interest.checked && ['empty','base'].includes(fields.building.value)}:{}),
      layout, painted, color:fields.color.value, shape, height: Number(fields.height.value), model: fields.model.value, openings,
      lengths: shape==='parcel'?[]:sides.slice(0, SHAPES[shape]).map((_, index) => Number(fields['side' + index].value)),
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
    find('#gray-comparison').hidden=!estimate?.unpriced;
    find('#price-estimate').classList.toggle('has-color', Boolean(estimate?.unpriced));
    if (estimate?.unpriced) {
      const color = document.createElement('strong');
      const gray = document.createElement('span');
      color.textContent = 'Цветные плиты · ' + estimate.unpriced + ' шт. по запросу';
      gray.textContent = 'Для сравнения, весь комплект в сером бетоне ' +
        (estimate.minimum ? 'от ' : '') + rubles(estimate.grayTotal) + '.';
      find('#gray-comparison').replaceChildren(color, gray);
    }
    find('#price-total-label').textContent = estimate?.unpriced ? 'Сумма без цветных плит' : estimate?.pending.length ? 'Сумма известных позиций' : 'Всего по смете';
    find('#price-total').textContent = estimate?.rows.length
      ? (estimate.minimum ? 'от ' : '') + rubles(estimate.total) : '—';
    find('#price-pending').hidden = !estimate?.pending.length;
    if (!estimate) return;
    for (const { label, quantity, unitPrice, unit, amount, minimum } of estimate.rows) {
      const row = priceBody.insertRow();
      if (minimum || unitPrice === null) row.className = 'variable-rate';
      const pricePrefix = minimum ? 'от ' : '';
      for (const value of [label, quantity + ' ' + unit, unitPrice===null?'По запросу':pricePrefix + rubles(unitPrice), amount===null?'—':pricePrefix + rubles(amount)]) {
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
    if(project.shape==='parcel' && result && !sampleParcel && !find('#map-file').files.length) find('#map-note').textContent='Схема по указанным точкам. Проверьте размеры перед заказом.';
    find('#lot-summary').textContent=result?.area?Math.abs(result.area).toFixed(1).replace('.',',')+' м² · дорога '+SIDE_LABELS[project.road]:'';
    find('#area-hint').textContent=result?.area?(project.houseSize&&!result.house?'Не удалось разместить этот размер внутри контура. ': '')+'Эскиз без учёта отступов и рельефа. Границы и расположение построек нужно проверить.':'';
    currentResult = result;
    currentProject = result ? project : null;
    status.hidden = !error;
    status.textContent = error;
    canvas.classList.toggle('single-side', project.shape === 'line');
    find('.key-gate').hidden = !result || !project.openings.length;
    find('.key-remainder').hidden = !result?.adjustmentRuns.length;
    find('.scene-key').hidden = find('.key-gate').hidden && find('.key-remainder').hidden;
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
    const estimate = result ? calculateEstimate(project, result) : null;
    showEstimate(estimate);
    resultLinks.forEach((link, i) => {
      link.hidden = !result;
      if (result) link.href = projectHref('index.html#measure', project, { intent: i ? 'order' : 'measure' });
    });
    headerRequest.href = result ? resultLinks[0].href : 'index.html#measure';
    saveButton.disabled = !result;
    renderEditor(project, result, estimate);
    syncChoices();
    scene.update(result, { draft:project, context: contextFlag.checked && !contextFlag.disabled });
  }

  function refresh() {
    syncFields();
    const project = readForm();
    try {
      if (!fields.deliveryPrice.validity.valid && fields.delivery.checked) throw new Error('Укажите целую сумму доставки от 1 до 1 000 000 ₽ или оставьте поле пустым.');
      const g=calculateProject(project);
      if(project.points)project.points=g.sides.map(s=>s.origin.map(x=>x/1000));
      // Normalize only the calculated copy. While typing 20.4 → 2 → 22.44,
      // a transient short side must not erase the other individually chosen slabs.
      F.normalize(project,g);
      setResult(project, g);
      return true;
    } catch (error) {
      setResult(project, null, error.message);
      return false;
    }
  }

  function syncChoices() {
    for (const {name,button} of choices) {
      const value = name==='finish' && fields.finish.value==='paint' ? fields.color.value : fields[name].value;
      button.setAttribute('aria-pressed', String(button.dataset[name]===value));
    }
    find('#custom-note').hidden=!currentProject?.layout;
  }
  for (const {name,button} of choices) {
    button.addEventListener('keydown', event=>{
      const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-1,ArrowDown:1}[event.key];
      if (!step) return;
      event.preventDefault();
      const group=choices.filter(choice=>choice.name===name).map(choice=>choice.button);
      const stride=button.closest('.choice-grid') && ['ArrowUp','ArrowDown'].includes(event.key)?2:1;
      const target=group.indexOf(button)+step*stride;
      group[Math.max(0,Math.min(group.length-1,target))].focus();
    });
    button.addEventListener('click', () => {
      const value=button.dataset[name];
      if (name==='finish' && value!=='gray') {
        fields.color.value=value;
        fields.finish.value='paint';
      } else fields[name].value=value;
      fields[name].dispatchEvent(new Event('input',{bubbles:true}));
      if ((name==='shape' && ['section','photo','facade'].includes(view)) ||
          (name==='model' && view!=='section') || (name==='finish' && view!=='section')) {
        setView(name==='shape'?'orbit':'section');
      }
    });
  }

  // One set of form values survives step navigation, including browser Back/Forward.
  function showPanel(index, focus=true, remember=true) {
    if (!panels[index]) return;
    if (remember && index!==currentPanel) {
      try { history.pushState({fenceStep:index}, '', location.pathname+location.search); } catch {}
    }
    const from=currentPanel;
    currentPanel=index;
    page.dataset.step=index;
    panels.forEach((panel,i)=>{panel.hidden=i!==index;});
    progress.forEach((item,i)=>{
      for (const el of [item,item.firstElementChild]) {
        if (i===index) el.setAttribute('aria-current','step');
        else el.removeAttribute('aria-current');
      }
    });
    if ((from===0)!==(index===0) && currentResult) {
      renderEditor(currentProject,currentResult,calculateEstimate(currentProject,currentResult));
    }
    if (index>=4 && view!=='section') setView('section');
    if (index<4 && view==='section') setView('orbit');
    draftStore();
    if (focus) {
      const heading=panels[index].querySelector('h2');
      heading.tabIndex=-1;
      heading.focus({preventScroll:true});
      const nav=find('.planner-progress');
      if (matchMedia('(max-width:850px)').matches || nav.getBoundingClientRect().top<find('.header').offsetHeight)
        nav.scrollIntoView({block:'start'});
    }
  }
  function goTo(index) {
    if (index<=currentPanel) return showPanel(index);
    // A shorter side may invalidate a previously placed gate. Keep its editor reachable.
    for(let step=1;step<Math.min(4,index);step++) {
      const invalid=panels[step].querySelector('input:invalid,select:invalid');
      if (invalid) {
        if (step!==currentPanel) showPanel(step);
        invalid.reportValidity();
        return;
      }
    }
    if (index<=3 && fields.delivery.checked && !fields.deliveryPrice.validity.valid) {
      // Allow a return to the delivery field even if a draft error hides the estimate.
      showPanel(index);
      return;
    }
    if (index>1 && !refresh()) {
      try { calculateProject({...readForm(),openings:[]}); }
      catch { if(currentPanel!==1) showPanel(1); return; }
      if(index>2) { if(currentPanel!==2) showPanel(2); return; }
    }
    showPanel(index);
  }
  function advance() { goTo(currentPanel+1); }
  addEventListener('popstate',event=>{
    if (Number.isInteger(event.state?.fenceStep)) showPanel(event.state.fenceStep,true,false);
  });

  form.addEventListener('input', event=>{
    if(event.target.id.startsWith('pick-')||event.target.id.startsWith('map-')||event.target.id==='geo-file') return;
    touched=true;
    if(event.target.id==='coordinates')sampleParcel=false;
    if(event.target===fields.shape && ['parcel','closed'].includes(fields.shape.value))setView('orbit');
    if(event.target===fields.houseSize)contextFlag.checked=true;
    if(event.target===fields.finish) {
      painted=fields.finish.value==='paint';
      if(layout) layout=layout.map(s=>painted?s.toUpperCase():s.toLowerCase());
    }
    refresh();
  });
  contextFlag.addEventListener('change', refresh);
  for (const button of form.querySelectorAll('[data-next]')) button.addEventListener('click', advance);
  for (const button of form.querySelectorAll('[data-back]')) button.addEventListener('click', () => showPanel(currentPanel - 1));
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (currentPanel < panels.length - 1) {
      advance();
      return;
    }
    const invalid=form.querySelector('input:invalid,select:invalid');
    if (invalid) {
      showPanel(Number(invalid.closest('[data-panel]').dataset.panel));
      invalid.reportValidity();
      return;
    }
    if (refresh()) {
      const heading=find('#result-title');
      heading.tabIndex=-1;
      heading.focus({preventScroll:true});
      find('#estimate').scrollIntoView();
    }
  });
  const markView = view => viewButtons.forEach(button =>
    button.setAttribute('aria-pressed', String(button.dataset.view === view))
  );
  for (const button of viewButtons) button.addEventListener('click', () => {
    setView(button.dataset.view);
  });
  for (const button of document.querySelectorAll('[data-turn]')) button.addEventListener('click', () => {
    view='orbit';markView('orbit');
    scene.rotate(Number(button.dataset.turn));
  });
  canvas.addEventListener('sceneorbit', () => { view = 'orbit'; markView(view); });

  saveButton.addEventListener('click', () => {
    if (!currentResult) return;
    const lines = ['Крымские заборы · Смета', '', ...describeProject(currentProject, currentResult),
      '', 'Предварительный расчёт. Количество и стоимость подтверждаются после проверки участка.'];
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'krymskie-zabory-smeta.txt';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  window.addEventListener('DOMContentLoaded',()=>connectProject(find('.project-bar'),()=>currentProject));
  setupTrace(points=>{
    sampleParcel=false;
    find('#coordinates').value=points.map(p=>p.join(' ')).join('\n');
    fields.road.value='0';
    touched=true;refresh();setView('orbit');
    find('.scene-card').scrollIntoView();
  });
  find('#geo-file').onchange=async e=>{
    const file=e.target.files[0];
    if(!file)return;
    try {
      if(file.size>1024*1024)throw Error('Размер файла до 1 МБ.');
      const points=DadkCalculator.fromGeoJSON(JSON.parse(await file.text()));
      sampleParcel=false;
      find('#coordinates').value=points.map(p=>p.join(' ')).join('\n');
      touched=true;
      find('#geo-status').textContent='Загружено вершин — '+points.length+'. Сохраняются только относительные размеры.';
      refresh();
      setView('top');
    }catch(err){find('#geo-status').textContent='Контур не заменён. '+(err instanceof SyntaxError?'Проверьте формат GeoJSON.':err.message);}
    e.target.value='';
  };
  find('#place-gate').onclick=()=>{
    if(!currentResult)return;
    fields.gate.checked=true;
    fields.gateSide.value=fields.road.value;
    const len=currentResult.sides[+fields.road.value].lengthMm;
    fields.gateStart.value=Math.max(0,Math.round((len-Number(fields.gateWidth.value)*1000)/4080)*2.04).toFixed(2);
    touched=true;refresh();showPanel(2);
  };
  const F=FencePlates;
  let side=0,span=0,row=0,view='orbit';
  function select(el,items,selected) {
    el.replaceChildren(...items.map(([v,label])=>new Option(label,v)));
    el.value=String(selected);
  }
  function draftStore() {
    try {
      if(currentProject && touched) {
        localStorage.setItem('kz-draft',JSON.stringify({wizard:2,project:currentProject,panel:currentPanel,side,span,row,view,advanced:find("#advanced").open}));
        find('#autosave').textContent='Черновик сохранён в этом браузере';
      }
    } catch { find('#autosave').textContent='Хранилище недоступно. Скачайте смету.'; }
  }
  function showVariants() {
    const items=getStored('kz-saved')||[];
    find('#variants').replaceChildren();
    items.forEach((item,i)=>{
      const restored=readProject(new URLSearchParams({project:JSON.stringify(item)}));
      if(!restored) return;
      const e=calculateEstimate(restored.project,restored.result);
      const holder=document.createElement('div');
      const button=document.createElement('button');
      button.textContent='№ '+(i+1)+' · '+meters(restored.result.totalLengthMm)+' · '+(e.unpriced?'цвет по запросу · серые ':'')+(e.minimum?'от ':'')+rubles(e.grayTotal??e.total)+(e.pending.length?'*':'');
      button.title='Открыть вариант. Звёздочкой отмечена неполная смета.';
      button.onclick=()=>location.href=projectHref('planner.html',item,{plates:1});
      const remove=document.createElement('button');
      remove.textContent='×';
      remove.setAttribute('aria-label','Удалить вариант '+(i+1));
      remove.onclick=()=>{items.splice(i,1);localStorage.setItem('kz-saved',JSON.stringify(items));showVariants();};
      holder.append(button,remove);
      find('#variants').append(holder);
    });
    find('#pin').disabled=items.length>=3 || !currentProject;
    find('#pin').textContent = items.length >= 3 ? 'Сохранено 3 из 3' :
      items.length ? '+ Сохранить ещё (' + items.length + '/3)' : '+ Сохранить вариант';
  }
  find('#pin').onclick=()=>{
    const items=getStored('kz-saved')||[];
    if(!currentProject || items.length>=3) return;
    try {
      localStorage.setItem('kz-saved',JSON.stringify([...items,currentProject]));
      showVariants();
    } catch {find('#autosave').textContent='Нет места для сохранения';}
  };
  find('#restart').onclick=()=>{try{localStorage.removeItem('kz-draft');}catch{}};
  function setView(next) {
    view=next;
    page.dataset.scene=next;
    find('#detail-view').hidden=next!=='section';
    find('#fit-view').hidden=next!=='photo';
    find('#orbit-view').hidden=['photo','section'].includes(next);
    find('.rotate-buttons').hidden=find('#orbit-view').hidden;
    markView(next);
    if(!find('#orbit-view').hidden) scene.setView(next);
    if(next==='photo') fit.draw();
    draftStore();
  }
  function edit(change={},scope='one') {
    if(!currentResult || !F.slots(currentResult.sides[side])) return;
    const item={...F.plate(currentProject,currentResult,side,span,row),...change};
    F.set(currentProject,currentResult,side,span,row,item.model,item.type,scope,item.painted);
    layout=currentProject.layout;
    touched=true;
    refresh();
    find('#edit-status').textContent=scope==='all'?'Секция повторена по всему забору.':scope==='side'?'Секция повторена на стороне '+SIDE_LABELS[side]+'.':'Изменена плита '+(row+1)+' в секции '+SIDE_LABELS[side]+(span+1)+'.';
  }
  function renderEditor(p,g,estimate) {
    const lastButton = document.activeElement?.closest('#stack button, #textures button');
    const focusGroup = lastButton?.parentElement;
    const focusIndex = focusGroup ? Array.from(focusGroup.children).indexOf(lastButton) : -1;
    find('#live-price').textContent=estimate?.unpriced?'Цветные плиты по запросу':estimate?.rows.length?(estimate.minimum?'от ':'')+rubles(estimate.total):'—';
    const paint = estimate?.unpriced;
    find('#price-shortcut').textContent = !g || paint ? 'К смете' : 'Смета · ' + find('#live-price').textContent;
    find('.estimate-link').classList.toggle('painted', Boolean(paint));
    const basePackage = g && g.shape === 'line' && !g.reserveSections && !g.openings && !p.layout &&
      !p.deliveryPrice && p.fill === 'solid' && p.access !== 'Нужен перенос от машины';
    const summary = basePackage ? (p.installation ? 'Комплект с монтажом' : 'Комплект без монтажа') :
      estimate?.pending.length ? 'По известным позициям' : 'Предварительная смета';
    find('#price-note').textContent = !g ? 'Проверьте размеры' : paint ?
      'В сером бетоне ' + (estimate.minimum ? 'от ' : '') + rubles(estimate.grayTotal) : currentPanel===0 && !p.layout && !p.openings.length ? meters(g.totalLengthMm)+' × '+g.height.toLocaleString('ru-RU')+' м · '+(p.installation?'с монтажом':'без монтажа') : summary;
    find('#instant-measure').href=headerRequest.href;
    find('#chat-entry').href=p&&g?projectHref('dialog.html',p):'dialog.html';
    find('#instant-measure').hidden = !g;
    find('#print-plan').disabled=!g;
    find('#print-info').textContent=g?[
      meters(g.totalLengthMm)+' × '+g.height+' м',p.layout?'Индивидуальная раскладка':models[p.model],
      ...((g.area)?[Math.abs(g.area).toFixed(1).replace('.',',')+' м²','дорога со стороны '+SIDE_LABELS[p.road]]:[]),
      ...(p.interest?['Подобрать проект дома '+(p.houseSize||'')]:[])
    ].join(' · '):'';
    find('#plate-list').replaceChildren();
    find('#stack').replaceChildren();
    find('#editor').hidden=true;
    find('#plate-details').hidden=!p?.layout||!g;
    showVariants();
    find('#finish-summary').textContent=!g?'Проверьте размеры':paint?'Цена цветных плит уточняется':find('#live-price').textContent;
    find('#finish-explainer').textContent=!g?'Смета обновится после исправления.':paint?
      'Для сравнения, тот же комплект в сером бетоне '+(estimate.minimum?'от ':'')+rubles(estimate.grayTotal)+'.':
      summary+(p.delivery&&!p.deliveryPrice?'. Доставка отдельно.':'.');
    if (!g) {
      find('#planner-model-caption').textContent = 'Проверьте размеры';
      find('#planner-model-image').hidden = true;
      return;
    }
    find('#planner-model-image').hidden = false;
    for(const text of F.description(p,g)){
      const line=document.createElement('p');
      line.textContent=text;
      find('#plate-list').append(line);
    }
    const inventory=F.inventory(p,g);
    if (!g.area) find('#lot-summary').textContent = meters(g.totalLengthMm) + ' × ' +
      g.height.toLocaleString('ru-RU') + ' м · секций ' + g.sections + ' · плит ' + g.plates;
    fields.finish.value=inventory.some(i=>i.painted)?inventory.some(i=>!i.painted)?'mixed':'paint':'gray';
    find('#color-label').hidden=!inventory.some(i=>i.painted);
    const available=g.sides.filter(s=>F.slots(s));
    if(!available.length) {
      draftStore();
      find('#stack').textContent='Вся длина занята проёмами.';
      find('#pick-side').replaceChildren();find('#pick-span').replaceChildren();
      return;
    }
    find('#editor').hidden=false;
    if(!available.some(s=>s.index===side)) side=available[0].index;
    const s=g.sides[side];
    span=Math.min(span,F.slots(s)-1);
    row=Math.min(row,g.rows-1);
    select(find('#pick-side'),available.map(v=>[v.index,v.label]),side);
    select(find('#pick-span'),s.runs.flatMap(run=>Array.from({length:run.sections},(_,i)=>i>=run.wholeSections)).map((reserve,i)=>[i,(i+1)+(reserve?' · запас':'')]),span);
    const rows=Array.from({length:g.rows},(_,i)=>g.rows-1-i);
    select(find('#pick-row'),rows.map(i=>[i,'Ряд '+(i+1)+(i===g.rows-1?' · верх':i===0?' · низ':'')+' — '+models[F.plate(p,g,side,span,i).model]]),row);
    const picked=F.plate(p,g,side,span,row);
    select(find('#pick-type'),Object.entries(F.types).filter(([v])=>v!=='open'||row===g.rows-1),picked.type);
    find('#pick-paint').value=picked.painted?'paint':'gray';
    const unit= DadkPricing.unitPrice(picked);
    find('#unit-price').textContent=unit===null?'Цена готовой цветной плиты по запросу. Оттенок на экране примерный.':rubles(unit)+' за плиту.';
    find('#inline-total').textContent=estimate.unpriced?'В сером бетоне '+(estimate.minimum?'от ':'')+rubles(estimate.grayTotal):find('#live-price').textContent;
    const photo=find('#planner-model-image');
    const source='assets/relief/'+picked.model+'.webp';
    if (photo.getAttribute('src')!==source) photo.src=source;
    for (const swatch of form.querySelectorAll('[data-finish]')) {
      const tile=swatch.querySelector('canvas');
      const ctx=tile.getContext('2d');
      ctx.clearRect(0,0,tile.width,tile.height);
      Surfaces.paint(ctx,{model:picked.model,type:'solid',color:swatch.dataset.finish,
        painted:swatch.dataset.finish!=='gray'},0,0,tile.width,tile.height);
    }
    photo.alt=models[picked.model];
    find('#planner-model-caption').textContent=models[picked.model];
    const card=(container,item,label,active,action,isRow)=>{
      const btn=document.createElement('button');
      btn.type='button';
      btn.setAttribute('aria-pressed',String(active));
      if(isRow) btn.setAttribute('aria-label','Ряд '+label+' · '+models[item.model]);
      const c=document.createElement('canvas');
      c.width=640;c.height=160;
      Surfaces.paint(c.getContext('2d'),item,0,0,640,160);
      const txt=document.createElement('span');
      txt.textContent=label;
      btn.append(c,txt);
      btn.onclick=action;
      container.append(btn);
    };
    for(const r of rows) card(find('#stack'),F.plate(p,g,side,span,r),String(r+1),r===row,()=>{
      row=r;
      if (currentPanel!==5) showPanel(5,false);
      const detail=find('#advanced');
      detail.open=true;
      refresh();
      if (matchMedia('(max-width:850px)').matches) detail.scrollIntoView({block:'start'});
    },true);
    find('#textures').replaceChildren();
    if (find('#advanced').open) {
      for (const [model,label] of Object.entries(models))
        card(find('#textures'),{...picked,model},label,picked.model===model,()=>edit({model}));
    }
    if (focusGroup && focusIndex >= 0) focusGroup.children[focusIndex]?.focus({preventScroll:true});
    fit.draw();
    draftStore();
  }
  for(const [id,fn] of Object.entries({
    'pick-side':v=>{side=+v;span=0;refresh();},'pick-span':v=>{span=+v;refresh();},
    'pick-row':v=>{row=+v;refresh();},'pick-type':v=>edit({type:v}),'pick-paint':v=>edit({painted:v==='paint'})
  })) find('#'+id).onchange=e=>fn(e.target.value);
  find('#reset-layout').onclick=()=>{layout=undefined;touched=true;refresh();};
  document.querySelectorAll('[data-copy]').forEach(b=>b.onclick=()=>edit({},b.dataset.copy));
  progress.forEach((li,i)=>li.firstElementChild.onclick=()=>goTo(i));
  find('#advanced').addEventListener('toggle',()=>{
    if(find('#advanced').open && currentPanel===5) {
      if(view!=='section') setView('section');
      if(currentResult) renderEditor(currentProject,currentResult,calculateEstimate(currentProject,currentResult));
    }
    draftStore();
  });
  const printSections = [...document.querySelectorAll('#estimate details')];
  let openBeforePrint;
  window.addEventListener('beforeprint', () => {
    openBeforePrint = printSections.map(el => el.open);
    printSections.forEach(el => { if (!el.hidden) el.open = true; });
  });
  window.addEventListener('afterprint', () => {
    if (openBeforePrint) printSections.forEach((el, i) => { el.open = openBeforePrint[i]; });
    openBeforePrint = null;
  });
  find('#print-plan').onclick = () => window.print();
  window.addEventListener('surfaceload',()=>{if(currentResult)renderEditor(currentProject,currentResult,calculateEstimate(currentProject,currentResult));});

  const mobile = matchMedia('(max-width:805px)');
  const controls = find('.planner-grid');
  const priceLink = find('#price-shortcut');
  const editLink = find('#edit-shortcut');
  let scheduled = false;
  function updateShortcuts() {
    scheduled = false;
    const rect = controls.getBoundingClientRect();
    const edge = find('.header').offsetHeight;
    const editing = mobile.matches && find('.planner-progress').getBoundingClientRect().top <= edge + 24 && rect.bottom > edge;
    priceLink.hidden = !editing;
    editLink.hidden = editing;
  }
  function queueShortcuts() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(updateShortcuts);
  }
  addEventListener('scroll', queueShortcuts, {passive:true});
  addEventListener('resize', queueShortcuts);
  new ResizeObserver(queueShortcuts).observe(controls);
  if(saved && incoming) {side=saved.side||0;span=saved.span||0;row=saved.row||0;}
  refresh();
  if (location.hash === '#estimate') requestAnimationFrame(() => find('#estimate').scrollIntoView());
  if(transferParams.has('parcel')){
    if(!incoming?.points) {fields.shape.value='parcel';fields.gate.checked=fields.wicket.checked=false;touched=false;layout=undefined;}
    refresh();showPanel(1,false,false);setView('orbit');
    try{history.replaceState(null,'','planner.html');}catch{}
  }
  else if (transferParams.get('openings') === '1') showPanel(2,false,false);
  else if(transferParams.has('fit')) setView('photo');
  else if(transferParams.has('plates')) showPanel(4,false,false);
  else if(transferParams.get('step')==='shape') {
    try{history.replaceState(null,'','planner.html');}catch{}
  }
  else if(saved && incoming && panels[saved.panel]) {
    const step=saved.wizard===2?saved.panel:[incoming.shape==='parcel'?1:0,4,2,3][saved.panel];
    showPanel(step,false,false);
    if (saved.view && saved.view!=='photo') setView(saved.view);
    if (saved.advanced) find('#advanced').open=true;
  }
  if (currentPanel===0) showPanel(0,false,false);
  try { history.replaceState({fenceStep:currentPanel},''); } catch {}
})();