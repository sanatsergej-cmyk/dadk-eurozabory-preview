(() => {
  'use strict';

  const PITCH_MM = 2040;
  const PLATE_LENGTH_MM = 2000;
  const PLATE_HEIGHT_MM = 500;
  const POST_WIDTH_MM = 140;
  const HEIGHT_ROWS = Object.freeze({ '1.5': 3, '2': 4, '2.5': 5 });
  const SHAPES = Object.freeze({ line: 1, corner: 2, u: 3, closed: 4 });
  const SIDE_LABELS = [...'АБВГДЕЖЗИКЛМНОПР'];
  const DIRECTIONS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const toMillimetres = value => Math.round(Number(value) * 1000);

  const cross=([x,y],[u,v],[a,b])=>(u-x)*(b-y)-(v-y)*(a-x);
  const intersects=(a,b,c,d)=> cross(a,b,c)*cross(a,b,d)<=0 && cross(c,d,a)*cross(c,d,b)<=0 &&
    [0,1].every(i=>Math.max(Math.min(a[i],b[i]),Math.min(c[i],d[i]))<=Math.min(Math.max(a[i],b[i]),Math.max(c[i],d[i])));
  function contour(points){
    if(!Array.isArray(points)||points.length<3||points.length>16||
      !points.every(pair=>Array.isArray(pair)&&pair.length===2&&pair.every(n=>Number.isFinite(n)&&Math.abs(n)<1e7)))
      throw Error('Укажите от 3 до 16 точек. В каждой строке два числа в метрах.');
    const v=points.map(p=>p.map((x,i)=>toMillimetres(x-points[0][i])));
    const edges=v.map((a,i)=>[a,v[(i+1)%v.length]]);
    for(let i=0;i<v.length;i++){
      const [a,b]=edges[i], c=v[(i+2)%v.length];
      if(!cross(a,b,c) && (a[0]-b[0])*(c[0]-b[0])+(a[1]-b[1])*(c[1]-b[1])>0)throw Error('Стороны накладываются.');
      for(let j=i+2;j<v.length;j++){
        if(i===0&&j===v.length-1)continue;
        if(intersects(a,b,...edges[j]))throw Error('Границы пересекаются. Проверьте порядок точек.');
      }
    }
    const area=edges.reduce((sum,[a,b])=>sum+cross([0,0],a,b),0)/2e6;
    if(Math.abs(area)<1)throw Error('Укажите границы участка площадью от 1 м².');
    return {v,area,lengths:edges.map(([a,b])=>Math.round(Math.hypot(b[0]-a[0],b[1]-a[1])))};
  }
  function fromGeoJSON(data) {
    if(data.type==='FeatureCollection'&&data.features.length===1)data=data.features[0];
    if(data.type==='Feature')data=data.geometry;
    if(data.type!=='Polygon'||data.coordinates.length!==1)throw Error('Нужен один полигон GeoJSON без внутренних контуров.');
    const ring=data.coordinates[0];
    if(ring.length<4||ring.length>17||ring.some(p=>!Array.isArray(p)||!Number.isFinite(p[0])||!Number.isFinite(p[1])||Math.abs(p[0])>180||Math.abs(p[1])>85)) throw Error('Нужен GeoJSON с долготой и широтой WGS84, до 16 вершин.');
    const [lon,lat]=ring[0];
    if(ring.at(-1)[0]!==lon||ring.at(-1)[1]!==lat)throw Error('Контур GeoJSON должен быть замкнут.');
    const rad=Math.PI/180, phi=lat*rad, e=0.00669437999, d=1-e*Math.sin(phi)**2;
    const dx=rad*6378137*Math.cos(phi)/Math.sqrt(d), dy=rad*6378137*(1-e)/d**1.5;
    const points=ring.slice(0,-1).map(([x,y])=>[+(dx*(x-lon)).toFixed(3), +(dy*(y-lat)).toFixed(3)]);
    contour(points);
    return points;
  }

  // Illustrative rectangular footprint. No assumptions about legal setbacks or permitted use.
  function footprint(points,w,h) {
    const inside=([x,y])=>points.reduce((ok,[a,b],i)=>{
      const [c,d]=points[(i+1)%points.length];
      return ((b>y)!==(d>y) && x<(c-a)*(y-b)/(d-b)+a)?!ok:ok;
    },false);
    const ext=[0,1].map(i=>{const v=points.map(p=>p[i]);return [Math.min(...v),Math.max(...v)];});
    const order=[.5,.4,.6,.3,.7,.2,.8,.1,.9];
    for(const tx of order) for(const ty of order){
      const [x,y]=ext.map(([a,b],i)=>a+(b-a)*(i?ty:tx)-(i?h:w)/2);
      const box=[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
      if(box.every(inside)&&box.every((a,i)=>points.every((b,j)=>!intersects(a,box[(i+1)%4],b,points[(j+1)%points.length]))))return {x,y,w,h};
    }
    return null;
  }

  function calculateProject(input) {
    const parcel=input.shape==='parcel'?contour(input.points):null;
    const count = parcel?parcel.v.length:SHAPES[input.shape];
    if (!count) throw new Error('Выберите форму участка.');
    const rows = HEIGHT_ROWS[String(input.height)];
    if (!rows) throw new Error('Выберите высоту 1,5, 2 или 2,5 м.');
    const lengths = parcel?parcel.lengths:input.lengths.slice(0, count).map(toMillimetres);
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
      if(parcel) origin=parcel.v[i];
      const direction = parcel?parcel.v[(i+1)%count].map((n,j)=>(n-origin[j])/lengths[i]):DIRECTIONS[i];
      const length = lengths[i];
      const holes = holesBySide[i];
      const runs = [];
      const sidePosts = new Set();
      const installedSidePosts = new Set();
      let cursor = 0;
      const point = t => [Math.round(origin[0] + direction[0] * t), Math.round(origin[1] + direction[1] * t)];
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
    const area=parcel?.area??(input.shape==='closed'?lengths[0]*lengths[1]/1e6:0);
    const house=area && input.houseSize && ['6x8','8x10','10x12'].includes(input.houseSize)?
      footprint(sides.map(s=>s.origin.map(n=>n/1000)),...input.houseSize.split('x').map(Number)):null;
    return {
      area,house,shape: input.shape, height: Number(input.height), rows, pitchMm: PITCH_MM,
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
    PITCH_MM, PLATE_LENGTH_MM, PLATE_HEIGHT_MM, POST_WIDTH_MM, HEIGHT_ROWS, SHAPES, SIDE_LABELS, calculateProject, contour, fromGeoJSON
  });
})();
