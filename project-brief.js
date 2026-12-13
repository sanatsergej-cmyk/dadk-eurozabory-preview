(() => {
  'use strict';

  const { models } = FencePlates;
  const shapes = Object.freeze({ parcel:'по границам участка', line: 'прямая', corner: 'угол', u: 'три стороны', closed: 'прямоугольный периметр' });
  const meters = mm => (mm / 1000).toLocaleString('ru-RU', { maximumFractionDigits: 3 }) + ' м';
  const { tariff, calculateEstimate, describeEstimate } = DadkPricing;

  function readProject(params) {
    try {
      const raw = params.get('project');
      if (!raw || raw.length > 14000) return null;
      const draft = JSON.parse(raw);
      if (!draft || !Object.hasOwn(models, draft.model) || !Object.hasOwn(shapes, draft.shape) ||
          !Array.isArray(draft.lengths) || !Array.isArray(draft.openings) || draft.openings.length > 2 ||
          draft.openings.some(hole => !hole || !Number.isInteger(hole.side) || !Number.isFinite(hole.start) ||
            !Number.isFinite(hole.width)) || new Set(draft.openings.map(hole => hole.type)).size !== draft.openings.length) return null;
      const project = {
        model: draft.model, shape: draft.shape, lengths: draft.lengths.slice(0, 4).map(Number),
        height: Number(draft.height), openings: draft.openings.map(hole => ({
          type: hole.type, side: Number(hole.side), start: Number(hole.start), width: Number(hole.width)
        })),
        town: String(draft.town || '').slice(0, 80), ground: String(draft.ground || '').slice(0, 80),
        access: String(draft.access || '').slice(0, 80), installation: draft.installation === true,
        delivery: draft.delivery === true,
        painted: draft.painted===true, color:Object.hasOwn(FencePlates.colors,draft.color)?draft.color:'terra',
        top: draft.top === 'open' ? 'open' : 'solid',
        fill: draft.fill === 'double' ? 'double' : 'solid',
        gatePreset: Object.hasOwn(tariff.gates, draft.gatePreset) ? draft.gatePreset : '',
        wicketPreset: draft.wicketPreset === 'standard' ? 'standard' : '',
        deliveryPrice: Number.isInteger(draft.deliveryPrice) && draft.deliveryPrice > 0 &&
          draft.deliveryPrice <= 1000000 ? draft.deliveryPrice : null
      };
      if(draft.shape==='parcel') project.points=DadkCalculator.contour(draft.points).v.map(pair=>pair.map(v=>v/1000));
      if(['closed','parcel'].includes(draft.shape)){
        project.road=Number.isInteger(draft.road)&&draft.road>=0&&draft.road<(project.points?.length||4)?draft.road:0;
        project.building=['empty','base','house'].includes(draft.building)?draft.building:'';
        project.houseSize=['6x8','8x10','10x12'].includes(draft.houseSize)?draft.houseSize:'';
        project.interest=draft.interest===true && ['empty','base'].includes(project.building);
      }
      const result = DadkCalculator.calculateProject(project);
      if (draft.layout !== undefined) {
        if (!Array.isArray(draft.layout) || draft.layout.length!==result.sides.length ||
          draft.layout.some((v,i) => typeof v!=='string' || !/^[a-lA-L-]*$/.test(v) || v.length>FencePlates.slots(result.sides[i])*5)) return null;
        project.layout=draft.layout;
        FencePlates.normalize(project,result);
      }
      return { project, result };
    } catch {
      return null;
    }
  }

  function describeProject(project, result) {
    const lines = [
      ...(project.layout ? FencePlates.description(project,result) : ['Фактура: ' + models[project.model],
      'Плиты: ' + (project.fill === 'double' ? 'двусторонние' : 'односторонние') +
        ', верх ' + (project.top === 'open' ? 'ажурный' : 'глухой')]),
      'Отделка: ' + (project.layout ? 'по раскладке, без пометки — серый бетон' : project.painted ? FencePlates.colors[project.color] || 'Терракота' : 'серый бетон'),
      'Контур: ' + shapes[project.shape] + ', ' + meters(result.totalLengthMm) + ', высота ' + meters(result.height * 1000),
      ...result.sides.map(side => {
        const holes = side.openings.map(hole => (hole.type === 'gate' ? 'ворота ' : 'калитка ') +
          meters(hole.width) + ' от отметки ' + meters(hole.start));
        return 'Сторона ' + side.label + ': ' + meters(side.lengthMm) + (holes.length ? ' (' + holes.join(', ') + ')' : '');
      }),
      'Предварительно: ' + result.sections + ' секц., ' + result.plates + ' плит, ' + result.postsBySide + ' бетонных столбов.'
    ];
    if (result.adjustmentRuns.length) lines.push('Неполные отрезки нужно согласовать на замере.');
    if(result.area) {
      lines.push('Площадь по схеме '+Math.abs(result.area).toFixed(1)+' м², дорога со стороны '+DadkCalculator.SIDE_LABELS[project.road||0]);
      if(project.building) lines.push('На участке — '+({empty:'свободная земля',base:'фундамент',house:'дом'})[project.building]);
      if(project.interest) lines.push('Также интересует подбор проекта дома'+(project.houseSize?' · '+project.houseSize+' м':'')+'.');
    }
    if (project.town) lines.push('Населённый пункт: ' + project.town);
    if (project.ground) lines.push('Грунт: ' + project.ground);
    if (project.access) lines.push('Подъезд: ' + project.access);
    lines.push('Монтаж: ' + (project.installation ? 'нужен' : 'не включён') +
      '. Доставка: ' + (project.delivery ? 'нужна' : 'не включена') + '.');
    return [...lines, '', ...describeEstimate(calculateEstimate(project, result))];
  }

  function projectHref(path, project, additions = {}) {
    if (!project && !Object.keys(additions).length) return path;
    const [page, anchor] = path.split('#');
    const query = new URLSearchParams(additions);
    if (project) query.set('project', JSON.stringify(project));
    return page + '?' + query.toString() + (anchor ? '#' + anchor : '');
  }

  globalThis.DadkBrief = Object.freeze({ models, meters, readProject, describeProject, projectHref });
})();
