// The map image stays in memory. Only metre offsets enter the estimate.
function setupTrace(applyPoints) {
  const q=selector=>document.querySelector(selector);
  const c=q('#map-canvas'),ctx=c.getContext('2d');
  const note=q('#map-note');
  let img,points=[];
  function draw(){
    ctx.drawImage(img,0,0,c.width,c.height);
    const ratio=c.width/(c.clientWidth||320);
    ctx.lineWidth=2.5*ratio;
    ctx.strokeStyle='#9b402d';ctx.fillStyle='rgba(255,225,173,.43)';
    ctx.beginPath();
    for(const [x,y] of points)ctx.lineTo(x,y);
    if(points.length>2){ctx.closePath();ctx.fill();}
    ctx.stroke();
    ctx.font='bold '+(12*ratio)+'px sans-serif';
    ctx.textBaseline='middle';ctx.textAlign='center';
    points.forEach(([x,y],i)=>{
      ctx.beginPath();ctx.arc(x,y,10*ratio,0,2*Math.PI);
      ctx.fillStyle='#9b402d';ctx.fill();ctx.strokeStyle='white';ctx.lineWidth=ratio;ctx.stroke();
      ctx.fillStyle='white';ctx.fillText(String(i+1),x,y);
    });
    note.textContent=points.length+' из 16 точек. '+(points.length<3?'Отметьте минимум три угла.':'Контур замкнётся автоматически.');
    q('#map-use').disabled=points.length<3;
    q('#map-undo').disabled=!points.length;
  }
  q('#map-file').onchange=async e=>{
    const file=e.target.files[0];
    if(!file)return;
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>15*1024*1024){note.textContent='Нужен PNG, JPG или WebP до 15 МБ.';return;}
    const candidate=new Image();
    candidate.src=URL.createObjectURL(file);
    try{
      await candidate.decode();
      img=candidate;
      const scale=Math.min(1,1800/Math.max(img.width,img.height));
      c.width=Math.round(scale*img.width);c.height=Math.round(scale*img.height);
      q('#trace-tools').hidden=false;
      points=[];draw();
    }catch{note.textContent='Не удалось прочитать изображение.';}
    finally{URL.revokeObjectURL(candidate.src);e.target.value='';}
  };
  c.onclick=e=>{
    if(!img||points.length>=16)return;
    const box=c.getBoundingClientRect();
    points.push([(e.clientX-box.left)*c.width/box.width,(e.clientY-box.top)*c.height/box.height]);
    draw();
  };
  q('#map-undo').onclick=()=>{points.pop();draw();};
  q('#map-use').onclick=()=>{
    const length=Number(q('#map-scale').value.replace(',','.'));
    if(!Number.isFinite(length)||length<.1||length>200){note.textContent='Укажите длину стороны 1–2 от 0,1 до 200 метров.';return;}
    const [[x,y],[u,v]]=points;
    const dx=u-x,dy=v-y,den=dx*dx+dy*dy;
    if(den<25){note.textContent='Точки 1 и 2 слишком близки. Увеличьте план.';return;}
    const p=points.map(([a,b])=>[+(((a-x)*dx+(b-y)*dy)*length/den).toFixed(3),+(((a-x)*dy-(b-y)*dx)*length/den).toFixed(3)]);
    try{
      const contour=DadkCalculator.contour(p);
      if(contour.lengths.some(v=>v<100||v>200000))throw Error('Длина каждой стороны должна быть от 0,1 до 200 м.');
      applyPoints(p);
      note.textContent='Эскиз построен по вашему плану. Размеры ориентировочные.';
    }catch(err){note.textContent=err.message;}
  };
}
