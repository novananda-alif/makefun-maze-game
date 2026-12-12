// Maze carving and route-finding for Gloaming Maze.
//
// A level is a grid of cells. Each cell knows its four walls; a wall is open
// only when both neighbours agree, which the carver guarantees by knocking
// the shared wall down on both sides at once.
(function (global) {
  'use strict';
  const GM = global.GM;

  const DIRS = [
    { name: 'north', dx: 0, dy: -1, wall: 'n', opposite: 's' },
    { name: 'east', dx: 1, dy: 0, wall: 'e', opposite: 'w' },
    { name: 'south', dx: 0, dy: 1, wall: 's', opposite: 'n' },
    { name: 'west', dx: -1, dy: 0, wall: 'w', opposite: 'e' },
  ];

  function blankGrid(cols, rows) {
    const cells = [];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        cells.push({ x, y, walls: { n: true, e: true, s: true, w: true }, seen: false });
      }
    }
    return cells;
  }

  function at(cells, cols, rows, x, y) {
    if (x < 0 || y < 0 || x >= cols || y >= rows) return null;
    return cells[y * cols + x];
  }

  // Recursive-backtracker carve, iterative so big levels cannot blow the
  // call stack. `braid` then knocks down a few extra walls, trading perfect
  // dead ends for loops the player can circle through.
  function carve(cols, rows, rng, braid) {
    const cells = blankGrid(cols, rows);
    const stack = [cells[0]];
    cells[0].seen = true;
    while (stack.length > 0) {
      const here = stack[stack.length - 1];
      const options = [];
      for (const dir of DIRS) {
        const next = at(cells, cols, rows, here.x + dir.dx, here.y + dir.dy);
        if (next && !next.seen) options.push({ dir, next });
      }
      if (options.length === 0) {
        stack.pop();
        continue;
      }
      const pick = options[GM.randInt(rng, options.length)];
      here.walls[pick.dir.wall] = false;
      pick.next.walls[pick.dir.opposite] = false;
      pick.next.seen = true;
      stack.push(pick.next);
    }
    let knocked = 0;
    let guard = cols * rows * 4;
    while (knocked < braid && guard-- > 0) {
      const cell = cells[GM.randInt(rng, cells.length)];
      const dir = DIRS[GM.randInt(rng, DIRS.length)];
      const next = at(cells, cols, rows, cell.x + dir.dx, cell.y + dir.dy);
      if (next && cell.walls[dir.wall]) {
        cell.walls[dir.wall] = false;
        next.walls[dir.opposite] = false;
        knocked++;
      }
    }
    for (const cell of cells) cell.seen = false;
    return cells;
  }

  // Breadth-first distances from one cell, honouring closed doors: a door
  // edge is listed in `doors` by its two cell keys and blocks the walk
  // until the player holds a key for it.
  function distances(cells, cols, rows, from, doors) {
    const dist = new Array(cells.length).fill(-1);
    const queue = [from];
    dist[from.y * cols + from.x] = 0;
    for (let head = 0; head < queue.length; head++) {
      const here = queue[head];
      for (const dir of DIRS) {
        if (here.walls[dir.wall]) continue;
        const next = at(cells, cols, rows, here.x + dir.dx, here.y + dir.dy);
        if (!next || dist[next.y * cols + next.x] !== -1) continue;
        if (doors && doors.has(edgeKey(here, next))) continue;
        dist[next.y * cols + next.x] = dist[here.y * cols + here.x] + 1;
        queue.push(next);
      }
    }
    return dist;
  }

  function edgeKey(a, b) {
    const ka = a.y * 1000 + a.x;
    const kb = b.y * 1000 + b.x;
    return ka < kb ? ka + ':' + kb : kb + ':' + ka;
  }

  // The cell farthest (by walking) from `from`, ties broken by the rng so
  // exits do not always land in the same corner.
  function farthestCell(cells, cols, rows, from, rng, doors) {
    const dist = distances(cells, cols, rows, from, doors);
    let best = -1;
    let winners = [];
    for (let i = 0; i < cells.length; i++) {
      if (dist[i] > best) {
        best = dist[i];
        winners = [cells[i]];
      } else if (dist[i] === best) {
        winners.push(cells[i]);
      }
    }
    return { cell: winners[GM.randInt(rng, winners.length)], distance: best, dist };
  }

  // Shortest walking path from `from` to `to` as a list of cells, or null
  // when doors wall it off. Used for click-to-walk.
  function pathTo(cells, cols, rows, from, to, doors) {
    const came = new Map();
    const queue = [from];
    came.set(from.y * cols + from.x, null);
    for (let head = 0; head < queue.length; head++) {
      const here = queue[head];
      if (here === to) break;
      for (const dir of DIRS) {
        if (here.walls[dir.wall]) continue;
        const next = at(cells, cols, rows, here.x + dir.dx, here.y + dir.dy);
        if (!next || came.has(next.y * cols + next.x)) continue;
        if (doors && doors.has(edgeKey(here, next))) continue;
        came.set(next.y * cols + next.x, here);
        queue.push(next);
      }
    }
    if (!came.has(to.y * cols + to.x)) return null;
    const path = [];
    let step = to;
    while (step) {
      path.push(step);
      step = came.get(step.y * cols + step.x);
    }
    return path.reverse();
  }

  GM.DIRS = DIRS;
  GM.cellAt = at;
  GM.carveMaze = carve;
  GM.mazeDistances = distances;
  GM.farthestCell = farthestCell;
  GM.pathTo = pathTo;
  GM.edgeKey = edgeKey;
})(window);
