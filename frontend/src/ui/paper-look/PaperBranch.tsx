import type { CSSProperties } from 'react';
import { awayFromLight, castAt, SHADOWS } from '@/design-system';
import type { DayStatus } from '@/ui/home/homeModel';
import { PaperBlossom, PaperBud, PaperFlowerDefs } from './PaperFlowers';
import { PaperLayer, useDrawingId } from './PaperSheet';

interface Day {
  readonly x: number;
  readonly y: number;
  /** Half the width of the open flower. */
  readonly r: number;
  readonly angle: number;
  readonly tone: 'rose' | 'petal';
  /** The way its bud points. */
  readonly bud: number;
}

const day = (x: number, y: number, r: number, angle: number, bud: number, tone: Day['tone'] = 'rose'): Day => ({ x, y, r, angle, bud, tone });

/** Both lines in the units of their scene; the days follow the wood, today is the large flower the bird looks at. */
export const BRANCHES = {
  phone: {
    // Closer to the edge of the screen than the wood is long: its root is never seen.
    wood: [
      'M440.5 87.1Q436.2 98.3 433.1 106.4Q430 114.5 426.9 122.6Q423.8 130.8 420.9 138.5Q418 146.1 415.1 154Q412.1 161.9 408.9 169.4Q405.6 176.9 402.1 183.9Q398.6 191 394.8 197.5Q391 204.1 387 209.9Q383 215.7 378.8 220.5Q374.5 225.4 370.1 229.3Q365.7 233.2 361.3 236.3Q356.8 239.4 352.3 241.6Q347.9 243.7 343.6 244.9Q339.2 246.1 335 246.9Q330.9 247.7 326.6 248.3Q322.4 248.9 318.2 249.1Q314 249.3 310 249.3Q306.1 249.3 302.6 249.2Q299 249 295.7 248.7Q292.3 248.4 289 247.7Q285.6 247.1 281.9 245.8Q278.2 244.6 274.5 243.1Q270.9 241.6 268.4 240.5L266.1 238.6Q271.5 239.9 275.2 240.8Q279 241.7 282.7 242.3Q286.4 242.9 289.6 243.1Q292.7 243.3 295.9 243.2Q299.1 243.2 302.5 242.9Q305.9 242.7 309.7 242.4Q313.5 242 317.4 241.5Q321.3 241 325.2 240.1Q329.1 239.3 333 238.2Q336.8 237.2 340.4 235.9Q344.1 234.6 347.7 232.6Q351.2 230.6 354.9 227.6Q358.5 224.7 362.2 221Q365.9 217.3 369.4 212.8Q373 208.3 376.3 202.8Q379.7 197.4 383 191Q386.2 184.7 389.3 177.9Q392.4 171.1 395.1 163.8Q397.9 156.5 400.5 148.7Q403.1 140.8 405.7 133Q408.2 125.2 411.1 116.9Q414 108.6 416.8 100.5Q419.6 92.3 421.6 86.6z',
      'M413 161.6Q408.9 164.2 405.7 166.1Q402.5 168 398.8 169.2Q395.1 170.4 391.5 170.2Q387.9 170 384.5 168.9Q381.1 167.9 377.9 166.1Q374.6 164.3 371.4 161.7Q368.2 159.1 365 155.8Q361.8 152.4 359.2 148.6Q356.5 144.9 354.7 140.1Q352.8 135.4 351.6 130.3Q350.3 125.2 349.4 121.7L349.4 117.9Q351.7 124.8 353.4 129.7Q355.2 134.5 357.3 138.8Q359.5 143.1 362.2 146.5Q364.9 149.8 368 152.7Q371.2 155.6 374.3 157.6Q377.4 159.7 380.3 160.8Q383.2 161.9 385.9 162.2Q388.6 162.5 390.8 162.1Q392.9 161.6 394.7 160.2Q396.5 158.7 398.3 156.4Q400.2 154.1 401.6 152.2z',
    ],
    lift: 1.3,
    days: [day(384, 163.5, 8, 20, 20), day(360, 146, 10.5, -10, -62), day(349, 118, 8, 40, -10), day(384, 200, 8.5, 5, -58, 'petal'), day(301, 251.5, 7.5, 50, 160), day(265.5, 239, 7, -20, -70), day(284, 247, 13, 14, -28, 'petal')],
    perch: { x: 329, y: 240, scale: 0.33 },
    clouds: [],
  },
  computer: {
    wood: [
      'M1318.5-23Q1316.8-1.7 1315.5 13.6Q1314.2 28.9 1312.3 44.4Q1310.4 59.8 1307.8 74Q1305.2 88.2 1302.1 102.4Q1298.9 116.5 1295.2 129.9Q1291.5 143.3 1287.3 155.7Q1283.1 168.1 1278.3 179.7Q1273.6 191.4 1268.4 202Q1263.1 212.6 1257.4 222.4Q1251.6 232.1 1245.4 240.8Q1239.1 249.5 1232.7 256.8Q1226.3 264.1 1219.8 269.5Q1213.3 274.9 1206.8 278.7Q1200.2 282.5 1193.3 285.3Q1186.5 288.1 1179.4 289.8Q1172.2 291.5 1165 292.3Q1157.7 293 1150.2 293.6Q1142.7 294.2 1134.4 295Q1126.1 295.8 1117.2 296.4Q1108.3 297.1 1099.3 297.5Q1090.3 297.9 1081 298Q1071.7 298.1 1062.3 297.9Q1053 297.7 1044.3 297.1Q1035.7 296.5 1028.3 295.2Q1020.8 293.9 1014.3 292.1Q1007.8 290.4 1001.6 288.8Q995.5 287.2 989.6 285.7Q983.7 284.2 978.1 282.9Q972.6 281.5 967.3 280.9Q962 280.2 956.4 280.7Q950.7 281.2 945.3 282.4Q939.8 283.6 935.9 284.5L931.9 284.6Q939.5 282.4 945 280.9Q950.4 279.5 956.2 278.6Q962 277.8 967.5 278.2Q973 278.5 978.8 279.6Q984.5 280.6 990.5 281.7Q996.5 282.8 1002.7 284Q1009 285.2 1015.5 286.5Q1022 287.8 1029.1 288.7Q1036.3 289.5 1044.7 289.7Q1053.1 289.8 1062.3 289.5Q1071.5 289.2 1080.6 288.7Q1089.7 288.1 1098.6 287.3Q1107.4 286.4 1116.1 285.3Q1124.8 284.2 1133.1 283Q1141.3 281.8 1148.7 280.8Q1156.2 279.8 1162.8 278.7Q1169.4 277.6 1175.5 275.8Q1181.5 273.9 1187.2 271.2Q1192.9 268.5 1198.1 265.1Q1203.4 261.6 1208.6 256.8Q1213.7 251.9 1219.1 245.2Q1224.4 238.5 1229.7 230.2Q1235.1 221.9 1240 212.6Q1244.9 203.4 1249.2 193.2Q1253.6 183 1257.6 171.8Q1261.5 160.6 1265 148.7Q1268.5 136.7 1271.5 123.8Q1274.5 110.9 1277 97.2Q1279.6 83.5 1281.6 69.8Q1283.6 56.2 1285.1 41.3Q1286.5 26.4 1287.4 11.3Q1288.3-3.8 1288.9-14.4z',
      'M1283.8 137.1Q1278.9 133.4 1275.1 130.5Q1271.4 127.6 1267.7 123.7Q1264 119.8 1261 115Q1257.9 110.2 1255.1 104.7Q1252.3 99.2 1250 93.2Q1247.7 87.1 1246.1 79.8Q1244.5 72.5 1243.5 64.8Q1242.4 57.1 1241.7 51.7L1245 45.7Q1247.1 56.3 1248.6 63.8Q1250.2 71.3 1252.3 78.1Q1254.3 84.9 1256.9 90.3Q1259.5 95.6 1262.6 100.4Q1265.7 105.2 1268.8 108.7Q1272 112.2 1275.5 114.1Q1279 115.9 1282.8 116.8Q1286.5 117.7 1289.4 118.3z',
      'M1268.4 183Q1263.1 177.2 1259.3 173.2Q1255.6 169.2 1251.6 165.6Q1247.6 162.1 1243.4 159.6Q1239.3 157.1 1234.7 155Q1230 152.9 1225.5 150.8Q1220.9 148.8 1216.1 146.6Q1211.4 144.4 1206.7 142.2Q1202.1 140.1 1198.8 138.7L1196.5 134.8Q1203.3 136.9 1208.2 138.4Q1213.1 139.9 1218.1 141.6Q1223.1 143.2 1227.9 144.8Q1232.6 146.4 1237.6 148.1Q1242.5 149.9 1247.5 151.9Q1252.4 153.9 1257.6 156.6Q1262.8 159.3 1267.8 162.1Q1272.8 165 1276.2 167z',
      'M1094.9 299.4Q1089.4 297.7 1085.4 296.3Q1081.3 295 1077 293Q1072.6 291 1068.3 288.3Q1063.9 285.6 1059.4 282.3Q1054.9 279 1050.7 275.3Q1046.5 271.6 1042.7 267.4Q1038.8 263.2 1035.3 258.6Q1031.8 254 1029.3 249.2Q1026.8 244.5 1025.9 239.2Q1025 233.9 1025.1 228.6Q1025.2 223.3 1025.4 219.7L1026.4 216Q1026.5 223.3 1026.7 228.5Q1026.9 233.7 1028.1 238.6Q1029.2 243.5 1031.8 247.9Q1034.4 252.2 1038 256.5Q1041.6 260.8 1045.6 264.6Q1049.5 268.4 1053.7 271.7Q1057.9 275 1062.4 277.9Q1066.9 280.8 1071.2 282.9Q1075.4 285 1079.5 286.1Q1083.6 287.2 1087.5 287.7Q1091.5 288.1 1094.3 288.4z',
    ],
    lift: 1.7,
    days: [day(1238, 152, 13, 20, 24), day(1226, 246, 14, -8, -52, 'petal'), day(1027.5, 244, 14.5, 20, -78), day(1026, 215, 10.5, 40, 0), day(990, 286, 16, -14, -28, 'petal'), day(931, 285.5, 11, -10, -105), day(1076, 297, 25, 14, -14, 'petal')],
    perch: { x: 1156, y: 281, scale: 0.47 },
    clouds: [[1236, 30, 1.16, 1, 0], [1202, 132, 0.72, -1, 1], [1290, 88, 0.96, -1, 0]],
  },
} as const;

