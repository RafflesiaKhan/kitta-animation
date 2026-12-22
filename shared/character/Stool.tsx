export function Stool({ x, ground, width, height }: { x:number; ground:number; width:number; height:number }) {
  return <g data-part="stool" transform={`translate(${x} ${ground-height})`} stroke="#472c27" strokeWidth={width*.017} strokeLinejoin="round">
    {[-1,1].map(side=><path key={side} fill="#955034" transform={`scale(${side} 1)`}
      d={`M${width*.26} 0 h${width*.1} L${width*.44} ${height} h${-width*.1}Z`}/>)}
    <rect x={-width/2} y={-width*.05} width={width} height={width*.11} rx={width*.04} fill="#dc9352"/>
  </g>;
}
