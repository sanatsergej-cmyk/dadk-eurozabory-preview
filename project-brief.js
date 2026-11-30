(() => {
  'use strict';

  const models = Object.freeze({
    shokolad: 'Шоколад', peschanik: 'Песчаник', pletenka: 'Плетёнка', arabika: 'Арабика'
  });
  const shapes = Object.freeze({ line: 'прямая', corner: 'угол', u: 'три стороны', closed: 'прямоугольный периметр' });
  const meters = mm => (mm / 1000).toLocaleString('ru-RU', { maximumFractionDigits: 3 }) + ' м';
  const { tariff, calculateEstimate, describeEstimate } = DadkPricing;

  function readProject(params) {
    try {
      const raw = params.get('project');
      if (!raw || raw.length > 3200) return null;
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
        top: draft.top === 'open' ? 'open' : 'solid',
        fill: draft.fill === 'double' ? 'double' : 'solid',
        gatePreset: Object.hasOwn(tariff.gates, draft.gatePreset) ? draft.gatePreset : '',
        wicketPreset: draft.wicketPreset === 'standard' ? 'standard' : '',
        deliveryPrice: Number.isInteger(draft.deliveryPrice) && draft.deliveryPrice > 0 &&
          draft.deliveryPrice <= 1000000 ? draft.deliveryPrice : null
      };
      return { project, result: DadkCalculator.calculateProject(project) };
    } catch {
      return null;
    }
  }

  function describeProject(project, result) {
    const lines = [
      'Фактура: ' + models[project.model],
      'Плиты: ' + (project.fill === 'double' ? 'двусторонние' : 'односторонние') +
        ', верх ' + (project.top === 'open' ? 'ажурный' : 'глухой'),
      'Контур: ' + shapes[project.shape] + ', ' + meters(result.totalLengthMm) + ', высота ' + meters(result.height * 1000),
      ...result.sides.map(side => {
        const holes = side.openings.map(hole => (hole.type === 'gate' ? 'ворота ' : 'калитка ') +
          meters(hole.width) + ' от отметки ' + meters(hole.start));
        return 'Сторона ' + side.label + ': ' + meters(side.lengthMm) + (holes.length ? ' (' + holes.join(', ') + ')' : '');
      }),
      'Предварительно: ' + result.sections + ' секц., ' + result.plates + ' плит, ' + result.postsBySide + ' бетонных столбов.'
    ];
    if (result.adjustmentRuns.length) lines.push('Неполные отрезки нужно согласовать на замере.');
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
