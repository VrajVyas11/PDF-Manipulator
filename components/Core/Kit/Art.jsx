// Pictures of what each tool does, drawn with the pages of one small printed report.
// They sit in an element with `group/art`. Its hover, and `data-over`, play the action of the tool.
import { cn } from "@/lib/utils";

const W = 120;
const H = 156;
const INK = "#16181d";
const CYAN = "#2ef2ff";
const SERIF = "Georgia, 'Times New Roman', serif";

const MOVE = "transition-transform duration-500 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none";

const Lines = ({ x = 11, y, size = 4.3, gap = 6.4, children, fill = "#4a4e59" }) => (
  <text x={x} y={y} fontSize={size} fontFamily={SERIF} fill={fill}>
    {children.map((line, i) => (
      <tspan key={i} x={x} dy={i ? gap : 0}>
        {line}
      </tspan>
    ))}
  </text>
);

const Title = ({ y = 21, size = 9.5, children }) => (
  <text x={11} y={y} fontSize={size} fontWeight="700" fontFamily={SERIF} fill={INK}>
    {children}
  </text>
);

/** Scales a 120 by 90 drawing to fill w by h. */
const cover = (w, h) => {
  const s = Math.max(w / 120, h / 90);
  return `translate(${(w - 120 * s) / 2} ${(h - 90 * s) / 2}) scale(${s})`;
};

/** Low sun over the sea. Fills w by h from its own corner. */
const Sea = ({ id, w, h }) => (
  <g>
    <clipPath id={id}>
      <rect width={w} height={h} />
    </clipPath>
    <g clipPath={`url(#${id})`}>
      <g transform={cover(w, h)}>
        <rect width="120" height="90" fill="#ffb27a" />
        <rect width="120" height="26" fill="#f58a62" />
        <rect y="26" width="120" height="14" fill="#fb9f6c" />
        <circle cx="78" cy="44" r="15" fill="#fff0c9" />
        <path d="M0 50h120v40H0z" fill="#0f7f8c" />
        <path d="M63 50h30l-6 5H70zm5 8h20l-5 4H73zm4 8h12l-3 4h-6z" fill="#ffd9a0" />
        <path d="M0 64q15-6 30 0t30 0 30 0 30 0v26H0z" fill="#0b6675" />
        <path d="M0 76q15-6 30 0t30 0 30 0 30 0v14H0z" fill="#074a58" />
      </g>
    </g>
  </g>
);

/** Dunes at noon. */
const Dunes = ({ id, w, h }) => (
  <g>
    <clipPath id={id}>
      <rect width={w} height={h} />
    </clipPath>
    <g clipPath={`url(#${id})`}>
      <g transform={cover(w, h)}>
        <rect width="120" height="90" fill="#bfe3f2" />
        <circle cx="28" cy="22" r="9" fill="#fff" />
        <path d="M0 58 38 34l30 20 26-16 26 18v34H0z" fill="#e9b872" />
        <path d="M38 34l30 20-20 36H18z" fill="#cf9450" />
        <path d="M0 74q34-18 66-4t54-6v26H0z" fill="#b97a3b" />
      </g>
    </g>
  </g>
);

/** Boats seen from above. */
const Harbour = ({ id, w, h }) => (
  <g>
    <clipPath id={id}>
      <rect width={w} height={h} />
    </clipPath>
    <g clipPath={`url(#${id})`}>
      <g transform={cover(w, h)}>
        <rect width="120" height="90" fill="#137c86" />
        <path d="M0 0h120v16H0z" fill="#d9d2c4" />
        <path d="M24 16h7v52h-7zm36 0h7v60h-7zm36 0h7v46h-7z" fill="#efe9dc" />
        <path d="M13 26q5 6 5 13v11H8V39q0-7 5-13z" fill="#fff" />
        <path d="M42 34q5 6 5 13v13H37V47q0-7 5-13z" fill="#e4572e" />
        <path d="M78 24q6 7 6 15v14H72V39q0-8 6-15z" fill="#fff" />
        <path d="M111 36q4 6 4 12v11h-8V48q0-6 4-12z" fill="#f6c445" />
      </g>
    </g>
  </g>
);

const PICTURES = { sea: Sea, dunes: Dunes, harbour: Harbour };

