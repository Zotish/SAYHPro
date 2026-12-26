import type { ReactNode } from "react";

/** How dark a piece is drawn. What comes first is darkest. */
export type RingTone = "dark" | "mid" | "light";

export interface RingPart {
  /** How much of the ring the piece takes, in any unit: pieces are measured against each other. */
  share: number;
  tone?: RingTone;
  /** A colour of its own instead, for pieces that each have a name. */
  color?: string;
}

const STROKE: Record<RingTone, string> = {
  dark: "stroke-em-700",
  mid: "stroke-em-300",
  light: "stroke-em-200",
};

interface RingProps {
  /** Outer width and height, in px. */
  size: number;
  /** Thickness of the ring, in px. */
  stroke: number;
  /** Room left between two pieces, in px along the ring. */
  gap: number;
  parts: RingPart[];
  /** Shown in the middle of the ring. */
  children?: ReactNode;
}

/**
 * A ring cut into pieces, read clockwise from the top. With nothing to show
 * it is an empty grey track.
 */
export default function Ring({ size, stroke, gap, parts, children }: RingProps) {
  const centre = size / 2;
  const radius = centre - stroke / 2 - 2;
  const around = 2 * Math.PI * radius;
  const shown = parts.filter(p => p.share > 0);
  const total = shown.reduce((sum, p) => sum + p.share, 0);
  // A single piece closes the ring: there is nothing to keep it apart from
  const cut = shown.length > 1 ? gap : 0;

  let from = 0;
  const arcs = shown.map((p, i) => {
    const length = (p.share / total) * around;
    const arc = (
      <circle
        key={i}
        cx={centre}
        cy={centre}
        r={radius}
        className={p.tone && STROKE[p.tone]}
        stroke={p.color}
        strokeDasharray={`${Math.max(1, length - cut)} ${around}`}
        strokeDashoffset={-(from + cut / 2)}
      />
    );
    from += length;
    return arc;
  });

  return (
    <span className="relative block flex-shrink-0" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} className="block" aria-hidden>
        <g fill="none" strokeWidth={stroke} transform={`rotate(-90 ${centre} ${centre})`}>
          {arcs.length > 0 ? arcs : <circle cx={centre} cy={centre} r={radius} className="stroke-nv-100" />}
        </g>
      </svg>
      {children !== undefined && (
        <span className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</span>
      )}
    </span>
  );
}
