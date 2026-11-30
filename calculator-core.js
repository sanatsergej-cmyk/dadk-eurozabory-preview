(() => {
  'use strict';

  const PITCH_MM = 2040;
  const PLATE_LENGTH_MM = 2000;
  const PLATE_HEIGHT_MM = 500;
  const POST_WIDTH_MM = 140;
  const HEIGHT_ROWS = Object.freeze({ '1.5': 3, '2': 4, '2.5': 5 });
  const SHAPES = Object.freeze({ line: 1, corner: 2, u: 3, closed: 4 });
  const SIDE_LABELS = ['А', 'Б', 'В', 'Г'];
  const DIRECTIONS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const toMillimetres = value => Math.round(Number(value) * 1000);

  function calculateProject(input) {
    const count = SHAPES[input.shape];
    if (!count) throw new Error('Выберите форму участка.');
    const rows = HEIGHT_ROWS[String(input.height)];
    if (!rows) throw new Error('Выберите высоту 1,5, 2 или 2,5 м.');
    const lengths = input.lengths.slice(0, count).map(toMillimetres);
    if (lengths.length !== count || lengths.some(n => !Number.isFinite(n) || n < 100 || n > 200000)) {
      throw new Error('Длина каждой стороны — от 0,1 до 200 м.');
    }
    if (input.shape === 'closed' && (lengths[0] !== lengths[2] || lengths[1] !== lengths[3])) {
      throw new Error('У прямоугольного периметра противоположные стороны равны.');
    }

    const openings = (input.openings || []).map(opening => ({
      type: opening.type,
      side: opening.side ?? 0,
      start: toMillimetres(opening.start),
      width: toMillimetres(opening.width)
    }));
    const holesBySide = lengths.map(() => []);
    for (const hole of openings) {
      if (!Number.isInteger(hole.side) || !holesBySide[hole.side]) {
        throw new Error('Выберите сторону для каждого проёма.');
      }
      if (!['gate', 'wicket'].includes(hole.type) || !Number.isFinite(hole.start) ||
          !Number.isFinite(hole.width) || hole.width <= 0 || hole.start < 0 ||
          hole.start + hole.width > lengths[hole.side]) {
        throw new Error('Проверьте положение и ширину проёма на стороне ' + SIDE_LABELS[hole.side] + '.');
      }
      holesBySide[hole.side].push(hole);
    }
    for (const holes of holesBySide) {
      holes.sort((a, b) => a.start - b.start);
      for (let i = 1; i < holes.length; i++) {
        if (holes[i].start < holes[i - 1].start + holes[i - 1].width) {
          throw new Error('Проёмы на одной стороне не должны перекрываться.');
        }
      }
    }

    let origin = [0, 0];
    let sections = 0;
    let wholeSections = 0;
    let totalSolid = 0;
    const sides = [];
    const postKeys = new Set();
    let postsBySide = 0;
    let installedPostsBySide = 0;

    for (let i = 0; i < count; i++) {
      const direction = DIRECTIONS[i];
      const length = lengths[i];
      const holes = holesBySide[i];
      const runs = [];
      const sidePosts = new Set();
      const installedSidePosts = new Set();
      let cursor = 0;
      const point = t => [origin[0] + direction[0] * t, origin[1] + direction[1] * t];
      for (const hole of [...holes, { start: length, width: 0 }]) {
        if (hole.start > cursor) {
          const size = hole.start - cursor;
          const n = Math.ceil(size / PITCH_MM);
          const whole = Math.floor(size / PITCH_MM);
          const remainder = size % PITCH_MM;
          const start = point(cursor);
          const end = point(hole.start);
          runs.push({
            startMm: cursor, endMm: hole.start, lengthMm: size, sections: n,
            wholeSections: whole, remainderMm: remainder,
            extraToNextModuleMm: remainder ? PITCH_MM - remainder : 0, start, end
          });
          sections += n;
          wholeSections += whole;
          totalSolid += size;
          sidePosts.add(cursor);
          sidePosts.add(hole.start);
          for (let j = 1; j < n; j++) sidePosts.add(cursor + j * PITCH_MM);
          if (whole) {
            for (let j = 0; j <= whole; j++) installedSidePosts.add(cursor + j * PITCH_MM);
          }
        }
        cursor = hole.start + hole.width;
      }
      for (const offset of sidePosts) postKeys.add(point(offset).join(','));
      postsBySide += sidePosts.size;
      installedPostsBySide += installedSidePosts.size;
      sides.push({
        index: i, label: SIDE_LABELS[i], origin, direction, lengthMm: length, runs,
        openings: holes, posts: sidePosts.size, installedPosts: installedSidePosts.size
      });
      origin = point(length);
    }

    const adjustmentRuns = sides.flatMap(side => side.runs.filter(run => run.remainderMm).map(run => ({
      side: side.label, lengthMm: run.lengthMm, remainderMm: run.remainderMm,
      extraToNextModuleMm: run.extraToNextModuleMm
    })));
    return {
      shape: input.shape, height: Number(input.height), rows, pitchMm: PITCH_MM,
      totalLengthMm: lengths.reduce((a, b) => a + b, 0), solidLengthMm: totalSolid,
      sections, wholeSections, reserveSections: sections - wholeSections,
      plates: sections * rows, posts: postKeys.size, postsBySide, installedPostsBySide,
      openings: openings.length, sides, needsLayoutReview: adjustmentRuns.length > 0 || count > 1,
      adjustmentRuns, cuttingAllowed: false,
      geometryStatus: adjustmentRuns.length ? 'requires_layout_agreement' : 'modular_fit',
      cornerSupportAssumption: count > 1 ? 'Угловые опоры предварительно объединены. Конструкцию уточняют на замере.' : null
    };
  }

  globalThis.DadkCalculator = Object.freeze({
    PITCH_MM, PLATE_LENGTH_MM, PLATE_HEIGHT_MM, POST_WIDTH_MM, HEIGHT_ROWS, SHAPES, SIDE_LABELS, calculateProject
  });
})();