const PAGES = {
  cover: (id) => (
    <>
      <Sea id={`${id}s`} w={120} h={96} />
      <Title y={117} size={14}>
        Tide report
      </Title>
      <Lines y={127} size={5} gap={7}>
        {["The harbour in spring", "and early summer"]}
      </Lines>
    </>
  ),
  text: () => (
    <>
      <Title>Reading the tide</Title>
      <Lines y={33}>
        {["The gauge stands at the end of the old", "stone pier. It is read by hand twice a", "day, and once more when a storm is", "on its way."]}
      </Lines>
      <Lines y={64}>
        {["A spring tide comes just after a full or", "new moon. Sun and moon then pull in", "one line, and the water climbs above", "the third step of the slipway."]}
      </Lines>
      <Lines y={95}>
        {["A neap tide comes a week later, when", "the two pull across each other. The", "sandbar stays under water and small", "boats can leave at any hour."]}
      </Lines>
      <Lines y={126}>{["Boats that draw more than two metres", "should wait for the green light at the", "harbour mouth."]}</Lines>
    </>
  ),
  chart: () => (
    <>
      <Title>Water level</Title>
      <g transform="translate(11 32)">
        {[0, 14, 28, 42, 56].map((y) => (
          <path key={y} d={`M0 ${y}h98`} stroke="#d9dbe1" strokeWidth="0.5" />
        ))}
        <path d="M0 38C8 38 10 8 20 8s12 38 22 38S54 4 64 4s12 44 22 44 8-12 12-20v28H0z" fill="#0f7f8c" opacity="0.18" />
        <path d="M0 38C8 38 10 8 20 8s12 38 22 38S54 4 64 4s12 44 22 44 8-12 12-20" fill="none" stroke="#0f7f8c" strokeWidth="1.8" />
        <circle cx="64" cy="4" r="2.4" fill="#e4572e" />
      </g>
      <Lines y={99} size={3.8} gap={5.6} fill="#7a7f8c">
        {["Metres above the chart, first week of May"]}
      </Lines>
      <Lines y={112}>{["The highest water came on Thursday", "night. It covered the lower quay for", "forty minutes and then fell quickly", "with the wind from the east."]}</Lines>
    </>
  ),
  table: () => (
    <>
      <Title>High water</Title>
      {["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((day, i) => (
        <g key={day} transform={`translate(11 ${31 + i * 13})`}>
          {i % 2 === 0 && <rect width="98" height="13" fill="#eef3f4" />}
          <text y="8.4" x="4" fontSize="4.8" fontFamily={SERIF} fill={INK}>
            {day}
          </text>
          <text y="8.4" x="66" fontSize="4.8" fontFamily={SERIF} fill={INK} textAnchor="end">
            {["04:12", "04:58", "05:41", "06:25", "07:10", "07:58", "08:51"][i]}
          </text>
          <text y="8.4" x="94" fontSize="4.8" fontFamily={SERIF} fill="#0f7f8c" textAnchor="end">
            {["3.9 m", "4.2 m", "4.6 m", "4.8 m", "4.7 m", "4.3 m", "3.8 m"][i]}
          </text>
        </g>
      ))}
      <Lines y={134}>{["Times are local. Add one hour from the", "last Sunday of March."]}</Lines>
    </>
  ),
  photos: (id, empty) => (
    <>
      <Title>The coast</Title>
      {[
        ["dunes", 11, 30, 98, 52],
        ["harbour", 11, 100, 46, 36],
        ["sea", 63, 100, 46, 36],
      ].map(([name, x, y, w, h]) => {
        const Picture = PICTURES[name];
        return (
          <g key={name} transform={`translate(${x} ${y})`}>
            {empty ? <rect width={w} height={h} fill="#eceef2" stroke="#b9bdc8" strokeWidth="0.8" strokeDasharray="3 2.4" /> : <Picture id={`${id}${name}`} w={w} h={h} />}
          </g>
        );
      })}
      <Lines y={90} size={3.8} fill="#7a7f8c">
        {["Dunes north of the pier, at low water"]}
      </Lines>
      <Lines y={144} size={3.8} fill="#7a7f8c">
        {["The inner harbour, and the bay at dusk"]}
      </Lines>
    </>
  ),
  blank: () => null,
};

