(() => {
  'use strict';

  const tariff = Object.freeze({
    checkedOn: '30.11.2026',
    plates: {
      solid: { price: 790, label: 'Глухие плиты' },
      open: { price: 795, label: 'Ажурный верх' },
      double: { price: 1300, label: 'Двусторонние плиты' }
    },
    posts: { 3: 900, 4: 940, 5: 1140 },
    labor: { 3: 1300, 4: 1500, 5: 1900 },
    // Finished factory product. Keys are model, type and shade, no painting surcharge.
    factory: {},
    materials: 595,
    gates: {
      swingOne: { price: 75000, label: 'Распашные ворота 4×2 м, зашивка с одной стороны' },
      swingBoth: { price: 85000, label: 'Распашные ворота 4×2 м, зашивка с двух сторон' },
      slideOne: { price: 100000, label: 'Откатные ворота 4×2 м, зашивка с одной стороны' },
      slideBoth: { price: 115000, label: 'Откатные ворота 4×2 м, зашивка с двух сторон' }
    },
    wicket: { price: 25000, label: 'Отдельная калитка 1×2 м' }
  });
  const formatter = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
  const rubles = value => formatter.format(value) + ' ₽';

  function unitPrice(item) {
    if(!item.painted) return tariff.plates[item.type].price;
    const value=tariff.factory[item.model]?.[item.type]?.[item.color||'terra'];
    return Number.isFinite(value)&&value>0 ? value : null;
  }
  function calculateEstimate(project, geometry) {
    const rows = [];
    const pending = [];
    const add = (label, quantity, unitPrice, unit = 'шт.', minimum = false) => {
      if (quantity > 0) rows.push({ label, quantity, unitPrice, unit, minimum, amount: quantity * unitPrice });
    };

    const top = project.top === 'open' ? 'open' : 'solid';
    const fill = project.fill === 'double' ? 'double' : 'solid';
    const openPlates = top === 'open' ? geometry.sections : 0;
    if (geometry.sections) {
      if (project.layout || project.painted) {
        for (const item of FencePlates.inventory(project,geometry)) {
          const {model,type,count,painted}=item;
          const label=FencePlates.models[model]+' · '+FencePlates.types[type].toLowerCase()+
            (painted?' · заводской цвет «'+(FencePlates.colors[project.color]||'Терракота')+'»':' · серая');
          const price=unitPrice({...item,color:project.color});
          if(price===null) rows.push({label,quantity:count,unit:'шт.',unitPrice:null,amount:null});
          else add(label,count,price);
        }
        if(project.layout) pending.push('Совместимость выбранных плит и наличие на складе');
      } else {
        add(tariff.plates[fill].label, geometry.plates - openPlates, tariff.plates[fill].price);
        add(tariff.plates.open.label, openPlates, tariff.plates.open.price);
      }
      add('Столбы под ограждение высотой ' + String(geometry.height).replace('.', ',') + ' м',
        geometry.postsBySide, tariff.posts[geometry.rows]);
    }
    if (!project.layout && fill === 'double') pending.push('Наличие двусторонней плиты выбранной фактуры');
    if (geometry.reserveSections) pending.push('Раскладка неполных отрезков и монтаж после замера');
    if (geometry.shape !== 'line' && geometry.sections) pending.push('Угловые опоры и окончательная комплектация');

    if (project.installation && geometry.wholeSections) {
      add('Монтаж целых пролётов', geometry.wholeSections, tariff.labor[geometry.rows], 'прол.', true);
      add('Расходные материалы для опор целых пролётов', geometry.installedPostsBySide, tariff.materials);
      if (project.ground !== 'Обычный') pending.push('Монтаж с учётом грунта и рельефа');
      if (project.access === 'Нужен перенос от машины') pending.push('Ручной перенос изделий');
    }
    if (project.delivery && geometry.sections) {
      if (Number.isInteger(project.deliveryPrice) && project.deliveryPrice > 0 && project.deliveryPrice <= 1000000) {
        add('Доставка ограждения · введённая сумма', 1, project.deliveryPrice, 'усл.');
      } else {
        pending.push('Доставка бетонного ограждения по адресу');
      }
    }
    for (const side of geometry.sides) {
      for (const hole of side.openings) {
        if (hole.type === 'gate') {
          const preset = Object.hasOwn(tariff.gates, project.gatePreset) ? tariff.gates[project.gatePreset] : null;
          if (preset && hole.width === 4000) add(preset.label + ' под ключ', 1, preset.price);
          else pending.push('Ворота и их опоры · сторона ' + side.label);
        } else if (project.wicketPreset === 'standard' && hole.width === 1000) {
          add(tariff.wicket.label + ' под ключ', 1, tariff.wicket.price, 'шт.', true);
        } else {
          pending.push('Калитка и её опоры · сторона ' + side.label);
        }
      }
    }
    const unpriced=rows.filter(r=>r.amount===null).reduce((n,r)=>n+r.quantity,0);
    let grayTotal=null;
    if(unpriced) {
      pending.unshift('Цена готовых цветных плит с завода · '+unpriced+' шт.');
      const gray={...project, painted:false,layout:project.layout?.map(s=>s.toLowerCase())};
      grayTotal=calculateEstimate(gray,geometry).total;
    }
    return {
      unpriced,grayTotal,
      rows,
      pending,
      total: rows.reduce((sum, row) => sum + row.amount, 0),
      minimum: rows.some(row => row.minimum)
    };
  }

  function describeEstimate(estimate) {
    return [
      'Тестовая смета.',
      ...estimate.rows.map(row => row.label + ': ' + row.quantity + ' ' + row.unit +
        (row.unitPrice===null?' · по запросу':' × ' + rubles(row.unitPrice) + ' = ' + (row.minimum ? 'от ' : '') + rubles(row.amount))),
      ...(estimate.rows.length ? [
        (estimate.pending.length ? 'Известная часть сметы: ' : 'Учтённые позиции: ') +
          (estimate.minimum ? 'от ' : '') + rubles(estimate.total) + '.'
      ] : []),
      ...(estimate.unpriced?['Та же комплектация из серых плит — '+(estimate.minimum?'от ':'')+rubles(estimate.grayTotal)]:[]),
      ...estimate.pending.map(item => 'Уточнить: ' + item + '.')
    ];
  }

  globalThis.DadkPricing = Object.freeze({ tariff, unitPrice, rubles, calculateEstimate, describeEstimate });
})();
