// Pantai Cup: every number that tunes the game lives here, so a balance change
// is one edit, never a hunt through the physics or the AI.
export const STEP = 1 / 60;
export const MATCH_SECONDS = 120;
export const GOAL_CELEBRATION_SECONDS = 2.6;
export const KICKOFF_PAUSE_SECONDS = 1.2;

// The pitch, in world units. The canvas adds a crowd ring around it.
export const PITCH = {
  width: 1000,
  height: 620,
  margin: 64, // crowd ring on every side
  goalWidth: 170,
  goalDepth: 34,
  lineWidth: 4,
};

export const CANVAS = {
  width: PITCH.width + PITCH.margin * 2,
  height: PITCH.height + PITCH.margin * 2,
};

// Two fictional clubs. No real club, player or commercial game is named anywhere.
export const TEAMS = [
  {
    id: 0,
    name: 'MERAH FC',
    short: 'MER',
    city: 'Pantai Merah',
    shirt: '#e23b3b',
    shirtDark: '#a91f1f',
    shorts: '#ffffff',
    skin: '#f2c89b',
    attack: 1, // attacks the right-hand goal
    home: true,
  },
  {
    id: 1,
    name: 'BIRU UNITED',
    short: 'BIR',
    city: 'Teluk Biru',
    shirt: '#2f6fe0',
    shirtDark: '#1d4aa8',
    shorts: '#ffffff',
    skin: '#8a5a3b',
    attack: -1, // attacks the left-hand goal
    home: false,
  },
];

export const PLAYER = {
  radius: 15,
  walkSpeed: 205,
  sprintSpeed: 305,
  accel: 1500,
  friction: 6.5,
  kickRange: 30,
  tackleRange: 34,
  tackleCooldown: 0.9,
  staminaMax: 100,
  sprintDrain: 26, // per second while sprinting
  staminaRegen: 15, // per second while not sprinting
  lowStaminaSpeed: 0.72, // speed factor under 25 stamina
};

export const BALL = {
  radius: 9,
  friction: 1.15, // velocity lost per second, rolling
  airFriction: 0.55,
  bounce: 0.62, // off the boards
  gravity: 1500, // pulls a lifted ball back to the grass
  maxSpeed: 980,
  dribbleOffset: 24, // how far ahead of the carrier the ball sits
  passSpeed: 560,
  passLift: 130,
  shootSpeed: 760,
  shootLift: 330,
  shootRange: 300, // AI shoots inside this distance to goal
  chipSpeed: 420,
};

export const AI = {
  thinkEvery: 0.12, // seconds between AI decisions
  pressDistance: 240, // how close a defender gets before pressing
  passPressure: 150, // carrier passes when an opponent is this close
  dribbleLane: 90, // space ahead the carrier wants before dribbling on
  gkRushDistance: 170, // goalkeeper rushes a ball this close to goal
};

export const CROWD = {
  rows: 3,
  perRow: 46,
  cheerSeconds: 2.2,
};