const CLOUD = {
  low: 'M-47 10A10 10 0 0 1-42-6A12.5 12.5 0 0 1-20-16A17 17 0 0 1 12-20A12.5 12.5 0 0 1 33-9A9.5 9.5 0 0 1 47 8Q44 15 30 14Q16 20-2 14.5Q-20 20-34 15Q-45 17-47 10z',
  high: 'M-20-3A9 9 0 0 1-8-11A12 12 0 0 1 13-13A8.5 8.5 0 0 1 27-4Q20 2 4 0Q-10 3.5-20-3z',
  dots: 'M-27.9 5.5h.1M-29.3 7.5h.1M-31.7 6.7h.1M-31.7 4.3h.1M-29.3 3.5h.1M25.1-9.5h.1M23.1-8.7h.1M21.6-10.3h.1M22.8-12.2h.1M24.9-11.7h.1M31 7.5h.1M28.4 7.1h.1M28 4.5h.1M30.3 3.3h.1M32.2 5.1h.1M-2.1 9.6h.1M-3.6 8.4h.1M-2.9 6.6h.1M-1 6.7h.1M-0.5 8.6h.1',
};

function Clouds({ prefix, clouds }: { readonly prefix: string; readonly clouds: ReadonlyArray<readonly number[]> }) {
  return (
    <>
      <defs>
        <path id={`${prefix}low`} d={CLOUD.low} />
        <path id={`${prefix}high`} d={CLOUD.high} />
        <path id={`${prefix}dots`} d={CLOUD.dots} fill="none" strokeWidth="3.2" strokeLinecap="round" />
      </defs>
      {clouds.map(([x, y, size, side, tone]) => {
        const transform = `translate(${x} ${y}) scale(${size! * side!} ${size})`;
        const high = `var(--paper-cloud-${tone! + 1})`;
        return (
          <g key={x}>
            <PaperLayer shape={`${prefix}low`} fill={`var(--paper-cloud-${tone})`} height={1.2} transform={transform} />
            <PaperLayer shape={`${prefix}high`} fill={high} height={0.4} transform={transform} />
            <use href={`#${prefix}dots`} transform={transform} style={{ stroke: `color-mix(in srgb, ${high}, #FFF 35%)` }} />
          </g>
        );
      })}
    </>
  );
}

