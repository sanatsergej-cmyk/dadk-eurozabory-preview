(() => {
  // Set the public HTTPS connector URL after configuring the customer bots.
  const endpoint='';
  const enabled=[];
  window.connectProject=(target,getProject)=>{
    if(!endpoint)return;
    for(const provider of enabled) {
      const name=provider==='telegram'?'Telegram':'MAX';
      const button=document.createElement('button');
      button.type='button'; button.className='text-link';button.textContent='Сохранить в '+name;
      button.onclick=async()=>{
        const project=getProject();
        if(!project) return;
        button.disabled=true;
        try {
          const res=await fetch(endpoint+'/transfer/'+provider,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...project,town:''})});
          const url=new URL((await res.json()).url);
          if(!res.ok || url.origin!==(provider==='telegram'?'https://t.me':'https://max.ru'))throw Error();
          location.href=url.href;
        } catch { button.textContent='Повторить переход в '+name; }
        finally {button.disabled=false;}
      };
      target.append(button);
    }
  };
})();
