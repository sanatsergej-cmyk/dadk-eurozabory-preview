(() => {
  'use strict';
  const {plate, types, models, set, normalize, slots, colors} = FencePlates;
  const {calculateProject} = DadkCalculator;
  const {calculateEstimate,rubles} = DadkPricing;
  const fresh=()=>({p:{shape:'line',lengths:[20.4],height:2,model:'shokolad',top:'solid',fill:'solid',openings:[],installation:true,delivery:true,color:'terra'},side:0,span:0,row:0,mode:'start'});
  const B=(label,action)=>({label,action});
  function reply(previous,action='resume',length=false) {
    let state=structuredClone(previous||fresh());
    if(action==='new') state=fresh();
    let {p}=state, note='';
    let g=calculateProject(p);
    if(length){
      const value=Number(String(action).replace(',','.').replace(/\s*м$/i,''));
      if(!Number.isFinite(value)||value<.1||value>200) note='Введите длину от 0,1 до 200 м.';
      else {
        const clone=structuredClone(p);
        clone.lengths[state.side]=value;
        if(clone.shape==='closed') clone.lengths[(state.side+2)%4]=value;
        try {g=calculateProject(clone);state.p=p=normalize(clone,g);state.mode='main';}
        catch(error){note=error.message;}
      }
    } else if(['main','size','plates','start','cost','finish'].includes(action)) state.mode=action;
    else if(action==='install') p.installation=!p.installation;
    else if(action==='side'){state.side=(state.side+1)%g.sides.length;state.span=0;}
    else if(action==='next'||action==='prev') state.span+=action==='next'?1:-1;
    else if(action.startsWith('height:')){
      p.height=Number(action.slice(7));g=calculateProject(p);normalize(p,g);
    } else if(action.startsWith('row:')) state.row=Number(action.slice(4));
    else if(action.startsWith('finish:')) {
      p.painted=action!=='finish:gray';
      if(p.painted) p.color=action.slice(7);
      if(p.layout) p.layout=p.layout.map(v=>p.painted?v.toUpperCase():v.toLowerCase());
      state.mode='main';
    }
    const side=g.sides[state.side];
    const count=slots(side);
    state.span=Math.max(0,Math.min(count-1,state.span));
    state.row=Math.min(g.rows-1,state.row);
    const {span,row}=state;
    if(!length && count && /^(model:|type:|paint$|repeat$|copy$)/.test(action)) {
      const item=plate(p,g,state.side,span,row);
      if(action.startsWith('model:')) item.model=action.slice(6);
      if(action.startsWith('type:')) item.type=action.slice(5);
      if(action==='paint') item.painted=!item.painted;
      const scope=action==='repeat'?'all':action==='copy'?'side':'one';
      set(p,g,state.side,span,row,item.model,item.type,scope,item.painted);
      if(scope!=='one')note=scope==='all'?'Повторили секцию на всех сторонах.':'Скопировали секцию на сторону '+side.label+'.';
    }
    const e=calculateEstimate(p,g);
    const total=(e.minimum?'от ':'')+rubles(e.total);
    const text=[g.sides.map(s=>s.label+' · '+DadkBrief.meters(s.lengthMm)).join('  /  ')+'   ×   '+g.height+' м',
      g.sections+' секц. · '+g.plates+' плит · '+g.postsBySide+' опор',
      e.unpriced?'Цветные плиты с завода · '+e.unpriced+' шт. по запросу. В сером бетоне '+(e.minimum?'от ':'')+rubles(e.grayTotal):(p.installation?'С монтажом':'Комплект')+' · '+total+' (предварительно)'];
    if(e.pending.length) text.push('Отдельно уточним расходы по смете.');

    const buttons=[];
    const heights=[1.5,2,2.5].map(h=>B((p.height===h?'✓ ':'')+h+' м','height:'+h));
    const back=[B('К проекту','main')];
    if(state.mode==='start'){
      text.unshift('Начнём с примера. Задайте длину забора в метрах.');
      buttons.push([B('10,2 м','len:10.2'),B('20,4 м','len:20.4'),B('40,8 м','len:40.8')]);
    } else if(state.mode==='size'){
      text.push('Напишите длину стороны '+side.label+' в метрах. Например, 12,24.');
      if(g.sides.length>1) buttons.push([B('Другая сторона','side')]);
      buttons.push(heights,back);
    } else if(state.mode==='plates'){
      text.push('Сторона '+side.label+(count?' · секция '+(span+1)+' из '+count:' · нет секций'));
      if(count) {
        const rows=Array.from({length:g.rows},(_,i)=>g.rows-i-1);
        for(const r of rows) {
          const item=plate(p,g,state.side,span,r);
          text.push((r===row?'▸ ':'')+(r+1)+'. '+models[item.model]+' · '+types[item.type].toLowerCase()+' · '+(item.painted?colors[p.color||'terra']:'серая'));
        }
        buttons.push(rows.map(r=>B((r===row?'✓ ':'')+(r+1),'row:'+r)));
        const opts=Object.entries(models).map(([key,label])=>B(label,'model:'+key));
        buttons.push(opts.slice(0,2),opts.slice(2));
        buttons.push([B('Глухая','type:solid'),B('Две стороны','type:double'),...(row===g.rows-1?[B('Ажур','type:open')]:[])]);
        buttons.push([B(plate(p,g,state.side,span,row).painted?'Вернуть серую':'Выбрать цветную','paint')]);
        buttons.push([B('Повтор на сторону','copy'),B('На весь забор','repeat')]);
      }
      const nav=[];
      if(span>0)nav.push(B('← Секция','prev'));
      if(g.sides.length>1)nav.push(B('Сторона →','side'));
      if(span<count-1)nav.push(B('Секция →','next'));
      if(nav.length)buttons.push(nav);
      buttons.push(back);
    } else if(state.mode==='finish'){
      text.push('Серый бетон или готовые цветные плиты с завода. Оттенки для примера.');
      buttons.push([B('Серый бетон','finish:gray')],...Object.entries(colors).map(([key,name])=>[B(name,'finish:'+key)]),back);
    } else if(state.mode==='cost') {
      text.push(...DadkPricing.describeEstimate(e));
      buttons.push(back);
    } else {
      buttons.push([...(p.shape==='parcel'?[]:[B('Длина','size')]),B('По плитам','plates')],heights,[B('Отделка','finish'),B(p.installation?'Убрать монтаж':'Нужен монтаж','install')],[B('Смета','cost'),B('Новый проект','new')]);
    }
    if(note)text.push(note);
    return {state,text:text.join('\n'),buttons};
  }
  function respond(state,value,isText=false) {
    if(isText) {
      if(!['size','start'].includes(state.mode)) return reply(state,'main');
      return reply(state,value,true);
    }
    const current=reply(state);
    if(!current.buttons.flat().some(b=>b.action===value)) return current;
    return value.startsWith('len:')?reply(state,value.slice(4),true):reply(state,value);
  }
  globalThis.FenceChat={fresh,reply,respond};
})();