/** One sheet of paper. `at`: [x, y, degrees, scale]. `play` is the class with its movement. */
const Sheet = ({ page = "text", at: [x, y, turn = 0, scale = 1], play, id, empty, children }) => (
  <g transform={`translate(${x} ${y}) rotate(${turn} ${(W * scale) / 2} ${(H * scale) / 2}) scale(${scale})`}>
    <g className={cn(MOVE, play)}>
      <rect x="1.5" y="3" width={W} height={H} rx="1.5" fill="#000" opacity="0.28" />
      <rect width={W} height={H} rx="1.5" fill="#fff" />
      {PAGES[page](id, empty)}
      {children}
      <rect width={W} height={H} rx="1.5" fill="none" stroke="#000" strokeOpacity="0.14" />
    </g>
  </g>
);

const Photo = ({ name, at: [x, y, turn = 0], w = 104, h = 78, play, id }) => {
  const Picture = PICTURES[name];
  return (
    <g transform={`translate(${x} ${y}) rotate(${turn} ${w / 2} ${h / 2})`}>
      <g className={cn(MOVE, play)}>
        <rect x="-3.5" y="-2" width={w + 8} height={h + 8} rx="2" fill="#000" opacity="0.3" />
        <rect x="-4" y="-4" width={w + 8} height={h + 8} rx="1.5" fill="#fff" />
        <Picture id={id} w={w} h={h} />
      </g>
    </g>
  );
};

const LEFT = "group-hover/art:[transform:translateX(-12px)] group-data-[over]/art:[transform:translateX(-12px)]";
const RIGHT = "group-hover/art:[transform:translateX(12px)] group-data-[over]/art:[transform:translateX(12px)]";
const DOWN = "group-hover/art:[transform:translateY(16px)] group-data-[over]/art:[transform:translateY(16px)]";

