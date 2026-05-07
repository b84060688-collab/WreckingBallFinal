import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CONTACT_TIME_SECONDS,
  RESTITUTION,
  createSimulationState,
  defaultControls,
  getScene,
  resetForControls,
  stepSimulation
} from './physics.js';

const FIXED_STEP = 1 / 240;

const sliderConfig = [
  { key: 'soccerMass', label: 'Soccer mass', min: 0.2, max: 1.2, step: 0.01, unit: 'kg' },
  { key: 'soccerRadius', label: 'Soccer radius', min: 0.08, max: 0.22, step: 0.005, unit: 'm' },
  { key: 'wreckingMass', label: 'Wrecking mass', min: 100, max: 2000, step: 25, unit: 'kg' },
  { key: 'wreckingRadius', label: 'Wrecking radius', min: 0.25, max: 0.8, step: 0.01, unit: 'm' },
  { key: 'releaseAngle', label: 'Release angle', min: 15, max: 70, step: 1, unit: 'deg' }
];

export default function App() {
  const canvasRef = useRef(null);
  const stateRef = useRef(null);
  const accumulatorRef = useRef(0);
  const lastTimeRef = useRef(null);
  const cameraRef = useRef({ x: 0 });
  const [controls, setControls] = useState(defaultControls);
  const [simState, setSimState] = useState(() => createSimulationState(defaultControls));
  const [cameraFollow, setCameraFollow] = useState(true);

  stateRef.current = simState;

  useEffect(() => {
    setSimState((current) => resetForControls(current, controls));
  }, [controls.soccerMass, controls.soccerRadius, controls.wreckingMass, controls.wreckingRadius]);

  useEffect(() => {
    if (!stateRef.current.running) {
      setSimState((current) => resetForControls(current, controls));
    }
  }, [controls.releaseAngle]);

  useEffect(() => {
    let frameId;

    const animate = (time) => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const lastTime = lastTimeRef.current ?? time;
      const elapsed = Math.min(0.08, (time - lastTime) / 1000);
      lastTimeRef.current = time;
      accumulatorRef.current += elapsed;

      let nextState = stateRef.current;
      while (accumulatorRef.current >= FIXED_STEP) {
        nextState = stepSimulation(nextState, controls, FIXED_STEP);
        accumulatorRef.current -= FIXED_STEP;
      }

      if (nextState !== stateRef.current) {
        stateRef.current = nextState;
        setSimState(nextState);
      }

      drawScene(canvas, controls, nextState, cameraFollow, cameraRef);
      frameId = requestAnimationFrame(animate);
    };

    frameId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frameId);
  }, [controls, cameraFollow]);

  const scene = useMemo(() => getScene(controls, simState), [controls, simState]);
  const lastImpact = simState.lastImpact;

  const updateControl = (key, value) => {
    setControls((current) => ({ ...current, [key]: Number(value) }));
  };

  const release = () => {
    accumulatorRef.current = 0;
    setSimState((current) => ({ ...resetForControls(current, controls), running: true, paused: false, lastImpact: null }));
  };

  const reset = () => {
    accumulatorRef.current = 0;
    cameraRef.current = { x: 0 };
    setSimState((current) => ({ ...resetForControls(current, controls), lastImpact: null }));
  };

  const togglePause = () => {
    setSimState((current) => current.running ? { ...current, paused: !current.paused } : current);
  };

  return (
    <main className="app-shell">
      <canvas ref={canvasRef} className="simulation-canvas" aria-label="Wrecking ball soccer ball simulation" />

      <div className="hud-layer">
        <section className="panel controls-panel" aria-label="Simulation controls">
          <div className="panel-heading">
            <span>Controls</span>
            <span className="status-dot" data-running={simState.running && !simState.paused} />
          </div>

          {sliderConfig.map((slider) => (
            <label className="slider-row" key={slider.key}>
              <span>
                {slider.label}
                <strong>{formatValue(controls[slider.key], slider.unit)}</strong>
              </span>
              <input
                type="range"
                min={slider.min}
                max={slider.max}
                step={slider.step}
                value={controls[slider.key]}
                onChange={(event) => updateControl(slider.key, event.target.value)}
              />
            </label>
          ))}

          <div className="button-row">
            <button type="button" onClick={release}>Release</button>
            <button type="button" className="secondary" onClick={togglePause} disabled={!simState.running}>
              {simState.paused ? 'Resume' : 'Pause'}
            </button>
            <button type="button" className="secondary" onClick={reset}>Reset</button>
          </div>

          <label className="toggle-row">
            <input
              type="checkbox"
              checked={cameraFollow}
              onChange={(event) => setCameraFollow(event.target.checked)}
            />
            <span>Follow soccer ball</span>
          </label>
        </section>

        <aside className="panel stats-panel" aria-label="Impact data">
          <div className="panel-heading">Impact data</div>
          <dl>
            <Metric label="Soccer ball" value={`${controls.soccerMass.toFixed(2)} kg / ${controls.soccerRadius.toFixed(3)} m`} />
            <Metric label="Wrecking ball" value={`${Math.round(controls.wreckingMass)} kg / ${controls.wreckingRadius.toFixed(2)} m`} />
            <Metric label="Release angle" value={`${controls.releaseAngle.toFixed(0)} deg`} />
            <Metric label="Current speed" value={`${scene.wreckingSpeed.toFixed(2)} m/s`} />
            <Metric label="Impact speed" value={lastImpact ? `${lastImpact.wreckingSpeed.toFixed(2)} m/s (${lastImpact.wreckingSpeedKmh.toFixed(1)} km/h)` : 'Awaiting collision'} />
            <Metric label="Impulse" value={lastImpact ? `${Math.abs(lastImpact.impulse).toFixed(2)} N*s` : '0.00 N*s'} />
            <Metric label="Est. force" value={lastImpact ? `${Math.round(lastImpact.force).toLocaleString()} N` : '0 N'} />
          </dl>
          <p className="assumption-line">
            Force estimate uses impulse / {CONTACT_TIME_SECONDS.toFixed(3)} s contact time, restitution {RESTITUTION.toFixed(1)}.
          </p>
        </aside>
      </div>
    </main>
  );
}

