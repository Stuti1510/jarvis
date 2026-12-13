// Floating geometric shapes behind the whole app. Pure CSS animation,
// pointer-events off, hidden from screen readers, stilled for reduced motion.

type Shape = "triangle" | "hexagon" | "square" | "ring" | "diamond" | "plus";

const SHAPES: { kind: Shape; x: string; y: string; size: number; color: string; dur: number; delay: number; spin: number }[] = [
  { kind: "triangle", x: "6%", y: "18%", size: 64, color: "var(--accent)", dur: 26, delay: 0, spin: 1 },
  { kind: "hexagon", x: "88%", y: "14%", size: 80, color: "#7AA2FF", dur: 32, delay: -6, spin: -1 },
  { kind: "square", x: "12%", y: "72%", size: 44, color: "var(--warm)", dur: 22, delay: -3, spin: 1 },
  { kind: "ring", x: "82%", y: "68%", size: 96, color: "var(--accent)", dur: 36, delay: -12, spin: -1 },
  { kind: "diamond", x: "48%", y: "6%", size: 36, color: "#C38BFF", dur: 24, delay: -8, spin: 1 },
  { kind: "plus", x: "70%", y: "40%", size: 28, color: "var(--warm)", dur: 20, delay: -4, spin: -1 },
  { kind: "hexagon", x: "28%", y: "88%", size: 52, color: "#C38BFF", dur: 30, delay: -15, spin: 1 },
  { kind: "triangle", x: "94%", y: "88%", size: 40, color: "#7AA2FF", dur: 28, delay: -10, spin: -1 },
  { kind: "ring", x: "4%", y: "44%", size: 30, color: "#7AA2FF", dur: 18, delay: -2, spin: 1 },
];

function ShapeSvg({ kind, color }: { kind: Shape; color: string }) {
  const common = { fill: "none", stroke: color, strokeWidth: 1.5, vectorEffect: "non-scaling-stroke" as const };
  switch (kind) {
    case "triangle":
      return <polygon points="50,6 94,86 6,86" {...common} />;
    case "hexagon":
      return <polygon points="50,4 90,27 90,73 50,96 10,73 10,27" {...common} />;
    case "square":
      return <rect x="12" y="12" width="76" height="76" rx="6" {...common} />;
    case "ring":
      return (
        <>
          <circle cx="50" cy="50" r="44" {...common} />
          <circle cx="50" cy="50" r="30" {...common} strokeDasharray="4 6" />
        </>
      );
    case "diamond":
      return <polygon points="50,4 96,50 50,96 4,50" {...common} />;
    case "plus":
      return <path d="M50 10v80M10 50h80" {...common} />;
  }
}

export function GeoField() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-0 overflow-hidden">
      {SHAPES.map((s, i) => (
        <div
          key={i}
          className="geo-float absolute"
          style={{
            left: s.x,
            top: s.y,
            width: s.size,
            height: s.size,
            animationDuration: `${s.dur}s`,
            animationDelay: `${s.delay}s`,
            ["--spin" as string]: s.spin,
          }}
        >
          <svg viewBox="0 0 100 100" width="100%" height="100%" style={{ opacity: 0.32 }}>
            <ShapeSvg kind={s.kind} color={s.color} />
          </svg>
        </div>
      ))}
    </div>
  );
}
