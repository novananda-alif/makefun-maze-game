// A tiny seeded random source, so every level of Gloaming Maze is the same
// maze for every player and a finished run can be talked about by number.
(function (global) {
  'use strict';

  // mulberry32: 32 bits of state, period 2^32, plenty for carving hedges.
  function makeRng(seed) {
    let state = (seed >>> 0) || 1;
    return function next() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // An integer in [0, n).
  function randInt(rng, n) {
    return Math.floor(rng() * n);
  }

  // A shuffled copy; the input order is left alone.
  function shuffled(rng, list) {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = randInt(rng, i + 1);
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  global.GM = global.GM || {};
  global.GM.makeRng = makeRng;
  global.GM.randInt = randInt;
  global.GM.shuffled = shuffled;
})(window);