// Twice as many as under a sheet: the end of a twig is thinner than the way its shadow goes.
const THIN_STEPS = Array.from({ length: 8 }, (_, i) => (i + 1) / 8);
const STAGES = { none: 'bud', started: 'swollen', helped: 'half' } as const;
const STAGE_SIZE = { none: 0.62, started: 0.85, helped: 1 };

export interface PaperBranchProps {
  readonly scene: keyof typeof BRANCHES;
  /** Oldest first, today last; a day that is missing is a closed bud. */
  readonly week: ReadonlyArray<DayStatus>;
}

/** The cherry branch as a group of its scene: one cut-out of wood, one flower a day. The week row says the same in words. */
export function PaperBranch({ scene, week }: PaperBranchProps) {
  const prefix = useDrawingId();
  const { wood, lift, days, clouds } = BRANCHES[scene];
  const limbs = wood.map((d, i) => <use key={d} href={`#${prefix}w${i}`} />);
  return (
    <g aria-hidden="true">
      <defs>{wood.map((d, i) => <path key={d} id={`${prefix}w${i}`} d={d} />)}</defs>
      <PaperFlowerDefs prefix={prefix} />
      <g style={SHADOWS}>
        {THIN_STEPS.map((step) => limbs.map((limb, i) => <g key={limb.key} style={castAt(+(step * lift * (i ? 0.45 : 1)).toFixed(2))}>{limb}</g>))}
      </g>
      <g style={{ fill: 'var(--colors-ws-scene-bark-edge)' }}>{limbs}</g>
      <g style={{ fill: 'var(--colors-ws-scene-bark)', ...awayFromLight(0.8, 0.8) }}>{limbs}</g>
      <Clouds prefix={prefix} clouds={clouds} />
      {days.map(({ x, y, r, angle, tone, bud }, i) => {
        const status = week[i] ?? 'none';
        return (
          <g key={x} data-bloom={status} style={{ '--i': i } as CSSProperties}>
            {status === 'solved'
              ? <PaperBlossom prefix={prefix} x={x} y={y} r={r} angle={angle} tone={tone} />
              : <PaperBud prefix={prefix} x={x} y={y} r={+(r * STAGE_SIZE[status]).toFixed(1)} angle={bud} stage={STAGES[status]} />}
          </g>
        );
      })}
    </g>
  );
}
