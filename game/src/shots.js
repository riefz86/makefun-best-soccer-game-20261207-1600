// The screenshot scenes behind ?shot=start|play|goal|end. Each one plays the
// real rules forward from a fresh world with a simple autopilot driving the
// red shirts (chase the ball, pass when pressed, shoot in range), so the
// frame is what a real match looks like and the same seed always gives the
// same frame. The goal scene stages a shot on goal and catches the
// celebration; the end scene plays a whole match to full time.
import { PITCH, STEP } from './config.js';
import { EVENT_GOAL, EVENT_FULLTIME, PHASE_FULLTIME, PHASE_GOAL } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 6;
const PLAY_SECONDS = 24;

/**
 * Drive the red shirts for one step: the controlled player runs at the ball,
 * passes when an opponent is close, shoots when the goal is near.
 */
function autopilot(world, input) {
  const state = world.state;
  const me = state.players[state.controlled];
  const ball = state.ball;
  if (ball.owner === me) {
    const gx = me.team === 0 ? 1000 : 0;
    const goalDist = Math.hypot(gx - me.x, 310 - me.y);
    if (goalDist < 320) {
      input.pressShoot();
      input.setDirection(0, 0);
      return;
    }
    let nearestOpp = Infinity;
    for (const p of state.players) {
      if (p.team !== me.team) nearestOpp = Math.min(nearestOpp, Math.hypot(p.x - me.x, p.y - me.y));
    }
    if (nearestOpp < 130) {
      input.pressPass();
      input.setDirection(0, 0);
      return;
    }
    input.setDirection(gx - me.x, 310 - me.y);
    input.setSprint(true);
    return;
  }
  input.setDirection(ball.x - me.x, ball.y - me.y);
  input.setSprint(false);
}

/** A fake input the autopilot writes into, shaped like the real one. */
function createBotInput() {
  let dir = { x: 0, y: 0 };
  let sprint = false;
  let actions = 0;
  return {
    direction() {
      return dir;
    },
    isSprinting() {
      return sprint;
    },
    takeActions() {
      const a = actions;
      actions = 0;
      return a;
    },
    takeClick() {
      return null;
    },
    setDirection(x, y) {
      const len = Math.hypot(x, y) || 1;
      dir = { x: x / len, y: y / len };
    },
    setSprint(value) {
      sprint = value;
    },
    pressPass() {
      actions |= 1;
    },
    pressShoot() {
      actions |= 2;
    },
  };
}

/** Run the world forward for `seconds` with both teams AI-driven. */
function playAiOnly(world, seconds) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    world.step(STEP, null, false);
    if (world.state.phase === PHASE_FULLTIME) break;
  }
}
/** Run the world forward for `seconds`, autopilot driving red. Returns events seen. */
function playForward(world, seconds) {
  const input = createBotInput();
  let seen = 0;
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    autopilot(world, input);
    seen |= world.step(STEP, input, true);
    if (world.state.phase === PHASE_FULLTIME) break;
  }
  return seen;
}

export function stageShot(name, world) {
  world.reset();
  if (name === 'goal') {
    // Play until someone scores, then catch the celebration mid-roar.
    const input = createBotInput();
    let scored = false;
    for (let i = 0; i < 160 / STEP && !scored; i += 1) {
      autopilot(world, input);
      const events = world.step(STEP, input, true);
      if (events & EVENT_GOAL) scored = true;
    }
    if (!scored) {
      // No goal came: tap the ball over the line from a yard out.
      const state = world.state;
      state.phase = 'play';
      state.ball.owner = null;
      state.ball.passTo = null;
      state.ball.x = 984;
      state.ball.y = PITCH.height / 2;
      state.ball.z = 0;
      state.ball.vx = 320;
      state.ball.vy = 0;
      state.ball.vz = 0;
      world.step(STEP, createBotInput(), false);
    }
    // Settle a few frames into the celebration so the banner is up.
    for (let i = 0; i < 0.5 / STEP; i += 1) world.step(STEP, createBotInput(), false);
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'end') {
    // Play the whole match through to the final whistle with both teams
    // AI-driven, so the full-time score reads like a real match.
    playAiOnly(world, 600);
    return { screen: world.state.phase === PHASE_FULLTIME ? SCREEN_OVER : SCREEN_PLAY, best: 0 };
  }
  if (name === 'play') {
    playForward(world, PLAY_SECONDS);
    return { screen: SCREEN_PLAY, best: 0 };
  }
  // start: a few seconds of attract mode behind the title card.
  playForward(world, START_SECONDS);
  return { screen: SCREEN_TITLE, best: 0 };
}
