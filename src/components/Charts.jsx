export function MiniBarChart({ data, color = "#4f46e5", height = 170 }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="flex items-end gap-3" style={{ height }}>
      {data.map((d, i) => (
        <div key={i} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{d.display || d.value}</span>
          <div
            className="w-full rounded-t-lg transition-all"
            style={{ height: `${Math.max(4, (d.value / max) * (height - 40))}px`, background: d.color || color }}
          />
          <span className="text-xs text-slate-400">{d.label}</span>
        </div>
      ))}
    </div>
  );
}

export function MiniLineChart({ data, color = "#4f46e5", height = 170 }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const min = Math.min(0, ...data.map((d) => d.value));
  const w = 100, h = 100;
  const pts = data.map((d, i) => {
    const x = data.length === 1 ? w / 2 : (i / (data.length - 1)) * w;
    const y = h - ((d.value - min) / (max - min || 1)) * h;
    return `${x},${y}`;
  });
  return (
    <div style={{ height }} className="relative">
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="w-full h-full">
        <polyline points={pts.join(" ")} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
        {data.map((d, i) => {
          const [x, y] = pts[i].split(",");
          return <circle key={i} cx={x} cy={y} r="1.6" fill={color} />;
        })}
      </svg>
      <div className="flex justify-between mt-2">
        {data.map((d, i) => (
          <span key={i} className="text-xs text-slate-400">{d.label}</span>
        ))}
      </div>
    </div>
  );
}

export function LegendBars({ data }) {
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  return (
    <div className="space-y-3">
      {data.map((d, i) => (
        <div key={i}>
          <div className="flex items-center justify-between text-xs mb-1">
            <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
              <span className="w-2 h-2 rounded-full" style={{ background: d.color }} />
              {d.label}
            </span>
            <span className="font-medium text-slate-600 dark:text-slate-300">{d.value}</span>
          </div>
          <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div className="h-full rounded-full" style={{ width: `${(d.value / total) * 100}%`, background: d.color }} />
          </div>
        </div>
      ))}
    </div>
  );
}
