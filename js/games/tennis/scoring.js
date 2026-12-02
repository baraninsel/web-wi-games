import { FORMATS } from './constants.js';

const PT = ['0', '15', '30', '40'];

/** Gerçek tenis skorlaması: 15-30-40, deuce/avantaj, oyun, set, tie-break. */
export class Scoring {
  constructor(format, teamNames, serveOrder) {
    this.fmt = FORMATS[format] || FORMATS['3games'];
    this.names = teamNames;
    this.serveOrder = serveOrder; // oyuncu indeksleri (servis sırası)
    this.points = [0, 0];
    this.games = [0, 0];
    this.gameNo = 0;
    this.tiebreak = false;
    this.tbStart = 0;
    this.winner = null;
  }

  get pointNo() { return this.points[0] + this.points[1]; }

  serverIndex() {
    const n = this.serveOrder.length;
    if (this.tiebreak) {
      const k = this.pointNo;
      return this.serveOrder[(this.tbStart + Math.floor((k + 1) / 2)) % n];
    }
    return this.serveOrder[this.gameNo % n];
  }

  /** true => deuce (sağ) taraftan servis */
  deuceSide() { return this.pointNo % 2 === 0; }

  pointLabel(team) {
    const me = this.points[team], op = this.points[1 - team];
    if (this.tiebreak) return String(me);
    if (me >= 3 && op >= 3) {
      if (me === op) return '40';
      return me > op ? 'AV' : '40';
    }
    return PT[Math.min(me, 3)];
  }

  /** Puanı işler, anons metni ve olayları döndürür. */
  award(team, serverTeam = 0) {
    if (this.winner != null) return {};
    this.points[team]++;
    const me = this.points[team], op = this.points[1 - team];
    const res = { team, gameWon: false, matchWon: false, call: '' };

    const need = this.tiebreak ? 7 : 4;
    if (me >= need && me - op >= 2) {
      res.gameWon = true;
      this.games[team]++;
      this.points = [0, 0];
      const wasTb = this.tiebreak;
      if (this.tiebreak) {
        this.tiebreak = false;
      }
      this.gameNo++;
      const g = this.games[team], og = this.games[1 - team];
      if (!this.fmt.set) {
        if (g >= this.fmt.gamesToWin) { res.matchWon = true; }
      } else if (wasTb || (g >= 6 && g - og >= 2)) {
        res.matchWon = true;
      } else if (g === 6 && og === 6) {
        this.tiebreak = true;
        this.tbStart = this.gameNo % this.serveOrder.length;
      }
      if (res.matchWon) {
        this.winner = team;
        res.call = `Oyun, set ve maç: ${this.names[team]}!`;
      } else {
        res.call = `Oyun: ${this.names[team]}`;
        if (this.tiebreak) res.call += ' — Tie-break!';
      }
      return res;
    }

    if (!this.tiebreak && me >= 3 && op >= 3) {
      if (me === op) res.call = 'Deuce';
      else res.call = `Avantaj ${this.names[me > op ? team : 1 - team]}`;
    } else {
      res.call = this.callScore(serverTeam);
    }
    return res;
  }

  /** Servis atanın skoru önce söylenir. */
  callScore(serverTeam = null) {
    const st = serverTeam ?? 0;
    const a = this.pointLabel(st), b = this.pointLabel(1 - st);
    if (!this.tiebreak && a === b && a !== '40') return `${a} - Beraber`;
    return `${a} - ${b}`;
  }
}
