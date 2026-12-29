/** Drawn scenes for places without a free photo, and the small ones inside the buttons. They move by CSS only. */

const frame = { viewBox: "0 0 400 500", preserveAspectRatio: "xMidYMid slice", "aria-hidden": true, className: "absolute inset-0 size-full" } as const;

function Sky({ id, from, to }: { id: string; from: string; to: string }) {
  return (
    <>
      <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={from} /><stop offset="1" stopColor={to} /></linearGradient></defs>
      <rect width="400" height="500" fill={`url(#${id})`} />
    </>
  );
}

/** Lines of water that run along a path. */
const Flow = ({ d, width = 3, color = "#fffdf8", dash = "26 18", slow = 1 }: { d: string; width?: number; color?: string; dash?: string; slow?: number }) => (
  <path d={d} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeDasharray={dash} className="flow" style={{ animationDuration: `${slow * 1.1}s` }} />
);

const Tree = ({ x, y, s = 1, fill = "#174631" }: { x: number; y: number; s?: number; fill?: string }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}><g className="sway" style={{ animationDelay: `${-(x % 7) * 0.6}s` }}><path d="M-3 0V-34H3V0Z" fill="#4a3a28" /><path d="M0-112C-20-92-34-62-24-38S20-22 26-44 18-94 0-112Z" fill={fill} /></g></g>
);

export function DamScene() {
  const gates = [0, 1, 2, 3, 4];
  return (
    <svg {...frame}>
      <Sky id="dam-sky" from="#f0c48a" to="#f8e8cb" />
      <circle cx="292" cy="96" r="34" fill="#fff4d8" />
      <path d="M0 190C60 120 110 130 160 176S260 90 320 128 380 160 400 150V300H0Z" fill="#8fae90" />
      <path d="M0 226C70 176 130 206 190 214S310 166 400 206V320H0Z" fill="#4f7f62" />
      <rect y="238" width="400" height="60" fill="#b9d3c4" />
      <path d="M0 254H120M170 266H300M60 280H210M310 252H400" stroke="#fffdf8" strokeWidth="2" opacity="0.7" className="glint" />
      <path d="M0 292H400V424H0Z" fill="#a89c86" />
      <path d="M0 280H400V298H0Z" fill="#cfc4ad" />
      {gates.map((i) => (
        <g key={i} transform={`translate(${22 + i * 76} 0)`}>
          <path d="M-12 262H4V424H-16Z" fill="#8b806c" />
          <path d="M8 306H56L60 426H4Z" fill="#dcebe2" />
          {[14, 26, 38, 50].map((x, k) => <Flow key={x} d={`M${x} 308V430`} slow={0.8 + ((i + k) % 3) * 0.2} />)}
        </g>
      ))}
      <path d="M0 416C40 402 70 424 110 412S190 402 230 416 320 402 400 414V500H0Z" fill="#6f9f88" />
      <path d="M0 424C40 408 70 430 110 418S190 408 230 422 320 408 400 420" stroke="#fffdf8" strokeWidth="9" fill="none" opacity="0.85" className="foam" />
      <Flow d="M-20 456C80 440 180 474 420 452" color="#cfe3d8" slow={2} /><Flow d="M-20 482C100 468 220 494 420 478" color="#cfe3d8" slow={2.6} />
    </svg>
  );
}

export function FallsScene() {
  return (
    <svg {...frame}>
      <Sky id="falls-sky" from="#dfe9d8" to="#f6efdc" />
      <path d="M0 120C80 70 150 96 210 82S340 60 400 104V260H0Z" fill="#9dbb9c" />
      {[[34, 176, 1.1], [82, 160, 0.9], [126, 170, 1], [282, 166, 1], [328, 158, 1.15], [374, 176, 1]].map(([x, y, s]) => <Tree key={x} x={x} y={y} s={s} fill="#2c6a4c" />)}
      <path d="M0 160C50 150 110 160 152 168L166 300 140 420H0Z" fill="#4d4a3f" /><path d="M400 158C340 150 300 160 254 168L240 290 268 420H400Z" fill="#5b574a" />
      <path d="M0 236L60 224 96 270 60 320 0 330ZM400 250L346 236 300 290 340 352 400 348Z" fill="#3c3a31" opacity="0.6" />
      <path d="M150 168H256L244 290 272 424H134L164 300Z" fill="#d5e6dc" />
      {[162, 176, 190, 204, 218, 232, 244].map((x, i) => <Flow key={x} d={`M${x} 166C${x - 2} 230 ${x + 2} 290 ${x + (i - 3) * 6} 426`} width={i % 2 ? 5 : 3} dash="30 14" slow={0.7 + (i % 3) * 0.22} />)}
      <ellipse cx="203" cy="440" rx="250" ry="62" fill="#5f9480" />
      {[0, 1, 2].map((i) => <ellipse key={i} cx="203" cy="432" rx="92" ry="17" fill="none" stroke="#e8f2ec" strokeWidth="3" className="ripple" style={{ animationDelay: `${i * -1.2}s` }} />)}
      <ellipse cx="203" cy="420" rx="96" ry="20" fill="#fffdf8" opacity="0.75" className="foam" />
      <path d="M0 500V440C40 420 70 446 104 476L112 500ZM400 500V430C360 424 330 452 300 480L296 500Z" fill="#23392d" />
      <Tree x={36} y={470} s={1.7} fill="#174631" /><Tree x={372} y={468} s={1.8} fill="#174631" />
    </svg>
  );
}

