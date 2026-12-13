(() => {
  const q=s=>document.querySelector(s);
  const incoming=DadkBrief.readProject(new URLSearchParams(location.search));
  let state=FenceChat.fresh();
  if(incoming) {
    state.p=incoming.project; state.mode='main';
    try {history.replaceState(null,'','dialog.html');}catch{}
  } else {
    try {const saved=JSON.parse(localStorage.getItem('kz-chat')); if(saved && FenceChat.reply(saved)) state=saved;}catch{}
  }
  function draw(){
    const c=q('canvas'),g=DadkCalculator.calculateProject(state.p);
    c.hidden=!FencePlates.slots(g.sides[state.side]);
    c.height=g.rows*128;
    if(!c.hidden) Surfaces.section(c.getContext('2d'),state.p,g,state.side,state.span,0,0,c.width,c.height);
  }
  function show(result){
    state=result.state;
    try {localStorage.setItem('kz-chat',JSON.stringify(state));} catch {q('#hint').textContent='Сохранение недоступно в этом браузере.';}
    q('#card p').textContent=result.text;
    q('#buttons').replaceChildren();
    for(const row of result.buttons){
      const group=document.createElement('div');
      for(const {label,action} of row) {
        const b=document.createElement('button'); b.textContent=label;
        b.onclick=()=>show(FenceChat.respond(state,action));group.append(b);
      }
      q('#buttons').append(group);
    }
    q('form').hidden=!['start','size'].includes(state.mode);
    q('#plan').href=DadkBrief.projectHref('planner.html',state.p,state.mode==='plates'?{plates:1}:{});
    q('#measure').href=DadkBrief.projectHref('index.html#measure',state.p,{intent:'measure'});
    draw();
  }
  q('form').onsubmit=e=>{e.preventDefault();show(FenceChat.respond(state,q('input').value,true));q('input').value='';};
  window.addEventListener('surfaceload',draw);
  window.addEventListener('DOMContentLoaded',()=>connectProject(q('footer'),()=>state.p));
  show(FenceChat.reply(state));
})();
