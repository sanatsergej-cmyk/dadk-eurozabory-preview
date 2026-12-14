(() => {
  'use strict';

  const palettes = {
    shokolad: ['#b4a79a', '#c1b3a5', '#a99a8d', '#c7b8a8'],
    peschanik: ['#a99476', '#b6a184', '#9d896c', '#bfaa8d'],
    pletenka: ['#a89a8b', '#b4a798', '#9b8d7d', '#baab9b'],
    arabika: ['#c0bcb1', '#c9c5ba', '#b7b2a7', '#d1cdc1']
  };
  const postHalf = DadkCalculator.POST_WIDTH_MM / 2000;
  const rowHeight = DadkCalculator.PLATE_HEIGHT_MM / 1000;
  const radians = value => value * Math.PI / 180;

  function makeScene(canvas) {
    const ctx = canvas.getContext('2d');
    let project;
    let options;
    let view = 'orbit';
    let angle = -30;
    let drag;

    const draw = () => {
      if (!ctx) return;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (!width || !height) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      if (!project) return;

      const az = radians(view === 'orbit' ? angle : 0);
      const tilt = radians(view === 'top' ? 90 : view === 'facade' ? 0 : project.sides.length === 1 ? 24 : 38);
      const cosA = Math.cos(az), sinA = Math.sin(az), cosT = Math.cos(tilt), sinT = Math.sin(tilt);
      const projectPoint = ([x, y, z]) => {
        const depth = z * cosA - x * sinA;
        return [x * cosA + z * sinA, -depth * sinT - y * cosT, depth * cosT - y * sinT];
      };

      const front=project.sides[options.draft.road||0]||project.sides[0];
      const visibleSides = view === 'facade' ? [{...front,origin:[0,0],direction:[1,0]}] : project.sides;
      const bounds = visibleSides.flatMap(side => [side.origin, [
        side.origin[0] + side.direction[0] * side.lengthMm,
        side.origin[1] + side.direction[1] * side.lengthMm
      ]]);
      const xs = bounds.map(point => point[0] / 1000);
      const zs = bounds.map(point => point[1] / 1000);
      const x0 = Math.min(...xs), x1 = Math.max(...xs);
      const z0 = Math.min(...zs), z1 = Math.max(...zs);
      const span = Math.max(x1 - x0, z1 - z0, 2);
      const margin = Math.max(project.area && view!=='facade'?3.2:.75, span * .04);
      const ground = [
        [x0 - margin, 0, z0 - margin], [x1 + margin, 0, z0 - margin],
        [x1 + margin, 0, z1 + margin], [x0 - margin, 0, z1 + margin]
      ];
      const boundPoints = ground.flatMap(([x, _, z]) => [[x, 0, z], [x, options.context && view !== 'facade' ? 5 : project.height + .2, z]]).map(projectPoint);
      const left = Math.min(...boundPoints.map(p => p[0])), right = Math.max(...boundPoints.map(p => p[0]));
      const top = Math.min(...boundPoints.map(p => p[1])), bottom = Math.max(...boundPoints.map(p => p[1]));
      const scale = Math.min((width - (width<500?12:42)) / (right - left), (height - 70) / (bottom - top));
      const screenPoint = point => {
        const [x, y, depth] = projectPoint(point);
        return [width / 2 + (x - (left + right) / 2) * scale, height / 2 + (y - (top + bottom) / 2) * scale, depth];
      };

      function polygon(points, fill, stroke) {
        ctx.beginPath();
        points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        if (stroke) {
          ctx.strokeStyle = stroke;
          ctx.lineWidth = .6;
          ctx.stroke();
        }
      }

      function line(a, b, color, thickness, dash = []) {
        ctx.beginPath();
        ctx.setLineDash(dash);
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.strokeStyle = color;
        ctx.lineWidth = thickness;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      const faces = [];
      function face(vertices, fill, stroke, texture) {
        const points = vertices.map(screenPoint);
        faces.push({ points, fill, stroke, texture, depth: points.reduce((sum, p) => sum + p[2], 0) / points.length });
      }

      function box(x, y, z, w, h, d, colors, stroke, texture) {
        const a = [x, y, z], b = [x + w, y, z], c = [x + w, y, z + d], e = [x, y, z + d];
        const A = [x, y + h, z], B = [x + w, y + h, z], C = [x + w, y + h, z + d], E = [x, y + h, z + d];
        if (cosT > .0001) {
          if (cosA >= 0) face([a, b, B, A], colors[0], stroke, w > .2 ? texture : null);
          else face([c, e, E, C], colors[2], stroke, w > .2 ? texture : null);
          if (sinA < -.0001) face([a, e, E, A], colors[2], stroke, d > .2 ? texture : null);
          if (sinA > .0001) face([b, c, C, B], colors[2], stroke, d > .2 ? texture : null);
        }
        if (sinT > .0001) face([A, B, C, E], colors[3], stroke);
      }

      const pointOnSide = (side, mm, y = 0) => [
        (side.origin[0] + side.direction[0] * mm) / 1000,
        y,
        (side.origin[1] + side.direction[1] * mm) / 1000
      ];

      if(project.area && view!=='facade'){
        const [dx,dz]=front.direction;
        const sign=Math.sign(project.area);
        const edge=pointOnSide(front,0), end=pointOnSide(front,front.lengthMm);
        const move=([x,y,z],k)=>[x+k*dz*sign,y,z-k*dx*sign];
        polygon([edge,end,move(end,2.7),move(edge,2.7)].map(screenPoint),'#aaa79f');
        line(screenPoint(move(edge,1.35)),screenPoint(move(end,1.35)),'#f7f1db',1.4,[9,7]);
        polygon(project.sides.map(s=>screenPoint(pointOnSide(s,0))),'#d4d5b9','#8b8c72');
      } else polygon(ground.map(screenPoint), '#ded8ca');
      if (view === 'facade') {
        line(screenPoint(ground[0]), screenPoint(ground[1]), '#b8ad9a', 1);
      }

      if (options.context && project.house && view !== 'facade') {
        const {x:homeX,y:homeZ,w:homeWidth,h:homeDepth}=project.house;
        const roofY = 3.05;
        box(homeX, 0, homeZ, homeWidth, roofY, homeDepth, ['#eee4d2', '#eee4d2', '#cabda7', '#d7c6b1']);
        const ridge = [homeX + homeWidth / 2, roofY + 1.25, homeZ + homeDepth / 2];
        const corners = [[homeX,roofY,homeZ],[homeX+homeWidth,roofY,homeZ],
          [homeX+homeWidth,roofY,homeZ+homeDepth],[homeX,roofY,homeZ+homeDepth]];
        const roof = ['#785448', '#916858', '#977466', '#624437'];
        for (let i = 0; i < 4; i++) face([corners[i],corners[(i + 1) % 4],ridge], roof[i]);

      }

      const columnPositions = new Set();
      const labels = [];

      const moduleWidth = project.pitchMm / 1000;
      for (const side of visibleSides) {

        let span=0;
        for (const run of side.runs) {
          for (let j = 0; j <= run.wholeSections; j++) {
            columnPositions.add(pointOnSide(side, run.startMm + j * project.pitchMm).join(','));
          }
          columnPositions.add(pointOnSide(side, run.endMm).join(','));
          for (let j = 0; j < run.wholeSections; j++) {
            const a = pointOnSide(side, run.startMm + j * project.pitchMm);


            for (let row = 0; row < project.rows; row++) {
              const item=FencePlates.plate(options.draft,project,side.index,span+j,row);
              const [dx,dz]=side.direction;
              const at=(t,o,h)=>[a[0]+t*dx-o*dz,h,a[2]+t*dz+o*dx];
              const y=row*rowHeight+.012, high=y+rowHeight-.016;
              const l=postHalf, r=moduleWidth-postHalf;
              const offset=(dx*cosA+dz*sinA>=0?-.055:.055);
              const material=palettes[item.model][0];
              if(cosT>.0001) face([at(l,offset,y),at(r,offset,y),at(r,offset,high),at(l,offset,high)],material,'#918473',item);
              if(sinT>.0001) face([at(l,-.055,high),at(r,-.055,high),at(r,.055,high),at(l,.055,high)],material,'#918473');
            }
          }
          span+=run.sections;
          if (run.remainderMm) {
            line(screenPoint(pointOnSide(side, run.endMm - run.remainderMm, .025)),
              screenPoint(pointOnSide(side, run.endMm, .025)), '#a36a39', 3, [4, 4]);
          }
        }
        for (const hole of side.openings) {
          line(screenPoint(pointOnSide(side, hole.start, .025)),
            screenPoint(pointOnSide(side, hole.start + hole.width, .025)), '#84283b', 3, [5, 4]);
        }
        const label = screenPoint(pointOnSide(side, side.lengthMm / 2));
        labels.push([label, (project.area&&front.index===side.index?'Дорога · ':'')+side.label + ' · ' + (side.lengthMm / 1000).toLocaleString('ru-RU') + ' м']);
      }

      for (const key of columnPositions) {
        const [x, , z] = key.split(',').map(Number);
        box(x - postHalf, 0, z - postHalf, 2 * postHalf, project.height + .06, 2 * postHalf, ['#a89985','#baa991','#877963','#c8b9a5']);
      }
      faces.sort((a, b) => b.depth - a.depth).forEach(({points,fill,stroke,texture}) => {
        if (!texture || texture.type!=='open') polygon(points,fill,stroke);
        if (texture) {
          const [a,b,c,d]=points;
          ctx.save();
          ctx.transform(c[0]-d[0],c[1]-d[1],a[0]-d[0],a[1]-d[1],d[0],d[1]);
          Surfaces.paint(ctx,texture,0,0,1,1);
          ctx.restore();
        }
      });

      const occupied = [];
      ctx.font = '500 14px Jost, system-ui, sans-serif';
      for (const [[x, y], fullLabel] of labels) {
        const label=width<500 && labels.length>2 ? fullLabel.replace('Дорога · ','').split(' · ')[0] : fullLabel;
        const tagWidth = ctx.measureText(label).width + 14;
        const leftEdge = Math.max(4, Math.min(width - tagWidth - 4, x - tagWidth / 2));
        let tagY = Math.min(height - 23, y + 11);
        if (occupied.some(([lx, ly]) => Math.abs(lx-leftEdge) < tagWidth && Math.abs(ly-tagY) < 21)) tagY += 22;
        if (tagY > height - 23) continue;
        occupied.push([leftEdge,tagY]);
        ctx.fillStyle = '#f7f4ed';
        ctx.fillRect(leftEdge, tagY, tagWidth, 19);
        ctx.fillStyle = '#3e352e';
        ctx.fillText(label, leftEdge + 7, tagY + 13);
      }
    };

    window.addEventListener('surfaceload',draw);
    function setView(value) {
      view = value;
      canvas.dataset.orbit = String(view === 'orbit');
      draw();
    }

    function rotate(degrees) {
      angle = (angle + degrees) % 360;
      setView('orbit');
    }

    canvas.addEventListener('pointerdown', event => {
      if (view !== 'orbit' || event.button !== 0) return;
      drag = { x: event.clientX, id: event.pointerId };
      canvas.setPointerCapture(event.pointerId);
      canvas.classList.add('dragging');
    });
    canvas.addEventListener('pointermove', event => {
      if (!drag || drag.id !== event.pointerId) return;
      rotate((event.clientX - drag.x) * .6);
      drag.x = event.clientX;
    });
    canvas.addEventListener('lostpointercapture', () => {
      drag = null;
      canvas.classList.remove('dragging');
    });
    canvas.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      rotate(event.key === 'ArrowLeft' ? -15 : 15);
      canvas.dispatchEvent(new Event('sceneorbit'));
    });
    new ResizeObserver(draw).observe(canvas);

    return {
      update(nextProject, nextOptions) {
        project = nextProject;
        options = nextOptions;
        draw();
      },
      setView,
      rotate
    };
  }

  globalThis.makeDadkPlotScene = makeScene;
})();
