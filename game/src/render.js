// Canvas rendering for Gloaming Maze. The whole maze is drawn every frame
// in three passes — stone floor and hedge walls, the things worth finding,
// then a sheet of dusk with a lantern hole cut around the player — so the
// map visibly fills in as explored cells stay faintly lit behind you.
(function (global) {
  'use strict';
  const GM = global.GM;

  const PALETTE = {
    floorA: '#2a2350',
    floorB: '#251e47',
    floorSeen: '#332a63',
    wall: '#171233',
    wallTop: '#4a3d8f',
    hedge: '#1f6f5c',
    hedgeLight: '#39c2a5',
    amber: '#ffb648',
    amberHot: '#ffd98a',
    parchment: '#f3e9d2',
    rose: '#e56b8c',
    brass: '#c98a2d',
    dusk: 'rgba(10,7,28,0.93)',
    duskSeen: 'rgba(10,7,28,0.55)',
  };

  // Fit the maze into the canvas with a margin, cells always square.
  function layout(canvas, level) {
    const margin = 26;
    const cell = Math.min(
      (canvas.width - margin * 2) / level.cols,
      (canvas.height - margin * 2) / level.rows
    );
    return {
      cell,
      ox: (canvas.width - cell * level.cols) / 2,
      oy: (canvas.height - cell * level.rows) / 2,
    };
  }

  function centre(view, x, y) {
    return { px: view.ox + (x + 0.5) * view.cell, py: view.oy + (y + 0.5) * view.cell };
  }

  // Deterministic speckle per cell, so the stonework does not shimmer
  // between frames: a hash of the coordinates picks the dots.
  function speckle(ctx, view, cell) {
    let h = (cell.x * 73856093) ^ (cell.y * 19349663);
    ctx.fillStyle = 'rgba(243,233,210,0.07)';
    for (let i = 0; i < 3; i++) {
      h = (h * 1103515245 + 12345) & 0x7fffffff;
      const dx = (h % 70) / 100 + 0.15;
      h = (h * 1103515245 + 12345) & 0x7fffffff;
      const dy = (h % 70) / 100 + 0.15;
      ctx.beginPath();
      ctx.arc(view.ox + (cell.x + dx) * view.cell, view.oy + (cell.y + dy) * view.cell,
        Math.max(1.2, view.cell * 0.035), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawFloor(ctx, view, level) {
    for (const cell of level.cells) {
      const seen = level.explored.has(cell.x + ',' + cell.y);
      ctx.fillStyle = seen ? PALETTE.floorSeen
        : (cell.x + cell.y) % 2 === 0 ? PALETTE.floorA : PALETTE.floorB;
      ctx.fillRect(view.ox + cell.x * view.cell, view.oy + cell.y * view.cell,
        view.cell + 1, view.cell + 1);
      speckle(ctx, view, cell);
    }
  }

  // Walls are drawn as thick hedge blocks with a lit top edge, so a dead
  // end reads at a glance and open passages stay obvious.
  function drawWalls(ctx, view, level) {
    const thick = Math.max(4, view.cell * 0.22);
    ctx.lineCap = 'round';
    for (const cell of level.cells) {
      const x0 = view.ox + cell.x * view.cell;
      const y0 = view.oy + cell.y * view.cell;
      const x1 = x0 + view.cell;
      const y1 = y0 + view.cell;
      const segments = [];
      if (cell.walls.n) segments.push([x0, y0, x1, y0]);
      if (cell.walls.w) segments.push([x0, y0, x0, y1]);
      if (cell.y === level.rows - 1 && cell.walls.s) segments.push([x0, y1, x1, y1]);
      if (cell.x === level.cols - 1 && cell.walls.e) segments.push([x1, y0, x1, y1]);
      for (const [ax, ay, bx, by] of segments) {
        ctx.strokeStyle = PALETTE.wall;
        ctx.lineWidth = thick + 3;
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
        ctx.strokeStyle = PALETTE.hedge;
        ctx.lineWidth = thick;
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
        ctx.strokeStyle = PALETTE.hedgeLight;
        ctx.lineWidth = Math.max(1.5, thick * 0.32);
        ctx.beginPath(); ctx.moveTo(ax, ay - thick * 0.18); ctx.lineTo(bx, by - thick * 0.18); ctx.stroke();
      }
    }
  }

  function drawGate(ctx, view, level, now) {
    const { px, py } = centre(view, level.exit.x, level.exit.y);
    const r = view.cell * 0.42;
    const pulse = 0.75 + 0.25 * Math.sin(now / 380);
    const glow = ctx.createRadialGradient(px, py, 2, px, py, r * 2.4);
    glow.addColorStop(0, 'rgba(255,217,138,' + (0.85 * pulse) + ')');
    glow.addColorStop(1, 'rgba(255,182,72,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(px, py, r * 2.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = PALETTE.amberHot;
    ctx.lineWidth = Math.max(2.5, view.cell * 0.09);
    ctx.beginPath();
    ctx.arc(px, py + r * 0.55, r * 0.8, Math.PI, 0);
    ctx.moveTo(px - r * 0.8, py + r * 0.55); ctx.lineTo(px - r * 0.8, py + r);
    ctx.moveTo(px + r * 0.8, py + r * 0.55); ctx.lineTo(px + r * 0.8, py + r);
    ctx.stroke();
    ctx.fillStyle = PALETTE.parchment;
    ctx.font = 'bold ' + Math.max(11, view.cell * 0.34) + 'px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('EXIT', px, py - r * 0.55);
  }

  function drawDoor(ctx, view, door) {
    if (door.open) return;
    const a = centre(view, door.a.x, door.a.y);
    const b = centre(view, door.b.x, door.b.y);
    const mx = (a.px + b.px) / 2;
    const my = (a.py + b.py) / 2;
    const vertical = door.a.x !== door.b.x;
    const len = view.cell * 0.92;
    const thick = Math.max(5, view.cell * 0.2);
    ctx.fillStyle = PALETTE.brass;
    if (vertical) ctx.fillRect(mx - thick / 2, my - len / 2, thick, len);
    else ctx.fillRect(mx - len / 2, my - thick / 2, len, thick);
    ctx.fillStyle = '#5d3c0d';
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.arc(vertical ? mx : mx + i * len * 0.3, vertical ? my + i * len * 0.3 : my,
        Math.max(1.6, view.cell * 0.05), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = PALETTE.amberHot;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(mx, my, Math.max(4, view.cell * 0.14), 0, Math.PI * 2); ctx.stroke();
  }

  function drawKey(ctx, view, key, now) {
    if (key.taken) return;
    const { px, py } = centre(view, key.cell.x, key.cell.y);
    const bob = Math.sin(now / 420 + key.cell.x) * view.cell * 0.05;
    const r = view.cell * 0.17;
    ctx.strokeStyle = PALETTE.amberHot;
    ctx.lineWidth = Math.max(2.5, view.cell * 0.08);
    ctx.beginPath(); ctx.arc(px - r * 0.7, py + bob, r, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(px - r * 0.1, py + bob); ctx.lineTo(px + r * 1.5, py + bob);
    ctx.moveTo(px + r * 1.1, py + bob); ctx.lineTo(px + r * 1.1, py + bob + r * 0.8);
    ctx.moveTo(px + r * 1.5, py + bob); ctx.lineTo(px + r * 1.5, py + bob + r * 0.65);
    ctx.stroke();
  }

  function drawGem(ctx, view, gem, now) {
    if (gem.taken) return;
    const { px, py } = centre(view, gem.cell.x, gem.cell.y);
    const r = view.cell * (0.16 + 0.03 * Math.sin(now / 300 + gem.cell.y * 2));
    ctx.fillStyle = PALETTE.rose;
    ctx.beginPath();
    ctx.moveTo(px, py - r * 1.4);
    ctx.lineTo(px + r, py);
    ctx.lineTo(px, py + r * 1.4);
    ctx.lineTo(px - r, py);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.arc(px - r * 0.3, py - r * 0.45, r * 0.28, 0, Math.PI * 2); ctx.fill();
  }

  function drawCrumbs(ctx, view, level) {
    ctx.fillStyle = PALETTE.parchment;
    for (const key of level.crumbs) {
      const [x, y] = key.split(',').map(Number);
      const { px, py } = centre(view, x, y);
      for (const [dx, dy] of [[-0.14, 0.1], [0.05, -0.08], [0.16, 0.14]]) {
        ctx.beginPath();
        ctx.arc(px + dx * view.cell, py + dy * view.cell,
          Math.max(1.8, view.cell * 0.055), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // The keeper: a hooded figure carrying the lantern that lights the game.
  function drawPlayer(ctx, view, run, now) {
    const px = view.ox + run.player.x * view.cell;
    const py = view.oy + run.player.y * view.cell;
    const r = view.cell * 0.3;
    const bob = Math.abs(Math.sin(run.player.walk * 9)) * view.cell * 0.045;
    const sway = Math.sin(now / 500) * view.cell * 0.03;
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(px, py + r * 0.95, r * 0.85, r * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
    // Cloak.
    ctx.fillStyle = '#7a3b5e';
    ctx.beginPath();
    ctx.moveTo(px, py - r * 1.15 - bob);
    ctx.quadraticCurveTo(px + r * 1.05, py - r * 0.2, px + r * 0.8, py + r * 0.95);
    ctx.quadraticCurveTo(px, py + r * 0.7, px - r * 0.8, py + r * 0.95);
    ctx.quadraticCurveTo(px - r * 1.05, py - r * 0.2, px, py - r * 1.15 - bob);
    ctx.fill();
    // Hood and face in shadow.
    ctx.fillStyle = '#93386b';
    ctx.beginPath(); ctx.arc(px, py - r * 0.72 - bob, r * 0.62, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f0c8a0';
    ctx.beginPath(); ctx.arc(px, py - r * 0.62 - bob, r * 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2a1a12';
    const look = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] }[run.player.facing];
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(px + side * r * 0.16 + look[0] * r * 0.1,
        py - r * 0.62 - bob + look[1] * r * 0.08, Math.max(1.3, r * 0.09), 0, Math.PI * 2);
      ctx.fill();
    }
    // Lantern on a short arm, swinging as she walks.
    const lx = px + r * 1.15 + sway;
    const ly = py + r * 0.15 - bob;
    ctx.strokeStyle = '#3a2a18';
    ctx.lineWidth = Math.max(2, view.cell * 0.06);
    ctx.beginPath(); ctx.moveTo(px + r * 0.5, py - r * 0.1); ctx.lineTo(lx, ly - r * 0.45); ctx.stroke();
    ctx.fillStyle = PALETTE.amberHot;
    ctx.fillRect(lx - r * 0.3, ly - r * 0.42, r * 0.6, r * 0.78);
    ctx.strokeStyle = '#3a2a18';
    ctx.strokeRect(lx - r * 0.3, ly - r * 0.42, r * 0.6, r * 0.78);
  }

  // Dusk: everything outside the lantern is dark; cells already explored
  // stay dimly visible so the map fills in behind the player. A flare
  // widens the lit circle for a few seconds.
  function drawDusk(ctx, canvas, view, run, now) {
    const level = run.level;
    const flaring = now < run.flareUntil;
    const radiusCells = level.spec.lantern * (flaring ? 1.9 : 1);
    const px = view.ox + run.player.x * view.cell;
    const py = view.oy + run.player.y * view.cell;
    // The veil lives on its own sheet: punching the lantern hole in it
    // must not erase the maze underneath.
    if (!drawDusk.sheet) drawDusk.sheet = document.createElement('canvas');
    const sheet = drawDusk.sheet;
    sheet.width = canvas.width;
    sheet.height = canvas.height;
    const veil = sheet.getContext('2d');
    veil.fillStyle = PALETTE.dusk;
    veil.fillRect(0, 0, canvas.width, canvas.height);
    veil.globalCompositeOperation = 'destination-out';
    const ctx0 = ctx;
    ctx = veil;
    for (const key of level.explored) {
      const [x, y] = key.split(',').map(Number);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(view.ox + x * view.cell, view.oy + y * view.cell, view.cell + 1, view.cell + 1);
    }
    const flicker = 1 + 0.035 * Math.sin(now / 130) + 0.02 * Math.sin(now / 47);
    const grad = ctx.createRadialGradient(px, py, view.cell * 0.4, px, py,
      radiusCells * view.cell * flicker);
    grad.addColorStop(0, 'rgba(0,0,0,1)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.96)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx = ctx0;
    ctx.drawImage(sheet, 0, 0);
    // Warm tint inside the lantern light.
    const warm = ctx.createRadialGradient(px, py, 4, px, py, radiusCells * view.cell);
    warm.addColorStop(0, 'rgba(255,182,72,0.20)');
    warm.addColorStop(1, 'rgba(255,182,72,0)');
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (flaring) {
      ctx.fillStyle = PALETTE.amberHot;
      ctx.font = 'bold 15px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('✦ lantern flared ✦', canvas.width / 2, 30);
    }
  }

  function drawMessage(ctx, canvas, run, now) {
    if (!run.message || now > run.messageUntil) return;
    ctx.font = 'italic 19px Georgia, serif';
    ctx.textAlign = 'center';
    const w = ctx.measureText(run.message).width + 44;
    ctx.fillStyle = 'rgba(20,15,46,0.88)';
    ctx.beginPath();
    ctx.roundRect((canvas.width - w) / 2, canvas.height - 58, w, 38, 19);
    ctx.fill();
    ctx.strokeStyle = PALETTE.amber;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = PALETTE.parchment;
    ctx.fillText(run.message, canvas.width / 2, canvas.height - 33);
  }

  // One full frame. `now` is a millisecond clock used only for animation.
  function draw(ctx, canvas, run, now) {
    ctx.fillStyle = '#0d0a20';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (!run.level) return;
    const view = layout(canvas, run.level);
    drawFloor(ctx, view, run.level);
    drawCrumbs(ctx, view, run.level);
    for (const gem of run.level.gems) drawGem(ctx, view, gem, now);
    for (const key of run.level.keys) drawKey(ctx, view, key, now);
    drawGate(ctx, view, run.level, now);
    drawWalls(ctx, view, run.level);
    for (const door of run.level.doors.values()) drawDoor(ctx, view, door);
    drawPlayer(ctx, view, run, now);
    drawDusk(ctx, canvas, view, run, now);
    drawMessage(ctx, canvas, run, now);
    return view;
  }

  GM.PALETTE = PALETTE;
  GM.mazeLayout = layout;
  GM.drawFrame = draw;
})(window);
