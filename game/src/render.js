// Everything the eye sees: the striped pitch and its markings, the crowd ring,
// the two kits, a ball that lifts off the grass, and the scoreboard. The
// renderer never changes the world; it only paints a state.
import { BALL, CANVAS, CROWD, MATCH_SECONDS, PITCH, PLAYER, TEAMS } from './config.js';
import { PHASE_FULLTIME, PHASE_GOAL, PHASE_KICKOFF } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const STRIPES = 10;
const CROWD_COLORS = ['#ffd9a0', '#ffb3a0', '#a0c8ff', '#d8ffb0', '#f0f0f0', '#e8b4d8'];

export function createRenderer(canvas, random) {
  const ctx = canvas.getContext('2d');
  canvas.width = CANVAS.width;
  canvas.height = CANVAS.height;

  // The crowd is fixed per seed: a seat, a shirt colour, a home team to cheer.
  const crowd = [];
  for (let side = 0; side < 4; side += 1) {
    for (let row = 0; row < CROWD.rows; row += 1) {
      for (let i = 0; i < CROWD.perRow; i += 1) {
        const t = (i + 0.5) / CROWD.perRow;
        let x;
        let y;
        if (side === 0) {
          x = PITCH.margin + t * PITCH.width;
          y = 14 + row * 16;
        } else if (side === 1) {
          x = PITCH.margin + t * PITCH.width;
          y = CANVAS.height - 14 - row * 16;
        } else if (side === 2) {
          x = 14 + row * 16;
          y = PITCH.margin + t * PITCH.height;
        } else {
          x = CANVAS.width - 14 - row * 16;
          y = PITCH.margin + t * PITCH.height;
        }
        crowd.push({
          x,
          y,
          color: random.pick(CROWD_COLORS),
          phase: random.range(0, Math.PI * 2),
          team: random.next() < 0.5 ? 0 : 1,
        });
      }
    }
  }

  function drawPitch() {
    const m = PITCH.margin;
    const w = PITCH.width;
    const h = PITCH.height;
    // Mowing stripes.
    for (let i = 0; i < STRIPES; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? '#3da33d' : '#379637';
      ctx.fillRect(m + (i * w) / STRIPES, m, w / STRIPES + 1, h);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = PITCH.lineWidth;
    ctx.strokeRect(m, m, w, h);
    // Halfway line and centre circle.
    ctx.beginPath();
    ctx.moveTo(m + w / 2, m);
    ctx.lineTo(m + w / 2, m + h);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(m + w / 2, m + h / 2, 78, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(m + w / 2, m + h / 2, 5, 0, Math.PI * 2);
    ctx.fill();
    // Penalty and six-yard boxes, both ends.
    for (const side of [0, 1]) {
      const x0 = side === 0 ? m : m + w;
      const dir = side === 0 ? 1 : -1;
      ctx.strokeRect(x0, m + h / 2 - 150, dir * 132, 300);
      ctx.strokeRect(x0, m + h / 2 - 78, dir * 56, 156);
      ctx.beginPath();
      ctx.arc(x0 + dir * 92, m + h / 2, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x0, m + h / 2, 62, -Math.PI / 3, Math.PI / 3);
      ctx.stroke();
    }
    // Corner arcs.
    for (const [cx, cy, a0, a1] of [
      [m, m, 0, Math.PI / 2],
      [m + w, m, Math.PI / 2, Math.PI],
      [m + w, m + h, Math.PI, (Math.PI * 3) / 2],
      [m, m + h, (Math.PI * 3) / 2, Math.PI * 2],
    ]) {
      ctx.beginPath();
      ctx.arc(cx, cy, 14, a0, a1);
      ctx.stroke();
    }
  }

  function drawGoal(side) {
    const m = PITCH.margin;
    const cy = m + PITCH.height / 2;
    const gx = side === 0 ? m : m + PITCH.width;
    const dir = side === 0 ? -1 : 1;
    // Net.
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(gx, cy - PITCH.goalWidth / 2, dir * PITCH.goalDepth, PITCH.goalWidth);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i += 1) {
      ctx.beginPath();
      ctx.moveTo(gx + dir * (PITCH.goalDepth * i) / 4, cy - PITCH.goalWidth / 2);
      ctx.lineTo(gx + dir * (PITCH.goalDepth * i) / 4, cy + PITCH.goalWidth / 2);
      ctx.stroke();
    }
    // Posts and crossbar.
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(gx, cy - PITCH.goalWidth / 2);
    ctx.lineTo(gx + dir * PITCH.goalDepth, cy - PITCH.goalWidth / 2);
    ctx.lineTo(gx + dir * PITCH.goalDepth, cy + PITCH.goalWidth / 2);
    ctx.lineTo(gx, cy + PITCH.goalWidth / 2);
    ctx.stroke();
  }

  function drawCrowd(state, now) {
    const excitement = state.crowd;
    for (const fan of crowd) {
      const cheering = excitement > 0.55 && fan.team === state.lastGoalTeam;
      const jump = cheering ? Math.abs(Math.sin(now / 130 + fan.phase)) * 9 : Math.abs(Math.sin(now / 900 + fan.phase)) * 1.5;
      ctx.fillStyle = fan.color;
      ctx.beginPath();
      ctx.arc(fan.x, fan.y - jump, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawPlayer(player, state, now, isControlled) {
    const m = PITCH.margin;
    const x = m + player.x;
    const y = m + player.y;
    const team = TEAMS[player.team];
    if (isControlled) {
      // A ring under the shirt you drive, plus a stamina bar above it.
      ctx.strokeStyle = '#ffe14d';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, PLAYER.radius + 7, 0, Math.PI * 2);
      ctx.stroke();
      const w = 40;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(x - w / 2, y - PLAYER.radius - 16, w, 6);
      ctx.fillStyle = player.stamina < 25 ? '#ff5a4d' : '#7be07b';
      ctx.fillRect(x - w / 2, y - PLAYER.radius - 16, (w * player.stamina) / 100, 6);
    }
    // Shadow, then the shirt: a circle with a darker ring and a number.
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(x + 3, y + 5, PLAYER.radius, PLAYER.radius * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = team.shirt;
    ctx.beginPath();
    ctx.arc(x, y, PLAYER.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = team.shirtDark;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, PLAYER.radius - 1, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(player.number), x, y + 0.5);
    // A small boot mark showing which way the player faces.
    ctx.fillStyle = team.shorts;
    ctx.beginPath();
    ctx.arc(x + player.faceX * (PLAYER.radius + 3), y + player.faceY * (PLAYER.radius + 3), 3, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawBall(ball) {
    const m = PITCH.margin;
    const x = m + ball.x;
    const y = m + ball.y - ball.z * 0.55;
    const scale = 1 + ball.z / 260;
    // Shadow stays on the grass and shrinks as the ball rises.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(m + ball.x + 2, m + ball.y + 4, BALL.radius * (1 - Math.min(0.5, ball.z / 300)), BALL.radius * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, BALL.radius * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#222222';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, BALL.radius * scale, 0, Math.PI * 2);
    ctx.stroke();
    // Pentagon patches so the ball reads while it flies.
    ctx.fillStyle = '#222222';
    ctx.beginPath();
    ctx.arc(x, y, BALL.radius * 0.38 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x - BALL.radius * 0.55 * scale, y - BALL.radius * 0.45 * scale, 2.2 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + BALL.radius * 0.55 * scale, y + BALL.radius * 0.5 * scale, 2.2 * scale, 0, Math.PI * 2);
    ctx.fill();
  }

  function clockText(seconds) {
    const s = Math.max(0, Math.ceil(seconds));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }

  function drawScoreboard(state) {
    const w = 460;
    const h = 56;
    const x = (CANVAS.width - w) / 2;
    const y = 8;
    ctx.fillStyle = 'rgba(10,16,28,0.88)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Team chips.
    for (const team of [0, 1]) {
      const cx = team === 0 ? x + 92 : x + w - 92;
      ctx.fillStyle = TEAMS[team].shirt;
      ctx.beginPath();
      ctx.arc(cx - 62, y + h / 2, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 17px sans-serif';
      ctx.fillText(TEAMS[team].short, cx, y + h / 2);
    }
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText(`${state.score[0]}  -  ${state.score[1]}`, x + w / 2, y + h / 2 - 2);
    ctx.fillStyle = '#ffe14d';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(clockText(state.clock), x + w / 2, y + h - 12);
    // Small "PANTAI CUP" tag on the board.
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.font = 'bold 10px sans-serif';
    ctx.fillText('PANTAI CUP', x + w / 2, y + 11);
  }

  function drawBanner(text, sub, color) {
    const cx = CANVAS.width / 2;
    const cy = CANVAS.height / 2 - 40;
    ctx.fillStyle = 'rgba(10,16,28,0.82)';
    ctx.beginPath();
    ctx.roundRect(cx - 260, cy - 52, 520, 104, 14);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.font = 'bold 52px sans-serif';
    ctx.fillText(text, cx, cy - 8);
    ctx.fillStyle = '#ffffff';
    ctx.font = '20px sans-serif';
    ctx.fillText(sub, cx, cy + 30);
  }

  function drawHint(state) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const controlled = state.players[state.controlled];
    const hasBall = state.ball.owner === controlled;
    const line = hasBall
      ? 'X / click: pass    C: shoot    Shift: sprint    P: pause'
      : 'WASD / arrows: move    Shift: sprint    get to the ball — yellow ring is you';
    ctx.font = '15px sans-serif';
    const w = ctx.measureText(line).width + 28;
    ctx.fillStyle = 'rgba(10,16,28,0.78)';
    ctx.beginPath();
    ctx.roundRect((CANVAS.width - w) / 2, CANVAS.height - 30, w, 24, 12);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillText(line, CANVAS.width / 2, CANVAS.height - 13);
  }

  function drawTitle(state, best) {
    ctx.fillStyle = 'rgba(8,12,22,0.72)';
    ctx.fillRect(0, 0, CANVAS.width, CANVAS.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe14d';
    ctx.font = 'bold 64px sans-serif';
    ctx.fillText('PANTAI CUP', CANVAS.width / 2, 210);
    ctx.fillStyle = '#ffffff';
    ctx.font = '26px sans-serif';
    ctx.fillText('Merah FC  vs  Biru United', CANVAS.width / 2, 262);
    ctx.font = '18px sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText('A two-minute 5-a-side match. Pass, press, sprint, shoot — watch your stamina.', CANVAS.width / 2, 300);
    ctx.fillText('WASD / arrows to move · Shift to sprint · X or click to pass · C to shoot', CANVAS.width / 2, 330);
    ctx.fillStyle = '#7be07b';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('Press SPACE or click to kick off', CANVAS.width / 2, 392);
    if (best > 0) {
      ctx.fillStyle = '#ffffff';
      ctx.font = '16px sans-serif';
      ctx.fillText(`Best result so far: ${best}`, CANVAS.width / 2, 430);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '14px sans-serif';
    ctx.fillText('Original teams, art and sounds — Pantai Merah vs Teluk Biru', CANVAS.width / 2, 470);
  }

  function drawFullTime(state) {
    ctx.fillStyle = 'rgba(8,12,22,0.78)';
    ctx.fillRect(0, 0, CANVAS.width, CANVAS.height);
    const [a, b] = state.score;
    const result = a > b ? 'MERAH FC WIN!' : b > a ? 'BIRU UNITED WIN!' : 'IT’S A DRAW';
    const color = a > b ? '#ff6b5e' : b > a ? '#6ea8ff' : '#ffe14d';
    drawBanner('FULL TIME', `${TEAMS[0].name} ${a} — ${b} ${TEAMS[1].name}`, color);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px sans-serif';
    ctx.fillText(result, CANVAS.width / 2, CANVAS.height / 2 + 90);
    ctx.font = '18px sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText(`Shots ${state.shots[0]}–${state.shots[1]}   Passes ${state.passes[0]}–${state.passes[1]}   Tackles ${state.tackles[0]}–${state.tackles[1]}`, CANVAS.width / 2, CANVAS.height / 2 + 128);
    ctx.fillStyle = '#7be07b';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText('Press SPACE or R for a rematch', CANVAS.width / 2, CANVAS.height / 2 + 168);
  }

  function draw(state, screen, best, now) {
    ctx.clearRect(0, 0, CANVAS.width, CANVAS.height);
    ctx.fillStyle = '#12351a';
    ctx.fillRect(0, 0, CANVAS.width, CANVAS.height);
    drawCrowd(state, now);
    drawPitch();
    drawGoal(0);
    drawGoal(1);
    // Players sorted by y so the nearer shirt paints over the farther one.
    const order = [...state.players].sort((a, b) => a.y - b.y);
    for (const p of order) {
      drawPlayer(p, state, now, screen === SCREEN_PLAY && state.players[state.controlled] === p);
    }
    drawBall(state.ball);
    drawScoreboard(state);
    if (state.phase === PHASE_GOAL) {
      const scorer = TEAMS[state.lastGoalTeam];
      drawBanner('GOOOL!', `${scorer.name} score — ${state.score[0]} : ${state.score[1]}`, scorer.shirt);
    } else if (state.phase === PHASE_KICKOFF && screen === SCREEN_PLAY) {
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText('Kickoff', CANVAS.width / 2, PITCH.margin + 30);
    }
    if (screen === SCREEN_TITLE) drawTitle(state, best);
    else if (screen === SCREEN_OVER || state.phase === PHASE_FULLTIME) drawFullTime(state);
    else if (screen === SCREEN_PAUSED) {
      ctx.fillStyle = 'rgba(8,12,22,0.6)';
      ctx.fillRect(0, 0, CANVAS.width, CANVAS.height);
      drawBanner('PAUSED', 'Press P or SPACE to resume', '#ffffff');
    } else drawHint(state);
  }

  return { draw, clockText };
}
