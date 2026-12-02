// Gerçek tenis kortu ölçüleri (metre). x: yan, y: yukarı, z: kort boyu. File z=0'da.
// Takım 0 kameraya yakın taraf (z > 0), takım 1 uzak taraf (z < 0).
export const HALF_LEN = 11.885;
export const SINGLES_HALF_W = 4.115;
export const DOUBLES_HALF_W = 5.485;
export const SERVICE_LINE = 6.4;
export const NET_H = 0.95;
export const BALL_R = 0.035;
export const G = 9.81;
export const STEP = 1 / 120;

export const teamSign = (t) => (t === 0 ? 1 : -1); // takımın kendi yarı sahası
export const rightSign = (t) => (t === 0 ? 1 : -1); // takımın bakış yönüne göre sağ (+x / -x)

export const COLORS = [
  { id: 'red', name: 'Kırmızı', hex: '#ef4444' },
  { id: 'blue', name: 'Mavi', hex: '#3b82f6' },
  { id: 'green', name: 'Yeşil', hex: '#22c55e' },
  { id: 'orange', name: 'Turuncu', hex: '#f97316' },
  { id: 'purple', name: 'Mor', hex: '#a855f7' },
  { id: 'pink', name: 'Pembe', hex: '#ec4899' },
  { id: 'teal', name: 'Turkuaz', hex: '#14b8a6' },
  { id: 'yellow', name: 'Sarı', hex: '#eab308' },
];

export const FORMATS = {
  '1game': { label: '1 oyun', gamesToWin: 1, set: false },
  '3games': { label: '3 oyun (2 alan kazanır)', gamesToWin: 2, set: false },
  set: { label: '1 set (6 oyun, tie-break)', gamesToWin: 6, set: true },
};

export const DIFFICULTY = {
  easy: { label: 'Kolay', skill: 0.3 },
  normal: { label: 'Orta', skill: 0.6 },
  hard: { label: 'Zor', skill: 0.88 },
};
