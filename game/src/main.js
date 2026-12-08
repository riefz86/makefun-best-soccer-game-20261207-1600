// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps, and the renderer paints what is there. The game moves
// between four screens: title, play, paused and full time.
//
// ?seed=N fixes the match and the crowd. ?shot=start|play|goal|end (with
// &seed=N) stages that scene instead of running the loop, paints it twice and
// sets window.__shotReady for a screenshot.
import { CANVAS, PITCH, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_FULLTIME, EVENT_GOAL, EVENT_KICK, EVENT_PASS, EVENT_TACKLE, EVENT_WHISTLE, PHASE_FULLTIME } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;
const BEST_KEY = 'pantai-cup-best';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas, createRandom(seed + 7));
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, performance.now());
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const rawInput = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Clicks arrive in canvas pixels; the world thinks in pitch units.
  function worldClick() {
    const click = rawInput.takeClick();
    if (!click) return null;
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / CANVAS.width, rect.height / CANVAS.height);
    const offsetX = (rect.width - CANVAS.width * scale) / 2;
    const offsetY = (rect.height - CANVAS.height * scale) / 2;
    return {
      x: (click.x - offsetX) / scale - PITCH.margin,
      y: (click.y - offsetY) / scale - PITCH.margin,
    };
  }

  // One queue for the frame: handleActions takes the screen keys, the world
  // takes the pass/shoot keys, and neither eats the other's.
  let leftoverActions = 0;
  const input = {
    direction: () => rawInput.direction(),
    isSprinting: () => rawInput.isSprinting(),
    takeActions: () => {
      const actions = leftoverActions;
      leftoverActions = 0;
      return actions;
    },
    takeClick: worldClick,
  };

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    audio.resume();
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    audio.whistle(1);
    announce('Playing. Merah FC against Biru United, two minutes.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    const result = `${world.state.score[0]}-${world.state.score[1]}`;
    if (world.state.score[0] > best) {
      best = world.state.score[0];
      saveBest(best);
    }
    audio.whistle(3);
    announce(`Full time. Merah FC ${result} Biru United.`);
  }

  function handleActions(actions) {
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_RESTART && (screen === SCREEN_OVER || screen === SCREEN_PLAY)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function handleEvents(events) {
    if (events & EVENT_GOAL) {
      audio.cheer();
      const scorer = world.state.lastGoalTeam === 0 ? 'Merah FC' : 'Biru United';
      announce(`Goal! ${scorer} score, ${world.state.score[0]}-${world.state.score[1]}.`);
    }
    if (events & (EVENT_KICK | EVENT_PASS)) audio.thump();
    if (events & EVENT_TACKLE) audio.thump();
    if (events & EVENT_FULLTIME) endGame();
    else if (events & EVENT_WHISTLE) audio.whistle(1);
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, null, false);
      return;
    }
    if (screen === SCREEN_PLAY) {
      const events = world.step(STEP, input, true);
      handleEvents(events);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const actions = rawInput.takeActions();
    leftoverActions = actions & 3; // ACTION_PASS | ACTION_SHOOT go to the world
    handleActions(actions);
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    audio.setCrowd(world.state.crowd);
    renderer.draw(world.state, screen, best, now);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Pantai Cup. Press Space or click to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
