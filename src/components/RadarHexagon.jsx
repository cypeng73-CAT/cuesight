import React from 'react';

export default function RadarHexagon({ radar = [] }) {
  if (!radar.length) return null;

  const size = 184;
  const cx = size / 2;
  const cy = size / 2;
  const maxR = 58;

  const pointAt = (idx, ratio) => {
    const angle = -Math.PI / 2 + (idx * Math.PI * 2) / radar.length;
    return {
      x: cx + Math.cos(angle) * maxR * ratio,
      y: cy + Math.sin(angle) * maxR * ratio,
    };
  };

  const polyString = (ratios) =>
    ratios
      .map((r, i) => {
        const p = pointAt(i, r);
        return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      })
      .join(' ');

  return (
    <svg
      className="radar-svg"
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      aria-label="六维出杆生物力学雷达图"
    >
      {[0.35, 0.68, 1.0].map((ring) => (
        <polygon
          key={ring}
          className="radar-grid"
          points={polyString(radar.map(() => ring))}
          fill="none"
          strokeWidth="1"
        />
      ))}

      {radar.map((item, i) => {
        const end = pointAt(i, 1);
        return (
          <line
            key={item.key}
            className="radar-spoke"
            x1={cx}
            y1={cy}
            x2={end.x}
            y2={end.y}
            strokeWidth="1"
          />
        );
      })}

      {/* Pro 90-point benchmark ring */}
      <polygon
        className="radar-bench"
        points={polyString(radar.map(() => 0.9))}
        fill="none"
        strokeWidth="1.2"
        strokeDasharray="3 3"
      />

      {/* User score polygon */}
      <polygon
        className="radar-area"
        points={polyString(radar.map((d) => Math.max(0.15, d.score / 100)))}
        strokeWidth="2"
      />

      {radar.map((item, i) => {
        const pt = pointAt(i, Math.max(0.15, item.score / 100));
        const lbl = pointAt(i, 1.32);
        return (
          <g key={item.key}>
            <circle className="radar-dot" cx={pt.x} cy={pt.y} r="3" />
            <text className="radar-label" x={lbl.x} y={lbl.y + 4} textAnchor="middle" fontSize="11" fontWeight="600">
              {item.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
