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
      const tilt = radians(view === 'top' ? 90 : view === 'facade' ? 0 : 38);
      const cosA = Math.cos(az), sinA = Math.sin(az), cosT = Math.cos(tilt), sinT = Math.sin(tilt);
      const projectPoint = ([x, y, z]) => {
        const depth = z * cosA - x * sinA;
        return [x * cosA + z * sinA, -depth * sinT - y * cosT, depth * cosT - y * sinT];
      };

      const visibleSides = view === 'facade' ? [project.sides[0]] : project.sides;
      const bounds = visibleSides.flatMap(side => [side.origin, [
        side.origin[0] + side.direction[0] * side.lengthMm,
        side.origin[1] + side.direction[1] * side.lengthMm
      ]]);
      const xs = bounds.map(point => point[0] / 1000);
      const zs = bounds.map(point => point[1] / 1000);
      const x0 = Math.min(...xs), x1 = Math.max(...xs);
      const z0 = Math.min(...zs), z1 = Math.max(...zs);
      const span = Math.max(x1 - x0, z1 - z0, 2);
      const margin = Math.max(.75, span * .04);
      const ground = [
        [x0 - margin, 0, z0 - margin], [x1 + margin, 0, z0 - margin],
        [x1 + margin, 0, z1 + margin], [x0 - margin, 0, z1 + margin]
      ];
      const boundPoints = ground.flatMap(([x, _, z]) => [[x, 0, z], [x, options.context && view !== 'facade' ? 5 : project.height + .2, z]]).map(projectPoint);
      const left = Math.min(...boundPoints.map(p => p[0])), right = Math.max(...boundPoints.map(p => p[0]));
      const top = Math.min(...boundPoints.map(p => p[1])), bottom = Math.max(...boundPoints.map(p => p[1]));
      const scale = Math.min((width - 42) / (right - left), (height - 70) / (bottom - top));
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
      function face(vertices, fill, stroke) {
        const points = vertices.map(screenPoint);
        faces.push({ points, fill, stroke, depth: points.reduce((sum, p) => sum + p[2], 0) / points.length });
      }

      function box(x, y, z, w, h, d, colors, stroke) {
        const a = [x, y, z], b = [x + w, y, z], c = [x + w, y, z + d], e = [x, y, z + d];
        const A = [x, y + h, z], B = [x + w, y + h, z], C = [x + w, y + h, z + d], E = [x, y + h, z + d];
        if (cosT > .0001) {
          if (cosA >= 0) face([a, b, B, A], colors[0], stroke);
          else face([c, e, E, C], colors[2], stroke);
          if (sinA < -.0001) face([a, e, E, A], colors[2], stroke);
          if (sinA > .0001) face([b, c, C, B], colors[2], stroke);
        }
        if (sinT > .0001) face([A, B, C, E], colors[3], stroke);
      }

      const pointOnSide = (side, mm, y = 0) => [
        (side.origin[0] + side.direction[0] * mm) / 1000,
        y,
        (side.origin[1] + side.direction[1] * mm) / 1000
      ];

      polygon(ground.map(screenPoint), '#ded8ca');
      if (view === 'facade') {
        line(screenPoint(ground[0]), screenPoint(ground[1]), '#b8ad9a', 1);
      }

      if (options.context && project.shape === 'closed' && x1 >= 8 && z1 >= 8 && view !== 'facade') {
        const homeWidth = Math.min(8, (x1 - x0) * .45);
        const homeDepth = Math.min(7, (z1 - z0) * .38);
        const homeX = (x0 + x1 - homeWidth) / 2;
        const homeZ = z0 + (z1 - z0 - homeDepth) * .69;
        const roofY = 3.05;
        polygon([[homeX + homeWidth * .40, .01, z0], [homeX + homeWidth * .60, .01, z0],
          [homeX + homeWidth * .60, .01, homeZ], [homeX + homeWidth * .40, .01, homeZ]].map(screenPoint), '#cbbcaa');
        box(homeX, 0, homeZ, homeWidth, roofY, homeDepth, ['#eee4d2', '#eee4d2', '#cabda7', '#d7c6b1']);
        const ridge = [homeX + homeWidth / 2, roofY + 1.25, homeZ + homeDepth / 2];
        const corners = [[homeX,roofY,homeZ],[homeX+homeWidth,roofY,homeZ],
          [homeX+homeWidth,roofY,homeZ+homeDepth],[homeX,roofY,homeZ+homeDepth]];
        const roof = ['#785448', '#916858', '#977466', '#624437'];
        for (let i = 0; i < 4; i++) face([corners[i],corners[(i + 1) % 4],ridge], roof[i]);

        for (const [treeX, treeZ] of [[x0 + (x1-x0)*.15,z0 + (z1-z0)*.30],[x1-(x1-x0)*.15,z0+(z1-z0)*.72]]) {
          box(treeX - .06, 0, treeZ - .06, .12, .82, .12, ['#7d6855','#7d6855','#6d5c4c','#93806c']);
          const base = Array.from({length: 8}, (_, i) => [treeX+.7*Math.cos(i*Math.PI/4), 1.1, treeZ+.7*Math.sin(i*Math.PI/4)]);
          for (let i = 0; i < 8; i++) {
            const next = base[(i + 1) % 8];
            face([base[i], next, [treeX,2.45,treeZ]], i % 2 ? '#81846a' : '#71765a');
            face([base[i], next, [treeX,.8,treeZ]], '#63694f');
          }
        }
      }

      const columnPositions = new Set();
      const labels = [];
      const material = palettes[options.model] || palettes.shokolad;
      const moduleWidth = project.pitchMm / 1000;
      for (const side of visibleSides) {
        const horizontal = side.direction[0] !== 0;
        for (const run of side.runs) {
          for (let j = 0; j <= run.wholeSections; j++) {
            columnPositions.add(pointOnSide(side, run.startMm + j * project.pitchMm).join(','));
          }
          columnPositions.add(pointOnSide(side, run.endMm).join(','));
          for (let j = 0; j < run.wholeSections; j++) {
            const a = pointOnSide(side, run.startMm + j * project.pitchMm);
            const b = pointOnSide(side, run.startMm + (j + 1) * project.pitchMm);
            const x = Math.min(a[0], b[0]), z = Math.min(a[2], b[2]);
            for (let row = 0; row < project.rows; row++) {
              box(x + (horizontal ? postHalf : -.055), row * rowHeight + .012, z + (horizontal ? -.055 : postHalf),
                horizontal ? moduleWidth - 2 * postHalf : .11, rowHeight - .016, horizontal ? .11 : moduleWidth - 2 * postHalf,
                material, '#918473');
            }
          }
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
        labels.push([label, side.label + ' · ' + (side.lengthMm / 1000).toLocaleString('ru-RU') + ' м']);
      }

      for (const key of columnPositions) {
        const [x, , z] = key.split(',').map(Number);
        box(x - postHalf, 0, z - postHalf, 2 * postHalf, project.height + .06, 2 * postHalf, ['#a89985','#baa991','#877963','#c8b9a5']);
      }
      faces.sort((a, b) => b.depth - a.depth).forEach(item => polygon(item.points, item.fill, item.stroke));

      const occupied = [];
      ctx.font = '500 12px Jost, system-ui, sans-serif';
      for (const [[x, y], label] of labels) {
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
