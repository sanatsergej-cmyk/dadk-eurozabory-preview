(() => {
  'use strict';
  const images = {};
  const crops = {
    shokolad:[30,136,538,95], peschanik:[56,130,478,101],
    pletenka:[149,112,207,51], arabika:[101,139,249,49]
  };
  // Field photo coordinates in a 600 × 432 viewport. Keep the source photos intact.
  function image(model) {
    if (!images[model]) {
      const img=images[model]=new Image();
      img.onload=()=>window.dispatchEvent(new Event('surfaceload'));
      img.src='assets/field/'+model+'.webp';
    }
    return images[model];
  }
  const samples = new Map();
  function sample(item,img) {
    const tone=item.painted ? item.color||'terra' : 'gray';
    const key=item.model+tone;
    if (!samples.has(key)) {
      const [u,v,a,b]=crops[item.model], sx=img.naturalWidth/600, sy=img.naturalHeight/432;
      const tile=document.createElement('canvas');
      tile.width=512; tile.height=128;
      const c=tile.getContext('2d');
      c.drawImage(img,u*sx,v*sy,a*sx,b*sy,0,0,512,128);
      c.globalCompositeOperation='saturation';
      c.fillStyle='#888'; c.fillRect(0,0,512,128);
      c.globalCompositeOperation='multiply';
      c.fillStyle=({terra:'#e58c65',coal:'#73767b',sand:'#ffe3a9',gray:'#f9f8f6'})[tone];
      c.fillRect(0,0,512,128);
      samples.set(key,tile);
    }
    return samples.get(key);
  }
  function paint(ctx, item, x,y,w,h) {
    const img=image(item.model);
    // A partially decoded image can already have dimensions. Never cache a flat swatch.
    if(!img.complete || !img.naturalWidth) return;
    ctx.save();
    if(item.type==='open') {
      ctx.beginPath();
      ctx.rect(x,y,w,h);
      for(let i=0;i<11;i++) {
        const cx=x+w*(i+.5)/11;
        ctx.moveTo(cx+w*.029,y+h*.44);
        ctx.ellipse(cx,y+h*.44,w*.029,h*.28,0,0,Math.PI*2);
      }
      ctx.clip('evenodd');
    }
    ctx.drawImage(sample(item,img),x,y,w,h);
    ctx.restore();
  }
  function section(ctx,p,g,side,span,x,y,w,h) {
    const rh=h/g.rows;
    for(let r=0;r<g.rows;r++) paint(ctx,FencePlates.plate(p,g,side,span,r),x,y+h-(r+1)*rh,w,rh);
  }
  globalThis.Surfaces={paint,section};
})();

// Manual placement of the facade on a local photograph. Never infer dimensions from it.
function makeFitting(getDraft) {
  const c=document.querySelector('#fit-canvas');
  const ctx=c.getContext('2d');
  const note=document.querySelector('#fit-note');
  let img,points,drag=-1;
  function reset(){
    points=[[.08,.35],[.92,.35],[.92,.74],[.08,.74]];
    draw();
  }
  function draw(){
    if(!img) return;
    const [p,g]=getDraft();
    const w=c.width,h=c.height;
    ctx.drawImage(img,0,0,w,h);
    if(!g) return;
    const side=g.sides[p.road||0];
    const at=(t,top)=> {
      const a=points[top?0:3], b=points[top?1:2];
      return [w*(a[0]+(b[0]-a[0])*t),h*(a[1]+(b[1]-a[1])*t)];
    };
    const strip=(start,end,render)=>{
      const a=at(start/side.lengthMm,true),b=at(end/side.lengthMm,true);
      const d=at(start/side.lengthMm,false);
      ctx.save();
      ctx.transform(b[0]-a[0],b[1]-a[1],d[0]-a[0],d[1]-a[1],a[0],a[1]);
      render();
      ctx.restore();
    };
    let span=0;
    for(const run of side.runs) {
      for(let i=0;i<run.wholeSections;i++){
        const start=run.startMm+i*g.pitchMm;
        // Narrow strips keep the lower edge aligned with both perspective handles.
        for(let j=0;j<16;j++) strip(start+j*g.pitchMm/16,start+(j+1)*g.pitchMm/16,()=>{
          ctx.beginPath();ctx.rect(0,0,1.04,1);ctx.clip();
          Surfaces.section(ctx,p,g,side.index,span+i,-j,0,16,1);
        });
      }
      if(run.wholeSections) for(let i=0;i<=run.wholeSections;i++) {
        const pos=run.startMm+i*g.pitchMm;
        strip(pos-70,pos+70,()=>{ctx.fillStyle='#aaa59b';ctx.fillRect(0,-.025,1,1.025);ctx.fillStyle='#766f66';ctx.fillRect(.82,-.025,.18,1.025);});
      }
      span+=run.sections;
    }
    note.textContent='Совместите четыре точки с краями фасада '+side.label+'. Это эскиз. Проёмы и неполные пролёты оставлены пустыми.';
    if(!side.runs.some(r=>r.wholeSections)) note.textContent='На стороне '+side.label+' нет целых пролётов. Проверьте длину и проёмы.';
    for(const [x,y] of points){
      ctx.beginPath();ctx.arc(x*w,y*h,10*w/(c.clientWidth||500),0,Math.PI*2);ctx.fillStyle='#9b402d';ctx.fill();
      ctx.strokeStyle='white';ctx.lineWidth=2*w/(c.clientWidth||500);ctx.stroke();
    }
  }
  document.querySelector('#fit-file').onchange=async e=>{
    const file=e.target.files[0];
    if(!file) return;
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15*1024*1024){note.textContent='Выберите JPG, PNG или WebP до 15 МБ.';return;}
    const next=new Image();
    next.src=URL.createObjectURL(file);
    try {
      await next.decode();
      img=next;
      const scale=Math.min(1,1600/Math.max(img.width,img.height));
      c.width=Math.round(img.width*scale);c.height=Math.round(img.height*scale);
      c.hidden=document.querySelector('#fit-reset').hidden=false;
      reset();
    } catch {note.textContent='Не удалось прочитать файл.';}
    finally {URL.revokeObjectURL(next.src);}
  };
  const coord=e=>{
    const box=c.getBoundingClientRect();
    return [(e.clientX-box.left)/box.width,(e.clientY-box.top)/box.height].map(v=>Math.min(.99,Math.max(.01,v)));
  };
  c.onpointerdown=e=>{
    const [x,y]=coord(e);
    const dist=points.map(([a,b])=>Math.hypot(x-a,y-b));
    drag=dist.indexOf(Math.min(...dist));c.setPointerCapture(e.pointerId);
  };
  c.onpointermove=e=>{
    if(drag<0)return;
    const prev=points[drag];
    points[drag]=coord(e);
    if(points.some(([x,y],i)=>{
      const [u,v]=points[(i+1)%4], [a,b]=points[(i+2)%4];
      return (u-x)*(b-y)-(v-y)*(a-x)<.002;
    })) points[drag]=prev;
    draw();
  };
  c.onlostpointercapture=()=>{drag=-1;};
  document.querySelector('#fit-reset').onclick=reset;
  return {draw};
}
