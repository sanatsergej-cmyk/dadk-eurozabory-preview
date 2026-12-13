(() => {
  'use strict';
  // Stable catalogue order. One character per plate, five slots per span from ground up.
  const models = Object.freeze({ shokolad: 'Шоколад', peschanik: 'Песчаник', pletenka: 'Плетёнка', arabika: 'Арабика' });
  const ids = Object.keys(models);
  const types = Object.freeze({solid:'Глухая',double:'Двусторонняя',open:'Ажурная'});
  const colors = {terra:'Терракота', sand:'Песочный',coal:'Графит'};
  const alphabet = 'abcdefghijkl';
  function encode(model,type,painted) {
    const c = alphabet[ids.indexOf(model) + 4 * Object.keys(types).indexOf(type)];
    return painted ? c.toUpperCase() : c;
  }
  const slots = side => side.runs.reduce((n, run) => n + run.sections, 0);
  const index = (span, row) => span * 5 + row;
  function plate(p, g, side, span, row) {
    const code = p.layout?.[side]?.[index(span,row)];
    const n = code ? alphabet.indexOf(code.toLowerCase()) : -1;
    if (n >= 0) return {painted:code===code.toUpperCase(),color:p.color,model: ids[n%4], type: Object.keys(types)[Math.floor(n/4)]};
    return {painted:!!p.painted,color:p.color,model: p.model || ids[0], type: row === g.rows-1 && p.top === 'open' ? 'open' : p.fill === 'double' ? 'double' : 'solid'};
  }
  function normalize(p,g) {
    if (!p.layout) return p;
    const layout = g.sides.map(side => {
      let str = '';
      for (let i=0; i<slots(side)*5; i++) {
        const code = p.layout[side.index]?.[i];
        str += code && alphabet.includes(code.toLowerCase()) && i%5 < g.rows && (i%5 === g.rows-1 || alphabet.indexOf(code.toLowerCase())<8) ? code : '-';
      }
      return str.replace(/-+$/,'');
    });
    if (layout.some(Boolean)) p.layout = layout;
    else delete p.layout;
    return p;
  }
  function set(p,g,side,span,row,model,type,scope='one',painted=plate(p,g,side,span,row).painted) {
    if (!ids.includes(model) || !Object.hasOwn(types,type) || (type==='open' && row!==g.rows-1) ||
        !Number.isInteger(row) || row<0 || row>=g.rows || !Number.isInteger(span) || span<0 ||
        !g.sides[side] || span>=slots(g.sides[side])) throw new Error('Проверьте выбранную плиту.');
    p.layout = g.sides.map(s => {
      const codes = (p.layout?.[s.index] || '').padEnd(slots(s)*5, '-').split('');
      if (scope==='all' || s.index===side) {
        for (let i=0; i<slots(s); i++) {
          if (scope==='one' && span!==i) continue;
          if (scope==='all' || scope==='side') {
            for(let r=0;r<g.rows;r++){
              const v = plate(p,g,side,span,r);
              codes[index(i,r)] = encode(v.model,v.type,v.painted);
            }
          } else codes[index(i,row)] = encode(model,type,painted);
        }
      }
      return codes.join('');
    });
    return normalize(p,g);
  }
  function inventory(p,g) {
    const counts = new Map();
    for (const side of g.sides) for(let s=0;s<slots(side);s++) for(let r=0;r<g.rows;r++) {
      const {model,type,painted} = plate(p,g,side.index,s,r);
      const key = encode(model,type,painted);
      if (!counts.has(key)) counts.set(key,{model,type,painted,count:0});
      counts.get(key).count++;
    }
    return [...counts.values()];
  }
  function description(p,g) {
    const lines = [];
    if (p.layout) for (const side of g.sides) {
      let last, start;
      for(let s=0;s<=slots(side);s++){
        const pattern = s===slots(side) ? null : Array.from({length:g.rows},(_,r)=>{
          const {model,type,painted}=plate(p,g,side.index,s,r);
          return models[model]+(painted?' '+(colors[p.color]||colors.terra):'')+(type==='solid'?'':' ('+types[type].toLowerCase()+')');
        }).join(' / ');
        if(pattern!==last){
          if(last) lines.push(side.label+' · '+(start===s ? s : start+'–'+s)+' снизу вверх — '+last);
          last=pattern;
          start=s+1;
        }
      }
    }
    return lines;
  }
  globalThis.FencePlates = Object.freeze({models,types,colors,slots,plate,normalize,set,inventory,description});
})();
