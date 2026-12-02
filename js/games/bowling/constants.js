// Bowling ölçüleri (metre, kg) — gerçek USBC ölçülerine yakın.
export const LANE_HALF = 0.527;        // 41.5 inç pist genişliğinin yarısı
export const GUTTER_W = 0.24;          // oluk genişliği
export const HEAD_Z = -18.288;         // faul çizgisinden 1 numaralı lobuta (60 ft)
export const DECK_END = -19.32;        // lobut zemininin bittiği yer (arkası çukur)
export const HANDOFF_Z = HEAD_Z + 0.5; // top buradan sonra çarpışma fiziğine geçer
export const OIL_LEN = 12.2;           // yağlı bölüm (40 ft)
export const BALL_R = 0.108;
export const BALL_M = 6.8;
export const PIN_H = 0.381;
export const PIN_M = 1.55;
export const PIN_SPACING = 0.3048;     // 12 inç
export const ROW_DZ = PIN_SPACING * Math.sin(Math.PI / 3);
export const G = 9.81;
export const STEP = 1 / 240;
export const AIM_X = 0.42;             // oyuncu en fazla bu kadar sağa/sola kayabilir
export const AIM_ANG = 3.5 * Math.PI / 180; // en fazla nişan açısı

/** 10 lobutun yerleri (atıcının bakışıyla: x sağ, -z pist boyunca). 1 baş lobut. */
export const PIN_SPOTS = (() => {
  const out = [];
  for (let row = 0; row < 4; row++) {
    for (let i = 0; i <= row; i++) {
      out.push({ n: out.length + 1, x: (i - row / 2) * PIN_SPACING, z: HEAD_Z - row * ROW_DZ, row });
    }
  }
  return out;
})();

export { COLORS } from '../tennis/constants.js';

export const CPU_SKILL = { easy: 0.35, normal: 0.65, hard: 0.9 };
