/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from "react";
import { BlackScholesInput } from "../types";
import { HelpCircle, RefreshCw, Layers, Compass, BarChart, Play, Pause } from "lucide-react";

interface VolatilitySurface3DProps {
  params: BlackScholesInput;
  minMaturity?: number;
  maxMaturity?: number;
}

interface Point3D {
  strike: number;
  maturity: number;
  iv: number;
}

interface ProjectedPoint {
  x: number;
  y: number;
  depth: number;
  original: Point3D;
}

interface Quad {
  points: ProjectedPoint[];
  avgDepth: number;
  color: string;
  original: {
    strike: number;
    maturity: number;
    iv: number;
  };
}

export default function VolatilitySurface3D({ params, minMaturity = 0.1, maxMaturity = 2.5 }: VolatilitySurface3DProps) {
  // Yaw (horizontal rot) and Pitch (vertical rot) in degrees
  const [yawDeg, setYawDeg] = useState<number>(-45);
  const [pitchDeg, setPitchDeg] = useState<number>(30);
  const [hoveredQuad, setHoveredQuad] = useState<Quad | null>(null);

  // Mouse / Touch 3D Interactive Orbit Drag State
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [startAngles, setStartAngles] = useState({ yaw: -45, pitch: 30 });

  // Auto-rotation engine state (default: True to provide dynamic immersive experience)
  const [isAutoRotating, setIsAutoRotating] = useState<boolean>(true);

  useEffect(() => {
    if (!isAutoRotating || isDragging) return;

    let animId: number;
    let lastTime = performance.now();

    const animate = (time: number) => {
      const delta = time - lastTime;
      lastTime = time;

      // 12 degrees per second yields a perfect slow 30-second full rotation cycle
      const speed = 12;
      const step = (speed * delta) / 1000;

      setYawDeg((prev) => {
        let next = prev + step;
        if (next > 180) next -= 360;
        if (next < -180) next += 360;
        return Number(next.toFixed(2));
      });

      animId = requestAnimationFrame(animate);
    };

    animId = requestAnimationFrame(animate);
    return () => {
      cancelAnimationFrame(animId);
    };
  }, [isAutoRotating, isDragging]);

  const handleMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    setIsDragging(true);
    setDragStart({ x: e.clientX, y: e.clientY });
    setStartAngles({ yaw: yawDeg, pitch: pitchDeg });
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!isDragging) return;
    const dx = e.clientX - dragStart.x;
    const dy = e.clientY - dragStart.y;
    
    // Sensitivity factor mapping screen pixels to rotation degrees
    const sensitivity = 0.55;
    let newYaw = startAngles.yaw + dx * sensitivity;
    let newPitch = startAngles.pitch - dy * sensitivity;

    // Standardize Yaw to [-180, 180] degrees range
    while (newYaw > 180) newYaw -= 360;
    while (newYaw < -180) newYaw += 360;

    // Clamp Pitch safely to [5, 85] degrees interval
    newPitch = Math.max(5, Math.min(85, newPitch));

    setYawDeg(Math.round(newYaw));
    setPitchDeg(Math.round(newPitch));
  };

  const handleMouseUpOrLeave = () => {
    setIsDragging(false);
  };

  const handleTouchStart = (e: React.TouchEvent<SVGSVGElement>) => {
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    setIsDragging(true);
    setDragStart({ x: touch.clientX, y: touch.clientY });
    setStartAngles({ yaw: yawDeg, pitch: pitchDeg });
  };

  const handleTouchMove = (e: React.TouchEvent<SVGSVGElement>) => {
    if (!isDragging || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dx = touch.clientX - dragStart.x;
    const dy = touch.clientY - dragStart.y;

    const sensitivity = 0.55;
    let newYaw = startAngles.yaw + dx * sensitivity;
    let newPitch = startAngles.pitch - dy * sensitivity;

    while (newYaw > 180) newYaw -= 360;
    while (newYaw < -180) newYaw += 360;

    newPitch = Math.max(5, Math.min(85, newPitch));

    setYawDeg(Math.round(newYaw));
    setPitchDeg(Math.round(newPitch));
  };

  // SVG Size Parameters
  const svgWidth = 560;
  const svgHeight = 360;
  const centerX = svgWidth / 2;
  const centerY = svgHeight / 2 + 10;

  const yaw = (yawDeg * Math.PI) / 180;
  const pitch = (pitchDeg * Math.PI) / 180;

  // Grid Resolution
  const strikeSteps = 14;
  const maturitySteps = 14;

  const minK = Math.max(10, Math.round(params.spotPrice * 0.5));
  const maxK = Math.round(params.spotPrice * 1.5);
  const minT = minMaturity;
  const maxT = maxMaturity;

  // Local volatility function designed to emulate the standard Equity Vol Smirk/Smile
  // & the term maturity structure decay.
  const calculateLocalIV = (strikePrice: number, maturityYears: number) => {
    const S = params.spotPrice;
    const baseIV = params.volatility;

    const ratio = strikePrice / S;
    const logMoneyness = Math.log(ratio);
    const termFactor = Math.sqrt(maturityYears);

    // Smile coefficient (parabolic curvature representing out-of-the-money fat tails)
    const smileFactor = 0.35 * Math.pow(logMoneyness / (baseIV * termFactor + 0.05), 2);
    // Skew coefficient (downward sloping smirk showing OTM put protective premiums)
    const skewFactor = -0.16 * (logMoneyness / (baseIV * termFactor + 0.05));
    // Expiration term decay of smile curvature (smiles flatten out on long maturity bounds)
    const decayFactor = 0.04 * maturityYears;

    let res = baseIV + (smileFactor + skewFactor) * Math.exp(-0.35 * maturityYears) - decayFactor;
    return Math.max(0.08, Math.min(1.60, res));
  };

  // Pre-generate grid points and determine Z boundaries
  const surfaceGrid = useMemo(() => {
    const grid: Point3D[][] = [];
    let minIV = 99.0;
    let maxIV = 0.0;

    for (let j = 0; j <= maturitySteps; j++) {
      const maturityVal = minT + (j / maturitySteps) * (maxT - minT);
      const row: Point3D[] = [];

      for (let i = 0; i <= strikeSteps; i++) {
        const strikeVal = minK + (i / strikeSteps) * (maxK - minK);
        const ivVal = calculateLocalIV(strikeVal, maturityVal);
        
        if (ivVal < minIV) minIV = ivVal;
        if (ivVal > maxIV) maxIV = ivVal;

        row.push({
          strike: strikeVal,
          maturity: maturityVal,
          iv: ivVal,
        });
      }
      grid.push(row);
    }

    return { grid, minIV, maxIV };
  }, [params.spotPrice, params.volatility, strikeSteps, maturitySteps, minK, maxK, minT, maxT]);

  // Project points and create rendered graphics components
  const { renderedQuads, projectedAxisLines } = useMemo(() => {
    const grid = surfaceGrid.grid;
    const minIV = surfaceGrid.minIV;
    const maxIV = surfaceGrid.maxIV;

    const projectPoint = (p: Point3D): ProjectedPoint => {
      // Normalize values to standard visual box boundaries [-1, 1]
      const x = ((p.strike - minK) / (maxK - minK || 1)) * 2 - 1;
      const y = ((p.maturity - minT) / (maxT - minT || 1)) * 2 - 1;
      const z = ((p.iv - minIV) / (maxIV - minIV || 1)) * 2 - 1;

      // 3D Box scaling constants
      const sizeX = 140;
      const sizeY = 140;
      const sizeZ = 75; // surface height scale

      const x3d = x * sizeX;
      const y3d = y * sizeY;
      const z3d = z * sizeZ;

      // 3D Rotations (Yaw / Pitch)
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const xx = x3d * cosY - y3d * sinY;
      const yy = x3d * sinY + y3d * cosY;
      const zz = z3d;

      const cosP = Math.cos(pitch);
      const sinP = Math.sin(pitch);
      const px = xx;
      const py = yy * cosP - zz * sinP;
      const pz = yy * sinP + zz * cosP;

      return {
        x: centerX + px,
        y: centerY - py,
        depth: pz,
        original: p,
      };
    };

    // Project grid intersections first
    const projectedGrid: ProjectedPoint[][] = grid.map((row) => row.map(projectPoint));

    // Colors mapping helper representing option desk risk spectrum (teal/cyan to deep purple/indigo)
    const getQuadColor = (iv: number) => {
      const range = maxIV - minIV || 0.01;
      const normalizedHeight = (iv - minIV) / range;
      
      // Interpolate colors beautifully: Low IV (deep cyan/teal) -> High IV (bright magenta)
      if (normalizedHeight < 0.25) {
        return `rgba(6, 182, 212, ${0.4 + normalizedHeight * 0.8})`; // Cyan mapping
      }
      if (normalizedHeight < 0.6) {
        return `rgba(16, 185, 129, ${0.4 + (normalizedHeight - 0.25) * 0.8})`; // Emerald mapping
      }
      return `rgba(168, 85, 247, ${0.5 + (normalizedHeight - 0.6) * 0.9})`; // Purple/Amber mapping
    };

    // Calculate individual quad meshes
    const quadsList: Quad[] = [];
    for (let j = 0; j < maturitySteps; j++) {
      for (let i = 0; i < strikeSteps; i++) {
        const p00 = projectedGrid[j][i];
        const p10 = projectedGrid[j][i + 1];
        const p11 = projectedGrid[j + 1][i + 1];
        const p01 = projectedGrid[j + 1][i];

        const avgDepth = (p00.depth + p10.depth + p11.depth + p01.depth) / 4;
        const avgIV = (p00.original.iv + p10.original.iv + p11.original.iv + p01.original.iv) / 4;

        quadsList.push({
          points: [p00, p10, p11, p01],
          avgDepth,
          color: getQuadColor(avgIV),
          original: {
            strike: (p00.original.strike + p11.original.strike) / 2,
            maturity: (p00.original.maturity + p11.original.maturity) / 2,
            iv: avgIV,
          }
        });
      }
    }

    // Sort quads back-to-front via Painter's algorithm
    quadsList.sort((a, b) => a.avgDepth - b.avgDepth);

    // Dynamic 3D bounding box corners coordinate helper
    const projectBoxCorner = (cx: number, cy: number, cz: number) => {
      const sizeX = 140;
      const sizeY = 140;
      const sizeZ = 75;

      const xRot = cx * sizeX;
      const yRot = cy * sizeY;
      const zRot = cz * sizeZ;

      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const x1 = xRot * cosY - yRot * sinY;
      const y1 = xRot * sinY + yRot * cosY;
      const z1 = zRot;

      const cosP = Math.cos(pitch);
      const sinP = Math.sin(pitch);
      const x2 = x1;
      const y2 = y1 * cosP - z1 * sinP;

      return {
        x: centerX + x2,
        y: centerY - y2,
      };
    };

    const boundingAxes = {
      // Coordinate grid lines for Strikes, Maturities & IV
      strikeAxis: [projectBoxCorner(-1, -1, -1), projectBoxCorner(1, -1, -1)],
      maturityAxis: [projectBoxCorner(-1, -1, -1), projectBoxCorner(-1, 1, -1)],
      ivAxis: [projectBoxCorner(-1, -1, -1), projectBoxCorner(-1, -1, 1)],
      indicators: {
        strikeLabelPos: projectBoxCorner(0, -1.2, -1.1),
        maturityLabelPos: projectBoxCorner(-1.25, 0, -1.1),
        ivLabelPos: projectBoxCorner(-1.2, -1.2, 0.4),
      }
    };

    return {
      renderedQuads: quadsList,
      projectedAxisLines: boundingAxes,
    };
  }, [surfaceGrid, yaw, pitch, centerX, centerY, minK, maxK, minT, maxT, strikeSteps, maturitySteps]);

  const activeHoverDetails = hoveredQuad ? hoveredQuad.original : null;

  return (
    <div className="bg-[#0f0f0f] border border-white/10 rounded-xl p-5 space-y-4" id="bsm-3d-volatility-surface">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <h3 className="text-xs font-semibold text-white uppercase tracking-widest flex items-center gap-1.5 font-sans">
            <Layers className="w-4 h-4 text-cyan-400" />
            3D Implied Volatility Surface Analyser
          </h3>
          <p className="text-[11px] text-white/40">Visualizing the volatility smirk, smile topology, and maturity term structures instantly.</p>
        </div>

        {/* Sync Indicator */}
        <div className="flex items-center gap-2 bg-[#050505] px-2.5 py-1 rounded border border-white/5 font-mono text-[9px] text-white/45 self-start">
          <RefreshCw className="w-3 h-3 text-cyan-400 animate-spin" />
          <span>Calculated: {(params.volatility * 100).toFixed(0)}% base IV</span>
        </div>
      </div>

      {/* Grid Layout containing chart view & sidebar details */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
        
        {/* Left Side HUD info Panel */}
        <div className="lg:col-span-3 space-y-4">
          
          {/* Active Hover Coordinate display HUD */}
          <div className="bg-[#050505] border border-white/10 p-3.5 rounded-lg space-y-2.5 min-h-[142px] flex flex-col justify-between">
            <span className="text-[10px] uppercase font-mono text-cyan-400/80 tracking-wider font-bold block flex items-center gap-1">
              <Compass className="w-3.5 h-3.5" />
              Surface Inspector
            </span>
            {activeHoverDetails ? (
              <div className="space-y-1.5 font-mono text-xs">
                <div className="flex justify-between border-b border-white/5 pb-1">
                  <span className="text-white/30">Strike (K):</span>
                  <span className="text-white font-bold">${activeHoverDetails.strike.toFixed(1)}</span>
                </div>
                <div className="flex justify-between border-b border-white/5 pb-1">
                  <span className="text-white/30">Maturity (T):</span>
                  <span className="text-white font-bold">{activeHoverDetails.maturity.toFixed(1)}y</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/30">Implied Vol (σ):</span>
                  <span className="text-cyan-400 font-extrabold">{(activeHoverDetails.iv * 100).toFixed(1)}%</span>
                </div>
              </div>
            ) : (
              <p className="text-[10px] text-white/30 leading-relaxed font-sans">
                Hover over the surface quads to evaluate exact implied volatility smirk parameters along strike skew & time decay.
              </p>
            )}
            {activeHoverDetails && (
              <span className="text-[8px] font-mono text-white/20 block text-right">Interactive SVG</span>
            )}
          </div>

          {/* Interactive Rotations Controls */}
          <div className="bg-[#050505] border border-white/5 p-3 rounded-lg space-y-3">
            <div className="flex justify-between items-center border-b border-white/5 pb-2">
              <span className="text-[9.5px] uppercase font-mono text-white/40 tracking-widest font-bold block">
                3D Viewport angles
              </span>
              <button
                type="button"
                onClick={() => setIsAutoRotating(!isAutoRotating)}
                className={`flex items-center gap-1.5 py-1 px-2 rounded text-[8.5px] font-mono font-bold border transition-all cursor-pointer select-none ${
                  isAutoRotating
                    ? "bg-cyan-500/15 border-cyan-500/40 text-cyan-400 font-extrabold shadow-[0_0_8px_rgba(6,182,212,0.1)]"
                    : "bg-white/5 border-white/10 text-white/50 hover:text-white"
                }`}
              >
                {isAutoRotating ? (
                  <>
                    <Pause className="w-2.5 h-2.5 text-cyan-400" />
                    <span>PAUSE AUTO</span>
                  </>
                ) : (
                  <>
                    <Play className="w-2.5 h-2.5 text-white/50" />
                    <span>PLAY AUTO</span>
                  </>
                )}
              </button>
            </div>
            <div className="space-y-2">
              {/* Yaw Control */}
              <div className="space-y-1">
                <div className="flex justify-between text-[9.5px] text-white/50 font-mono">
                  <span>Yaw (Rotation)</span>
                  <span>{yawDeg}°</span>
                </div>
                <input
                  type="range"
                  min="-180"
                  max="180"
                  value={yawDeg}
                  onChange={(e) => setYawDeg(parseInt(e.target.value))}
                  className="w-full accent-cyan-500 h-1 bg-[#121212] rounded appearance-none cursor-pointer"
                />
              </div>

              {/* Pitch Control */}
              <div className="space-y-1">
                <div className="flex justify-between text-[9.5px] text-white/50 font-mono">
                  <span>Pitch (Tilt)</span>
                  <span>{pitchDeg}°</span>
                </div>
                <input
                  type="range"
                  min="5"
                  max="85"
                  value={pitchDeg}
                  onChange={(e) => setPitchDeg(parseInt(e.target.value))}
                  className="w-full accent-cyan-500 h-1 bg-[#121212] rounded appearance-none cursor-pointer"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right Side 3D Surface Canvas */}
        <div className="lg:col-span-9 flex items-center justify-center bg-[#070707]/30 border border-white/5 rounded-xl p-2 relative overflow-hidden">
          <div className="absolute top-3 left-3 flex items-center gap-1 text-[8.5px] uppercase font-mono text-white/30 tracking-wider">
            <BarChart className="w-3.5 h-3.5 text-[#a855f7]/60" />
            Z: Volatility Skew smile topology
          </div>

          <div className="absolute top-3 right-3 flex items-center gap-1.5 text-[8.5px] uppercase font-mono text-cyan-400 border border-cyan-500/20 bg-cyan-500/10 px-2 py-0.5 rounded pointer-events-none select-none">
            <Compass className={`w-3.5 h-3.5 ${isAutoRotating ? "animate-spin" : "animate-pulse"}`} style={{ animationDuration: isAutoRotating ? "8s" : "2s" }} />
            <span>{isAutoRotating ? "AUTO-ROTATING (DRAG TO ORBIT)" : "DRAG TO ORBIT"}</span>
          </div>

          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            width="100%"
            height="100%"
            className={`overflow-visible select-none max-w-[560px] touch-none transition-shadow ${
              isDragging ? "cursor-grabbing" : "cursor-grab"
            }`}
            id="volsurface-3d-svg"
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUpOrLeave}
            onMouseLeave={handleMouseUpOrLeave}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleMouseUpOrLeave}
          >
            {/* Draw 3D coordinate frame axes lines */}
            <g opacity="0.30" stroke="rgba(255,255,255,0.8)" strokeWidth="1">
              {/* Strike axis */}
              <line
                x1={projectedAxisLines.strikeAxis[0].x}
                y1={projectedAxisLines.strikeAxis[0].y}
                x2={projectedAxisLines.strikeAxis[1].x}
                y2={projectedAxisLines.strikeAxis[1].y}
                stroke="#10b981"
                strokeWidth="1.5"
              />
              {/* Maturity axis */}
              <line
                x1={projectedAxisLines.maturityAxis[0].x}
                y1={projectedAxisLines.maturityAxis[0].y}
                x2={projectedAxisLines.maturityAxis[1].x}
                y2={projectedAxisLines.maturityAxis[1].y}
                stroke="#38bdf8"
                strokeWidth="1.5"
              />
              {/* IV height axis */}
              <line
                x1={projectedAxisLines.ivAxis[0].x}
                y1={projectedAxisLines.ivAxis[0].y}
                x2={projectedAxisLines.ivAxis[1].x}
                y2={projectedAxisLines.ivAxis[1].y}
                stroke="#a855f7"
                strokeWidth="1.5"
              />
            </g>

            {/* Axes Labels */}
            <g className="text-[10px] font-mono font-bold fill-white/40">
              <text
                x={projectedAxisLines.indicators.strikeLabelPos.x}
                y={projectedAxisLines.indicators.strikeLabelPos.y}
                textAnchor="middle"
                className="fill-emerald-400"
              >
                Strike (K) →
              </text>
              <text
                x={projectedAxisLines.indicators.maturityLabelPos.x}
                y={projectedAxisLines.indicators.maturityLabelPos.y}
                textAnchor="middle"
                className="fill-sky-450"
              >
                ← Maturity (T)
              </text>
              <text
                x={projectedAxisLines.indicators.ivLabelPos.x}
                y={projectedAxisLines.indicators.ivLabelPos.y}
                textAnchor="middle"
                className="fill-[#a855f7]"
              >
                Implied Vol (σ) ↑
              </text>
            </g>

            {/* Render Surface polygon quads */}
            <g id="surface-mesh">
              {renderedQuads.map((quad, idx) => {
                const pathData = `M ${quad.points[0].x.toFixed(1)} ${quad.points[0].y.toFixed(1)} 
                                  L ${quad.points[1].x.toFixed(1)} ${quad.points[1].y.toFixed(1)} 
                                  L ${quad.points[2].x.toFixed(1)} ${quad.points[2].y.toFixed(1)} 
                                  L ${quad.points[3].x.toFixed(1)} ${quad.points[3].y.toFixed(1)} Z`;

                const isHovered = hoveredQuad === quad;

                return (
                  <path
                    key={`mesh-quad-${idx}`}
                    d={pathData}
                    fill={quad.color}
                    stroke="rgba(255,255,255,0.18)"
                    strokeWidth={isHovered ? "1.5" : "0.5"}
                    opacity={isHovered ? 1.0 : 0.8}
                    className="transition-all duration-150 cursor-pointer hover:stroke-cyan-300"
                    onMouseEnter={() => setHoveredQuad(quad)}
                    onMouseLeave={() => setHoveredQuad(null)}
                  />
                );
              })}
            </g>
          </svg>
        </div>
      </div>
    </div>
  );
}
