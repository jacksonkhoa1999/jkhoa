interface SkillRadarAxis {
  topic: string;
  shortLabel: string;
  score: number;
  sampleSize: number;
}

interface SkillRadarProps {
  axes: SkillRadarAxis[];
  onSelectTopic?: (topic: string) => void;
}

export function SkillRadar({ axes, onSelectTopic }: SkillRadarProps) {
  const cx = 160;
  const cy = 148;
  const maxR = 96;
  const count = axes.length;

  const pointAt = (index: number, ratio: number) => {
    const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
    return {
      x: cx + Math.cos(angle) * maxR * ratio,
      y: cy + Math.sin(angle) * maxR * ratio,
    };
  };

  const rings = [0.25, 0.5, 0.75, 1];
  const dataPoints = axes.map((a, idx) => pointAt(idx, a.score / 100));
  const polygonPoints = dataPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  return (
    <div className="flex flex-col items-center">
      <svg
        viewBox="0 0 320 296"
        className="w-full max-w-[320px] select-none"
        role="img"
        aria-label="Biểu đồ năng lực 5 kỹ năng tiếng Anh"
      >
        {/* Concentric pentagon grid */}
        {rings.map((r) => {
          const pts = axes
            .map((_, idx) => {
              const p = pointAt(idx, r);
              return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
            })
            .join(' ');
          return (
            <polygon
              key={r}
              points={pts}
              fill="none"
              className="stroke-slate-200 dark:stroke-slate-700"
              strokeWidth={r === 1 ? 1.2 : 1}
              strokeDasharray={r === 1 ? undefined : '3 3'}
            />
          );
        })}

        {/* Axis spokes */}
        {axes.map((axis, idx) => {
          const edge = pointAt(idx, 1);
          return (
            <line
              key={axis.topic}
              x1={cx}
              y1={cy}
              x2={edge.x}
              y2={edge.y}
              className="stroke-slate-200 dark:stroke-slate-700"
              strokeWidth="1"
            />
          );
        })}

        {/* Mastery polygon */}
        {axes.some((a) => a.score > 0) && (
          <polygon
            points={polygonPoints}
            className="fill-blue-600/18 stroke-blue-600 dark:fill-blue-400/20 dark:stroke-blue-400"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
        )}

        {/* Vertices and labels */}
        {axes.map((axis, idx) => {
          const pt = dataPoints[idx];
          const labelPt = pointAt(idx, 1.24);
          const isEmpty = axis.sampleSize === 0;
          const isLow = !isEmpty && axis.score < 65;
          return (
            <g
              key={axis.topic}
              className={onSelectTopic ? 'cursor-pointer' : ''}
              onClick={() => onSelectTopic?.(axis.topic)}
            >
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isEmpty ? '3.5' : '4.5'}
                className={
                  isEmpty
                    ? 'fill-slate-300 stroke-white dark:fill-slate-600 dark:stroke-slate-900'
                    : isLow
                      ? 'fill-amber-500 stroke-white dark:stroke-slate-900'
                      : 'fill-blue-600 stroke-white dark:fill-blue-400 dark:stroke-slate-900'
                }
                strokeWidth="2"
              />
              <text
                x={labelPt.x}
                y={labelPt.y - 4}
                textAnchor="middle"
                className="fill-slate-700 text-[11px] font-semibold dark:fill-slate-200"
              >
                {axis.shortLabel}
              </text>
              <text
                x={labelPt.x}
                y={labelPt.y + 10}
                textAnchor="middle"
                className={`font-mono-num text-[11px] font-bold ${
                  isEmpty
                    ? 'fill-slate-400 dark:fill-slate-500'
                    : isLow
                      ? 'fill-amber-600 dark:fill-amber-400'
                      : 'fill-blue-600 dark:fill-blue-400'
                }`}
              >
                {axis.score}%
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
