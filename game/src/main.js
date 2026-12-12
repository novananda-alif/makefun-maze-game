// Gloaming Maze, the game loop: smooth cell-to-cell walking through the
// hedge, keys and doors, gems and breadcrumbs, the timed run to the gate,
// and the menu / cleared / finished screens around it all.
(function () {
  'use strict';
  const GM = window.GM;
  const canvas = document.getElementById('board');
  const ctx = canvas.getContext('2d');
  const overlay = document.getElementById('overlay');
  const hud = {
    level: document.getElementById('hud-level'),
    time: document.getElementById('hud-time'),
    moves: document.getElementById('hud-moves'),
    keys: document.getElementById('hud-keys'),
    score: document.getElementById('hud-score'),
    map: document.getElementById('hud-map'),
    mapFill: document.getElementById('hud-mapfill'),
  };

  const run = GM.newRun();
  let steerDir = null;
  let hurry = false;
  let route = []; // cells left to walk from a click
  let view = null;
  let lastFrame = performance.now();

  function say(text, now) {
    run.message = text;
    run.messageUntil = now + 2600;
  }

  function formatTime(seconds) {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return m + ':' + String(s).padStart(2, '0');
  }

  function refreshHud() {
    hud.level.textContent = run.level
      ? (run.levelIndex + 1) + ' · ' + run.level.spec.name : '—';
    hud.time.textContent = formatTime(run.seconds);
    hud.moves.textContent = String(run.moves);
    hud.keys.textContent = '🗝'.repeat(run.heldKeys) || '0';
    hud.score.textContent = String(run.score);
    const share = run.level ? GM.exploredShare(run) : 0;
    hud.map.textContent = Math.round(share * 100) + '%';
    hud.mapFill.style.width = Math.round(share * 100) + '%';
  }

  function showCard(html) {
    overlay.innerHTML = '<div class="card">' + html + '</div>';
    overlay.classList.add('show');
  }

  function hideCard() {
    overlay.classList.remove('show');
    overlay.innerHTML = '';
  }

  function menuCard() {
    run.phase = 'menu';
    GM.startLevel(run, 0);
    run.phase = 'menu';
    run.score = 0;
    showCard(
      '<h1>GLOAMING MAZE</h1>' +
      '<p>Dusk has swallowed the hedge maze, and your lantern shows only ' +
      'the few steps around you. Find the <b>EXIT</b> gate, lift the brass ' +
      'keys from their dead ends, and let the map fill in as you walk.</p>' +
      '<p class="small">Eight levels, each larger and darker. Drop ' +
      'breadcrumbs with <b>Space</b>, flare the lantern with <b>F</b> when ' +
      'you are lost, and gather moon-gems for score. Wrong turns cost ' +
      'time — but they still teach you the maze.</p>' +
      '<button id="start-btn">Light the lantern</button>' +
      '<p class="small">WASD / arrows to walk · Shift to hurry · click a tile to stroll there</p>'
    );
    document.getElementById('start-btn').addEventListener('click', beginRun);
    refreshHud();
  }

  function beginRun() {
    run.score = 0;
    GM.startLevel(run, 0);
    route = [];
    hideCard();
    say('Level 1 — ' + run.level.spec.name + '. Find the gate.', performance.now());
    refreshHud();
  }

  function clearedCard(bonus) {
    const last = run.levelIndex >= GM.LEVELS.length - 1;
    run.phase = last ? 'finished' : 'cleared';
    if (last) {
      showCard(
        '<h2>✦ Through the Gloaming ✦</h2>' +
        '<p>You crossed all eight hedges and came out under a clear sky.</p>' +
        '<p class="tally">Final score ' + run.score + '</p>' +
        '<p class="small">The gate bonus on the last hedge was ' + bonus + '.</p>' +
        '<button id="again-btn">Walk it again</button>'
      );
      document.getElementById('again-btn').addEventListener('click', beginRun);
    } else {
      showCard(
        '<h2>Gate reached!</h2>' +
        '<p class="tally">+' + bonus + ' gate bonus · score ' + run.score + '</p>' +
        '<p>' + formatTime(run.seconds) + ' on the clock, ' + run.moves +
        ' steps against a par of ' + run.level.par + ', ' +
        Math.round(GM.exploredShare(run) * 100) + '% of the map lit.</p>' +
        '<p class="small">Next: level ' + (run.levelIndex + 2) + ' — ' +
        GM.LEVELS[run.levelIndex + 1].name + ', larger and darker.</p>' +
        '<button id="next-btn">Into the next hedge</button>'
      );
      document.getElementById('next-btn').addEventListener('click', nextLevel);
    }
  }

  function nextLevel() {
    GM.startLevel(run, run.levelIndex + 1);
    route = [];
    hideCard();
    say('Level ' + (run.levelIndex + 1) + ' — ' + run.level.spec.name, performance.now());
    refreshHud();
  }

  // Can she step from her cell in `dirName`? Walls say no; a shut brass
  // door says "key first" and opens when she is carrying one.
  function tryStep(dirName, now) {
    const level = run.level;
    const dir = GM.DIRS.find((d) => d.name === dirName);
    const here = GM.cellAt(level.cells, level.cols, level.rows,
      run.player.cellX, run.player.cellY);
    if (!here || here.walls[dir.wall]) return null;
    const next = GM.cellAt(level.cells, level.cols, level.rows,
      here.x + dir.dx, here.y + dir.dy);
    if (!next) return null;
    const door = level.doors.get(GM.edgeKey(here, next));
    if (door && !door.open) {
      if (run.heldKeys <= 0) {
        say('A brass door. Its key hides down some dead end…', now);
        return null;
      }
      run.heldKeys--;
      door.open = true;
      run.score += 150;
      say('The brass key turns. +150', now);
    }
    return next;
  }

  function arrive(cell, now) {
    run.player.cellX = cell.x;
    run.player.cellY = cell.y;
    run.moves++;
    GM.markExplored(run);
    for (const key of run.level.keys) {
      if (!key.taken && key.cell === cell) {
        key.taken = true;
        run.heldKeys++;
        run.score += 100;
        say('A brass key! +100', now);
      }
    }
    for (const gem of run.level.gems) {
      if (!gem.taken && gem.cell === cell) {
        gem.taken = true;
        run.score += 60;
        say('A moon-gem glitters into your pocket. +60', now);
      }
    }
    if (cell === run.level.exit) {
      const bonus = GM.clearBonus(run);
      run.score += bonus;
      run.lastClear = { bonus };
      clearedCard(bonus);
    }
    refreshHud();
  }

  // Movement is continuous between cell centres; a new step is only chosen
  // on arrival, so turns feel crisp and walls are never clipped.
  function update(dt, now) {
    if (run.phase !== 'playing') return;
    run.seconds += dt;
    const speed = hurry ? 6.4 : 4.2; // cells per second
    let budget = speed * dt;
    let guard = 4;
    while (budget > 0 && guard-- > 0 && run.phase === 'playing') {
      const tx = run.player.cellX + 0.5;
      const ty = run.player.cellY + 0.5;
      const dx = tx - run.player.x;
      const dy = ty - run.player.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.001) {
        const step = Math.min(budget, dist);
        run.player.x += (dx / dist) * step;
        run.player.y += (dy / dist) * step;
        run.player.walk += step;
        budget -= step;
        continue;
      }
      // Standing on a centre: pick the next step.
      let dirName = steerDir;
      if (!dirName && route.length > 0) {
        const target = route[0];
        if (target.x === run.player.cellX && target.y === run.player.cellY) {
          route.shift();
          continue;
        }
        dirName = target.x > run.player.cellX ? 'east'
          : target.x < run.player.cellX ? 'west'
          : target.y > run.player.cellY ? 'south' : 'north';
      }
      if (!dirName) break;
      run.player.facing = dirName;
      const next = tryStep(dirName, now);
      if (!next) {
        route = [];
        break;
      }
      if (route.length > 0 && route[0] === next) route.shift();
      arrive(next, now);
    }
    refreshHud();
  }

  GM.attachInput(canvas, {
    onSteer(dir, isHurry) {
      steerDir = dir;
      hurry = isHurry;
      if (dir) route = [];
    },
    onCrumb() {
      if (run.phase !== 'playing') return;
      const key = run.player.cellX + ',' + run.player.cellY;
      if (run.level.crumbs.has(key)) {
        run.level.crumbs.delete(key);
        say('Breadcrumb picked back up.', performance.now());
      } else {
        run.level.crumbs.add(key);
        say('Breadcrumb dropped. This junction is marked.', performance.now());
      }
    },
    onFlare() {
      if (run.phase !== 'playing') return;
      const now = performance.now();
      if (run.flares <= 0) {
        say('The lantern oil is spent for this level.', now);
        return;
      }
      run.flares--;
      run.flareUntil = now + 3500;
      GM.markExplored(run);
      say('The lantern flares — ' + run.flares + ' flares left.', now);
    },
    onRestart() {
      if (run.phase !== 'playing') return;
      const score = run.score;
      GM.startLevel(run, run.levelIndex);
      run.score = score;
      route = [];
      say('Back to the garden gate. The hedge forgets you.', performance.now());
      refreshHud();
    },
    onConfirm() {
      if (run.phase === 'menu') beginRun();
      else if (run.phase === 'cleared') nextLevel();
      else if (run.phase === 'finished') beginRun();
    },
    onTap(point) {
      if (run.phase !== 'playing' || !view) return;
      const x = Math.floor((point.px - view.ox) / view.cell);
      const y = Math.floor((point.py - view.oy) / view.cell);
      const target = GM.cellAt(run.level.cells, run.level.cols, run.level.rows, x, y);
      if (!target) return;
      const here = GM.cellAt(run.level.cells, run.level.cols, run.level.rows,
        run.player.cellX, run.player.cellY);
      const shut = new Set();
      for (const [key, door] of run.level.doors) if (!door.open) shut.add(key);
      const path = GM.pathTo(run.level.cells, run.level.cols, run.level.rows,
        here, target, run.heldKeys > 0 ? null : shut);
      if (!path || path.length < 2) {
        say('No lit way there — a door or a hedge says no.', performance.now());
        return;
      }
      route = path.slice(1);
    },
  });

  function frame(now) {
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;
    update(dt, now);
    view = GM.drawFrame(ctx, canvas, run, now) || view;
    requestAnimationFrame(frame);
  }

  menuCard();
  requestAnimationFrame(frame);
})();
