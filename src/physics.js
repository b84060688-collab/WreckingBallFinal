export const CONTACT_TIME_SECONDS = 0.035;
export const RESTITUTION = 0.9;
export const GRAVITY = 9.81;
export const PENDULUM_LENGTH = 4.2;
export const SOCCER_BALL_START_X = -2.15;

const PENDULUM_PIVOT = { x: -2.6, y: 0.2 };
const GROUND_Y = 4.8;
const AIR_DRAG = 0.025;
const ROLLING_FRICTION = 0.985;
const FLOOR_RESTITUTION = 0.42;
const ANGULAR_DAMPING = 0.9994;

export const defaultControls = {
  soccerMass: 0.45,
  soccerRadius: 0.11,
  wreckingMass: 800,
  wreckingRadius: 0.4,
  releaseAngle: 45
};

export function createSimulationState(controls) {
  const angle = degreesToRadians(controls.releaseAngle);
  const wrecking = wreckingPosition(angle);
  return {
    running: false,
    paused: false,
    elapsed: 0,
    angle,
    angleVelocity: 0,
    soccer: {
      x: SOCCER_BALL_START_X,
      y: GROUND_Y - controls.soccerRadius,
      vx: 0,
      vy: 0,
      spin: 0
    },
    trail: [wrecking],
    impactFlash: 0,
    lastImpact: null
  };
}

export function resetForControls(state, controls) {
  const next = createSimulationState(controls);
  next.lastImpact = state?.lastImpact ?? null;
  return next;
}

export function stepSimulation(state, controls, dt) {
  const next = cloneState(state);
  if (!next.running || next.paused) {
    next.angle = degreesToRadians(controls.releaseAngle);
    next.trail = pushTrail(next.trail, wreckingPosition(next.angle));
    return next;
  }

  next.elapsed += dt;
  const angleAcceleration = -(GRAVITY / PENDULUM_LENGTH) * Math.sin(next.angle);
  next.angleVelocity = (next.angleVelocity + angleAcceleration * dt) * ANGULAR_DAMPING;
  next.angle += next.angleVelocity * dt;

  integrateSoccerBall(next.soccer, controls, dt);
  resolveWreckingCollision(next, controls);

  next.impactFlash = Math.max(0, next.impactFlash - dt * 3.2);
  next.trail = pushTrail(next.trail, wreckingPosition(next.angle));
  return next;
}

export function getScene(controls, state) {
  const wrecking = wreckingPosition(state.angle);
  const tangential = {
    x: PENDULUM_LENGTH * Math.cos(state.angle) * state.angleVelocity,
    y: PENDULUM_LENGTH * Math.sin(state.angle) * state.angleVelocity
  };
  return {
    pivot: PENDULUM_PIVOT,
    groundY: GROUND_Y,
    wrecking,
    wreckingVelocity: tangential,
    wreckingSpeed: Math.hypot(tangential.x, tangential.y),
    soccer: state.soccer,
    trail: state.trail,
    impactFlash: state.impactFlash
  };
}

export function degreesToRadians(degrees) {
  return (degrees * Math.PI) / 180;
}

function wreckingPosition(angle) {
  return {
    x: PENDULUM_PIVOT.x + Math.sin(angle) * PENDULUM_LENGTH,
    y: PENDULUM_PIVOT.y + Math.cos(angle) * PENDULUM_LENGTH
  };
}

function integrateSoccerBall(ball, controls, dt) {
  ball.vx *= 1 - AIR_DRAG * dt;
  ball.vy += GRAVITY * dt;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;

  const floor = GROUND_Y - controls.soccerRadius;
  if (ball.y >= floor) {
    ball.y = floor;
    if (ball.vy > 0.08) ball.vy = -ball.vy * FLOOR_RESTITUTION;
    else ball.vy = 0;
    ball.vx *= ROLLING_FRICTION;
  }

  ball.spin += ball.vx * dt / Math.max(controls.soccerRadius, 0.01);
}

function resolveWreckingCollision(state, controls) {
  const ball = state.soccer;
  const wrecking = wreckingPosition(state.angle);
  const wreckingVelocity = {
    x: PENDULUM_LENGTH * Math.cos(state.angle) * state.angleVelocity,
    y: PENDULUM_LENGTH * Math.sin(state.angle) * state.angleVelocity
  };

  const dx = ball.x - wrecking.x;
  const dy = ball.y - wrecking.y;
  const distance = Math.hypot(dx, dy);
  const minDistance = controls.soccerRadius + controls.wreckingRadius;
  if (distance <= 0.0001 || distance >= minDistance) return;

  const nx = dx / distance;
  const ny = dy / distance;
  const penetration = minDistance - distance;
  ball.x += nx * penetration;
  ball.y += ny * penetration;

  const relativeVelocityX = ball.vx - wreckingVelocity.x;
  const relativeVelocityY = ball.vy - wreckingVelocity.y;
  const relativeNormalSpeed = relativeVelocityX * nx + relativeVelocityY * ny;
  if (relativeNormalSpeed >= 0) return;

  const inverseSoccerMass = 1 / controls.soccerMass;
  const inverseWreckingMass = 1 / controls.wreckingMass;
  const impulse = -(1 + RESTITUTION) * relativeNormalSpeed / (inverseSoccerMass + inverseWreckingMass);

  ball.vx += impulse * inverseSoccerMass * nx;
  ball.vy += impulse * inverseSoccerMass * ny;

  const impulseOnWrecking = impulse * inverseWreckingMass;
  const tangentX = Math.cos(state.angle);
  const tangentY = -Math.sin(state.angle);
  state.angleVelocity -= ((impulseOnWrecking * nx * tangentX) + (impulseOnWrecking * ny * tangentY)) / PENDULUM_LENGTH;

  const wreckingSpeed = Math.hypot(wreckingVelocity.x, wreckingVelocity.y);
  state.lastImpact = {
    impulse,
    force: Math.abs(impulse) / CONTACT_TIME_SECONDS,
    wreckingSpeed,
    wreckingSpeedKmh: wreckingSpeed * 3.6,
    time: state.elapsed
  };
  state.impactFlash = 1;
}

function pushTrail(trail, point) {
  const next = [...trail, point];
  if (next.length > 32) next.shift();
  return next;
}

function cloneState(state) {
  return {
    ...state,
    soccer: { ...state.soccer },
    trail: state.trail.map((point) => ({ ...point })),
    lastImpact: state.lastImpact ? { ...state.lastImpact } : null
  };
}
