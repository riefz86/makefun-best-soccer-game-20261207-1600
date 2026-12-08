// The match itself: players, ball, goals, clock and the AI that plays the
// other nine shirts. Rendering never touches these numbers; it only paints
// them. Everything here runs in fixed STEP slices from main.js.
import { AI, BALL, MATCH_SECONDS, GOAL_CELEBRATION_SECONDS, KICKOFF_PAUSE_SECONDS, PITCH, PLAYER, TEAMS } from './config.js';

export const EVENT_NONE = 0;
export const EVENT_KICK = 1;
export const EVENT_PASS = 2;
export const EVENT_GOAL = 4;
export const EVENT_FULLTIME = 8;
export const EVENT_SAVE = 16;
export const EVENT_TACKLE = 32;
export const EVENT_WHISTLE = 64;

export const PHASE_KICKOFF = 'kickoff';
export const PHASE_PLAY = 'play';
export const PHASE_GOAL = 'goal';
export const PHASE_FULLTIME = 'fulltime';

const ROLES = ['GK', 'DF', 'DF', 'MF', 'FW'];
// Formation spots, as fractions of the pitch, for a team attacking right.
const SPOTS = [
  { x: 0.05, y: 0.5 }, // GK
  { x: 0.28, y: 0.24 }, // DF
  { x: 0.28, y: 0.76 }, // DF
  { x: 0.52, y: 0.5 }, // MF
  { x: 0.72, y: 0.5 }, // FW
];
const CROSSBAR = 46; // a shot must stay under this height to count

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** Where a team attacks: the x of the goal it shoots at. */
export function goalX(team) {
  return TEAMS[team].attack > 0 ? PITCH.width : 0;
}

