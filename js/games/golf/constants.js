// Golf sabitleri: sopalar, zemin türleri, temalar. Birimler metre / saniye.
export { COLORS } from '../tennis/constants.js';

export const G = 9.81;
export const BALL_R = 0.02135;
export const BALL_M = 0.0459;
export const AIR_RHO = 1.225;
export const BALL_A = Math.PI * BALL_R * BALL_R;
export const CUP_R = 0.054;
export const STEP = 1 / 240;
export const MAX_STROKES = 10;
export const RPM = (2 * Math.PI) / 60;

/** Zemin türleri */
export const S = {
  OOB: 0, ROUGH: 1, FAIRWAY: 2, FRINGE: 3, GREEN: 4, SAND: 5, WATER: 6, TEE: 7, DEEP: 8,
};
export const SURF_NAME = ['Saha dışı', 'Rough', 'Fairway', 'Green kenarı', 'Green', 'Kum', 'Su', 'Tee', 'Derin rough'];

/**
 * Zemin fiziği:
 *  e: zıplama katsayısı (dik hız), mu: çarpmada sürtünme, roll: yuvarlanma direnci (ivme = roll·g),
 *  lie: topun bu zeminden çıkış hızı çarpanı, spinLie: geri dönüş (backspin) çarpanı.
 */
export const SURF = {
  [S.OOB]: { e: 0.25, mu: 0.5, roll: 0.3, plow: 0.7, lie: 0.85, spinLie: 0.6 },
  [S.ROUGH]: { e: 0.22, mu: 0.55, roll: 0.34, plow: 0.75, lie: 0.86, spinLie: 0.55 },
  [S.FAIRWAY]: { e: 0.34, mu: 0.42, roll: 0.17, plow: 0.55, lie: 1, spinLie: 1 },
  [S.FRINGE]: { e: 0.3, mu: 0.42, roll: 0.1, plow: 0.55, lie: 0.97, spinLie: 0.9 },
  [S.GREEN]: { e: 0.3, mu: 0.4, roll: 0.06, plow: 0.5, lie: 1, spinLie: 1 },
  [S.SAND]: { e: 0.06, mu: 0.9, roll: 1.4, plow: 1, lie: 0.7, spinLie: 0.5 },
  [S.WATER]: { e: 0, mu: 1, roll: 5, plow: 1, lie: 0, spinLie: 0 },
  [S.TEE]: { e: 0.34, mu: 0.42, roll: 0.17, plow: 0.55, lie: 1, spinLie: 1 },
  [S.DEEP]: { e: 0.14, mu: 0.7, roll: 0.6, plow: 0.85, lie: 0.66, spinLie: 0.4 },
};

/**
 * Sopalar. carry: tam vuruşta (%100) düz zeminde rüzgârsız taşıma mesafesi (m).
 * launch: çıkış açısı (°), spin: geri dönüş (rpm), curve: yan dönüş etkisi çarpanı.
 * Topun çıkış hızı yüklemede bu taşımayı verecek şekilde fizikten çözülür.
 */
export const CLUBS = [
  { id: '1W', name: 'Driver', carry: 210, launch: 12, spin: 2700, curve: 1.0, len: 1.12, ball: 1.02 },
  { id: '3W', name: '3 Wood', carry: 190, launch: 13.5, spin: 3500, curve: 0.95, len: 1.07, ball: 0.98 },
  { id: '4I', name: '4 Demir', carry: 168, launch: 15, spin: 4600, curve: 0.85, len: 0.99, ball: 0.9 },
  { id: '5I', name: '5 Demir', carry: 158, launch: 16.5, spin: 5300, curve: 0.8, len: 0.98, ball: 0.88 },
  { id: '6I', name: '6 Demir', carry: 148, launch: 18, spin: 6100, curve: 0.75, len: 0.96, ball: 0.86 },
  { id: '7I', name: '7 Demir', carry: 138, launch: 20, spin: 7000, curve: 0.7, len: 0.94, ball: 0.84 },
  { id: '8I', name: '8 Demir', carry: 126, launch: 22, spin: 7800, curve: 0.64, len: 0.92, ball: 0.82 },
  { id: '9I', name: '9 Demir', carry: 114, launch: 25, spin: 8500, curve: 0.58, len: 0.9, ball: 0.8 },
  { id: 'PW', name: 'Kama (PW)', carry: 100, launch: 28, spin: 9200, curve: 0.5, len: 0.88, ball: 0.78 },
  { id: 'SW', name: 'Kum kaması', carry: 78, launch: 34, spin: 9800, curve: 0.42, len: 0.87, ball: 0.76 },
  { id: 'P', name: 'Putter', carry: 0, launch: 0, spin: 0, curve: 0, len: 0.86, ball: 0.62, putter: true },
];
export const PUTTER = CLUBS.length - 1;
export const SW = 9;