function Metric({ label, value }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </>
  );
}

function drawScene(canvas, controls, state, cameraFollow, cameraRef) {
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;

  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const scene = getScene(controls, state);
  const scale = Math.min(width / 8.2, height / 5.8);
  const origin = {
    x: width * 0.5 - 0.4 * scale,
    y: Math.min(height * 0.16, 86)
  };
  const desiredCameraX = cameraFollow && state.running
    ? Math.max(0, scene.soccer.x - 0.35)
    : 0;
  cameraRef.current.x += (desiredCameraX - cameraRef.current.x) * 0.08;
  const toCanvas = (point) => ({
    x: origin.x + (point.x - cameraRef.current.x) * scale,
    y: origin.y + point.y * scale
  });

  drawBackground(ctx, width, height, scene.groundY, origin, scale, cameraRef.current.x);

  const pivot = toCanvas(scene.pivot);
  const wrecking = toCanvas(scene.wrecking);
  const soccer = toCanvas(scene.soccer);
  const wreckingRadius = controls.wreckingRadius * scale;
  const soccerRadius = controls.soccerRadius * scale;

  drawTrail(ctx, scene.trail.map(toCanvas));

  ctx.strokeStyle = '#3a4148';
  ctx.lineWidth = Math.max(3, scale * 0.025);
  ctx.beginPath();
  ctx.moveTo(pivot.x, pivot.y);
  ctx.lineTo(wrecking.x, wrecking.y);
  ctx.stroke();

  ctx.fillStyle = '#1f2933';
  ctx.beginPath();
  ctx.arc(pivot.x, pivot.y, 8, 0, Math.PI * 2);
  ctx.fill();

  drawWreckingBall(ctx, wrecking, wreckingRadius, scene.impactFlash);
  drawSoccerBall(ctx, soccer, soccerRadius, scene.soccer.spin);

  if (scene.impactFlash > 0) {
    ctx.save();
    ctx.globalAlpha = scene.impactFlash * 0.35;
    ctx.fillStyle = '#f8c84e';
    ctx.beginPath();
    ctx.arc((wrecking.x + soccer.x) / 2, (wrecking.y + soccer.y) / 2, 50 * scene.impactFlash, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawBackground(ctx, width, height, groundY, origin, scale, cameraX) {
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, '#bfe4ff');
  sky.addColorStop(0.58, '#eef8ff');
  sky.addColorStop(0.58, '#d9e8d1');
  sky.addColorStop(1, '#9ebb85');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  const groundPixel = origin.y + groundY * scale;
  ctx.strokeStyle = '#526b45';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, groundPixel);
  ctx.lineTo(width, groundPixel);
  ctx.stroke();

  ctx.fillStyle = 'rgba(82, 107, 69, 0.18)';
  const dashOffset = -((cameraX * scale) % 48);
  for (let x = dashOffset - 48; x < width + 48; x += 48) {
    ctx.fillRect(x, groundPixel + 18, 28, 2);
  }
}

function drawTrail(ctx, points) {
  points.forEach((point, index) => {
    const alpha = index / Math.max(points.length - 1, 1);
    ctx.fillStyle = `rgba(34, 43, 52, ${alpha * 0.18})`;
    ctx.beginPath();
    ctx.arc(point.x, point.y, 7 + alpha * 8, 0, Math.PI * 2);
    ctx.fill();
  });
}

function drawWreckingBall(ctx, center, radius, flash) {
  const gradient = ctx.createRadialGradient(center.x - radius * 0.35, center.y - radius * 0.35, radius * 0.1, center.x, center.y, radius);
  gradient.addColorStop(0, '#96a0aa');
  gradient.addColorStop(0.55, '#4f5a64');
  gradient.addColorStop(1, '#202932');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = Math.max(2, radius * 0.07);
  ctx.strokeStyle = flash > 0 ? '#f4c542' : '#111820';
  ctx.stroke();
}

function drawSoccerBall(ctx, center, radius, spin) {
  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.rotate(spin);
  ctx.fillStyle = '#f8fbff';
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1e2933';
  ctx.lineWidth = Math.max(1.5, radius * 0.08);
  ctx.stroke();

  ctx.fillStyle = '#1e2933';
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const angle = -Math.PI / 2 + i * (Math.PI * 2 / 5);
    const pointRadius = i % 2 === 0 ? radius * 0.26 : radius * 0.12;
    const x = Math.cos(angle) * pointRadius;
    const y = Math.sin(angle) * pointRadius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();

  for (let i = 0; i < 6; i++) {
    const angle = i * Math.PI / 3;
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle) * radius * 0.34, Math.sin(angle) * radius * 0.34);
    ctx.lineTo(Math.cos(angle) * radius * 0.86, Math.sin(angle) * radius * 0.86);
    ctx.stroke();
  }
  ctx.restore();
}

function formatValue(value, unit) {
  if (unit === 'kg' && value > 20) return `${Math.round(value)} ${unit}`;
  if (unit === 'deg') return `${value.toFixed(0)} ${unit}`;
  return `${value.toFixed(unit === 'm' ? 3 : 2)} ${unit}`;
}