export function createWorld(random) {
  const players = [];
  for (let team = 0; team < 2; team += 1) {
    for (let i = 0; i < 5; i += 1) {
      const spot = SPOTS[i];
      const x = TEAMS[team].attack > 0 ? spot.x * PITCH.width : PITCH.width - spot.x * PITCH.width;
      players.push({
        team,
        role: ROLES[i],
        number: i + 1,
        homeX: x,
        homeY: spot.y * PITCH.height,
        x,
        y: spot.y * PITCH.height,
        vx: 0,
        vy: 0,
        faceX: TEAMS[team].attack,
        faceY: 0,
        stamina: PLAYER.staminaMax,
        tackleCd: 0,
        shootCd: 0,
        aiTimer: random.range(0, AI.thinkEvery),
        aiX: x,
        aiY: spot.y * PITCH.height,
        aiPass: false,
        aiShoot: false,
      });
    }
  }

  const state = {
    players,
    ball: { x: PITCH.width / 2, y: PITCH.height / 2, z: 0, vx: 0, vy: 0, vz: 0, owner: null, lastTouch: 0, passTo: null },
    score: [0, 0],
    clock: MATCH_SECONDS,
    phase: PHASE_KICKOFF,
    phaseTimer: KICKOFF_PAUSE_SECONDS,
    controlled: 4, // the red forward starts with the ball
    kickoffTeam: 0,
    lastGoalTeam: -1,
    crowd: 0.25,
    shots: [0, 0],
    passes: [0, 0],
    tackles: [0, 0],
    stealTimer: 0,
  };

  function resetPositions(kickoffTeam) {
    for (const p of players) {
      p.x = p.homeX;
      p.y = p.homeY;
      p.vx = 0;
      p.vy = 0;
      p.faceX = TEAMS[p.team].attack;
      p.faceY = 0;
      p.tackleCd = 0;
    }
    // The kickoff team's forward takes the ball at the centre spot.
    const taker = players[kickoffTeam * 5 + 4];
    state.ball.x = PITCH.width / 2;
    state.ball.y = PITCH.height / 2;
    state.ball.z = 0;
    state.ball.vx = 0;
    state.ball.vy = 0;
    state.ball.vz = 0;
    state.ball.owner = taker;
    state.ball.lastTouch = kickoffTeam;
    state.ball.passTo = null;
    state.controlled = kickoffTeam === 0 ? kickoffTeam * 5 + 4 : nearestRedToBall();
    state.kickoffTeam = kickoffTeam;
  }

  function nearestRedToBall() {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < 5; i += 1) {
      const d = dist(players[i].x, players[i].y, state.ball.x, state.ball.y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  function nearestTeammateToBall(team, skip) {
    let best = null;
    let bestD = Infinity;
    for (const p of players) {
      if (p.team !== team || p === skip) continue;
      const d = dist(p.x, p.y, state.ball.x, state.ball.y);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  /** The teammate a pass should go to: toward `tx,ty` when given, else the most open lane ahead. */
  function pickPassTarget(carrier, tx, ty) {
    let best = null;
    let bestScore = -Infinity;
    for (const p of players) {
      if (p.team !== carrier.team || p === carrier) continue;
      const dx = p.x - carrier.x;
      const dy = p.y - carrier.y;
      const d = Math.hypot(dx, dy) || 1;
      let score = 0;
      if (tx !== undefined) {
        // Aim at the point the passer pointed at.
        const px = tx - carrier.x;
        const py = ty - carrier.y;
        const pl = Math.hypot(px, py) || 1;
        score = (dx * px + dy * py) / (d * pl) * 2 - d / 500;
      } else {
        // Ahead toward goal, and away from the nearest opponent.
        const ahead = (dx * TEAMS[carrier.team].attack) / d;
        let nearestOpp = Infinity;
        for (const o of players) {
          if (o.team === carrier.team) continue;
          nearestOpp = Math.min(nearestOpp, dist(o.x, o.y, p.x, p.y));
        }
        score = ahead * 1.6 + nearestOpp / 400 - d / 600;
      }
      if (score > bestScore) {
        bestScore = score;
        best = p;
      }
    }
    return best;
  }

  function kickBall(from, tx, ty, speed, lift) {
    const dx = tx - from.x;
    const dy = ty - from.y;
    const d = Math.hypot(dx, dy) || 1;
    const ball = state.ball;
    ball.owner = null;
    ball.passTo = null;
    ball.vx = (dx / d) * speed;
    ball.vy = (dy / d) * speed;
    ball.vz = lift;
    ball.lastTouch = from.team;
  }

  function passBall(carrier, tx, ty) {
    const target = pickPassTarget(carrier, tx, ty);
    if (!target) return false;
    const lead = 0.25;
    kickBall(carrier, target.x + target.vx * lead, target.y + target.vy * lead, BALL.passSpeed, BALL.passLift);
    state.ball.passTo = target;
    state.passes[carrier.team] += 1;
    return { target, event: EVENT_PASS };
  }

  function shootBall(carrier) {
    const gx = goalX(carrier.team);
    const gy = PITCH.height / 2 + (carrier.y < PITCH.height / 2 ? -38 : 38);
    carrier.shootCd = 1.0; // a shot needs a beat before the next one
    kickBall(carrier, gx, gy, BALL.shootSpeed, BALL.shootLift);
    state.shots[carrier.team] += 1;
    return EVENT_KICK;
  }

  /** True when an opponent stands on the shooting lane to (tx, ty). */
  function laneBlocked(player, tx, ty) {
    const dx = tx - player.x;
    const dy = ty - player.y;
    const len2 = dx * dx + dy * dy || 1;
    for (const o of players) {
      if (o.team === player.team || o.role === 'GK') continue;
      const t = clamp(((o.x - player.x) * dx + (o.y - player.y) * dy) / len2, 0, 1);
      const px = player.x + dx * t;
      const py = player.y + dy * t;
      if (dist(o.x, o.y, px, py) < 48) return true;
    }
    return false;
  }

  /** One AI decision for one player: where to run, and whether to pass or shoot. */
  function think(player, dt) {
    player.aiTimer -= dt;
    if (player.aiTimer > 0) return;
    player.aiTimer = AI.thinkEvery;
    player.aiPass = false;
    player.aiShoot = false;
    const ball = state.ball;
    const myGoalX = goalX(1 - player.team);
    const oppGoalX = goalX(player.team);
    const ownGoalY = PITCH.height / 2;

    if (player.role === 'GK') {
      // Hold the line against a flying ball and let it come to you; only rush
      // out to collect a slow loose ball near the goal. Rushing a dribbler
      // just opens the net for the shot that follows.
      const ballSpeed = Math.hypot(ball.vx, ball.vy);
      const nearGoal = dist(ball.x, ball.y, myGoalX, ownGoalY) < AI.gkRushDistance;
      // Only collect a loose ball the keeper can clearly reach first; rushing
      // out and losing the race leaves an empty net for the rebound.
      let nearestOpp = Infinity;
      for (const o of players) {
        if (o.team === player.team) continue;
        nearestOpp = Math.min(nearestOpp, dist(o.x, o.y, ball.x, ball.y));
      }
      const rush = ball.owner !== player && ballSpeed < 320 && nearGoal && ball.z < 30
        && dist(player.x, player.y, ball.x, ball.y) < nearestOpp - 10;
      if (rush) {
        player.aiX = ball.x;
        player.aiY = ball.y;
      } else {
        const gx = TEAMS[player.team].attack > 0 ? 34 : PITCH.width - 34;
        player.aiX = gx;
        player.aiY = clamp(ball.y, PITCH.height / 2 - 90, PITCH.height / 2 + 90);
      }
      return;
    }

    if (ball.owner === player) {
      // A keeper distributes at once — dribbling in your own box is how tap-ins happen.
      if (player.role === 'GK') {
        player.aiPass = true;
        return;
      }
      // I have it: shoot in range with a lane, pass when pressed, otherwise drive at goal.
      const goalDist = dist(player.x, player.y, oppGoalX, ownGoalY);
      let nearestOpp = Infinity;
      for (const o of players) {
        if (o.team === player.team) continue;
        nearestOpp = Math.min(nearestOpp, dist(o.x, o.y, player.x, player.y));
      }
      if (goalDist < BALL.shootRange && Math.abs(player.y - ownGoalY) < 260 && player.shootCd <= 0 && !laneBlocked(player, oppGoalX, ownGoalY)) {
        player.aiShoot = true;
        return;
      }
      if (nearestOpp < AI.passPressure) {
        player.aiPass = true;
        return;
      }
      const laneClear = nearestOpp > AI.dribbleLane;
      player.aiX = oppGoalX;
      player.aiY = ownGoalY + (player.y < ownGoalY ? -60 : 60) * (laneClear ? 1 : 0.4);
      return;
    }

    if (ball.owner && ball.owner.team === player.team) {
      // A teammate has it: spread out ahead of the ball for the pass.
      const ahead = TEAMS[player.team].attack;
      player.aiX = clamp(ball.x + ahead * 190 + (player.number % 2 === 0 ? -70 : 70), 40, PITCH.width - 40);
      player.aiY = clamp(player.homeY + (ball.y - PITCH.height / 2) * 0.45, 40, PITCH.height - 40);
      return;
    }

    if (ball.owner) {
      // They have it: the two nearest press, the rest drop into shape.
      const myDist = dist(player.x, player.y, ball.x, ball.y);
      let rank = 0;
      for (const mate of players) {
        if (mate.team !== player.team || mate.role === 'GK') continue;
        if (dist(mate.x, mate.y, ball.x, ball.y) < myDist) rank += 1;
      }
      if (rank < 2 && myDist < 520) {
        player.aiX = ball.x;
        player.aiY = ball.y;
      } else {
        player.aiX = clamp(player.homeX + (ball.x - PITCH.width / 2) * 0.35, 40, PITCH.width - 40);
        player.aiY = clamp(player.homeY + (ball.y - PITCH.height / 2) * 0.35, 40, PITCH.height - 40);
      }
      return;
    }

    // Loose ball: the nearest outfield player chases, the rest hold shape.
    const chase = nearestTeammateToBall(player.team, null);
    if (chase === player) {
      player.aiX = ball.x;
      player.aiY = ball.y;
    } else {
      player.aiX = clamp(player.homeX + (ball.x - PITCH.width / 2) * 0.3, 40, PITCH.width - 40);
      player.aiY = clamp(player.homeY + (ball.y - PITCH.height / 2) * 0.3, 40, PITCH.height - 40);
    }
  }

  /** Move one player toward a target at the given speed. */
  function moveToward(player, tx, ty, speed, dt) {
    const dx = tx - player.x;
    const dy = ty - player.y;
    const d = Math.hypot(dx, dy);
    if (d < 4) {
      player.vx *= Math.max(0, 1 - PLAYER.friction * dt);
      player.vy *= Math.max(0, 1 - PLAYER.friction * dt);
      return;
    }
    const want = Math.min(speed, (d / dt) * 0.9);
    player.vx += ((dx / d) * want - player.vx) * Math.min(1, PLAYER.accel * dt / want + 0.35);
    player.vy += ((dy / d) * want - player.vy) * Math.min(1, PLAYER.accel * dt / want + 0.35);
    player.faceX = dx / d;
    player.faceY = dy / d;
  }

  function speedOf(player, sprinting) {
    let speed = sprinting ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
    if (player.stamina < 25) speed *= PLAYER.lowStaminaSpeed;
    return speed;
  }

  /** A defender close to an opponent's ball can win it with a tackle. A steal
   *  buys a short window of calm, so two shirts on the ball cannot swap it
   *  back and forth every step. */
  function tryTackles() {
    const ball = state.ball;
    if (!ball.owner || state.stealTimer > 0) return null;
    for (const p of players) {
      if (p.team === ball.owner.team || p.tackleCd > 0) continue;
      if (dist(p.x, p.y, ball.x, ball.y) < PLAYER.tackleRange) {
        p.tackleCd = PLAYER.tackleCooldown;
        if (random.next() < 0.45) {
          ball.owner = p;
          ball.vx = 0;
          ball.vy = 0;
          ball.vz = 0;
          ball.lastTouch = p.team;
          state.stealTimer = 0.6;
          state.tackles[p.team] += 1;
          if (p.team === 0) state.controlled = players.indexOf(p);
          return EVENT_TACKLE;
        }
      }
    }
    return null;
  }

  function stepBall(dt) {
    const ball = state.ball;
    if (ball.owner) {
      const o = ball.owner;
      ball.x = o.x + o.faceX * BALL.dribbleOffset;
      ball.y = o.y + o.faceY * BALL.dribbleOffset;
      ball.z = 0;
      ball.vx = 0;
      ball.vy = 0;
      return EVENT_NONE;
    }
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.z += ball.vz * dt;
    if (ball.z > 0) ball.vz -= BALL.gravity * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      ball.vz = 0;
    }
    const fr = ball.z > 0 ? BALL.airFriction : BALL.friction;
    const decay = Math.max(0, 1 - fr * dt);
    ball.vx *= decay;
    ball.vy *= decay;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > BALL.maxSpeed) {
      ball.vx = (ball.vx / speed) * BALL.maxSpeed;
      ball.vy = (ball.vy / speed) * BALL.maxSpeed;
    }
    // Boards: the ball bounces off every wall except through a goal mouth.
    const inMouth = Math.abs(ball.y - PITCH.height / 2) < PITCH.goalWidth / 2;
    if (ball.y < BALL.radius) {
      ball.y = BALL.radius;
      ball.vy = Math.abs(ball.vy) * BALL.bounce;
    } else if (ball.y > PITCH.height - BALL.radius) {
      ball.y = PITCH.height - BALL.radius;
      ball.vy = -Math.abs(ball.vy) * BALL.bounce;
    }
    if (ball.x < BALL.radius) {
      if (inMouth && ball.z < CROSSBAR) return EVENT_GOAL;
      ball.x = BALL.radius;
      ball.vx = Math.abs(ball.vx) * BALL.bounce;
    } else if (ball.x > PITCH.width - BALL.radius) {
      if (inMouth && ball.z < CROSSBAR) return EVENT_GOAL;
      ball.x = PITCH.width - BALL.radius;
      ball.vx = -Math.abs(ball.vx) * BALL.bounce;
    }
    // A loose ball meeting a player: a pass is trapped by its receiver, a
    // goalkeeper catches a tame shot or parries a hard one, and anyone else
    // blocks it — so a shot has to beat a body, not just an empty line.
    if (speed >= 0) {
      for (const p of players) {
        const dx = ball.x - p.x;
        const dy = ball.y - p.y;
        const d = Math.hypot(dx, dy) || 1;
        const minD = PLAYER.radius + BALL.radius + (p.role === 'GK' ? 16 : 0); // a keeper's reach is wider than his body
        const reach = p.role === 'GK' ? 48 : 26; // a keeper can leap for a lifted ball
        if (d >= minD || ball.z > reach) continue;
        const nx = dx / d;
        const ny = dy / d;
        ball.x = p.x + nx * minD;
        ball.y = p.y + ny * minD;
        if (ball.passTo === p && speed < 750) {
          ball.owner = p;
          ball.passTo = null;
          ball.vx = 0;
          ball.vy = 0;
          ball.vz = 0;
          ball.lastTouch = p.team;
          if (p.team === 0) state.controlled = players.indexOf(p);
          return EVENT_NONE;
        }
        if (speed < 200) {
          ball.owner = p;
          ball.passTo = null;
          ball.vx = 0;
          ball.vy = 0;
          ball.vz = 0;
          ball.lastTouch = p.team;
          if (p.team === 0) state.controlled = players.indexOf(p);
          return EVENT_NONE;
        }
        const dot = ball.vx * nx + ball.vy * ny;
        if (dot >= 0) continue; // the ball is already moving away
        if (p.role === 'GK' && speed < 700) {
          ball.owner = p;
          ball.passTo = null;
          ball.vx = 0;
          ball.vy = 0;
          ball.vz = 0;
          ball.lastTouch = p.team;
          if (p.team === 0) state.controlled = players.indexOf(p);
          return EVENT_SAVE;
        }
        ball.vx = (ball.vx - 2 * dot * nx) * 0.45;
        ball.vy = (ball.vy - 2 * dot * ny) * 0.45;
        ball.vz = Math.max(ball.vz, 130);
        ball.passTo = null;
        if (p.role === 'GK') {
          // A keeper's parry goes wide to the wings, not straight back to the shooter.
          ball.vy += (ball.y < PITCH.height / 2 ? -1 : 1) * 220;
          return EVENT_SAVE;
        }
        return EVENT_NONE;
      }
    }
    return EVENT_NONE;
  }

  function onGoal() {
    const scoringTeam = state.ball.x < PITCH.width / 2 ? 1 : 0; // left goal is blue's attacking goal, right goal is red's
    state.score[scoringTeam] += 1;
    state.lastGoalTeam = scoringTeam;
    state.phase = PHASE_GOAL;
    state.phaseTimer = GOAL_CELEBRATION_SECONDS;
    state.crowd = 1;
    return EVENT_GOAL;
  }

  /** Advance the world one fixed step. `input` is null on the title screen. */
  function step(dt, input, humanPlays) {
    let events = EVENT_NONE;
    state.crowd = Math.max(0.25, state.crowd - dt * 0.12);
    state.stealTimer = Math.max(0, state.stealTimer - dt);

    if (state.phase === PHASE_FULLTIME) {
      stepBall(dt);
      return events;
    }
    if (state.phase === PHASE_GOAL) {
      state.phaseTimer -= dt;
      stepBall(dt);
      if (state.phaseTimer <= 0) {
        resetPositions(1 - state.lastGoalTeam);
        state.phase = PHASE_KICKOFF;
        state.phaseTimer = KICKOFF_PAUSE_SECONDS;
        events |= EVENT_WHISTLE;
      }
      return events;
    }
    if (state.phase === PHASE_KICKOFF) {
      state.phaseTimer -= dt;
      if (state.phaseTimer <= 0) state.phase = PHASE_PLAY;
      return events;
    }

    // PHASE_PLAY
    state.clock -= dt;
    if (state.clock <= 0) {
      state.clock = 0;
      state.phase = PHASE_FULLTIME;
      state.crowd = 0.9;
      return events | EVENT_FULLTIME | EVENT_WHISTLE;
    }

    const controlledPlayer = players[state.controlled];
    for (let i = 0; i < players.length; i += 1) {
      const p = players[i];
      p.tackleCd = Math.max(0, p.tackleCd - dt);
      p.shootCd = Math.max(0, p.shootCd - dt);
      const isControlled = humanPlays && p === controlledPlayer;
      if (isControlled) {
        const dir = input ? input.direction() : { x: 0, y: 0 };
        const sprint = input ? input.isSprinting() : false;
        if (sprint && (dir.x !== 0 || dir.y !== 0) && p.stamina > 0) {
          p.stamina = Math.max(0, p.stamina - PLAYER.sprintDrain * dt);
        } else {
          p.stamina = Math.min(PLAYER.staminaMax, p.stamina + PLAYER.staminaRegen * dt);
        }
        const speed = speedOf(p, sprint);
        moveToward(p, p.x + dir.x * 100, p.y + dir.y * 100, (dir.x || dir.y) ? speed : 0, dt);
        if (dir.x !== 0 || dir.y !== 0) {
          p.faceX = dir.x;
          p.faceY = dir.y;
        }
        if (input && state.ball.owner === p) {
          const actions = input.takeActions();
          const click = input.takeClick();
          if (actions & 1 || click) {
            const target = click ? { x: click.x, y: click.y } : undefined;
            const result = passBall(p, target ? target.x : undefined, target ? target.y : undefined);
            if (result) {
              events |= result.event;
              state.controlled = players.indexOf(result.target);
            }
          } else if (actions & 2 && p.shootCd <= 0) {
            events |= shootBall(p);
          }
        }
      } else {
        think(p, dt);
        const sprint = state.ball.owner === p;
        if (sprint && p.stamina > 0) p.stamina = Math.max(0, p.stamina - PLAYER.sprintDrain * dt * 0.5);
        else p.stamina = Math.min(PLAYER.staminaMax, p.stamina + PLAYER.staminaRegen * dt);
        moveToward(p, p.aiX, p.aiY, speedOf(p, sprint), dt);
        if (state.ball.owner === p) {
          if (p.aiShoot) {
            p.aiShoot = false;
            events |= shootBall(p);
          } else if (p.aiPass) {
            p.aiPass = false;
            const result = passBall(p);
            if (result && p.team === 0) state.controlled = players.indexOf(result.target);
          }
        }
      }
      p.x = clamp(p.x + p.vx * dt, PLAYER.radius, PITCH.width - PLAYER.radius);
      p.y = clamp(p.y + p.vy * dt, PLAYER.radius, PITCH.height - PLAYER.radius);
    }

    const tackle = tryTackles();
    if (tackle) events |= tackle;
    const ballEvent = stepBall(dt);
    if (ballEvent & EVENT_GOAL) events |= onGoal();

    // Control follows the ball: the nearest red shirt when red do not have it.
    if (!state.ball.owner || state.ball.owner.team !== 0) {
      if (humanPlays) state.controlled = nearestRedToBall();
    }
    return events;
  }

  function reset() {
    state.score = [0, 0];
    state.clock = MATCH_SECONDS;
    state.phase = PHASE_KICKOFF;
    state.phaseTimer = KICKOFF_PAUSE_SECONDS;
    state.lastGoalTeam = -1;
    state.crowd = 0.25;
    state.shots = [0, 0];
    state.passes = [0, 0];
    state.tackles = [0, 0];
    state.stealTimer = 0;
    for (const p of players) p.stamina = PLAYER.staminaMax;
    resetPositions(0);
  }

  reset();
  return { state, step, reset, resetPositions };
}
