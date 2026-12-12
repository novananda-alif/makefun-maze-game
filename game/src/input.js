// Input for Gloaming Maze: held keys steer the keeper, single presses drop
// breadcrumbs or flare the lantern, and a click or tap asks for a walking
// route to that tile. This file only reports intent; main.js moves her.
(function (global) {
  'use strict';
  const GM = global.GM;

  const KEY_DIRS = {
    ArrowUp: 'north', KeyW: 'north',
    ArrowRight: 'east', KeyD: 'east',
    ArrowDown: 'south', KeyS: 'south',
    ArrowLeft: 'west', KeyA: 'west',
  };

  function attachInput(canvas, handlers) {
    const held = [];
    let hurry = false;

    function currentDir() {
      return held.length > 0 ? held[held.length - 1] : null;
    }

    window.addEventListener('keydown', (event) => {
      if (event.repeat) return;
      const dir = KEY_DIRS[event.code];
      if (dir) {
        event.preventDefault();
        if (!held.includes(dir)) held.push(dir);
        handlers.onSteer(currentDir(), hurry);
        return;
      }
      if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
        hurry = true;
        handlers.onSteer(currentDir(), hurry);
      } else if (event.code === 'Space') {
        event.preventDefault();
        handlers.onCrumb();
      } else if (event.code === 'KeyF') {
        handlers.onFlare();
      } else if (event.code === 'KeyR') {
        handlers.onRestart();
      } else if (event.code === 'Enter') {
        handlers.onConfirm();
      }
    });

    window.addEventListener('keyup', (event) => {
      const dir = KEY_DIRS[event.code];
      if (dir) {
        const i = held.indexOf(dir);
        if (i >= 0) held.splice(i, 1);
        handlers.onSteer(currentDir(), hurry);
      }
      if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
        hurry = false;
        handlers.onSteer(currentDir(), hurry);
      }
    });

    // Pointer: report the canvas-space point; main.js turns it into a cell
    // with the same layout the renderer used, so taps land where they look.
    function pointFrom(event) {
      const rect = canvas.getBoundingClientRect();
      return {
        px: (event.clientX - rect.left) * (canvas.width / rect.width),
        py: (event.clientY - rect.top) * (canvas.height / rect.height),
      };
    }
    canvas.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      handlers.onTap(pointFrom(event));
    });

    // Losing focus mid-stride should not leave her walking into a hedge.
    window.addEventListener('blur', () => {
      held.length = 0;
      hurry = false;
      handlers.onSteer(null, false);
    });
  }

  GM.attachInput = attachInput;
})(window);