const SCENES = {
  suite: (id) => (
    <>
      <Sheet page="chart" at={[40, 42, -8]} play={LEFT} id={`${id}a`} />
      <Sheet page="table" at={[474, 40, 9]} play={RIGHT} id={`${id}b`} />
      <Sheet page="text" at={[132, 26, -3]} play={LEFT} id={`${id}c`} />
      <Photo name="harbour" at={[372, 100, 6]} w={124} h={93} play={RIGHT} id={`${id}d`} />
      <Sheet page="cover" at={[236, 6, 1, 1.22]} id={`${id}e`} />
    </>
  ),
  split: (id) => (
    <>
      <Sheet page="cover" at={[34, 32]} play={LEFT} id={`${id}a`} />
      <Sheet page="text" at={[164, 32]} play={LEFT} id={`${id}b`} />
      <path d="M320 8v204" stroke={CYAN} strokeWidth="2.5" strokeDasharray="9 8" strokeLinecap="round" />
      <Sheet page="chart" at={[356, 32]} play={RIGHT} id={`${id}c`} />
      <Sheet page="table" at={[486, 32]} play={RIGHT} id={`${id}d`} />
    </>
  ),
  merge: (id) => (
    <>
      <Sheet page="photos" at={[96, 46, -13]} play={RIGHT} id={`${id}a`} />
      <Sheet page="table" at={[424, 46, 13]} play={LEFT} id={`${id}b`} />
      <Sheet page="text" at={[176, 36, -6.5]} play={RIGHT} id={`${id}c`} />
      <Sheet page="chart" at={[344, 36, 6.5]} play={LEFT} id={`${id}d`} />
      <Sheet page="cover" at={[260, 28]} id={`${id}e`} />
    </>
  ),
  edit: (id) => (
    <>
      <Sheet page="photos" at={[108, 50, -9]} play={LEFT} id={`${id}a`} />
      <Sheet page="table" at={[412, 50, 9]} play={RIGHT} id={`${id}b`} />
      <Sheet page="cover" at={[237, 4, 0, 1.36]} id={`${id}c`}>
        <rect x="7" y="103.5" width="93" height="18.5" fill={CYAN} fillOpacity="0.16" stroke="#00b8cc" strokeWidth="1.3" />
        {[
          [7, 103.5],
          [100, 103.5],
          [7, 122],
          [100, 122],
        ].map(([x, y]) => (
          <circle key={`${x}${y}`} cx={x} cy={y} r="2.1" fill="#fff" stroke="#00b8cc" strokeWidth="1.2" />
        ))}
        <path d="M86.5 105.5v14" stroke={INK} strokeWidth="1.3" className="motion-safe:animate-pulse" />
      </Sheet>
    </>
  ),
  image: (id) => (
    <>
      <Photo name="dunes" at={[62, 70, -10]} play={RIGHT} id={`${id}a`} />
      <Photo name="harbour" at={[128, 96, 5]} play={RIGHT} id={`${id}b`} />
      <path d="M276 110h58m-15-14 15 14-15 14" fill="none" stroke={CYAN} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      <Sheet page="photos" at={[444, 40, 7]} play={RIGHT} id={`${id}c`} />
      <Sheet page="cover" at={[376, 32]} id={`${id}d`} />
    </>
  ),
  compress: (id) => (
    <>
      <rect x="242" y="9" width="156" height="203" rx="3" fill="none" stroke="#fff" strokeOpacity="0.4" strokeWidth="1.5" strokeDasharray="6 6" />
      <g className="origin-center transition-transform duration-500 [transform-box:fill-box] group-hover/art:scale-90 group-data-[over]/art:scale-90 motion-reduce:transition-none">
        <Sheet page="photos" at={[269, 43, 0, 0.85]} id={`${id}a`} />
      </g>
      {[
        ["M170 60l44 0m-13-12 13 12-13 12", RIGHT],
        ["M170 160l44 0m-13-12 13 12-13 12", RIGHT],
        ["M470 60l-44 0m13-12-13 12 13 12", LEFT],
        ["M470 160l-44 0m13-12-13 12 13 12", LEFT],
      ].map(([d, play]) => (
        <path key={d} d={d} className={cn(MOVE, play)} fill="none" stroke={CYAN} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </>
  ),
  addpages: (id) => (
    <>
      <Sheet page="cover" at={[70, 48]} play={LEFT} id={`${id}a`} />
      <Sheet page="table" at={[450, 48]} play={RIGHT} id={`${id}b`} />
      <rect x="260" y="48" width={W} height={H} rx="2" fill="none" stroke="#fff" strokeOpacity="0.45" strokeWidth="1.5" strokeDasharray="6 6" />
      <Sheet page="chart" at={[272, 16, 6]} play={DOWN} id={`${id}c`} />
      <circle cx="396" cy="30" r="15" fill={CYAN} />
      <path d="M396 23v14m-7-7h14" stroke="#04252a" strokeWidth="3" strokeLinecap="round" />
    </>
  ),
  extract: (id) => (
    <>
      <Sheet page="photos" empty at={[96, 32]} id={`${id}a`} />
      <Photo name="dunes" at={[262, 28, -5]} w={150} h={84} play={RIGHT} id={`${id}b`} />
      <Photo name="harbour" at={[304, 122, 4]} w={100} h={76} play={RIGHT} id={`${id}c`} />
      <Photo name="sea" at={[440, 78, 9]} w={108} h={82} play={RIGHT} id={`${id}d`} />
    </>
  ),
  word: (id) => (
    <>
      <Sheet page="text" at={[146, 34, -5]} play={RIGHT} id={`${id}a`}>
        <rect x="-16" y="92" width="50" height="50" rx="6" fill="#185abd" />
        <path d="M-6 106l5.5 22 9-20 9 20 5.5-22" fill="none" stroke="#fff" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
      </Sheet>
      <path d="M294 110h58m-15-14 15 14-15 14" fill="none" stroke={CYAN} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      <Sheet page="text" at={[380, 34, 0]} play={RIGHT} id={`${id}b`}>
        <rect x="80" y="92" width="56" height="50" rx="6" fill="#e5322d" />
        <text x="108" y="123.5" textAnchor="middle" fontSize="19" fontWeight="800" fill="#fff" fontFamily="Arial, sans-serif">
          PDF
        </text>
      </Sheet>
    </>
  ),
};

// The part of the 640 by 220 drawing each scene needs. What lies outside shows only where there is room for it.
const VIEWS = {
  suite: "56 0 540 220",
  split: "24 0 592 220",
  merge: "85 6 470 214",
  edit: "95 0 450 220",
  image: "46 6 530 214",
  compress: "160 0 320 220",
  addpages: "88 0 464 220",
  extract: "88 0 474 220",
  word: "118 0 410 220",
};

/** `name`: split, merge, edit, image, compress, addpages, extract, word, or suite for all of them. `id` must be unique on the page. */
export default function Art({ name, id = name, className }) {
  return (
    <svg viewBox={VIEWS[name]} aria-hidden focusable="false" className={cn("overflow-visible", className)}>
      {SCENES[name](`art-${id}-`)}
    </svg>
  );
}