/** Zorluk: telefon hatalarının (yüz açısı / yol) ne kadar yansıyacağı. */
export const PRECISION = {
  easy: { scale: 0.35, dead: 6, label: 'Kolay' },
  normal: { scale: 0.6, dead: 3, label: 'Orta' },
  hard: { scale: 1.0, dead: 1, label: 'Gerçekçi' },
};

export const CPU_SKILL = {
  easy: { power: 0.09, face: 6, putt: 0.16, read: 0.5 },
  normal: { power: 0.05, face: 3.2, putt: 0.09, read: 0.75 },
  hard: { power: 0.025, face: 1.6, putt: 0.05, read: 0.92 },
};

/**
 * Temalar (her biri 9 delikli bir saha).
 * amp: tepe yüksekliği, wf: fairway yarı genişliği, wr: rough bandı, trees: ağaç yoğunluğu,
 * water: göl olasılığı, outer: rough dışı zemin (DEEP), wind: azami rüzgâr (m/s).
 */
export const THEMES = [
  {
    id: 'park', name: 'Çayır Parkı', emoji: '🌳', seed: 11,
    amp: 5, wf: [15, 20], wr: 10, oob: 46, trees: 0.8, treeKind: 'oak', water: 0.25, bunkers: 1, wind: 4,
    sky: ['#5fa8e8', '#cfe8ff'], fog: '#cfe2f2', grass: '#4f9e3a', fair: '#6cc24a', green: '#7fd35a', rough: '#3f8a31', deep: '#2f6b26', sand: '#e9d8a6', water_c: '#2f7fb8', ground: '#4a7f33',
  },
  {
    id: 'lake', name: 'Göl Kıyısı', emoji: '🦆', seed: 23,
    amp: 3, wf: [16, 21], wr: 9, oob: 50, trees: 0.45, treeKind: 'willow', water: 0.85, bunkers: 0.8, wind: 4.5,
    sky: ['#4b9be0', '#d9efff'], fog: '#d4e7f5', grass: '#56a23f', fair: '#71c650', green: '#86d85f', rough: '#45903a', deep: '#336f2a', sand: '#efe1b5', water_c: '#2a74b0', ground: '#4c8436',
  },
  {
    id: 'pine', name: 'Çam Ormanı', emoji: '🌲', seed: 37,
    amp: 7, wf: [12, 16], wr: 7, oob: 38, trees: 1.6, treeKind: 'pine', water: 0.2, bunkers: 0.8, wind: 2.5,
    sky: ['#5a96cf', '#d6e6f2'], fog: '#bfd3df', grass: '#47913a', fair: '#62b548', green: '#7acb58', rough: '#397c2f', deep: '#2b5f25', sand: '#e3d3a1', water_c: '#2c6e9c', ground: '#3b6e2c',
  },
  {
    id: 'links', name: 'Sahil Linkleri', emoji: '🌊', seed: 53,
    amp: 3.5, wf: [16, 22], wr: 8, oob: 44, trees: 0.0, treeKind: 'none', water: 0.15, bunkers: 1.8, wind: 7.5, sea: true,
    sky: ['#6aa6d6', '#e8f1f6'], fog: '#dce8ee', grass: '#8aa64a', fair: '#9cbf58', green: '#8fcc5a', rough: '#7d9446', deep: '#b9b27a', sand: '#efe0b0', water_c: '#2b6f9a', ground: '#8f9e55',
  },
  {
    id: 'desert', name: 'Çöl Vahası', emoji: '🌵', seed: 71,
    amp: 4.5, wf: [14, 19], wr: 5, oob: 42, trees: 0.5, treeKind: 'palm', water: 0.45, bunkers: 1.2, wind: 5,
    sky: ['#3d8fdb', '#ffe9c4'], fog: '#f1dcb8', grass: '#5aa53d', fair: '#74c44e', green: '#84d45b', rough: '#4f9137', deep: '#d9b77c', sand: '#f1dcaa', water_c: '#1f86a8', ground: '#d4b37a',
  },
  {
    id: 'snow', name: 'Karlı Tepeler', emoji: '🏔️', seed: 89,
    amp: 11, wf: [14, 19], wr: 7, oob: 42, trees: 1.0, treeKind: 'snowpine', water: 0.3, bunkers: 0.9, wind: 5.5,
    sky: ['#7aa8d6', '#f1f6fb'], fog: '#e8eef5', grass: '#4f9643', fair: '#68b852', green: '#7ccb5f', rough: '#3f7f38', deep: '#eef3f8', sand: '#e6dcc0', water_c: '#3a7fae', ground: '#e9eff5',
  },
];

export const PARS = [4, 3, 5, 4, 4, 3, 4, 5, 4];