export function BridgeScene() {
  return (
    <svg {...frame}>
      <Sky id="bridge-sky" from="#eaa963" to="#f9e3ba" />
      <circle cx="120" cy="150" r="40" fill="#fff1cf" />
      <path d="M0 230C70 150 130 180 190 220S310 130 400 190V360H0Z" fill="#7f9f7c" />
      <path d="M0 270C90 220 160 262 230 262S340 220 400 250V380H0Z" fill="#3f7356" />
      {[24, 66, 338, 380].map((x, i) => <Tree key={x} x={x} y={330} s={1.15 + (i % 2) * 0.25} />)}
      <path d="M0 352C80 336 140 346 200 344S330 336 400 350V500H0Z" fill="#6f9f88" />
      <Flow d="M-20 396C90 378 200 412 420 386" color="#dcebe2" slow={1.8} /><Flow d="M-20 430C120 412 230 448 420 422" color="#dcebe2" slow={2.3} /><Flow d="M-20 468C100 452 240 482 420 460" color="#dcebe2" slow={2.8} />
      {[78, 200, 322].map((x) => <path key={x} d={`M${x - 9} 318H${x + 9}L${x + 13} 420H${x - 13}Z`} fill="#857a67" />)}
      <g className="cross-bridge"><Jeep x={0} y={262} s={1.5} /></g>
      <path d="M0 304H400V324H0Z" fill="#b7ab95" /><path d="M0 304H400" stroke="#6d6454" strokeWidth="3" />
      <path d="M0 280H400" stroke="#8a5210" strokeWidth="4" />
      {Array.from({ length: 14 }, (_, i) => <path key={i} d={`M${8 + i * 30} 280V304`} stroke="#8a5210" strokeWidth="4" />)}
    </svg>
  );
}

function Jeep({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <g className="bounce">
        <path d="M9-1h9v3H9z" fill="#c98a3a" />
        <path d="M2 17V9.500L8.500 2H22l5.500 7.500 8 1.500V17Z" fill="#a03a27" />
        <path d="M8 9.500 11 4.500h4v5ZM17 4.500h4l3.500 5H17Z" fill="#f5efe3" />
        <path d="M2 14.500H35.500" stroke="#f5efe3" strokeWidth="1" />
      </g>
      {[10, 27].map((cx) => <g key={cx}><circle cx={cx} cy="18" r="4.500" fill="#1c2a22" /><path d={`M${cx - 2.5} 18H${cx + 2.5}M${cx} 15.500V20.500`} stroke="#d9d2c0" strokeWidth="1.200" className="wheel" /></g>)}
    </g>
  );
}

/** A jeep on a hill road. */
export function JeepScene() {
  return (
    <svg viewBox="0 0 88 56" preserveAspectRatio="xMidYMid slice" className="trip-scene" aria-hidden="true">
      <rect width="88" height="56" fill="#f0c48a" /><circle cx="66" cy="14" r="6" fill="#fff4d8" />
      <path className="far-hills" d="M0 34Q11 14 22 26T44 24 66 28 88 34Q99 14 110 26T132 24 154 28 176 34V56H0Z" fill="#7fa287" />
      <path className="near-hills" d="M0 40Q22 26 44 38T88 40Q110 26 132 38T176 40V56H0Z" fill="#1f5a41" />
      <rect y="43" width="88" height="13" fill="#3a443d" />
      <path d="M0 50H176" stroke="#f5efe3" strokeWidth="1.500" strokeDasharray="8 8" className="road-line" />
      <g className="jeep-drive"><Jeep x={24} y={24} s={1} /></g>
    </svg>
  );
}

/** A camera that prints a photo. */
export function CameraScene() {
  return (
    <svg viewBox="0 0 88 56" preserveAspectRatio="xMidYMid slice" className="trip-scene" aria-hidden="true">
      <rect width="88" height="56" fill="#174631" />
      <g className="print-out"><rect x="31" y="27" width="26" height="25" rx="1.500" fill="#fffdf8" /><rect x="33.500" y="29.500" width="21" height="16" fill="#f0c48a" /><path d="M33.500 45.500 41 36l4.500 5 3-3.500 6 8Z" fill="#1f5a41" /></g>
      <path d="M22 13h9l3-5h20l3 5h9a3 3 0 0 1 3 3v14a3 3 0 0 1-3 3H22a3 3 0 0 1-3-3V16a3 3 0 0 1 3-3Z" fill="#f5efe3" />
      <path d="M19 26H69V30H19Z" fill="#c98a3a" />
      <circle cx="44" cy="20" r="8" fill="#1c2a22" /><circle cx="44" cy="20" r="4.500" fill="#6f9f88" /><circle cx="42.200" cy="18" r="1.400" fill="#fff" />
      <circle className="flash" cx="62" cy="17" r="3" fill="#fff" />
    </svg>
  );
}
