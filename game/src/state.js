// Game state for Gloaming Maze: the level ladder, where the exit, doors,
// keys and moon-gems sit, and how a run is timed, counted and scored.
//
// The idea: dusk has swallowed the hedge maze and your lantern only shows
// the few steps around you. The map fills in as you walk, so wrong turns
// still teach you the shape of the place. Brass doors block the short way
// out; their keys hide down the dead ends you would rather skip. Drop
// breadcrumbs to mark a junction, flare the lantern when you are lost, and
// reach the gate before the gloaming deepens.
(function (global) {
  'use strict';
  const GM = global.GM;

  // Eight levels, each a little larger, darker and more locked than the last.
  const LEVELS = [
    { name: 'The Garden Gate', cols: 11, rows: 8, doors: 0, gems: 3, braid: 2, lantern: 3.4 },
    { name: 'Hedge and Hollow', cols: 13, rows: 9, doors: 1, gems: 4, braid: 3, lantern: 3.2 },
    { name: 'The Brass Door', cols: 15, rows: 10, doors: 1, gems: 5, braid: 4, lantern: 3.0 },
    { name: 'Two Locks Deep', cols: 17, rows: 11, doors: 2, gems: 6, braid: 5, lantern: 2.9 },
    { name: 'The Sunken Walk', cols: 19, rows: 12, doors: 2, gems: 7, braid: 6, lantern: 2.8 },
    { name: 'Thorn Gallery', cols: 21, rows: 13, doors: 3, gems: 8, braid: 7, lantern: 2.7 },
    { name: 'The Long Gloaming', cols: 23, rows: 14, doors: 3, gems: 9, braid: 8, lantern: 2.6 },
    { name: 'Heart of the Hedge', cols: 25, rows: 15, doors: 4, gems: 10, braid: 9, lantern: 2.5 },
  ];

  function cellKey(cell) {
    return cell.x + ',' + cell.y;
  }

  // Pick `count` spread-out cells from the reachable set, preferring dead
  // ends (one open wall) because that is where a key is worth the detour.
  function pickSpots(cells, dist, rng, count, taken) {
    const deadEnds = [];
    const others = [];
    for (const cell of cells) {
      if (dist[cell.y * 1000 + cell.x] === undefined) continue;
      if (taken.has(cellKey(cell))) continue;
      const open = ['n', 'e', 's', 'w'].filter((w) => !cell.walls[w]).length;
      (open === 1 ? deadEnds : others).push(cell);
    }
    const pool = GM.shuffled(rng, deadEnds).concat(GM.shuffled(rng, others));
    const picked = [];
    for (const cell of pool) {
      if (picked.length >= count) break;
      const crowded = picked.some((p) => Math.abs(p.x - cell.x) + Math.abs(p.y - cell.y) < 3);
      if (!crowded) picked.push(cell);
    }
    for (const cell of pool) {
      if (picked.length >= count) break;
      if (!picked.includes(cell)) picked.push(cell);
    }
    return picked;
  }

  // Build one level. Doors are laid on the walking route to the exit, one
  // at a time, and each key is placed somewhere reachable with every door
  // so far shut — so a level is always finishable, never a soft-lock.
  function buildLevel(index) {
    const spec = LEVELS[Math.min(index, LEVELS.length - 1)];
    const rng = GM.makeRng(0x9e3779b9 ^ (index * 2654435761));
    const cells = GM.carveMaze(spec.cols, spec.rows, rng, spec.braid);
    const start = cells[0];
    const exitPick = GM.farthestCell(cells, spec.cols, spec.rows, start, rng, null);
    const exit = exitPick.cell;
    const route = GM.pathTo(cells, spec.cols, spec.rows, start, exit, null);

    const doors = new Map(); // edgeKey -> {a, b, open}
    const keys = [];
    const taken = new Set([cellKey(start), cellKey(exit)]);
    for (let d = 0; d < spec.doors; d++) {
      // A door somewhere along the middle stretch of the route.
      const lo = Math.floor(route.length * (0.25 + 0.5 * (d / Math.max(1, spec.doors))));
      const hi = Math.max(lo + 1, Math.floor(route.length * 0.85));
      let placed = false;
      for (let tries = 0; tries < 40 && !placed; tries++) {
        const i = lo + GM.randInt(rng, Math.max(1, hi - lo));
        const a = route[i];
        const b = route[i + 1];
        if (!a || !b) continue;
        const key = GM.edgeKey(a, b);
        if (doors.has(key)) continue;
        const shut = new Set([...doors.keys(), key]);
        const dist = GM.mazeDistances(cells, spec.cols, spec.rows, start, shut);
        const reach = {};
        let reachable = 0;
        for (const cell of cells) {
          if (dist[cell.y * spec.cols + cell.x] > 2) {
            reach[cell.y * 1000 + cell.x] = true;
            reachable++;
          }
        }
        if (reachable < 4) continue;
        const spot = pickSpots(cells, reach, rng, 1, taken)[0];
        if (!spot) continue;
        doors.set(key, { a, b, open: false });
        keys.push({ cell: spot, taken: false });
        taken.add(cellKey(spot));
        placed = true;
      }
    }

    const openDist = GM.mazeDistances(cells, spec.cols, spec.rows, start, null);
    const everywhere = {};
    for (const cell of cells) {
      if (openDist[cell.y * spec.cols + cell.x] > 2) everywhere[cell.y * 1000 + cell.x] = true;
    }
    const gems = pickSpots(cells, everywhere, rng, spec.gems, taken)
      .map((cell) => ({ cell, taken: false }));

    return {
      index,
      spec,
      cells,
      cols: spec.cols,
      rows: spec.rows,
      start,
      exit,
      par: exitPick.distance,
      doors,
      keys,
      gems,
      crumbs: new Set(),
      explored: new Set(),
    };
  }

  // A fresh run: level one, empty pockets, clock at zero.
  function newRun() {
    return {
      phase: 'menu', // menu | playing | cleared | finished
      levelIndex: 0,
      level: null,
      player: { x: 0.5, y: 0.5, cellX: 0, cellY: 0, facing: 'east', walk: 0 },
      heldKeys: 0,
      score: 0,
      moves: 0,
      seconds: 0,
      flares: 3,
      flareUntil: 0,
      message: '',
      messageUntil: 0,
      lastClear: null,
    };
  }

  function startLevel(run, index) {
    run.levelIndex = index;
    run.level = buildLevel(index);
    run.player.x = run.level.start.x + 0.5;
    run.player.y = run.level.start.y + 0.5;
    run.player.cellX = run.level.start.x;
    run.player.cellY = run.level.start.y;
    run.player.walk = 0;
    run.heldKeys = 0;
    run.moves = 0;
    run.seconds = 0;
    run.flares = 3;
    run.flareUntil = 0;
    run.phase = 'playing';
    markExplored(run);
  }

  // The lantern reveals the cells around the player; the map percentage is
  // how much of the maze has ever been lit.
  function markExplored(run) {
    const level = run.level;
    const radius = Math.ceil(level.spec.lantern);
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const x = run.player.cellX + dx;
        const y = run.player.cellY + dy;
        if (x < 0 || y < 0 || x >= level.cols || y >= level.rows) continue;
        if (Math.hypot(dx, dy) <= level.spec.lantern) level.explored.add(x + ',' + y);
      }
    }
  }

  function exploredShare(run) {
    return run.level.explored.size / (run.level.cols * run.level.rows);
  }

  // Scoring: gems and exploration pay as you go; the gate pays for a short
  // route and a quick clock, so a clean run beats a lucky wander.
  function clearBonus(run) {
    const routeBonus = Math.max(0, 600 - 12 * Math.max(0, run.moves - run.level.par));
    const timeBonus = Math.max(0, 400 - 4 * Math.floor(run.seconds));
    return 500 + routeBonus + timeBonus;
  }

  GM.LEVELS = LEVELS;
  GM.buildLevel = buildLevel;
  GM.newRun = newRun;
  GM.startLevel = startLevel;
  GM.markExplored = markExplored;
  GM.exploredShare = exploredShare;
  GM.clearBonus = clearBonus;
  GM.cellKey = cellKey;
})(window);
