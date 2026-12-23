export function Stool({ x, ground, width, height }: { x: number; ground: number; width: number; height: number }) {
  return (
    <g
      data-part="stool"
      transform={`translate(${x} ${ground - height})`}
      stroke="#472c27"
      strokeWidth={width * 0.017}
      strokeLinejoin="round"
    >
      {[-1, 1].map((side) => (
        <path
          key={side}
          fill="#955034"
          transform={`scale(${side} 1)`}
          d={`M${width * 0.26} 0 h${width * 0.1} L${width * 0.44} ${height} h${-width * 0.1}Z`}
        />
      ))}
      <rect x={-width / 2} y={-width * 0.05} width={width} height={width * 0.11} rx={width * 0.04} fill="#dc9352" />
    </g>
  );
}
