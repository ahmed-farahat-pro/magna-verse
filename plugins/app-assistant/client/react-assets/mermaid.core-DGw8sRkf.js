import { g as zd, p as Ge, m as Ho } from "./main-C10I4Xuy.js";
var si = { exports: {} }, Hd = si.exports, vs;
function jd() {
  return vs || (vs = 1, function(t, e) {
    (function(r, i) {
      t.exports = i();
    })(Hd, function() {
      var r = 1e3, i = 6e4, a = 36e5, n = "millisecond", o = "second", s = "minute", l = "hour", c = "day", h = "week", u = "month", f = "quarter", d = "year", g = "date", m = "Invalid Date", y = /^(\d{4})[-/]?(\d{1,2})?[-/]?(\d{0,2})[Tt\s]*(\d{1,2})?:?(\d{1,2})?:?(\d{1,2})?[.:]?(\d+)?$/, x = /\[([^\]]+)]|YYYY|YY|M{1,4}|D{1,2}|d{1,4}|H{1,2}|h{1,2}|a|A|m{1,2}|s{1,2}|Z{1,2}|SSS/g, b = { name: "en", weekdays: "Sunday_Monday_Tuesday_Wednesday_Thursday_Friday_Saturday".split("_"), months: "January_February_March_April_May_June_July_August_September_October_November_December".split("_"), ordinal: function(F) {
        var M = ["th", "st", "nd", "rd"], k = F % 100;
        return "[" + F + (M[(k - 20) % 10] || M[k] || M[0]) + "]";
      } }, C = function(F, M, k) {
        var $ = String(F);
        return !$ || $.length >= M ? F : "" + Array(M + 1 - $.length).join(k) + F;
      }, w = { s: C, z: function(F) {
        var M = -F.utcOffset(), k = Math.abs(M), $ = Math.floor(k / 60), T = k % 60;
        return (M <= 0 ? "+" : "-") + C($, 2, "0") + ":" + C(T, 2, "0");
      }, m: function F(M, k) {
        if (M.date() < k.date()) return -F(k, M);
        var $ = 12 * (k.year() - M.year()) + (k.month() - M.month()), T = M.clone().add($, u), P = k - T < 0, q = M.clone().add($ + (P ? -1 : 1), u);
        return +(-($ + (k - T) / (P ? T - q : q - T)) || 0);
      }, a: function(F) {
        return F < 0 ? Math.ceil(F) || 0 : Math.floor(F);
      }, p: function(F) {
        return { M: u, y: d, w: h, d: c, D: g, h: l, m: s, s: o, ms: n, Q: f }[F] || String(F || "").toLowerCase().replace(/s$/, "");
      }, u: function(F) {
        return F === void 0;
      } }, v = "en", B = {};
      B[v] = b;
      var L = "$isDayjsObject", S = function(F) {
        return F instanceof R || !(!F || !F[L]);
      }, D = function F(M, k, $) {
        var T;
        if (!M) return v;
        if (typeof M == "string") {
          var P = M.toLowerCase();
          B[P] && (T = P), k && (B[P] = k, T = P);
          var q = M.split("-");
          if (!T && q.length > 1) return F(q[0]);
        } else {
          var J = M.name;
          B[J] = M, T = J;
        }
        return !$ && T && (v = T), T || !$ && v;
      }, O = function(F, M) {
        if (S(F)) return F.clone();
        var k = typeof M == "object" ? M : {};
        return k.date = F, k.args = arguments, new R(k);
      }, A = w;
      A.l = D, A.i = S, A.w = function(F, M) {
        return O(F, { locale: M.$L, utc: M.$u, x: M.$x, $offset: M.$offset });
      };
      var R = function() {
        function F(k) {
          this.$L = D(k.locale, null, !0), this.parse(k), this.$x = this.$x || k.x || {}, this[L] = !0;
        }
        var M = F.prototype;
        return M.parse = function(k) {
          this.$d = function($) {
            var T = $.date, P = $.utc;
            if (T === null) return /* @__PURE__ */ new Date(NaN);
            if (A.u(T)) return /* @__PURE__ */ new Date();
            if (T instanceof Date) return new Date(T);
            if (typeof T == "string" && !/Z$/i.test(T)) {
              var q = T.match(y);
              if (q) {
                var J = q[2] - 1 || 0, tt = (q[7] || "0").substring(0, 3);
                return P ? new Date(Date.UTC(q[1], J, q[3] || 1, q[4] || 0, q[5] || 0, q[6] || 0, tt)) : new Date(q[1], J, q[3] || 1, q[4] || 0, q[5] || 0, q[6] || 0, tt);
              }
            }
            return new Date(T);
          }(k), this.init();
        }, M.init = function() {
          var k = this.$d;
          this.$y = k.getFullYear(), this.$M = k.getMonth(), this.$D = k.getDate(), this.$W = k.getDay(), this.$H = k.getHours(), this.$m = k.getMinutes(), this.$s = k.getSeconds(), this.$ms = k.getMilliseconds();
        }, M.$utils = function() {
          return A;
        }, M.isValid = function() {
          return this.$d.toString() !== m;
        }, M.isSame = function(k, $) {
          var T = O(k);
          return this.startOf($) <= T && T <= this.endOf($);
        }, M.isAfter = function(k, $) {
          return O(k) < this.startOf($);
        }, M.isBefore = function(k, $) {
          return this.endOf($) < O(k);
        }, M.$g = function(k, $, T) {
          return A.u(k) ? this[$] : this.set(T, k);
        }, M.unix = function() {
          return Math.floor(this.valueOf() / 1e3);
        }, M.valueOf = function() {
          return this.$d.getTime();
        }, M.startOf = function(k, $) {
          var T = this, P = !!A.u($) || $, q = A.p(k), J = function(xe, wt) {
            var se = A.w(T.$u ? Date.UTC(T.$y, wt, xe) : new Date(T.$y, wt, xe), T);
            return P ? se : se.endOf(c);
          }, tt = function(xe, wt) {
            return A.w(T.toDate()[xe].apply(T.toDate("s"), (P ? [0, 0, 0, 0] : [23, 59, 59, 999]).slice(wt)), T);
          }, nt = this.$W, ot = this.$M, bt = this.$D, ye = "set" + (this.$u ? "UTC" : "");
          switch (q) {
            case d:
              return P ? J(1, 0) : J(31, 11);
            case u:
              return P ? J(1, ot) : J(0, ot + 1);
            case h:
              var Ot = this.$locale().weekStart || 0, cr = (nt < Ot ? nt + 7 : nt) - Ot;
              return J(P ? bt - cr : bt + (6 - cr), ot);
            case c:
            case g:
              return tt(ye + "Hours", 0);
            case l:
              return tt(ye + "Minutes", 1);
            case s:
              return tt(ye + "Seconds", 2);
            case o:
              return tt(ye + "Milliseconds", 3);
            default:
              return this.clone();
          }
        }, M.endOf = function(k) {
          return this.startOf(k, !1);
        }, M.$set = function(k, $) {
          var T, P = A.p(k), q = "set" + (this.$u ? "UTC" : ""), J = (T = {}, T[c] = q + "Date", T[g] = q + "Date", T[u] = q + "Month", T[d] = q + "FullYear", T[l] = q + "Hours", T[s] = q + "Minutes", T[o] = q + "Seconds", T[n] = q + "Milliseconds", T)[P], tt = P === c ? this.$D + ($ - this.$W) : $;
          if (P === u || P === d) {
            var nt = this.clone().set(g, 1);
            nt.$d[J](tt), nt.init(), this.$d = nt.set(g, Math.min(this.$D, nt.daysInMonth())).$d;
          } else J && this.$d[J](tt);
          return this.init(), this;
        }, M.set = function(k, $) {
          return this.clone().$set(k, $);
        }, M.get = function(k) {
          return this[A.p(k)]();
        }, M.add = function(k, $) {
          var T, P = this;
          k = Number(k);
          var q = A.p($), J = function(ot) {
            var bt = O(P);
            return A.w(bt.date(bt.date() + Math.round(ot * k)), P);
          };
          if (q === u) return this.set(u, this.$M + k);
          if (q === d) return this.set(d, this.$y + k);
          if (q === c) return J(1);
          if (q === h) return J(7);
          var tt = (T = {}, T[s] = i, T[l] = a, T[o] = r, T)[q] || 1, nt = this.$d.getTime() + k * tt;
          return A.w(nt, this);
        }, M.subtract = function(k, $) {
          return this.add(-1 * k, $);
        }, M.format = function(k) {
          var $ = this, T = this.$locale();
          if (!this.isValid()) return T.invalidDate || m;
          var P = k || "YYYY-MM-DDTHH:mm:ssZ", q = A.z(this), J = this.$H, tt = this.$m, nt = this.$M, ot = T.weekdays, bt = T.months, ye = T.meridiem, Ot = function(wt, se, hr, Kr) {
            return wt && (wt[se] || wt($, P)) || hr[se].slice(0, Kr);
          }, cr = function(wt) {
            return A.s(J % 12 || 12, wt, "0");
          }, xe = ye || function(wt, se, hr) {
            var Kr = wt < 12 ? "AM" : "PM";
            return hr ? Kr.toLowerCase() : Kr;
          };
          return P.replace(x, function(wt, se) {
            return se || function(hr) {
              switch (hr) {
                case "YY":
                  return String($.$y).slice(-2);
                case "YYYY":
                  return A.s($.$y, 4, "0");
                case "M":
                  return nt + 1;
                case "MM":
                  return A.s(nt + 1, 2, "0");
                case "MMM":
                  return Ot(T.monthsShort, nt, bt, 3);
                case "MMMM":
                  return Ot(bt, nt);
                case "D":
                  return $.$D;
                case "DD":
                  return A.s($.$D, 2, "0");
                case "d":
                  return String($.$W);
                case "dd":
                  return Ot(T.weekdaysMin, $.$W, ot, 2);
                case "ddd":
                  return Ot(T.weekdaysShort, $.$W, ot, 3);
                case "dddd":
                  return ot[$.$W];
                case "H":
                  return String(J);
                case "HH":
                  return A.s(J, 2, "0");
                case "h":
                  return cr(1);
                case "hh":
                  return cr(2);
                case "a":
                  return xe(J, tt, !0);
                case "A":
                  return xe(J, tt, !1);
                case "m":
                  return String(tt);
                case "mm":
                  return A.s(tt, 2, "0");
                case "s":
                  return String($.$s);
                case "ss":
                  return A.s($.$s, 2, "0");
                case "SSS":
                  return A.s($.$ms, 3, "0");
                case "Z":
                  return q;
              }
              return null;
            }(wt) || q.replace(":", "");
          });
        }, M.utcOffset = function() {
          return 15 * -Math.round(this.$d.getTimezoneOffset() / 15);
        }, M.diff = function(k, $, T) {
          var P, q = this, J = A.p($), tt = O(k), nt = (tt.utcOffset() - this.utcOffset()) * i, ot = this - tt, bt = function() {
            return A.m(q, tt);
          };
          switch (J) {
            case d:
              P = bt() / 12;
              break;
            case u:
              P = bt();
              break;
            case f:
              P = bt() / 3;
              break;
            case h:
              P = (ot - nt) / 6048e5;
              break;
            case c:
              P = (ot - nt) / 864e5;
              break;
            case l:
              P = ot / a;
              break;
            case s:
              P = ot / i;
              break;
            case o:
              P = ot / r;
              break;
            default:
              P = ot;
          }
          return T ? P : A.a(P);
        }, M.daysInMonth = function() {
          return this.endOf(u).$D;
        }, M.$locale = function() {
          return B[this.$L];
        }, M.locale = function(k, $) {
          if (!k) return this.$L;
          var T = this.clone(), P = D(k, $, !0);
          return P && (T.$L = P), T;
        }, M.clone = function() {
          return A.w(this.$d, this);
        }, M.toDate = function() {
          return new Date(this.valueOf());
        }, M.toJSON = function() {
          return this.isValid() ? this.toISOString() : null;
        }, M.toISOString = function() {
          return this.$d.toISOString();
        }, M.toString = function() {
          return this.$d.toUTCString();
        }, F;
      }(), I = R.prototype;
      return O.prototype = I, [["$ms", n], ["$s", o], ["$m", s], ["$H", l], ["$W", c], ["$M", u], ["$y", d], ["$D", g]].forEach(function(F) {
        I[F[1]] = function(M) {
          return this.$g(M, F[0], F[1]);
        };
      }), O.extend = function(F, M) {
        return F.$i || (F(M, R, O), F.$i = !0), O;
      }, O.locale = D, O.isDayjs = S, O.unix = function(F) {
        return O(1e3 * F);
      }, O.en = B[v], O.Ls = B, O.p = {}, O;
    });
  }(si)), si.exports;
}
var Yd = jd();
const Gd = /* @__PURE__ */ zd(Yd), oi = {
  /* CLAMP */
  min: {
    r: 0,
    g: 0,
    b: 0,
    s: 0,
    l: 0,
    a: 0
  },
  max: {
    r: 255,
    g: 255,
    b: 255,
    h: 360,
    s: 100,
    l: 100,
    a: 1
  },
  clamp: {
    r: (t) => t >= 255 ? 255 : t < 0 ? 0 : t,
    g: (t) => t >= 255 ? 255 : t < 0 ? 0 : t,
    b: (t) => t >= 255 ? 255 : t < 0 ? 0 : t,
    h: (t) => t % 360,
    s: (t) => t >= 100 ? 100 : t < 0 ? 0 : t,
    l: (t) => t >= 100 ? 100 : t < 0 ? 0 : t,
    a: (t) => t >= 1 ? 1 : t < 0 ? 0 : t
  },
  /* CONVERSION */
  //SOURCE: https://planetcalc.com/7779
  toLinear: (t) => {
    const e = t / 255;
    return t > 0.03928 ? Math.pow((e + 0.055) / 1.055, 2.4) : e / 12.92;
  },
  //SOURCE: https://gist.github.com/mjackson/5311256
  hue2rgb: (t, e, r) => (r < 0 && (r += 1), r > 1 && (r -= 1), r < 1 / 6 ? t + (e - t) * 6 * r : r < 1 / 2 ? e : r < 2 / 3 ? t + (e - t) * (2 / 3 - r) * 6 : t),
  hsl2rgb: ({ h: t, s: e, l: r }, i) => {
    if (!e)
      return r * 2.55;
    t /= 360, e /= 100, r /= 100;
    const a = r < 0.5 ? r * (1 + e) : r + e - r * e, n = 2 * r - a;
    switch (i) {
      case "r":
        return oi.hue2rgb(n, a, t + 1 / 3) * 255;
      case "g":
        return oi.hue2rgb(n, a, t) * 255;
      case "b":
        return oi.hue2rgb(n, a, t - 1 / 3) * 255;
    }
  },
  rgb2hsl: ({ r: t, g: e, b: r }, i) => {
    t /= 255, e /= 255, r /= 255;
    const a = Math.max(t, e, r), n = Math.min(t, e, r), o = (a + n) / 2;
    if (i === "l")
      return o * 100;
    if (a === n)
      return 0;
    const s = a - n, l = o > 0.5 ? s / (2 - a - n) : s / (a + n);
    if (i === "s")
      return l * 100;
    switch (a) {
      case t:
        return ((e - r) / s + (e < r ? 6 : 0)) * 60;
      case e:
        return ((r - t) / s + 2) * 60;
      case r:
        return ((t - e) / s + 4) * 60;
      default:
        return -1;
    }
  }
}, Ud = {
  /* API */
  clamp: (t, e, r) => e > r ? Math.min(e, Math.max(r, t)) : Math.min(r, Math.max(e, t)),
  round: (t) => Math.round(t * 1e10) / 1e10
}, Xd = {
  /* API */
  dec2hex: (t) => {
    const e = Math.round(t).toString(16);
    return e.length > 1 ? e : `0${e}`;
  }
}, Z = {
  channel: oi,
  lang: Ud,
  unit: Xd
}, oe = {};
for (let t = 0; t <= 255; t++)
  oe[t] = Z.unit.dec2hex(t);
const mt = {
  ALL: 0,
  RGB: 1,
  HSL: 2
};
class Vd {
  constructor() {
    this.type = mt.ALL;
  }
  /* API */
  get() {
    return this.type;
  }
  set(e) {
    if (this.type && this.type !== e)
      throw new Error("Cannot change both RGB and HSL channels at the same time");
    this.type = e;
  }
  reset() {
    this.type = mt.ALL;
  }
  is(e) {
    return this.type === e;
  }
}
class Kd {
  /* CONSTRUCTOR */
  constructor(e, r) {
    this.color = r, this.changed = !1, this.data = e, this.type = new Vd();
  }
  /* API */
  set(e, r) {
    return this.color = r, this.changed = !1, this.data = e, this.type.type = mt.ALL, this;
  }
  /* HELPERS */
  _ensureHSL() {
    const e = this.data, { h: r, s: i, l: a } = e;
    r === void 0 && (e.h = Z.channel.rgb2hsl(e, "h")), i === void 0 && (e.s = Z.channel.rgb2hsl(e, "s")), a === void 0 && (e.l = Z.channel.rgb2hsl(e, "l"));
  }
  _ensureRGB() {
    const e = this.data, { r, g: i, b: a } = e;
    r === void 0 && (e.r = Z.channel.hsl2rgb(e, "r")), i === void 0 && (e.g = Z.channel.hsl2rgb(e, "g")), a === void 0 && (e.b = Z.channel.hsl2rgb(e, "b"));
  }
  /* GETTERS */
  get r() {
    const e = this.data, r = e.r;
    return !this.type.is(mt.HSL) && r !== void 0 ? r : (this._ensureHSL(), Z.channel.hsl2rgb(e, "r"));
  }
  get g() {
    const e = this.data, r = e.g;
    return !this.type.is(mt.HSL) && r !== void 0 ? r : (this._ensureHSL(), Z.channel.hsl2rgb(e, "g"));
  }
  get b() {
    const e = this.data, r = e.b;
    return !this.type.is(mt.HSL) && r !== void 0 ? r : (this._ensureHSL(), Z.channel.hsl2rgb(e, "b"));
  }
  get h() {
    const e = this.data, r = e.h;
    return !this.type.is(mt.RGB) && r !== void 0 ? r : (this._ensureRGB(), Z.channel.rgb2hsl(e, "h"));
  }
  get s() {
    const e = this.data, r = e.s;
    return !this.type.is(mt.RGB) && r !== void 0 ? r : (this._ensureRGB(), Z.channel.rgb2hsl(e, "s"));
  }
  get l() {
    const e = this.data, r = e.l;
    return !this.type.is(mt.RGB) && r !== void 0 ? r : (this._ensureRGB(), Z.channel.rgb2hsl(e, "l"));
  }
  get a() {
    return this.data.a;
  }
  /* SETTERS */
  set r(e) {
    this.type.set(mt.RGB), this.changed = !0, this.data.r = e;
  }
  set g(e) {
    this.type.set(mt.RGB), this.changed = !0, this.data.g = e;
  }
  set b(e) {
    this.type.set(mt.RGB), this.changed = !0, this.data.b = e;
  }
  set h(e) {
    this.type.set(mt.HSL), this.changed = !0, this.data.h = e;
  }
  set s(e) {
    this.type.set(mt.HSL), this.changed = !0, this.data.s = e;
  }
  set l(e) {
    this.type.set(mt.HSL), this.changed = !0, this.data.l = e;
  }
  set a(e) {
    this.changed = !0, this.data.a = e;
  }
}
const Zi = new Kd({ r: 0, g: 0, b: 0, a: 0 }, "transparent"), He = {
  /* VARIABLES */
  re: /^#((?:[a-f0-9]{2}){2,4}|[a-f0-9]{3})$/i,
  /* API */
  parse: (t) => {
    if (t.charCodeAt(0) !== 35)
      return;
    const e = t.match(He.re);
    if (!e)
      return;
    const r = e[1], i = parseInt(r, 16), a = r.length, n = a % 4 === 0, o = a > 4, s = o ? 1 : 17, l = o ? 8 : 4, c = n ? 0 : -1, h = o ? 255 : 15;
    return Zi.set({
      r: (i >> l * (c + 3) & h) * s,
      g: (i >> l * (c + 2) & h) * s,
      b: (i >> l * (c + 1) & h) * s,
      a: n ? (i & h) * s / 255 : 1
    }, t);
  },
  stringify: (t) => {
    const { r: e, g: r, b: i, a } = t;
    return a < 1 ? `#${oe[Math.round(e)]}${oe[Math.round(r)]}${oe[Math.round(i)]}${oe[Math.round(a * 255)]}` : `#${oe[Math.round(e)]}${oe[Math.round(r)]}${oe[Math.round(i)]}`;
  }
}, we = {
  /* VARIABLES */
  re: /^hsla?\(\s*?(-?(?:\d+(?:\.\d+)?|(?:\.\d+))(?:e-?\d+)?(?:deg|grad|rad|turn)?)\s*?(?:,|\s)\s*?(-?(?:\d+(?:\.\d+)?|(?:\.\d+))(?:e-?\d+)?%)\s*?(?:,|\s)\s*?(-?(?:\d+(?:\.\d+)?|(?:\.\d+))(?:e-?\d+)?%)(?:\s*?(?:,|\/)\s*?\+?(-?(?:\d+(?:\.\d+)?|(?:\.\d+))(?:e-?\d+)?(%)?))?\s*?\)$/i,
  hueRe: /^(.+?)(deg|grad|rad|turn)$/i,
  /* HELPERS */
  _hue2deg: (t) => {
    const e = t.match(we.hueRe);
    if (e) {
      const [, r, i] = e;
      switch (i) {
        case "grad":
          return Z.channel.clamp.h(parseFloat(r) * 0.9);
        case "rad":
          return Z.channel.clamp.h(parseFloat(r) * 180 / Math.PI);
        case "turn":
          return Z.channel.clamp.h(parseFloat(r) * 360);
      }
    }
    return Z.channel.clamp.h(parseFloat(t));
  },
  /* API */
  parse: (t) => {
    const e = t.charCodeAt(0);
    if (e !== 104 && e !== 72)
      return;
    const r = t.match(we.re);
    if (!r)
      return;
    const [, i, a, n, o, s] = r;
    return Zi.set({
      h: we._hue2deg(i),
      s: Z.channel.clamp.s(parseFloat(a)),
      l: Z.channel.clamp.l(parseFloat(n)),
      a: o ? Z.channel.clamp.a(s ? parseFloat(o) / 100 : parseFloat(o)) : 1
    }, t);
  },
  stringify: (t) => {
    const { h: e, s: r, l: i, a } = t;
    return a < 1 ? `hsla(${Z.lang.round(e)}, ${Z.lang.round(r)}%, ${Z.lang.round(i)}%, ${a})` : `hsl(${Z.lang.round(e)}, ${Z.lang.round(r)}%, ${Z.lang.round(i)}%)`;
  }
}, wr = {
  /* VARIABLES */
  colors: {
    aliceblue: "#f0f8ff",
    antiquewhite: "#faebd7",
    aqua: "#00ffff",
    aquamarine: "#7fffd4",
    azure: "#f0ffff",
    beige: "#f5f5dc",
    bisque: "#ffe4c4",
    black: "#000000",
    blanchedalmond: "#ffebcd",
    blue: "#0000ff",
    blueviolet: "#8a2be2",
    brown: "#a52a2a",
    burlywood: "#deb887",
    cadetblue: "#5f9ea0",
    chartreuse: "#7fff00",
    chocolate: "#d2691e",
    coral: "#ff7f50",
    cornflowerblue: "#6495ed",
    cornsilk: "#fff8dc",
    crimson: "#dc143c",
    cyanaqua: "#00ffff",
    darkblue: "#00008b",
    darkcyan: "#008b8b",
    darkgoldenrod: "#b8860b",
    darkgray: "#a9a9a9",
    darkgreen: "#006400",
    darkgrey: "#a9a9a9",
    darkkhaki: "#bdb76b",
    darkmagenta: "#8b008b",
    darkolivegreen: "#556b2f",
    darkorange: "#ff8c00",
    darkorchid: "#9932cc",
    darkred: "#8b0000",
    darksalmon: "#e9967a",
    darkseagreen: "#8fbc8f",
    darkslateblue: "#483d8b",
    darkslategray: "#2f4f4f",
    darkslategrey: "#2f4f4f",
    darkturquoise: "#00ced1",
    darkviolet: "#9400d3",
    deeppink: "#ff1493",
    deepskyblue: "#00bfff",
    dimgray: "#696969",
    dimgrey: "#696969",
    dodgerblue: "#1e90ff",
    firebrick: "#b22222",
    floralwhite: "#fffaf0",
    forestgreen: "#228b22",
    fuchsia: "#ff00ff",
    gainsboro: "#dcdcdc",
    ghostwhite: "#f8f8ff",
    gold: "#ffd700",
    goldenrod: "#daa520",
    gray: "#808080",
    green: "#008000",
    greenyellow: "#adff2f",
    grey: "#808080",
    honeydew: "#f0fff0",
    hotpink: "#ff69b4",
    indianred: "#cd5c5c",
    indigo: "#4b0082",
    ivory: "#fffff0",
    khaki: "#f0e68c",
    lavender: "#e6e6fa",
    lavenderblush: "#fff0f5",
    lawngreen: "#7cfc00",
    lemonchiffon: "#fffacd",
    lightblue: "#add8e6",
    lightcoral: "#f08080",
    lightcyan: "#e0ffff",
    lightgoldenrodyellow: "#fafad2",
    lightgray: "#d3d3d3",
    lightgreen: "#90ee90",
    lightgrey: "#d3d3d3",
    lightpink: "#ffb6c1",
    lightsalmon: "#ffa07a",
    lightseagreen: "#20b2aa",
    lightskyblue: "#87cefa",
    lightslategray: "#778899",
    lightslategrey: "#778899",
    lightsteelblue: "#b0c4de",
    lightyellow: "#ffffe0",
    lime: "#00ff00",
    limegreen: "#32cd32",
    linen: "#faf0e6",
    magenta: "#ff00ff",
    maroon: "#800000",
    mediumaquamarine: "#66cdaa",
    mediumblue: "#0000cd",
    mediumorchid: "#ba55d3",
    mediumpurple: "#9370db",
    mediumseagreen: "#3cb371",
    mediumslateblue: "#7b68ee",
    mediumspringgreen: "#00fa9a",
    mediumturquoise: "#48d1cc",
    mediumvioletred: "#c71585",
    midnightblue: "#191970",
    mintcream: "#f5fffa",
    mistyrose: "#ffe4e1",
    moccasin: "#ffe4b5",
    navajowhite: "#ffdead",
    navy: "#000080",
    oldlace: "#fdf5e6",
    olive: "#808000",
    olivedrab: "#6b8e23",
    orange: "#ffa500",
    orangered: "#ff4500",
    orchid: "#da70d6",
    palegoldenrod: "#eee8aa",
    palegreen: "#98fb98",
    paleturquoise: "#afeeee",
    palevioletred: "#db7093",
    papayawhip: "#ffefd5",
    peachpuff: "#ffdab9",
    peru: "#cd853f",
    pink: "#ffc0cb",
    plum: "#dda0dd",
    powderblue: "#b0e0e6",
    purple: "#800080",
    rebeccapurple: "#663399",
    red: "#ff0000",
    rosybrown: "#bc8f8f",
    royalblue: "#4169e1",
    saddlebrown: "#8b4513",
    salmon: "#fa8072",
    sandybrown: "#f4a460",
    seagreen: "#2e8b57",
    seashell: "#fff5ee",
    sienna: "#a0522d",
    silver: "#c0c0c0",
    skyblue: "#87ceeb",
    slateblue: "#6a5acd",
    slategray: "#708090",
    slategrey: "#708090",
    snow: "#fffafa",
    springgreen: "#00ff7f",
    tan: "#d2b48c",
    teal: "#008080",
    thistle: "#d8bfd8",
    transparent: "#00000000",
    turquoise: "#40e0d0",
    violet: "#ee82ee",
    wheat: "#f5deb3",
    white: "#ffffff",
    whitesmoke: "#f5f5f5",
    yellow: "#ffff00",
    yellowgreen: "#9acd32"
  },
  /* API */
  parse: (t) => {
    t = t.toLowerCase();
    const e = wr.colors[t];
    if (e)
      return He.parse(e);
  },
  stringify: (t) => {
    const e = He.stringify(t);
    for (const r in wr.colors)
      if (wr.colors[r] === e)
        return r;
  }
}, mr = {
  /* VARIABLES */
  re: /^rgba?\(\s*?(-?(?:\d+(?:\.\d+)?|(?:\.\d+))(?:e\d+)?(%?))\s*?(?:,|\s)\s*?(-?(?:\d+(?:\.\d+)?|(?:\.\d+))(?:e\d+)?(%?))\s*?(?:,|\s)\s*?(-?(?:\d+(?:\.\d+)?|(?:\.\d+))(?:e\d+)?(%?))(?:\s*?(?:,|\/)\s*?\+?(-?(?:\d+(?:\.\d+)?|(?:\.\d+))(?:e\d+)?(%?)))?\s*?\)$/i,
  /* API */
  parse: (t) => {
    const e = t.charCodeAt(0);
    if (e !== 114 && e !== 82)
      return;
    const r = t.match(mr.re);
    if (!r)
      return;
    const [, i, a, n, o, s, l, c, h] = r;
    return Zi.set({
      r: Z.channel.clamp.r(a ? parseFloat(i) * 2.55 : parseFloat(i)),
      g: Z.channel.clamp.g(o ? parseFloat(n) * 2.55 : parseFloat(n)),
      b: Z.channel.clamp.b(l ? parseFloat(s) * 2.55 : parseFloat(s)),
      a: c ? Z.channel.clamp.a(h ? parseFloat(c) / 100 : parseFloat(c)) : 1
    }, t);
  },
  stringify: (t) => {
    const { r: e, g: r, b: i, a } = t;
    return a < 1 ? `rgba(${Z.lang.round(e)}, ${Z.lang.round(r)}, ${Z.lang.round(i)}, ${Z.lang.round(a)})` : `rgb(${Z.lang.round(e)}, ${Z.lang.round(r)}, ${Z.lang.round(i)})`;
  }
}, Ht = {
  /* VARIABLES */
  format: {
    keyword: wr,
    hex: He,
    rgb: mr,
    rgba: mr,
    hsl: we,
    hsla: we
  },
  /* API */
  parse: (t) => {
    if (typeof t != "string")
      return t;
    const e = He.parse(t) || mr.parse(t) || we.parse(t) || wr.parse(t);
    if (e)
      return e;
    throw new Error(`Unsupported color format: "${t}"`);
  },
  stringify: (t) => !t.changed && t.color ? t.color : t.type.is(mt.HSL) || t.data.r === void 0 ? we.stringify(t) : t.a < 1 || !Number.isInteger(t.r) || !Number.isInteger(t.g) || !Number.isInteger(t.b) ? mr.stringify(t) : He.stringify(t)
}, jo = (t, e) => {
  const r = Ht.parse(t);
  for (const i in e)
    r[i] = Z.channel.clamp[i](e[i]);
  return Ht.stringify(r);
}, kr = (t, e, r = 0, i = 1) => {
  if (typeof t != "number")
    return jo(t, { a: e });
  const a = Zi.set({
    r: Z.channel.clamp.r(t),
    g: Z.channel.clamp.g(e),
    b: Z.channel.clamp.b(r),
    a: Z.channel.clamp.a(i)
  });
  return Ht.stringify(a);
}, Zd = (t) => {
  const { r: e, g: r, b: i } = Ht.parse(t), a = 0.2126 * Z.channel.toLinear(e) + 0.7152 * Z.channel.toLinear(r) + 0.0722 * Z.channel.toLinear(i);
  return Z.lang.round(a);
}, Qd = (t) => Zd(t) >= 0.5, Wr = (t) => !Qd(t), Yo = (t, e, r) => {
  const i = Ht.parse(t), a = i[e], n = Z.channel.clamp[e](a + r);
  return a !== n && (i[e] = n), Ht.stringify(i);
}, W = (t, e) => Yo(t, "l", e), X = (t, e) => Yo(t, "l", -e), _ = (t, e) => {
  const r = Ht.parse(t), i = {};
  for (const a in e)
    e[a] && (i[a] = r[a] + e[a]);
  return jo(t, i);
}, Jd = (t, e, r = 50) => {
  const { r: i, g: a, b: n, a: o } = Ht.parse(t), { r: s, g: l, b: c, a: h } = Ht.parse(e), u = r / 100, f = u * 2 - 1, d = o - h, m = ((f * d === -1 ? f : (f + d) / (1 + f * d)) + 1) / 2, y = 1 - m, x = i * m + s * y, b = a * m + l * y, C = n * m + c * y, w = o * u + h * (1 - u);
  return kr(x, b, C, w);
}, N = (t, e = 100) => {
  const r = Ht.parse(t);
  return r.r = 255 - r.r, r.g = 255 - r.g, r.b = 255 - r.b, Jd(r, t, e);
};
var Go = Object.defineProperty, p = (t, e) => Go(t, "name", { value: e, configurable: !0 }), tp = (t, e) => {
  for (var r in e)
    Go(t, r, { get: e[r], enumerable: !0 });
}, Ut = {
  trace: 0,
  debug: 1,
  info: 2,
  warn: 3,
  error: 4,
  fatal: 5
}, E = {
  trace: /* @__PURE__ */ p((...t) => {
  }, "trace"),
  debug: /* @__PURE__ */ p((...t) => {
  }, "debug"),
  info: /* @__PURE__ */ p((...t) => {
  }, "info"),
  warn: /* @__PURE__ */ p((...t) => {
  }, "warn"),
  error: /* @__PURE__ */ p((...t) => {
  }, "error"),
  fatal: /* @__PURE__ */ p((...t) => {
  }, "fatal")
}, An = /* @__PURE__ */ p(function(t = "fatal") {
  let e = Ut.fatal;
  typeof t == "string" ? t.toLowerCase() in Ut && (e = Ut[t]) : typeof t == "number" && (e = t), E.trace = () => {
  }, E.debug = () => {
  }, E.info = () => {
  }, E.warn = () => {
  }, E.error = () => {
  }, E.fatal = () => {
  }, e <= Ut.fatal && (E.fatal = console.error ? console.error.bind(console, Ft("FATAL"), "color: orange") : console.log.bind(console, "\x1B[35m", Ft("FATAL"))), e <= Ut.error && (E.error = console.error ? console.error.bind(console, Ft("ERROR"), "color: orange") : console.log.bind(console, "\x1B[31m", Ft("ERROR"))), e <= Ut.warn && (E.warn = console.warn ? console.warn.bind(console, Ft("WARN"), "color: orange") : console.log.bind(console, "\x1B[33m", Ft("WARN"))), e <= Ut.info && (E.info = console.info ? console.info.bind(console, Ft("INFO"), "color: lightblue") : console.log.bind(console, "\x1B[34m", Ft("INFO"))), e <= Ut.debug && (E.debug = console.debug ? console.debug.bind(console, Ft("DEBUG"), "color: lightgreen") : console.log.bind(console, "\x1B[32m", Ft("DEBUG"))), e <= Ut.trace && (E.trace = console.debug ? console.debug.bind(console, Ft("TRACE"), "color: lightgreen") : console.log.bind(console, "\x1B[32m", Ft("TRACE")));
}, "setLogLevel"), Ft = /* @__PURE__ */ p((t) => `%c${Gd().format("ss.SSS")} : ${t} : `, "format"), Uo = /^-{3}\s*[\n\r](.*?)[\n\r]-{3}\s*[\n\r]+/s, Sr = /%{2}{\s*(?:(\w+)\s*:|(\w+))\s*(?:(\w+)|((?:(?!}%{2}).|\r?\n)*))?\s*(?:}%{2})?/gi, ep = /\s*%%.*\n/gm, Xo = class extends Error {
  static {
    p(this, "UnknownDiagramError");
  }
  constructor(t) {
    super(t), this.name = "UnknownDiagramError";
  }
}, Ue = {}, Fn = /* @__PURE__ */ p(function(t, e) {
  t = t.replace(Uo, "").replace(Sr, "").replace(ep, `
`);
  for (const [r, { detector: i }] of Object.entries(Ue))
    if (i(t, e))
      return r;
  throw new Xo(
    `No diagram type detected matching given configuration for text: ${t}`
  );
}, "detectType"), Vo = /* @__PURE__ */ p((...t) => {
  for (const { id: e, detector: r, loader: i } of t)
    Ko(e, r, i);
}, "registerLazyLoadedDiagrams"), Ko = /* @__PURE__ */ p((t, e, r) => {
  Ue[t] && E.warn(`Detector with key ${t} already exists. Overwriting.`), Ue[t] = { detector: e, loader: r }, E.debug(`Detector with key ${t} added${r ? " with loader" : ""}`);
}, "addDetector"), rp = /* @__PURE__ */ p((t) => Ue[t].loader, "getDiagramLoader"), Ia = /* @__PURE__ */ p((t, e, { depth: r = 2, clobber: i = !1 } = {}) => {
  const a = { depth: r, clobber: i };
  return Array.isArray(e) && !Array.isArray(t) ? (e.forEach((n) => Ia(t, n, a)), t) : Array.isArray(e) && Array.isArray(t) ? (e.forEach((n) => {
    t.includes(n) || t.push(n);
  }), t) : t === void 0 || r <= 0 ? t != null && typeof t == "object" && typeof e == "object" ? Object.assign(t, e) : e : (e !== void 0 && typeof t == "object" && typeof e == "object" && Object.keys(e).forEach((n) => {
    typeof e[n] == "object" && (t[n] === void 0 || typeof t[n] == "object") ? (t[n] === void 0 && (t[n] = Array.isArray(e[n]) ? [] : {}), t[n] = Ia(t[n], e[n], { depth: r - 1, clobber: i })) : (i || typeof t[n] != "object" && typeof e[n] != "object") && (t[n] = e[n]);
  }), t);
}, "assignWithDepth"), gt = Ia, Qi = "#ffffff", Ji = "#f2f2f2", Ct = /* @__PURE__ */ p((t, e) => e ? _(t, { s: -40, l: 10 }) : _(t, { s: -40, l: -10 }), "mkBorder"), ip = class {
  static {
    p(this, "Theme");
  }
  constructor() {
    this.background = "#f4f4f4", this.primaryColor = "#fff4dd", this.noteBkgColor = "#fff5ad", this.noteTextColor = "#333", this.THEME_COLOR_LIMIT = 12, this.fontFamily = '"trebuchet ms", verdana, arial, sans-serif', this.fontSize = "16px";
  }
  updateColors() {
    if (this.primaryTextColor = this.primaryTextColor || (this.darkMode ? "#eee" : "#333"), this.secondaryColor = this.secondaryColor || _(this.primaryColor, { h: -120 }), this.tertiaryColor = this.tertiaryColor || _(this.primaryColor, { h: 180, l: 5 }), this.primaryBorderColor = this.primaryBorderColor || Ct(this.primaryColor, this.darkMode), this.secondaryBorderColor = this.secondaryBorderColor || Ct(this.secondaryColor, this.darkMode), this.tertiaryBorderColor = this.tertiaryBorderColor || Ct(this.tertiaryColor, this.darkMode), this.noteBorderColor = this.noteBorderColor || Ct(this.noteBkgColor, this.darkMode), this.noteBkgColor = this.noteBkgColor || "#fff5ad", this.noteTextColor = this.noteTextColor || "#333", this.secondaryTextColor = this.secondaryTextColor || N(this.secondaryColor), this.tertiaryTextColor = this.tertiaryTextColor || N(this.tertiaryColor), this.lineColor = this.lineColor || N(this.background), this.arrowheadColor = this.arrowheadColor || N(this.background), this.textColor = this.textColor || this.primaryTextColor, this.border2 = this.border2 || this.tertiaryBorderColor, this.nodeBkg = this.nodeBkg || this.primaryColor, this.mainBkg = this.mainBkg || this.primaryColor, this.nodeBorder = this.nodeBorder || this.primaryBorderColor, this.clusterBkg = this.clusterBkg || this.tertiaryColor, this.clusterBorder = this.clusterBorder || this.tertiaryBorderColor, this.defaultLinkColor = this.defaultLinkColor || this.lineColor, this.titleColor = this.titleColor || this.tertiaryTextColor, this.edgeLabelBackground = this.edgeLabelBackground || (this.darkMode ? X(this.secondaryColor, 30) : this.secondaryColor), this.nodeTextColor = this.nodeTextColor || this.primaryTextColor, this.actorBorder = this.actorBorder || this.primaryBorderColor, this.actorBkg = this.actorBkg || this.mainBkg, this.actorTextColor = this.actorTextColor || this.primaryTextColor, this.actorLineColor = this.actorLineColor || this.actorBorder, this.labelBoxBkgColor = this.labelBoxBkgColor || this.actorBkg, this.signalColor = this.signalColor || this.textColor, this.signalTextColor = this.signalTextColor || this.textColor, this.labelBoxBorderColor = this.labelBoxBorderColor || this.actorBorder, this.labelTextColor = this.labelTextColor || this.actorTextColor, this.loopTextColor = this.loopTextColor || this.actorTextColor, this.activationBorderColor = this.activationBorderColor || X(this.secondaryColor, 10), this.activationBkgColor = this.activationBkgColor || this.secondaryColor, this.sequenceNumberColor = this.sequenceNumberColor || N(this.lineColor), this.sectionBkgColor = this.sectionBkgColor || this.tertiaryColor, this.altSectionBkgColor = this.altSectionBkgColor || "white", this.sectionBkgColor = this.sectionBkgColor || this.secondaryColor, this.sectionBkgColor2 = this.sectionBkgColor2 || this.primaryColor, this.excludeBkgColor = this.excludeBkgColor || "#eeeeee", this.taskBorderColor = this.taskBorderColor || this.primaryBorderColor, this.taskBkgColor = this.taskBkgColor || this.primaryColor, this.activeTaskBorderColor = this.activeTaskBorderColor || this.primaryColor, this.activeTaskBkgColor = this.activeTaskBkgColor || W(this.primaryColor, 23), this.gridColor = this.gridColor || "lightgrey", this.doneTaskBkgColor = this.doneTaskBkgColor || "lightgrey", this.doneTaskBorderColor = this.doneTaskBorderColor || "grey", this.critBorderColor = this.critBorderColor || "#ff8888", this.critBkgColor = this.critBkgColor || "red", this.todayLineColor = this.todayLineColor || "red", this.taskTextColor = this.taskTextColor || this.textColor, this.taskTextOutsideColor = this.taskTextOutsideColor || this.textColor, this.taskTextLightColor = this.taskTextLightColor || this.textColor, this.taskTextColor = this.taskTextColor || this.primaryTextColor, this.taskTextDarkColor = this.taskTextDarkColor || this.textColor, this.taskTextClickableColor = this.taskTextClickableColor || "#003163", this.personBorder = this.personBorder || this.primaryBorderColor, this.personBkg = this.personBkg || this.mainBkg, this.darkMode ? (this.rowOdd = this.rowOdd || X(this.mainBkg, 5) || "#ffffff", this.rowEven = this.rowEven || X(this.mainBkg, 10)) : (this.rowOdd = this.rowOdd || W(this.mainBkg, 75) || "#ffffff", this.rowEven = this.rowEven || W(this.mainBkg, 5)), this.transitionColor = this.transitionColor || this.lineColor, this.transitionLabelColor = this.transitionLabelColor || this.textColor, this.stateLabelColor = this.stateLabelColor || this.stateBkg || this.primaryTextColor, this.stateBkg = this.stateBkg || this.mainBkg, this.labelBackgroundColor = this.labelBackgroundColor || this.stateBkg, this.compositeBackground = this.compositeBackground || this.background || this.tertiaryColor, this.altBackground = this.altBackground || this.tertiaryColor, this.compositeTitleBackground = this.compositeTitleBackground || this.mainBkg, this.compositeBorder = this.compositeBorder || this.nodeBorder, this.innerEndBackground = this.nodeBorder, this.errorBkgColor = this.errorBkgColor || this.tertiaryColor, this.errorTextColor = this.errorTextColor || this.tertiaryTextColor, this.transitionColor = this.transitionColor || this.lineColor, this.specialStateColor = this.lineColor, this.cScale0 = this.cScale0 || this.primaryColor, this.cScale1 = this.cScale1 || this.secondaryColor, this.cScale2 = this.cScale2 || this.tertiaryColor, this.cScale3 = this.cScale3 || _(this.primaryColor, { h: 30 }), this.cScale4 = this.cScale4 || _(this.primaryColor, { h: 60 }), this.cScale5 = this.cScale5 || _(this.primaryColor, { h: 90 }), this.cScale6 = this.cScale6 || _(this.primaryColor, { h: 120 }), this.cScale7 = this.cScale7 || _(this.primaryColor, { h: 150 }), this.cScale8 = this.cScale8 || _(this.primaryColor, { h: 210, l: 150 }), this.cScale9 = this.cScale9 || _(this.primaryColor, { h: 270 }), this.cScale10 = this.cScale10 || _(this.primaryColor, { h: 300 }), this.cScale11 = this.cScale11 || _(this.primaryColor, { h: 330 }), this.darkMode)
      for (let e = 0; e < this.THEME_COLOR_LIMIT; e++)
        this["cScale" + e] = X(this["cScale" + e], 75);
    else
      for (let e = 0; e < this.THEME_COLOR_LIMIT; e++)
        this["cScale" + e] = X(this["cScale" + e], 25);
    for (let e = 0; e < this.THEME_COLOR_LIMIT; e++)
      this["cScaleInv" + e] = this["cScaleInv" + e] || N(this["cScale" + e]);
    for (let e = 0; e < this.THEME_COLOR_LIMIT; e++)
      this.darkMode ? this["cScalePeer" + e] = this["cScalePeer" + e] || W(this["cScale" + e], 10) : this["cScalePeer" + e] = this["cScalePeer" + e] || X(this["cScale" + e], 10);
    this.scaleLabelColor = this.scaleLabelColor || this.labelTextColor;
    for (let e = 0; e < this.THEME_COLOR_LIMIT; e++)
      this["cScaleLabel" + e] = this["cScaleLabel" + e] || this.scaleLabelColor;
    const t = this.darkMode ? -4 : -1;
    for (let e = 0; e < 5; e++)
      this["surface" + e] = this["surface" + e] || _(this.mainBkg, { h: 180, s: -15, l: t * (5 + e * 3) }), this["surfacePeer" + e] = this["surfacePeer" + e] || _(this.mainBkg, { h: 180, s: -15, l: t * (8 + e * 3) });
    this.classText = this.classText || this.textColor, this.fillType0 = this.fillType0 || this.primaryColor, this.fillType1 = this.fillType1 || this.secondaryColor, this.fillType2 = this.fillType2 || _(this.primaryColor, { h: 64 }), this.fillType3 = this.fillType3 || _(this.secondaryColor, { h: 64 }), this.fillType4 = this.fillType4 || _(this.primaryColor, { h: -64 }), this.fillType5 = this.fillType5 || _(this.secondaryColor, { h: -64 }), this.fillType6 = this.fillType6 || _(this.primaryColor, { h: 128 }), this.fillType7 = this.fillType7 || _(this.secondaryColor, { h: 128 }), this.pie1 = this.pie1 || this.primaryColor, this.pie2 = this.pie2 || this.secondaryColor, this.pie3 = this.pie3 || this.tertiaryColor, this.pie4 = this.pie4 || _(this.primaryColor, { l: -10 }), this.pie5 = this.pie5 || _(this.secondaryColor, { l: -10 }), this.pie6 = this.pie6 || _(this.tertiaryColor, { l: -10 }), this.pie7 = this.pie7 || _(this.primaryColor, { h: 60, l: -10 }), this.pie8 = this.pie8 || _(this.primaryColor, { h: -60, l: -10 }), this.pie9 = this.pie9 || _(this.primaryColor, { h: 120, l: 0 }), this.pie10 = this.pie10 || _(this.primaryColor, { h: 60, l: -20 }), this.pie11 = this.pie11 || _(this.primaryColor, { h: -60, l: -20 }), this.pie12 = this.pie12 || _(this.primaryColor, { h: 120, l: -10 }), this.pieTitleTextSize = this.pieTitleTextSize || "25px", this.pieTitleTextColor = this.pieTitleTextColor || this.taskTextDarkColor, this.pieSectionTextSize = this.pieSectionTextSize || "17px", this.pieSectionTextColor = this.pieSectionTextColor || this.textColor, this.pieLegendTextSize = this.pieLegendTextSize || "17px", this.pieLegendTextColor = this.pieLegendTextColor || this.taskTextDarkColor, this.pieStrokeColor = this.pieStrokeColor || "black", this.pieStrokeWidth = this.pieStrokeWidth || "2px", this.pieOuterStrokeWidth = this.pieOuterStrokeWidth || "2px", this.pieOuterStrokeColor = this.pieOuterStrokeColor || "black", this.pieOpacity = this.pieOpacity || "0.7", this.radar = {
      axisColor: this.radar?.axisColor || this.lineColor,
      axisStrokeWidth: this.radar?.axisStrokeWidth || 2,
      axisLabelFontSize: this.radar?.axisLabelFontSize || 12,
      curveOpacity: this.radar?.curveOpacity || 0.5,
      curveStrokeWidth: this.radar?.curveStrokeWidth || 2,
      graticuleColor: this.radar?.graticuleColor || "#DEDEDE",
      graticuleStrokeWidth: this.radar?.graticuleStrokeWidth || 1,
      graticuleOpacity: this.radar?.graticuleOpacity || 0.3,
      legendBoxSize: this.radar?.legendBoxSize || 12,
      legendFontSize: this.radar?.legendFontSize || 12
    }, this.archEdgeColor = this.archEdgeColor || "#777", this.archEdgeArrowColor = this.archEdgeArrowColor || "#777", this.archEdgeWidth = this.archEdgeWidth || "3", this.archGroupBorderColor = this.archGroupBorderColor || "#000", this.archGroupBorderWidth = this.archGroupBorderWidth || "2px", this.quadrant1Fill = this.quadrant1Fill || this.primaryColor, this.quadrant2Fill = this.quadrant2Fill || _(this.primaryColor, { r: 5, g: 5, b: 5 }), this.quadrant3Fill = this.quadrant3Fill || _(this.primaryColor, { r: 10, g: 10, b: 10 }), this.quadrant4Fill = this.quadrant4Fill || _(this.primaryColor, { r: 15, g: 15, b: 15 }), this.quadrant1TextFill = this.quadrant1TextFill || this.primaryTextColor, this.quadrant2TextFill = this.quadrant2TextFill || _(this.primaryTextColor, { r: -5, g: -5, b: -5 }), this.quadrant3TextFill = this.quadrant3TextFill || _(this.primaryTextColor, { r: -10, g: -10, b: -10 }), this.quadrant4TextFill = this.quadrant4TextFill || _(this.primaryTextColor, { r: -15, g: -15, b: -15 }), this.quadrantPointFill = this.quadrantPointFill || Wr(this.quadrant1Fill) ? W(this.quadrant1Fill) : X(this.quadrant1Fill), this.quadrantPointTextFill = this.quadrantPointTextFill || this.primaryTextColor, this.quadrantXAxisTextFill = this.quadrantXAxisTextFill || this.primaryTextColor, this.quadrantYAxisTextFill = this.quadrantYAxisTextFill || this.primaryTextColor, this.quadrantInternalBorderStrokeFill = this.quadrantInternalBorderStrokeFill || this.primaryBorderColor, this.quadrantExternalBorderStrokeFill = this.quadrantExternalBorderStrokeFill || this.primaryBorderColor, this.quadrantTitleFill = this.quadrantTitleFill || this.primaryTextColor, this.xyChart = {
      backgroundColor: this.xyChart?.backgroundColor || this.background,
      titleColor: this.xyChart?.titleColor || this.primaryTextColor,
      xAxisTitleColor: this.xyChart?.xAxisTitleColor || this.primaryTextColor,
      xAxisLabelColor: this.xyChart?.xAxisLabelColor || this.primaryTextColor,
      xAxisTickColor: this.xyChart?.xAxisTickColor || this.primaryTextColor,
      xAxisLineColor: this.xyChart?.xAxisLineColor || this.primaryTextColor,
      yAxisTitleColor: this.xyChart?.yAxisTitleColor || this.primaryTextColor,
      yAxisLabelColor: this.xyChart?.yAxisLabelColor || this.primaryTextColor,
      yAxisTickColor: this.xyChart?.yAxisTickColor || this.primaryTextColor,
      yAxisLineColor: this.xyChart?.yAxisLineColor || this.primaryTextColor,
      plotColorPalette: this.xyChart?.plotColorPalette || "#FFF4DD,#FFD8B1,#FFA07A,#ECEFF1,#D6DBDF,#C3E0A8,#FFB6A4,#FFD74D,#738FA7,#FFFFF0"
    }, this.requirementBackground = this.requirementBackground || this.primaryColor, this.requirementBorderColor = this.requirementBorderColor || this.primaryBorderColor, this.requirementBorderSize = this.requirementBorderSize || "1", this.requirementTextColor = this.requirementTextColor || this.primaryTextColor, this.relationColor = this.relationColor || this.lineColor, this.relationLabelBackground = this.relationLabelBackground || (this.darkMode ? X(this.secondaryColor, 30) : this.secondaryColor), this.relationLabelColor = this.relationLabelColor || this.actorTextColor, this.git0 = this.git0 || this.primaryColor, this.git1 = this.git1 || this.secondaryColor, this.git2 = this.git2 || this.tertiaryColor, this.git3 = this.git3 || _(this.primaryColor, { h: -30 }), this.git4 = this.git4 || _(this.primaryColor, { h: -60 }), this.git5 = this.git5 || _(this.primaryColor, { h: -90 }), this.git6 = this.git6 || _(this.primaryColor, { h: 60 }), this.git7 = this.git7 || _(this.primaryColor, { h: 120 }), this.darkMode ? (this.git0 = W(this.git0, 25), this.git1 = W(this.git1, 25), this.git2 = W(this.git2, 25), this.git3 = W(this.git3, 25), this.git4 = W(this.git4, 25), this.git5 = W(this.git5, 25), this.git6 = W(this.git6, 25), this.git7 = W(this.git7, 25)) : (this.git0 = X(this.git0, 25), this.git1 = X(this.git1, 25), this.git2 = X(this.git2, 25), this.git3 = X(this.git3, 25), this.git4 = X(this.git4, 25), this.git5 = X(this.git5, 25), this.git6 = X(this.git6, 25), this.git7 = X(this.git7, 25)), this.gitInv0 = this.gitInv0 || N(this.git0), this.gitInv1 = this.gitInv1 || N(this.git1), this.gitInv2 = this.gitInv2 || N(this.git2), this.gitInv3 = this.gitInv3 || N(this.git3), this.gitInv4 = this.gitInv4 || N(this.git4), this.gitInv5 = this.gitInv5 || N(this.git5), this.gitInv6 = this.gitInv6 || N(this.git6), this.gitInv7 = this.gitInv7 || N(this.git7), this.branchLabelColor = this.branchLabelColor || (this.darkMode ? "black" : this.labelTextColor), this.gitBranchLabel0 = this.gitBranchLabel0 || this.branchLabelColor, this.gitBranchLabel1 = this.gitBranchLabel1 || this.branchLabelColor, this.gitBranchLabel2 = this.gitBranchLabel2 || this.branchLabelColor, this.gitBranchLabel3 = this.gitBranchLabel3 || this.branchLabelColor, this.gitBranchLabel4 = this.gitBranchLabel4 || this.branchLabelColor, this.gitBranchLabel5 = this.gitBranchLabel5 || this.branchLabelColor, this.gitBranchLabel6 = this.gitBranchLabel6 || this.branchLabelColor, this.gitBranchLabel7 = this.gitBranchLabel7 || this.branchLabelColor, this.tagLabelColor = this.tagLabelColor || this.primaryTextColor, this.tagLabelBackground = this.tagLabelBackground || this.primaryColor, this.tagLabelBorder = this.tagBorder || this.primaryBorderColor, this.tagLabelFontSize = this.tagLabelFontSize || "10px", this.commitLabelColor = this.commitLabelColor || this.secondaryTextColor, this.commitLabelBackground = this.commitLabelBackground || this.secondaryColor, this.commitLabelFontSize = this.commitLabelFontSize || "10px", this.attributeBackgroundColorOdd = this.attributeBackgroundColorOdd || Qi, this.attributeBackgroundColorEven = this.attributeBackgroundColorEven || Ji;
  }
  calculate(t) {
    if (typeof t != "object") {
      this.updateColors();
      return;
    }
    const e = Object.keys(t);
    e.forEach((r) => {
      this[r] = t[r];
    }), this.updateColors(), e.forEach((r) => {
      this[r] = t[r];
    });
  }
}, ap = /* @__PURE__ */ p((t) => {
  const e = new ip();
  return e.calculate(t), e;
}, "getThemeVariables"), np = class {
  static {
    p(this, "Theme");
  }
  constructor() {
    this.background = "#333", this.primaryColor = "#1f2020", this.secondaryColor = W(this.primaryColor, 16), this.tertiaryColor = _(this.primaryColor, { h: -160 }), this.primaryBorderColor = N(this.background), this.secondaryBorderColor = Ct(this.secondaryColor, this.darkMode), this.tertiaryBorderColor = Ct(this.tertiaryColor, this.darkMode), this.primaryTextColor = N(this.primaryColor), this.secondaryTextColor = N(this.secondaryColor), this.tertiaryTextColor = N(this.tertiaryColor), this.lineColor = N(this.background), this.textColor = N(this.background), this.mainBkg = "#1f2020", this.secondBkg = "calculated", this.mainContrastColor = "lightgrey", this.darkTextColor = W(N("#323D47"), 10), this.lineColor = "calculated", this.border1 = "#ccc", this.border2 = kr(255, 255, 255, 0.25), this.arrowheadColor = "calculated", this.fontFamily = '"trebuchet ms", verdana, arial, sans-serif', this.fontSize = "16px", this.labelBackground = "#181818", this.textColor = "#ccc", this.THEME_COLOR_LIMIT = 12, this.nodeBkg = "calculated", this.nodeBorder = "calculated", this.clusterBkg = "calculated", this.clusterBorder = "calculated", this.defaultLinkColor = "calculated", this.titleColor = "#F9FFFE", this.edgeLabelBackground = "calculated", this.actorBorder = "calculated", this.actorBkg = "calculated", this.actorTextColor = "calculated", this.actorLineColor = "calculated", this.signalColor = "calculated", this.signalTextColor = "calculated", this.labelBoxBkgColor = "calculated", this.labelBoxBorderColor = "calculated", this.labelTextColor = "calculated", this.loopTextColor = "calculated", this.noteBorderColor = "calculated", this.noteBkgColor = "#fff5ad", this.noteTextColor = "calculated", this.activationBorderColor = "calculated", this.activationBkgColor = "calculated", this.sequenceNumberColor = "black", this.sectionBkgColor = X("#EAE8D9", 30), this.altSectionBkgColor = "calculated", this.sectionBkgColor2 = "#EAE8D9", this.excludeBkgColor = X(this.sectionBkgColor, 10), this.taskBorderColor = kr(255, 255, 255, 70), this.taskBkgColor = "calculated", this.taskTextColor = "calculated", this.taskTextLightColor = "calculated", this.taskTextOutsideColor = "calculated", this.taskTextClickableColor = "#003163", this.activeTaskBorderColor = kr(255, 255, 255, 50), this.activeTaskBkgColor = "#81B1DB", this.gridColor = "calculated", this.doneTaskBkgColor = "calculated", this.doneTaskBorderColor = "grey", this.critBorderColor = "#E83737", this.critBkgColor = "#E83737", this.taskTextDarkColor = "calculated", this.todayLineColor = "#DB5757", this.personBorder = this.primaryBorderColor, this.personBkg = this.mainBkg, this.archEdgeColor = "calculated", this.archEdgeArrowColor = "calculated", this.archEdgeWidth = "3", this.archGroupBorderColor = this.primaryBorderColor, this.archGroupBorderWidth = "2px", this.rowOdd = this.rowOdd || W(this.mainBkg, 5) || "#ffffff", this.rowEven = this.rowEven || X(this.mainBkg, 10), this.labelColor = "calculated", this.errorBkgColor = "#a44141", this.errorTextColor = "#ddd";
  }
  updateColors() {
    this.secondBkg = W(this.mainBkg, 16), this.lineColor = this.mainContrastColor, this.arrowheadColor = this.mainContrastColor, this.nodeBkg = this.mainBkg, this.nodeBorder = this.border1, this.clusterBkg = this.secondBkg, this.clusterBorder = this.border2, this.defaultLinkColor = this.lineColor, this.edgeLabelBackground = W(this.labelBackground, 25), this.actorBorder = this.border1, this.actorBkg = this.mainBkg, this.actorTextColor = this.mainContrastColor, this.actorLineColor = this.actorBorder, this.signalColor = this.mainContrastColor, this.signalTextColor = this.mainContrastColor, this.labelBoxBkgColor = this.actorBkg, this.labelBoxBorderColor = this.actorBorder, this.labelTextColor = this.mainContrastColor, this.loopTextColor = this.mainContrastColor, this.noteBorderColor = this.secondaryBorderColor, this.noteBkgColor = this.secondBkg, this.noteTextColor = this.secondaryTextColor, this.activationBorderColor = this.border1, this.activationBkgColor = this.secondBkg, this.altSectionBkgColor = this.background, this.taskBkgColor = W(this.mainBkg, 23), this.taskTextColor = this.darkTextColor, this.taskTextLightColor = this.mainContrastColor, this.taskTextOutsideColor = this.taskTextLightColor, this.gridColor = this.mainContrastColor, this.doneTaskBkgColor = this.mainContrastColor, this.taskTextDarkColor = this.darkTextColor, this.archEdgeColor = this.lineColor, this.archEdgeArrowColor = this.lineColor, this.transitionColor = this.transitionColor || this.lineColor, this.transitionLabelColor = this.transitionLabelColor || this.textColor, this.stateLabelColor = this.stateLabelColor || this.stateBkg || this.primaryTextColor, this.stateBkg = this.stateBkg || this.mainBkg, this.labelBackgroundColor = this.labelBackgroundColor || this.stateBkg, this.compositeBackground = this.compositeBackground || this.background || this.tertiaryColor, this.altBackground = this.altBackground || "#555", this.compositeTitleBackground = this.compositeTitleBackground || this.mainBkg, this.compositeBorder = this.compositeBorder || this.nodeBorder, this.innerEndBackground = this.primaryBorderColor, this.specialStateColor = "#f4f4f4", this.errorBkgColor = this.errorBkgColor || this.tertiaryColor, this.errorTextColor = this.errorTextColor || this.tertiaryTextColor, this.fillType0 = this.primaryColor, this.fillType1 = this.secondaryColor, this.fillType2 = _(this.primaryColor, { h: 64 }), this.fillType3 = _(this.secondaryColor, { h: 64 }), this.fillType4 = _(this.primaryColor, { h: -64 }), this.fillType5 = _(this.secondaryColor, { h: -64 }), this.fillType6 = _(this.primaryColor, { h: 128 }), this.fillType7 = _(this.secondaryColor, { h: 128 }), this.cScale1 = this.cScale1 || "#0b0000", this.cScale2 = this.cScale2 || "#4d1037", this.cScale3 = this.cScale3 || "#3f5258", this.cScale4 = this.cScale4 || "#4f2f1b", this.cScale5 = this.cScale5 || "#6e0a0a", this.cScale6 = this.cScale6 || "#3b0048", this.cScale7 = this.cScale7 || "#995a01", this.cScale8 = this.cScale8 || "#154706", this.cScale9 = this.cScale9 || "#161722", this.cScale10 = this.cScale10 || "#00296f", this.cScale11 = this.cScale11 || "#01629c", this.cScale12 = this.cScale12 || "#010029", this.cScale0 = this.cScale0 || this.primaryColor, this.cScale1 = this.cScale1 || this.secondaryColor, this.cScale2 = this.cScale2 || this.tertiaryColor, this.cScale3 = this.cScale3 || _(this.primaryColor, { h: 30 }), this.cScale4 = this.cScale4 || _(this.primaryColor, { h: 60 }), this.cScale5 = this.cScale5 || _(this.primaryColor, { h: 90 }), this.cScale6 = this.cScale6 || _(this.primaryColor, { h: 120 }), this.cScale7 = this.cScale7 || _(this.primaryColor, { h: 150 }), this.cScale8 = this.cScale8 || _(this.primaryColor, { h: 210 }), this.cScale9 = this.cScale9 || _(this.primaryColor, { h: 270 }), this.cScale10 = this.cScale10 || _(this.primaryColor, { h: 300 }), this.cScale11 = this.cScale11 || _(this.primaryColor, { h: 330 });
    for (let t = 0; t < this.THEME_COLOR_LIMIT; t++)
      this["cScaleInv" + t] = this["cScaleInv" + t] || N(this["cScale" + t]);
    for (let t = 0; t < this.THEME_COLOR_LIMIT; t++)
      this["cScalePeer" + t] = this["cScalePeer" + t] || W(this["cScale" + t], 10);
    for (let t = 0; t < 5; t++)
      this["surface" + t] = this["surface" + t] || _(this.mainBkg, { h: 30, s: -30, l: -(-10 + t * 4) }), this["surfacePeer" + t] = this["surfacePeer" + t] || _(this.mainBkg, { h: 30, s: -30, l: -(-7 + t * 4) });
    this.scaleLabelColor = this.scaleLabelColor || (this.darkMode ? "black" : this.labelTextColor);
    for (let t = 0; t < this.THEME_COLOR_LIMIT; t++)
      this["cScaleLabel" + t] = this["cScaleLabel" + t] || this.scaleLabelColor;
    for (let t = 0; t < this.THEME_COLOR_LIMIT; t++)
      this["pie" + t] = this["cScale" + t];
    this.pieTitleTextSize = this.pieTitleTextSize || "25px", this.pieTitleTextColor = this.pieTitleTextColor || this.taskTextDarkColor, this.pieSectionTextSize = this.pieSectionTextSize || "17px", this.pieSectionTextColor = this.pieSectionTextColor || this.textColor, this.pieLegendTextSize = this.pieLegendTextSize || "17px", this.pieLegendTextColor = this.pieLegendTextColor || this.taskTextDarkColor, this.pieStrokeColor = this.pieStrokeColor || "black", this.pieStrokeWidth = this.pieStrokeWidth || "2px", this.pieOuterStrokeWidth = this.pieOuterStrokeWidth || "2px", this.pieOuterStrokeColor = this.pieOuterStrokeColor || "black", this.pieOpacity = this.pieOpacity || "0.7", this.quadrant1Fill = this.quadrant1Fill || this.primaryColor, this.quadrant2Fill = this.quadrant2Fill || _(this.primaryColor, { r: 5, g: 5, b: 5 }), this.quadrant3Fill = this.quadrant3Fill || _(this.primaryColor, { r: 10, g: 10, b: 10 }), this.quadrant4Fill = this.quadrant4Fill || _(this.primaryColor, { r: 15, g: 15, b: 15 }), this.quadrant1TextFill = this.quadrant1TextFill || this.primaryTextColor, this.quadrant2TextFill = this.quadrant2TextFill || _(this.primaryTextColor, { r: -5, g: -5, b: -5 }), this.quadrant3TextFill = this.quadrant3TextFill || _(this.primaryTextColor, { r: -10, g: -10, b: -10 }), this.quadrant4TextFill = this.quadrant4TextFill || _(this.primaryTextColor, { r: -15, g: -15, b: -15 }), this.quadrantPointFill = this.quadrantPointFill || Wr(this.quadrant1Fill) ? W(this.quadrant1Fill) : X(this.quadrant1Fill), this.quadrantPointTextFill = this.quadrantPointTextFill || this.primaryTextColor, this.quadrantXAxisTextFill = this.quadrantXAxisTextFill || this.primaryTextColor, this.quadrantYAxisTextFill = this.quadrantYAxisTextFill || this.primaryTextColor, this.quadrantInternalBorderStrokeFill = this.quadrantInternalBorderStrokeFill || this.primaryBorderColor, this.quadrantExternalBorderStrokeFill = this.quadrantExternalBorderStrokeFill || this.primaryBorderColor, this.quadrantTitleFill = this.quadrantTitleFill || this.primaryTextColor, this.xyChart = {
      backgroundColor: this.xyChart?.backgroundColor || this.background,
      titleColor: this.xyChart?.titleColor || this.primaryTextColor,
      xAxisTitleColor: this.xyChart?.xAxisTitleColor || this.primaryTextColor,
      xAxisLabelColor: this.xyChart?.xAxisLabelColor || this.primaryTextColor,
      xAxisTickColor: this.xyChart?.xAxisTickColor || this.primaryTextColor,
      xAxisLineColor: this.xyChart?.xAxisLineColor || this.primaryTextColor,
      yAxisTitleColor: this.xyChart?.yAxisTitleColor || this.primaryTextColor,
      yAxisLabelColor: this.xyChart?.yAxisLabelColor || this.primaryTextColor,
      yAxisTickColor: this.xyChart?.yAxisTickColor || this.primaryTextColor,
      yAxisLineColor: this.xyChart?.yAxisLineColor || this.primaryTextColor,
      plotColorPalette: this.xyChart?.plotColorPalette || "#3498db,#2ecc71,#e74c3c,#f1c40f,#bdc3c7,#ffffff,#34495e,#9b59b6,#1abc9c,#e67e22"
    }, this.packet = {
      startByteColor: this.primaryTextColor,
      endByteColor: this.primaryTextColor,
      labelColor: this.primaryTextColor,
      titleColor: this.primaryTextColor,
      blockStrokeColor: this.primaryTextColor,
      blockFillColor: this.background
    }, this.radar = {
      axisColor: this.radar?.axisColor || this.lineColor,
      axisStrokeWidth: this.radar?.axisStrokeWidth || 2,
      axisLabelFontSize: this.radar?.axisLabelFontSize || 12,
      curveOpacity: this.radar?.curveOpacity || 0.5,
      curveStrokeWidth: this.radar?.curveStrokeWidth || 2,
      graticuleColor: this.radar?.graticuleColor || "#DEDEDE",
      graticuleStrokeWidth: this.radar?.graticuleStrokeWidth || 1,
      graticuleOpacity: this.radar?.graticuleOpacity || 0.3,
      legendBoxSize: this.radar?.legendBoxSize || 12,
      legendFontSize: this.radar?.legendFontSize || 12
    }, this.classText = this.primaryTextColor, this.requirementBackground = this.requirementBackground || this.primaryColor, this.requirementBorderColor = this.requirementBorderColor || this.primaryBorderColor, this.requirementBorderSize = this.requirementBorderSize || "1", this.requirementTextColor = this.requirementTextColor || this.primaryTextColor, this.relationColor = this.relationColor || this.lineColor, this.relationLabelBackground = this.relationLabelBackground || (this.darkMode ? X(this.secondaryColor, 30) : this.secondaryColor), this.relationLabelColor = this.relationLabelColor || this.actorTextColor, this.git0 = W(this.secondaryColor, 20), this.git1 = W(this.pie2 || this.secondaryColor, 20), this.git2 = W(this.pie3 || this.tertiaryColor, 20), this.git3 = W(this.pie4 || _(this.primaryColor, { h: -30 }), 20), this.git4 = W(this.pie5 || _(this.primaryColor, { h: -60 }), 20), this.git5 = W(this.pie6 || _(this.primaryColor, { h: -90 }), 10), this.git6 = W(this.pie7 || _(this.primaryColor, { h: 60 }), 10), this.git7 = W(this.pie8 || _(this.primaryColor, { h: 120 }), 20), this.gitInv0 = this.gitInv0 || N(this.git0), this.gitInv1 = this.gitInv1 || N(this.git1), this.gitInv2 = this.gitInv2 || N(this.git2), this.gitInv3 = this.gitInv3 || N(this.git3), this.gitInv4 = this.gitInv4 || N(this.git4), this.gitInv5 = this.gitInv5 || N(this.git5), this.gitInv6 = this.gitInv6 || N(this.git6), this.gitInv7 = this.gitInv7 || N(this.git7), this.gitBranchLabel0 = this.gitBranchLabel0 || N(this.labelTextColor), this.gitBranchLabel1 = this.gitBranchLabel1 || this.labelTextColor, this.gitBranchLabel2 = this.gitBranchLabel2 || this.labelTextColor, this.gitBranchLabel3 = this.gitBranchLabel3 || N(this.labelTextColor), this.gitBranchLabel4 = this.gitBranchLabel4 || this.labelTextColor, this.gitBranchLabel5 = this.gitBranchLabel5 || this.labelTextColor, this.gitBranchLabel6 = this.gitBranchLabel6 || this.labelTextColor, this.gitBranchLabel7 = this.gitBranchLabel7 || this.labelTextColor, this.tagLabelColor = this.tagLabelColor || this.primaryTextColor, this.tagLabelBackground = this.tagLabelBackground || this.primaryColor, this.tagLabelBorder = this.tagBorder || this.primaryBorderColor, this.tagLabelFontSize = this.tagLabelFontSize || "10px", this.commitLabelColor = this.commitLabelColor || this.secondaryTextColor, this.commitLabelBackground = this.commitLabelBackground || this.secondaryColor, this.commitLabelFontSize = this.commitLabelFontSize || "10px", this.attributeBackgroundColorOdd = this.attributeBackgroundColorOdd || W(this.background, 12), this.attributeBackgroundColorEven = this.attributeBackgroundColorEven || W(this.background, 2), this.nodeBorder = this.nodeBorder || "#999";
  }
  calculate(t) {
    if (typeof t != "object") {
      this.updateColors();
      return;
    }
    const e = Object.keys(t);
    e.forEach((r) => {
      this[r] = t[r];
    }), this.updateColors(), e.forEach((r) => {
      this[r] = t[r];
    });
  }
}, sp = /* @__PURE__ */ p((t) => {
  const e = new np();
  return e.calculate(t), e;
}, "getThemeVariables"), op = class {
  static {
    p(this, "Theme");
  }
  constructor() {
    this.background = "#f4f4f4", this.primaryColor = "#ECECFF", this.secondaryColor = _(this.primaryColor, { h: 120 }), this.secondaryColor = "#ffffde", this.tertiaryColor = _(this.primaryColor, { h: -160 }), this.primaryBorderColor = Ct(this.primaryColor, this.darkMode), this.secondaryBorderColor = Ct(this.secondaryColor, this.darkMode), this.tertiaryBorderColor = Ct(this.tertiaryColor, this.darkMode), this.primaryTextColor = N(this.primaryColor), this.secondaryTextColor = N(this.secondaryColor), this.tertiaryTextColor = N(this.tertiaryColor), this.lineColor = N(this.background), this.textColor = N(this.background), this.background = "white", this.mainBkg = "#ECECFF", this.secondBkg = "#ffffde", this.lineColor = "#333333", this.border1 = "#9370DB", this.border2 = "#aaaa33", this.arrowheadColor = "#333333", this.fontFamily = '"trebuchet ms", verdana, arial, sans-serif', this.fontSize = "16px", this.labelBackground = "rgba(232,232,232, 0.8)", this.textColor = "#333", this.THEME_COLOR_LIMIT = 12, this.nodeBkg = "calculated", this.nodeBorder = "calculated", this.clusterBkg = "calculated", this.clusterBorder = "calculated", this.defaultLinkColor = "calculated", this.titleColor = "calculated", this.edgeLabelBackground = "calculated", this.actorBorder = "calculated", this.actorBkg = "calculated", this.actorTextColor = "black", this.actorLineColor = "calculated", this.signalColor = "calculated", this.signalTextColor = "calculated", this.labelBoxBkgColor = "calculated", this.labelBoxBorderColor = "calculated", this.labelTextColor = "calculated", this.loopTextColor = "calculated", this.noteBorderColor = "calculated", this.noteBkgColor = "#fff5ad", this.noteTextColor = "calculated", this.activationBorderColor = "#666", this.activationBkgColor = "#f4f4f4", this.sequenceNumberColor = "white", this.sectionBkgColor = "calculated", this.altSectionBkgColor = "calculated", this.sectionBkgColor2 = "calculated", this.excludeBkgColor = "#eeeeee", this.taskBorderColor = "calculated", this.taskBkgColor = "calculated", this.taskTextLightColor = "calculated", this.taskTextColor = this.taskTextLightColor, this.taskTextDarkColor = "calculated", this.taskTextOutsideColor = this.taskTextDarkColor, this.taskTextClickableColor = "calculated", this.activeTaskBorderColor = "calculated", this.activeTaskBkgColor = "calculated", this.gridColor = "calculated", this.doneTaskBkgColor = "calculated", this.doneTaskBorderColor = "calculated", this.critBorderColor = "calculated", this.critBkgColor = "calculated", this.todayLineColor = "calculated", this.sectionBkgColor = kr(102, 102, 255, 0.49), this.altSectionBkgColor = "white", this.sectionBkgColor2 = "#fff400", this.taskBorderColor = "#534fbc", this.taskBkgColor = "#8a90dd", this.taskTextLightColor = "white", this.taskTextColor = "calculated", this.taskTextDarkColor = "black", this.taskTextOutsideColor = "calculated", this.taskTextClickableColor = "#003163", this.activeTaskBorderColor = "#534fbc", this.activeTaskBkgColor = "#bfc7ff", this.gridColor = "lightgrey", this.doneTaskBkgColor = "lightgrey", this.doneTaskBorderColor = "grey", this.critBorderColor = "#ff8888", this.critBkgColor = "red", this.todayLineColor = "red", this.personBorder = this.primaryBorderColor, this.personBkg = this.mainBkg, this.archEdgeColor = "calculated", this.archEdgeArrowColor = "calculated", this.archEdgeWidth = "3", this.archGroupBorderColor = this.primaryBorderColor, this.archGroupBorderWidth = "2px", this.rowOdd = "calculated", this.rowEven = "calculated", this.labelColor = "black", this.errorBkgColor = "#552222", this.errorTextColor = "#552222", this.updateColors();
  }
  updateColors() {
    this.cScale0 = this.cScale0 || this.primaryColor, this.cScale1 = this.cScale1 || this.secondaryColor, this.cScale2 = this.cScale2 || this.tertiaryColor, this.cScale3 = this.cScale3 || _(this.primaryColor, { h: 30 }), this.cScale4 = this.cScale4 || _(this.primaryColor, { h: 60 }), this.cScale5 = this.cScale5 || _(this.primaryColor, { h: 90 }), this.cScale6 = this.cScale6 || _(this.primaryColor, { h: 120 }), this.cScale7 = this.cScale7 || _(this.primaryColor, { h: 150 }), this.cScale8 = this.cScale8 || _(this.primaryColor, { h: 210 }), this.cScale9 = this.cScale9 || _(this.primaryColor, { h: 270 }), this.cScale10 = this.cScale10 || _(this.primaryColor, { h: 300 }), this.cScale11 = this.cScale11 || _(this.primaryColor, { h: 330 }), this.cScalePeer1 = this.cScalePeer1 || X(this.secondaryColor, 45), this.cScalePeer2 = this.cScalePeer2 || X(this.tertiaryColor, 40);
    for (let t = 0; t < this.THEME_COLOR_LIMIT; t++)
      this["cScale" + t] = X(this["cScale" + t], 10), this["cScalePeer" + t] = this["cScalePeer" + t] || X(this["cScale" + t], 25);
    for (let t = 0; t < this.THEME_COLOR_LIMIT; t++)
      this["cScaleInv" + t] = this["cScaleInv" + t] || _(this["cScale" + t], { h: 180 });
    for (let t = 0; t < 5; t++)
      this["surface" + t] = this["surface" + t] || _(this.mainBkg, { h: 30, l: -(5 + t * 5) }), this["surfacePeer" + t] = this["surfacePeer" + t] || _(this.mainBkg, { h: 30, l: -(7 + t * 5) });
    if (this.scaleLabelColor = this.scaleLabelColor !== "calculated" && this.scaleLabelColor ? this.scaleLabelColor : this.labelTextColor, this.labelTextColor !== "calculated") {
      this.cScaleLabel0 = this.cScaleLabel0 || N(this.labelTextColor), this.cScaleLabel3 = this.cScaleLabel3 || N(this.labelTextColor);
      for (let t = 0; t < this.THEME_COLOR_LIMIT; t++)
        this["cScaleLabel" + t] = this["cScaleLabel" + t] || this.labelTextColor;
    }
    this.nodeBkg = this.mainBkg, this.nodeBorder = this.border1, this.clusterBkg = this.secondBkg, this.clusterBorder = this.border2, this.defaultLinkColor = this.lineColor, this.titleColor = this.textColor, this.edgeLabelBackground = this.labelBackground, this.actorBorder = W(this.border1, 23), this.actorBkg = this.mainBkg, this.labelBoxBkgColor = this.actorBkg, this.signalColor = this.textColor, this.signalTextColor = this.textColor, this.labelBoxBorderColor = this.actorBorder, this.labelTextColor = this.actorTextColor, this.loopTextColor = this.actorTextColor, this.noteBorderColor = this.border2, this.noteTextColor = this.actorTextColor, this.actorLineColor = this.actorBorder, this.taskTextColor = this.taskTextLightColor, this.taskTextOutsideColor = this.taskTextDarkColor, this.archEdgeColor = this.lineColor, this.archEdgeArrowColor = this.lineColor, this.rowOdd = this.rowOdd || W(this.primaryColor, 75) || "#ffffff", this.rowEven = this.rowEven || W(this.primaryColor, 1), this.transitionColor = this.transitionColor || this.lineColor, this.transitionLabelColor = this.transitionLabelColor || this.textColor, this.stateLabelColor = this.stateLabelColor || this.stateBkg || this.primaryTextColor, this.stateBkg = this.stateBkg || this.mainBkg, this.labelBackgroundColor = this.labelBackgroundColor || this.stateBkg, this.compositeBackground = this.compositeBackground || this.background || this.tertiaryColor, this.altBackground = this.altBackground || "#f0f0f0", this.compositeTitleBackground = this.compositeTitleBackground || this.mainBkg, this.compositeBorder = this.compositeBorder || this.nodeBorder, this.innerEndBackground = this.nodeBorder, this.specialStateColor = this.lineColor, this.errorBkgColor = this.errorBkgColor || this.tertiaryColor, this.errorTextColor = this.errorTextColor || this.tertiaryTextColor, this.transitionColor = this.transitionColor || this.lineColor, this.classText = this.primaryTextColor, this.fillType0 = this.primaryColor, this.fillType1 = this.secondaryColor, this.fillType2 = _(this.primaryColor, { h: 64 }), this.fillType3 = _(this.secondaryColor, { h: 64 }), this.fillType4 = _(this.primaryColor, { h: -64 }), this.fillType5 = _(this.secondaryColor, { h: -64 }), this.fillType6 = _(this.primaryColor, { h: 128 }), this.fillType7 = _(this.secondaryColor, { h: 128 }), this.pie1 = this.pie1 || this.primaryColor, this.pie2 = this.pie2 || this.secondaryColor, this.pie3 = this.pie3 || _(this.tertiaryColor, { l: -40 }), this.pie4 = this.pie4 || _(this.primaryColor, { l: -10 }), this.pie5 = this.pie5 || _(this.secondaryColor, { l: -30 }), this.pie6 = this.pie6 || _(this.tertiaryColor, { l: -20 }), this.pie7 = this.pie7 || _(this.primaryColor, { h: 60, l: -20 }), this.pie8 = this.pie8 || _(this.primaryColor, { h: -60, l: -40 }), this.pie9 = this.pie9 || _(this.primaryColor, { h: 120, l: -40 }), this.pie10 = this.pie10 || _(this.primaryColor, { h: 60, l: -40 }), this.pie11 = this.pie11 || _(this.primaryColor, { h: -90, l: -40 }), this.pie12 = this.pie12 || _(this.primaryColor, { h: 120, l: -30 }), this.pieTitleTextSize = this.pieTitleTextSize || "25px", this.pieTitleTextColor = this.pieTitleTextColor || this.taskTextDarkColor, this.pieSectionTextSize = this.pieSectionTextSize || "17px", this.pieSectionTextColor = this.pieSectionTextColor || this.textColor, this.pieLegendTextSize = this.pieLegendTextSize || "17px", this.pieLegendTextColor = this.pieLegendTextColor || this.taskTextDarkColor, this.pieStrokeColor = this.pieStrokeColor || "black", this.pieStrokeWidth = this.pieStrokeWidth || "2px", this.pieOuterStrokeWidth = this.pieOuterStrokeWidth || "2px", this.pieOuterStrokeColor = this.pieOuterStrokeColor || "black", this.pieOpacity = this.pieOpacity || "0.7", this.quadrant1Fill = this.quadrant1Fill || this.primaryColor, this.quadrant2Fill = this.quadrant2Fill || _(this.primaryColor, { r: 5, g: 5, b: 5 }), this.quadrant3Fill = this.quadrant3Fill || _(this.primaryColor, { r: 10, g: 10, b: 10 }), this.quadrant4Fill = this.quadrant4Fill || _(this.primaryColor, { r: 15, g: 15, b: 15 }), this.quadrant1TextFill = this.quadrant1TextFill || this.primaryTextColor, this.quadrant2TextFill = this.quadrant2TextFill || _(this.primaryTextColor, { r: -5, g: -5, b: -5 }), this.quadrant3TextFill = this.quadrant3TextFill || _(this.primaryTextColor, { r: -10, g: -10, b: -10 }), this.quadrant4TextFill = this.quadrant4TextFill || _(this.primaryTextColor, { r: -15, g: -15, b: -15 }), this.quadrantPointFill = this.quadrantPointFill || Wr(this.quadrant1Fill) ? W(this.quadrant1Fill) : X(this.quadrant1Fill), this.quadrantPointTextFill = this.quadrantPointTextFill || this.primaryTextColor, this.quadrantXAxisTextFill = this.quadrantXAxisTextFill || this.primaryTextColor, this.quadrantYAxisTextFill = this.quadrantYAxisTextFill || this.primaryTextColor, this.quadrantInternalBorderStrokeFill = this.quadrantInternalBorderStrokeFill || this.primaryBorderColor, this.quadrantExternalBorderStrokeFill = this.quadrantExternalBorderStrokeFill || this.primaryBorderColor, this.quadrantTitleFill = this.quadrantTitleFill || this.primaryTextColor, this.radar = {
      axisColor: this.radar?.axisColor || this.lineColor,
      axisStrokeWidth: this.radar?.axisStrokeWidth || 2,
      axisLabelFontSize: this.radar?.axisLabelFontSize || 12,
      curveOpacity: this.radar?.curveOpacity || 0.5,
      curveStrokeWidth: this.radar?.curveStrokeWidth || 2,
      graticuleColor: this.radar?.graticuleColor || "#DEDEDE",
      graticuleStrokeWidth: this.radar?.graticuleStrokeWidth || 1,
      graticuleOpacity: this.radar?.graticuleOpacity || 0.3,
      legendBoxSize: this.radar?.legendBoxSize || 12,
      legendFontSize: this.radar?.legendFontSize || 12
    }, this.xyChart = {
      backgroundColor: this.xyChart?.backgroundColor || this.background,
      titleColor: this.xyChart?.titleColor || this.primaryTextColor,
      xAxisTitleColor: this.xyChart?.xAxisTitleColor || this.primaryTextColor,
      xAxisLabelColor: this.xyChart?.xAxisLabelColor || this.primaryTextColor,
      xAxisTickColor: this.xyChart?.xAxisTickColor || this.primaryTextColor,
      xAxisLineColor: this.xyChart?.xAxisLineColor || this.primaryTextColor,
      yAxisTitleColor: this.xyChart?.yAxisTitleColor || this.primaryTextColor,
      yAxisLabelColor: this.xyChart?.yAxisLabelColor || this.primaryTextColor,
      yAxisTickColor: this.xyChart?.yAxisTickColor || this.primaryTextColor,
      yAxisLineColor: this.xyChart?.yAxisLineColor || this.primaryTextColor,
      plotColorPalette: this.xyChart?.plotColorPalette || "#ECECFF,#8493A6,#FFC3A0,#DCDDE1,#B8E994,#D1A36F,#C3CDE6,#FFB6C1,#496078,#F8F3E3"
    }, this.requirementBackground = this.requirementBackground || this.primaryColor, this.requirementBorderColor = this.requirementBorderColor || this.primaryBorderColor, this.requirementBorderSize = this.requirementBorderSize || "1", this.requirementTextColor = this.requirementTextColor || this.primaryTextColor, this.relationColor = this.relationColor || this.lineColor, this.relationLabelBackground = this.relationLabelBackground || this.labelBackground, this.relationLabelColor = this.relationLabelColor || this.actorTextColor, this.git0 = this.git0 || this.primaryColor, this.git1 = this.git1 || this.secondaryColor, this.git2 = this.git2 || this.tertiaryColor, this.git3 = this.git3 || _(this.primaryColor, { h: -30 }), this.git4 = this.git4 || _(this.primaryColor, { h: -60 }), this.git5 = this.git5 || _(this.primaryColor, { h: -90 }), this.git6 = this.git6 || _(this.primaryColor, { h: 60 }), this.git7 = this.git7 || _(this.primaryColor, { h: 120 }), this.darkMode ? (this.git0 = W(this.git0, 25), this.git1 = W(this.git1, 25), this.git2 = W(this.git2, 25), this.git3 = W(this.git3, 25), this.git4 = W(this.git4, 25), this.git5 = W(this.git5, 25), this.git6 = W(this.git6, 25), this.git7 = W(this.git7, 25)) : (this.git0 = X(this.git0, 25), this.git1 = X(this.git1, 25), this.git2 = X(this.git2, 25), this.git3 = X(this.git3, 25), this.git4 = X(this.git4, 25), this.git5 = X(this.git5, 25), this.git6 = X(this.git6, 25), this.git7 = X(this.git7, 25)), this.gitInv0 = this.gitInv0 || X(N(this.git0), 25), this.gitInv1 = this.gitInv1 || N(this.git1), this.gitInv2 = this.gitInv2 || N(this.git2), this.gitInv3 = this.gitInv3 || N(this.git3), this.gitInv4 = this.gitInv4 || N(this.git4), this.gitInv5 = this.gitInv5 || N(this.git5), this.gitInv6 = this.gitInv6 || N(this.git6), this.gitInv7 = this.gitInv7 || N(this.git7), this.gitBranchLabel0 = this.gitBranchLabel0 || N(this.labelTextColor), this.gitBranchLabel1 = this.gitBranchLabel1 || this.labelTextColor, this.gitBranchLabel2 = this.gitBranchLabel2 || this.labelTextColor, this.gitBranchLabel3 = this.gitBranchLabel3 || N(this.labelTextColor), this.gitBranchLabel4 = this.gitBranchLabel4 || this.labelTextColor, this.gitBranchLabel5 = this.gitBranchLabel5 || this.labelTextColor, this.gitBranchLabel6 = this.gitBranchLabel6 || this.labelTextColor, this.gitBranchLabel7 = this.gitBranchLabel7 || this.labelTextColor, this.tagLabelColor = this.tagLabelColor || this.primaryTextColor, this.tagLabelBackground = this.tagLabelBackground || this.primaryColor, this.tagLabelBorder = this.tagBorder || this.primaryBorderColor, this.tagLabelFontSize = this.tagLabelFontSize || "10px", this.commitLabelColor = this.commitLabelColor || this.secondaryTextColor, this.commitLabelBackground = this.commitLabelBackground || this.secondaryColor, this.commitLabelFontSize = this.commitLabelFontSize || "10px", this.attributeBackgroundColorOdd = this.attributeBackgroundColorOdd || Qi, this.attributeBackgroundColorEven = this.attributeBackgroundColorEven || Ji;
  }
  calculate(t) {
    if (Object.keys(this).forEach((r) => {
      this[r] === "calculated" && (this[r] = void 0);
    }), typeof t != "object") {
      this.updateColors();
      return;
    }
    const e = Object.keys(t);
    e.forEach((r) => {
      this[r] = t[r];
    }), this.updateColors(), e.forEach((r) => {
      this[r] = t[r];
    });
  }
}, lp = /* @__PURE__ */ p((t) => {
  const e = new op();
  return e.calculate(t), e;
}, "getThemeVariables"), cp = class {
  static {
    p(this, "Theme");
  }
  constructor() {
    this.background = "#f4f4f4", this.primaryColor = "#cde498", this.secondaryColor = "#cdffb2", this.background = "white", this.mainBkg = "#cde498", this.secondBkg = "#cdffb2", this.lineColor = "green", this.border1 = "#13540c", this.border2 = "#6eaa49", this.arrowheadColor = "green", this.fontFamily = '"trebuchet ms", verdana, arial, sans-serif', this.fontSize = "16px", this.tertiaryColor = W("#cde498", 10), this.primaryBorderColor = Ct(this.primaryColor, this.darkMode), this.secondaryBorderColor = Ct(this.secondaryColor, this.darkMode), this.tertiaryBorderColor = Ct(this.tertiaryColor, this.darkMode), this.primaryTextColor = N(this.primaryColor), this.secondaryTextColor = N(this.secondaryColor), this.tertiaryTextColor = N(this.primaryColor), this.lineColor = N(this.background), this.textColor = N(this.background), this.THEME_COLOR_LIMIT = 12, this.nodeBkg = "calculated", this.nodeBorder = "calculated", this.clusterBkg = "calculated", this.clusterBorder = "calculated", this.defaultLinkColor = "calculated", this.titleColor = "#333", this.edgeLabelBackground = "#e8e8e8", this.actorBorder = "calculated", this.actorBkg = "calculated", this.actorTextColor = "black", this.actorLineColor = "calculated", this.signalColor = "#333", this.signalTextColor = "#333", this.labelBoxBkgColor = "calculated", this.labelBoxBorderColor = "#326932", this.labelTextColor = "calculated", this.loopTextColor = "calculated", this.noteBorderColor = "calculated", this.noteBkgColor = "#fff5ad", this.noteTextColor = "calculated", this.activationBorderColor = "#666", this.activationBkgColor = "#f4f4f4", this.sequenceNumberColor = "white", this.sectionBkgColor = "#6eaa49", this.altSectionBkgColor = "white", this.sectionBkgColor2 = "#6eaa49", this.excludeBkgColor = "#eeeeee", this.taskBorderColor = "calculated", this.taskBkgColor = "#487e3a", this.taskTextLightColor = "white", this.taskTextColor = "calculated", this.taskTextDarkColor = "black", this.taskTextOutsideColor = "calculated", this.taskTextClickableColor = "#003163", this.activeTaskBorderColor = "calculated", this.activeTaskBkgColor = "calculated", this.gridColor = "lightgrey", this.doneTaskBkgColor = "lightgrey", this.doneTaskBorderColor = "grey", this.critBorderColor = "#ff8888", this.critBkgColor = "red", this.todayLineColor = "red", this.personBorder = this.primaryBorderColor, this.personBkg = this.mainBkg, this.archEdgeColor = "calculated", this.archEdgeArrowColor = "calculated", this.archEdgeWidth = "3", this.archGroupBorderColor = this.primaryBorderColor, this.archGroupBorderWidth = "2px", this.labelColor = "black", this.errorBkgColor = "#552222", this.errorTextColor = "#552222";
  }
  updateColors() {
    this.actorBorder = X(this.mainBkg, 20), this.actorBkg = this.mainBkg, this.labelBoxBkgColor = this.actorBkg, this.labelTextColor = this.actorTextColor, this.loopTextColor = this.actorTextColor, this.noteBorderColor = this.border2, this.noteTextColor = this.actorTextColor, this.actorLineColor = this.actorBorder, this.cScale0 = this.cScale0 || this.primaryColor, this.cScale1 = this.cScale1 || this.secondaryColor, this.cScale2 = this.cScale2 || this.tertiaryColor, this.cScale3 = this.cScale3 || _(this.primaryColor, { h: 30 }), this.cScale4 = this.cScale4 || _(this.primaryColor, { h: 60 }), this.cScale5 = this.cScale5 || _(this.primaryColor, { h: 90 }), this.cScale6 = this.cScale6 || _(this.primaryColor, { h: 120 }), this.cScale7 = this.cScale7 || _(this.primaryColor, { h: 150 }), this.cScale8 = this.cScale8 || _(this.primaryColor, { h: 210 }), this.cScale9 = this.cScale9 || _(this.primaryColor, { h: 270 }), this.cScale10 = this.cScale10 || _(this.primaryColor, { h: 300 }), this.cScale11 = this.cScale11 || _(this.primaryColor, { h: 330 }), this.cScalePeer1 = this.cScalePeer1 || X(this.secondaryColor, 45), this.cScalePeer2 = this.cScalePeer2 || X(this.tertiaryColor, 40);
    for (let t = 0; t < this.THEME_COLOR_LIMIT; t++)
      this["cScale" + t] = X(this["cScale" + t], 10), this["cScalePeer" + t] = this["cScalePeer" + t] || X(this["cScale" + t], 25);
    for (let t = 0; t < this.THEME_COLOR_LIMIT; t++)
      this["cScaleInv" + t] = this["cScaleInv" + t] || _(this["cScale" + t], { h: 180 });
    this.scaleLabelColor = this.scaleLabelColor !== "calculated" && this.scaleLabelColor ? this.scaleLabelColor : this.labelTextColor;
    for (let t = 0; t < this.THEME_COLOR_LIMIT; t++)
      this["cScaleLabel" + t] = this["cScaleLabel" + t] || this.scaleLabelColor;
    for (let t = 0; t < 5; t++)
      this["surface" + t] = this["surface" + t] || _(this.mainBkg, { h: 30, s: -30, l: -(5 + t * 5) }), this["surfacePeer" + t] = this["surfacePeer" + t] || _(this.mainBkg, { h: 30, s: -30, l: -(8 + t * 5) });
    this.nodeBkg = this.mainBkg, this.nodeBorder = this.border1, this.clusterBkg = this.secondBkg, this.clusterBorder = this.border2, this.defaultLinkColor = this.lineColor, this.taskBorderColor = this.border1, this.taskTextColor = this.taskTextLightColor, this.taskTextOutsideColor = this.taskTextDarkColor, this.activeTaskBorderColor = this.taskBorderColor, this.activeTaskBkgColor = this.mainBkg, this.archEdgeColor = this.lineColor, this.archEdgeArrowColor = this.lineColor, this.rowOdd = this.rowOdd || W(this.mainBkg, 75) || "#ffffff", this.rowEven = this.rowEven || W(this.mainBkg, 20), this.transitionColor = this.transitionColor || this.lineColor, this.transitionLabelColor = this.transitionLabelColor || this.textColor, this.stateLabelColor = this.stateLabelColor || this.stateBkg || this.primaryTextColor, this.stateBkg = this.stateBkg || this.mainBkg, this.labelBackgroundColor = this.labelBackgroundColor || this.stateBkg, this.compositeBackground = this.compositeBackground || this.background || this.tertiaryColor, this.altBackground = this.altBackground || "#f0f0f0", this.compositeTitleBackground = this.compositeTitleBackground || this.mainBkg, this.compositeBorder = this.compositeBorder || this.nodeBorder, this.innerEndBackground = this.primaryBorderColor, this.specialStateColor = this.lineColor, this.errorBkgColor = this.errorBkgColor || this.tertiaryColor, this.errorTextColor = this.errorTextColor || this.tertiaryTextColor, this.transitionColor = this.transitionColor || this.lineColor, this.classText = this.primaryTextColor, this.fillType0 = this.primaryColor, this.fillType1 = this.secondaryColor, this.fillType2 = _(this.primaryColor, { h: 64 }), this.fillType3 = _(this.secondaryColor, { h: 64 }), this.fillType4 = _(this.primaryColor, { h: -64 }), this.fillType5 = _(this.secondaryColor, { h: -64 }), this.fillType6 = _(this.primaryColor, { h: 128 }), this.fillType7 = _(this.secondaryColor, { h: 128 }), this.pie1 = this.pie1 || this.primaryColor, this.pie2 = this.pie2 || this.secondaryColor, this.pie3 = this.pie3 || this.tertiaryColor, this.pie4 = this.pie4 || _(this.primaryColor, { l: -30 }), this.pie5 = this.pie5 || _(this.secondaryColor, { l: -30 }), this.pie6 = this.pie6 || _(this.tertiaryColor, { h: 40, l: -40 }), this.pie7 = this.pie7 || _(this.primaryColor, { h: 60, l: -10 }), this.pie8 = this.pie8 || _(this.primaryColor, { h: -60, l: -10 }), this.pie9 = this.pie9 || _(this.primaryColor, { h: 120, l: 0 }), this.pie10 = this.pie10 || _(this.primaryColor, { h: 60, l: -50 }), this.pie11 = this.pie11 || _(this.primaryColor, { h: -60, l: -50 }), this.pie12 = this.pie12 || _(this.primaryColor, { h: 120, l: -50 }), this.pieTitleTextSize = this.pieTitleTextSize || "25px", this.pieTitleTextColor = this.pieTitleTextColor || this.taskTextDarkColor, this.pieSectionTextSize = this.pieSectionTextSize || "17px", this.pieSectionTextColor = this.pieSectionTextColor || this.textColor, this.pieLegendTextSize = this.pieLegendTextSize || "17px", this.pieLegendTextColor = this.pieLegendTextColor || this.taskTextDarkColor, this.pieStrokeColor = this.pieStrokeColor || "black", this.pieStrokeWidth = this.pieStrokeWidth || "2px", this.pieOuterStrokeWidth = this.pieOuterStrokeWidth || "2px", this.pieOuterStrokeColor = this.pieOuterStrokeColor || "black", this.pieOpacity = this.pieOpacity || "0.7", this.quadrant1Fill = this.quadrant1Fill || this.primaryColor, this.quadrant2Fill = this.quadrant2Fill || _(this.primaryColor, { r: 5, g: 5, b: 5 }), this.quadrant3Fill = this.quadrant3Fill || _(this.primaryColor, { r: 10, g: 10, b: 10 }), this.quadrant4Fill = this.quadrant4Fill || _(this.primaryColor, { r: 15, g: 15, b: 15 }), this.quadrant1TextFill = this.quadrant1TextFill || this.primaryTextColor, this.quadrant2TextFill = this.quadrant2TextFill || _(this.primaryTextColor, { r: -5, g: -5, b: -5 }), this.quadrant3TextFill = this.quadrant3TextFill || _(this.primaryTextColor, { r: -10, g: -10, b: -10 }), this.quadrant4TextFill = this.quadrant4TextFill || _(this.primaryTextColor, { r: -15, g: -15, b: -15 }), this.quadrantPointFill = this.quadrantPointFill || Wr(this.quadrant1Fill) ? W(this.quadrant1Fill) : X(this.quadrant1Fill), this.quadrantPointTextFill = this.quadrantPointTextFill || this.primaryTextColor, this.quadrantXAxisTextFill = this.quadrantXAxisTextFill || this.primaryTextColor, this.quadrantYAxisTextFill = this.quadrantYAxisTextFill || this.primaryTextColor, this.quadrantInternalBorderStrokeFill = this.quadrantInternalBorderStrokeFill || this.primaryBorderColor, this.quadrantExternalBorderStrokeFill = this.quadrantExternalBorderStrokeFill || this.primaryBorderColor, this.quadrantTitleFill = this.quadrantTitleFill || this.primaryTextColor, this.packet = {
      startByteColor: this.primaryTextColor,
      endByteColor: this.primaryTextColor,
      labelColor: this.primaryTextColor,
      titleColor: this.primaryTextColor,
      blockStrokeColor: this.primaryTextColor,
      blockFillColor: this.mainBkg
    }, this.radar = {
      axisColor: this.radar?.axisColor || this.lineColor,
      axisStrokeWidth: this.radar?.axisStrokeWidth || 2,
      axisLabelFontSize: this.radar?.axisLabelFontSize || 12,
      curveOpacity: this.radar?.curveOpacity || 0.5,
      curveStrokeWidth: this.radar?.curveStrokeWidth || 2,
      graticuleColor: this.radar?.graticuleColor || "#DEDEDE",
      graticuleStrokeWidth: this.radar?.graticuleStrokeWidth || 1,
      graticuleOpacity: this.radar?.graticuleOpacity || 0.3,
      legendBoxSize: this.radar?.legendBoxSize || 12,
      legendFontSize: this.radar?.legendFontSize || 12
    }, this.xyChart = {
      backgroundColor: this.xyChart?.backgroundColor || this.background,
      titleColor: this.xyChart?.titleColor || this.primaryTextColor,
      xAxisTitleColor: this.xyChart?.xAxisTitleColor || this.primaryTextColor,
      xAxisLabelColor: this.xyChart?.xAxisLabelColor || this.primaryTextColor,
      xAxisTickColor: this.xyChart?.xAxisTickColor || this.primaryTextColor,
      xAxisLineColor: this.xyChart?.xAxisLineColor || this.primaryTextColor,
      yAxisTitleColor: this.xyChart?.yAxisTitleColor || this.primaryTextColor,
      yAxisLabelColor: this.xyChart?.yAxisLabelColor || this.primaryTextColor,
      yAxisTickColor: this.xyChart?.yAxisTickColor || this.primaryTextColor,
      yAxisLineColor: this.xyChart?.yAxisLineColor || this.primaryTextColor,
      plotColorPalette: this.xyChart?.plotColorPalette || "#CDE498,#FF6B6B,#A0D2DB,#D7BDE2,#F0F0F0,#FFC3A0,#7FD8BE,#FF9A8B,#FAF3E0,#FFF176"
    }, this.requirementBackground = this.requirementBackground || this.primaryColor, this.requirementBorderColor = this.requirementBorderColor || this.primaryBorderColor, this.requirementBorderSize = this.requirementBorderSize || "1", this.requirementTextColor = this.requirementTextColor || this.primaryTextColor, this.relationColor = this.relationColor || this.lineColor, this.relationLabelBackground = this.relationLabelBackground || this.edgeLabelBackground, this.relationLabelColor = this.relationLabelColor || this.actorTextColor, this.git0 = this.git0 || this.primaryColor, this.git1 = this.git1 || this.secondaryColor, this.git2 = this.git2 || this.tertiaryColor, this.git3 = this.git3 || _(this.primaryColor, { h: -30 }), this.git4 = this.git4 || _(this.primaryColor, { h: -60 }), this.git5 = this.git5 || _(this.primaryColor, { h: -90 }), this.git6 = this.git6 || _(this.primaryColor, { h: 60 }), this.git7 = this.git7 || _(this.primaryColor, { h: 120 }), this.darkMode ? (this.git0 = W(this.git0, 25), this.git1 = W(this.git1, 25), this.git2 = W(this.git2, 25), this.git3 = W(this.git3, 25), this.git4 = W(this.git4, 25), this.git5 = W(this.git5, 25), this.git6 = W(this.git6, 25), this.git7 = W(this.git7, 25)) : (this.git0 = X(this.git0, 25), this.git1 = X(this.git1, 25), this.git2 = X(this.git2, 25), this.git3 = X(this.git3, 25), this.git4 = X(this.git4, 25), this.git5 = X(this.git5, 25), this.git6 = X(this.git6, 25), this.git7 = X(this.git7, 25)), this.gitInv0 = this.gitInv0 || N(this.git0), this.gitInv1 = this.gitInv1 || N(this.git1), this.gitInv2 = this.gitInv2 || N(this.git2), this.gitInv3 = this.gitInv3 || N(this.git3), this.gitInv4 = this.gitInv4 || N(this.git4), this.gitInv5 = this.gitInv5 || N(this.git5), this.gitInv6 = this.gitInv6 || N(this.git6), this.gitInv7 = this.gitInv7 || N(this.git7), this.gitBranchLabel0 = this.gitBranchLabel0 || N(this.labelTextColor), this.gitBranchLabel1 = this.gitBranchLabel1 || this.labelTextColor, this.gitBranchLabel2 = this.gitBranchLabel2 || this.labelTextColor, this.gitBranchLabel3 = this.gitBranchLabel3 || N(this.labelTextColor), this.gitBranchLabel4 = this.gitBranchLabel4 || this.labelTextColor, this.gitBranchLabel5 = this.gitBranchLabel5 || this.labelTextColor, this.gitBranchLabel6 = this.gitBranchLabel6 || this.labelTextColor, this.gitBranchLabel7 = this.gitBranchLabel7 || this.labelTextColor, this.tagLabelColor = this.tagLabelColor || this.primaryTextColor, this.tagLabelBackground = this.tagLabelBackground || this.primaryColor, this.tagLabelBorder = this.tagBorder || this.primaryBorderColor, this.tagLabelFontSize = this.tagLabelFontSize || "10px", this.commitLabelColor = this.commitLabelColor || this.secondaryTextColor, this.commitLabelBackground = this.commitLabelBackground || this.secondaryColor, this.commitLabelFontSize = this.commitLabelFontSize || "10px", this.attributeBackgroundColorOdd = this.attributeBackgroundColorOdd || Qi, this.attributeBackgroundColorEven = this.attributeBackgroundColorEven || Ji;
  }
  calculate(t) {
    if (typeof t != "object") {
      this.updateColors();
      return;
    }
    const e = Object.keys(t);
    e.forEach((r) => {
      this[r] = t[r];
    }), this.updateColors(), e.forEach((r) => {
      this[r] = t[r];
    });
  }
}, hp = /* @__PURE__ */ p((t) => {
  const e = new cp();
  return e.calculate(t), e;
}, "getThemeVariables"), up = class {
  static {
    p(this, "Theme");
  }
  constructor() {
    this.primaryColor = "#eee", this.contrast = "#707070", this.secondaryColor = W(this.contrast, 55), this.background = "#ffffff", this.tertiaryColor = _(this.primaryColor, { h: -160 }), this.primaryBorderColor = Ct(this.primaryColor, this.darkMode), this.secondaryBorderColor = Ct(this.secondaryColor, this.darkMode), this.tertiaryBorderColor = Ct(this.tertiaryColor, this.darkMode), this.primaryTextColor = N(this.primaryColor), this.secondaryTextColor = N(this.secondaryColor), this.tertiaryTextColor = N(this.tertiaryColor), this.lineColor = N(this.background), this.textColor = N(this.background), this.mainBkg = "#eee", this.secondBkg = "calculated", this.lineColor = "#666", this.border1 = "#999", this.border2 = "calculated", this.note = "#ffa", this.text = "#333", this.critical = "#d42", this.done = "#bbb", this.arrowheadColor = "#333333", this.fontFamily = '"trebuchet ms", verdana, arial, sans-serif', this.fontSize = "16px", this.THEME_COLOR_LIMIT = 12, this.nodeBkg = "calculated", this.nodeBorder = "calculated", this.clusterBkg = "calculated", this.clusterBorder = "calculated", this.defaultLinkColor = "calculated", this.titleColor = "calculated", this.edgeLabelBackground = "white", this.actorBorder = "calculated", this.actorBkg = "calculated", this.actorTextColor = "calculated", this.actorLineColor = this.actorBorder, this.signalColor = "calculated", this.signalTextColor = "calculated", this.labelBoxBkgColor = "calculated", this.labelBoxBorderColor = "calculated", this.labelTextColor = "calculated", this.loopTextColor = "calculated", this.noteBorderColor = "calculated", this.noteBkgColor = "calculated", this.noteTextColor = "calculated", this.activationBorderColor = "#666", this.activationBkgColor = "#f4f4f4", this.sequenceNumberColor = "white", this.sectionBkgColor = "calculated", this.altSectionBkgColor = "white", this.sectionBkgColor2 = "calculated", this.excludeBkgColor = "#eeeeee", this.taskBorderColor = "calculated", this.taskBkgColor = "calculated", this.taskTextLightColor = "white", this.taskTextColor = "calculated", this.taskTextDarkColor = "calculated", this.taskTextOutsideColor = "calculated", this.taskTextClickableColor = "#003163", this.activeTaskBorderColor = "calculated", this.activeTaskBkgColor = "calculated", this.gridColor = "calculated", this.doneTaskBkgColor = "calculated", this.doneTaskBorderColor = "calculated", this.critBkgColor = "calculated", this.critBorderColor = "calculated", this.todayLineColor = "calculated", this.personBorder = this.primaryBorderColor, this.personBkg = this.mainBkg, this.archEdgeColor = "calculated", this.archEdgeArrowColor = "calculated", this.archEdgeWidth = "3", this.archGroupBorderColor = this.primaryBorderColor, this.archGroupBorderWidth = "2px", this.rowOdd = this.rowOdd || W(this.mainBkg, 75) || "#ffffff", this.rowEven = this.rowEven || "#f4f4f4", this.labelColor = "black", this.errorBkgColor = "#552222", this.errorTextColor = "#552222";
  }
  updateColors() {
    this.secondBkg = W(this.contrast, 55), this.border2 = this.contrast, this.actorBorder = W(this.border1, 23), this.actorBkg = this.mainBkg, this.actorTextColor = this.text, this.actorLineColor = this.actorBorder, this.signalColor = this.text, this.signalTextColor = this.text, this.labelBoxBkgColor = this.actorBkg, this.labelBoxBorderColor = this.actorBorder, this.labelTextColor = this.text, this.loopTextColor = this.text, this.noteBorderColor = "#999", this.noteBkgColor = "#666", this.noteTextColor = "#fff", this.cScale0 = this.cScale0 || "#555", this.cScale1 = this.cScale1 || "#F4F4F4", this.cScale2 = this.cScale2 || "#555", this.cScale3 = this.cScale3 || "#BBB", this.cScale4 = this.cScale4 || "#777", this.cScale5 = this.cScale5 || "#999", this.cScale6 = this.cScale6 || "#DDD", this.cScale7 = this.cScale7 || "#FFF", this.cScale8 = this.cScale8 || "#DDD", this.cScale9 = this.cScale9 || "#BBB", this.cScale10 = this.cScale10 || "#999", this.cScale11 = this.cScale11 || "#777";
    for (let t = 0; t < this.THEME_COLOR_LIMIT; t++)
      this["cScaleInv" + t] = this["cScaleInv" + t] || N(this["cScale" + t]);
    for (let t = 0; t < this.THEME_COLOR_LIMIT; t++)
      this.darkMode ? this["cScalePeer" + t] = this["cScalePeer" + t] || W(this["cScale" + t], 10) : this["cScalePeer" + t] = this["cScalePeer" + t] || X(this["cScale" + t], 10);
    this.scaleLabelColor = this.scaleLabelColor || (this.darkMode ? "black" : this.labelTextColor), this.cScaleLabel0 = this.cScaleLabel0 || this.cScale1, this.cScaleLabel2 = this.cScaleLabel2 || this.cScale1;
    for (let t = 0; t < this.THEME_COLOR_LIMIT; t++)
      this["cScaleLabel" + t] = this["cScaleLabel" + t] || this.scaleLabelColor;
    for (let t = 0; t < 5; t++)
      this["surface" + t] = this["surface" + t] || _(this.mainBkg, { l: -(5 + t * 5) }), this["surfacePeer" + t] = this["surfacePeer" + t] || _(this.mainBkg, { l: -(8 + t * 5) });
    this.nodeBkg = this.mainBkg, this.nodeBorder = this.border1, this.clusterBkg = this.secondBkg, this.clusterBorder = this.border2, this.defaultLinkColor = this.lineColor, this.titleColor = this.text, this.sectionBkgColor = W(this.contrast, 30), this.sectionBkgColor2 = W(this.contrast, 30), this.taskBorderColor = X(this.contrast, 10), this.taskBkgColor = this.contrast, this.taskTextColor = this.taskTextLightColor, this.taskTextDarkColor = this.text, this.taskTextOutsideColor = this.taskTextDarkColor, this.activeTaskBorderColor = this.taskBorderColor, this.activeTaskBkgColor = this.mainBkg, this.gridColor = W(this.border1, 30), this.doneTaskBkgColor = this.done, this.doneTaskBorderColor = this.lineColor, this.critBkgColor = this.critical, this.critBorderColor = X(this.critBkgColor, 10), this.todayLineColor = this.critBkgColor, this.archEdgeColor = this.lineColor, this.archEdgeArrowColor = this.lineColor, this.transitionColor = this.transitionColor || "#000", this.transitionLabelColor = this.transitionLabelColor || this.textColor, this.stateLabelColor = this.stateLabelColor || this.stateBkg || this.primaryTextColor, this.stateBkg = this.stateBkg || this.mainBkg, this.labelBackgroundColor = this.labelBackgroundColor || this.stateBkg, this.compositeBackground = this.compositeBackground || this.background || this.tertiaryColor, this.altBackground = this.altBackground || "#f4f4f4", this.compositeTitleBackground = this.compositeTitleBackground || this.mainBkg, this.stateBorder = this.stateBorder || "#000", this.innerEndBackground = this.primaryBorderColor, this.specialStateColor = "#222", this.errorBkgColor = this.errorBkgColor || this.tertiaryColor, this.errorTextColor = this.errorTextColor || this.tertiaryTextColor, this.classText = this.primaryTextColor, this.fillType0 = this.primaryColor, this.fillType1 = this.secondaryColor, this.fillType2 = _(this.primaryColor, { h: 64 }), this.fillType3 = _(this.secondaryColor, { h: 64 }), this.fillType4 = _(this.primaryColor, { h: -64 }), this.fillType5 = _(this.secondaryColor, { h: -64 }), this.fillType6 = _(this.primaryColor, { h: 128 }), this.fillType7 = _(this.secondaryColor, { h: 128 });
    for (let t = 0; t < this.THEME_COLOR_LIMIT; t++)
      this["pie" + t] = this["cScale" + t];
    this.pie12 = this.pie0, this.pieTitleTextSize = this.pieTitleTextSize || "25px", this.pieTitleTextColor = this.pieTitleTextColor || this.taskTextDarkColor, this.pieSectionTextSize = this.pieSectionTextSize || "17px", this.pieSectionTextColor = this.pieSectionTextColor || this.textColor, this.pieLegendTextSize = this.pieLegendTextSize || "17px", this.pieLegendTextColor = this.pieLegendTextColor || this.taskTextDarkColor, this.pieStrokeColor = this.pieStrokeColor || "black", this.pieStrokeWidth = this.pieStrokeWidth || "2px", this.pieOuterStrokeWidth = this.pieOuterStrokeWidth || "2px", this.pieOuterStrokeColor = this.pieOuterStrokeColor || "black", this.pieOpacity = this.pieOpacity || "0.7", this.quadrant1Fill = this.quadrant1Fill || this.primaryColor, this.quadrant2Fill = this.quadrant2Fill || _(this.primaryColor, { r: 5, g: 5, b: 5 }), this.quadrant3Fill = this.quadrant3Fill || _(this.primaryColor, { r: 10, g: 10, b: 10 }), this.quadrant4Fill = this.quadrant4Fill || _(this.primaryColor, { r: 15, g: 15, b: 15 }), this.quadrant1TextFill = this.quadrant1TextFill || this.primaryTextColor, this.quadrant2TextFill = this.quadrant2TextFill || _(this.primaryTextColor, { r: -5, g: -5, b: -5 }), this.quadrant3TextFill = this.quadrant3TextFill || _(this.primaryTextColor, { r: -10, g: -10, b: -10 }), this.quadrant4TextFill = this.quadrant4TextFill || _(this.primaryTextColor, { r: -15, g: -15, b: -15 }), this.quadrantPointFill = this.quadrantPointFill || Wr(this.quadrant1Fill) ? W(this.quadrant1Fill) : X(this.quadrant1Fill), this.quadrantPointTextFill = this.quadrantPointTextFill || this.primaryTextColor, this.quadrantXAxisTextFill = this.quadrantXAxisTextFill || this.primaryTextColor, this.quadrantYAxisTextFill = this.quadrantYAxisTextFill || this.primaryTextColor, this.quadrantInternalBorderStrokeFill = this.quadrantInternalBorderStrokeFill || this.primaryBorderColor, this.quadrantExternalBorderStrokeFill = this.quadrantExternalBorderStrokeFill || this.primaryBorderColor, this.quadrantTitleFill = this.quadrantTitleFill || this.primaryTextColor, this.xyChart = {
      backgroundColor: this.xyChart?.backgroundColor || this.background,
      titleColor: this.xyChart?.titleColor || this.primaryTextColor,
      xAxisTitleColor: this.xyChart?.xAxisTitleColor || this.primaryTextColor,
      xAxisLabelColor: this.xyChart?.xAxisLabelColor || this.primaryTextColor,
      xAxisTickColor: this.xyChart?.xAxisTickColor || this.primaryTextColor,
      xAxisLineColor: this.xyChart?.xAxisLineColor || this.primaryTextColor,
      yAxisTitleColor: this.xyChart?.yAxisTitleColor || this.primaryTextColor,
      yAxisLabelColor: this.xyChart?.yAxisLabelColor || this.primaryTextColor,
      yAxisTickColor: this.xyChart?.yAxisTickColor || this.primaryTextColor,
      yAxisLineColor: this.xyChart?.yAxisLineColor || this.primaryTextColor,
      plotColorPalette: this.xyChart?.plotColorPalette || "#EEE,#6BB8E4,#8ACB88,#C7ACD6,#E8DCC2,#FFB2A8,#FFF380,#7E8D91,#FFD8B1,#FAF3E0"
    }, this.radar = {
      axisColor: this.radar?.axisColor || this.lineColor,
      axisStrokeWidth: this.radar?.axisStrokeWidth || 2,
      axisLabelFontSize: this.radar?.axisLabelFontSize || 12,
      curveOpacity: this.radar?.curveOpacity || 0.5,
      curveStrokeWidth: this.radar?.curveStrokeWidth || 2,
      graticuleColor: this.radar?.graticuleColor || "#DEDEDE",
      graticuleStrokeWidth: this.radar?.graticuleStrokeWidth || 1,
      graticuleOpacity: this.radar?.graticuleOpacity || 0.3,
      legendBoxSize: this.radar?.legendBoxSize || 12,
      legendFontSize: this.radar?.legendFontSize || 12
    }, this.requirementBackground = this.requirementBackground || this.primaryColor, this.requirementBorderColor = this.requirementBorderColor || this.primaryBorderColor, this.requirementBorderSize = this.requirementBorderSize || "1", this.requirementTextColor = this.requirementTextColor || this.primaryTextColor, this.relationColor = this.relationColor || this.lineColor, this.relationLabelBackground = this.relationLabelBackground || this.edgeLabelBackground, this.relationLabelColor = this.relationLabelColor || this.actorTextColor, this.git0 = X(this.pie1, 25) || this.primaryColor, this.git1 = this.pie2 || this.secondaryColor, this.git2 = this.pie3 || this.tertiaryColor, this.git3 = this.pie4 || _(this.primaryColor, { h: -30 }), this.git4 = this.pie5 || _(this.primaryColor, { h: -60 }), this.git5 = this.pie6 || _(this.primaryColor, { h: -90 }), this.git6 = this.pie7 || _(this.primaryColor, { h: 60 }), this.git7 = this.pie8 || _(this.primaryColor, { h: 120 }), this.gitInv0 = this.gitInv0 || N(this.git0), this.gitInv1 = this.gitInv1 || N(this.git1), this.gitInv2 = this.gitInv2 || N(this.git2), this.gitInv3 = this.gitInv3 || N(this.git3), this.gitInv4 = this.gitInv4 || N(this.git4), this.gitInv5 = this.gitInv5 || N(this.git5), this.gitInv6 = this.gitInv6 || N(this.git6), this.gitInv7 = this.gitInv7 || N(this.git7), this.branchLabelColor = this.branchLabelColor || this.labelTextColor, this.gitBranchLabel0 = this.branchLabelColor, this.gitBranchLabel1 = "white", this.gitBranchLabel2 = this.branchLabelColor, this.gitBranchLabel3 = "white", this.gitBranchLabel4 = this.branchLabelColor, this.gitBranchLabel5 = this.branchLabelColor, this.gitBranchLabel6 = this.branchLabelColor, this.gitBranchLabel7 = this.branchLabelColor, this.tagLabelColor = this.tagLabelColor || this.primaryTextColor, this.tagLabelBackground = this.tagLabelBackground || this.primaryColor, this.tagLabelBorder = this.tagBorder || this.primaryBorderColor, this.tagLabelFontSize = this.tagLabelFontSize || "10px", this.commitLabelColor = this.commitLabelColor || this.secondaryTextColor, this.commitLabelBackground = this.commitLabelBackground || this.secondaryColor, this.commitLabelFontSize = this.commitLabelFontSize || "10px", this.attributeBackgroundColorOdd = this.attributeBackgroundColorOdd || Qi, this.attributeBackgroundColorEven = this.attributeBackgroundColorEven || Ji;
  }
  calculate(t) {
    if (typeof t != "object") {
      this.updateColors();
      return;
    }
    const e = Object.keys(t);
    e.forEach((r) => {
      this[r] = t[r];
    }), this.updateColors(), e.forEach((r) => {
      this[r] = t[r];
    });
  }
}, fp = /* @__PURE__ */ p((t) => {
  const e = new up();
  return e.calculate(t), e;
}, "getThemeVariables"), Qt = {
  base: {
    getThemeVariables: ap
  },
  dark: {
    getThemeVariables: sp
  },
  default: {
    getThemeVariables: lp
  },
  forest: {
    getThemeVariables: hp
  },
  neutral: {
    getThemeVariables: fp
  }
}, Xt = {
  flowchart: {
    useMaxWidth: !0,
    titleTopMargin: 25,
    subGraphTitleMargin: {
      top: 0,
      bottom: 0
    },
    diagramPadding: 8,
    htmlLabels: !0,
    nodeSpacing: 50,
    rankSpacing: 50,
    curve: "basis",
    padding: 15,
    defaultRenderer: "dagre-wrapper",
    wrappingWidth: 200
  },
  sequence: {
    useMaxWidth: !0,
    hideUnusedParticipants: !1,
    activationWidth: 10,
    diagramMarginX: 50,
    diagramMarginY: 10,
    actorMargin: 50,
    width: 150,
    height: 65,
    boxMargin: 10,
    boxTextMargin: 5,
    noteMargin: 10,
    messageMargin: 35,
    messageAlign: "center",
    mirrorActors: !0,
    forceMenus: !1,
    bottomMarginAdj: 1,
    rightAngles: !1,
    showSequenceNumbers: !1,
    actorFontSize: 14,
    actorFontFamily: '"Open Sans", sans-serif',
    actorFontWeight: 400,
    noteFontSize: 14,
    noteFontFamily: '"trebuchet ms", verdana, arial, sans-serif',
    noteFontWeight: 400,
    noteAlign: "center",
    messageFontSize: 16,
    messageFontFamily: '"trebuchet ms", verdana, arial, sans-serif',
    messageFontWeight: 400,
    wrap: !1,
    wrapPadding: 10,
    labelBoxWidth: 50,
    labelBoxHeight: 20
  },
  gantt: {
    useMaxWidth: !0,
    titleTopMargin: 25,
    barHeight: 20,
    barGap: 4,
    topPadding: 50,
    rightPadding: 75,
    leftPadding: 75,
    gridLineStartPadding: 35,
    fontSize: 11,
    sectionFontSize: 11,
    numberSectionStyles: 4,
    axisFormat: "%Y-%m-%d",
    topAxis: !1,
    displayMode: "",
    weekday: "sunday"
  },
  journey: {
    useMaxWidth: !0,
    diagramMarginX: 50,
    diagramMarginY: 10,
    leftMargin: 150,
    width: 150,
    height: 50,
    boxMargin: 10,
    boxTextMargin: 5,
    noteMargin: 10,
    messageMargin: 35,
    messageAlign: "center",
    bottomMarginAdj: 1,
    rightAngles: !1,
    taskFontSize: 14,
    taskFontFamily: '"Open Sans", sans-serif',
    taskMargin: 50,
    activationWidth: 10,
    textPlacement: "fo",
    actorColours: [
      "#8FBC8F",
      "#7CFC00",
      "#00FFFF",
      "#20B2AA",
      "#B0E0E6",
      "#FFFFE0"
    ],
    sectionFills: [
      "#191970",
      "#8B008B",
      "#4B0082",
      "#2F4F4F",
      "#800000",
      "#8B4513",
      "#00008B"
    ],
    sectionColours: [
      "#fff"
    ]
  },
  class: {
    useMaxWidth: !0,
    titleTopMargin: 25,
    arrowMarkerAbsolute: !1,
    dividerMargin: 10,
    padding: 5,
    textHeight: 10,
    defaultRenderer: "dagre-wrapper",
    htmlLabels: !1,
    hideEmptyMembersBox: !1
  },
  state: {
    useMaxWidth: !0,
    titleTopMargin: 25,
    dividerMargin: 10,
    sizeUnit: 5,
    padding: 8,
    textHeight: 10,
    titleShift: -15,
    noteMargin: 10,
    forkWidth: 70,
    forkHeight: 7,
    miniPadding: 2,
    fontSizeFactor: 5.02,
    fontSize: 24,
    labelHeight: 16,
    edgeLengthFactor: "20",
    compositTitleSize: 35,
    radius: 5,
    defaultRenderer: "dagre-wrapper"
  },
  er: {
    useMaxWidth: !0,
    titleTopMargin: 25,
    diagramPadding: 20,
    layoutDirection: "TB",
    minEntityWidth: 100,
    minEntityHeight: 75,
    entityPadding: 15,
    nodeSpacing: 140,
    rankSpacing: 80,
    stroke: "gray",
    fill: "honeydew",
    fontSize: 12
  },
  pie: {
    useMaxWidth: !0,
    textPosition: 0.75
  },
  quadrantChart: {
    useMaxWidth: !0,
    chartWidth: 500,
    chartHeight: 500,
    titleFontSize: 20,
    titlePadding: 10,
    quadrantPadding: 5,
    xAxisLabelPadding: 5,
    yAxisLabelPadding: 5,
    xAxisLabelFontSize: 16,
    yAxisLabelFontSize: 16,
    quadrantLabelFontSize: 16,
    quadrantTextTopPadding: 5,
    pointTextPadding: 5,
    pointLabelFontSize: 12,
    pointRadius: 5,
    xAxisPosition: "top",
    yAxisPosition: "left",
    quadrantInternalBorderStrokeWidth: 1,
    quadrantExternalBorderStrokeWidth: 2
  },
  xyChart: {
    useMaxWidth: !0,
    width: 700,
    height: 500,
    titleFontSize: 20,
    titlePadding: 10,
    showTitle: !0,
    xAxis: {
      $ref: "#/$defs/XYChartAxisConfig",
      showLabel: !0,
      labelFontSize: 14,
      labelPadding: 5,
      showTitle: !0,
      titleFontSize: 16,
      titlePadding: 5,
      showTick: !0,
      tickLength: 5,
      tickWidth: 2,
      showAxisLine: !0,
      axisLineWidth: 2
    },
    yAxis: {
      $ref: "#/$defs/XYChartAxisConfig",
      showLabel: !0,
      labelFontSize: 14,
      labelPadding: 5,
      showTitle: !0,
      titleFontSize: 16,
      titlePadding: 5,
      showTick: !0,
      tickLength: 5,
      tickWidth: 2,
      showAxisLine: !0,
      axisLineWidth: 2
    },
    chartOrientation: "vertical",
    plotReservedSpacePercent: 50
  },
  requirement: {
    useMaxWidth: !0,
    rect_fill: "#f9f9f9",
    text_color: "#333",
    rect_border_size: "0.5px",
    rect_border_color: "#bbb",
    rect_min_width: 200,
    rect_min_height: 200,
    fontSize: 14,
    rect_padding: 10,
    line_height: 20
  },
  mindmap: {
    useMaxWidth: !0,
    padding: 10,
    maxNodeWidth: 200
  },
  kanban: {
    useMaxWidth: !0,
    padding: 8,
    sectionWidth: 200,
    ticketBaseUrl: ""
  },
  timeline: {
    useMaxWidth: !0,
    diagramMarginX: 50,
    diagramMarginY: 10,
    leftMargin: 150,
    width: 150,
    height: 50,
    boxMargin: 10,
    boxTextMargin: 5,
    noteMargin: 10,
    messageMargin: 35,
    messageAlign: "center",
    bottomMarginAdj: 1,
    rightAngles: !1,
    taskFontSize: 14,
    taskFontFamily: '"Open Sans", sans-serif',
    taskMargin: 50,
    activationWidth: 10,
    textPlacement: "fo",
    actorColours: [
      "#8FBC8F",
      "#7CFC00",
      "#00FFFF",
      "#20B2AA",
      "#B0E0E6",
      "#FFFFE0"
    ],
    sectionFills: [
      "#191970",
      "#8B008B",
      "#4B0082",
      "#2F4F4F",
      "#800000",
      "#8B4513",
      "#00008B"
    ],
    sectionColours: [
      "#fff"
    ],
    disableMulticolor: !1
  },
  gitGraph: {
    useMaxWidth: !0,
    titleTopMargin: 25,
    diagramPadding: 8,
    nodeLabel: {
      width: 75,
      height: 100,
      x: -25,
      y: 0
    },
    mainBranchName: "main",
    mainBranchOrder: 0,
    showCommitLabel: !0,
    showBranches: !0,
    rotateCommitLabel: !0,
    parallelCommits: !1,
    arrowMarkerAbsolute: !1
  },
  c4: {
    useMaxWidth: !0,
    diagramMarginX: 50,
    diagramMarginY: 10,
    c4ShapeMargin: 50,
    c4ShapePadding: 20,
    width: 216,
    height: 60,
    boxMargin: 10,
    c4ShapeInRow: 4,
    nextLinePaddingX: 0,
    c4BoundaryInRow: 2,
    personFontSize: 14,
    personFontFamily: '"Open Sans", sans-serif',
    personFontWeight: "normal",
    external_personFontSize: 14,
    external_personFontFamily: '"Open Sans", sans-serif',
    external_personFontWeight: "normal",
    systemFontSize: 14,
    systemFontFamily: '"Open Sans", sans-serif',
    systemFontWeight: "normal",
    external_systemFontSize: 14,
    external_systemFontFamily: '"Open Sans", sans-serif',
    external_systemFontWeight: "normal",
    system_dbFontSize: 14,
    system_dbFontFamily: '"Open Sans", sans-serif',
    system_dbFontWeight: "normal",
    external_system_dbFontSize: 14,
    external_system_dbFontFamily: '"Open Sans", sans-serif',
    external_system_dbFontWeight: "normal",
    system_queueFontSize: 14,
    system_queueFontFamily: '"Open Sans", sans-serif',
    system_queueFontWeight: "normal",
    external_system_queueFontSize: 14,
    external_system_queueFontFamily: '"Open Sans", sans-serif',
    external_system_queueFontWeight: "normal",
    boundaryFontSize: 14,
    boundaryFontFamily: '"Open Sans", sans-serif',
    boundaryFontWeight: "normal",
    messageFontSize: 12,
    messageFontFamily: '"Open Sans", sans-serif',
    messageFontWeight: "normal",
    containerFontSize: 14,
    containerFontFamily: '"Open Sans", sans-serif',
    containerFontWeight: "normal",
    external_containerFontSize: 14,
    external_containerFontFamily: '"Open Sans", sans-serif',
    external_containerFontWeight: "normal",
    container_dbFontSize: 14,
    container_dbFontFamily: '"Open Sans", sans-serif',
    container_dbFontWeight: "normal",
    external_container_dbFontSize: 14,
    external_container_dbFontFamily: '"Open Sans", sans-serif',
    external_container_dbFontWeight: "normal",
    container_queueFontSize: 14,
    container_queueFontFamily: '"Open Sans", sans-serif',
    container_queueFontWeight: "normal",
    external_container_queueFontSize: 14,
    external_container_queueFontFamily: '"Open Sans", sans-serif',
    external_container_queueFontWeight: "normal",
    componentFontSize: 14,
    componentFontFamily: '"Open Sans", sans-serif',
    componentFontWeight: "normal",
    external_componentFontSize: 14,
    external_componentFontFamily: '"Open Sans", sans-serif',
    external_componentFontWeight: "normal",
    component_dbFontSize: 14,
    component_dbFontFamily: '"Open Sans", sans-serif',
    component_dbFontWeight: "normal",
    external_component_dbFontSize: 14,
    external_component_dbFontFamily: '"Open Sans", sans-serif',
    external_component_dbFontWeight: "normal",
    component_queueFontSize: 14,
    component_queueFontFamily: '"Open Sans", sans-serif',
    component_queueFontWeight: "normal",
    external_component_queueFontSize: 14,
    external_component_queueFontFamily: '"Open Sans", sans-serif',
    external_component_queueFontWeight: "normal",
    wrap: !0,
    wrapPadding: 10,
    person_bg_color: "#08427B",
    person_border_color: "#073B6F",
    external_person_bg_color: "#686868",
    external_person_border_color: "#8A8A8A",
    system_bg_color: "#1168BD",
    system_border_color: "#3C7FC0",
    system_db_bg_color: "#1168BD",
    system_db_border_color: "#3C7FC0",
    system_queue_bg_color: "#1168BD",
    system_queue_border_color: "#3C7FC0",
    external_system_bg_color: "#999999",
    external_system_border_color: "#8A8A8A",
    external_system_db_bg_color: "#999999",
    external_system_db_border_color: "#8A8A8A",
    external_system_queue_bg_color: "#999999",
    external_system_queue_border_color: "#8A8A8A",
    container_bg_color: "#438DD5",
    container_border_color: "#3C7FC0",
    container_db_bg_color: "#438DD5",
    container_db_border_color: "#3C7FC0",
    container_queue_bg_color: "#438DD5",
    container_queue_border_color: "#3C7FC0",
    external_container_bg_color: "#B3B3B3",
    external_container_border_color: "#A6A6A6",
    external_container_db_bg_color: "#B3B3B3",
    external_container_db_border_color: "#A6A6A6",
    external_container_queue_bg_color: "#B3B3B3",
    external_container_queue_border_color: "#A6A6A6",
    component_bg_color: "#85BBF0",
    component_border_color: "#78A8D8",
    component_db_bg_color: "#85BBF0",
    component_db_border_color: "#78A8D8",
    component_queue_bg_color: "#85BBF0",
    component_queue_border_color: "#78A8D8",
    external_component_bg_color: "#CCCCCC",
    external_component_border_color: "#BFBFBF",
    external_component_db_bg_color: "#CCCCCC",
    external_component_db_border_color: "#BFBFBF",
    external_component_queue_bg_color: "#CCCCCC",
    external_component_queue_border_color: "#BFBFBF"
  },
  sankey: {
    useMaxWidth: !0,
    width: 600,
    height: 400,
    linkColor: "gradient",
    nodeAlignment: "justify",
    showValues: !0,
    prefix: "",
    suffix: ""
  },
  block: {
    useMaxWidth: !0,
    padding: 8
  },
  packet: {
    useMaxWidth: !0,
    rowHeight: 32,
    bitWidth: 32,
    bitsPerRow: 32,
    showBits: !0,
    paddingX: 5,
    paddingY: 5
  },
  architecture: {
    useMaxWidth: !0,
    padding: 40,
    iconSize: 80,
    fontSize: 16
  },
  radar: {
    useMaxWidth: !0,
    width: 600,
    height: 600,
    marginTop: 50,
    marginRight: 50,
    marginBottom: 50,
    marginLeft: 50,
    axisScaleFactor: 1,
    axisLabelFactor: 1.05,
    curveTension: 0.17
  },
  theme: "default",
  look: "classic",
  handDrawnSeed: 0,
  layout: "dagre",
  maxTextSize: 5e4,
  maxEdges: 500,
  darkMode: !1,
  fontFamily: '"trebuchet ms", verdana, arial, sans-serif;',
  logLevel: 5,
  securityLevel: "strict",
  startOnLoad: !0,
  arrowMarkerAbsolute: !1,
  secure: [
    "secure",
    "securityLevel",
    "startOnLoad",
    "maxTextSize",
    "suppressErrorRendering",
    "maxEdges"
  ],
  legacyMathML: !1,
  forceLegacyMathML: !1,
  deterministicIds: !1,
  fontSize: 16,
  markdownAutoWrap: !0,
  suppressErrorRendering: !1
}, Zo = {
  ...Xt,
  // Set, even though they're `undefined` so that `configKeys` finds these keys
  // TODO: Should we replace these with `null` so that they can go in the JSON Schema?
  deterministicIDSeed: void 0,
  elk: {
    // mergeEdges is needed here to be considered
    mergeEdges: !1,
    nodePlacementStrategy: "BRANDES_KOEPF"
  },
  themeCSS: void 0,
  // add non-JSON default config values
  themeVariables: Qt.default.getThemeVariables(),
  sequence: {
    ...Xt.sequence,
    messageFont: /* @__PURE__ */ p(function() {
      return {
        fontFamily: this.messageFontFamily,
        fontSize: this.messageFontSize,
        fontWeight: this.messageFontWeight
      };
    }, "messageFont"),
    noteFont: /* @__PURE__ */ p(function() {
      return {
        fontFamily: this.noteFontFamily,
        fontSize: this.noteFontSize,
        fontWeight: this.noteFontWeight
      };
    }, "noteFont"),
    actorFont: /* @__PURE__ */ p(function() {
      return {
        fontFamily: this.actorFontFamily,
        fontSize: this.actorFontSize,
        fontWeight: this.actorFontWeight
      };
    }, "actorFont")
  },
  class: {
    hideEmptyMembersBox: !1
  },
  gantt: {
    ...Xt.gantt,
    tickInterval: void 0,
    useWidth: void 0
    // can probably be removed since `configKeys` already includes this
  },
  c4: {
    ...Xt.c4,
    useWidth: void 0,
    personFont: /* @__PURE__ */ p(function() {
      return {
        fontFamily: this.personFontFamily,
        fontSize: this.personFontSize,
        fontWeight: this.personFontWeight
      };
    }, "personFont"),
    external_personFont: /* @__PURE__ */ p(function() {
      return {
        fontFamily: this.external_personFontFamily,
        fontSize: this.external_personFontSize,
        fontWeight: this.external_personFontWeight
      };
    }, "external_personFont"),
    systemFont: /* @__PURE__ */ p(function() {
      return {
        fontFamily: this.systemFontFamily,
        fontSize: this.systemFontSize,
        fontWeight: this.systemFontWeight
      };
    }, "systemFont"),
    external_systemFont: /* @__PURE__ */ p(function() {
      return {
        fontFamily: this.external_systemFontFamily,
        fontSize: this.external_systemFontSize,
        fontWeight: this.external_systemFontWeight
      };
    }, "external_systemFont"),
    system_dbFont: /* @__PURE__ */ p(function() {
      return {
        fontFamily: this.system_dbFontFamily,
        fontSize: this.system_dbFontSize,
        fontWeight: this.system_dbFontWeight
      };
    }, "system_dbFont"),
    external_system_dbFont: /* @__PURE__ */ p(function() {
      return {
        fontFamily: this.external_system_dbFontFamily,
        fontSize: this.external_system_dbFontSize,
        fontWeight: this.external_system_dbFontWeight
      };
    }, "external_system_dbFont"),
    system_queueFont: /* @__PURE__ */ p(function() {
      return {
        fontFamily: this.system_queueFontFamily,
        fontSize: this.system_queueFontSize,
        fontWeight: this.system_queueFontWeight
      };
    }, "system_queueFont"),
    external_system_queueFont: /* @__PURE__ */ p(function() {
      return {
        fontFamily: this.external_system_queueFontFamily,
        fontSize: this.external_system_queueFontSize,
        fontWeight: this.external_system_queueFontWeight
      };
    }, "external_system_queueFont"),
    containerFont: /* @__PURE__ */ p(function() {
      return {
        fontFamily: this.containerFontFamily,
        fontSize: this.containerFontSize,
        fontWeight: this.containerFontWeight
      };
    }, "containerFont"),
    external_containerFont: /* @__PURE__ */ p(function() {
      return {
        fontFamily: this.external_containerFontFamily,
        fontSize: this.external_containerFontSize,
        fontWeight: this.external_containerFontWeight
      };
    }, "external_containerFont"),
    container_dbFont: /* @__PURE__ */ p(function() {
      return {
        fontFamily: this.container_dbFontFamily,
        fontSize: this.container_dbFontSize,
        fontWeight: this.container_dbFontWeight
      };
    }, "container_dbFont"),
    external_container_dbFont: /* @__PURE__ */ p(function() {
      return {
        fontFamily: this.external_container_dbFontFamily,
        fontSize: this.external_container_dbFontSize,
        fontWeight: this.external_container_dbFontWeight
      };
    }, "external_container_dbFont"),
    container_queueFont: /* @__PURE__ */ p(function() {
      return {
        fontFamily: this.container_queueFontFamily,
        fontSize: this.container_queueFontSize,
        fontWeight: this.container_queueFontWeight
      };
    }, "container_queueFont"),
    external_container_queueFont: /* @__PURE__ */ p(function() {
      return {
        fontFamily: this.external_container_queueFontFamily,
        fontSize: this.external_container_queueFontSize,
        fontWeight: this.external_container_queueFontWeight
      };
    }, "external_container_queueFont"),
    componentFont: /* @__PURE__ */ p(function() {
      return {
        fontFamily: this.componentFontFamily,
        fontSize: this.componentFontSize,
        fontWeight: this.componentFontWeight
      };
    }, "componentFont"),
    external_componentFont: /* @__PURE__ */ p(function() {
      return {
        fontFamily: this.external_componentFontFamily,
        fontSize: this.external_componentFontSize,
        fontWeight: this.external_componentFontWeight
      };
    }, "external_componentFont"),
    component_dbFont: /* @__PURE__ */ p(function() {
      return {
        fontFamily: this.component_dbFontFamily,
        fontSize: this.component_dbFontSize,
        fontWeight: this.component_dbFontWeight
      };
    }, "component_dbFont"),
    external_component_dbFont: /* @__PURE__ */ p(function() {
      return {
        fontFamily: this.external_component_dbFontFamily,
        fontSize: this.external_component_dbFontSize,
        fontWeight: this.external_component_dbFontWeight
      };
    }, "external_component_dbFont"),
    component_queueFont: /* @__PURE__ */ p(function() {
      return {
        fontFamily: this.component_queueFontFamily,
        fontSize: this.component_queueFontSize,
        fontWeight: this.component_queueFontWeight
      };
    }, "component_queueFont"),
    external_component_queueFont: /* @__PURE__ */ p(function() {
      return {
        fontFamily: this.external_component_queueFontFamily,
        fontSize: this.external_component_queueFontSize,
        fontWeight: this.external_component_queueFontWeight
      };
    }, "external_component_queueFont"),
    boundaryFont: /* @__PURE__ */ p(function() {
      return {
        fontFamily: this.boundaryFontFamily,
        fontSize: this.boundaryFontSize,
        fontWeight: this.boundaryFontWeight
      };
    }, "boundaryFont"),
    messageFont: /* @__PURE__ */ p(function() {
      return {
        fontFamily: this.messageFontFamily,
        fontSize: this.messageFontSize,
        fontWeight: this.messageFontWeight
      };
    }, "messageFont")
  },
  pie: {
    ...Xt.pie,
    useWidth: 984
  },
  xyChart: {
    ...Xt.xyChart,
    useWidth: void 0
  },
  requirement: {
    ...Xt.requirement,
    useWidth: void 0
  },
  packet: {
    ...Xt.packet
  },
  radar: {
    ...Xt.radar
  }
}, Qo = /* @__PURE__ */ p((t, e = "") => Object.keys(t).reduce((r, i) => Array.isArray(t[i]) ? r : typeof t[i] == "object" && t[i] !== null ? [...r, e + i, ...Qo(t[i], "")] : [...r, e + i], []), "keyify"), dp = new Set(Qo(Zo, "")), Jo = Zo, bi = /* @__PURE__ */ p((t) => {
  if (E.debug("sanitizeDirective called with", t), !(typeof t != "object" || t == null)) {
    if (Array.isArray(t)) {
      t.forEach((e) => bi(e));
      return;
    }
    for (const e of Object.keys(t)) {
      if (E.debug("Checking key", e), e.startsWith("__") || e.includes("proto") || e.includes("constr") || !dp.has(e) || t[e] == null) {
        E.debug("sanitize deleting key: ", e), delete t[e];
        continue;
      }
      if (typeof t[e] == "object") {
        E.debug("sanitizing object", e), bi(t[e]);
        continue;
      }
      const r = ["themeCSS", "fontFamily", "altFontFamily"];
      for (const i of r)
        e.includes(i) && (E.debug("sanitizing css option", e), t[e] = pp(t[e]));
    }
    if (t.themeVariables)
      for (const e of Object.keys(t.themeVariables)) {
        const r = t.themeVariables[e];
        r?.match && !r.match(/^[\d "#%(),.;A-Za-z]+$/) && (t.themeVariables[e] = "");
      }
    E.debug("After sanitization", t);
  }
}, "sanitizeDirective"), pp = /* @__PURE__ */ p((t) => {
  let e = 0, r = 0;
  for (const i of t) {
    if (e < r)
      return "{ /* ERROR: Unbalanced CSS */ }";
    i === "{" ? e++ : i === "}" && r++;
  }
  return e !== r ? "{ /* ERROR: Unbalanced CSS */ }" : t;
}, "sanitizeCss"), Xe = Object.freeze(Jo), St = gt({}, Xe), tl, Ve = [], Tr = gt({}, Xe), ta = /* @__PURE__ */ p((t, e) => {
  let r = gt({}, t), i = {};
  for (const a of e)
    il(a), i = gt(i, a);
  if (r = gt(r, i), i.theme && i.theme in Qt) {
    const a = gt({}, tl), n = gt(
      a.themeVariables || {},
      i.themeVariables
    );
    r.theme && r.theme in Qt && (r.themeVariables = Qt[r.theme].getThemeVariables(n));
  }
  return Tr = r, al(Tr), Tr;
}, "updateCurrentConfig"), gp = /* @__PURE__ */ p((t) => (St = gt({}, Xe), St = gt(St, t), t.theme && Qt[t.theme] && (St.themeVariables = Qt[t.theme].getThemeVariables(t.themeVariables)), ta(St, Ve), St), "setSiteConfig"), mp = /* @__PURE__ */ p((t) => {
  tl = gt({}, t);
}, "saveConfigFromInitialize"), yp = /* @__PURE__ */ p((t) => (St = gt(St, t), ta(St, Ve), St), "updateSiteConfig"), el = /* @__PURE__ */ p(() => gt({}, St), "getSiteConfig"), rl = /* @__PURE__ */ p((t) => (al(t), gt(Tr, t), Lt()), "setConfig"), Lt = /* @__PURE__ */ p(() => gt({}, Tr), "getConfig"), il = /* @__PURE__ */ p((t) => {
  t && (["secure", ...St.secure ?? []].forEach((e) => {
    Object.hasOwn(t, e) && (E.debug(`Denied attempt to modify a secure key ${e}`, t[e]), delete t[e]);
  }), Object.keys(t).forEach((e) => {
    e.startsWith("__") && delete t[e];
  }), Object.keys(t).forEach((e) => {
    typeof t[e] == "string" && (t[e].includes("<") || t[e].includes(">") || t[e].includes("url(data:")) && delete t[e], typeof t[e] == "object" && il(t[e]);
  }));
}, "sanitize"), xp = /* @__PURE__ */ p((t) => {
  bi(t), t.fontFamily && !t.themeVariables?.fontFamily && (t.themeVariables = {
    ...t.themeVariables,
    fontFamily: t.fontFamily
  }), Ve.push(t), ta(St, Ve);
}, "addDirective"), Ci = /* @__PURE__ */ p((t = St) => {
  Ve = [], ta(t, Ve);
}, "reset"), bp = {
  LAZY_LOAD_DEPRECATED: "The configuration options lazyLoadedDiagrams and loadExternalDiagramsAtStartup are deprecated. Please use registerExternalDiagrams instead."
}, ws = {}, Cp = /* @__PURE__ */ p((t) => {
  ws[t] || (E.warn(bp[t]), ws[t] = !0);
}, "issueWarning"), al = /* @__PURE__ */ p((t) => {
  t && (t.lazyLoadedDiagrams || t.loadExternalDiagramsAtStartup) && Cp("LAZY_LOAD_DEPRECATED");
}, "checkConfig"), zr = /<br\s*\/?>/gi, _p = /* @__PURE__ */ p((t) => t ? ol(t).replace(/\\n/g, "#br#").split("#br#") : [""], "getRows"), vp = /* @__PURE__ */ (() => {
  let t = !1;
  return () => {
    t || (nl(), t = !0);
  };
})();
function nl() {
  const t = "data-temp-href-target";
  Ge.addHook("beforeSanitizeAttributes", (e) => {
    e instanceof Element && e.tagName === "A" && e.hasAttribute("target") && e.setAttribute(t, e.getAttribute("target") ?? "");
  }), Ge.addHook("afterSanitizeAttributes", (e) => {
    e instanceof Element && e.tagName === "A" && e.hasAttribute(t) && (e.setAttribute("target", e.getAttribute(t) ?? ""), e.removeAttribute(t), e.getAttribute("target") === "_blank" && e.setAttribute("rel", "noopener"));
  });
}
p(nl, "setupDompurifyHooks");
var sl = /* @__PURE__ */ p((t) => (vp(), Ge.sanitize(t)), "removeScript"), ks = /* @__PURE__ */ p((t, e) => {
  if (e.flowchart?.htmlLabels !== !1) {
    const r = e.securityLevel;
    r === "antiscript" || r === "strict" ? t = sl(t) : r !== "loose" && (t = ol(t), t = t.replace(/</g, "&lt;").replace(/>/g, "&gt;"), t = t.replace(/=/g, "&equals;"), t = Tp(t));
  }
  return t;
}, "sanitizeMore"), Me = /* @__PURE__ */ p((t, e) => t && (e.dompurifyConfig ? t = Ge.sanitize(ks(t, e), e.dompurifyConfig).toString() : t = Ge.sanitize(ks(t, e), {
  FORBID_TAGS: ["style"]
}).toString(), t), "sanitizeText"), wp = /* @__PURE__ */ p((t, e) => typeof t == "string" ? Me(t, e) : t.flat().map((r) => Me(r, e)), "sanitizeTextOrArray"), kp = /* @__PURE__ */ p((t) => zr.test(t), "hasBreaks"), Sp = /* @__PURE__ */ p((t) => t.split(zr), "splitBreaks"), Tp = /* @__PURE__ */ p((t) => t.replace(/#br#/g, "<br/>"), "placeholderToBreak"), ol = /* @__PURE__ */ p((t) => t.replace(zr, "#br#"), "breakToPlaceholder"), Bp = /* @__PURE__ */ p((t) => {
  let e = "";
  return t && (e = window.location.protocol + "//" + window.location.host + window.location.pathname + window.location.search, e = e.replaceAll(/\(/g, "\\("), e = e.replaceAll(/\)/g, "\\)")), e;
}, "getUrl"), ft = /* @__PURE__ */ p((t) => !(t === !1 || ["false", "null", "0"].includes(String(t).trim().toLowerCase())), "evaluate"), Lp = /* @__PURE__ */ p(function(...t) {
  const e = t.filter((r) => !isNaN(r));
  return Math.max(...e);
}, "getMax"), Mp = /* @__PURE__ */ p(function(...t) {
  const e = t.filter((r) => !isNaN(r));
  return Math.min(...e);
}, "getMin"), Ss = /* @__PURE__ */ p(function(t) {
  const e = t.split(/(,)/), r = [];
  for (let i = 0; i < e.length; i++) {
    let a = e[i];
    if (a === "," && i > 0 && i + 1 < e.length) {
      const n = e[i - 1], o = e[i + 1];
      Ap(n, o) && (a = n + "," + o, i++, r.pop());
    }
    r.push(Fp(a));
  }
  return r.join("");
}, "parseGenericTypes"), Ra = /* @__PURE__ */ p((t, e) => Math.max(0, t.split(e).length - 1), "countOccurrence"), Ap = /* @__PURE__ */ p((t, e) => {
  const r = Ra(t, "~"), i = Ra(e, "~");
  return r === 1 && i === 1;
}, "shouldCombineSets"), Fp = /* @__PURE__ */ p((t) => {
  const e = Ra(t, "~");
  let r = !1;
  if (e <= 1)
    return t;
  e % 2 !== 0 && t.startsWith("~") && (t = t.substring(1), r = !0);
  const i = [...t];
  let a = i.indexOf("~"), n = i.lastIndexOf("~");
  for (; a !== -1 && n !== -1 && a !== n; )
    i[a] = "<", i[n] = ">", a = i.indexOf("~"), n = i.lastIndexOf("~");
  return r && i.unshift("~"), i.join("");
}, "processSet"), Ts = /* @__PURE__ */ p(() => window.MathMLElement !== void 0, "isMathMLSupported"), Na = /\$\$(.*)\$\$/g, Ke = /* @__PURE__ */ p((t) => (t.match(Na)?.length ?? 0) > 0, "hasKatex"), Lk = /* @__PURE__ */ p(async (t, e) => {
  t = await $n(t, e);
  const r = document.createElement("div");
  r.innerHTML = t, r.id = "katex-temp", r.style.visibility = "hidden", r.style.position = "absolute", r.style.top = "0", document.querySelector("body")?.insertAdjacentElement("beforeend", r);
  const a = { width: r.clientWidth, height: r.clientHeight };
  return r.remove(), a;
}, "calculateMathMLDimensions"), $n = /* @__PURE__ */ p(async (t, e) => {
  if (!Ke(t))
    return t;
  if (!(Ts() || e.legacyMathML || e.forceLegacyMathML))
    return t.replace(Na, "MathML is unsupported in this environment.");
  const { default: r } = await import("./main-C10I4Xuy.js").then((a) => a.k), i = e.forceLegacyMathML || !Ts() && e.legacyMathML ? "htmlAndMathml" : "mathml";
  return t.split(zr).map(
    (a) => Ke(a) ? `<div style="display: flex; align-items: center; justify-content: center; white-space: nowrap;">${a}</div>` : `<div>${a}</div>`
  ).join("").replace(
    Na,
    (a, n) => r.renderToString(n, {
      throwOnError: !0,
      displayMode: !0,
      output: i
    }).replace(/\n/g, " ").replace(/<annotation.*<\/annotation>/g, "")
  );
}, "renderKatex"), ir = {
  getRows: _p,
  sanitizeText: Me,
  sanitizeTextOrArray: wp,
  hasBreaks: kp,
  splitBreaks: Sp,
  lineBreakRegex: zr,
  removeScript: sl,
  getUrl: Bp,
  evaluate: ft,
  getMax: Lp,
  getMin: Mp
}, $p = /* @__PURE__ */ p(function(t, e) {
  for (let r of e)
    t.attr(r[0], r[1]);
}, "d3Attrs"), Ep = /* @__PURE__ */ p(function(t, e, r) {
  let i = /* @__PURE__ */ new Map();
  return r ? (i.set("width", "100%"), i.set("style", `max-width: ${e}px;`)) : (i.set("height", t), i.set("width", e)), i;
}, "calculateSvgSizeAttrs"), ll = /* @__PURE__ */ p(function(t, e, r, i) {
  const a = Ep(e, r, i);
  $p(t, a);
}, "configureSvgSize"), Op = /* @__PURE__ */ p(function(t, e, r, i) {
  const a = e.node().getBBox(), n = a.width, o = a.height;
  E.info(`SVG bounds: ${n}x${o}`, a);
  let s = 0, l = 0;
  E.info(`Graph bounds: ${s}x${l}`, t), s = n + r * 2, l = o + r * 2, E.info(`Calculated bounds: ${s}x${l}`), ll(e, l, s, i);
  const c = `${a.x - r} ${a.y - r} ${a.width + 2 * r} ${a.height + 2 * r}`;
  e.attr("viewBox", c);
}, "setupGraphViewbox"), li = {}, Dp = /* @__PURE__ */ p((t, e, r) => {
  let i = "";
  return t in li && li[t] ? i = li[t](r) : E.warn(`No theme found for ${t}`), ` & {
    font-family: ${r.fontFamily};
    font-size: ${r.fontSize};
    fill: ${r.textColor}
  }
  @keyframes edge-animation-frame {
    from {
      stroke-dashoffset: 0;
    }
  }
  @keyframes dash {
    to {
      stroke-dashoffset: 0;
    }
  }
  & .edge-animation-slow {
    stroke-dasharray: 9,5 !important;
    stroke-dashoffset: 900;
    animation: dash 50s linear infinite;
    stroke-linecap: round;
  }
  & .edge-animation-fast {
    stroke-dasharray: 9,5 !important;
    stroke-dashoffset: 900;
    animation: dash 20s linear infinite;
    stroke-linecap: round;
  }
  /* Classes common for multiple diagrams */

  & .error-icon {
    fill: ${r.errorBkgColor};
  }
  & .error-text {
    fill: ${r.errorTextColor};
    stroke: ${r.errorTextColor};
  }

  & .edge-thickness-normal {
    stroke-width: 1px;
  }
  & .edge-thickness-thick {
    stroke-width: 3.5px
  }
  & .edge-pattern-solid {
    stroke-dasharray: 0;
  }
  & .edge-thickness-invisible {
    stroke-width: 0;
    fill: none;
  }
  & .edge-pattern-dashed{
    stroke-dasharray: 3;
  }
  .edge-pattern-dotted {
    stroke-dasharray: 2;
  }

  & .marker {
    fill: ${r.lineColor};
    stroke: ${r.lineColor};
  }
  & .marker.cross {
    stroke: ${r.lineColor};
  }

  & svg {
    font-family: ${r.fontFamily};
    font-size: ${r.fontSize};
  }
   & p {
    margin: 0
   }

  ${i}

  ${e}
`;
}, "getStyles"), Pp = /* @__PURE__ */ p((t, e) => {
  e !== void 0 && (li[t] = e);
}, "addStylesForDiagram"), Ip = Dp, cl = {};
tp(cl, {
  clear: () => Rp,
  getAccDescription: () => zp,
  getAccTitle: () => qp,
  getDiagramTitle: () => jp,
  setAccDescription: () => Wp,
  setAccTitle: () => Np,
  setDiagramTitle: () => Hp
});
var En = "", On = "", Dn = "", Pn = /* @__PURE__ */ p((t) => Me(t, Lt()), "sanitizeText"), Rp = /* @__PURE__ */ p(() => {
  En = "", Dn = "", On = "";
}, "clear"), Np = /* @__PURE__ */ p((t) => {
  En = Pn(t).replace(/^\s+/g, "");
}, "setAccTitle"), qp = /* @__PURE__ */ p(() => En, "getAccTitle"), Wp = /* @__PURE__ */ p((t) => {
  Dn = Pn(t).replace(/\n\s+/g, `
`);
}, "setAccDescription"), zp = /* @__PURE__ */ p(() => Dn, "getAccDescription"), Hp = /* @__PURE__ */ p((t) => {
  On = Pn(t);
}, "setDiagramTitle"), jp = /* @__PURE__ */ p(() => On, "getDiagramTitle"), Bs = E, Yp = An, it = Lt, Mk = rl, Ak = Xe, In = /* @__PURE__ */ p((t) => Me(t, it()), "sanitizeText"), Gp = Op, Up = /* @__PURE__ */ p(() => cl, "getCommonDb"), _i = {}, vi = /* @__PURE__ */ p((t, e, r) => {
  _i[t] && Bs.warn(`Diagram with id ${t} already registered. Overwriting.`), _i[t] = e, r && Ko(t, r), Pp(t, e.styles), e.injectUtils?.(
    Bs,
    Yp,
    it,
    In,
    Gp,
    Up(),
    () => {
    }
  );
}, "registerDiagram"), qa = /* @__PURE__ */ p((t) => {
  if (t in _i)
    return _i[t];
  throw new Xp(t);
}, "getDiagram"), Xp = class extends Error {
  static {
    p(this, "DiagramNotFoundError");
  }
  constructor(t) {
    super(`Diagram ${t} not found.`);
  }
};
function Rn(t) {
  return typeof t > "u" || t === null;
}
p(Rn, "isNothing");
function hl(t) {
  return typeof t == "object" && t !== null;
}
p(hl, "isObject");
function ul(t) {
  return Array.isArray(t) ? t : Rn(t) ? [] : [t];
}
p(ul, "toArray");
function fl(t, e) {
  var r, i, a, n;
  if (e)
    for (n = Object.keys(e), r = 0, i = n.length; r < i; r += 1)
      a = n[r], t[a] = e[a];
  return t;
}
p(fl, "extend");
function dl(t, e) {
  var r = "", i;
  for (i = 0; i < e; i += 1)
    r += t;
  return r;
}
p(dl, "repeat");
function pl(t) {
  return t === 0 && Number.NEGATIVE_INFINITY === 1 / t;
}
p(pl, "isNegativeZero");
var Vp = Rn, Kp = hl, Zp = ul, Qp = dl, Jp = pl, tg = fl, ut = {
  isNothing: Vp,
  isObject: Kp,
  toArray: Zp,
  repeat: Qp,
  isNegativeZero: Jp,
  extend: tg
};
function Nn(t, e) {
  var r = "", i = t.reason || "(unknown reason)";
  return t.mark ? (t.mark.name && (r += 'in "' + t.mark.name + '" '), r += "(" + (t.mark.line + 1) + ":" + (t.mark.column + 1) + ")", !e && t.mark.snippet && (r += `

` + t.mark.snippet), i + " " + r) : i;
}
p(Nn, "formatError");
function Ze(t, e) {
  Error.call(this), this.name = "YAMLException", this.reason = t, this.mark = e, this.message = Nn(this, !1), Error.captureStackTrace ? Error.captureStackTrace(this, this.constructor) : this.stack = new Error().stack || "";
}
p(Ze, "YAMLException$1");
Ze.prototype = Object.create(Error.prototype);
Ze.prototype.constructor = Ze;
Ze.prototype.toString = /* @__PURE__ */ p(function(e) {
  return this.name + ": " + Nn(this, e);
}, "toString");
var Tt = Ze;
function ci(t, e, r, i, a) {
  var n = "", o = "", s = Math.floor(a / 2) - 1;
  return i - e > s && (n = " ... ", e = i - s + n.length), r - i > s && (o = " ...", r = i + s - o.length), {
    str: n + t.slice(e, r).replace(/\t/g, "→") + o,
    pos: i - e + n.length
    // relative position
  };
}
p(ci, "getLine");
function hi(t, e) {
  return ut.repeat(" ", e - t.length) + t;
}
p(hi, "padStart");
function gl(t, e) {
  if (e = Object.create(e || null), !t.buffer) return null;
  e.maxLength || (e.maxLength = 79), typeof e.indent != "number" && (e.indent = 1), typeof e.linesBefore != "number" && (e.linesBefore = 3), typeof e.linesAfter != "number" && (e.linesAfter = 2);
  for (var r = /\r?\n|\r|\0/g, i = [0], a = [], n, o = -1; n = r.exec(t.buffer); )
    a.push(n.index), i.push(n.index + n[0].length), t.position <= n.index && o < 0 && (o = i.length - 2);
  o < 0 && (o = i.length - 1);
  var s = "", l, c, h = Math.min(t.line + e.linesAfter, a.length).toString().length, u = e.maxLength - (e.indent + h + 3);
  for (l = 1; l <= e.linesBefore && !(o - l < 0); l++)
    c = ci(
      t.buffer,
      i[o - l],
      a[o - l],
      t.position - (i[o] - i[o - l]),
      u
    ), s = ut.repeat(" ", e.indent) + hi((t.line - l + 1).toString(), h) + " | " + c.str + `
` + s;
  for (c = ci(t.buffer, i[o], a[o], t.position, u), s += ut.repeat(" ", e.indent) + hi((t.line + 1).toString(), h) + " | " + c.str + `
`, s += ut.repeat("-", e.indent + h + 3 + c.pos) + `^
`, l = 1; l <= e.linesAfter && !(o + l >= a.length); l++)
    c = ci(
      t.buffer,
      i[o + l],
      a[o + l],
      t.position - (i[o] - i[o + l]),
      u
    ), s += ut.repeat(" ", e.indent) + hi((t.line + l + 1).toString(), h) + " | " + c.str + `
`;
  return s.replace(/\n$/, "");
}
p(gl, "makeSnippet");
var eg = gl, rg = [
  "kind",
  "multi",
  "resolve",
  "construct",
  "instanceOf",
  "predicate",
  "represent",
  "representName",
  "defaultStyle",
  "styleAliases"
], ig = [
  "scalar",
  "sequence",
  "mapping"
];
function ml(t) {
  var e = {};
  return t !== null && Object.keys(t).forEach(function(r) {
    t[r].forEach(function(i) {
      e[String(i)] = r;
    });
  }), e;
}
p(ml, "compileStyleAliases");
function yl(t, e) {
  if (e = e || {}, Object.keys(e).forEach(function(r) {
    if (rg.indexOf(r) === -1)
      throw new Tt('Unknown option "' + r + '" is met in definition of "' + t + '" YAML type.');
  }), this.options = e, this.tag = t, this.kind = e.kind || null, this.resolve = e.resolve || function() {
    return !0;
  }, this.construct = e.construct || function(r) {
    return r;
  }, this.instanceOf = e.instanceOf || null, this.predicate = e.predicate || null, this.represent = e.represent || null, this.representName = e.representName || null, this.defaultStyle = e.defaultStyle || null, this.multi = e.multi || !1, this.styleAliases = ml(e.styleAliases || null), ig.indexOf(this.kind) === -1)
    throw new Tt('Unknown kind "' + this.kind + '" is specified for "' + t + '" YAML type.');
}
p(yl, "Type$1");
var yt = yl;
function Wa(t, e) {
  var r = [];
  return t[e].forEach(function(i) {
    var a = r.length;
    r.forEach(function(n, o) {
      n.tag === i.tag && n.kind === i.kind && n.multi === i.multi && (a = o);
    }), r[a] = i;
  }), r;
}
p(Wa, "compileList");
function xl() {
  var t = {
    scalar: {},
    sequence: {},
    mapping: {},
    fallback: {},
    multi: {
      scalar: [],
      sequence: [],
      mapping: [],
      fallback: []
    }
  }, e, r;
  function i(a) {
    a.multi ? (t.multi[a.kind].push(a), t.multi.fallback.push(a)) : t[a.kind][a.tag] = t.fallback[a.tag] = a;
  }
  for (p(i, "collectType"), e = 0, r = arguments.length; e < r; e += 1)
    arguments[e].forEach(i);
  return t;
}
p(xl, "compileMap");
function wi(t) {
  return this.extend(t);
}
p(wi, "Schema$1");
wi.prototype.extend = /* @__PURE__ */ p(function(e) {
  var r = [], i = [];
  if (e instanceof yt)
    i.push(e);
  else if (Array.isArray(e))
    i = i.concat(e);
  else if (e && (Array.isArray(e.implicit) || Array.isArray(e.explicit)))
    e.implicit && (r = r.concat(e.implicit)), e.explicit && (i = i.concat(e.explicit));
  else
    throw new Tt("Schema.extend argument should be a Type, [ Type ], or a schema definition ({ implicit: [...], explicit: [...] })");
  r.forEach(function(n) {
    if (!(n instanceof yt))
      throw new Tt("Specified list of YAML types (or a single Type object) contains a non-Type object.");
    if (n.loadKind && n.loadKind !== "scalar")
      throw new Tt("There is a non-scalar type in the implicit list of a schema. Implicit resolving of such types is not supported.");
    if (n.multi)
      throw new Tt("There is a multi type in the implicit list of a schema. Multi tags can only be listed as explicit.");
  }), i.forEach(function(n) {
    if (!(n instanceof yt))
      throw new Tt("Specified list of YAML types (or a single Type object) contains a non-Type object.");
  });
  var a = Object.create(wi.prototype);
  return a.implicit = (this.implicit || []).concat(r), a.explicit = (this.explicit || []).concat(i), a.compiledImplicit = Wa(a, "implicit"), a.compiledExplicit = Wa(a, "explicit"), a.compiledTypeMap = xl(a.compiledImplicit, a.compiledExplicit), a;
}, "extend");
var ag = wi, ng = new yt("tag:yaml.org,2002:str", {
  kind: "scalar",
  construct: /* @__PURE__ */ p(function(t) {
    return t !== null ? t : "";
  }, "construct")
}), sg = new yt("tag:yaml.org,2002:seq", {
  kind: "sequence",
  construct: /* @__PURE__ */ p(function(t) {
    return t !== null ? t : [];
  }, "construct")
}), og = new yt("tag:yaml.org,2002:map", {
  kind: "mapping",
  construct: /* @__PURE__ */ p(function(t) {
    return t !== null ? t : {};
  }, "construct")
}), lg = new ag({
  explicit: [
    ng,
    sg,
    og
  ]
});
function bl(t) {
  if (t === null) return !0;
  var e = t.length;
  return e === 1 && t === "~" || e === 4 && (t === "null" || t === "Null" || t === "NULL");
}
p(bl, "resolveYamlNull");
function Cl() {
  return null;
}
p(Cl, "constructYamlNull");
function _l(t) {
  return t === null;
}
p(_l, "isNull");
var cg = new yt("tag:yaml.org,2002:null", {
  kind: "scalar",
  resolve: bl,
  construct: Cl,
  predicate: _l,
  represent: {
    canonical: /* @__PURE__ */ p(function() {
      return "~";
    }, "canonical"),
    lowercase: /* @__PURE__ */ p(function() {
      return "null";
    }, "lowercase"),
    uppercase: /* @__PURE__ */ p(function() {
      return "NULL";
    }, "uppercase"),
    camelcase: /* @__PURE__ */ p(function() {
      return "Null";
    }, "camelcase"),
    empty: /* @__PURE__ */ p(function() {
      return "";
    }, "empty")
  },
  defaultStyle: "lowercase"
});
function vl(t) {
  if (t === null) return !1;
  var e = t.length;
  return e === 4 && (t === "true" || t === "True" || t === "TRUE") || e === 5 && (t === "false" || t === "False" || t === "FALSE");
}
p(vl, "resolveYamlBoolean");
function wl(t) {
  return t === "true" || t === "True" || t === "TRUE";
}
p(wl, "constructYamlBoolean");
function kl(t) {
  return Object.prototype.toString.call(t) === "[object Boolean]";
}
p(kl, "isBoolean");
var hg = new yt("tag:yaml.org,2002:bool", {
  kind: "scalar",
  resolve: vl,
  construct: wl,
  predicate: kl,
  represent: {
    lowercase: /* @__PURE__ */ p(function(t) {
      return t ? "true" : "false";
    }, "lowercase"),
    uppercase: /* @__PURE__ */ p(function(t) {
      return t ? "TRUE" : "FALSE";
    }, "uppercase"),
    camelcase: /* @__PURE__ */ p(function(t) {
      return t ? "True" : "False";
    }, "camelcase")
  },
  defaultStyle: "lowercase"
});
function Sl(t) {
  return 48 <= t && t <= 57 || 65 <= t && t <= 70 || 97 <= t && t <= 102;
}
p(Sl, "isHexCode");
function Tl(t) {
  return 48 <= t && t <= 55;
}
p(Tl, "isOctCode");
function Bl(t) {
  return 48 <= t && t <= 57;
}
p(Bl, "isDecCode");
function Ll(t) {
  if (t === null) return !1;
  var e = t.length, r = 0, i = !1, a;
  if (!e) return !1;
  if (a = t[r], (a === "-" || a === "+") && (a = t[++r]), a === "0") {
    if (r + 1 === e) return !0;
    if (a = t[++r], a === "b") {
      for (r++; r < e; r++)
        if (a = t[r], a !== "_") {
          if (a !== "0" && a !== "1") return !1;
          i = !0;
        }
      return i && a !== "_";
    }
    if (a === "x") {
      for (r++; r < e; r++)
        if (a = t[r], a !== "_") {
          if (!Sl(t.charCodeAt(r))) return !1;
          i = !0;
        }
      return i && a !== "_";
    }
    if (a === "o") {
      for (r++; r < e; r++)
        if (a = t[r], a !== "_") {
          if (!Tl(t.charCodeAt(r))) return !1;
          i = !0;
        }
      return i && a !== "_";
    }
  }
  if (a === "_") return !1;
  for (; r < e; r++)
    if (a = t[r], a !== "_") {
      if (!Bl(t.charCodeAt(r)))
        return !1;
      i = !0;
    }
  return !(!i || a === "_");
}
p(Ll, "resolveYamlInteger");
function Ml(t) {
  var e = t, r = 1, i;
  if (e.indexOf("_") !== -1 && (e = e.replace(/_/g, "")), i = e[0], (i === "-" || i === "+") && (i === "-" && (r = -1), e = e.slice(1), i = e[0]), e === "0") return 0;
  if (i === "0") {
    if (e[1] === "b") return r * parseInt(e.slice(2), 2);
    if (e[1] === "x") return r * parseInt(e.slice(2), 16);
    if (e[1] === "o") return r * parseInt(e.slice(2), 8);
  }
  return r * parseInt(e, 10);
}
p(Ml, "constructYamlInteger");
function Al(t) {
  return Object.prototype.toString.call(t) === "[object Number]" && t % 1 === 0 && !ut.isNegativeZero(t);
}
p(Al, "isInteger");
var ug = new yt("tag:yaml.org,2002:int", {
  kind: "scalar",
  resolve: Ll,
  construct: Ml,
  predicate: Al,
  represent: {
    binary: /* @__PURE__ */ p(function(t) {
      return t >= 0 ? "0b" + t.toString(2) : "-0b" + t.toString(2).slice(1);
    }, "binary"),
    octal: /* @__PURE__ */ p(function(t) {
      return t >= 0 ? "0o" + t.toString(8) : "-0o" + t.toString(8).slice(1);
    }, "octal"),
    decimal: /* @__PURE__ */ p(function(t) {
      return t.toString(10);
    }, "decimal"),
    /* eslint-disable max-len */
    hexadecimal: /* @__PURE__ */ p(function(t) {
      return t >= 0 ? "0x" + t.toString(16).toUpperCase() : "-0x" + t.toString(16).toUpperCase().slice(1);
    }, "hexadecimal")
  },
  defaultStyle: "decimal",
  styleAliases: {
    binary: [2, "bin"],
    octal: [8, "oct"],
    decimal: [10, "dec"],
    hexadecimal: [16, "hex"]
  }
}), fg = new RegExp(
  // 2.5e4, 2.5 and integers
  "^(?:[-+]?(?:[0-9][0-9_]*)(?:\\.[0-9_]*)?(?:[eE][-+]?[0-9]+)?|\\.[0-9_]+(?:[eE][-+]?[0-9]+)?|[-+]?\\.(?:inf|Inf|INF)|\\.(?:nan|NaN|NAN))$"
);
function Fl(t) {
  return !(t === null || !fg.test(t) || // Quick hack to not allow integers end with `_`
  // Probably should update regexp & check speed
  t[t.length - 1] === "_");
}
p(Fl, "resolveYamlFloat");
function $l(t) {
  var e, r;
  return e = t.replace(/_/g, "").toLowerCase(), r = e[0] === "-" ? -1 : 1, "+-".indexOf(e[0]) >= 0 && (e = e.slice(1)), e === ".inf" ? r === 1 ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY : e === ".nan" ? NaN : r * parseFloat(e, 10);
}
p($l, "constructYamlFloat");
var dg = /^[-+]?[0-9]+e/;
function El(t, e) {
  var r;
  if (isNaN(t))
    switch (e) {
      case "lowercase":
        return ".nan";
      case "uppercase":
        return ".NAN";
      case "camelcase":
        return ".NaN";
    }
  else if (Number.POSITIVE_INFINITY === t)
    switch (e) {
      case "lowercase":
        return ".inf";
      case "uppercase":
        return ".INF";
      case "camelcase":
        return ".Inf";
    }
  else if (Number.NEGATIVE_INFINITY === t)
    switch (e) {
      case "lowercase":
        return "-.inf";
      case "uppercase":
        return "-.INF";
      case "camelcase":
        return "-.Inf";
    }
  else if (ut.isNegativeZero(t))
    return "-0.0";
  return r = t.toString(10), dg.test(r) ? r.replace("e", ".e") : r;
}
p(El, "representYamlFloat");
function Ol(t) {
  return Object.prototype.toString.call(t) === "[object Number]" && (t % 1 !== 0 || ut.isNegativeZero(t));
}
p(Ol, "isFloat");
var pg = new yt("tag:yaml.org,2002:float", {
  kind: "scalar",
  resolve: Fl,
  construct: $l,
  predicate: Ol,
  represent: El,
  defaultStyle: "lowercase"
}), Dl = lg.extend({
  implicit: [
    cg,
    hg,
    ug,
    pg
  ]
}), gg = Dl, Pl = new RegExp(
  "^([0-9][0-9][0-9][0-9])-([0-9][0-9])-([0-9][0-9])$"
), Il = new RegExp(
  "^([0-9][0-9][0-9][0-9])-([0-9][0-9]?)-([0-9][0-9]?)(?:[Tt]|[ \\t]+)([0-9][0-9]?):([0-9][0-9]):([0-9][0-9])(?:\\.([0-9]*))?(?:[ \\t]*(Z|([-+])([0-9][0-9]?)(?::([0-9][0-9]))?))?$"
);
function Rl(t) {
  return t === null ? !1 : Pl.exec(t) !== null || Il.exec(t) !== null;
}
p(Rl, "resolveYamlTimestamp");
function Nl(t) {
  var e, r, i, a, n, o, s, l = 0, c = null, h, u, f;
  if (e = Pl.exec(t), e === null && (e = Il.exec(t)), e === null) throw new Error("Date resolve error");
  if (r = +e[1], i = +e[2] - 1, a = +e[3], !e[4])
    return new Date(Date.UTC(r, i, a));
  if (n = +e[4], o = +e[5], s = +e[6], e[7]) {
    for (l = e[7].slice(0, 3); l.length < 3; )
      l += "0";
    l = +l;
  }
  return e[9] && (h = +e[10], u = +(e[11] || 0), c = (h * 60 + u) * 6e4, e[9] === "-" && (c = -c)), f = new Date(Date.UTC(r, i, a, n, o, s, l)), c && f.setTime(f.getTime() - c), f;
}
p(Nl, "constructYamlTimestamp");
function ql(t) {
  return t.toISOString();
}
p(ql, "representYamlTimestamp");
var mg = new yt("tag:yaml.org,2002:timestamp", {
  kind: "scalar",
  resolve: Rl,
  construct: Nl,
  instanceOf: Date,
  represent: ql
});
function Wl(t) {
  return t === "<<" || t === null;
}
p(Wl, "resolveYamlMerge");
var yg = new yt("tag:yaml.org,2002:merge", {
  kind: "scalar",
  resolve: Wl
}), qn = `ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=
\r`;
function zl(t) {
  if (t === null) return !1;
  var e, r, i = 0, a = t.length, n = qn;
  for (r = 0; r < a; r++)
    if (e = n.indexOf(t.charAt(r)), !(e > 64)) {
      if (e < 0) return !1;
      i += 6;
    }
  return i % 8 === 0;
}
p(zl, "resolveYamlBinary");
function Hl(t) {
  var e, r, i = t.replace(/[\r\n=]/g, ""), a = i.length, n = qn, o = 0, s = [];
  for (e = 0; e < a; e++)
    e % 4 === 0 && e && (s.push(o >> 16 & 255), s.push(o >> 8 & 255), s.push(o & 255)), o = o << 6 | n.indexOf(i.charAt(e));
  return r = a % 4 * 6, r === 0 ? (s.push(o >> 16 & 255), s.push(o >> 8 & 255), s.push(o & 255)) : r === 18 ? (s.push(o >> 10 & 255), s.push(o >> 2 & 255)) : r === 12 && s.push(o >> 4 & 255), new Uint8Array(s);
}
p(Hl, "constructYamlBinary");
function jl(t) {
  var e = "", r = 0, i, a, n = t.length, o = qn;
  for (i = 0; i < n; i++)
    i % 3 === 0 && i && (e += o[r >> 18 & 63], e += o[r >> 12 & 63], e += o[r >> 6 & 63], e += o[r & 63]), r = (r << 8) + t[i];
  return a = n % 3, a === 0 ? (e += o[r >> 18 & 63], e += o[r >> 12 & 63], e += o[r >> 6 & 63], e += o[r & 63]) : a === 2 ? (e += o[r >> 10 & 63], e += o[r >> 4 & 63], e += o[r << 2 & 63], e += o[64]) : a === 1 && (e += o[r >> 2 & 63], e += o[r << 4 & 63], e += o[64], e += o[64]), e;
}
p(jl, "representYamlBinary");
function Yl(t) {
  return Object.prototype.toString.call(t) === "[object Uint8Array]";
}
p(Yl, "isBinary");
var xg = new yt("tag:yaml.org,2002:binary", {
  kind: "scalar",
  resolve: zl,
  construct: Hl,
  predicate: Yl,
  represent: jl
}), bg = Object.prototype.hasOwnProperty, Cg = Object.prototype.toString;
function Gl(t) {
  if (t === null) return !0;
  var e = [], r, i, a, n, o, s = t;
  for (r = 0, i = s.length; r < i; r += 1) {
    if (a = s[r], o = !1, Cg.call(a) !== "[object Object]") return !1;
    for (n in a)
      if (bg.call(a, n))
        if (!o) o = !0;
        else return !1;
    if (!o) return !1;
    if (e.indexOf(n) === -1) e.push(n);
    else return !1;
  }
  return !0;
}
p(Gl, "resolveYamlOmap");
function Ul(t) {
  return t !== null ? t : [];
}
p(Ul, "constructYamlOmap");
var _g = new yt("tag:yaml.org,2002:omap", {
  kind: "sequence",
  resolve: Gl,
  construct: Ul
}), vg = Object.prototype.toString;
function Xl(t) {
  if (t === null) return !0;
  var e, r, i, a, n, o = t;
  for (n = new Array(o.length), e = 0, r = o.length; e < r; e += 1) {
    if (i = o[e], vg.call(i) !== "[object Object]" || (a = Object.keys(i), a.length !== 1)) return !1;
    n[e] = [a[0], i[a[0]]];
  }
  return !0;
}
p(Xl, "resolveYamlPairs");
function Vl(t) {
  if (t === null) return [];
  var e, r, i, a, n, o = t;
  for (n = new Array(o.length), e = 0, r = o.length; e < r; e += 1)
    i = o[e], a = Object.keys(i), n[e] = [a[0], i[a[0]]];
  return n;
}
p(Vl, "constructYamlPairs");
var wg = new yt("tag:yaml.org,2002:pairs", {
  kind: "sequence",
  resolve: Xl,
  construct: Vl
}), kg = Object.prototype.hasOwnProperty;
function Kl(t) {
  if (t === null) return !0;
  var e, r = t;
  for (e in r)
    if (kg.call(r, e) && r[e] !== null)
      return !1;
  return !0;
}
p(Kl, "resolveYamlSet");
function Zl(t) {
  return t !== null ? t : {};
}
p(Zl, "constructYamlSet");
var Sg = new yt("tag:yaml.org,2002:set", {
  kind: "mapping",
  resolve: Kl,
  construct: Zl
}), Ql = gg.extend({
  implicit: [
    mg,
    yg
  ],
  explicit: [
    xg,
    _g,
    wg,
    Sg
  ]
}), ue = Object.prototype.hasOwnProperty, ki = 1, Jl = 2, tc = 3, Si = 4, va = 1, Tg = 2, Ls = 3, Bg = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x84\x86-\x9F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?:[^\uD800-\uDBFF]|^)[\uDC00-\uDFFF]/, Lg = /[\x85\u2028\u2029]/, Mg = /[,\[\]\{\}]/, ec = /^(?:!|!!|![a-z\-]+!)$/i, rc = /^(?:!|[^,\[\]\{\}])(?:%[0-9a-f]{2}|[0-9a-z\-#;\/\?:@&=\+\$,_\.!~\*'\(\)\[\]])*$/i;
function za(t) {
  return Object.prototype.toString.call(t);
}
p(za, "_class");
function Pt(t) {
  return t === 10 || t === 13;
}
p(Pt, "is_EOL");
function he(t) {
  return t === 9 || t === 32;
}
p(he, "is_WHITE_SPACE");
function _t(t) {
  return t === 9 || t === 32 || t === 10 || t === 13;
}
p(_t, "is_WS_OR_EOL");
function ke(t) {
  return t === 44 || t === 91 || t === 93 || t === 123 || t === 125;
}
p(ke, "is_FLOW_INDICATOR");
function ic(t) {
  var e;
  return 48 <= t && t <= 57 ? t - 48 : (e = t | 32, 97 <= e && e <= 102 ? e - 97 + 10 : -1);
}
p(ic, "fromHexCode");
function ac(t) {
  return t === 120 ? 2 : t === 117 ? 4 : t === 85 ? 8 : 0;
}
p(ac, "escapedHexLen");
function nc(t) {
  return 48 <= t && t <= 57 ? t - 48 : -1;
}
p(nc, "fromDecimalCode");
function Ha(t) {
  return t === 48 ? "\0" : t === 97 ? "\x07" : t === 98 ? "\b" : t === 116 || t === 9 ? "	" : t === 110 ? `
` : t === 118 ? "\v" : t === 102 ? "\f" : t === 114 ? "\r" : t === 101 ? "\x1B" : t === 32 ? " " : t === 34 ? '"' : t === 47 ? "/" : t === 92 ? "\\" : t === 78 ? "" : t === 95 ? " " : t === 76 ? "\u2028" : t === 80 ? "\u2029" : "";
}
p(Ha, "simpleEscapeSequence");
function sc(t) {
  return t <= 65535 ? String.fromCharCode(t) : String.fromCharCode(
    (t - 65536 >> 10) + 55296,
    (t - 65536 & 1023) + 56320
  );
}
p(sc, "charFromCodepoint");
var oc = new Array(256), lc = new Array(256);
for (be = 0; be < 256; be++)
  oc[be] = Ha(be) ? 1 : 0, lc[be] = Ha(be);
var be;
function cc(t, e) {
  this.input = t, this.filename = e.filename || null, this.schema = e.schema || Ql, this.onWarning = e.onWarning || null, this.legacy = e.legacy || !1, this.json = e.json || !1, this.listener = e.listener || null, this.implicitTypes = this.schema.compiledImplicit, this.typeMap = this.schema.compiledTypeMap, this.length = t.length, this.position = 0, this.line = 0, this.lineStart = 0, this.lineIndent = 0, this.firstTabInLine = -1, this.documents = [];
}
p(cc, "State$1");
function Wn(t, e) {
  var r = {
    name: t.filename,
    buffer: t.input.slice(0, -1),
    // omit trailing \0
    position: t.position,
    line: t.line,
    column: t.position - t.lineStart
  };
  return r.snippet = eg(r), new Tt(e, r);
}
p(Wn, "generateError");
function U(t, e) {
  throw Wn(t, e);
}
p(U, "throwError");
function Mr(t, e) {
  t.onWarning && t.onWarning.call(null, Wn(t, e));
}
p(Mr, "throwWarning");
var Ms = {
  YAML: /* @__PURE__ */ p(function(e, r, i) {
    var a, n, o;
    e.version !== null && U(e, "duplication of %YAML directive"), i.length !== 1 && U(e, "YAML directive accepts exactly one argument"), a = /^([0-9]+)\.([0-9]+)$/.exec(i[0]), a === null && U(e, "ill-formed argument of the YAML directive"), n = parseInt(a[1], 10), o = parseInt(a[2], 10), n !== 1 && U(e, "unacceptable YAML version of the document"), e.version = i[0], e.checkLineBreaks = o < 2, o !== 1 && o !== 2 && Mr(e, "unsupported YAML version of the document");
  }, "handleYamlDirective"),
  TAG: /* @__PURE__ */ p(function(e, r, i) {
    var a, n;
    i.length !== 2 && U(e, "TAG directive accepts exactly two arguments"), a = i[0], n = i[1], ec.test(a) || U(e, "ill-formed tag handle (first argument) of the TAG directive"), ue.call(e.tagMap, a) && U(e, 'there is a previously declared suffix for "' + a + '" tag handle'), rc.test(n) || U(e, "ill-formed tag prefix (second argument) of the TAG directive");
    try {
      n = decodeURIComponent(n);
    } catch {
      U(e, "tag prefix is malformed: " + n);
    }
    e.tagMap[a] = n;
  }, "handleTagDirective")
};
function Jt(t, e, r, i) {
  var a, n, o, s;
  if (e < r) {
    if (s = t.input.slice(e, r), i)
      for (a = 0, n = s.length; a < n; a += 1)
        o = s.charCodeAt(a), o === 9 || 32 <= o && o <= 1114111 || U(t, "expected valid JSON character");
    else Bg.test(s) && U(t, "the stream contains non-printable characters");
    t.result += s;
  }
}
p(Jt, "captureSegment");
function ja(t, e, r, i) {
  var a, n, o, s;
  for (ut.isObject(r) || U(t, "cannot merge mappings; the provided source object is unacceptable"), a = Object.keys(r), o = 0, s = a.length; o < s; o += 1)
    n = a[o], ue.call(e, n) || (e[n] = r[n], i[n] = !0);
}
p(ja, "mergeMappings");
function Se(t, e, r, i, a, n, o, s, l) {
  var c, h;
  if (Array.isArray(a))
    for (a = Array.prototype.slice.call(a), c = 0, h = a.length; c < h; c += 1)
      Array.isArray(a[c]) && U(t, "nested arrays are not supported inside keys"), typeof a == "object" && za(a[c]) === "[object Object]" && (a[c] = "[object Object]");
  if (typeof a == "object" && za(a) === "[object Object]" && (a = "[object Object]"), a = String(a), e === null && (e = {}), i === "tag:yaml.org,2002:merge")
    if (Array.isArray(n))
      for (c = 0, h = n.length; c < h; c += 1)
        ja(t, e, n[c], r);
    else
      ja(t, e, n, r);
  else
    !t.json && !ue.call(r, a) && ue.call(e, a) && (t.line = o || t.line, t.lineStart = s || t.lineStart, t.position = l || t.position, U(t, "duplicated mapping key")), a === "__proto__" ? Object.defineProperty(e, a, {
      configurable: !0,
      enumerable: !0,
      writable: !0,
      value: n
    }) : e[a] = n, delete r[a];
  return e;
}
p(Se, "storeMappingPair");
function ea(t) {
  var e;
  e = t.input.charCodeAt(t.position), e === 10 ? t.position++ : e === 13 ? (t.position++, t.input.charCodeAt(t.position) === 10 && t.position++) : U(t, "a line break is expected"), t.line += 1, t.lineStart = t.position, t.firstTabInLine = -1;
}
p(ea, "readLineBreak");
function lt(t, e, r) {
  for (var i = 0, a = t.input.charCodeAt(t.position); a !== 0; ) {
    for (; he(a); )
      a === 9 && t.firstTabInLine === -1 && (t.firstTabInLine = t.position), a = t.input.charCodeAt(++t.position);
    if (e && a === 35)
      do
        a = t.input.charCodeAt(++t.position);
      while (a !== 10 && a !== 13 && a !== 0);
    if (Pt(a))
      for (ea(t), a = t.input.charCodeAt(t.position), i++, t.lineIndent = 0; a === 32; )
        t.lineIndent++, a = t.input.charCodeAt(++t.position);
    else
      break;
  }
  return r !== -1 && i !== 0 && t.lineIndent < r && Mr(t, "deficient indentation"), i;
}
p(lt, "skipSeparationSpace");
function Hr(t) {
  var e = t.position, r;
  return r = t.input.charCodeAt(e), !!((r === 45 || r === 46) && r === t.input.charCodeAt(e + 1) && r === t.input.charCodeAt(e + 2) && (e += 3, r = t.input.charCodeAt(e), r === 0 || _t(r)));
}
p(Hr, "testDocumentSeparator");
function ra(t, e) {
  e === 1 ? t.result += " " : e > 1 && (t.result += ut.repeat(`
`, e - 1));
}
p(ra, "writeFoldedLines");
function hc(t, e, r) {
  var i, a, n, o, s, l, c, h, u = t.kind, f = t.result, d;
  if (d = t.input.charCodeAt(t.position), _t(d) || ke(d) || d === 35 || d === 38 || d === 42 || d === 33 || d === 124 || d === 62 || d === 39 || d === 34 || d === 37 || d === 64 || d === 96 || (d === 63 || d === 45) && (a = t.input.charCodeAt(t.position + 1), _t(a) || r && ke(a)))
    return !1;
  for (t.kind = "scalar", t.result = "", n = o = t.position, s = !1; d !== 0; ) {
    if (d === 58) {
      if (a = t.input.charCodeAt(t.position + 1), _t(a) || r && ke(a))
        break;
    } else if (d === 35) {
      if (i = t.input.charCodeAt(t.position - 1), _t(i))
        break;
    } else {
      if (t.position === t.lineStart && Hr(t) || r && ke(d))
        break;
      if (Pt(d))
        if (l = t.line, c = t.lineStart, h = t.lineIndent, lt(t, !1, -1), t.lineIndent >= e) {
          s = !0, d = t.input.charCodeAt(t.position);
          continue;
        } else {
          t.position = o, t.line = l, t.lineStart = c, t.lineIndent = h;
          break;
        }
    }
    s && (Jt(t, n, o, !1), ra(t, t.line - l), n = o = t.position, s = !1), he(d) || (o = t.position + 1), d = t.input.charCodeAt(++t.position);
  }
  return Jt(t, n, o, !1), t.result ? !0 : (t.kind = u, t.result = f, !1);
}
p(hc, "readPlainScalar");
function uc(t, e) {
  var r, i, a;
  if (r = t.input.charCodeAt(t.position), r !== 39)
    return !1;
  for (t.kind = "scalar", t.result = "", t.position++, i = a = t.position; (r = t.input.charCodeAt(t.position)) !== 0; )
    if (r === 39)
      if (Jt(t, i, t.position, !0), r = t.input.charCodeAt(++t.position), r === 39)
        i = t.position, t.position++, a = t.position;
      else
        return !0;
    else Pt(r) ? (Jt(t, i, a, !0), ra(t, lt(t, !1, e)), i = a = t.position) : t.position === t.lineStart && Hr(t) ? U(t, "unexpected end of the document within a single quoted scalar") : (t.position++, a = t.position);
  U(t, "unexpected end of the stream within a single quoted scalar");
}
p(uc, "readSingleQuotedScalar");
function fc(t, e) {
  var r, i, a, n, o, s;
  if (s = t.input.charCodeAt(t.position), s !== 34)
    return !1;
  for (t.kind = "scalar", t.result = "", t.position++, r = i = t.position; (s = t.input.charCodeAt(t.position)) !== 0; ) {
    if (s === 34)
      return Jt(t, r, t.position, !0), t.position++, !0;
    if (s === 92) {
      if (Jt(t, r, t.position, !0), s = t.input.charCodeAt(++t.position), Pt(s))
        lt(t, !1, e);
      else if (s < 256 && oc[s])
        t.result += lc[s], t.position++;
      else if ((o = ac(s)) > 0) {
        for (a = o, n = 0; a > 0; a--)
          s = t.input.charCodeAt(++t.position), (o = ic(s)) >= 0 ? n = (n << 4) + o : U(t, "expected hexadecimal character");
        t.result += sc(n), t.position++;
      } else
        U(t, "unknown escape sequence");
      r = i = t.position;
    } else Pt(s) ? (Jt(t, r, i, !0), ra(t, lt(t, !1, e)), r = i = t.position) : t.position === t.lineStart && Hr(t) ? U(t, "unexpected end of the document within a double quoted scalar") : (t.position++, i = t.position);
  }
  U(t, "unexpected end of the stream within a double quoted scalar");
}
p(fc, "readDoubleQuotedScalar");
function dc(t, e) {
  var r = !0, i, a, n, o = t.tag, s, l = t.anchor, c, h, u, f, d, g = /* @__PURE__ */ Object.create(null), m, y, x, b;
  if (b = t.input.charCodeAt(t.position), b === 91)
    h = 93, d = !1, s = [];
  else if (b === 123)
    h = 125, d = !0, s = {};
  else
    return !1;
  for (t.anchor !== null && (t.anchorMap[t.anchor] = s), b = t.input.charCodeAt(++t.position); b !== 0; ) {
    if (lt(t, !0, e), b = t.input.charCodeAt(t.position), b === h)
      return t.position++, t.tag = o, t.anchor = l, t.kind = d ? "mapping" : "sequence", t.result = s, !0;
    r ? b === 44 && U(t, "expected the node content, but found ','") : U(t, "missed comma between flow collection entries"), y = m = x = null, u = f = !1, b === 63 && (c = t.input.charCodeAt(t.position + 1), _t(c) && (u = f = !0, t.position++, lt(t, !0, e))), i = t.line, a = t.lineStart, n = t.position, Ae(t, e, ki, !1, !0), y = t.tag, m = t.result, lt(t, !0, e), b = t.input.charCodeAt(t.position), (f || t.line === i) && b === 58 && (u = !0, b = t.input.charCodeAt(++t.position), lt(t, !0, e), Ae(t, e, ki, !1, !0), x = t.result), d ? Se(t, s, g, y, m, x, i, a, n) : u ? s.push(Se(t, null, g, y, m, x, i, a, n)) : s.push(m), lt(t, !0, e), b = t.input.charCodeAt(t.position), b === 44 ? (r = !0, b = t.input.charCodeAt(++t.position)) : r = !1;
  }
  U(t, "unexpected end of the stream within a flow collection");
}
p(dc, "readFlowCollection");
function pc(t, e) {
  var r, i, a = va, n = !1, o = !1, s = e, l = 0, c = !1, h, u;
  if (u = t.input.charCodeAt(t.position), u === 124)
    i = !1;
  else if (u === 62)
    i = !0;
  else
    return !1;
  for (t.kind = "scalar", t.result = ""; u !== 0; )
    if (u = t.input.charCodeAt(++t.position), u === 43 || u === 45)
      va === a ? a = u === 43 ? Ls : Tg : U(t, "repeat of a chomping mode identifier");
    else if ((h = nc(u)) >= 0)
      h === 0 ? U(t, "bad explicit indentation width of a block scalar; it cannot be less than one") : o ? U(t, "repeat of an indentation width identifier") : (s = e + h - 1, o = !0);
    else
      break;
  if (he(u)) {
    do
      u = t.input.charCodeAt(++t.position);
    while (he(u));
    if (u === 35)
      do
        u = t.input.charCodeAt(++t.position);
      while (!Pt(u) && u !== 0);
  }
  for (; u !== 0; ) {
    for (ea(t), t.lineIndent = 0, u = t.input.charCodeAt(t.position); (!o || t.lineIndent < s) && u === 32; )
      t.lineIndent++, u = t.input.charCodeAt(++t.position);
    if (!o && t.lineIndent > s && (s = t.lineIndent), Pt(u)) {
      l++;
      continue;
    }
    if (t.lineIndent < s) {
      a === Ls ? t.result += ut.repeat(`
`, n ? 1 + l : l) : a === va && n && (t.result += `
`);
      break;
    }
    for (i ? he(u) ? (c = !0, t.result += ut.repeat(`
`, n ? 1 + l : l)) : c ? (c = !1, t.result += ut.repeat(`
`, l + 1)) : l === 0 ? n && (t.result += " ") : t.result += ut.repeat(`
`, l) : t.result += ut.repeat(`
`, n ? 1 + l : l), n = !0, o = !0, l = 0, r = t.position; !Pt(u) && u !== 0; )
      u = t.input.charCodeAt(++t.position);
    Jt(t, r, t.position, !1);
  }
  return !0;
}
p(pc, "readBlockScalar");
function Ya(t, e) {
  var r, i = t.tag, a = t.anchor, n = [], o, s = !1, l;
  if (t.firstTabInLine !== -1) return !1;
  for (t.anchor !== null && (t.anchorMap[t.anchor] = n), l = t.input.charCodeAt(t.position); l !== 0 && (t.firstTabInLine !== -1 && (t.position = t.firstTabInLine, U(t, "tab characters must not be used in indentation")), !(l !== 45 || (o = t.input.charCodeAt(t.position + 1), !_t(o)))); ) {
    if (s = !0, t.position++, lt(t, !0, -1) && t.lineIndent <= e) {
      n.push(null), l = t.input.charCodeAt(t.position);
      continue;
    }
    if (r = t.line, Ae(t, e, tc, !1, !0), n.push(t.result), lt(t, !0, -1), l = t.input.charCodeAt(t.position), (t.line === r || t.lineIndent > e) && l !== 0)
      U(t, "bad indentation of a sequence entry");
    else if (t.lineIndent < e)
      break;
  }
  return s ? (t.tag = i, t.anchor = a, t.kind = "sequence", t.result = n, !0) : !1;
}
p(Ya, "readBlockSequence");
function gc(t, e, r) {
  var i, a, n, o, s, l, c = t.tag, h = t.anchor, u = {}, f = /* @__PURE__ */ Object.create(null), d = null, g = null, m = null, y = !1, x = !1, b;
  if (t.firstTabInLine !== -1) return !1;
  for (t.anchor !== null && (t.anchorMap[t.anchor] = u), b = t.input.charCodeAt(t.position); b !== 0; ) {
    if (!y && t.firstTabInLine !== -1 && (t.position = t.firstTabInLine, U(t, "tab characters must not be used in indentation")), i = t.input.charCodeAt(t.position + 1), n = t.line, (b === 63 || b === 58) && _t(i))
      b === 63 ? (y && (Se(t, u, f, d, g, null, o, s, l), d = g = m = null), x = !0, y = !0, a = !0) : y ? (y = !1, a = !0) : U(t, "incomplete explicit mapping pair; a key node is missed; or followed by a non-tabulated empty line"), t.position += 1, b = i;
    else {
      if (o = t.line, s = t.lineStart, l = t.position, !Ae(t, r, Jl, !1, !0))
        break;
      if (t.line === n) {
        for (b = t.input.charCodeAt(t.position); he(b); )
          b = t.input.charCodeAt(++t.position);
        if (b === 58)
          b = t.input.charCodeAt(++t.position), _t(b) || U(t, "a whitespace character is expected after the key-value separator within a block mapping"), y && (Se(t, u, f, d, g, null, o, s, l), d = g = m = null), x = !0, y = !1, a = !1, d = t.tag, g = t.result;
        else if (x)
          U(t, "can not read an implicit mapping pair; a colon is missed");
        else
          return t.tag = c, t.anchor = h, !0;
      } else if (x)
        U(t, "can not read a block mapping entry; a multiline key may not be an implicit key");
      else
        return t.tag = c, t.anchor = h, !0;
    }
    if ((t.line === n || t.lineIndent > e) && (y && (o = t.line, s = t.lineStart, l = t.position), Ae(t, e, Si, !0, a) && (y ? g = t.result : m = t.result), y || (Se(t, u, f, d, g, m, o, s, l), d = g = m = null), lt(t, !0, -1), b = t.input.charCodeAt(t.position)), (t.line === n || t.lineIndent > e) && b !== 0)
      U(t, "bad indentation of a mapping entry");
    else if (t.lineIndent < e)
      break;
  }
  return y && Se(t, u, f, d, g, null, o, s, l), x && (t.tag = c, t.anchor = h, t.kind = "mapping", t.result = u), x;
}
p(gc, "readBlockMapping");
function mc(t) {
  var e, r = !1, i = !1, a, n, o;
  if (o = t.input.charCodeAt(t.position), o !== 33) return !1;
  if (t.tag !== null && U(t, "duplication of a tag property"), o = t.input.charCodeAt(++t.position), o === 60 ? (r = !0, o = t.input.charCodeAt(++t.position)) : o === 33 ? (i = !0, a = "!!", o = t.input.charCodeAt(++t.position)) : a = "!", e = t.position, r) {
    do
      o = t.input.charCodeAt(++t.position);
    while (o !== 0 && o !== 62);
    t.position < t.length ? (n = t.input.slice(e, t.position), o = t.input.charCodeAt(++t.position)) : U(t, "unexpected end of the stream within a verbatim tag");
  } else {
    for (; o !== 0 && !_t(o); )
      o === 33 && (i ? U(t, "tag suffix cannot contain exclamation marks") : (a = t.input.slice(e - 1, t.position + 1), ec.test(a) || U(t, "named tag handle cannot contain such characters"), i = !0, e = t.position + 1)), o = t.input.charCodeAt(++t.position);
    n = t.input.slice(e, t.position), Mg.test(n) && U(t, "tag suffix cannot contain flow indicator characters");
  }
  n && !rc.test(n) && U(t, "tag name cannot contain such characters: " + n);
  try {
    n = decodeURIComponent(n);
  } catch {
    U(t, "tag name is malformed: " + n);
  }
  return r ? t.tag = n : ue.call(t.tagMap, a) ? t.tag = t.tagMap[a] + n : a === "!" ? t.tag = "!" + n : a === "!!" ? t.tag = "tag:yaml.org,2002:" + n : U(t, 'undeclared tag handle "' + a + '"'), !0;
}
p(mc, "readTagProperty");
function yc(t) {
  var e, r;
  if (r = t.input.charCodeAt(t.position), r !== 38) return !1;
  for (t.anchor !== null && U(t, "duplication of an anchor property"), r = t.input.charCodeAt(++t.position), e = t.position; r !== 0 && !_t(r) && !ke(r); )
    r = t.input.charCodeAt(++t.position);
  return t.position === e && U(t, "name of an anchor node must contain at least one character"), t.anchor = t.input.slice(e, t.position), !0;
}
p(yc, "readAnchorProperty");
function xc(t) {
  var e, r, i;
  if (i = t.input.charCodeAt(t.position), i !== 42) return !1;
  for (i = t.input.charCodeAt(++t.position), e = t.position; i !== 0 && !_t(i) && !ke(i); )
    i = t.input.charCodeAt(++t.position);
  return t.position === e && U(t, "name of an alias node must contain at least one character"), r = t.input.slice(e, t.position), ue.call(t.anchorMap, r) || U(t, 'unidentified alias "' + r + '"'), t.result = t.anchorMap[r], lt(t, !0, -1), !0;
}
p(xc, "readAlias");
function Ae(t, e, r, i, a) {
  var n, o, s, l = 1, c = !1, h = !1, u, f, d, g, m, y;
  if (t.listener !== null && t.listener("open", t), t.tag = null, t.anchor = null, t.kind = null, t.result = null, n = o = s = Si === r || tc === r, i && lt(t, !0, -1) && (c = !0, t.lineIndent > e ? l = 1 : t.lineIndent === e ? l = 0 : t.lineIndent < e && (l = -1)), l === 1)
    for (; mc(t) || yc(t); )
      lt(t, !0, -1) ? (c = !0, s = n, t.lineIndent > e ? l = 1 : t.lineIndent === e ? l = 0 : t.lineIndent < e && (l = -1)) : s = !1;
  if (s && (s = c || a), (l === 1 || Si === r) && (ki === r || Jl === r ? m = e : m = e + 1, y = t.position - t.lineStart, l === 1 ? s && (Ya(t, y) || gc(t, y, m)) || dc(t, m) ? h = !0 : (o && pc(t, m) || uc(t, m) || fc(t, m) ? h = !0 : xc(t) ? (h = !0, (t.tag !== null || t.anchor !== null) && U(t, "alias node should not have any properties")) : hc(t, m, ki === r) && (h = !0, t.tag === null && (t.tag = "?")), t.anchor !== null && (t.anchorMap[t.anchor] = t.result)) : l === 0 && (h = s && Ya(t, y))), t.tag === null)
    t.anchor !== null && (t.anchorMap[t.anchor] = t.result);
  else if (t.tag === "?") {
    for (t.result !== null && t.kind !== "scalar" && U(t, 'unacceptable node kind for !<?> tag; it should be "scalar", not "' + t.kind + '"'), u = 0, f = t.implicitTypes.length; u < f; u += 1)
      if (g = t.implicitTypes[u], g.resolve(t.result)) {
        t.result = g.construct(t.result), t.tag = g.tag, t.anchor !== null && (t.anchorMap[t.anchor] = t.result);
        break;
      }
  } else if (t.tag !== "!") {
    if (ue.call(t.typeMap[t.kind || "fallback"], t.tag))
      g = t.typeMap[t.kind || "fallback"][t.tag];
    else
      for (g = null, d = t.typeMap.multi[t.kind || "fallback"], u = 0, f = d.length; u < f; u += 1)
        if (t.tag.slice(0, d[u].tag.length) === d[u].tag) {
          g = d[u];
          break;
        }
    g || U(t, "unknown tag !<" + t.tag + ">"), t.result !== null && g.kind !== t.kind && U(t, "unacceptable node kind for !<" + t.tag + '> tag; it should be "' + g.kind + '", not "' + t.kind + '"'), g.resolve(t.result, t.tag) ? (t.result = g.construct(t.result, t.tag), t.anchor !== null && (t.anchorMap[t.anchor] = t.result)) : U(t, "cannot resolve a node with !<" + t.tag + "> explicit tag");
  }
  return t.listener !== null && t.listener("close", t), t.tag !== null || t.anchor !== null || h;
}
p(Ae, "composeNode");
function bc(t) {
  var e = t.position, r, i, a, n = !1, o;
  for (t.version = null, t.checkLineBreaks = t.legacy, t.tagMap = /* @__PURE__ */ Object.create(null), t.anchorMap = /* @__PURE__ */ Object.create(null); (o = t.input.charCodeAt(t.position)) !== 0 && (lt(t, !0, -1), o = t.input.charCodeAt(t.position), !(t.lineIndent > 0 || o !== 37)); ) {
    for (n = !0, o = t.input.charCodeAt(++t.position), r = t.position; o !== 0 && !_t(o); )
      o = t.input.charCodeAt(++t.position);
    for (i = t.input.slice(r, t.position), a = [], i.length < 1 && U(t, "directive name must not be less than one character in length"); o !== 0; ) {
      for (; he(o); )
        o = t.input.charCodeAt(++t.position);
      if (o === 35) {
        do
          o = t.input.charCodeAt(++t.position);
        while (o !== 0 && !Pt(o));
        break;
      }
      if (Pt(o)) break;
      for (r = t.position; o !== 0 && !_t(o); )
        o = t.input.charCodeAt(++t.position);
      a.push(t.input.slice(r, t.position));
    }
    o !== 0 && ea(t), ue.call(Ms, i) ? Ms[i](t, i, a) : Mr(t, 'unknown document directive "' + i + '"');
  }
  if (lt(t, !0, -1), t.lineIndent === 0 && t.input.charCodeAt(t.position) === 45 && t.input.charCodeAt(t.position + 1) === 45 && t.input.charCodeAt(t.position + 2) === 45 ? (t.position += 3, lt(t, !0, -1)) : n && U(t, "directives end mark is expected"), Ae(t, t.lineIndent - 1, Si, !1, !0), lt(t, !0, -1), t.checkLineBreaks && Lg.test(t.input.slice(e, t.position)) && Mr(t, "non-ASCII line breaks are interpreted as content"), t.documents.push(t.result), t.position === t.lineStart && Hr(t)) {
    t.input.charCodeAt(t.position) === 46 && (t.position += 3, lt(t, !0, -1));
    return;
  }
  if (t.position < t.length - 1)
    U(t, "end of the stream or a document separator is expected");
  else
    return;
}
p(bc, "readDocument");
function zn(t, e) {
  t = String(t), e = e || {}, t.length !== 0 && (t.charCodeAt(t.length - 1) !== 10 && t.charCodeAt(t.length - 1) !== 13 && (t += `
`), t.charCodeAt(0) === 65279 && (t = t.slice(1)));
  var r = new cc(t, e), i = t.indexOf("\0");
  for (i !== -1 && (r.position = i, U(r, "null byte is not allowed in input")), r.input += "\0"; r.input.charCodeAt(r.position) === 32; )
    r.lineIndent += 1, r.position += 1;
  for (; r.position < r.length - 1; )
    bc(r);
  return r.documents;
}
p(zn, "loadDocuments");
function Ag(t, e, r) {
  e !== null && typeof e == "object" && typeof r > "u" && (r = e, e = null);
  var i = zn(t, r);
  if (typeof e != "function")
    return i;
  for (var a = 0, n = i.length; a < n; a += 1)
    e(i[a]);
}
p(Ag, "loadAll$1");
function Cc(t, e) {
  var r = zn(t, e);
  if (r.length !== 0) {
    if (r.length === 1)
      return r[0];
    throw new Tt("expected a single document in the stream, but found more");
  }
}
p(Cc, "load$1");
var Fg = Cc, $g = {
  load: Fg
}, _c = Object.prototype.toString, vc = Object.prototype.hasOwnProperty, Hn = 65279, Eg = 9, Ar = 10, Og = 13, Dg = 32, Pg = 33, Ig = 34, Ga = 35, Rg = 37, Ng = 38, qg = 39, Wg = 42, wc = 44, zg = 45, Ti = 58, Hg = 61, jg = 62, Yg = 63, Gg = 64, kc = 91, Sc = 93, Ug = 96, Tc = 123, Xg = 124, Bc = 125, xt = {};
xt[0] = "\\0";
xt[7] = "\\a";
xt[8] = "\\b";
xt[9] = "\\t";
xt[10] = "\\n";
xt[11] = "\\v";
xt[12] = "\\f";
xt[13] = "\\r";
xt[27] = "\\e";
xt[34] = '\\"';
xt[92] = "\\\\";
xt[133] = "\\N";
xt[160] = "\\_";
xt[8232] = "\\L";
xt[8233] = "\\P";
var Vg = [
  "y",
  "Y",
  "yes",
  "Yes",
  "YES",
  "on",
  "On",
  "ON",
  "n",
  "N",
  "no",
  "No",
  "NO",
  "off",
  "Off",
  "OFF"
], Kg = /^[-+]?[0-9_]+(?::[0-9_]+)+(?:\.[0-9_]*)?$/;
function Lc(t, e) {
  var r, i, a, n, o, s, l;
  if (e === null) return {};
  for (r = {}, i = Object.keys(e), a = 0, n = i.length; a < n; a += 1)
    o = i[a], s = String(e[o]), o.slice(0, 2) === "!!" && (o = "tag:yaml.org,2002:" + o.slice(2)), l = t.compiledTypeMap.fallback[o], l && vc.call(l.styleAliases, s) && (s = l.styleAliases[s]), r[o] = s;
  return r;
}
p(Lc, "compileStyleMap");
function Mc(t) {
  var e, r, i;
  if (e = t.toString(16).toUpperCase(), t <= 255)
    r = "x", i = 2;
  else if (t <= 65535)
    r = "u", i = 4;
  else if (t <= 4294967295)
    r = "U", i = 8;
  else
    throw new Tt("code point within a string may not be greater than 0xFFFFFFFF");
  return "\\" + r + ut.repeat("0", i - e.length) + e;
}
p(Mc, "encodeHex");
var Zg = 1, Fr = 2;
function Ac(t) {
  this.schema = t.schema || Ql, this.indent = Math.max(1, t.indent || 2), this.noArrayIndent = t.noArrayIndent || !1, this.skipInvalid = t.skipInvalid || !1, this.flowLevel = ut.isNothing(t.flowLevel) ? -1 : t.flowLevel, this.styleMap = Lc(this.schema, t.styles || null), this.sortKeys = t.sortKeys || !1, this.lineWidth = t.lineWidth || 80, this.noRefs = t.noRefs || !1, this.noCompatMode = t.noCompatMode || !1, this.condenseFlow = t.condenseFlow || !1, this.quotingType = t.quotingType === '"' ? Fr : Zg, this.forceQuotes = t.forceQuotes || !1, this.replacer = typeof t.replacer == "function" ? t.replacer : null, this.implicitTypes = this.schema.compiledImplicit, this.explicitTypes = this.schema.compiledExplicit, this.tag = null, this.result = "", this.duplicates = [], this.usedDuplicates = null;
}
p(Ac, "State");
function Ua(t, e) {
  for (var r = ut.repeat(" ", e), i = 0, a = -1, n = "", o, s = t.length; i < s; )
    a = t.indexOf(`
`, i), a === -1 ? (o = t.slice(i), i = s) : (o = t.slice(i, a + 1), i = a + 1), o.length && o !== `
` && (n += r), n += o;
  return n;
}
p(Ua, "indentString");
function Bi(t, e) {
  return `
` + ut.repeat(" ", t.indent * e);
}
p(Bi, "generateNextLine");
function Fc(t, e) {
  var r, i, a;
  for (r = 0, i = t.implicitTypes.length; r < i; r += 1)
    if (a = t.implicitTypes[r], a.resolve(e))
      return !0;
  return !1;
}
p(Fc, "testImplicitResolving");
function $r(t) {
  return t === Dg || t === Eg;
}
p($r, "isWhitespace");
function Qe(t) {
  return 32 <= t && t <= 126 || 161 <= t && t <= 55295 && t !== 8232 && t !== 8233 || 57344 <= t && t <= 65533 && t !== Hn || 65536 <= t && t <= 1114111;
}
p(Qe, "isPrintable");
function Xa(t) {
  return Qe(t) && t !== Hn && t !== Og && t !== Ar;
}
p(Xa, "isNsCharOrWhitespace");
function Va(t, e, r) {
  var i = Xa(t), a = i && !$r(t);
  return (
    // ns-plain-safe
    (r ? (
      // c = flow-in
      i
    ) : i && t !== wc && t !== kc && t !== Sc && t !== Tc && t !== Bc) && t !== Ga && !(e === Ti && !a) || Xa(e) && !$r(e) && t === Ga || e === Ti && a
  );
}
p(Va, "isPlainSafe");
function $c(t) {
  return Qe(t) && t !== Hn && !$r(t) && t !== zg && t !== Yg && t !== Ti && t !== wc && t !== kc && t !== Sc && t !== Tc && t !== Bc && t !== Ga && t !== Ng && t !== Wg && t !== Pg && t !== Xg && t !== Hg && t !== jg && t !== qg && t !== Ig && t !== Rg && t !== Gg && t !== Ug;
}
p($c, "isPlainSafeFirst");
function Ec(t) {
  return !$r(t) && t !== Ti;
}
p(Ec, "isPlainSafeLast");
function ze(t, e) {
  var r = t.charCodeAt(e), i;
  return r >= 55296 && r <= 56319 && e + 1 < t.length && (i = t.charCodeAt(e + 1), i >= 56320 && i <= 57343) ? (r - 55296) * 1024 + i - 56320 + 65536 : r;
}
p(ze, "codePointAt");
function jn(t) {
  var e = /^\n* /;
  return e.test(t);
}
p(jn, "needIndentIndicator");
var Oc = 1, Ka = 2, Dc = 3, Pc = 4, qe = 5;
function Ic(t, e, r, i, a, n, o, s) {
  var l, c = 0, h = null, u = !1, f = !1, d = i !== -1, g = -1, m = $c(ze(t, 0)) && Ec(ze(t, t.length - 1));
  if (e || o)
    for (l = 0; l < t.length; c >= 65536 ? l += 2 : l++) {
      if (c = ze(t, l), !Qe(c))
        return qe;
      m = m && Va(c, h, s), h = c;
    }
  else {
    for (l = 0; l < t.length; c >= 65536 ? l += 2 : l++) {
      if (c = ze(t, l), c === Ar)
        u = !0, d && (f = f || // Foldable line = too long, and not more-indented.
        l - g - 1 > i && t[g + 1] !== " ", g = l);
      else if (!Qe(c))
        return qe;
      m = m && Va(c, h, s), h = c;
    }
    f = f || d && l - g - 1 > i && t[g + 1] !== " ";
  }
  return !u && !f ? m && !o && !a(t) ? Oc : n === Fr ? qe : Ka : r > 9 && jn(t) ? qe : o ? n === Fr ? qe : Ka : f ? Pc : Dc;
}
p(Ic, "chooseScalarStyle");
function Rc(t, e, r, i, a) {
  t.dump = function() {
    if (e.length === 0)
      return t.quotingType === Fr ? '""' : "''";
    if (!t.noCompatMode && (Vg.indexOf(e) !== -1 || Kg.test(e)))
      return t.quotingType === Fr ? '"' + e + '"' : "'" + e + "'";
    var n = t.indent * Math.max(1, r), o = t.lineWidth === -1 ? -1 : Math.max(Math.min(t.lineWidth, 40), t.lineWidth - n), s = i || t.flowLevel > -1 && r >= t.flowLevel;
    function l(c) {
      return Fc(t, c);
    }
    switch (p(l, "testAmbiguity"), Ic(
      e,
      s,
      t.indent,
      o,
      l,
      t.quotingType,
      t.forceQuotes && !i,
      a
    )) {
      case Oc:
        return e;
      case Ka:
        return "'" + e.replace(/'/g, "''") + "'";
      case Dc:
        return "|" + Za(e, t.indent) + Qa(Ua(e, n));
      case Pc:
        return ">" + Za(e, t.indent) + Qa(Ua(Nc(e, o), n));
      case qe:
        return '"' + qc(e) + '"';
      default:
        throw new Tt("impossible error: invalid scalar style");
    }
  }();
}
p(Rc, "writeScalar");
function Za(t, e) {
  var r = jn(t) ? String(e) : "", i = t[t.length - 1] === `
`, a = i && (t[t.length - 2] === `
` || t === `
`), n = a ? "+" : i ? "" : "-";
  return r + n + `
`;
}
p(Za, "blockHeader");
function Qa(t) {
  return t[t.length - 1] === `
` ? t.slice(0, -1) : t;
}
p(Qa, "dropEndingNewline");
function Nc(t, e) {
  for (var r = /(\n+)([^\n]*)/g, i = function() {
    var c = t.indexOf(`
`);
    return c = c !== -1 ? c : t.length, r.lastIndex = c, Ja(t.slice(0, c), e);
  }(), a = t[0] === `
` || t[0] === " ", n, o; o = r.exec(t); ) {
    var s = o[1], l = o[2];
    n = l[0] === " ", i += s + (!a && !n && l !== "" ? `
` : "") + Ja(l, e), a = n;
  }
  return i;
}
p(Nc, "foldString");
function Ja(t, e) {
  if (t === "" || t[0] === " ") return t;
  for (var r = / [^ ]/g, i, a = 0, n, o = 0, s = 0, l = ""; i = r.exec(t); )
    s = i.index, s - a > e && (n = o > a ? o : s, l += `
` + t.slice(a, n), a = n + 1), o = s;
  return l += `
`, t.length - a > e && o > a ? l += t.slice(a, o) + `
` + t.slice(o + 1) : l += t.slice(a), l.slice(1);
}
p(Ja, "foldLine");
function qc(t) {
  for (var e = "", r = 0, i, a = 0; a < t.length; r >= 65536 ? a += 2 : a++)
    r = ze(t, a), i = xt[r], !i && Qe(r) ? (e += t[a], r >= 65536 && (e += t[a + 1])) : e += i || Mc(r);
  return e;
}
p(qc, "escapeString");
function Wc(t, e, r) {
  var i = "", a = t.tag, n, o, s;
  for (n = 0, o = r.length; n < o; n += 1)
    s = r[n], t.replacer && (s = t.replacer.call(r, String(n), s)), (jt(t, e, s, !1, !1) || typeof s > "u" && jt(t, e, null, !1, !1)) && (i !== "" && (i += "," + (t.condenseFlow ? "" : " ")), i += t.dump);
  t.tag = a, t.dump = "[" + i + "]";
}
p(Wc, "writeFlowSequence");
function tn(t, e, r, i) {
  var a = "", n = t.tag, o, s, l;
  for (o = 0, s = r.length; o < s; o += 1)
    l = r[o], t.replacer && (l = t.replacer.call(r, String(o), l)), (jt(t, e + 1, l, !0, !0, !1, !0) || typeof l > "u" && jt(t, e + 1, null, !0, !0, !1, !0)) && ((!i || a !== "") && (a += Bi(t, e)), t.dump && Ar === t.dump.charCodeAt(0) ? a += "-" : a += "- ", a += t.dump);
  t.tag = n, t.dump = a || "[]";
}
p(tn, "writeBlockSequence");
function zc(t, e, r) {
  var i = "", a = t.tag, n = Object.keys(r), o, s, l, c, h;
  for (o = 0, s = n.length; o < s; o += 1)
    h = "", i !== "" && (h += ", "), t.condenseFlow && (h += '"'), l = n[o], c = r[l], t.replacer && (c = t.replacer.call(r, l, c)), jt(t, e, l, !1, !1) && (t.dump.length > 1024 && (h += "? "), h += t.dump + (t.condenseFlow ? '"' : "") + ":" + (t.condenseFlow ? "" : " "), jt(t, e, c, !1, !1) && (h += t.dump, i += h));
  t.tag = a, t.dump = "{" + i + "}";
}
p(zc, "writeFlowMapping");
function Hc(t, e, r, i) {
  var a = "", n = t.tag, o = Object.keys(r), s, l, c, h, u, f;
  if (t.sortKeys === !0)
    o.sort();
  else if (typeof t.sortKeys == "function")
    o.sort(t.sortKeys);
  else if (t.sortKeys)
    throw new Tt("sortKeys must be a boolean or a function");
  for (s = 0, l = o.length; s < l; s += 1)
    f = "", (!i || a !== "") && (f += Bi(t, e)), c = o[s], h = r[c], t.replacer && (h = t.replacer.call(r, c, h)), jt(t, e + 1, c, !0, !0, !0) && (u = t.tag !== null && t.tag !== "?" || t.dump && t.dump.length > 1024, u && (t.dump && Ar === t.dump.charCodeAt(0) ? f += "?" : f += "? "), f += t.dump, u && (f += Bi(t, e)), jt(t, e + 1, h, !0, u) && (t.dump && Ar === t.dump.charCodeAt(0) ? f += ":" : f += ": ", f += t.dump, a += f));
  t.tag = n, t.dump = a || "{}";
}
p(Hc, "writeBlockMapping");
function en(t, e, r) {
  var i, a, n, o, s, l;
  for (a = r ? t.explicitTypes : t.implicitTypes, n = 0, o = a.length; n < o; n += 1)
    if (s = a[n], (s.instanceOf || s.predicate) && (!s.instanceOf || typeof e == "object" && e instanceof s.instanceOf) && (!s.predicate || s.predicate(e))) {
      if (r ? s.multi && s.representName ? t.tag = s.representName(e) : t.tag = s.tag : t.tag = "?", s.represent) {
        if (l = t.styleMap[s.tag] || s.defaultStyle, _c.call(s.represent) === "[object Function]")
          i = s.represent(e, l);
        else if (vc.call(s.represent, l))
          i = s.represent[l](e, l);
        else
          throw new Tt("!<" + s.tag + '> tag resolver accepts not "' + l + '" style');
        t.dump = i;
      }
      return !0;
    }
  return !1;
}
p(en, "detectType");
function jt(t, e, r, i, a, n, o) {
  t.tag = null, t.dump = r, en(t, r, !1) || en(t, r, !0);
  var s = _c.call(t.dump), l = i, c;
  i && (i = t.flowLevel < 0 || t.flowLevel > e);
  var h = s === "[object Object]" || s === "[object Array]", u, f;
  if (h && (u = t.duplicates.indexOf(r), f = u !== -1), (t.tag !== null && t.tag !== "?" || f || t.indent !== 2 && e > 0) && (a = !1), f && t.usedDuplicates[u])
    t.dump = "*ref_" + u;
  else {
    if (h && f && !t.usedDuplicates[u] && (t.usedDuplicates[u] = !0), s === "[object Object]")
      i && Object.keys(t.dump).length !== 0 ? (Hc(t, e, t.dump, a), f && (t.dump = "&ref_" + u + t.dump)) : (zc(t, e, t.dump), f && (t.dump = "&ref_" + u + " " + t.dump));
    else if (s === "[object Array]")
      i && t.dump.length !== 0 ? (t.noArrayIndent && !o && e > 0 ? tn(t, e - 1, t.dump, a) : tn(t, e, t.dump, a), f && (t.dump = "&ref_" + u + t.dump)) : (Wc(t, e, t.dump), f && (t.dump = "&ref_" + u + " " + t.dump));
    else if (s === "[object String]")
      t.tag !== "?" && Rc(t, t.dump, e, n, l);
    else {
      if (s === "[object Undefined]")
        return !1;
      if (t.skipInvalid) return !1;
      throw new Tt("unacceptable kind of an object to dump " + s);
    }
    t.tag !== null && t.tag !== "?" && (c = encodeURI(
      t.tag[0] === "!" ? t.tag.slice(1) : t.tag
    ).replace(/!/g, "%21"), t.tag[0] === "!" ? c = "!" + c : c.slice(0, 18) === "tag:yaml.org,2002:" ? c = "!!" + c.slice(18) : c = "!<" + c + ">", t.dump = c + " " + t.dump);
  }
  return !0;
}
p(jt, "writeNode");
function jc(t, e) {
  var r = [], i = [], a, n;
  for (Li(t, r, i), a = 0, n = i.length; a < n; a += 1)
    e.duplicates.push(r[i[a]]);
  e.usedDuplicates = new Array(n);
}
p(jc, "getDuplicateReferences");
function Li(t, e, r) {
  var i, a, n;
  if (t !== null && typeof t == "object")
    if (a = e.indexOf(t), a !== -1)
      r.indexOf(a) === -1 && r.push(a);
    else if (e.push(t), Array.isArray(t))
      for (a = 0, n = t.length; a < n; a += 1)
        Li(t[a], e, r);
    else
      for (i = Object.keys(t), a = 0, n = i.length; a < n; a += 1)
        Li(t[i[a]], e, r);
}
p(Li, "inspectNode");
function Qg(t, e) {
  e = e || {};
  var r = new Ac(e);
  r.noRefs || jc(t, r);
  var i = t;
  return r.replacer && (i = r.replacer.call({ "": i }, "", i)), jt(r, 0, i, !0, !0) ? r.dump + `
` : "";
}
p(Qg, "dump$1");
function Jg(t, e) {
  return function() {
    throw new Error("Function yaml." + t + " is removed in js-yaml 4. Use yaml." + e + " instead, which is now safe by default.");
  };
}
p(Jg, "renamed");
var t0 = Dl, e0 = $g.load;
/*! Bundled license information:

js-yaml/dist/js-yaml.mjs:
  (*! js-yaml 4.1.0 https://github.com/nodeca/js-yaml @license MIT *)
*/
var $t = {
  aggregation: 18,
  extension: 18,
  composition: 18,
  dependency: 6,
  lollipop: 13.5,
  arrow_point: 4
};
function yr(t, e) {
  if (t === void 0 || e === void 0)
    return { angle: 0, deltaX: 0, deltaY: 0 };
  t = st(t), e = st(e);
  const [r, i] = [t.x, t.y], [a, n] = [e.x, e.y], o = a - r, s = n - i;
  return { angle: Math.atan(s / o), deltaX: o, deltaY: s };
}
p(yr, "calculateDeltaAndAngle");
var st = /* @__PURE__ */ p((t) => Array.isArray(t) ? { x: t[0], y: t[1] } : t, "pointTransformer"), r0 = /* @__PURE__ */ p((t) => ({
  x: /* @__PURE__ */ p(function(e, r, i) {
    let a = 0;
    const n = st(i[0]).x < st(i[i.length - 1]).x ? "left" : "right";
    if (r === 0 && Object.hasOwn($t, t.arrowTypeStart)) {
      const { angle: d, deltaX: g } = yr(i[0], i[1]);
      a = $t[t.arrowTypeStart] * Math.cos(d) * (g >= 0 ? 1 : -1);
    } else if (r === i.length - 1 && Object.hasOwn($t, t.arrowTypeEnd)) {
      const { angle: d, deltaX: g } = yr(
        i[i.length - 1],
        i[i.length - 2]
      );
      a = $t[t.arrowTypeEnd] * Math.cos(d) * (g >= 0 ? 1 : -1);
    }
    const o = Math.abs(
      st(e).x - st(i[i.length - 1]).x
    ), s = Math.abs(
      st(e).y - st(i[i.length - 1]).y
    ), l = Math.abs(st(e).x - st(i[0]).x), c = Math.abs(st(e).y - st(i[0]).y), h = $t[t.arrowTypeStart], u = $t[t.arrowTypeEnd], f = 1;
    if (o < u && o > 0 && s < u) {
      let d = u + f - o;
      d *= n === "right" ? -1 : 1, a -= d;
    }
    if (l < h && l > 0 && c < h) {
      let d = h + f - l;
      d *= n === "right" ? -1 : 1, a += d;
    }
    return st(e).x + a;
  }, "x"),
  y: /* @__PURE__ */ p(function(e, r, i) {
    let a = 0;
    const n = st(i[0]).y < st(i[i.length - 1]).y ? "down" : "up";
    if (r === 0 && Object.hasOwn($t, t.arrowTypeStart)) {
      const { angle: d, deltaY: g } = yr(i[0], i[1]);
      a = $t[t.arrowTypeStart] * Math.abs(Math.sin(d)) * (g >= 0 ? 1 : -1);
    } else if (r === i.length - 1 && Object.hasOwn($t, t.arrowTypeEnd)) {
      const { angle: d, deltaY: g } = yr(
        i[i.length - 1],
        i[i.length - 2]
      );
      a = $t[t.arrowTypeEnd] * Math.abs(Math.sin(d)) * (g >= 0 ? 1 : -1);
    }
    const o = Math.abs(
      st(e).y - st(i[i.length - 1]).y
    ), s = Math.abs(
      st(e).x - st(i[i.length - 1]).x
    ), l = Math.abs(st(e).y - st(i[0]).y), c = Math.abs(st(e).x - st(i[0]).x), h = $t[t.arrowTypeStart], u = $t[t.arrowTypeEnd], f = 1;
    if (o < u && o > 0 && s < u) {
      let d = u + f - o;
      d *= n === "up" ? -1 : 1, a -= d;
    }
    if (l < h && l > 0 && c < h) {
      let d = h + f - l;
      d *= n === "up" ? -1 : 1, a += d;
    }
    return st(e).y + a;
  }, "y")
}), "getLineFunctionsWithOffset"), Yn = /* @__PURE__ */ p(({
  flowchart: t
}) => {
  const e = t?.subGraphTitleMargin?.top ?? 0, r = t?.subGraphTitleMargin?.bottom ?? 0, i = e + r;
  return {
    subGraphTitleTopMargin: e,
    subGraphTitleBottomMargin: r,
    subGraphTitleTotalMargin: i
  };
}, "getSubGraphTitleMargins");
const i0 = Object.freeze(
  {
    left: 0,
    top: 0,
    width: 16,
    height: 16
  }
), Mi = Object.freeze({
  rotate: 0,
  vFlip: !1,
  hFlip: !1
}), Yc = Object.freeze({
  ...i0,
  ...Mi
}), a0 = Object.freeze({
  ...Yc,
  body: "",
  hidden: !1
}), n0 = Object.freeze({
  width: null,
  height: null
}), s0 = Object.freeze({
  // Dimensions
  ...n0,
  // Transformations
  ...Mi
}), o0 = (t, e, r, i = "") => {
  const a = t.split(":");
  if (t.slice(0, 1) === "@") {
    if (a.length < 2 || a.length > 3)
      return null;
    i = a.shift().slice(1);
  }
  if (a.length > 3 || !a.length)
    return null;
  if (a.length > 1) {
    const s = a.pop(), l = a.pop(), c = {
      // Allow provider without '@': "provider:prefix:name"
      provider: a.length > 0 ? a[0] : i,
      prefix: l,
      name: s
    };
    return wa(c) ? c : null;
  }
  const n = a[0], o = n.split("-");
  if (o.length > 1) {
    const s = {
      provider: i,
      prefix: o.shift(),
      name: o.join("-")
    };
    return wa(s) ? s : null;
  }
  if (r && i === "") {
    const s = {
      provider: i,
      prefix: "",
      name: n
    };
    return wa(s, r) ? s : null;
  }
  return null;
}, wa = (t, e) => t ? !!// Check prefix: cannot be empty, unless allowSimpleName is enabled
// Check name: cannot be empty
((e && t.prefix === "" || t.prefix) && t.name) : !1;
function l0(t, e) {
  const r = {};
  !t.hFlip != !e.hFlip && (r.hFlip = !0), !t.vFlip != !e.vFlip && (r.vFlip = !0);
  const i = ((t.rotate || 0) + (e.rotate || 0)) % 4;
  return i && (r.rotate = i), r;
}
function As(t, e) {
  const r = l0(t, e);
  for (const i in a0)
    i in Mi ? i in t && !(i in r) && (r[i] = Mi[i]) : i in e ? r[i] = e[i] : i in t && (r[i] = t[i]);
  return r;
}
function c0(t, e) {
  const r = t.icons, i = t.aliases || /* @__PURE__ */ Object.create(null), a = /* @__PURE__ */ Object.create(null);
  function n(o) {
    if (r[o])
      return a[o] = [];
    if (!(o in a)) {
      a[o] = null;
      const s = i[o] && i[o].parent, l = s && n(s);
      l && (a[o] = [s].concat(l));
    }
    return a[o];
  }
  return (e || Object.keys(r).concat(Object.keys(i))).forEach(n), a;
}
function Fs(t, e, r) {
  const i = t.icons, a = t.aliases || /* @__PURE__ */ Object.create(null);
  let n = {};
  function o(s) {
    n = As(
      i[s] || a[s],
      n
    );
  }
  return o(e), r.forEach(o), As(t, n);
}
function h0(t, e) {
  if (t.icons[e])
    return Fs(t, e, []);
  const r = c0(t, [e])[e];
  return r ? Fs(t, e, r) : null;
}
const u0 = /(-?[0-9.]*[0-9]+[0-9.]*)/g, f0 = /^-?[0-9.]*[0-9]+[0-9.]*$/g;
function $s(t, e, r) {
  if (e === 1)
    return t;
  if (r = r || 100, typeof t == "number")
    return Math.ceil(t * e * r) / r;
  if (typeof t != "string")
    return t;
  const i = t.split(u0);
  if (i === null || !i.length)
    return t;
  const a = [];
  let n = i.shift(), o = f0.test(n);
  for (; ; ) {
    if (o) {
      const s = parseFloat(n);
      isNaN(s) ? a.push(n) : a.push(Math.ceil(s * e * r) / r);
    } else
      a.push(n);
    if (n = i.shift(), n === void 0)
      return a.join("");
    o = !o;
  }
}
function d0(t, e = "defs") {
  let r = "";
  const i = t.indexOf("<" + e);
  for (; i >= 0; ) {
    const a = t.indexOf(">", i), n = t.indexOf("</" + e);
    if (a === -1 || n === -1)
      break;
    const o = t.indexOf(">", n);
    if (o === -1)
      break;
    r += t.slice(a + 1, n).trim(), t = t.slice(0, i).trim() + t.slice(o + 1);
  }
  return {
    defs: r,
    content: t
  };
}
function p0(t, e) {
  return t ? "<defs>" + t + "</defs>" + e : e;
}
function g0(t, e, r) {
  const i = d0(t);
  return p0(i.defs, e + i.content + r);
}
const m0 = (t) => t === "unset" || t === "undefined" || t === "none";
function y0(t, e) {
  const r = {
    ...Yc,
    ...t
  }, i = {
    ...s0,
    ...e
  }, a = {
    left: r.left,
    top: r.top,
    width: r.width,
    height: r.height
  };
  let n = r.body;
  [r, i].forEach((m) => {
    const y = [], x = m.hFlip, b = m.vFlip;
    let C = m.rotate;
    x ? b ? C += 2 : (y.push(
      "translate(" + (a.width + a.left).toString() + " " + (0 - a.top).toString() + ")"
    ), y.push("scale(-1 1)"), a.top = a.left = 0) : b && (y.push(
      "translate(" + (0 - a.left).toString() + " " + (a.height + a.top).toString() + ")"
    ), y.push("scale(1 -1)"), a.top = a.left = 0);
    let w;
    switch (C < 0 && (C -= Math.floor(C / 4) * 4), C = C % 4, C) {
      case 1:
        w = a.height / 2 + a.top, y.unshift(
          "rotate(90 " + w.toString() + " " + w.toString() + ")"
        );
        break;
      case 2:
        y.unshift(
          "rotate(180 " + (a.width / 2 + a.left).toString() + " " + (a.height / 2 + a.top).toString() + ")"
        );
        break;
      case 3:
        w = a.width / 2 + a.left, y.unshift(
          "rotate(-90 " + w.toString() + " " + w.toString() + ")"
        );
        break;
    }
    C % 2 === 1 && (a.left !== a.top && (w = a.left, a.left = a.top, a.top = w), a.width !== a.height && (w = a.width, a.width = a.height, a.height = w)), y.length && (n = g0(
      n,
      '<g transform="' + y.join(" ") + '">',
      "</g>"
    ));
  });
  const o = i.width, s = i.height, l = a.width, c = a.height;
  let h, u;
  o === null ? (u = s === null ? "1em" : s === "auto" ? c : s, h = $s(u, l / c)) : (h = o === "auto" ? l : o, u = s === null ? $s(h, c / l) : s === "auto" ? c : s);
  const f = {}, d = (m, y) => {
    m0(y) || (f[m] = y.toString());
  };
  d("width", h), d("height", u);
  const g = [a.left, a.top, l, c];
  return f.viewBox = g.join(" "), {
    attributes: f,
    viewBox: g,
    body: n
  };
}
const x0 = /\sid="(\S+)"/g, b0 = "IconifyId" + Date.now().toString(16) + (Math.random() * 16777216 | 0).toString(16);
let C0 = 0;
function _0(t, e = b0) {
  const r = [];
  let i;
  for (; i = x0.exec(t); )
    r.push(i[1]);
  if (!r.length)
    return t;
  const a = "suffix" + (Math.random() * 16777216 | Date.now()).toString(16);
  return r.forEach((n) => {
    const o = typeof e == "function" ? e(n) : e + (C0++).toString(), s = n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    t = t.replace(
      // Allowed characters before id: [#;"]
      // Allowed characters after id: [)"], .[a-z]
      new RegExp('([#;"])(' + s + ')([")]|\\.[a-z])', "g"),
      "$1" + o + a + "$3"
    );
  }), t = t.replace(new RegExp(a, "g"), ""), t;
}
function v0(t, e) {
  let r = t.indexOf("xlink:") === -1 ? "" : ' xmlns:xlink="http://www.w3.org/1999/xlink"';
  for (const i in e)
    r += " " + i + '="' + e[i] + '"';
  return '<svg xmlns="http://www.w3.org/2000/svg"' + r + ">" + t + "</svg>";
}
var w0 = {
  body: '<g><rect width="80" height="80" style="fill: #087ebf; stroke-width: 0px;"/><text transform="translate(21.16 64.67)" style="fill: #fff; font-family: ArialMT, Arial; font-size: 67.75px;"><tspan x="0" y="0">?</tspan></text></g>',
  height: 80,
  width: 80
}, rn = /* @__PURE__ */ new Map(), Gc = /* @__PURE__ */ new Map(), k0 = /* @__PURE__ */ p((t) => {
  for (const e of t) {
    if (!e.name)
      throw new Error(
        'Invalid icon loader. Must have a "name" property with non-empty string value.'
      );
    if (E.debug("Registering icon pack:", e.name), "loader" in e)
      Gc.set(e.name, e.loader);
    else if ("icons" in e)
      rn.set(e.name, e.icons);
    else
      throw E.error("Invalid icon loader:", e), new Error('Invalid icon loader. Must have either "icons" or "loader" property.');
  }
}, "registerIconPacks"), S0 = /* @__PURE__ */ p(async (t, e) => {
  const r = o0(t, !0, e !== void 0);
  if (!r)
    throw new Error(`Invalid icon name: ${t}`);
  const i = r.prefix || e;
  if (!i)
    throw new Error(`Icon name must contain a prefix: ${t}`);
  let a = rn.get(i);
  if (!a) {
    const o = Gc.get(i);
    if (!o)
      throw new Error(`Icon set not found: ${r.prefix}`);
    try {
      a = { ...await o(), prefix: i }, rn.set(i, a);
    } catch (s) {
      throw E.error(s), new Error(`Failed to load icon set: ${r.prefix}`);
    }
  }
  const n = h0(a, r.name);
  if (!n)
    throw new Error(`Icon not found: ${t}`);
  return n;
}, "getRegisteredIconData"), ia = /* @__PURE__ */ p(async (t, e) => {
  let r;
  try {
    r = await S0(t, e?.fallbackPrefix);
  } catch (n) {
    E.error(n), r = w0;
  }
  const i = y0(r, e);
  return v0(_0(i.body), i.attributes);
}, "getIconSVG"), Zr = {}, ht = {}, Es;
function T0() {
  return Es || (Es = 1, Object.defineProperty(ht, "__esModule", { value: !0 }), ht.BLANK_URL = ht.relativeFirstCharacters = ht.whitespaceEscapeCharsRegex = ht.urlSchemeRegex = ht.ctrlCharactersRegex = ht.htmlCtrlEntityRegex = ht.htmlEntitiesRegex = ht.invalidProtocolRegex = void 0, ht.invalidProtocolRegex = /^([^\w]*)(javascript|data|vbscript)/im, ht.htmlEntitiesRegex = /&#(\w+)(^\w|;)?/g, ht.htmlCtrlEntityRegex = /&(newline|tab);/gi, ht.ctrlCharactersRegex = /[\u0000-\u001F\u007F-\u009F\u2000-\u200D\uFEFF]/gim, ht.urlSchemeRegex = /^.+(:|&colon;)/gim, ht.whitespaceEscapeCharsRegex = /(\\|%5[cC])((%(6[eE]|72|74))|[nrt])/g, ht.relativeFirstCharacters = [".", "/"], ht.BLANK_URL = "about:blank"), ht;
}
var Os;
function B0() {
  if (Os) return Zr;
  Os = 1, Object.defineProperty(Zr, "__esModule", { value: !0 }), Zr.sanitizeUrl = n;
  var t = T0();
  function e(o) {
    return t.relativeFirstCharacters.indexOf(o[0]) > -1;
  }
  function r(o) {
    var s = o.replace(t.ctrlCharactersRegex, "");
    return s.replace(t.htmlEntitiesRegex, function(l, c) {
      return String.fromCharCode(c);
    });
  }
  function i(o) {
    return URL.canParse(o);
  }
  function a(o) {
    try {
      return decodeURIComponent(o);
    } catch {
      return o;
    }
  }
  function n(o) {
    if (!o)
      return t.BLANK_URL;
    var s, l = a(o.trim());
    do
      l = r(l).replace(t.htmlCtrlEntityRegex, "").replace(t.ctrlCharactersRegex, "").replace(t.whitespaceEscapeCharsRegex, "").trim(), l = a(l), s = l.match(t.ctrlCharactersRegex) || l.match(t.htmlEntitiesRegex) || l.match(t.htmlCtrlEntityRegex) || l.match(t.whitespaceEscapeCharsRegex);
    while (s && s.length > 0);
    var c = l;
    if (!c)
      return t.BLANK_URL;
    if (e(c))
      return c;
    var h = c.trimStart(), u = h.match(t.urlSchemeRegex);
    if (!u)
      return c;
    var f = u[0].toLowerCase().trim();
    if (t.invalidProtocolRegex.test(f))
      return t.BLANK_URL;
    var d = h.replace(/\\/g, "/");
    if (f === "mailto:" || f.includes("://"))
      return d;
    if (f === "http:" || f === "https:") {
      if (!i(d))
        return t.BLANK_URL;
      var g = new URL(d);
      return g.protocol = g.protocol.toLowerCase(), g.hostname = g.hostname.toLowerCase(), g.toString();
    }
    return d;
  }
  return Zr;
}
var L0 = B0(), M0 = { value: () => {
} };
function Uc() {
  for (var t = 0, e = arguments.length, r = {}, i; t < e; ++t) {
    if (!(i = arguments[t] + "") || i in r || /[\s.]/.test(i)) throw new Error("illegal type: " + i);
    r[i] = [];
  }
  return new ui(r);
}
function ui(t) {
  this._ = t;
}
function A0(t, e) {
  return t.trim().split(/^|\s+/).map(function(r) {
    var i = "", a = r.indexOf(".");
    if (a >= 0 && (i = r.slice(a + 1), r = r.slice(0, a)), r && !e.hasOwnProperty(r)) throw new Error("unknown type: " + r);
    return { type: r, name: i };
  });
}
ui.prototype = Uc.prototype = {
  constructor: ui,
  on: function(t, e) {
    var r = this._, i = A0(t + "", r), a, n = -1, o = i.length;
    if (arguments.length < 2) {
      for (; ++n < o; ) if ((a = (t = i[n]).type) && (a = F0(r[a], t.name))) return a;
      return;
    }
    if (e != null && typeof e != "function") throw new Error("invalid callback: " + e);
    for (; ++n < o; )
      if (a = (t = i[n]).type) r[a] = Ds(r[a], t.name, e);
      else if (e == null) for (a in r) r[a] = Ds(r[a], t.name, null);
    return this;
  },
  copy: function() {
    var t = {}, e = this._;
    for (var r in e) t[r] = e[r].slice();
    return new ui(t);
  },
  call: function(t, e) {
    if ((a = arguments.length - 2) > 0) for (var r = new Array(a), i = 0, a, n; i < a; ++i) r[i] = arguments[i + 2];
    if (!this._.hasOwnProperty(t)) throw new Error("unknown type: " + t);
    for (n = this._[t], i = 0, a = n.length; i < a; ++i) n[i].value.apply(e, r);
  },
  apply: function(t, e, r) {
    if (!this._.hasOwnProperty(t)) throw new Error("unknown type: " + t);
    for (var i = this._[t], a = 0, n = i.length; a < n; ++a) i[a].value.apply(e, r);
  }
};
function F0(t, e) {
  for (var r = 0, i = t.length, a; r < i; ++r)
    if ((a = t[r]).name === e)
      return a.value;
}
function Ds(t, e, r) {
  for (var i = 0, a = t.length; i < a; ++i)
    if (t[i].name === e) {
      t[i] = M0, t = t.slice(0, i).concat(t.slice(i + 1));
      break;
    }
  return r != null && t.push({ name: e, value: r }), t;
}
var an = "http://www.w3.org/1999/xhtml";
const Ps = {
  svg: "http://www.w3.org/2000/svg",
  xhtml: an,
  xlink: "http://www.w3.org/1999/xlink",
  xml: "http://www.w3.org/XML/1998/namespace",
  xmlns: "http://www.w3.org/2000/xmlns/"
};
function aa(t) {
  var e = t += "", r = e.indexOf(":");
  return r >= 0 && (e = t.slice(0, r)) !== "xmlns" && (t = t.slice(r + 1)), Ps.hasOwnProperty(e) ? { space: Ps[e], local: t } : t;
}
function $0(t) {
  return function() {
    var e = this.ownerDocument, r = this.namespaceURI;
    return r === an && e.documentElement.namespaceURI === an ? e.createElement(t) : e.createElementNS(r, t);
  };
}
function E0(t) {
  return function() {
    return this.ownerDocument.createElementNS(t.space, t.local);
  };
}
function Xc(t) {
  var e = aa(t);
  return (e.local ? E0 : $0)(e);
}
function O0() {
}
function Gn(t) {
  return t == null ? O0 : function() {
    return this.querySelector(t);
  };
}
function D0(t) {
  typeof t != "function" && (t = Gn(t));
  for (var e = this._groups, r = e.length, i = new Array(r), a = 0; a < r; ++a)
    for (var n = e[a], o = n.length, s = i[a] = new Array(o), l, c, h = 0; h < o; ++h)
      (l = n[h]) && (c = t.call(l, l.__data__, h, n)) && ("__data__" in l && (c.__data__ = l.__data__), s[h] = c);
  return new At(i, this._parents);
}
function P0(t) {
  return t == null ? [] : Array.isArray(t) ? t : Array.from(t);
}
function I0() {
  return [];
}
function Vc(t) {
  return t == null ? I0 : function() {
    return this.querySelectorAll(t);
  };
}
function R0(t) {
  return function() {
    return P0(t.apply(this, arguments));
  };
}
function N0(t) {
  typeof t == "function" ? t = R0(t) : t = Vc(t);
  for (var e = this._groups, r = e.length, i = [], a = [], n = 0; n < r; ++n)
    for (var o = e[n], s = o.length, l, c = 0; c < s; ++c)
      (l = o[c]) && (i.push(t.call(l, l.__data__, c, o)), a.push(l));
  return new At(i, a);
}
function Kc(t) {
  return function() {
    return this.matches(t);
  };
}
function Zc(t) {
  return function(e) {
    return e.matches(t);
  };
}
var q0 = Array.prototype.find;
function W0(t) {
  return function() {
    return q0.call(this.children, t);
  };
}
function z0() {
  return this.firstElementChild;
}
function H0(t) {
  return this.select(t == null ? z0 : W0(typeof t == "function" ? t : Zc(t)));
}
var j0 = Array.prototype.filter;
function Y0() {
  return Array.from(this.children);
}
function G0(t) {
  return function() {
    return j0.call(this.children, t);
  };
}
function U0(t) {
  return this.selectAll(t == null ? Y0 : G0(typeof t == "function" ? t : Zc(t)));
}
function X0(t) {
  typeof t != "function" && (t = Kc(t));
  for (var e = this._groups, r = e.length, i = new Array(r), a = 0; a < r; ++a)
    for (var n = e[a], o = n.length, s = i[a] = [], l, c = 0; c < o; ++c)
      (l = n[c]) && t.call(l, l.__data__, c, n) && s.push(l);
  return new At(i, this._parents);
}
function Qc(t) {
  return new Array(t.length);
}
function V0() {
  return new At(this._enter || this._groups.map(Qc), this._parents);
}
function Ai(t, e) {
  this.ownerDocument = t.ownerDocument, this.namespaceURI = t.namespaceURI, this._next = null, this._parent = t, this.__data__ = e;
}
Ai.prototype = {
  constructor: Ai,
  appendChild: function(t) {
    return this._parent.insertBefore(t, this._next);
  },
  insertBefore: function(t, e) {
    return this._parent.insertBefore(t, e);
  },
  querySelector: function(t) {
    return this._parent.querySelector(t);
  },
  querySelectorAll: function(t) {
    return this._parent.querySelectorAll(t);
  }
};
function K0(t) {
  return function() {
    return t;
  };
}
function Z0(t, e, r, i, a, n) {
  for (var o = 0, s, l = e.length, c = n.length; o < c; ++o)
    (s = e[o]) ? (s.__data__ = n[o], i[o] = s) : r[o] = new Ai(t, n[o]);
  for (; o < l; ++o)
    (s = e[o]) && (a[o] = s);
}
function Q0(t, e, r, i, a, n, o) {
  var s, l, c = /* @__PURE__ */ new Map(), h = e.length, u = n.length, f = new Array(h), d;
  for (s = 0; s < h; ++s)
    (l = e[s]) && (f[s] = d = o.call(l, l.__data__, s, e) + "", c.has(d) ? a[s] = l : c.set(d, l));
  for (s = 0; s < u; ++s)
    d = o.call(t, n[s], s, n) + "", (l = c.get(d)) ? (i[s] = l, l.__data__ = n[s], c.delete(d)) : r[s] = new Ai(t, n[s]);
  for (s = 0; s < h; ++s)
    (l = e[s]) && c.get(f[s]) === l && (a[s] = l);
}
function J0(t) {
  return t.__data__;
}
function tm(t, e) {
  if (!arguments.length) return Array.from(this, J0);
  var r = e ? Q0 : Z0, i = this._parents, a = this._groups;
  typeof t != "function" && (t = K0(t));
  for (var n = a.length, o = new Array(n), s = new Array(n), l = new Array(n), c = 0; c < n; ++c) {
    var h = i[c], u = a[c], f = u.length, d = em(t.call(h, h && h.__data__, c, i)), g = d.length, m = s[c] = new Array(g), y = o[c] = new Array(g), x = l[c] = new Array(f);
    r(h, u, m, y, x, d, e);
    for (var b = 0, C = 0, w, v; b < g; ++b)
      if (w = m[b]) {
        for (b >= C && (C = b + 1); !(v = y[C]) && ++C < g; ) ;
        w._next = v || null;
      }
  }
  return o = new At(o, i), o._enter = s, o._exit = l, o;
}
function em(t) {
  return typeof t == "object" && "length" in t ? t : Array.from(t);
}
function rm() {
  return new At(this._exit || this._groups.map(Qc), this._parents);
}
function im(t, e, r) {
  var i = this.enter(), a = this, n = this.exit();
  return typeof t == "function" ? (i = t(i), i && (i = i.selection())) : i = i.append(t + ""), e != null && (a = e(a), a && (a = a.selection())), r == null ? n.remove() : r(n), i && a ? i.merge(a).order() : a;
}
function am(t) {
  for (var e = t.selection ? t.selection() : t, r = this._groups, i = e._groups, a = r.length, n = i.length, o = Math.min(a, n), s = new Array(a), l = 0; l < o; ++l)
    for (var c = r[l], h = i[l], u = c.length, f = s[l] = new Array(u), d, g = 0; g < u; ++g)
      (d = c[g] || h[g]) && (f[g] = d);
  for (; l < a; ++l)
    s[l] = r[l];
  return new At(s, this._parents);
}
function nm() {
  for (var t = this._groups, e = -1, r = t.length; ++e < r; )
    for (var i = t[e], a = i.length - 1, n = i[a], o; --a >= 0; )
      (o = i[a]) && (n && o.compareDocumentPosition(n) ^ 4 && n.parentNode.insertBefore(o, n), n = o);
  return this;
}
function sm(t) {
  t || (t = om);
  function e(u, f) {
    return u && f ? t(u.__data__, f.__data__) : !u - !f;
  }
  for (var r = this._groups, i = r.length, a = new Array(i), n = 0; n < i; ++n) {
    for (var o = r[n], s = o.length, l = a[n] = new Array(s), c, h = 0; h < s; ++h)
      (c = o[h]) && (l[h] = c);
    l.sort(e);
  }
  return new At(a, this._parents).order();
}
function om(t, e) {
  return t < e ? -1 : t > e ? 1 : t >= e ? 0 : NaN;
}
function lm() {
  var t = arguments[0];
  return arguments[0] = this, t.apply(null, arguments), this;
}
function cm() {
  return Array.from(this);
}
function hm() {
  for (var t = this._groups, e = 0, r = t.length; e < r; ++e)
    for (var i = t[e], a = 0, n = i.length; a < n; ++a) {
      var o = i[a];
      if (o) return o;
    }
  return null;
}
function um() {
  let t = 0;
  for (const e of this) ++t;
  return t;
}
function fm() {
  return !this.node();
}
function dm(t) {
  for (var e = this._groups, r = 0, i = e.length; r < i; ++r)
    for (var a = e[r], n = 0, o = a.length, s; n < o; ++n)
      (s = a[n]) && t.call(s, s.__data__, n, a);
  return this;
}
function pm(t) {
  return function() {
    this.removeAttribute(t);
  };
}
function gm(t) {
  return function() {
    this.removeAttributeNS(t.space, t.local);
  };
}
function mm(t, e) {
  return function() {
    this.setAttribute(t, e);
  };
}
function ym(t, e) {
  return function() {
    this.setAttributeNS(t.space, t.local, e);
  };
}
function xm(t, e) {
  return function() {
    var r = e.apply(this, arguments);
    r == null ? this.removeAttribute(t) : this.setAttribute(t, r);
  };
}
function bm(t, e) {
  return function() {
    var r = e.apply(this, arguments);
    r == null ? this.removeAttributeNS(t.space, t.local) : this.setAttributeNS(t.space, t.local, r);
  };
}
function Cm(t, e) {
  var r = aa(t);
  if (arguments.length < 2) {
    var i = this.node();
    return r.local ? i.getAttributeNS(r.space, r.local) : i.getAttribute(r);
  }
  return this.each((e == null ? r.local ? gm : pm : typeof e == "function" ? r.local ? bm : xm : r.local ? ym : mm)(r, e));
}
function Jc(t) {
  return t.ownerDocument && t.ownerDocument.defaultView || t.document && t || t.defaultView;
}
function _m(t) {
  return function() {
    this.style.removeProperty(t);
  };
}
function vm(t, e, r) {
  return function() {
    this.style.setProperty(t, e, r);
  };
}
function wm(t, e, r) {
  return function() {
    var i = e.apply(this, arguments);
    i == null ? this.style.removeProperty(t) : this.style.setProperty(t, i, r);
  };
}
function km(t, e, r) {
  return arguments.length > 1 ? this.each((e == null ? _m : typeof e == "function" ? wm : vm)(t, e, r ?? "")) : Je(this.node(), t);
}
function Je(t, e) {
  return t.style.getPropertyValue(e) || Jc(t).getComputedStyle(t, null).getPropertyValue(e);
}
function Sm(t) {
  return function() {
    delete this[t];
  };
}
function Tm(t, e) {
  return function() {
    this[t] = e;
  };
}
function Bm(t, e) {
  return function() {
    var r = e.apply(this, arguments);
    r == null ? delete this[t] : this[t] = r;
  };
}
function Lm(t, e) {
  return arguments.length > 1 ? this.each((e == null ? Sm : typeof e == "function" ? Bm : Tm)(t, e)) : this.node()[t];
}
function th(t) {
  return t.trim().split(/^|\s+/);
}
function Un(t) {
  return t.classList || new eh(t);
}
function eh(t) {
  this._node = t, this._names = th(t.getAttribute("class") || "");
}
eh.prototype = {
  add: function(t) {
    var e = this._names.indexOf(t);
    e < 0 && (this._names.push(t), this._node.setAttribute("class", this._names.join(" ")));
  },
  remove: function(t) {
    var e = this._names.indexOf(t);
    e >= 0 && (this._names.splice(e, 1), this._node.setAttribute("class", this._names.join(" ")));
  },
  contains: function(t) {
    return this._names.indexOf(t) >= 0;
  }
};
function rh(t, e) {
  for (var r = Un(t), i = -1, a = e.length; ++i < a; ) r.add(e[i]);
}
function ih(t, e) {
  for (var r = Un(t), i = -1, a = e.length; ++i < a; ) r.remove(e[i]);
}
function Mm(t) {
  return function() {
    rh(this, t);
  };
}
function Am(t) {
  return function() {
    ih(this, t);
  };
}
function Fm(t, e) {
  return function() {
    (e.apply(this, arguments) ? rh : ih)(this, t);
  };
}
function $m(t, e) {
  var r = th(t + "");
  if (arguments.length < 2) {
    for (var i = Un(this.node()), a = -1, n = r.length; ++a < n; ) if (!i.contains(r[a])) return !1;
    return !0;
  }
  return this.each((typeof e == "function" ? Fm : e ? Mm : Am)(r, e));
}
function Em() {
  this.textContent = "";
}
function Om(t) {
  return function() {
    this.textContent = t;
  };
}
function Dm(t) {
  return function() {
    var e = t.apply(this, arguments);
    this.textContent = e ?? "";
  };
}
function Pm(t) {
  return arguments.length ? this.each(t == null ? Em : (typeof t == "function" ? Dm : Om)(t)) : this.node().textContent;
}
function Im() {
  this.innerHTML = "";
}
function Rm(t) {
  return function() {
    this.innerHTML = t;
  };
}
function Nm(t) {
  return function() {
    var e = t.apply(this, arguments);
    this.innerHTML = e ?? "";
  };
}
function qm(t) {
  return arguments.length ? this.each(t == null ? Im : (typeof t == "function" ? Nm : Rm)(t)) : this.node().innerHTML;
}
function Wm() {
  this.nextSibling && this.parentNode.appendChild(this);
}
function zm() {
  return this.each(Wm);
}
function Hm() {
  this.previousSibling && this.parentNode.insertBefore(this, this.parentNode.firstChild);
}
function jm() {
  return this.each(Hm);
}
function Ym(t) {
  var e = typeof t == "function" ? t : Xc(t);
  return this.select(function() {
    return this.appendChild(e.apply(this, arguments));
  });
}
function Gm() {
  return null;
}
function Um(t, e) {
  var r = typeof t == "function" ? t : Xc(t), i = e == null ? Gm : typeof e == "function" ? e : Gn(e);
  return this.select(function() {
    return this.insertBefore(r.apply(this, arguments), i.apply(this, arguments) || null);
  });
}
function Xm() {
  var t = this.parentNode;
  t && t.removeChild(this);
}
function Vm() {
  return this.each(Xm);
}
function Km() {
  var t = this.cloneNode(!1), e = this.parentNode;
  return e ? e.insertBefore(t, this.nextSibling) : t;
}
function Zm() {
  var t = this.cloneNode(!0), e = this.parentNode;
  return e ? e.insertBefore(t, this.nextSibling) : t;
}
function Qm(t) {
  return this.select(t ? Zm : Km);
}
function Jm(t) {
  return arguments.length ? this.property("__data__", t) : this.node().__data__;
}
function ty(t) {
  return function(e) {
    t.call(this, e, this.__data__);
  };
}
function ey(t) {
  return t.trim().split(/^|\s+/).map(function(e) {
    var r = "", i = e.indexOf(".");
    return i >= 0 && (r = e.slice(i + 1), e = e.slice(0, i)), { type: e, name: r };
  });
}
function ry(t) {
  return function() {
    var e = this.__on;
    if (e) {
      for (var r = 0, i = -1, a = e.length, n; r < a; ++r)
        n = e[r], (!t.type || n.type === t.type) && n.name === t.name ? this.removeEventListener(n.type, n.listener, n.options) : e[++i] = n;
      ++i ? e.length = i : delete this.__on;
    }
  };
}
function iy(t, e, r) {
  return function() {
    var i = this.__on, a, n = ty(e);
    if (i) {
      for (var o = 0, s = i.length; o < s; ++o)
        if ((a = i[o]).type === t.type && a.name === t.name) {
          this.removeEventListener(a.type, a.listener, a.options), this.addEventListener(a.type, a.listener = n, a.options = r), a.value = e;
          return;
        }
    }
    this.addEventListener(t.type, n, r), a = { type: t.type, name: t.name, value: e, listener: n, options: r }, i ? i.push(a) : this.__on = [a];
  };
}
function ay(t, e, r) {
  var i = ey(t + ""), a, n = i.length, o;
  if (arguments.length < 2) {
    var s = this.node().__on;
    if (s) {
      for (var l = 0, c = s.length, h; l < c; ++l)
        for (a = 0, h = s[l]; a < n; ++a)
          if ((o = i[a]).type === h.type && o.name === h.name)
            return h.value;
    }
    return;
  }
  for (s = e ? iy : ry, a = 0; a < n; ++a) this.each(s(i[a], e, r));
  return this;
}
function ah(t, e, r) {
  var i = Jc(t), a = i.CustomEvent;
  typeof a == "function" ? a = new a(e, r) : (a = i.document.createEvent("Event"), r ? (a.initEvent(e, r.bubbles, r.cancelable), a.detail = r.detail) : a.initEvent(e, !1, !1)), t.dispatchEvent(a);
}
function ny(t, e) {
  return function() {
    return ah(this, t, e);
  };
}
function sy(t, e) {
  return function() {
    return ah(this, t, e.apply(this, arguments));
  };
}
function oy(t, e) {
  return this.each((typeof e == "function" ? sy : ny)(t, e));
}
function* ly() {
  for (var t = this._groups, e = 0, r = t.length; e < r; ++e)
    for (var i = t[e], a = 0, n = i.length, o; a < n; ++a)
      (o = i[a]) && (yield o);
}
var nh = [null];
function At(t, e) {
  this._groups = t, this._parents = e;
}
function jr() {
  return new At([[document.documentElement]], nh);
}
function cy() {
  return this;
}
At.prototype = jr.prototype = {
  constructor: At,
  select: D0,
  selectAll: N0,
  selectChild: H0,
  selectChildren: U0,
  filter: X0,
  data: tm,
  enter: V0,
  exit: rm,
  join: im,
  merge: am,
  selection: cy,
  order: nm,
  sort: sm,
  call: lm,
  nodes: cm,
  node: hm,
  size: um,
  empty: fm,
  each: dm,
  attr: Cm,
  style: km,
  property: Lm,
  classed: $m,
  text: Pm,
  html: qm,
  raise: zm,
  lower: jm,
  append: Ym,
  insert: Um,
  remove: Vm,
  clone: Qm,
  datum: Jm,
  on: ay,
  dispatch: oy,
  [Symbol.iterator]: ly
};
function et(t) {
  return typeof t == "string" ? new At([[document.querySelector(t)]], [document.documentElement]) : new At([[t]], nh);
}
function Xn(t, e, r) {
  t.prototype = e.prototype = r, r.constructor = t;
}
function sh(t, e) {
  var r = Object.create(t.prototype);
  for (var i in e) r[i] = e[i];
  return r;
}
function Yr() {
}
var Er = 0.7, Fi = 1 / Er, je = "\\s*([+-]?\\d+)\\s*", Or = "\\s*([+-]?(?:\\d*\\.)?\\d+(?:[eE][+-]?\\d+)?)\\s*", zt = "\\s*([+-]?(?:\\d*\\.)?\\d+(?:[eE][+-]?\\d+)?)%\\s*", hy = /^#([0-9a-f]{3,8})$/, uy = new RegExp(`^rgb\\(${je},${je},${je}\\)$`), fy = new RegExp(`^rgb\\(${zt},${zt},${zt}\\)$`), dy = new RegExp(`^rgba\\(${je},${je},${je},${Or}\\)$`), py = new RegExp(`^rgba\\(${zt},${zt},${zt},${Or}\\)$`), gy = new RegExp(`^hsl\\(${Or},${zt},${zt}\\)$`), my = new RegExp(`^hsla\\(${Or},${zt},${zt},${Or}\\)$`), Is = {
  aliceblue: 15792383,
  antiquewhite: 16444375,
  aqua: 65535,
  aquamarine: 8388564,
  azure: 15794175,
  beige: 16119260,
  bisque: 16770244,
  black: 0,
  blanchedalmond: 16772045,
  blue: 255,
  blueviolet: 9055202,
  brown: 10824234,
  burlywood: 14596231,
  cadetblue: 6266528,
  chartreuse: 8388352,
  chocolate: 13789470,
  coral: 16744272,
  cornflowerblue: 6591981,
  cornsilk: 16775388,
  crimson: 14423100,
  cyan: 65535,
  darkblue: 139,
  darkcyan: 35723,
  darkgoldenrod: 12092939,
  darkgray: 11119017,
  darkgreen: 25600,
  darkgrey: 11119017,
  darkkhaki: 12433259,
  darkmagenta: 9109643,
  darkolivegreen: 5597999,
  darkorange: 16747520,
  darkorchid: 10040012,
  darkred: 9109504,
  darksalmon: 15308410,
  darkseagreen: 9419919,
  darkslateblue: 4734347,
  darkslategray: 3100495,
  darkslategrey: 3100495,
  darkturquoise: 52945,
  darkviolet: 9699539,
  deeppink: 16716947,
  deepskyblue: 49151,
  dimgray: 6908265,
  dimgrey: 6908265,
  dodgerblue: 2003199,
  firebrick: 11674146,
  floralwhite: 16775920,
  forestgreen: 2263842,
  fuchsia: 16711935,
  gainsboro: 14474460,
  ghostwhite: 16316671,
  gold: 16766720,
  goldenrod: 14329120,
  gray: 8421504,
  green: 32768,
  greenyellow: 11403055,
  grey: 8421504,
  honeydew: 15794160,
  hotpink: 16738740,
  indianred: 13458524,
  indigo: 4915330,
  ivory: 16777200,
  khaki: 15787660,
  lavender: 15132410,
  lavenderblush: 16773365,
  lawngreen: 8190976,
  lemonchiffon: 16775885,
  lightblue: 11393254,
  lightcoral: 15761536,
  lightcyan: 14745599,
  lightgoldenrodyellow: 16448210,
  lightgray: 13882323,
  lightgreen: 9498256,
  lightgrey: 13882323,
  lightpink: 16758465,
  lightsalmon: 16752762,
  lightseagreen: 2142890,
  lightskyblue: 8900346,
  lightslategray: 7833753,
  lightslategrey: 7833753,
  lightsteelblue: 11584734,
  lightyellow: 16777184,
  lime: 65280,
  limegreen: 3329330,
  linen: 16445670,
  magenta: 16711935,
  maroon: 8388608,
  mediumaquamarine: 6737322,
  mediumblue: 205,
  mediumorchid: 12211667,
  mediumpurple: 9662683,
  mediumseagreen: 3978097,
  mediumslateblue: 8087790,
  mediumspringgreen: 64154,
  mediumturquoise: 4772300,
  mediumvioletred: 13047173,
  midnightblue: 1644912,
  mintcream: 16121850,
  mistyrose: 16770273,
  moccasin: 16770229,
  navajowhite: 16768685,
  navy: 128,
  oldlace: 16643558,
  olive: 8421376,
  olivedrab: 7048739,
  orange: 16753920,
  orangered: 16729344,
  orchid: 14315734,
  palegoldenrod: 15657130,
  palegreen: 10025880,
  paleturquoise: 11529966,
  palevioletred: 14381203,
  papayawhip: 16773077,
  peachpuff: 16767673,
  peru: 13468991,
  pink: 16761035,
  plum: 14524637,
  powderblue: 11591910,
  purple: 8388736,
  rebeccapurple: 6697881,
  red: 16711680,
  rosybrown: 12357519,
  royalblue: 4286945,
  saddlebrown: 9127187,
  salmon: 16416882,
  sandybrown: 16032864,
  seagreen: 3050327,
  seashell: 16774638,
  sienna: 10506797,
  silver: 12632256,
  skyblue: 8900331,
  slateblue: 6970061,
  slategray: 7372944,
  slategrey: 7372944,
  snow: 16775930,
  springgreen: 65407,
  steelblue: 4620980,
  tan: 13808780,
  teal: 32896,
  thistle: 14204888,
  tomato: 16737095,
  turquoise: 4251856,
  violet: 15631086,
  wheat: 16113331,
  white: 16777215,
  whitesmoke: 16119285,
  yellow: 16776960,
  yellowgreen: 10145074
};
Xn(Yr, Dr, {
  copy(t) {
    return Object.assign(new this.constructor(), this, t);
  },
  displayable() {
    return this.rgb().displayable();
  },
  hex: Rs,
  // Deprecated! Use color.formatHex.
  formatHex: Rs,
  formatHex8: yy,
  formatHsl: xy,
  formatRgb: Ns,
  toString: Ns
});
function Rs() {
  return this.rgb().formatHex();
}
function yy() {
  return this.rgb().formatHex8();
}
function xy() {
  return oh(this).formatHsl();
}
function Ns() {
  return this.rgb().formatRgb();
}
function Dr(t) {
  var e, r;
  return t = (t + "").trim().toLowerCase(), (e = hy.exec(t)) ? (r = e[1].length, e = parseInt(e[1], 16), r === 6 ? qs(e) : r === 3 ? new Bt(e >> 8 & 15 | e >> 4 & 240, e >> 4 & 15 | e & 240, (e & 15) << 4 | e & 15, 1) : r === 8 ? Qr(e >> 24 & 255, e >> 16 & 255, e >> 8 & 255, (e & 255) / 255) : r === 4 ? Qr(e >> 12 & 15 | e >> 8 & 240, e >> 8 & 15 | e >> 4 & 240, e >> 4 & 15 | e & 240, ((e & 15) << 4 | e & 15) / 255) : null) : (e = uy.exec(t)) ? new Bt(e[1], e[2], e[3], 1) : (e = fy.exec(t)) ? new Bt(e[1] * 255 / 100, e[2] * 255 / 100, e[3] * 255 / 100, 1) : (e = dy.exec(t)) ? Qr(e[1], e[2], e[3], e[4]) : (e = py.exec(t)) ? Qr(e[1] * 255 / 100, e[2] * 255 / 100, e[3] * 255 / 100, e[4]) : (e = gy.exec(t)) ? Hs(e[1], e[2] / 100, e[3] / 100, 1) : (e = my.exec(t)) ? Hs(e[1], e[2] / 100, e[3] / 100, e[4]) : Is.hasOwnProperty(t) ? qs(Is[t]) : t === "transparent" ? new Bt(NaN, NaN, NaN, 0) : null;
}
function qs(t) {
  return new Bt(t >> 16 & 255, t >> 8 & 255, t & 255, 1);
}
function Qr(t, e, r, i) {
  return i <= 0 && (t = e = r = NaN), new Bt(t, e, r, i);
}
function by(t) {
  return t instanceof Yr || (t = Dr(t)), t ? (t = t.rgb(), new Bt(t.r, t.g, t.b, t.opacity)) : new Bt();
}
function nn(t, e, r, i) {
  return arguments.length === 1 ? by(t) : new Bt(t, e, r, i ?? 1);
}
function Bt(t, e, r, i) {
  this.r = +t, this.g = +e, this.b = +r, this.opacity = +i;
}
Xn(Bt, nn, sh(Yr, {
  brighter(t) {
    return t = t == null ? Fi : Math.pow(Fi, t), new Bt(this.r * t, this.g * t, this.b * t, this.opacity);
  },
  darker(t) {
    return t = t == null ? Er : Math.pow(Er, t), new Bt(this.r * t, this.g * t, this.b * t, this.opacity);
  },
  rgb() {
    return this;
  },
  clamp() {
    return new Bt(Le(this.r), Le(this.g), Le(this.b), $i(this.opacity));
  },
  displayable() {
    return -0.5 <= this.r && this.r < 255.5 && -0.5 <= this.g && this.g < 255.5 && -0.5 <= this.b && this.b < 255.5 && 0 <= this.opacity && this.opacity <= 1;
  },
  hex: Ws,
  // Deprecated! Use color.formatHex.
  formatHex: Ws,
  formatHex8: Cy,
  formatRgb: zs,
  toString: zs
}));
function Ws() {
  return `#${Te(this.r)}${Te(this.g)}${Te(this.b)}`;
}
function Cy() {
  return `#${Te(this.r)}${Te(this.g)}${Te(this.b)}${Te((isNaN(this.opacity) ? 1 : this.opacity) * 255)}`;
}
function zs() {
  const t = $i(this.opacity);
  return `${t === 1 ? "rgb(" : "rgba("}${Le(this.r)}, ${Le(this.g)}, ${Le(this.b)}${t === 1 ? ")" : `, ${t})`}`;
}
function $i(t) {
  return isNaN(t) ? 1 : Math.max(0, Math.min(1, t));
}
function Le(t) {
  return Math.max(0, Math.min(255, Math.round(t) || 0));
}
function Te(t) {
  return t = Le(t), (t < 16 ? "0" : "") + t.toString(16);
}
function Hs(t, e, r, i) {
  return i <= 0 ? t = e = r = NaN : r <= 0 || r >= 1 ? t = e = NaN : e <= 0 && (t = NaN), new Dt(t, e, r, i);
}
function oh(t) {
  if (t instanceof Dt) return new Dt(t.h, t.s, t.l, t.opacity);
  if (t instanceof Yr || (t = Dr(t)), !t) return new Dt();
  if (t instanceof Dt) return t;
  t = t.rgb();
  var e = t.r / 255, r = t.g / 255, i = t.b / 255, a = Math.min(e, r, i), n = Math.max(e, r, i), o = NaN, s = n - a, l = (n + a) / 2;
  return s ? (e === n ? o = (r - i) / s + (r < i) * 6 : r === n ? o = (i - e) / s + 2 : o = (e - r) / s + 4, s /= l < 0.5 ? n + a : 2 - n - a, o *= 60) : s = l > 0 && l < 1 ? 0 : o, new Dt(o, s, l, t.opacity);
}
function _y(t, e, r, i) {
  return arguments.length === 1 ? oh(t) : new Dt(t, e, r, i ?? 1);
}
function Dt(t, e, r, i) {
  this.h = +t, this.s = +e, this.l = +r, this.opacity = +i;
}
Xn(Dt, _y, sh(Yr, {
  brighter(t) {
    return t = t == null ? Fi : Math.pow(Fi, t), new Dt(this.h, this.s, this.l * t, this.opacity);
  },
  darker(t) {
    return t = t == null ? Er : Math.pow(Er, t), new Dt(this.h, this.s, this.l * t, this.opacity);
  },
  rgb() {
    var t = this.h % 360 + (this.h < 0) * 360, e = isNaN(t) || isNaN(this.s) ? 0 : this.s, r = this.l, i = r + (r < 0.5 ? r : 1 - r) * e, a = 2 * r - i;
    return new Bt(
      ka(t >= 240 ? t - 240 : t + 120, a, i),
      ka(t, a, i),
      ka(t < 120 ? t + 240 : t - 120, a, i),
      this.opacity
    );
  },
  clamp() {
    return new Dt(js(this.h), Jr(this.s), Jr(this.l), $i(this.opacity));
  },
  displayable() {
    return (0 <= this.s && this.s <= 1 || isNaN(this.s)) && 0 <= this.l && this.l <= 1 && 0 <= this.opacity && this.opacity <= 1;
  },
  formatHsl() {
    const t = $i(this.opacity);
    return `${t === 1 ? "hsl(" : "hsla("}${js(this.h)}, ${Jr(this.s) * 100}%, ${Jr(this.l) * 100}%${t === 1 ? ")" : `, ${t})`}`;
  }
}));
function js(t) {
  return t = (t || 0) % 360, t < 0 ? t + 360 : t;
}
function Jr(t) {
  return Math.max(0, Math.min(1, t || 0));
}
function ka(t, e, r) {
  return (t < 60 ? e + (r - e) * t / 60 : t < 180 ? r : t < 240 ? e + (r - e) * (240 - t) / 60 : e) * 255;
}
const Vn = (t) => () => t;
function lh(t, e) {
  return function(r) {
    return t + r * e;
  };
}
function vy(t, e, r) {
  return t = Math.pow(t, r), e = Math.pow(e, r) - t, r = 1 / r, function(i) {
    return Math.pow(t + i * e, r);
  };
}
function Fk(t, e) {
  var r = e - t;
  return r ? lh(t, r > 180 || r < -180 ? r - 360 * Math.round(r / 360) : r) : Vn(isNaN(t) ? e : t);
}
function wy(t) {
  return (t = +t) == 1 ? ch : function(e, r) {
    return r - e ? vy(e, r, t) : Vn(isNaN(e) ? r : e);
  };
}
function ch(t, e) {
  var r = e - t;
  return r ? lh(t, r) : Vn(isNaN(t) ? e : t);
}
const Ys = function t(e) {
  var r = wy(e);
  function i(a, n) {
    var o = r((a = nn(a)).r, (n = nn(n)).r), s = r(a.g, n.g), l = r(a.b, n.b), c = ch(a.opacity, n.opacity);
    return function(h) {
      return a.r = o(h), a.g = s(h), a.b = l(h), a.opacity = c(h), a + "";
    };
  }
  return i.gamma = t, i;
}(1);
function le(t, e) {
  return t = +t, e = +e, function(r) {
    return t * (1 - r) + e * r;
  };
}
var sn = /[-+]?(?:\d+\.?\d*|\.?\d+)(?:[eE][-+]?\d+)?/g, Sa = new RegExp(sn.source, "g");
function ky(t) {
  return function() {
    return t;
  };
}
function Sy(t) {
  return function(e) {
    return t(e) + "";
  };
}
function Ty(t, e) {
  var r = sn.lastIndex = Sa.lastIndex = 0, i, a, n, o = -1, s = [], l = [];
  for (t = t + "", e = e + ""; (i = sn.exec(t)) && (a = Sa.exec(e)); )
    (n = a.index) > r && (n = e.slice(r, n), s[o] ? s[o] += n : s[++o] = n), (i = i[0]) === (a = a[0]) ? s[o] ? s[o] += a : s[++o] = a : (s[++o] = null, l.push({ i: o, x: le(i, a) })), r = Sa.lastIndex;
  return r < e.length && (n = e.slice(r), s[o] ? s[o] += n : s[++o] = n), s.length < 2 ? l[0] ? Sy(l[0].x) : ky(e) : (e = l.length, function(c) {
    for (var h = 0, u; h < e; ++h) s[(u = l[h]).i] = u.x(c);
    return s.join("");
  });
}
var Gs = 180 / Math.PI, on = {
  translateX: 0,
  translateY: 0,
  rotate: 0,
  skewX: 0,
  scaleX: 1,
  scaleY: 1
};
function hh(t, e, r, i, a, n) {
  var o, s, l;
  return (o = Math.sqrt(t * t + e * e)) && (t /= o, e /= o), (l = t * r + e * i) && (r -= t * l, i -= e * l), (s = Math.sqrt(r * r + i * i)) && (r /= s, i /= s, l /= s), t * i < e * r && (t = -t, e = -e, l = -l, o = -o), {
    translateX: a,
    translateY: n,
    rotate: Math.atan2(e, t) * Gs,
    skewX: Math.atan(l) * Gs,
    scaleX: o,
    scaleY: s
  };
}
var ti;
function By(t) {
  const e = new (typeof DOMMatrix == "function" ? DOMMatrix : WebKitCSSMatrix)(t + "");
  return e.isIdentity ? on : hh(e.a, e.b, e.c, e.d, e.e, e.f);
}
function Ly(t) {
  return t == null || (ti || (ti = document.createElementNS("http://www.w3.org/2000/svg", "g")), ti.setAttribute("transform", t), !(t = ti.transform.baseVal.consolidate())) ? on : (t = t.matrix, hh(t.a, t.b, t.c, t.d, t.e, t.f));
}
function uh(t, e, r, i) {
  function a(c) {
    return c.length ? c.pop() + " " : "";
  }
  function n(c, h, u, f, d, g) {
    if (c !== u || h !== f) {
      var m = d.push("translate(", null, e, null, r);
      g.push({ i: m - 4, x: le(c, u) }, { i: m - 2, x: le(h, f) });
    } else (u || f) && d.push("translate(" + u + e + f + r);
  }
  function o(c, h, u, f) {
    c !== h ? (c - h > 180 ? h += 360 : h - c > 180 && (c += 360), f.push({ i: u.push(a(u) + "rotate(", null, i) - 2, x: le(c, h) })) : h && u.push(a(u) + "rotate(" + h + i);
  }
  function s(c, h, u, f) {
    c !== h ? f.push({ i: u.push(a(u) + "skewX(", null, i) - 2, x: le(c, h) }) : h && u.push(a(u) + "skewX(" + h + i);
  }
  function l(c, h, u, f, d, g) {
    if (c !== u || h !== f) {
      var m = d.push(a(d) + "scale(", null, ",", null, ")");
      g.push({ i: m - 4, x: le(c, u) }, { i: m - 2, x: le(h, f) });
    } else (u !== 1 || f !== 1) && d.push(a(d) + "scale(" + u + "," + f + ")");
  }
  return function(c, h) {
    var u = [], f = [];
    return c = t(c), h = t(h), n(c.translateX, c.translateY, h.translateX, h.translateY, u, f), o(c.rotate, h.rotate, u, f), s(c.skewX, h.skewX, u, f), l(c.scaleX, c.scaleY, h.scaleX, h.scaleY, u, f), c = h = null, function(d) {
      for (var g = -1, m = f.length, y; ++g < m; ) u[(y = f[g]).i] = y.x(d);
      return u.join("");
    };
  };
}
var My = uh(By, "px, ", "px)", "deg)"), Ay = uh(Ly, ", ", ")", ")"), tr = 0, xr = 0, ur = 0, fh = 1e3, Ei, br, Oi = 0, Fe = 0, na = 0, Pr = typeof performance == "object" && performance.now ? performance : Date, dh = typeof window == "object" && window.requestAnimationFrame ? window.requestAnimationFrame.bind(window) : function(t) {
  setTimeout(t, 17);
};
function Kn() {
  return Fe || (dh(Fy), Fe = Pr.now() + na);
}
function Fy() {
  Fe = 0;
}
function Di() {
  this._call = this._time = this._next = null;
}
Di.prototype = ph.prototype = {
  constructor: Di,
  restart: function(t, e, r) {
    if (typeof t != "function") throw new TypeError("callback is not a function");
    r = (r == null ? Kn() : +r) + (e == null ? 0 : +e), !this._next && br !== this && (br ? br._next = this : Ei = this, br = this), this._call = t, this._time = r, ln();
  },
  stop: function() {
    this._call && (this._call = null, this._time = 1 / 0, ln());
  }
};
function ph(t, e, r) {
  var i = new Di();
  return i.restart(t, e, r), i;
}
function $y() {
  Kn(), ++tr;
  for (var t = Ei, e; t; )
    (e = Fe - t._time) >= 0 && t._call.call(void 0, e), t = t._next;
  --tr;
}
function Us() {
  Fe = (Oi = Pr.now()) + na, tr = xr = 0;
  try {
    $y();
  } finally {
    tr = 0, Oy(), Fe = 0;
  }
}
function Ey() {
  var t = Pr.now(), e = t - Oi;
  e > fh && (na -= e, Oi = t);
}
function Oy() {
  for (var t, e = Ei, r, i = 1 / 0; e; )
    e._call ? (i > e._time && (i = e._time), t = e, e = e._next) : (r = e._next, e._next = null, e = t ? t._next = r : Ei = r);
  br = t, ln(i);
}
function ln(t) {
  if (!tr) {
    xr && (xr = clearTimeout(xr));
    var e = t - Fe;
    e > 24 ? (t < 1 / 0 && (xr = setTimeout(Us, t - Pr.now() - na)), ur && (ur = clearInterval(ur))) : (ur || (Oi = Pr.now(), ur = setInterval(Ey, fh)), tr = 1, dh(Us));
  }
}
function Xs(t, e, r) {
  var i = new Di();
  return e = e == null ? 0 : +e, i.restart((a) => {
    i.stop(), t(a + e);
  }, e, r), i;
}
var Dy = Uc("start", "end", "cancel", "interrupt"), Py = [], gh = 0, Vs = 1, cn = 2, fi = 3, Ks = 4, hn = 5, di = 6;
function sa(t, e, r, i, a, n) {
  var o = t.__transition;
  if (!o) t.__transition = {};
  else if (r in o) return;
  Iy(t, r, {
    name: e,
    index: i,
    // For context during callback.
    group: a,
    // For context during callback.
    on: Dy,
    tween: Py,
    time: n.time,
    delay: n.delay,
    duration: n.duration,
    ease: n.ease,
    timer: null,
    state: gh
  });
}
function Zn(t, e) {
  var r = Rt(t, e);
  if (r.state > gh) throw new Error("too late; already scheduled");
  return r;
}
function Yt(t, e) {
  var r = Rt(t, e);
  if (r.state > fi) throw new Error("too late; already running");
  return r;
}
function Rt(t, e) {
  var r = t.__transition;
  if (!r || !(r = r[e])) throw new Error("transition not found");
  return r;
}
function Iy(t, e, r) {
  var i = t.__transition, a;
  i[e] = r, r.timer = ph(n, 0, r.time);
  function n(c) {
    r.state = Vs, r.timer.restart(o, r.delay, r.time), r.delay <= c && o(c - r.delay);
  }
  function o(c) {
    var h, u, f, d;
    if (r.state !== Vs) return l();
    for (h in i)
      if (d = i[h], d.name === r.name) {
        if (d.state === fi) return Xs(o);
        d.state === Ks ? (d.state = di, d.timer.stop(), d.on.call("interrupt", t, t.__data__, d.index, d.group), delete i[h]) : +h < e && (d.state = di, d.timer.stop(), d.on.call("cancel", t, t.__data__, d.index, d.group), delete i[h]);
      }
    if (Xs(function() {
      r.state === fi && (r.state = Ks, r.timer.restart(s, r.delay, r.time), s(c));
    }), r.state = cn, r.on.call("start", t, t.__data__, r.index, r.group), r.state === cn) {
      for (r.state = fi, a = new Array(f = r.tween.length), h = 0, u = -1; h < f; ++h)
        (d = r.tween[h].value.call(t, t.__data__, r.index, r.group)) && (a[++u] = d);
      a.length = u + 1;
    }
  }
  function s(c) {
    for (var h = c < r.duration ? r.ease.call(null, c / r.duration) : (r.timer.restart(l), r.state = hn, 1), u = -1, f = a.length; ++u < f; )
      a[u].call(t, h);
    r.state === hn && (r.on.call("end", t, t.__data__, r.index, r.group), l());
  }
  function l() {
    r.state = di, r.timer.stop(), delete i[e];
    for (var c in i) return;
    delete t.__transition;
  }
}
function Ry(t, e) {
  var r = t.__transition, i, a, n = !0, o;
  if (r) {
    e = e == null ? null : e + "";
    for (o in r) {
      if ((i = r[o]).name !== e) {
        n = !1;
        continue;
      }
      a = i.state > cn && i.state < hn, i.state = di, i.timer.stop(), i.on.call(a ? "interrupt" : "cancel", t, t.__data__, i.index, i.group), delete r[o];
    }
    n && delete t.__transition;
  }
}
function Ny(t) {
  return this.each(function() {
    Ry(this, t);
  });
}
function qy(t, e) {
  var r, i;
  return function() {
    var a = Yt(this, t), n = a.tween;
    if (n !== r) {
      i = r = n;
      for (var o = 0, s = i.length; o < s; ++o)
        if (i[o].name === e) {
          i = i.slice(), i.splice(o, 1);
          break;
        }
    }
    a.tween = i;
  };
}
function Wy(t, e, r) {
  var i, a;
  if (typeof r != "function") throw new Error();
  return function() {
    var n = Yt(this, t), o = n.tween;
    if (o !== i) {
      a = (i = o).slice();
      for (var s = { name: e, value: r }, l = 0, c = a.length; l < c; ++l)
        if (a[l].name === e) {
          a[l] = s;
          break;
        }
      l === c && a.push(s);
    }
    n.tween = a;
  };
}
function zy(t, e) {
  var r = this._id;
  if (t += "", arguments.length < 2) {
    for (var i = Rt(this.node(), r).tween, a = 0, n = i.length, o; a < n; ++a)
      if ((o = i[a]).name === t)
        return o.value;
    return null;
  }
  return this.each((e == null ? qy : Wy)(r, t, e));
}
function Qn(t, e, r) {
  var i = t._id;
  return t.each(function() {
    var a = Yt(this, i);
    (a.value || (a.value = {}))[e] = r.apply(this, arguments);
  }), function(a) {
    return Rt(a, i).value[e];
  };
}
function mh(t, e) {
  var r;
  return (typeof e == "number" ? le : e instanceof Dr ? Ys : (r = Dr(e)) ? (e = r, Ys) : Ty)(t, e);
}
function Hy(t) {
  return function() {
    this.removeAttribute(t);
  };
}
function jy(t) {
  return function() {
    this.removeAttributeNS(t.space, t.local);
  };
}
function Yy(t, e, r) {
  var i, a = r + "", n;
  return function() {
    var o = this.getAttribute(t);
    return o === a ? null : o === i ? n : n = e(i = o, r);
  };
}
function Gy(t, e, r) {
  var i, a = r + "", n;
  return function() {
    var o = this.getAttributeNS(t.space, t.local);
    return o === a ? null : o === i ? n : n = e(i = o, r);
  };
}
function Uy(t, e, r) {
  var i, a, n;
  return function() {
    var o, s = r(this), l;
    return s == null ? void this.removeAttribute(t) : (o = this.getAttribute(t), l = s + "", o === l ? null : o === i && l === a ? n : (a = l, n = e(i = o, s)));
  };
}
function Xy(t, e, r) {
  var i, a, n;
  return function() {
    var o, s = r(this), l;
    return s == null ? void this.removeAttributeNS(t.space, t.local) : (o = this.getAttributeNS(t.space, t.local), l = s + "", o === l ? null : o === i && l === a ? n : (a = l, n = e(i = o, s)));
  };
}
function Vy(t, e) {
  var r = aa(t), i = r === "transform" ? Ay : mh;
  return this.attrTween(t, typeof e == "function" ? (r.local ? Xy : Uy)(r, i, Qn(this, "attr." + t, e)) : e == null ? (r.local ? jy : Hy)(r) : (r.local ? Gy : Yy)(r, i, e));
}
function Ky(t, e) {
  return function(r) {
    this.setAttribute(t, e.call(this, r));
  };
}
function Zy(t, e) {
  return function(r) {
    this.setAttributeNS(t.space, t.local, e.call(this, r));
  };
}
function Qy(t, e) {
  var r, i;
  function a() {
    var n = e.apply(this, arguments);
    return n !== i && (r = (i = n) && Zy(t, n)), r;
  }
  return a._value = e, a;
}
function Jy(t, e) {
  var r, i;
  function a() {
    var n = e.apply(this, arguments);
    return n !== i && (r = (i = n) && Ky(t, n)), r;
  }
  return a._value = e, a;
}
function tx(t, e) {
  var r = "attr." + t;
  if (arguments.length < 2) return (r = this.tween(r)) && r._value;
  if (e == null) return this.tween(r, null);
  if (typeof e != "function") throw new Error();
  var i = aa(t);
  return this.tween(r, (i.local ? Qy : Jy)(i, e));
}
function ex(t, e) {
  return function() {
    Zn(this, t).delay = +e.apply(this, arguments);
  };
}
function rx(t, e) {
  return e = +e, function() {
    Zn(this, t).delay = e;
  };
}
function ix(t) {
  var e = this._id;
  return arguments.length ? this.each((typeof t == "function" ? ex : rx)(e, t)) : Rt(this.node(), e).delay;
}
function ax(t, e) {
  return function() {
    Yt(this, t).duration = +e.apply(this, arguments);
  };
}
function nx(t, e) {
  return e = +e, function() {
    Yt(this, t).duration = e;
  };
}
function sx(t) {
  var e = this._id;
  return arguments.length ? this.each((typeof t == "function" ? ax : nx)(e, t)) : Rt(this.node(), e).duration;
}
function ox(t, e) {
  if (typeof e != "function") throw new Error();
  return function() {
    Yt(this, t).ease = e;
  };
}
function lx(t) {
  var e = this._id;
  return arguments.length ? this.each(ox(e, t)) : Rt(this.node(), e).ease;
}
function cx(t, e) {
  return function() {
    var r = e.apply(this, arguments);
    if (typeof r != "function") throw new Error();
    Yt(this, t).ease = r;
  };
}
function hx(t) {
  if (typeof t != "function") throw new Error();
  return this.each(cx(this._id, t));
}
function ux(t) {
  typeof t != "function" && (t = Kc(t));
  for (var e = this._groups, r = e.length, i = new Array(r), a = 0; a < r; ++a)
    for (var n = e[a], o = n.length, s = i[a] = [], l, c = 0; c < o; ++c)
      (l = n[c]) && t.call(l, l.__data__, c, n) && s.push(l);
  return new te(i, this._parents, this._name, this._id);
}
function fx(t) {
  if (t._id !== this._id) throw new Error();
  for (var e = this._groups, r = t._groups, i = e.length, a = r.length, n = Math.min(i, a), o = new Array(i), s = 0; s < n; ++s)
    for (var l = e[s], c = r[s], h = l.length, u = o[s] = new Array(h), f, d = 0; d < h; ++d)
      (f = l[d] || c[d]) && (u[d] = f);
  for (; s < i; ++s)
    o[s] = e[s];
  return new te(o, this._parents, this._name, this._id);
}
function dx(t) {
  return (t + "").trim().split(/^|\s+/).every(function(e) {
    var r = e.indexOf(".");
    return r >= 0 && (e = e.slice(0, r)), !e || e === "start";
  });
}
function px(t, e, r) {
  var i, a, n = dx(e) ? Zn : Yt;
  return function() {
    var o = n(this, t), s = o.on;
    s !== i && (a = (i = s).copy()).on(e, r), o.on = a;
  };
}
function gx(t, e) {
  var r = this._id;
  return arguments.length < 2 ? Rt(this.node(), r).on.on(t) : this.each(px(r, t, e));
}
function mx(t) {
  return function() {
    var e = this.parentNode;
    for (var r in this.__transition) if (+r !== t) return;
    e && e.removeChild(this);
  };
}
function yx() {
  return this.on("end.remove", mx(this._id));
}
function xx(t) {
  var e = this._name, r = this._id;
  typeof t != "function" && (t = Gn(t));
  for (var i = this._groups, a = i.length, n = new Array(a), o = 0; o < a; ++o)
    for (var s = i[o], l = s.length, c = n[o] = new Array(l), h, u, f = 0; f < l; ++f)
      (h = s[f]) && (u = t.call(h, h.__data__, f, s)) && ("__data__" in h && (u.__data__ = h.__data__), c[f] = u, sa(c[f], e, r, f, c, Rt(h, r)));
  return new te(n, this._parents, e, r);
}
function bx(t) {
  var e = this._name, r = this._id;
  typeof t != "function" && (t = Vc(t));
  for (var i = this._groups, a = i.length, n = [], o = [], s = 0; s < a; ++s)
    for (var l = i[s], c = l.length, h, u = 0; u < c; ++u)
      if (h = l[u]) {
        for (var f = t.call(h, h.__data__, u, l), d, g = Rt(h, r), m = 0, y = f.length; m < y; ++m)
          (d = f[m]) && sa(d, e, r, m, f, g);
        n.push(f), o.push(h);
      }
  return new te(n, o, e, r);
}
var Cx = jr.prototype.constructor;
function _x() {
  return new Cx(this._groups, this._parents);
}
function vx(t, e) {
  var r, i, a;
  return function() {
    var n = Je(this, t), o = (this.style.removeProperty(t), Je(this, t));
    return n === o ? null : n === r && o === i ? a : a = e(r = n, i = o);
  };
}
function yh(t) {
  return function() {
    this.style.removeProperty(t);
  };
}
function wx(t, e, r) {
  var i, a = r + "", n;
  return function() {
    var o = Je(this, t);
    return o === a ? null : o === i ? n : n = e(i = o, r);
  };
}
function kx(t, e, r) {
  var i, a, n;
  return function() {
    var o = Je(this, t), s = r(this), l = s + "";
    return s == null && (l = s = (this.style.removeProperty(t), Je(this, t))), o === l ? null : o === i && l === a ? n : (a = l, n = e(i = o, s));
  };
}
function Sx(t, e) {
  var r, i, a, n = "style." + e, o = "end." + n, s;
  return function() {
    var l = Yt(this, t), c = l.on, h = l.value[n] == null ? s || (s = yh(e)) : void 0;
    (c !== r || a !== h) && (i = (r = c).copy()).on(o, a = h), l.on = i;
  };
}
function Tx(t, e, r) {
  var i = (t += "") == "transform" ? My : mh;
  return e == null ? this.styleTween(t, vx(t, i)).on("end.style." + t, yh(t)) : typeof e == "function" ? this.styleTween(t, kx(t, i, Qn(this, "style." + t, e))).each(Sx(this._id, t)) : this.styleTween(t, wx(t, i, e), r).on("end.style." + t, null);
}
function Bx(t, e, r) {
  return function(i) {
    this.style.setProperty(t, e.call(this, i), r);
  };
}
function Lx(t, e, r) {
  var i, a;
  function n() {
    var o = e.apply(this, arguments);
    return o !== a && (i = (a = o) && Bx(t, o, r)), i;
  }
  return n._value = e, n;
}
function Mx(t, e, r) {
  var i = "style." + (t += "");
  if (arguments.length < 2) return (i = this.tween(i)) && i._value;
  if (e == null) return this.tween(i, null);
  if (typeof e != "function") throw new Error();
  return this.tween(i, Lx(t, e, r ?? ""));
}
function Ax(t) {
  return function() {
    this.textContent = t;
  };
}
function Fx(t) {
  return function() {
    var e = t(this);
    this.textContent = e ?? "";
  };
}
function $x(t) {
  return this.tween("text", typeof t == "function" ? Fx(Qn(this, "text", t)) : Ax(t == null ? "" : t + ""));
}
function Ex(t) {
  return function(e) {
    this.textContent = t.call(this, e);
  };
}
function Ox(t) {
  var e, r;
  function i() {
    var a = t.apply(this, arguments);
    return a !== r && (e = (r = a) && Ex(a)), e;
  }
  return i._value = t, i;
}
function Dx(t) {
  var e = "text";
  if (arguments.length < 1) return (e = this.tween(e)) && e._value;
  if (t == null) return this.tween(e, null);
  if (typeof t != "function") throw new Error();
  return this.tween(e, Ox(t));
}
function Px() {
  for (var t = this._name, e = this._id, r = xh(), i = this._groups, a = i.length, n = 0; n < a; ++n)
    for (var o = i[n], s = o.length, l, c = 0; c < s; ++c)
      if (l = o[c]) {
        var h = Rt(l, e);
        sa(l, t, r, c, o, {
          time: h.time + h.delay + h.duration,
          delay: 0,
          duration: h.duration,
          ease: h.ease
        });
      }
  return new te(i, this._parents, t, r);
}
function Ix() {
  var t, e, r = this, i = r._id, a = r.size();
  return new Promise(function(n, o) {
    var s = { value: o }, l = { value: function() {
      --a === 0 && n();
    } };
    r.each(function() {
      var c = Yt(this, i), h = c.on;
      h !== t && (e = (t = h).copy(), e._.cancel.push(s), e._.interrupt.push(s), e._.end.push(l)), c.on = e;
    }), a === 0 && n();
  });
}
var Rx = 0;
function te(t, e, r, i) {
  this._groups = t, this._parents = e, this._name = r, this._id = i;
}
function xh() {
  return ++Rx;
}
var Vt = jr.prototype;
te.prototype = {
  constructor: te,
  select: xx,
  selectAll: bx,
  selectChild: Vt.selectChild,
  selectChildren: Vt.selectChildren,
  filter: ux,
  merge: fx,
  selection: _x,
  transition: Px,
  call: Vt.call,
  nodes: Vt.nodes,
  node: Vt.node,
  size: Vt.size,
  empty: Vt.empty,
  each: Vt.each,
  on: gx,
  attr: Vy,
  attrTween: tx,
  style: Tx,
  styleTween: Mx,
  text: $x,
  textTween: Dx,
  remove: yx,
  tween: zy,
  delay: ix,
  duration: sx,
  ease: lx,
  easeVarying: hx,
  end: Ix,
  [Symbol.iterator]: Vt[Symbol.iterator]
};
function Nx(t) {
  return ((t *= 2) <= 1 ? t * t * t : (t -= 2) * t * t + 2) / 2;
}
var qx = {
  time: null,
  // Set on use.
  delay: 0,
  duration: 250,
  ease: Nx
};
function Wx(t, e) {
  for (var r; !(r = t.__transition) || !(r = r[e]); )
    if (!(t = t.parentNode))
      throw new Error(`transition ${e} not found`);
  return r;
}
function zx(t) {
  var e, r;
  t instanceof te ? (e = t._id, t = t._name) : (e = xh(), (r = qx).time = Kn(), t = t == null ? null : t + "");
  for (var i = this._groups, a = i.length, n = 0; n < a; ++n)
    for (var o = i[n], s = o.length, l, c = 0; c < s; ++c)
      (l = o[c]) && sa(l, t, e, c, o, r || Wx(l, e));
  return new te(i, this._parents, t, e);
}
jr.prototype.interrupt = Ny;
jr.prototype.transition = zx;
const un = Math.PI, fn = 2 * un, Ce = 1e-6, Hx = fn - Ce;
function bh(t) {
  this._ += t[0];
  for (let e = 1, r = t.length; e < r; ++e)
    this._ += arguments[e] + t[e];
}
function jx(t) {
  let e = Math.floor(t);
  if (!(e >= 0)) throw new Error(`invalid digits: ${t}`);
  if (e > 15) return bh;
  const r = 10 ** e;
  return function(i) {
    this._ += i[0];
    for (let a = 1, n = i.length; a < n; ++a)
      this._ += Math.round(arguments[a] * r) / r + i[a];
  };
}
class Yx {
  constructor(e) {
    this._x0 = this._y0 = // start of current subpath
    this._x1 = this._y1 = null, this._ = "", this._append = e == null ? bh : jx(e);
  }
  moveTo(e, r) {
    this._append`M${this._x0 = this._x1 = +e},${this._y0 = this._y1 = +r}`;
  }
  closePath() {
    this._x1 !== null && (this._x1 = this._x0, this._y1 = this._y0, this._append`Z`);
  }
  lineTo(e, r) {
    this._append`L${this._x1 = +e},${this._y1 = +r}`;
  }
  quadraticCurveTo(e, r, i, a) {
    this._append`Q${+e},${+r},${this._x1 = +i},${this._y1 = +a}`;
  }
  bezierCurveTo(e, r, i, a, n, o) {
    this._append`C${+e},${+r},${+i},${+a},${this._x1 = +n},${this._y1 = +o}`;
  }
  arcTo(e, r, i, a, n) {
    if (e = +e, r = +r, i = +i, a = +a, n = +n, n < 0) throw new Error(`negative radius: ${n}`);
    let o = this._x1, s = this._y1, l = i - e, c = a - r, h = o - e, u = s - r, f = h * h + u * u;
    if (this._x1 === null)
      this._append`M${this._x1 = e},${this._y1 = r}`;
    else if (f > Ce) if (!(Math.abs(u * l - c * h) > Ce) || !n)
      this._append`L${this._x1 = e},${this._y1 = r}`;
    else {
      let d = i - o, g = a - s, m = l * l + c * c, y = d * d + g * g, x = Math.sqrt(m), b = Math.sqrt(f), C = n * Math.tan((un - Math.acos((m + f - y) / (2 * x * b))) / 2), w = C / b, v = C / x;
      Math.abs(w - 1) > Ce && this._append`L${e + w * h},${r + w * u}`, this._append`A${n},${n},0,0,${+(u * d > h * g)},${this._x1 = e + v * l},${this._y1 = r + v * c}`;
    }
  }
  arc(e, r, i, a, n, o) {
    if (e = +e, r = +r, i = +i, o = !!o, i < 0) throw new Error(`negative radius: ${i}`);
    let s = i * Math.cos(a), l = i * Math.sin(a), c = e + s, h = r + l, u = 1 ^ o, f = o ? a - n : n - a;
    this._x1 === null ? this._append`M${c},${h}` : (Math.abs(this._x1 - c) > Ce || Math.abs(this._y1 - h) > Ce) && this._append`L${c},${h}`, i && (f < 0 && (f = f % fn + fn), f > Hx ? this._append`A${i},${i},0,1,${u},${e - s},${r - l}A${i},${i},0,1,${u},${this._x1 = c},${this._y1 = h}` : f > Ce && this._append`A${i},${i},0,${+(f >= un)},${u},${this._x1 = e + i * Math.cos(n)},${this._y1 = r + i * Math.sin(n)}`);
  }
  rect(e, r, i, a) {
    this._append`M${this._x0 = this._x1 = +e},${this._y0 = this._y1 = +r}h${i = +i}v${+a}h${-i}Z`;
  }
  toString() {
    return this._;
  }
}
function Re(t) {
  return function() {
    return t;
  };
}
const $k = Math.abs, Ek = Math.atan2, Ok = Math.cos, Dk = Math.max, Pk = Math.min, Ik = Math.sin, Rk = Math.sqrt, Zs = 1e-12, Jn = Math.PI, Qs = Jn / 2, Nk = 2 * Jn;
function qk(t) {
  return t > 1 ? 0 : t < -1 ? Jn : Math.acos(t);
}
function Wk(t) {
  return t >= 1 ? Qs : t <= -1 ? -Qs : Math.asin(t);
}
function Gx(t) {
  let e = 3;
  return t.digits = function(r) {
    if (!arguments.length) return e;
    if (r == null)
      e = null;
    else {
      const i = Math.floor(r);
      if (!(i >= 0)) throw new RangeError(`invalid digits: ${r}`);
      e = i;
    }
    return t;
  }, () => new Yx(e);
}
function Ux(t) {
  return typeof t == "object" && "length" in t ? t : Array.from(t);
}
function Ch(t) {
  this._context = t;
}
Ch.prototype = {
  areaStart: function() {
    this._line = 0;
  },
  areaEnd: function() {
    this._line = NaN;
  },
  lineStart: function() {
    this._point = 0;
  },
  lineEnd: function() {
    (this._line || this._line !== 0 && this._point === 1) && this._context.closePath(), this._line = 1 - this._line;
  },
  point: function(t, e) {
    switch (t = +t, e = +e, this._point) {
      case 0:
        this._point = 1, this._line ? this._context.lineTo(t, e) : this._context.moveTo(t, e);
        break;
      case 1:
        this._point = 2;
      // falls through
      default:
        this._context.lineTo(t, e);
        break;
    }
  }
};
function Pi(t) {
  return new Ch(t);
}
function Xx(t) {
  return t[0];
}
function Vx(t) {
  return t[1];
}
function Kx(t, e) {
  var r = Re(!0), i = null, a = Pi, n = null, o = Gx(s);
  t = typeof t == "function" ? t : t === void 0 ? Xx : Re(t), e = typeof e == "function" ? e : e === void 0 ? Vx : Re(e);
  function s(l) {
    var c, h = (l = Ux(l)).length, u, f = !1, d;
    for (i == null && (n = a(d = o())), c = 0; c <= h; ++c)
      !(c < h && r(u = l[c], c, l)) === f && ((f = !f) ? n.lineStart() : n.lineEnd()), f && n.point(+t(u, c, l), +e(u, c, l));
    if (d) return n = null, d + "" || null;
  }
  return s.x = function(l) {
    return arguments.length ? (t = typeof l == "function" ? l : Re(+l), s) : t;
  }, s.y = function(l) {
    return arguments.length ? (e = typeof l == "function" ? l : Re(+l), s) : e;
  }, s.defined = function(l) {
    return arguments.length ? (r = typeof l == "function" ? l : Re(!!l), s) : r;
  }, s.curve = function(l) {
    return arguments.length ? (a = l, i != null && (n = a(i)), s) : a;
  }, s.context = function(l) {
    return arguments.length ? (l == null ? i = n = null : n = a(i = l), s) : i;
  }, s;
}
class _h {
  constructor(e, r) {
    this._context = e, this._x = r;
  }
  areaStart() {
    this._line = 0;
  }
  areaEnd() {
    this._line = NaN;
  }
  lineStart() {
    this._point = 0;
  }
  lineEnd() {
    (this._line || this._line !== 0 && this._point === 1) && this._context.closePath(), this._line = 1 - this._line;
  }
  point(e, r) {
    switch (e = +e, r = +r, this._point) {
      case 0: {
        this._point = 1, this._line ? this._context.lineTo(e, r) : this._context.moveTo(e, r);
        break;
      }
      case 1:
        this._point = 2;
      // falls through
      default: {
        this._x ? this._context.bezierCurveTo(this._x0 = (this._x0 + e) / 2, this._y0, this._x0, r, e, r) : this._context.bezierCurveTo(this._x0, this._y0 = (this._y0 + r) / 2, e, this._y0, e, r);
        break;
      }
    }
    this._x0 = e, this._y0 = r;
  }
}
function vh(t) {
  return new _h(t, !0);
}
function wh(t) {
  return new _h(t, !1);
}
function fe() {
}
function Ii(t, e, r) {
  t._context.bezierCurveTo(
    (2 * t._x0 + t._x1) / 3,
    (2 * t._y0 + t._y1) / 3,
    (t._x0 + 2 * t._x1) / 3,
    (t._y0 + 2 * t._y1) / 3,
    (t._x0 + 4 * t._x1 + e) / 6,
    (t._y0 + 4 * t._y1 + r) / 6
  );
}
function oa(t) {
  this._context = t;
}
oa.prototype = {
  areaStart: function() {
    this._line = 0;
  },
  areaEnd: function() {
    this._line = NaN;
  },
  lineStart: function() {
    this._x0 = this._x1 = this._y0 = this._y1 = NaN, this._point = 0;
  },
  lineEnd: function() {
    switch (this._point) {
      case 3:
        Ii(this, this._x1, this._y1);
      // falls through
      case 2:
        this._context.lineTo(this._x1, this._y1);
        break;
    }
    (this._line || this._line !== 0 && this._point === 1) && this._context.closePath(), this._line = 1 - this._line;
  },
  point: function(t, e) {
    switch (t = +t, e = +e, this._point) {
      case 0:
        this._point = 1, this._line ? this._context.lineTo(t, e) : this._context.moveTo(t, e);
        break;
      case 1:
        this._point = 2;
        break;
      case 2:
        this._point = 3, this._context.lineTo((5 * this._x0 + this._x1) / 6, (5 * this._y0 + this._y1) / 6);
      // falls through
      default:
        Ii(this, t, e);
        break;
    }
    this._x0 = this._x1, this._x1 = t, this._y0 = this._y1, this._y1 = e;
  }
};
function pi(t) {
  return new oa(t);
}
function kh(t) {
  this._context = t;
}
kh.prototype = {
  areaStart: fe,
  areaEnd: fe,
  lineStart: function() {
    this._x0 = this._x1 = this._x2 = this._x3 = this._x4 = this._y0 = this._y1 = this._y2 = this._y3 = this._y4 = NaN, this._point = 0;
  },
  lineEnd: function() {
    switch (this._point) {
      case 1: {
        this._context.moveTo(this._x2, this._y2), this._context.closePath();
        break;
      }
      case 2: {
        this._context.moveTo((this._x2 + 2 * this._x3) / 3, (this._y2 + 2 * this._y3) / 3), this._context.lineTo((this._x3 + 2 * this._x2) / 3, (this._y3 + 2 * this._y2) / 3), this._context.closePath();
        break;
      }
      case 3: {
        this.point(this._x2, this._y2), this.point(this._x3, this._y3), this.point(this._x4, this._y4);
        break;
      }
    }
  },
  point: function(t, e) {
    switch (t = +t, e = +e, this._point) {
      case 0:
        this._point = 1, this._x2 = t, this._y2 = e;
        break;
      case 1:
        this._point = 2, this._x3 = t, this._y3 = e;
        break;
      case 2:
        this._point = 3, this._x4 = t, this._y4 = e, this._context.moveTo((this._x0 + 4 * this._x1 + t) / 6, (this._y0 + 4 * this._y1 + e) / 6);
        break;
      default:
        Ii(this, t, e);
        break;
    }
    this._x0 = this._x1, this._x1 = t, this._y0 = this._y1, this._y1 = e;
  }
};
function Zx(t) {
  return new kh(t);
}
function Sh(t) {
  this._context = t;
}
Sh.prototype = {
  areaStart: function() {
    this._line = 0;
  },
  areaEnd: function() {
    this._line = NaN;
  },
  lineStart: function() {
    this._x0 = this._x1 = this._y0 = this._y1 = NaN, this._point = 0;
  },
  lineEnd: function() {
    (this._line || this._line !== 0 && this._point === 3) && this._context.closePath(), this._line = 1 - this._line;
  },
  point: function(t, e) {
    switch (t = +t, e = +e, this._point) {
      case 0:
        this._point = 1;
        break;
      case 1:
        this._point = 2;
        break;
      case 2:
        this._point = 3;
        var r = (this._x0 + 4 * this._x1 + t) / 6, i = (this._y0 + 4 * this._y1 + e) / 6;
        this._line ? this._context.lineTo(r, i) : this._context.moveTo(r, i);
        break;
      case 3:
        this._point = 4;
      // falls through
      default:
        Ii(this, t, e);
        break;
    }
    this._x0 = this._x1, this._x1 = t, this._y0 = this._y1, this._y1 = e;
  }
};
function Qx(t) {
  return new Sh(t);
}
function Th(t, e) {
  this._basis = new oa(t), this._beta = e;
}
Th.prototype = {
  lineStart: function() {
    this._x = [], this._y = [], this._basis.lineStart();
  },
  lineEnd: function() {
    var t = this._x, e = this._y, r = t.length - 1;
    if (r > 0)
      for (var i = t[0], a = e[0], n = t[r] - i, o = e[r] - a, s = -1, l; ++s <= r; )
        l = s / r, this._basis.point(
          this._beta * t[s] + (1 - this._beta) * (i + l * n),
          this._beta * e[s] + (1 - this._beta) * (a + l * o)
        );
    this._x = this._y = null, this._basis.lineEnd();
  },
  point: function(t, e) {
    this._x.push(+t), this._y.push(+e);
  }
};
const Jx = function t(e) {
  function r(i) {
    return e === 1 ? new oa(i) : new Th(i, e);
  }
  return r.beta = function(i) {
    return t(+i);
  }, r;
}(0.85);
function Ri(t, e, r) {
  t._context.bezierCurveTo(
    t._x1 + t._k * (t._x2 - t._x0),
    t._y1 + t._k * (t._y2 - t._y0),
    t._x2 + t._k * (t._x1 - e),
    t._y2 + t._k * (t._y1 - r),
    t._x2,
    t._y2
  );
}
function ts(t, e) {
  this._context = t, this._k = (1 - e) / 6;
}
ts.prototype = {
  areaStart: function() {
    this._line = 0;
  },
  areaEnd: function() {
    this._line = NaN;
  },
  lineStart: function() {
    this._x0 = this._x1 = this._x2 = this._y0 = this._y1 = this._y2 = NaN, this._point = 0;
  },
  lineEnd: function() {
    switch (this._point) {
      case 2:
        this._context.lineTo(this._x2, this._y2);
        break;
      case 3:
        Ri(this, this._x1, this._y1);
        break;
    }
    (this._line || this._line !== 0 && this._point === 1) && this._context.closePath(), this._line = 1 - this._line;
  },
  point: function(t, e) {
    switch (t = +t, e = +e, this._point) {
      case 0:
        this._point = 1, this._line ? this._context.lineTo(t, e) : this._context.moveTo(t, e);
        break;
      case 1:
        this._point = 2, this._x1 = t, this._y1 = e;
        break;
      case 2:
        this._point = 3;
      // falls through
      default:
        Ri(this, t, e);
        break;
    }
    this._x0 = this._x1, this._x1 = this._x2, this._x2 = t, this._y0 = this._y1, this._y1 = this._y2, this._y2 = e;
  }
};
const Bh = function t(e) {
  function r(i) {
    return new ts(i, e);
  }
  return r.tension = function(i) {
    return t(+i);
  }, r;
}(0);
function es(t, e) {
  this._context = t, this._k = (1 - e) / 6;
}
es.prototype = {
  areaStart: fe,
  areaEnd: fe,
  lineStart: function() {
    this._x0 = this._x1 = this._x2 = this._x3 = this._x4 = this._x5 = this._y0 = this._y1 = this._y2 = this._y3 = this._y4 = this._y5 = NaN, this._point = 0;
  },
  lineEnd: function() {
    switch (this._point) {
      case 1: {
        this._context.moveTo(this._x3, this._y3), this._context.closePath();
        break;
      }
      case 2: {
        this._context.lineTo(this._x3, this._y3), this._context.closePath();
        break;
      }
      case 3: {
        this.point(this._x3, this._y3), this.point(this._x4, this._y4), this.point(this._x5, this._y5);
        break;
      }
    }
  },
  point: function(t, e) {
    switch (t = +t, e = +e, this._point) {
      case 0:
        this._point = 1, this._x3 = t, this._y3 = e;
        break;
      case 1:
        this._point = 2, this._context.moveTo(this._x4 = t, this._y4 = e);
        break;
      case 2:
        this._point = 3, this._x5 = t, this._y5 = e;
        break;
      default:
        Ri(this, t, e);
        break;
    }
    this._x0 = this._x1, this._x1 = this._x2, this._x2 = t, this._y0 = this._y1, this._y1 = this._y2, this._y2 = e;
  }
};
const tb = function t(e) {
  function r(i) {
    return new es(i, e);
  }
  return r.tension = function(i) {
    return t(+i);
  }, r;
}(0);
function rs(t, e) {
  this._context = t, this._k = (1 - e) / 6;
}
rs.prototype = {
  areaStart: function() {
    this._line = 0;
  },
  areaEnd: function() {
    this._line = NaN;
  },
  lineStart: function() {
    this._x0 = this._x1 = this._x2 = this._y0 = this._y1 = this._y2 = NaN, this._point = 0;
  },
  lineEnd: function() {
    (this._line || this._line !== 0 && this._point === 3) && this._context.closePath(), this._line = 1 - this._line;
  },
  point: function(t, e) {
    switch (t = +t, e = +e, this._point) {
      case 0:
        this._point = 1;
        break;
      case 1:
        this._point = 2;
        break;
      case 2:
        this._point = 3, this._line ? this._context.lineTo(this._x2, this._y2) : this._context.moveTo(this._x2, this._y2);
        break;
      case 3:
        this._point = 4;
      // falls through
      default:
        Ri(this, t, e);
        break;
    }
    this._x0 = this._x1, this._x1 = this._x2, this._x2 = t, this._y0 = this._y1, this._y1 = this._y2, this._y2 = e;
  }
};
const eb = function t(e) {
  function r(i) {
    return new rs(i, e);
  }
  return r.tension = function(i) {
    return t(+i);
  }, r;
}(0);
function is(t, e, r) {
  var i = t._x1, a = t._y1, n = t._x2, o = t._y2;
  if (t._l01_a > Zs) {
    var s = 2 * t._l01_2a + 3 * t._l01_a * t._l12_a + t._l12_2a, l = 3 * t._l01_a * (t._l01_a + t._l12_a);
    i = (i * s - t._x0 * t._l12_2a + t._x2 * t._l01_2a) / l, a = (a * s - t._y0 * t._l12_2a + t._y2 * t._l01_2a) / l;
  }
  if (t._l23_a > Zs) {
    var c = 2 * t._l23_2a + 3 * t._l23_a * t._l12_a + t._l12_2a, h = 3 * t._l23_a * (t._l23_a + t._l12_a);
    n = (n * c + t._x1 * t._l23_2a - e * t._l12_2a) / h, o = (o * c + t._y1 * t._l23_2a - r * t._l12_2a) / h;
  }
  t._context.bezierCurveTo(i, a, n, o, t._x2, t._y2);
}
function Lh(t, e) {
  this._context = t, this._alpha = e;
}
Lh.prototype = {
  areaStart: function() {
    this._line = 0;
  },
  areaEnd: function() {
    this._line = NaN;
  },
  lineStart: function() {
    this._x0 = this._x1 = this._x2 = this._y0 = this._y1 = this._y2 = NaN, this._l01_a = this._l12_a = this._l23_a = this._l01_2a = this._l12_2a = this._l23_2a = this._point = 0;
  },
  lineEnd: function() {
    switch (this._point) {
      case 2:
        this._context.lineTo(this._x2, this._y2);
        break;
      case 3:
        this.point(this._x2, this._y2);
        break;
    }
    (this._line || this._line !== 0 && this._point === 1) && this._context.closePath(), this._line = 1 - this._line;
  },
  point: function(t, e) {
    if (t = +t, e = +e, this._point) {
      var r = this._x2 - t, i = this._y2 - e;
      this._l23_a = Math.sqrt(this._l23_2a = Math.pow(r * r + i * i, this._alpha));
    }
    switch (this._point) {
      case 0:
        this._point = 1, this._line ? this._context.lineTo(t, e) : this._context.moveTo(t, e);
        break;
      case 1:
        this._point = 2;
        break;
      case 2:
        this._point = 3;
      // falls through
      default:
        is(this, t, e);
        break;
    }
    this._l01_a = this._l12_a, this._l12_a = this._l23_a, this._l01_2a = this._l12_2a, this._l12_2a = this._l23_2a, this._x0 = this._x1, this._x1 = this._x2, this._x2 = t, this._y0 = this._y1, this._y1 = this._y2, this._y2 = e;
  }
};
const Mh = function t(e) {
  function r(i) {
    return e ? new Lh(i, e) : new ts(i, 0);
  }
  return r.alpha = function(i) {
    return t(+i);
  }, r;
}(0.5);
function Ah(t, e) {
  this._context = t, this._alpha = e;
}
Ah.prototype = {
  areaStart: fe,
  areaEnd: fe,
  lineStart: function() {
    this._x0 = this._x1 = this._x2 = this._x3 = this._x4 = this._x5 = this._y0 = this._y1 = this._y2 = this._y3 = this._y4 = this._y5 = NaN, this._l01_a = this._l12_a = this._l23_a = this._l01_2a = this._l12_2a = this._l23_2a = this._point = 0;
  },
  lineEnd: function() {
    switch (this._point) {
      case 1: {
        this._context.moveTo(this._x3, this._y3), this._context.closePath();
        break;
      }
      case 2: {
        this._context.lineTo(this._x3, this._y3), this._context.closePath();
        break;
      }
      case 3: {
        this.point(this._x3, this._y3), this.point(this._x4, this._y4), this.point(this._x5, this._y5);
        break;
      }
    }
  },
  point: function(t, e) {
    if (t = +t, e = +e, this._point) {
      var r = this._x2 - t, i = this._y2 - e;
      this._l23_a = Math.sqrt(this._l23_2a = Math.pow(r * r + i * i, this._alpha));
    }
    switch (this._point) {
      case 0:
        this._point = 1, this._x3 = t, this._y3 = e;
        break;
      case 1:
        this._point = 2, this._context.moveTo(this._x4 = t, this._y4 = e);
        break;
      case 2:
        this._point = 3, this._x5 = t, this._y5 = e;
        break;
      default:
        is(this, t, e);
        break;
    }
    this._l01_a = this._l12_a, this._l12_a = this._l23_a, this._l01_2a = this._l12_2a, this._l12_2a = this._l23_2a, this._x0 = this._x1, this._x1 = this._x2, this._x2 = t, this._y0 = this._y1, this._y1 = this._y2, this._y2 = e;
  }
};
const rb = function t(e) {
  function r(i) {
    return e ? new Ah(i, e) : new es(i, 0);
  }
  return r.alpha = function(i) {
    return t(+i);
  }, r;
}(0.5);
function Fh(t, e) {
  this._context = t, this._alpha = e;
}
Fh.prototype = {
  areaStart: function() {
    this._line = 0;
  },
  areaEnd: function() {
    this._line = NaN;
  },
  lineStart: function() {
    this._x0 = this._x1 = this._x2 = this._y0 = this._y1 = this._y2 = NaN, this._l01_a = this._l12_a = this._l23_a = this._l01_2a = this._l12_2a = this._l23_2a = this._point = 0;
  },
  lineEnd: function() {
    (this._line || this._line !== 0 && this._point === 3) && this._context.closePath(), this._line = 1 - this._line;
  },
  point: function(t, e) {
    if (t = +t, e = +e, this._point) {
      var r = this._x2 - t, i = this._y2 - e;
      this._l23_a = Math.sqrt(this._l23_2a = Math.pow(r * r + i * i, this._alpha));
    }
    switch (this._point) {
      case 0:
        this._point = 1;
        break;
      case 1:
        this._point = 2;
        break;
      case 2:
        this._point = 3, this._line ? this._context.lineTo(this._x2, this._y2) : this._context.moveTo(this._x2, this._y2);
        break;
      case 3:
        this._point = 4;
      // falls through
      default:
        is(this, t, e);
        break;
    }
    this._l01_a = this._l12_a, this._l12_a = this._l23_a, this._l01_2a = this._l12_2a, this._l12_2a = this._l23_2a, this._x0 = this._x1, this._x1 = this._x2, this._x2 = t, this._y0 = this._y1, this._y1 = this._y2, this._y2 = e;
  }
};
const ib = function t(e) {
  function r(i) {
    return e ? new Fh(i, e) : new rs(i, 0);
  }
  return r.alpha = function(i) {
    return t(+i);
  }, r;
}(0.5);
function $h(t) {
  this._context = t;
}
$h.prototype = {
  areaStart: fe,
  areaEnd: fe,
  lineStart: function() {
    this._point = 0;
  },
  lineEnd: function() {
    this._point && this._context.closePath();
  },
  point: function(t, e) {
    t = +t, e = +e, this._point ? this._context.lineTo(t, e) : (this._point = 1, this._context.moveTo(t, e));
  }
};
function ab(t) {
  return new $h(t);
}
function Js(t) {
  return t < 0 ? -1 : 1;
}
function to(t, e, r) {
  var i = t._x1 - t._x0, a = e - t._x1, n = (t._y1 - t._y0) / (i || a < 0 && -0), o = (r - t._y1) / (a || i < 0 && -0), s = (n * a + o * i) / (i + a);
  return (Js(n) + Js(o)) * Math.min(Math.abs(n), Math.abs(o), 0.5 * Math.abs(s)) || 0;
}
function eo(t, e) {
  var r = t._x1 - t._x0;
  return r ? (3 * (t._y1 - t._y0) / r - e) / 2 : e;
}
function Ta(t, e, r) {
  var i = t._x0, a = t._y0, n = t._x1, o = t._y1, s = (n - i) / 3;
  t._context.bezierCurveTo(i + s, a + s * e, n - s, o - s * r, n, o);
}
function Ni(t) {
  this._context = t;
}
Ni.prototype = {
  areaStart: function() {
    this._line = 0;
  },
  areaEnd: function() {
    this._line = NaN;
  },
  lineStart: function() {
    this._x0 = this._x1 = this._y0 = this._y1 = this._t0 = NaN, this._point = 0;
  },
  lineEnd: function() {
    switch (this._point) {
      case 2:
        this._context.lineTo(this._x1, this._y1);
        break;
      case 3:
        Ta(this, this._t0, eo(this, this._t0));
        break;
    }
    (this._line || this._line !== 0 && this._point === 1) && this._context.closePath(), this._line = 1 - this._line;
  },
  point: function(t, e) {
    var r = NaN;
    if (t = +t, e = +e, !(t === this._x1 && e === this._y1)) {
      switch (this._point) {
        case 0:
          this._point = 1, this._line ? this._context.lineTo(t, e) : this._context.moveTo(t, e);
          break;
        case 1:
          this._point = 2;
          break;
        case 2:
          this._point = 3, Ta(this, eo(this, r = to(this, t, e)), r);
          break;
        default:
          Ta(this, this._t0, r = to(this, t, e));
          break;
      }
      this._x0 = this._x1, this._x1 = t, this._y0 = this._y1, this._y1 = e, this._t0 = r;
    }
  }
};
function Eh(t) {
  this._context = new Oh(t);
}
(Eh.prototype = Object.create(Ni.prototype)).point = function(t, e) {
  Ni.prototype.point.call(this, e, t);
};
function Oh(t) {
  this._context = t;
}
Oh.prototype = {
  moveTo: function(t, e) {
    this._context.moveTo(e, t);
  },
  closePath: function() {
    this._context.closePath();
  },
  lineTo: function(t, e) {
    this._context.lineTo(e, t);
  },
  bezierCurveTo: function(t, e, r, i, a, n) {
    this._context.bezierCurveTo(e, t, i, r, n, a);
  }
};
function Dh(t) {
  return new Ni(t);
}
function Ph(t) {
  return new Eh(t);
}
function Ih(t) {
  this._context = t;
}
Ih.prototype = {
  areaStart: function() {
    this._line = 0;
  },
  areaEnd: function() {
    this._line = NaN;
  },
  lineStart: function() {
    this._x = [], this._y = [];
  },
  lineEnd: function() {
    var t = this._x, e = this._y, r = t.length;
    if (r)
      if (this._line ? this._context.lineTo(t[0], e[0]) : this._context.moveTo(t[0], e[0]), r === 2)
        this._context.lineTo(t[1], e[1]);
      else
        for (var i = ro(t), a = ro(e), n = 0, o = 1; o < r; ++n, ++o)
          this._context.bezierCurveTo(i[0][n], a[0][n], i[1][n], a[1][n], t[o], e[o]);
    (this._line || this._line !== 0 && r === 1) && this._context.closePath(), this._line = 1 - this._line, this._x = this._y = null;
  },
  point: function(t, e) {
    this._x.push(+t), this._y.push(+e);
  }
};
function ro(t) {
  var e, r = t.length - 1, i, a = new Array(r), n = new Array(r), o = new Array(r);
  for (a[0] = 0, n[0] = 2, o[0] = t[0] + 2 * t[1], e = 1; e < r - 1; ++e) a[e] = 1, n[e] = 4, o[e] = 4 * t[e] + 2 * t[e + 1];
  for (a[r - 1] = 2, n[r - 1] = 7, o[r - 1] = 8 * t[r - 1] + t[r], e = 1; e < r; ++e) i = a[e] / n[e - 1], n[e] -= i, o[e] -= i * o[e - 1];
  for (a[r - 1] = o[r - 1] / n[r - 1], e = r - 2; e >= 0; --e) a[e] = (o[e] - a[e + 1]) / n[e];
  for (n[r - 1] = (t[r] + a[r - 1]) / 2, e = 0; e < r - 1; ++e) n[e] = 2 * t[e + 1] - a[e + 1];
  return [a, n];
}
function Rh(t) {
  return new Ih(t);
}
function la(t, e) {
  this._context = t, this._t = e;
}
la.prototype = {
  areaStart: function() {
    this._line = 0;
  },
  areaEnd: function() {
    this._line = NaN;
  },
  lineStart: function() {
    this._x = this._y = NaN, this._point = 0;
  },
  lineEnd: function() {
    0 < this._t && this._t < 1 && this._point === 2 && this._context.lineTo(this._x, this._y), (this._line || this._line !== 0 && this._point === 1) && this._context.closePath(), this._line >= 0 && (this._t = 1 - this._t, this._line = 1 - this._line);
  },
  point: function(t, e) {
    switch (t = +t, e = +e, this._point) {
      case 0:
        this._point = 1, this._line ? this._context.lineTo(t, e) : this._context.moveTo(t, e);
        break;
      case 1:
        this._point = 2;
      // falls through
      default: {
        if (this._t <= 0)
          this._context.lineTo(this._x, e), this._context.lineTo(t, e);
        else {
          var r = this._x * (1 - this._t) + t * this._t;
          this._context.lineTo(r, this._y), this._context.lineTo(r, e);
        }
        break;
      }
    }
    this._x = t, this._y = e;
  }
};
function Nh(t) {
  return new la(t, 0.5);
}
function qh(t) {
  return new la(t, 0);
}
function Wh(t) {
  return new la(t, 1);
}
function Cr(t, e, r) {
  this.k = t, this.x = e, this.y = r;
}
Cr.prototype = {
  constructor: Cr,
  scale: function(t) {
    return t === 1 ? this : new Cr(this.k * t, this.x, this.y);
  },
  translate: function(t, e) {
    return t === 0 & e === 0 ? this : new Cr(this.k, this.x + this.k * t, this.y + this.k * e);
  },
  apply: function(t) {
    return [t[0] * this.k + this.x, t[1] * this.k + this.y];
  },
  applyX: function(t) {
    return t * this.k + this.x;
  },
  applyY: function(t) {
    return t * this.k + this.y;
  },
  invert: function(t) {
    return [(t[0] - this.x) / this.k, (t[1] - this.y) / this.k];
  },
  invertX: function(t) {
    return (t - this.x) / this.k;
  },
  invertY: function(t) {
    return (t - this.y) / this.k;
  },
  rescaleX: function(t) {
    return t.copy().domain(t.range().map(this.invertX, this).map(t.invert, t));
  },
  rescaleY: function(t) {
    return t.copy().domain(t.range().map(this.invertY, this).map(t.invert, t));
  },
  toString: function() {
    return "translate(" + this.x + "," + this.y + ") scale(" + this.k + ")";
  }
};
Cr.prototype;
var zh = typeof global == "object" && global && global.Object === Object && global, nb = typeof self == "object" && self && self.Object === Object && self, Gt = zh || nb || Function("return this")(), qi = Gt.Symbol, Hh = Object.prototype, sb = Hh.hasOwnProperty, ob = Hh.toString, fr = qi ? qi.toStringTag : void 0;
function lb(t) {
  var e = sb.call(t, fr), r = t[fr];
  try {
    t[fr] = void 0;
    var i = !0;
  } catch {
  }
  var a = ob.call(t);
  return i && (e ? t[fr] = r : delete t[fr]), a;
}
var cb = Object.prototype, hb = cb.toString;
function ub(t) {
  return hb.call(t);
}
var fb = "[object Null]", db = "[object Undefined]", io = qi ? qi.toStringTag : void 0;
function ar(t) {
  return t == null ? t === void 0 ? db : fb : io && io in Object(t) ? lb(t) : ub(t);
}
function Oe(t) {
  var e = typeof t;
  return t != null && (e == "object" || e == "function");
}
var pb = "[object AsyncFunction]", gb = "[object Function]", mb = "[object GeneratorFunction]", yb = "[object Proxy]";
function as(t) {
  if (!Oe(t))
    return !1;
  var e = ar(t);
  return e == gb || e == mb || e == pb || e == yb;
}
var Ba = Gt["__core-js_shared__"], ao = function() {
  var t = /[^.]+$/.exec(Ba && Ba.keys && Ba.keys.IE_PROTO || "");
  return t ? "Symbol(src)_1." + t : "";
}();
function xb(t) {
  return !!ao && ao in t;
}
var bb = Function.prototype, Cb = bb.toString;
function De(t) {
  if (t != null) {
    try {
      return Cb.call(t);
    } catch {
    }
    try {
      return t + "";
    } catch {
    }
  }
  return "";
}
var _b = /[\\^$.*+?()[\]{}|]/g, vb = /^\[object .+?Constructor\]$/, wb = Function.prototype, kb = Object.prototype, Sb = wb.toString, Tb = kb.hasOwnProperty, Bb = RegExp(
  "^" + Sb.call(Tb).replace(_b, "\\$&").replace(/hasOwnProperty|(function).*?(?=\\\()| for .+?(?=\\\])/g, "$1.*?") + "$"
);
function Lb(t) {
  if (!Oe(t) || xb(t))
    return !1;
  var e = as(t) ? Bb : vb;
  return e.test(De(t));
}
function Mb(t, e) {
  return t?.[e];
}
function Pe(t, e) {
  var r = Mb(t, e);
  return Lb(r) ? r : void 0;
}
var Ir = Pe(Object, "create");
function Ab() {
  this.__data__ = Ir ? Ir(null) : {}, this.size = 0;
}
function Fb(t) {
  var e = this.has(t) && delete this.__data__[t];
  return this.size -= e ? 1 : 0, e;
}
var $b = "__lodash_hash_undefined__", Eb = Object.prototype, Ob = Eb.hasOwnProperty;
function Db(t) {
  var e = this.__data__;
  if (Ir) {
    var r = e[t];
    return r === $b ? void 0 : r;
  }
  return Ob.call(e, t) ? e[t] : void 0;
}
var Pb = Object.prototype, Ib = Pb.hasOwnProperty;
function Rb(t) {
  var e = this.__data__;
  return Ir ? e[t] !== void 0 : Ib.call(e, t);
}
var Nb = "__lodash_hash_undefined__";
function qb(t, e) {
  var r = this.__data__;
  return this.size += this.has(t) ? 0 : 1, r[t] = Ir && e === void 0 ? Nb : e, this;
}
function $e(t) {
  var e = -1, r = t == null ? 0 : t.length;
  for (this.clear(); ++e < r; ) {
    var i = t[e];
    this.set(i[0], i[1]);
  }
}
$e.prototype.clear = Ab;
$e.prototype.delete = Fb;
$e.prototype.get = Db;
$e.prototype.has = Rb;
$e.prototype.set = qb;
function Wb() {
  this.__data__ = [], this.size = 0;
}
function ca(t, e) {
  return t === e || t !== t && e !== e;
}
function ha(t, e) {
  for (var r = t.length; r--; )
    if (ca(t[r][0], e))
      return r;
  return -1;
}
var zb = Array.prototype, Hb = zb.splice;
function jb(t) {
  var e = this.__data__, r = ha(e, t);
  if (r < 0)
    return !1;
  var i = e.length - 1;
  return r == i ? e.pop() : Hb.call(e, r, 1), --this.size, !0;
}
function Yb(t) {
  var e = this.__data__, r = ha(e, t);
  return r < 0 ? void 0 : e[r][1];
}
function Gb(t) {
  return ha(this.__data__, t) > -1;
}
function Ub(t, e) {
  var r = this.__data__, i = ha(r, t);
  return i < 0 ? (++this.size, r.push([t, e])) : r[i][1] = e, this;
}
function ie(t) {
  var e = -1, r = t == null ? 0 : t.length;
  for (this.clear(); ++e < r; ) {
    var i = t[e];
    this.set(i[0], i[1]);
  }
}
ie.prototype.clear = Wb;
ie.prototype.delete = jb;
ie.prototype.get = Yb;
ie.prototype.has = Gb;
ie.prototype.set = Ub;
var Rr = Pe(Gt, "Map");
function Xb() {
  this.size = 0, this.__data__ = {
    hash: new $e(),
    map: new (Rr || ie)(),
    string: new $e()
  };
}
function Vb(t) {
  var e = typeof t;
  return e == "string" || e == "number" || e == "symbol" || e == "boolean" ? t !== "__proto__" : t === null;
}
function ua(t, e) {
  var r = t.__data__;
  return Vb(e) ? r[typeof e == "string" ? "string" : "hash"] : r.map;
}
function Kb(t) {
  var e = ua(this, t).delete(t);
  return this.size -= e ? 1 : 0, e;
}
function Zb(t) {
  return ua(this, t).get(t);
}
function Qb(t) {
  return ua(this, t).has(t);
}
function Jb(t, e) {
  var r = ua(this, t), i = r.size;
  return r.set(t, e), this.size += r.size == i ? 0 : 1, this;
}
function ge(t) {
  var e = -1, r = t == null ? 0 : t.length;
  for (this.clear(); ++e < r; ) {
    var i = t[e];
    this.set(i[0], i[1]);
  }
}
ge.prototype.clear = Xb;
ge.prototype.delete = Kb;
ge.prototype.get = Zb;
ge.prototype.has = Qb;
ge.prototype.set = Jb;
var t1 = "Expected a function";
function Gr(t, e) {
  if (typeof t != "function" || e != null && typeof e != "function")
    throw new TypeError(t1);
  var r = function() {
    var i = arguments, a = e ? e.apply(this, i) : i[0], n = r.cache;
    if (n.has(a))
      return n.get(a);
    var o = t.apply(this, i);
    return r.cache = n.set(a, o) || n, o;
  };
  return r.cache = new (Gr.Cache || ge)(), r;
}
Gr.Cache = ge;
function e1() {
  this.__data__ = new ie(), this.size = 0;
}
function r1(t) {
  var e = this.__data__, r = e.delete(t);
  return this.size = e.size, r;
}
function i1(t) {
  return this.__data__.get(t);
}
function a1(t) {
  return this.__data__.has(t);
}
var n1 = 200;
function s1(t, e) {
  var r = this.__data__;
  if (r instanceof ie) {
    var i = r.__data__;
    if (!Rr || i.length < n1 - 1)
      return i.push([t, e]), this.size = ++r.size, this;
    r = this.__data__ = new ge(i);
  }
  return r.set(t, e), this.size = r.size, this;
}
function nr(t) {
  var e = this.__data__ = new ie(t);
  this.size = e.size;
}
nr.prototype.clear = e1;
nr.prototype.delete = r1;
nr.prototype.get = i1;
nr.prototype.has = a1;
nr.prototype.set = s1;
var Wi = function() {
  try {
    var t = Pe(Object, "defineProperty");
    return t({}, "", {}), t;
  } catch {
  }
}();
function ns(t, e, r) {
  e == "__proto__" && Wi ? Wi(t, e, {
    configurable: !0,
    enumerable: !0,
    value: r,
    writable: !0
  }) : t[e] = r;
}
function dn(t, e, r) {
  (r !== void 0 && !ca(t[e], r) || r === void 0 && !(e in t)) && ns(t, e, r);
}
function o1(t) {
  return function(e, r, i) {
    for (var a = -1, n = Object(e), o = i(e), s = o.length; s--; ) {
      var l = o[++a];
      if (r(n[l], l, n) === !1)
        break;
    }
    return e;
  };
}
var l1 = o1(), jh = typeof exports == "object" && exports && !exports.nodeType && exports, no = jh && typeof module == "object" && module && !module.nodeType && module, c1 = no && no.exports === jh, so = c1 ? Gt.Buffer : void 0, oo = so ? so.allocUnsafe : void 0;
function h1(t, e) {
  if (e)
    return t.slice();
  var r = t.length, i = oo ? oo(r) : new t.constructor(r);
  return t.copy(i), i;
}
var lo = Gt.Uint8Array;
function u1(t) {
  var e = new t.constructor(t.byteLength);
  return new lo(e).set(new lo(t)), e;
}
function f1(t, e) {
  var r = e ? u1(t.buffer) : t.buffer;
  return new t.constructor(r, t.byteOffset, t.length);
}
function d1(t, e) {
  var r = -1, i = t.length;
  for (e || (e = Array(i)); ++r < i; )
    e[r] = t[r];
  return e;
}
var co = Object.create, p1 = /* @__PURE__ */ function() {
  function t() {
  }
  return function(e) {
    if (!Oe(e))
      return {};
    if (co)
      return co(e);
    t.prototype = e;
    var r = new t();
    return t.prototype = void 0, r;
  };
}();
function Yh(t, e) {
  return function(r) {
    return t(e(r));
  };
}
var Gh = Yh(Object.getPrototypeOf, Object), g1 = Object.prototype;
function fa(t) {
  var e = t && t.constructor, r = typeof e == "function" && e.prototype || g1;
  return t === r;
}
function m1(t) {
  return typeof t.constructor == "function" && !fa(t) ? p1(Gh(t)) : {};
}
function Ur(t) {
  return t != null && typeof t == "object";
}
var y1 = "[object Arguments]";
function ho(t) {
  return Ur(t) && ar(t) == y1;
}
var Uh = Object.prototype, x1 = Uh.hasOwnProperty, b1 = Uh.propertyIsEnumerable, zi = ho(/* @__PURE__ */ function() {
  return arguments;
}()) ? ho : function(t) {
  return Ur(t) && x1.call(t, "callee") && !b1.call(t, "callee");
}, Hi = Array.isArray, C1 = 9007199254740991;
function Xh(t) {
  return typeof t == "number" && t > -1 && t % 1 == 0 && t <= C1;
}
function da(t) {
  return t != null && Xh(t.length) && !as(t);
}
function _1(t) {
  return Ur(t) && da(t);
}
function v1() {
  return !1;
}
var Vh = typeof exports == "object" && exports && !exports.nodeType && exports, uo = Vh && typeof module == "object" && module && !module.nodeType && module, w1 = uo && uo.exports === Vh, fo = w1 ? Gt.Buffer : void 0, k1 = fo ? fo.isBuffer : void 0, ss = k1 || v1, S1 = "[object Object]", T1 = Function.prototype, B1 = Object.prototype, Kh = T1.toString, L1 = B1.hasOwnProperty, M1 = Kh.call(Object);
function A1(t) {
  if (!Ur(t) || ar(t) != S1)
    return !1;
  var e = Gh(t);
  if (e === null)
    return !0;
  var r = L1.call(e, "constructor") && e.constructor;
  return typeof r == "function" && r instanceof r && Kh.call(r) == M1;
}
var F1 = "[object Arguments]", $1 = "[object Array]", E1 = "[object Boolean]", O1 = "[object Date]", D1 = "[object Error]", P1 = "[object Function]", I1 = "[object Map]", R1 = "[object Number]", N1 = "[object Object]", q1 = "[object RegExp]", W1 = "[object Set]", z1 = "[object String]", H1 = "[object WeakMap]", j1 = "[object ArrayBuffer]", Y1 = "[object DataView]", G1 = "[object Float32Array]", U1 = "[object Float64Array]", X1 = "[object Int8Array]", V1 = "[object Int16Array]", K1 = "[object Int32Array]", Z1 = "[object Uint8Array]", Q1 = "[object Uint8ClampedArray]", J1 = "[object Uint16Array]", t2 = "[object Uint32Array]", at = {};
at[G1] = at[U1] = at[X1] = at[V1] = at[K1] = at[Z1] = at[Q1] = at[J1] = at[t2] = !0;
at[F1] = at[$1] = at[j1] = at[E1] = at[Y1] = at[O1] = at[D1] = at[P1] = at[I1] = at[R1] = at[N1] = at[q1] = at[W1] = at[z1] = at[H1] = !1;
function e2(t) {
  return Ur(t) && Xh(t.length) && !!at[ar(t)];
}
function r2(t) {
  return function(e) {
    return t(e);
  };
}
var Zh = typeof exports == "object" && exports && !exports.nodeType && exports, Br = Zh && typeof module == "object" && module && !module.nodeType && module, i2 = Br && Br.exports === Zh, La = i2 && zh.process, po = function() {
  try {
    var t = Br && Br.require && Br.require("util").types;
    return t || La && La.binding && La.binding("util");
  } catch {
  }
}(), go = po && po.isTypedArray, os = go ? r2(go) : e2;
function pn(t, e) {
  if (!(e === "constructor" && typeof t[e] == "function") && e != "__proto__")
    return t[e];
}
var a2 = Object.prototype, n2 = a2.hasOwnProperty;
function s2(t, e, r) {
  var i = t[e];
  (!(n2.call(t, e) && ca(i, r)) || r === void 0 && !(e in t)) && ns(t, e, r);
}
function o2(t, e, r, i) {
  var a = !r;
  r || (r = {});
  for (var n = -1, o = e.length; ++n < o; ) {
    var s = e[n], l = void 0;
    l === void 0 && (l = t[s]), a ? ns(r, s, l) : s2(r, s, l);
  }
  return r;
}
function l2(t, e) {
  for (var r = -1, i = Array(t); ++r < t; )
    i[r] = e(r);
  return i;
}
var c2 = 9007199254740991, h2 = /^(?:0|[1-9]\d*)$/;
function Qh(t, e) {
  var r = typeof t;
  return e = e ?? c2, !!e && (r == "number" || r != "symbol" && h2.test(t)) && t > -1 && t % 1 == 0 && t < e;
}
var u2 = Object.prototype, f2 = u2.hasOwnProperty;
function d2(t, e) {
  var r = Hi(t), i = !r && zi(t), a = !r && !i && ss(t), n = !r && !i && !a && os(t), o = r || i || a || n, s = o ? l2(t.length, String) : [], l = s.length;
  for (var c in t)
    (e || f2.call(t, c)) && !(o && // Safari 9 has enumerable `arguments.length` in strict mode.
    (c == "length" || // Node.js 0.10 has enumerable non-index properties on buffers.
    a && (c == "offset" || c == "parent") || // PhantomJS 2 has enumerable non-index properties on typed arrays.
    n && (c == "buffer" || c == "byteLength" || c == "byteOffset") || // Skip index properties.
    Qh(c, l))) && s.push(c);
  return s;
}
function p2(t) {
  var e = [];
  if (t != null)
    for (var r in Object(t))
      e.push(r);
  return e;
}
var g2 = Object.prototype, m2 = g2.hasOwnProperty;
function y2(t) {
  if (!Oe(t))
    return p2(t);
  var e = fa(t), r = [];
  for (var i in t)
    i == "constructor" && (e || !m2.call(t, i)) || r.push(i);
  return r;
}
function Jh(t) {
  return da(t) ? d2(t, !0) : y2(t);
}
function x2(t) {
  return o2(t, Jh(t));
}
function b2(t, e, r, i, a, n, o) {
  var s = pn(t, r), l = pn(e, r), c = o.get(l);
  if (c) {
    dn(t, r, c);
    return;
  }
  var h = n ? n(s, l, r + "", t, e, o) : void 0, u = h === void 0;
  if (u) {
    var f = Hi(l), d = !f && ss(l), g = !f && !d && os(l);
    h = l, f || d || g ? Hi(s) ? h = s : _1(s) ? h = d1(s) : d ? (u = !1, h = h1(l, !0)) : g ? (u = !1, h = f1(l, !0)) : h = [] : A1(l) || zi(l) ? (h = s, zi(s) ? h = x2(s) : (!Oe(s) || as(s)) && (h = m1(l))) : u = !1;
  }
  u && (o.set(l, h), a(h, l, i, n, o), o.delete(l)), dn(t, r, h);
}
function tu(t, e, r, i, a) {
  t !== e && l1(e, function(n, o) {
    if (a || (a = new nr()), Oe(n))
      b2(t, e, o, r, tu, i, a);
    else {
      var s = i ? i(pn(t, o), n, o + "", t, e, a) : void 0;
      s === void 0 && (s = n), dn(t, o, s);
    }
  }, Jh);
}
function eu(t) {
  return t;
}
function C2(t, e, r) {
  switch (r.length) {
    case 0:
      return t.call(e);
    case 1:
      return t.call(e, r[0]);
    case 2:
      return t.call(e, r[0], r[1]);
    case 3:
      return t.call(e, r[0], r[1], r[2]);
  }
  return t.apply(e, r);
}
var mo = Math.max;
function _2(t, e, r) {
  return e = mo(e === void 0 ? t.length - 1 : e, 0), function() {
    for (var i = arguments, a = -1, n = mo(i.length - e, 0), o = Array(n); ++a < n; )
      o[a] = i[e + a];
    a = -1;
    for (var s = Array(e + 1); ++a < e; )
      s[a] = i[a];
    return s[e] = r(o), C2(t, this, s);
  };
}
function v2(t) {
  return function() {
    return t;
  };
}
var w2 = Wi ? function(t, e) {
  return Wi(t, "toString", {
    configurable: !0,
    enumerable: !1,
    value: v2(e),
    writable: !0
  });
} : eu, k2 = 800, S2 = 16, T2 = Date.now;
function B2(t) {
  var e = 0, r = 0;
  return function() {
    var i = T2(), a = S2 - (i - r);
    if (r = i, a > 0) {
      if (++e >= k2)
        return arguments[0];
    } else
      e = 0;
    return t.apply(void 0, arguments);
  };
}
var L2 = B2(w2);
function M2(t, e) {
  return L2(_2(t, e, eu), t + "");
}
function A2(t, e, r) {
  if (!Oe(r))
    return !1;
  var i = typeof e;
  return (i == "number" ? da(r) && Qh(e, r.length) : i == "string" && e in r) ? ca(r[e], t) : !1;
}
function F2(t) {
  return M2(function(e, r) {
    var i = -1, a = r.length, n = a > 1 ? r[a - 1] : void 0, o = a > 2 ? r[2] : void 0;
    for (n = t.length > 3 && typeof n == "function" ? (a--, n) : void 0, o && A2(r[0], r[1], o) && (n = a < 3 ? void 0 : n, a = 1), e = Object(e); ++i < a; ) {
      var s = r[i];
      s && t(e, s, i, n);
    }
    return e;
  });
}
var $2 = F2(function(t, e, r) {
  tu(t, e, r);
}), E2 = "​", O2 = {
  curveBasis: pi,
  curveBasisClosed: Zx,
  curveBasisOpen: Qx,
  curveBumpX: vh,
  curveBumpY: wh,
  curveBundle: Jx,
  curveCardinalClosed: tb,
  curveCardinalOpen: eb,
  curveCardinal: Bh,
  curveCatmullRomClosed: rb,
  curveCatmullRomOpen: ib,
  curveCatmullRom: Mh,
  curveLinear: Pi,
  curveLinearClosed: ab,
  curveMonotoneX: Dh,
  curveMonotoneY: Ph,
  curveNatural: Rh,
  curveStep: Nh,
  curveStepAfter: Wh,
  curveStepBefore: qh
}, D2 = /\s*(?:(\w+)(?=:):|(\w+))\s*(?:(\w+)|((?:(?!}%{2}).|\r?\n)*))?\s*(?:}%{2})?/gi, P2 = /* @__PURE__ */ p(function(t, e) {
  const r = ru(t, /(?:init\b)|(?:initialize\b)/);
  let i = {};
  if (Array.isArray(r)) {
    const o = r.map((s) => s.args);
    bi(o), i = gt(i, [...o]);
  } else
    i = r.args;
  if (!i)
    return;
  let a = Fn(t, e);
  const n = "config";
  return i[n] !== void 0 && (a === "flowchart-v2" && (a = "flowchart"), i[a] = i[n], delete i[n]), i;
}, "detectInit"), ru = /* @__PURE__ */ p(function(t, e = null) {
  try {
    const r = new RegExp(
      `[%]{2}(?![{]${D2.source})(?=[}][%]{2}).*
`,
      "ig"
    );
    t = t.trim().replace(r, "").replace(/'/gm, '"'), E.debug(
      `Detecting diagram directive${e !== null ? " type:" + e : ""} based on the text:${t}`
    );
    let i;
    const a = [];
    for (; (i = Sr.exec(t)) !== null; )
      if (i.index === Sr.lastIndex && Sr.lastIndex++, i && !e || e && i[1]?.match(e) || e && i[2]?.match(e)) {
        const n = i[1] ? i[1] : i[2], o = i[3] ? i[3].trim() : i[4] ? JSON.parse(i[4].trim()) : null;
        a.push({ type: n, args: o });
      }
    return a.length === 0 ? { type: t, args: null } : a.length === 1 ? a[0] : a;
  } catch (r) {
    return E.error(
      `ERROR: ${r.message} - Unable to parse directive type: '${e}' based on the text: '${t}'`
    ), { type: void 0, args: null };
  }
}, "detectDirective"), I2 = /* @__PURE__ */ p(function(t) {
  return t.replace(Sr, "");
}, "removeDirectives"), R2 = /* @__PURE__ */ p(function(t, e) {
  for (const [r, i] of e.entries())
    if (i.match(t))
      return r;
  return -1;
}, "isSubstringInArray");
function ls(t, e) {
  if (!t)
    return e;
  const r = `curve${t.charAt(0).toUpperCase() + t.slice(1)}`;
  return O2[r] ?? e;
}
p(ls, "interpolateToCurve");
function iu(t, e) {
  const r = t.trim();
  if (r)
    return e.securityLevel !== "loose" ? L0.sanitizeUrl(r) : r;
}
p(iu, "formatUrl");
var N2 = /* @__PURE__ */ p((t, ...e) => {
  const r = t.split("."), i = r.length - 1, a = r[i];
  let n = window;
  for (let o = 0; o < i; o++)
    if (n = n[r[o]], !n) {
      E.error(`Function name: ${t} not found in window`);
      return;
    }
  n[a](...e);
}, "runFunc");
function cs(t, e) {
  return !t || !e ? 0 : Math.sqrt(Math.pow(e.x - t.x, 2) + Math.pow(e.y - t.y, 2));
}
p(cs, "distance");
function au(t) {
  let e, r = 0;
  t.forEach((a) => {
    r += cs(a, e), e = a;
  });
  const i = r / 2;
  return hs(t, i);
}
p(au, "traverseEdge");
function nu(t) {
  return t.length === 1 ? t[0] : au(t);
}
p(nu, "calcLabelPosition");
var yo = /* @__PURE__ */ p((t, e = 2) => {
  const r = Math.pow(10, e);
  return Math.round(t * r) / r;
}, "roundNumber"), hs = /* @__PURE__ */ p((t, e) => {
  let r, i = e;
  for (const a of t) {
    if (r) {
      const n = cs(a, r);
      if (n === 0)
        return r;
      if (n < i)
        i -= n;
      else {
        const o = i / n;
        if (o <= 0)
          return r;
        if (o >= 1)
          return { x: a.x, y: a.y };
        if (o > 0 && o < 1)
          return {
            x: yo((1 - o) * r.x + o * a.x, 5),
            y: yo((1 - o) * r.y + o * a.y, 5)
          };
      }
    }
    r = a;
  }
  throw new Error("Could not find a suitable point for the given distance");
}, "calculatePoint"), q2 = /* @__PURE__ */ p((t, e, r) => {
  E.info(`our points ${JSON.stringify(e)}`), e[0] !== r && (e = e.reverse());
  const a = hs(e, 25), n = t ? 10 : 5, o = Math.atan2(e[0].y - a.y, e[0].x - a.x), s = { x: 0, y: 0 };
  return s.x = Math.sin(o) * n + (e[0].x + a.x) / 2, s.y = -Math.cos(o) * n + (e[0].y + a.y) / 2, s;
}, "calcCardinalityPosition");
function su(t, e, r) {
  const i = structuredClone(r);
  E.info("our points", i), e !== "start_left" && e !== "start_right" && i.reverse();
  const a = 25 + t, n = hs(i, a), o = 10 + t * 0.5, s = Math.atan2(i[0].y - n.y, i[0].x - n.x), l = { x: 0, y: 0 };
  return e === "start_left" ? (l.x = Math.sin(s + Math.PI) * o + (i[0].x + n.x) / 2, l.y = -Math.cos(s + Math.PI) * o + (i[0].y + n.y) / 2) : e === "end_right" ? (l.x = Math.sin(s - Math.PI) * o + (i[0].x + n.x) / 2 - 5, l.y = -Math.cos(s - Math.PI) * o + (i[0].y + n.y) / 2 - 5) : e === "end_left" ? (l.x = Math.sin(s) * o + (i[0].x + n.x) / 2 - 5, l.y = -Math.cos(s) * o + (i[0].y + n.y) / 2 - 5) : (l.x = Math.sin(s) * o + (i[0].x + n.x) / 2, l.y = -Math.cos(s) * o + (i[0].y + n.y) / 2), l;
}
p(su, "calcTerminalLabelPosition");
function ou(t) {
  let e = "", r = "";
  for (const i of t)
    i !== void 0 && (i.startsWith("color:") || i.startsWith("text-align:") ? r = r + i + ";" : e = e + i + ";");
  return { style: e, labelStyle: r };
}
p(ou, "getStylesFromArray");
var xo = 0, W2 = /* @__PURE__ */ p(() => (xo++, "id-" + Math.random().toString(36).substr(2, 12) + "-" + xo), "generateId");
function lu(t) {
  let e = "";
  const r = "0123456789abcdef", i = r.length;
  for (let a = 0; a < t; a++)
    e += r.charAt(Math.floor(Math.random() * i));
  return e;
}
p(lu, "makeRandomHex");
var z2 = /* @__PURE__ */ p((t) => lu(t.length), "random"), H2 = /* @__PURE__ */ p(function() {
  return {
    x: 0,
    y: 0,
    fill: void 0,
    anchor: "start",
    style: "#666",
    width: 100,
    height: 100,
    textMargin: 0,
    rx: 0,
    ry: 0,
    valign: void 0,
    text: ""
  };
}, "getTextObj"), j2 = /* @__PURE__ */ p(function(t, e) {
  const r = e.text.replace(ir.lineBreakRegex, " "), [, i] = pa(e.fontSize), a = t.append("text");
  a.attr("x", e.x), a.attr("y", e.y), a.style("text-anchor", e.anchor), a.style("font-family", e.fontFamily), a.style("font-size", i), a.style("font-weight", e.fontWeight), a.attr("fill", e.fill), e.class !== void 0 && a.attr("class", e.class);
  const n = a.append("tspan");
  return n.attr("x", e.x + e.textMargin * 2), n.attr("fill", e.fill), n.text(r), a;
}, "drawSimpleText"), Y2 = Gr(
  (t, e, r) => {
    if (!t || (r = Object.assign(
      { fontSize: 12, fontWeight: 400, fontFamily: "Arial", joinWith: "<br/>" },
      r
    ), ir.lineBreakRegex.test(t)))
      return t;
    const i = t.split(" ").filter(Boolean), a = [];
    let n = "";
    return i.forEach((o, s) => {
      const l = ee(`${o} `, r), c = ee(n, r);
      if (l > e) {
        const { hyphenatedStrings: f, remainingWord: d } = G2(o, e, "-", r);
        a.push(n, ...f), n = d;
      } else c + l >= e ? (a.push(n), n = o) : n = [n, o].filter(Boolean).join(" ");
      s + 1 === i.length && a.push(n);
    }), a.filter((o) => o !== "").join(r.joinWith);
  },
  (t, e, r) => `${t}${e}${r.fontSize}${r.fontWeight}${r.fontFamily}${r.joinWith}`
), G2 = Gr(
  (t, e, r = "-", i) => {
    i = Object.assign(
      { fontSize: 12, fontWeight: 400, fontFamily: "Arial", margin: 0 },
      i
    );
    const a = [...t], n = [];
    let o = "";
    return a.forEach((s, l) => {
      const c = `${o}${s}`;
      if (ee(c, i) >= e) {
        const u = l + 1, f = a.length === u, d = `${c}${r}`;
        n.push(f ? c : d), o = "";
      } else
        o = c;
    }), { hyphenatedStrings: n, remainingWord: o };
  },
  (t, e, r = "-", i) => `${t}${e}${r}${i.fontSize}${i.fontWeight}${i.fontFamily}`
);
function cu(t, e) {
  return us(t, e).height;
}
p(cu, "calculateTextHeight");
function ee(t, e) {
  return us(t, e).width;
}
p(ee, "calculateTextWidth");
var us = Gr(
  (t, e) => {
    const { fontSize: r = 12, fontFamily: i = "Arial", fontWeight: a = 400 } = e;
    if (!t)
      return { width: 0, height: 0 };
    const [, n] = pa(r), o = ["sans-serif", i], s = t.split(ir.lineBreakRegex), l = [], c = et("body");
    if (!c.remove)
      return { width: 0, height: 0, lineHeight: 0 };
    const h = c.append("svg");
    for (const f of o) {
      let d = 0;
      const g = { width: 0, height: 0, lineHeight: 0 };
      for (const m of s) {
        const y = H2();
        y.text = m || E2;
        const x = j2(h, y).style("font-size", n).style("font-weight", a).style("font-family", f), b = (x._groups || x)[0][0].getBBox();
        if (b.width === 0 && b.height === 0)
          throw new Error("svg element not in render tree");
        g.width = Math.round(Math.max(g.width, b.width)), d = Math.round(b.height), g.height += d, g.lineHeight = Math.round(Math.max(g.lineHeight, d));
      }
      l.push(g);
    }
    h.remove();
    const u = isNaN(l[1].height) || isNaN(l[1].width) || isNaN(l[1].lineHeight) || l[0].height > l[1].height && l[0].width > l[1].width && l[0].lineHeight > l[1].lineHeight ? 0 : 1;
    return l[u];
  },
  (t, e) => `${t}${e.fontSize}${e.fontWeight}${e.fontFamily}`
), U2 = class {
  constructor(t = !1, e) {
    this.count = 0, this.count = e ? e.length : 0, this.next = t ? () => this.count++ : () => Date.now();
  }
  static {
    p(this, "InitIDGenerator");
  }
}, ei, X2 = /* @__PURE__ */ p(function(t) {
  return ei = ei || document.createElement("div"), t = escape(t).replace(/%26/g, "&").replace(/%23/g, "#").replace(/%3B/g, ";"), ei.innerHTML = t, unescape(ei.textContent);
}, "entityDecode");
function fs(t) {
  return "str" in t;
}
p(fs, "isDetailedError");
var V2 = /* @__PURE__ */ p((t, e, r, i) => {
  if (!i)
    return;
  const a = t.node()?.getBBox();
  a && t.append("text").text(i).attr("text-anchor", "middle").attr("x", a.x + a.width / 2).attr("y", -r).attr("class", e);
}, "insertTitle"), pa = /* @__PURE__ */ p((t) => {
  if (typeof t == "number")
    return [t, t + "px"];
  const e = parseInt(t ?? "", 10);
  return Number.isNaN(e) ? [void 0, void 0] : t === String(e) ? [e, t + "px"] : [e, t];
}, "parseFontSize");
function ds(t, e) {
  return $2({}, t, e);
}
p(ds, "cleanAndMerge");
var Wt = {
  assignWithDepth: gt,
  wrapLabel: Y2,
  calculateTextHeight: cu,
  calculateTextWidth: ee,
  calculateTextDimensions: us,
  cleanAndMerge: ds,
  detectInit: P2,
  detectDirective: ru,
  isSubstringInArray: R2,
  interpolateToCurve: ls,
  calcLabelPosition: nu,
  calcCardinalityPosition: q2,
  calcTerminalLabelPosition: su,
  formatUrl: iu,
  getStylesFromArray: ou,
  generateId: W2,
  random: z2,
  runFunc: N2,
  entityDecode: X2,
  insertTitle: V2,
  parseFontSize: pa,
  InitIDGenerator: U2
}, K2 = /* @__PURE__ */ p(function(t) {
  let e = t;
  return e = e.replace(/style.*:\S*#.*;/g, function(r) {
    return r.substring(0, r.length - 1);
  }), e = e.replace(/classDef.*:\S*#.*;/g, function(r) {
    return r.substring(0, r.length - 1);
  }), e = e.replace(/#\w+;/g, function(r) {
    const i = r.substring(1, r.length - 1);
    return /^\+?\d+$/.test(i) ? "ﬂ°°" + i + "¶ß" : "ﬂ°" + i + "¶ß";
  }), e;
}, "encodeEntities"), Ie = /* @__PURE__ */ p(function(t) {
  return t.replace(/ﬂ°°/g, "&#").replace(/ﬂ°/g, "&").replace(/¶ß/g, ";");
}, "decodeEntities"), zk = /* @__PURE__ */ p((t, e, {
  counter: r = 0,
  prefix: i,
  suffix: a
}, n) => n || `${i ? `${i}_` : ""}${t}_${e}_${r}${a ? `_${a}` : ""}`, "getEdgeId");
function vt(t) {
  return t ?? null;
}
p(vt, "handleUndefinedAttr");
function hu(t) {
  for (var e = [], r = 1; r < arguments.length; r++)
    e[r - 1] = arguments[r];
  var i = Array.from(typeof t == "string" ? [t] : t);
  i[i.length - 1] = i[i.length - 1].replace(/\r?\n([\t ]*)$/, "");
  var a = i.reduce(function(s, l) {
    var c = l.match(/\n([\t ]+|(?!\s).)/g);
    return c ? s.concat(c.map(function(h) {
      var u, f;
      return (f = (u = h.match(/[\t ]/g)) === null || u === void 0 ? void 0 : u.length) !== null && f !== void 0 ? f : 0;
    })) : s;
  }, []);
  if (a.length) {
    var n = new RegExp(`
[	 ]{`.concat(Math.min.apply(Math, a), "}"), "g");
    i = i.map(function(s) {
      return s.replace(n, `
`);
    });
  }
  i[0] = i[0].replace(/^\r?\n/, "");
  var o = i[0];
  return e.forEach(function(s, l) {
    var c = o.match(/(?:^|\n)( *)$/), h = c ? c[1] : "", u = s;
    typeof s == "string" && s.includes(`
`) && (u = String(s).split(`
`).map(function(f, d) {
      return d === 0 ? f : "".concat(h).concat(f);
    }).join(`
`)), o += u + i[l + 1];
  }), o;
}
function uu(t, { markdownAutoWrap: e }) {
  const i = t.replace(/<br\/>/g, `
`).replace(/\n{2,}/g, `
`), a = hu(i);
  return e === !1 ? a.replace(/ /g, "&nbsp;") : a;
}
p(uu, "preprocessMarkdown");
function fu(t, e = {}) {
  const r = uu(t, e), i = Ho.lexer(r), a = [[]];
  let n = 0;
  function o(s, l = "normal") {
    s.type === "text" ? s.text.split(`
`).forEach((h, u) => {
      u !== 0 && (n++, a.push([])), h.split(" ").forEach((f) => {
        f = f.replace(/&#39;/g, "'"), f && a[n].push({ content: f, type: l });
      });
    }) : s.type === "strong" || s.type === "em" ? s.tokens.forEach((c) => {
      o(c, s.type);
    }) : s.type === "html" && a[n].push({ content: s.text, type: "normal" });
  }
  return p(o, "processNode"), i.forEach((s) => {
    s.type === "paragraph" ? s.tokens?.forEach((l) => {
      o(l);
    }) : s.type === "html" && a[n].push({ content: s.text, type: "normal" });
  }), a;
}
p(fu, "markdownToLines");
function du(t, { markdownAutoWrap: e } = {}) {
  const r = Ho.lexer(t);
  function i(a) {
    return a.type === "text" ? e === !1 ? a.text.replace(/\n */g, "<br/>").replace(/ /g, "&nbsp;") : a.text.replace(/\n */g, "<br/>") : a.type === "strong" ? `<strong>${a.tokens?.map(i).join("")}</strong>` : a.type === "em" ? `<em>${a.tokens?.map(i).join("")}</em>` : a.type === "paragraph" ? `<p>${a.tokens?.map(i).join("")}</p>` : a.type === "space" ? "" : a.type === "html" ? `${a.text}` : a.type === "escape" ? a.text : `Unsupported markdown: ${a.type}`;
  }
  return p(i, "output"), r.map(i).join("");
}
p(du, "markdownToHTML");
function pu(t) {
  return Intl.Segmenter ? [...new Intl.Segmenter().segment(t)].map((e) => e.segment) : [...t];
}
p(pu, "splitTextToChars");
function gu(t, e) {
  const r = pu(e.content);
  return ps(t, [], r, e.type);
}
p(gu, "splitWordToFitWidth");
function ps(t, e, r, i) {
  if (r.length === 0)
    return [
      { content: e.join(""), type: i },
      { content: "", type: i }
    ];
  const [a, ...n] = r, o = [...e, a];
  return t([{ content: o.join(""), type: i }]) ? ps(t, o, n, i) : (e.length === 0 && a && (e.push(a), r.shift()), [
    { content: e.join(""), type: i },
    { content: r.join(""), type: i }
  ]);
}
p(ps, "splitWordToFitWidthRecursion");
function mu(t, e) {
  if (t.some(({ content: r }) => r.includes(`
`)))
    throw new Error("splitLineToFitWidth does not support newlines in the line");
  return ji(t, e);
}
p(mu, "splitLineToFitWidth");
function ji(t, e, r = [], i = []) {
  if (t.length === 0)
    return i.length > 0 && r.push(i), r.length > 0 ? r : [];
  let a = "";
  t[0].content === " " && (a = " ", t.shift());
  const n = t.shift() ?? { content: " ", type: "normal" }, o = [...i];
  if (a !== "" && o.push({ content: a, type: "normal" }), o.push(n), e(o))
    return ji(t, e, r, o);
  if (i.length > 0)
    r.push(i), t.unshift(n);
  else if (n.content) {
    const [s, l] = gu(e, n);
    r.push([s]), l.content && t.unshift(l);
  }
  return ji(t, e, r);
}
p(ji, "splitLineToFitWidthRecursion");
function gn(t, e) {
  e && t.attr("style", e);
}
p(gn, "applyStyle");
async function yu(t, e, r, i, a = !1) {
  const n = t.append("foreignObject");
  n.attr("width", `${10 * r}px`), n.attr("height", `${10 * r}px`);
  const o = n.append("xhtml:div");
  let s = e.label;
  e.label && Ke(e.label) && (s = await $n(e.label.replace(ir.lineBreakRegex, `
`), it()));
  const l = e.isNode ? "nodeLabel" : "edgeLabel", c = o.append("span");
  c.html(s), gn(c, e.labelStyle), c.attr("class", `${l} ${i}`), gn(o, e.labelStyle), o.style("display", "table-cell"), o.style("white-space", "nowrap"), o.style("line-height", "1.5"), o.style("max-width", r + "px"), o.style("text-align", "center"), o.attr("xmlns", "http://www.w3.org/1999/xhtml"), a && o.attr("class", "labelBkg");
  let h = o.node().getBoundingClientRect();
  return h.width === r && (o.style("display", "table"), o.style("white-space", "break-spaces"), o.style("width", r + "px"), h = o.node().getBoundingClientRect()), n.node();
}
p(yu, "addHtmlSpan");
function ga(t, e, r) {
  return t.append("tspan").attr("class", "text-outer-tspan").attr("x", 0).attr("y", e * r - 0.1 + "em").attr("dy", r + "em");
}
p(ga, "createTspan");
function xu(t, e, r) {
  const i = t.append("text"), a = ga(i, 1, e);
  ma(a, r);
  const n = a.node().getComputedTextLength();
  return i.remove(), n;
}
p(xu, "computeWidthOfText");
function Z2(t, e, r) {
  const i = t.append("text"), a = ga(i, 1, e);
  ma(a, [{ content: r, type: "normal" }]);
  const n = a.node()?.getBoundingClientRect();
  return n && i.remove(), n;
}
p(Z2, "computeDimensionOfText");
function bu(t, e, r, i = !1) {
  const n = e.append("g"), o = n.insert("rect").attr("class", "background").attr("style", "stroke: none"), s = n.append("text").attr("y", "-10.1");
  let l = 0;
  for (const c of r) {
    const h = /* @__PURE__ */ p((f) => xu(n, 1.1, f) <= t, "checkWidth"), u = h(c) ? [c] : mu(c, h);
    for (const f of u) {
      const d = ga(s, l, 1.1);
      ma(d, f), l++;
    }
  }
  if (i) {
    const c = s.node().getBBox(), h = 2;
    return o.attr("x", c.x - h).attr("y", c.y - h).attr("width", c.width + 2 * h).attr("height", c.height + 2 * h), n.node();
  } else
    return s.node();
}
p(bu, "createFormattedText");
function ma(t, e) {
  t.text(""), e.forEach((r, i) => {
    const a = t.append("tspan").attr("font-style", r.type === "em" ? "italic" : "normal").attr("class", "text-inner-tspan").attr("font-weight", r.type === "strong" ? "bold" : "normal");
    i === 0 ? a.text(r.content) : a.text(" " + r.content);
  });
}
p(ma, "updateTextContentAndStyles");
function Cu(t) {
  return t.replace(
    /fa[bklrs]?:fa-[\w-]+/g,
    // cspell: disable-line
    (e) => `<i class='${e.replace(":", " ")}'></i>`
  );
}
p(Cu, "replaceIconSubstring");
var me = /* @__PURE__ */ p(async (t, e = "", {
  style: r = "",
  isTitle: i = !1,
  classes: a = "",
  useHtmlLabels: n = !0,
  isNode: o = !0,
  width: s = 200,
  addSvgBackground: l = !1
} = {}, c) => {
  if (E.debug(
    "XYZ createText",
    e,
    r,
    i,
    a,
    n,
    o,
    "addSvgBackground: ",
    l
  ), n) {
    const h = du(e, c), u = Cu(Ie(h)), f = e.replace(/\\\\/g, "\\"), d = {
      isNode: o,
      label: Ke(e) ? f : u,
      labelStyle: r.replace("fill:", "color:")
    };
    return await yu(t, d, s, a, l);
  } else {
    const h = e.replace(/<br\s*\/?>/g, "<br/>"), u = fu(h.replace("<br>", "<br/>"), c), f = bu(
      s,
      t,
      u,
      e ? l : !1
    );
    if (o) {
      /stroke:/.exec(r) && (r = r.replace("stroke:", "lineColor:"));
      const d = r.replace(/stroke:[^;]+;?/g, "").replace(/stroke-width:[^;]+;?/g, "").replace(/fill:[^;]+;?/g, "").replace(/color:/g, "fill:");
      et(f).attr("style", d);
    } else {
      const d = r.replace(/stroke:[^;]+;?/g, "").replace(/stroke-width:[^;]+;?/g, "").replace(/fill:[^;]+;?/g, "").replace(/background:/g, "fill:");
      et(f).select("rect").attr("style", d.replace(/background:/g, "fill:"));
      const g = r.replace(/stroke:[^;]+;?/g, "").replace(/stroke-width:[^;]+;?/g, "").replace(/fill:[^;]+;?/g, "").replace(/color:/g, "fill:");
      et(f).select("text").attr("style", g);
    }
    return f;
  }
}, "createText");
function Ma(t, e, r) {
  if (t && t.length) {
    const [i, a] = e, n = Math.PI / 180 * r, o = Math.cos(n), s = Math.sin(n);
    for (const l of t) {
      const [c, h] = l;
      l[0] = (c - i) * o - (h - a) * s + i, l[1] = (c - i) * s + (h - a) * o + a;
    }
  }
}
function Q2(t, e) {
  return t[0] === e[0] && t[1] === e[1];
}
function J2(t, e, r, i = 1) {
  const a = r, n = Math.max(e, 0.1), o = t[0] && t[0][0] && typeof t[0][0] == "number" ? [t] : t, s = [0, 0];
  if (a) for (const c of o) Ma(c, s, a);
  const l = function(c, h, u) {
    const f = [];
    for (const b of c) {
      const C = [...b];
      Q2(C[0], C[C.length - 1]) || C.push([C[0][0], C[0][1]]), C.length > 2 && f.push(C);
    }
    const d = [];
    h = Math.max(h, 0.1);
    const g = [];
    for (const b of f) for (let C = 0; C < b.length - 1; C++) {
      const w = b[C], v = b[C + 1];
      if (w[1] !== v[1]) {
        const B = Math.min(w[1], v[1]);
        g.push({ ymin: B, ymax: Math.max(w[1], v[1]), x: B === w[1] ? w[0] : v[0], islope: (v[0] - w[0]) / (v[1] - w[1]) });
      }
    }
    if (g.sort((b, C) => b.ymin < C.ymin ? -1 : b.ymin > C.ymin ? 1 : b.x < C.x ? -1 : b.x > C.x ? 1 : b.ymax === C.ymax ? 0 : (b.ymax - C.ymax) / Math.abs(b.ymax - C.ymax)), !g.length) return d;
    let m = [], y = g[0].ymin, x = 0;
    for (; m.length || g.length; ) {
      if (g.length) {
        let b = -1;
        for (let C = 0; C < g.length && !(g[C].ymin > y); C++) b = C;
        g.splice(0, b + 1).forEach((C) => {
          m.push({ s: y, edge: C });
        });
      }
      if (m = m.filter((b) => !(b.edge.ymax <= y)), m.sort((b, C) => b.edge.x === C.edge.x ? 0 : (b.edge.x - C.edge.x) / Math.abs(b.edge.x - C.edge.x)), (u !== 1 || x % h == 0) && m.length > 1) for (let b = 0; b < m.length; b += 2) {
        const C = b + 1;
        if (C >= m.length) break;
        const w = m[b].edge, v = m[C].edge;
        d.push([[Math.round(w.x), y], [Math.round(v.x), y]]);
      }
      y += u, m.forEach((b) => {
        b.edge.x = b.edge.x + u * b.edge.islope;
      }), x++;
    }
    return d;
  }(o, n, i);
  if (a) {
    for (const c of o) Ma(c, s, -a);
    (function(c, h, u) {
      const f = [];
      c.forEach((d) => f.push(...d)), Ma(f, h, u);
    })(l, s, -a);
  }
  return l;
}
function Xr(t, e) {
  var r;
  const i = e.hachureAngle + 90;
  let a = e.hachureGap;
  a < 0 && (a = 4 * e.strokeWidth), a = Math.round(Math.max(a, 0.1));
  let n = 1;
  return e.roughness >= 1 && (((r = e.randomizer) === null || r === void 0 ? void 0 : r.next()) || Math.random()) > 0.7 && (n = a), J2(t, a, i, n || 1);
}
class gs {
  constructor(e) {
    this.helper = e;
  }
  fillPolygons(e, r) {
    return this._fillPolygons(e, r);
  }
  _fillPolygons(e, r) {
    const i = Xr(e, r);
    return { type: "fillSketch", ops: this.renderLines(i, r) };
  }
  renderLines(e, r) {
    const i = [];
    for (const a of e) i.push(...this.helper.doubleLineOps(a[0][0], a[0][1], a[1][0], a[1][1], r));
    return i;
  }
}
function ya(t) {
  const e = t[0], r = t[1];
  return Math.sqrt(Math.pow(e[0] - r[0], 2) + Math.pow(e[1] - r[1], 2));
}
class tC extends gs {
  fillPolygons(e, r) {
    let i = r.hachureGap;
    i < 0 && (i = 4 * r.strokeWidth), i = Math.max(i, 0.1);
    const a = Xr(e, Object.assign({}, r, { hachureGap: i })), n = Math.PI / 180 * r.hachureAngle, o = [], s = 0.5 * i * Math.cos(n), l = 0.5 * i * Math.sin(n);
    for (const [c, h] of a) ya([c, h]) && o.push([[c[0] - s, c[1] + l], [...h]], [[c[0] + s, c[1] - l], [...h]]);
    return { type: "fillSketch", ops: this.renderLines(o, r) };
  }
}
class eC extends gs {
  fillPolygons(e, r) {
    const i = this._fillPolygons(e, r), a = Object.assign({}, r, { hachureAngle: r.hachureAngle + 90 }), n = this._fillPolygons(e, a);
    return i.ops = i.ops.concat(n.ops), i;
  }
}
class rC {
  constructor(e) {
    this.helper = e;
  }
  fillPolygons(e, r) {
    const i = Xr(e, r = Object.assign({}, r, { hachureAngle: 0 }));
    return this.dotsOnLines(i, r);
  }
  dotsOnLines(e, r) {
    const i = [];
    let a = r.hachureGap;
    a < 0 && (a = 4 * r.strokeWidth), a = Math.max(a, 0.1);
    let n = r.fillWeight;
    n < 0 && (n = r.strokeWidth / 2);
    const o = a / 4;
    for (const s of e) {
      const l = ya(s), c = l / a, h = Math.ceil(c) - 1, u = l - h * a, f = (s[0][0] + s[1][0]) / 2 - a / 4, d = Math.min(s[0][1], s[1][1]);
      for (let g = 0; g < h; g++) {
        const m = d + u + g * a, y = f - o + 2 * Math.random() * o, x = m - o + 2 * Math.random() * o, b = this.helper.ellipse(y, x, n, n, r);
        i.push(...b.ops);
      }
    }
    return { type: "fillSketch", ops: i };
  }
}
class iC {
  constructor(e) {
    this.helper = e;
  }
  fillPolygons(e, r) {
    const i = Xr(e, r);
    return { type: "fillSketch", ops: this.dashedLine(i, r) };
  }
  dashedLine(e, r) {
    const i = r.dashOffset < 0 ? r.hachureGap < 0 ? 4 * r.strokeWidth : r.hachureGap : r.dashOffset, a = r.dashGap < 0 ? r.hachureGap < 0 ? 4 * r.strokeWidth : r.hachureGap : r.dashGap, n = [];
    return e.forEach((o) => {
      const s = ya(o), l = Math.floor(s / (i + a)), c = (s + a - l * (i + a)) / 2;
      let h = o[0], u = o[1];
      h[0] > u[0] && (h = o[1], u = o[0]);
      const f = Math.atan((u[1] - h[1]) / (u[0] - h[0]));
      for (let d = 0; d < l; d++) {
        const g = d * (i + a), m = g + i, y = [h[0] + g * Math.cos(f) + c * Math.cos(f), h[1] + g * Math.sin(f) + c * Math.sin(f)], x = [h[0] + m * Math.cos(f) + c * Math.cos(f), h[1] + m * Math.sin(f) + c * Math.sin(f)];
        n.push(...this.helper.doubleLineOps(y[0], y[1], x[0], x[1], r));
      }
    }), n;
  }
}
class aC {
  constructor(e) {
    this.helper = e;
  }
  fillPolygons(e, r) {
    const i = r.hachureGap < 0 ? 4 * r.strokeWidth : r.hachureGap, a = r.zigzagOffset < 0 ? i : r.zigzagOffset, n = Xr(e, r = Object.assign({}, r, { hachureGap: i + a }));
    return { type: "fillSketch", ops: this.zigzagLines(n, a, r) };
  }
  zigzagLines(e, r, i) {
    const a = [];
    return e.forEach((n) => {
      const o = ya(n), s = Math.round(o / (2 * r));
      let l = n[0], c = n[1];
      l[0] > c[0] && (l = n[1], c = n[0]);
      const h = Math.atan((c[1] - l[1]) / (c[0] - l[0]));
      for (let u = 0; u < s; u++) {
        const f = 2 * u * r, d = 2 * (u + 1) * r, g = Math.sqrt(2 * Math.pow(r, 2)), m = [l[0] + f * Math.cos(h), l[1] + f * Math.sin(h)], y = [l[0] + d * Math.cos(h), l[1] + d * Math.sin(h)], x = [m[0] + g * Math.cos(h + Math.PI / 4), m[1] + g * Math.sin(h + Math.PI / 4)];
        a.push(...this.helper.doubleLineOps(m[0], m[1], x[0], x[1], i), ...this.helper.doubleLineOps(x[0], x[1], y[0], y[1], i));
      }
    }), a;
  }
}
const kt = {};
class nC {
  constructor(e) {
    this.seed = e;
  }
  next() {
    return this.seed ? (2 ** 31 - 1 & (this.seed = Math.imul(48271, this.seed))) / 2 ** 31 : Math.random();
  }
}
const sC = 0, Aa = 1, bo = 2, ri = { A: 7, a: 7, C: 6, c: 6, H: 1, h: 1, L: 2, l: 2, M: 2, m: 2, Q: 4, q: 4, S: 4, s: 4, T: 2, t: 2, V: 1, v: 1, Z: 0, z: 0 };
function Fa(t, e) {
  return t.type === e;
}
function ms(t) {
  const e = [], r = function(o) {
    const s = new Array();
    for (; o !== ""; ) if (o.match(/^([ \t\r\n,]+)/)) o = o.substr(RegExp.$1.length);
    else if (o.match(/^([aAcChHlLmMqQsStTvVzZ])/)) s[s.length] = { type: sC, text: RegExp.$1 }, o = o.substr(RegExp.$1.length);
    else {
      if (!o.match(/^(([-+]?[0-9]+(\.[0-9]*)?|[-+]?\.[0-9]+)([eE][-+]?[0-9]+)?)/)) return [];
      s[s.length] = { type: Aa, text: `${parseFloat(RegExp.$1)}` }, o = o.substr(RegExp.$1.length);
    }
    return s[s.length] = { type: bo, text: "" }, s;
  }(t);
  let i = "BOD", a = 0, n = r[a];
  for (; !Fa(n, bo); ) {
    let o = 0;
    const s = [];
    if (i === "BOD") {
      if (n.text !== "M" && n.text !== "m") return ms("M0,0" + t);
      a++, o = ri[n.text], i = n.text;
    } else Fa(n, Aa) ? o = ri[i] : (a++, o = ri[n.text], i = n.text);
    if (!(a + o < r.length)) throw new Error("Path data ended short");
    for (let l = a; l < a + o; l++) {
      const c = r[l];
      if (!Fa(c, Aa)) throw new Error("Param not a number: " + i + "," + c.text);
      s[s.length] = +c.text;
    }
    if (typeof ri[i] != "number") throw new Error("Bad segment: " + i);
    {
      const l = { key: i, data: s };
      e.push(l), a += o, n = r[a], i === "M" && (i = "L"), i === "m" && (i = "l");
    }
  }
  return e;
}
function _u(t) {
  let e = 0, r = 0, i = 0, a = 0;
  const n = [];
  for (const { key: o, data: s } of t) switch (o) {
    case "M":
      n.push({ key: "M", data: [...s] }), [e, r] = s, [i, a] = s;
      break;
    case "m":
      e += s[0], r += s[1], n.push({ key: "M", data: [e, r] }), i = e, a = r;
      break;
    case "L":
      n.push({ key: "L", data: [...s] }), [e, r] = s;
      break;
    case "l":
      e += s[0], r += s[1], n.push({ key: "L", data: [e, r] });
      break;
    case "C":
      n.push({ key: "C", data: [...s] }), e = s[4], r = s[5];
      break;
    case "c": {
      const l = s.map((c, h) => h % 2 ? c + r : c + e);
      n.push({ key: "C", data: l }), e = l[4], r = l[5];
      break;
    }
    case "Q":
      n.push({ key: "Q", data: [...s] }), e = s[2], r = s[3];
      break;
    case "q": {
      const l = s.map((c, h) => h % 2 ? c + r : c + e);
      n.push({ key: "Q", data: l }), e = l[2], r = l[3];
      break;
    }
    case "A":
      n.push({ key: "A", data: [...s] }), e = s[5], r = s[6];
      break;
    case "a":
      e += s[5], r += s[6], n.push({ key: "A", data: [s[0], s[1], s[2], s[3], s[4], e, r] });
      break;
    case "H":
      n.push({ key: "H", data: [...s] }), e = s[0];
      break;
    case "h":
      e += s[0], n.push({ key: "H", data: [e] });
      break;
    case "V":
      n.push({ key: "V", data: [...s] }), r = s[0];
      break;
    case "v":
      r += s[0], n.push({ key: "V", data: [r] });
      break;
    case "S":
      n.push({ key: "S", data: [...s] }), e = s[2], r = s[3];
      break;
    case "s": {
      const l = s.map((c, h) => h % 2 ? c + r : c + e);
      n.push({ key: "S", data: l }), e = l[2], r = l[3];
      break;
    }
    case "T":
      n.push({ key: "T", data: [...s] }), e = s[0], r = s[1];
      break;
    case "t":
      e += s[0], r += s[1], n.push({ key: "T", data: [e, r] });
      break;
    case "Z":
    case "z":
      n.push({ key: "Z", data: [] }), e = i, r = a;
  }
  return n;
}
function vu(t) {
  const e = [];
  let r = "", i = 0, a = 0, n = 0, o = 0, s = 0, l = 0;
  for (const { key: c, data: h } of t) {
    switch (c) {
      case "M":
        e.push({ key: "M", data: [...h] }), [i, a] = h, [n, o] = h;
        break;
      case "C":
        e.push({ key: "C", data: [...h] }), i = h[4], a = h[5], s = h[2], l = h[3];
        break;
      case "L":
        e.push({ key: "L", data: [...h] }), [i, a] = h;
        break;
      case "H":
        i = h[0], e.push({ key: "L", data: [i, a] });
        break;
      case "V":
        a = h[0], e.push({ key: "L", data: [i, a] });
        break;
      case "S": {
        let u = 0, f = 0;
        r === "C" || r === "S" ? (u = i + (i - s), f = a + (a - l)) : (u = i, f = a), e.push({ key: "C", data: [u, f, ...h] }), s = h[0], l = h[1], i = h[2], a = h[3];
        break;
      }
      case "T": {
        const [u, f] = h;
        let d = 0, g = 0;
        r === "Q" || r === "T" ? (d = i + (i - s), g = a + (a - l)) : (d = i, g = a);
        const m = i + 2 * (d - i) / 3, y = a + 2 * (g - a) / 3, x = u + 2 * (d - u) / 3, b = f + 2 * (g - f) / 3;
        e.push({ key: "C", data: [m, y, x, b, u, f] }), s = d, l = g, i = u, a = f;
        break;
      }
      case "Q": {
        const [u, f, d, g] = h, m = i + 2 * (u - i) / 3, y = a + 2 * (f - a) / 3, x = d + 2 * (u - d) / 3, b = g + 2 * (f - g) / 3;
        e.push({ key: "C", data: [m, y, x, b, d, g] }), s = u, l = f, i = d, a = g;
        break;
      }
      case "A": {
        const u = Math.abs(h[0]), f = Math.abs(h[1]), d = h[2], g = h[3], m = h[4], y = h[5], x = h[6];
        u === 0 || f === 0 ? (e.push({ key: "C", data: [i, a, y, x, y, x] }), i = y, a = x) : (i !== y || a !== x) && (wu(i, a, y, x, u, f, d, g, m).forEach(function(b) {
          e.push({ key: "C", data: b });
        }), i = y, a = x);
        break;
      }
      case "Z":
        e.push({ key: "Z", data: [] }), i = n, a = o;
    }
    r = c;
  }
  return e;
}
function dr(t, e, r) {
  return [t * Math.cos(r) - e * Math.sin(r), t * Math.sin(r) + e * Math.cos(r)];
}
function wu(t, e, r, i, a, n, o, s, l, c) {
  const h = (u = o, Math.PI * u / 180);
  var u;
  let f = [], d = 0, g = 0, m = 0, y = 0;
  if (c) [d, g, m, y] = c;
  else {
    [t, e] = dr(t, e, -h), [r, i] = dr(r, i, -h);
    const I = (t - r) / 2, F = (e - i) / 2;
    let M = I * I / (a * a) + F * F / (n * n);
    M > 1 && (M = Math.sqrt(M), a *= M, n *= M);
    const k = a * a, $ = n * n, T = k * $ - k * F * F - $ * I * I, P = k * F * F + $ * I * I, q = (s === l ? -1 : 1) * Math.sqrt(Math.abs(T / P));
    m = q * a * F / n + (t + r) / 2, y = q * -n * I / a + (e + i) / 2, d = Math.asin(parseFloat(((e - y) / n).toFixed(9))), g = Math.asin(parseFloat(((i - y) / n).toFixed(9))), t < m && (d = Math.PI - d), r < m && (g = Math.PI - g), d < 0 && (d = 2 * Math.PI + d), g < 0 && (g = 2 * Math.PI + g), l && d > g && (d -= 2 * Math.PI), !l && g > d && (g -= 2 * Math.PI);
  }
  let x = g - d;
  if (Math.abs(x) > 120 * Math.PI / 180) {
    const I = g, F = r, M = i;
    g = l && g > d ? d + 120 * Math.PI / 180 * 1 : d + 120 * Math.PI / 180 * -1, f = wu(r = m + a * Math.cos(g), i = y + n * Math.sin(g), F, M, a, n, o, 0, l, [g, I, m, y]);
  }
  x = g - d;
  const b = Math.cos(d), C = Math.sin(d), w = Math.cos(g), v = Math.sin(g), B = Math.tan(x / 4), L = 4 / 3 * a * B, S = 4 / 3 * n * B, D = [t, e], O = [t + L * C, e - S * b], A = [r + L * v, i - S * w], R = [r, i];
  if (O[0] = 2 * D[0] - O[0], O[1] = 2 * D[1] - O[1], c) return [O, A, R].concat(f);
  {
    f = [O, A, R].concat(f);
    const I = [];
    for (let F = 0; F < f.length; F += 3) {
      const M = dr(f[F][0], f[F][1], h), k = dr(f[F + 1][0], f[F + 1][1], h), $ = dr(f[F + 2][0], f[F + 2][1], h);
      I.push([M[0], M[1], k[0], k[1], $[0], $[1]]);
    }
    return I;
  }
}
const oC = { randOffset: function(t, e) {
  return V(t, e);
}, randOffsetWithRange: function(t, e, r) {
  return Yi(t, e, r);
}, ellipse: function(t, e, r, i, a) {
  const n = Su(r, i, a);
  return mn(t, e, a, n).opset;
}, doubleLineOps: function(t, e, r, i, a) {
  return de(t, e, r, i, a, !0);
} };
function ku(t, e, r, i, a) {
  return { type: "path", ops: de(t, e, r, i, a) };
}
function gi(t, e, r) {
  const i = (t || []).length;
  if (i > 2) {
    const a = [];
    for (let n = 0; n < i - 1; n++) a.push(...de(t[n][0], t[n][1], t[n + 1][0], t[n + 1][1], r));
    return e && a.push(...de(t[i - 1][0], t[i - 1][1], t[0][0], t[0][1], r)), { type: "path", ops: a };
  }
  return i === 2 ? ku(t[0][0], t[0][1], t[1][0], t[1][1], r) : { type: "path", ops: [] };
}
function lC(t, e, r, i, a) {
  return function(n, o) {
    return gi(n, !0, o);
  }([[t, e], [t + r, e], [t + r, e + i], [t, e + i]], a);
}
function Co(t, e) {
  if (t.length) {
    const r = typeof t[0][0] == "number" ? [t] : t, i = ii(r[0], 1 * (1 + 0.2 * e.roughness), e), a = e.disableMultiStroke ? [] : ii(r[0], 1.5 * (1 + 0.22 * e.roughness), wo(e));
    for (let n = 1; n < r.length; n++) {
      const o = r[n];
      if (o.length) {
        const s = ii(o, 1 * (1 + 0.2 * e.roughness), e), l = e.disableMultiStroke ? [] : ii(o, 1.5 * (1 + 0.22 * e.roughness), wo(e));
        for (const c of s) c.op !== "move" && i.push(c);
        for (const c of l) c.op !== "move" && a.push(c);
      }
    }
    return { type: "path", ops: i.concat(a) };
  }
  return { type: "path", ops: [] };
}
function Su(t, e, r) {
  const i = Math.sqrt(2 * Math.PI * Math.sqrt((Math.pow(t / 2, 2) + Math.pow(e / 2, 2)) / 2)), a = Math.ceil(Math.max(r.curveStepCount, r.curveStepCount / Math.sqrt(200) * i)), n = 2 * Math.PI / a;
  let o = Math.abs(t / 2), s = Math.abs(e / 2);
  const l = 1 - r.curveFitting;
  return o += V(o * l, r), s += V(s * l, r), { increment: n, rx: o, ry: s };
}
function mn(t, e, r, i) {
  const [a, n] = ko(i.increment, t, e, i.rx, i.ry, 1, i.increment * Yi(0.1, Yi(0.4, 1, r), r), r);
  let o = Gi(a, null, r);
  if (!r.disableMultiStroke && r.roughness !== 0) {
    const [s] = ko(i.increment, t, e, i.rx, i.ry, 1.5, 0, r), l = Gi(s, null, r);
    o = o.concat(l);
  }
  return { estimatedPoints: n, opset: { type: "path", ops: o } };
}
function _o(t, e, r, i, a, n, o, s, l) {
  const c = t, h = e;
  let u = Math.abs(r / 2), f = Math.abs(i / 2);
  u += V(0.01 * u, l), f += V(0.01 * f, l);
  let d = a, g = n;
  for (; d < 0; ) d += 2 * Math.PI, g += 2 * Math.PI;
  g - d > 2 * Math.PI && (d = 0, g = 2 * Math.PI);
  const m = 2 * Math.PI / l.curveStepCount, y = Math.min(m / 2, (g - d) / 2), x = So(y, c, h, u, f, d, g, 1, l);
  if (!l.disableMultiStroke) {
    const b = So(y, c, h, u, f, d, g, 1.5, l);
    x.push(...b);
  }
  return o && (s ? x.push(...de(c, h, c + u * Math.cos(d), h + f * Math.sin(d), l), ...de(c, h, c + u * Math.cos(g), h + f * Math.sin(g), l)) : x.push({ op: "lineTo", data: [c, h] }, { op: "lineTo", data: [c + u * Math.cos(d), h + f * Math.sin(d)] })), { type: "path", ops: x };
}
function vo(t, e) {
  const r = vu(_u(ms(t))), i = [];
  let a = [0, 0], n = [0, 0];
  for (const { key: o, data: s } of r) switch (o) {
    case "M":
      n = [s[0], s[1]], a = [s[0], s[1]];
      break;
    case "L":
      i.push(...de(n[0], n[1], s[0], s[1], e)), n = [s[0], s[1]];
      break;
    case "C": {
      const [l, c, h, u, f, d] = s;
      i.push(...cC(l, c, h, u, f, d, n, e)), n = [f, d];
      break;
    }
    case "Z":
      i.push(...de(n[0], n[1], a[0], a[1], e)), n = [a[0], a[1]];
  }
  return { type: "path", ops: i };
}
function $a(t, e) {
  const r = [];
  for (const i of t) if (i.length) {
    const a = e.maxRandomnessOffset || 0, n = i.length;
    if (n > 2) {
      r.push({ op: "move", data: [i[0][0] + V(a, e), i[0][1] + V(a, e)] });
      for (let o = 1; o < n; o++) r.push({ op: "lineTo", data: [i[o][0] + V(a, e), i[o][1] + V(a, e)] });
    }
  }
  return { type: "fillPath", ops: r };
}
function Ne(t, e) {
  return function(r, i) {
    let a = r.fillStyle || "hachure";
    if (!kt[a]) switch (a) {
      case "zigzag":
        kt[a] || (kt[a] = new tC(i));
        break;
      case "cross-hatch":
        kt[a] || (kt[a] = new eC(i));
        break;
      case "dots":
        kt[a] || (kt[a] = new rC(i));
        break;
      case "dashed":
        kt[a] || (kt[a] = new iC(i));
        break;
      case "zigzag-line":
        kt[a] || (kt[a] = new aC(i));
        break;
      default:
        a = "hachure", kt[a] || (kt[a] = new gs(i));
    }
    return kt[a];
  }(e, oC).fillPolygons(t, e);
}
function wo(t) {
  const e = Object.assign({}, t);
  return e.randomizer = void 0, t.seed && (e.seed = t.seed + 1), e;
}
function Tu(t) {
  return t.randomizer || (t.randomizer = new nC(t.seed || 0)), t.randomizer.next();
}
function Yi(t, e, r, i = 1) {
  return r.roughness * i * (Tu(r) * (e - t) + t);
}
function V(t, e, r = 1) {
  return Yi(-t, t, e, r);
}
function de(t, e, r, i, a, n = !1) {
  const o = n ? a.disableMultiStrokeFill : a.disableMultiStroke, s = yn(t, e, r, i, a, !0, !1);
  if (o) return s;
  const l = yn(t, e, r, i, a, !0, !0);
  return s.concat(l);
}
function yn(t, e, r, i, a, n, o) {
  const s = Math.pow(t - r, 2) + Math.pow(e - i, 2), l = Math.sqrt(s);
  let c = 1;
  c = l < 200 ? 1 : l > 500 ? 0.4 : -16668e-7 * l + 1.233334;
  let h = a.maxRandomnessOffset || 0;
  h * h * 100 > s && (h = l / 10);
  const u = h / 2, f = 0.2 + 0.2 * Tu(a);
  let d = a.bowing * a.maxRandomnessOffset * (i - e) / 200, g = a.bowing * a.maxRandomnessOffset * (t - r) / 200;
  d = V(d, a, c), g = V(g, a, c);
  const m = [], y = () => V(u, a, c), x = () => V(h, a, c), b = a.preserveVertices;
  return o ? m.push({ op: "move", data: [t + (b ? 0 : y()), e + (b ? 0 : y())] }) : m.push({ op: "move", data: [t + (b ? 0 : V(h, a, c)), e + (b ? 0 : V(h, a, c))] }), o ? m.push({ op: "bcurveTo", data: [d + t + (r - t) * f + y(), g + e + (i - e) * f + y(), d + t + 2 * (r - t) * f + y(), g + e + 2 * (i - e) * f + y(), r + (b ? 0 : y()), i + (b ? 0 : y())] }) : m.push({ op: "bcurveTo", data: [d + t + (r - t) * f + x(), g + e + (i - e) * f + x(), d + t + 2 * (r - t) * f + x(), g + e + 2 * (i - e) * f + x(), r + (b ? 0 : x()), i + (b ? 0 : x())] }), m;
}
function ii(t, e, r) {
  if (!t.length) return [];
  const i = [];
  i.push([t[0][0] + V(e, r), t[0][1] + V(e, r)]), i.push([t[0][0] + V(e, r), t[0][1] + V(e, r)]);
  for (let a = 1; a < t.length; a++) i.push([t[a][0] + V(e, r), t[a][1] + V(e, r)]), a === t.length - 1 && i.push([t[a][0] + V(e, r), t[a][1] + V(e, r)]);
  return Gi(i, null, r);
}
function Gi(t, e, r) {
  const i = t.length, a = [];
  if (i > 3) {
    const n = [], o = 1 - r.curveTightness;
    a.push({ op: "move", data: [t[1][0], t[1][1]] });
    for (let s = 1; s + 2 < i; s++) {
      const l = t[s];
      n[0] = [l[0], l[1]], n[1] = [l[0] + (o * t[s + 1][0] - o * t[s - 1][0]) / 6, l[1] + (o * t[s + 1][1] - o * t[s - 1][1]) / 6], n[2] = [t[s + 1][0] + (o * t[s][0] - o * t[s + 2][0]) / 6, t[s + 1][1] + (o * t[s][1] - o * t[s + 2][1]) / 6], n[3] = [t[s + 1][0], t[s + 1][1]], a.push({ op: "bcurveTo", data: [n[1][0], n[1][1], n[2][0], n[2][1], n[3][0], n[3][1]] });
    }
  } else i === 3 ? (a.push({ op: "move", data: [t[1][0], t[1][1]] }), a.push({ op: "bcurveTo", data: [t[1][0], t[1][1], t[2][0], t[2][1], t[2][0], t[2][1]] })) : i === 2 && a.push(...yn(t[0][0], t[0][1], t[1][0], t[1][1], r, !0, !0));
  return a;
}
function ko(t, e, r, i, a, n, o, s) {
  const l = [], c = [];
  if (s.roughness === 0) {
    t /= 4, c.push([e + i * Math.cos(-t), r + a * Math.sin(-t)]);
    for (let h = 0; h <= 2 * Math.PI; h += t) {
      const u = [e + i * Math.cos(h), r + a * Math.sin(h)];
      l.push(u), c.push(u);
    }
    c.push([e + i * Math.cos(0), r + a * Math.sin(0)]), c.push([e + i * Math.cos(t), r + a * Math.sin(t)]);
  } else {
    const h = V(0.5, s) - Math.PI / 2;
    c.push([V(n, s) + e + 0.9 * i * Math.cos(h - t), V(n, s) + r + 0.9 * a * Math.sin(h - t)]);
    const u = 2 * Math.PI + h - 0.01;
    for (let f = h; f < u; f += t) {
      const d = [V(n, s) + e + i * Math.cos(f), V(n, s) + r + a * Math.sin(f)];
      l.push(d), c.push(d);
    }
    c.push([V(n, s) + e + i * Math.cos(h + 2 * Math.PI + 0.5 * o), V(n, s) + r + a * Math.sin(h + 2 * Math.PI + 0.5 * o)]), c.push([V(n, s) + e + 0.98 * i * Math.cos(h + o), V(n, s) + r + 0.98 * a * Math.sin(h + o)]), c.push([V(n, s) + e + 0.9 * i * Math.cos(h + 0.5 * o), V(n, s) + r + 0.9 * a * Math.sin(h + 0.5 * o)]);
  }
  return [c, l];
}
function So(t, e, r, i, a, n, o, s, l) {
  const c = n + V(0.1, l), h = [];
  h.push([V(s, l) + e + 0.9 * i * Math.cos(c - t), V(s, l) + r + 0.9 * a * Math.sin(c - t)]);
  for (let u = c; u <= o; u += t) h.push([V(s, l) + e + i * Math.cos(u), V(s, l) + r + a * Math.sin(u)]);
  return h.push([e + i * Math.cos(o), r + a * Math.sin(o)]), h.push([e + i * Math.cos(o), r + a * Math.sin(o)]), Gi(h, null, l);
}
function cC(t, e, r, i, a, n, o, s) {
  const l = [], c = [s.maxRandomnessOffset || 1, (s.maxRandomnessOffset || 1) + 0.3];
  let h = [0, 0];
  const u = s.disableMultiStroke ? 1 : 2, f = s.preserveVertices;
  for (let d = 0; d < u; d++) d === 0 ? l.push({ op: "move", data: [o[0], o[1]] }) : l.push({ op: "move", data: [o[0] + (f ? 0 : V(c[0], s)), o[1] + (f ? 0 : V(c[0], s))] }), h = f ? [a, n] : [a + V(c[d], s), n + V(c[d], s)], l.push({ op: "bcurveTo", data: [t + V(c[d], s), e + V(c[d], s), r + V(c[d], s), i + V(c[d], s), h[0], h[1]] });
  return l;
}
function pr(t) {
  return [...t];
}
function To(t, e = 0) {
  const r = t.length;
  if (r < 3) throw new Error("A curve must have at least three points.");
  const i = [];
  if (r === 3) i.push(pr(t[0]), pr(t[1]), pr(t[2]), pr(t[2]));
  else {
    const a = [];
    a.push(t[0], t[0]);
    for (let s = 1; s < t.length; s++) a.push(t[s]), s === t.length - 1 && a.push(t[s]);
    const n = [], o = 1 - e;
    i.push(pr(a[0]));
    for (let s = 1; s + 2 < a.length; s++) {
      const l = a[s];
      n[0] = [l[0], l[1]], n[1] = [l[0] + (o * a[s + 1][0] - o * a[s - 1][0]) / 6, l[1] + (o * a[s + 1][1] - o * a[s - 1][1]) / 6], n[2] = [a[s + 1][0] + (o * a[s][0] - o * a[s + 2][0]) / 6, a[s + 1][1] + (o * a[s][1] - o * a[s + 2][1]) / 6], n[3] = [a[s + 1][0], a[s + 1][1]], i.push(n[1], n[2], n[3]);
    }
  }
  return i;
}
function mi(t, e) {
  return Math.pow(t[0] - e[0], 2) + Math.pow(t[1] - e[1], 2);
}
function hC(t, e, r) {
  const i = mi(e, r);
  if (i === 0) return mi(t, e);
  let a = ((t[0] - e[0]) * (r[0] - e[0]) + (t[1] - e[1]) * (r[1] - e[1])) / i;
  return a = Math.max(0, Math.min(1, a)), mi(t, _e(e, r, a));
}
function _e(t, e, r) {
  return [t[0] + (e[0] - t[0]) * r, t[1] + (e[1] - t[1]) * r];
}
function xn(t, e, r, i) {
  const a = i || [];
  if (function(s, l) {
    const c = s[l + 0], h = s[l + 1], u = s[l + 2], f = s[l + 3];
    let d = 3 * h[0] - 2 * c[0] - f[0];
    d *= d;
    let g = 3 * h[1] - 2 * c[1] - f[1];
    g *= g;
    let m = 3 * u[0] - 2 * f[0] - c[0];
    m *= m;
    let y = 3 * u[1] - 2 * f[1] - c[1];
    return y *= y, d < m && (d = m), g < y && (g = y), d + g;
  }(t, e) < r) {
    const s = t[e + 0];
    a.length ? (n = a[a.length - 1], o = s, Math.sqrt(mi(n, o)) > 1 && a.push(s)) : a.push(s), a.push(t[e + 3]);
  } else {
    const l = t[e + 0], c = t[e + 1], h = t[e + 2], u = t[e + 3], f = _e(l, c, 0.5), d = _e(c, h, 0.5), g = _e(h, u, 0.5), m = _e(f, d, 0.5), y = _e(d, g, 0.5), x = _e(m, y, 0.5);
    xn([l, f, m, x], 0, r, a), xn([x, y, g, u], 0, r, a);
  }
  var n, o;
  return a;
}
function uC(t, e) {
  return Ui(t, 0, t.length, e);
}
function Ui(t, e, r, i, a) {
  const n = a || [], o = t[e], s = t[r - 1];
  let l = 0, c = 1;
  for (let h = e + 1; h < r - 1; ++h) {
    const u = hC(t[h], o, s);
    u > l && (l = u, c = h);
  }
  return Math.sqrt(l) > i ? (Ui(t, e, c + 1, i, n), Ui(t, c, r, i, n)) : (n.length || n.push(o), n.push(s)), n;
}
function Ea(t, e = 0.15, r) {
  const i = [], a = (t.length - 1) / 3;
  for (let n = 0; n < a; n++)
    xn(t, 3 * n, e, i);
  return r && r > 0 ? Ui(i, 0, i.length, r) : i;
}
const Mt = "none";
class Xi {
  constructor(e) {
    this.defaultOptions = { maxRandomnessOffset: 2, roughness: 1, bowing: 1, stroke: "#000", strokeWidth: 1, curveTightness: 0, curveFitting: 0.95, curveStepCount: 9, fillStyle: "hachure", fillWeight: -1, hachureAngle: -41, hachureGap: -1, dashOffset: -1, dashGap: -1, zigzagOffset: -1, seed: 0, disableMultiStroke: !1, disableMultiStrokeFill: !1, preserveVertices: !1, fillShapeRoughnessGain: 0.8 }, this.config = e || {}, this.config.options && (this.defaultOptions = this._o(this.config.options));
  }
  static newSeed() {
    return Math.floor(Math.random() * 2 ** 31);
  }
  _o(e) {
    return e ? Object.assign({}, this.defaultOptions, e) : this.defaultOptions;
  }
  _d(e, r, i) {
    return { shape: e, sets: r || [], options: i || this.defaultOptions };
  }
  line(e, r, i, a, n) {
    const o = this._o(n);
    return this._d("line", [ku(e, r, i, a, o)], o);
  }
  rectangle(e, r, i, a, n) {
    const o = this._o(n), s = [], l = lC(e, r, i, a, o);
    if (o.fill) {
      const c = [[e, r], [e + i, r], [e + i, r + a], [e, r + a]];
      o.fillStyle === "solid" ? s.push($a([c], o)) : s.push(Ne([c], o));
    }
    return o.stroke !== Mt && s.push(l), this._d("rectangle", s, o);
  }
  ellipse(e, r, i, a, n) {
    const o = this._o(n), s = [], l = Su(i, a, o), c = mn(e, r, o, l);
    if (o.fill) if (o.fillStyle === "solid") {
      const h = mn(e, r, o, l).opset;
      h.type = "fillPath", s.push(h);
    } else s.push(Ne([c.estimatedPoints], o));
    return o.stroke !== Mt && s.push(c.opset), this._d("ellipse", s, o);
  }
  circle(e, r, i, a) {
    const n = this.ellipse(e, r, i, i, a);
    return n.shape = "circle", n;
  }
  linearPath(e, r) {
    const i = this._o(r);
    return this._d("linearPath", [gi(e, !1, i)], i);
  }
  arc(e, r, i, a, n, o, s = !1, l) {
    const c = this._o(l), h = [], u = _o(e, r, i, a, n, o, s, !0, c);
    if (s && c.fill) if (c.fillStyle === "solid") {
      const f = Object.assign({}, c);
      f.disableMultiStroke = !0;
      const d = _o(e, r, i, a, n, o, !0, !1, f);
      d.type = "fillPath", h.push(d);
    } else h.push(function(f, d, g, m, y, x, b) {
      const C = f, w = d;
      let v = Math.abs(g / 2), B = Math.abs(m / 2);
      v += V(0.01 * v, b), B += V(0.01 * B, b);
      let L = y, S = x;
      for (; L < 0; ) L += 2 * Math.PI, S += 2 * Math.PI;
      S - L > 2 * Math.PI && (L = 0, S = 2 * Math.PI);
      const D = (S - L) / b.curveStepCount, O = [];
      for (let A = L; A <= S; A += D) O.push([C + v * Math.cos(A), w + B * Math.sin(A)]);
      return O.push([C + v * Math.cos(S), w + B * Math.sin(S)]), O.push([C, w]), Ne([O], b);
    }(e, r, i, a, n, o, c));
    return c.stroke !== Mt && h.push(u), this._d("arc", h, c);
  }
  curve(e, r) {
    const i = this._o(r), a = [], n = Co(e, i);
    if (i.fill && i.fill !== Mt) if (i.fillStyle === "solid") {
      const o = Co(e, Object.assign(Object.assign({}, i), { disableMultiStroke: !0, roughness: i.roughness ? i.roughness + i.fillShapeRoughnessGain : 0 }));
      a.push({ type: "fillPath", ops: this._mergedShape(o.ops) });
    } else {
      const o = [], s = e;
      if (s.length) {
        const l = typeof s[0][0] == "number" ? [s] : s;
        for (const c of l) c.length < 3 ? o.push(...c) : c.length === 3 ? o.push(...Ea(To([c[0], c[0], c[1], c[2]]), 10, (1 + i.roughness) / 2)) : o.push(...Ea(To(c), 10, (1 + i.roughness) / 2));
      }
      o.length && a.push(Ne([o], i));
    }
    return i.stroke !== Mt && a.push(n), this._d("curve", a, i);
  }
  polygon(e, r) {
    const i = this._o(r), a = [], n = gi(e, !0, i);
    return i.fill && (i.fillStyle === "solid" ? a.push($a([e], i)) : a.push(Ne([e], i))), i.stroke !== Mt && a.push(n), this._d("polygon", a, i);
  }
  path(e, r) {
    const i = this._o(r), a = [];
    if (!e) return this._d("path", a, i);
    e = (e || "").replace(/\n/g, " ").replace(/(-\s)/g, "-").replace("/(ss)/g", " ");
    const n = i.fill && i.fill !== "transparent" && i.fill !== Mt, o = i.stroke !== Mt, s = !!(i.simplification && i.simplification < 1), l = function(h, u, f) {
      const d = vu(_u(ms(h))), g = [];
      let m = [], y = [0, 0], x = [];
      const b = () => {
        x.length >= 4 && m.push(...Ea(x, u)), x = [];
      }, C = () => {
        b(), m.length && (g.push(m), m = []);
      };
      for (const { key: v, data: B } of d) switch (v) {
        case "M":
          C(), y = [B[0], B[1]], m.push(y);
          break;
        case "L":
          b(), m.push([B[0], B[1]]);
          break;
        case "C":
          if (!x.length) {
            const L = m.length ? m[m.length - 1] : y;
            x.push([L[0], L[1]]);
          }
          x.push([B[0], B[1]]), x.push([B[2], B[3]]), x.push([B[4], B[5]]);
          break;
        case "Z":
          b(), m.push([y[0], y[1]]);
      }
      if (C(), !f) return g;
      const w = [];
      for (const v of g) {
        const B = uC(v, f);
        B.length && w.push(B);
      }
      return w;
    }(e, 1, s ? 4 - 4 * (i.simplification || 1) : (1 + i.roughness) / 2), c = vo(e, i);
    if (n) if (i.fillStyle === "solid") if (l.length === 1) {
      const h = vo(e, Object.assign(Object.assign({}, i), { disableMultiStroke: !0, roughness: i.roughness ? i.roughness + i.fillShapeRoughnessGain : 0 }));
      a.push({ type: "fillPath", ops: this._mergedShape(h.ops) });
    } else a.push($a(l, i));
    else a.push(Ne(l, i));
    return o && (s ? l.forEach((h) => {
      a.push(gi(h, !1, i));
    }) : a.push(c)), this._d("path", a, i);
  }
  opsToPath(e, r) {
    let i = "";
    for (const a of e.ops) {
      const n = typeof r == "number" && r >= 0 ? a.data.map((o) => +o.toFixed(r)) : a.data;
      switch (a.op) {
        case "move":
          i += `M${n[0]} ${n[1]} `;
          break;
        case "bcurveTo":
          i += `C${n[0]} ${n[1]}, ${n[2]} ${n[3]}, ${n[4]} ${n[5]} `;
          break;
        case "lineTo":
          i += `L${n[0]} ${n[1]} `;
      }
    }
    return i.trim();
  }
  toPaths(e) {
    const r = e.sets || [], i = e.options || this.defaultOptions, a = [];
    for (const n of r) {
      let o = null;
      switch (n.type) {
        case "path":
          o = { d: this.opsToPath(n), stroke: i.stroke, strokeWidth: i.strokeWidth, fill: Mt };
          break;
        case "fillPath":
          o = { d: this.opsToPath(n), stroke: Mt, strokeWidth: 0, fill: i.fill || Mt };
          break;
        case "fillSketch":
          o = this.fillSketch(n, i);
      }
      o && a.push(o);
    }
    return a;
  }
  fillSketch(e, r) {
    let i = r.fillWeight;
    return i < 0 && (i = r.strokeWidth / 2), { d: this.opsToPath(e), stroke: r.fill || Mt, strokeWidth: i, fill: Mt };
  }
  _mergedShape(e) {
    return e.filter((r, i) => i === 0 || r.op !== "move");
  }
}
class fC {
  constructor(e, r) {
    this.canvas = e, this.ctx = this.canvas.getContext("2d"), this.gen = new Xi(r);
  }
  draw(e) {
    const r = e.sets || [], i = e.options || this.getDefaultOptions(), a = this.ctx, n = e.options.fixedDecimalPlaceDigits;
    for (const o of r) switch (o.type) {
      case "path":
        a.save(), a.strokeStyle = i.stroke === "none" ? "transparent" : i.stroke, a.lineWidth = i.strokeWidth, i.strokeLineDash && a.setLineDash(i.strokeLineDash), i.strokeLineDashOffset && (a.lineDashOffset = i.strokeLineDashOffset), this._drawToContext(a, o, n), a.restore();
        break;
      case "fillPath": {
        a.save(), a.fillStyle = i.fill || "";
        const s = e.shape === "curve" || e.shape === "polygon" || e.shape === "path" ? "evenodd" : "nonzero";
        this._drawToContext(a, o, n, s), a.restore();
        break;
      }
      case "fillSketch":
        this.fillSketch(a, o, i);
    }
  }
  fillSketch(e, r, i) {
    let a = i.fillWeight;
    a < 0 && (a = i.strokeWidth / 2), e.save(), i.fillLineDash && e.setLineDash(i.fillLineDash), i.fillLineDashOffset && (e.lineDashOffset = i.fillLineDashOffset), e.strokeStyle = i.fill || "", e.lineWidth = a, this._drawToContext(e, r, i.fixedDecimalPlaceDigits), e.restore();
  }
  _drawToContext(e, r, i, a = "nonzero") {
    e.beginPath();
    for (const n of r.ops) {
      const o = typeof i == "number" && i >= 0 ? n.data.map((s) => +s.toFixed(i)) : n.data;
      switch (n.op) {
        case "move":
          e.moveTo(o[0], o[1]);
          break;
        case "bcurveTo":
          e.bezierCurveTo(o[0], o[1], o[2], o[3], o[4], o[5]);
          break;
        case "lineTo":
          e.lineTo(o[0], o[1]);
      }
    }
    r.type === "fillPath" ? e.fill(a) : e.stroke();
  }
  get generator() {
    return this.gen;
  }
  getDefaultOptions() {
    return this.gen.defaultOptions;
  }
  line(e, r, i, a, n) {
    const o = this.gen.line(e, r, i, a, n);
    return this.draw(o), o;
  }
  rectangle(e, r, i, a, n) {
    const o = this.gen.rectangle(e, r, i, a, n);
    return this.draw(o), o;
  }
  ellipse(e, r, i, a, n) {
    const o = this.gen.ellipse(e, r, i, a, n);
    return this.draw(o), o;
  }
  circle(e, r, i, a) {
    const n = this.gen.circle(e, r, i, a);
    return this.draw(n), n;
  }
  linearPath(e, r) {
    const i = this.gen.linearPath(e, r);
    return this.draw(i), i;
  }
  polygon(e, r) {
    const i = this.gen.polygon(e, r);
    return this.draw(i), i;
  }
  arc(e, r, i, a, n, o, s = !1, l) {
    const c = this.gen.arc(e, r, i, a, n, o, s, l);
    return this.draw(c), c;
  }
  curve(e, r) {
    const i = this.gen.curve(e, r);
    return this.draw(i), i;
  }
  path(e, r) {
    const i = this.gen.path(e, r);
    return this.draw(i), i;
  }
}
const ai = "http://www.w3.org/2000/svg";
class dC {
  constructor(e, r) {
    this.svg = e, this.gen = new Xi(r);
  }
  draw(e) {
    const r = e.sets || [], i = e.options || this.getDefaultOptions(), a = this.svg.ownerDocument || window.document, n = a.createElementNS(ai, "g"), o = e.options.fixedDecimalPlaceDigits;
    for (const s of r) {
      let l = null;
      switch (s.type) {
        case "path":
          l = a.createElementNS(ai, "path"), l.setAttribute("d", this.opsToPath(s, o)), l.setAttribute("stroke", i.stroke), l.setAttribute("stroke-width", i.strokeWidth + ""), l.setAttribute("fill", "none"), i.strokeLineDash && l.setAttribute("stroke-dasharray", i.strokeLineDash.join(" ").trim()), i.strokeLineDashOffset && l.setAttribute("stroke-dashoffset", `${i.strokeLineDashOffset}`);
          break;
        case "fillPath":
          l = a.createElementNS(ai, "path"), l.setAttribute("d", this.opsToPath(s, o)), l.setAttribute("stroke", "none"), l.setAttribute("stroke-width", "0"), l.setAttribute("fill", i.fill || ""), e.shape !== "curve" && e.shape !== "polygon" || l.setAttribute("fill-rule", "evenodd");
          break;
        case "fillSketch":
          l = this.fillSketch(a, s, i);
      }
      l && n.appendChild(l);
    }
    return n;
  }
  fillSketch(e, r, i) {
    let a = i.fillWeight;
    a < 0 && (a = i.strokeWidth / 2);
    const n = e.createElementNS(ai, "path");
    return n.setAttribute("d", this.opsToPath(r, i.fixedDecimalPlaceDigits)), n.setAttribute("stroke", i.fill || ""), n.setAttribute("stroke-width", a + ""), n.setAttribute("fill", "none"), i.fillLineDash && n.setAttribute("stroke-dasharray", i.fillLineDash.join(" ").trim()), i.fillLineDashOffset && n.setAttribute("stroke-dashoffset", `${i.fillLineDashOffset}`), n;
  }
  get generator() {
    return this.gen;
  }
  getDefaultOptions() {
    return this.gen.defaultOptions;
  }
  opsToPath(e, r) {
    return this.gen.opsToPath(e, r);
  }
  line(e, r, i, a, n) {
    const o = this.gen.line(e, r, i, a, n);
    return this.draw(o);
  }
  rectangle(e, r, i, a, n) {
    const o = this.gen.rectangle(e, r, i, a, n);
    return this.draw(o);
  }
  ellipse(e, r, i, a, n) {
    const o = this.gen.ellipse(e, r, i, a, n);
    return this.draw(o);
  }
  circle(e, r, i, a) {
    const n = this.gen.circle(e, r, i, a);
    return this.draw(n);
  }
  linearPath(e, r) {
    const i = this.gen.linearPath(e, r);
    return this.draw(i);
  }
  polygon(e, r) {
    const i = this.gen.polygon(e, r);
    return this.draw(i);
  }
  arc(e, r, i, a, n, o, s = !1, l) {
    const c = this.gen.arc(e, r, i, a, n, o, s, l);
    return this.draw(c);
  }
  curve(e, r) {
    const i = this.gen.curve(e, r);
    return this.draw(i);
  }
  path(e, r) {
    const i = this.gen.path(e, r);
    return this.draw(i);
  }
}
var H = { canvas: (t, e) => new fC(t, e), svg: (t, e) => new dC(t, e), generator: (t) => new Xi(t), newSeed: () => Xi.newSeed() }, Q = /* @__PURE__ */ p(async (t, e, r) => {
  let i;
  const a = e.useHtmlLabels || ft(it()?.htmlLabels);
  r ? i = r : i = "node default";
  const n = t.insert("g").attr("class", i).attr("id", e.domId || e.id), o = n.insert("g").attr("class", "label").attr("style", vt(e.labelStyle));
  let s;
  e.label === void 0 ? s = "" : s = typeof e.label == "string" ? e.label : e.label[0];
  const l = await me(o, Me(Ie(s), it()), {
    useHtmlLabels: a,
    width: e.width || it().flowchart?.wrappingWidth,
    // @ts-expect-error -- This is currently not used. Should this be `classes` instead?
    cssClasses: "markdown-node-label",
    style: e.labelStyle,
    addSvgBackground: !!e.icon || !!e.img
  });
  let c = l.getBBox();
  const h = (e?.padding ?? 0) / 2;
  if (a) {
    const u = l.children[0], f = et(l), d = u.getElementsByTagName("img");
    if (d) {
      const g = s.replace(/<img[^>]*>/g, "").trim() === "";
      await Promise.all(
        [...d].map(
          (m) => new Promise((y) => {
            function x() {
              if (m.style.display = "flex", m.style.flexDirection = "column", g) {
                const b = it().fontSize ? it().fontSize : window.getComputedStyle(document.body).fontSize, C = 5, [w = Jo.fontSize] = pa(b), v = w * C + "px";
                m.style.minWidth = v, m.style.maxWidth = v;
              } else
                m.style.width = "100%";
              y(m);
            }
            p(x, "setupImage"), setTimeout(() => {
              m.complete && x();
            }), m.addEventListener("error", x), m.addEventListener("load", x);
          })
        )
      );
    }
    c = u.getBoundingClientRect(), f.attr("width", c.width), f.attr("height", c.height);
  }
  return a ? o.attr("transform", "translate(" + -c.width / 2 + ", " + -c.height / 2 + ")") : o.attr("transform", "translate(0, " + -c.height / 2 + ")"), e.centerLabel && o.attr("transform", "translate(" + -c.width / 2 + ", " + -c.height / 2 + ")"), o.insert("rect", ":first-child"), { shapeSvg: n, bbox: c, halfPadding: h, label: o };
}, "labelHelper"), Oa = /* @__PURE__ */ p(async (t, e, r) => {
  const i = r.useHtmlLabels || ft(it()?.flowchart?.htmlLabels), a = t.insert("g").attr("class", "label").attr("style", r.labelStyle || ""), n = await me(a, Me(Ie(e), it()), {
    useHtmlLabels: i,
    width: r.width || it()?.flowchart?.wrappingWidth,
    style: r.labelStyle,
    addSvgBackground: !!r.icon || !!r.img
  });
  let o = n.getBBox();
  const s = r.padding / 2;
  if (ft(it()?.flowchart?.htmlLabels)) {
    const l = n.children[0], c = et(n);
    o = l.getBoundingClientRect(), c.attr("width", o.width), c.attr("height", o.height);
  }
  return i ? a.attr("transform", "translate(" + -o.width / 2 + ", " + -o.height / 2 + ")") : a.attr("transform", "translate(0, " + -o.height / 2 + ")"), r.centerLabel && a.attr("transform", "translate(" + -o.width / 2 + ", " + -o.height / 2 + ")"), a.insert("rect", ":first-child"), { shapeSvg: t, bbox: o, halfPadding: s, label: a };
}, "insertLabel"), Y = /* @__PURE__ */ p((t, e) => {
  const r = e.node().getBBox();
  t.width = r.width, t.height = r.height;
}, "updateNodeBounds"), K = /* @__PURE__ */ p((t, e) => (t.look === "handDrawn" ? "rough-node" : "node") + " " + t.cssClasses + " " + (e || ""), "getNodeClasses");
function rt(t) {
  const e = t.map((r, i) => `${i === 0 ? "M" : "L"}${r.x},${r.y}`);
  return e.push("Z"), e.join(" ");
}
p(rt, "createPathFromPoints");
function pe(t, e, r, i, a, n) {
  const o = [], l = r - t, c = i - e, h = l / n, u = 2 * Math.PI / h, f = e + c / 2;
  for (let d = 0; d <= 50; d++) {
    const g = d / 50, m = t + g * l, y = f + a * Math.sin(u * (m - t));
    o.push({ x: m, y });
  }
  return o;
}
p(pe, "generateFullSineWavePoints");
function ys(t, e, r, i, a, n) {
  const o = [], s = a * Math.PI / 180, h = (n * Math.PI / 180 - s) / (i - 1);
  for (let u = 0; u < i; u++) {
    const f = s + u * h, d = t + r * Math.cos(f), g = e + r * Math.sin(f);
    o.push({ x: -d, y: -g });
  }
  return o;
}
p(ys, "generateCirclePoints");
var pC = /* @__PURE__ */ p((t, e) => {
  var r = t.x, i = t.y, a = e.x - r, n = e.y - i, o = t.width / 2, s = t.height / 2, l, c;
  return Math.abs(n) * o > Math.abs(a) * s ? (n < 0 && (s = -s), l = n === 0 ? 0 : s * a / n, c = s) : (a < 0 && (o = -o), l = o, c = a === 0 ? 0 : o * n / a), { x: r + l, y: i + c };
}, "intersectRect"), sr = pC;
function Bu(t, e) {
  e && t.attr("style", e);
}
p(Bu, "applyStyle");
async function Lu(t) {
  const e = et(document.createElementNS("http://www.w3.org/2000/svg", "foreignObject")), r = e.append("xhtml:div");
  let i = t.label;
  t.label && Ke(t.label) && (i = await $n(t.label.replace(ir.lineBreakRegex, `
`), it()));
  const a = t.isNode ? "nodeLabel" : "edgeLabel";
  return r.html(
    '<span class="' + a + '" ' + (t.labelStyle ? 'style="' + t.labelStyle + '"' : "") + // codeql [js/html-constructed-from-input] : false positive
    ">" + i + "</span>"
  ), Bu(r, t.labelStyle), r.style("display", "inline-block"), r.style("padding-right", "1px"), r.style("white-space", "nowrap"), r.attr("xmlns", "http://www.w3.org/1999/xhtml"), e.node();
}
p(Lu, "addHtmlLabel");
var gC = /* @__PURE__ */ p(async (t, e, r, i) => {
  let a = t || "";
  if (typeof a == "object" && (a = a[0]), ft(it().flowchart.htmlLabels)) {
    a = a.replace(/\\n|\n/g, "<br />"), E.info("vertexText" + a);
    const n = {
      isNode: i,
      label: Ie(a).replace(
        /fa[blrs]?:fa-[\w-]+/g,
        (s) => `<i class='${s.replace(":", " ")}'></i>`
      ),
      labelStyle: e && e.replace("fill:", "color:")
    };
    return await Lu(n);
  } else {
    const n = document.createElementNS("http://www.w3.org/2000/svg", "text");
    n.setAttribute("style", e.replace("color:", "fill:"));
    let o = [];
    typeof a == "string" ? o = a.split(/\\n|\n|<br\s*\/?>/gi) : Array.isArray(a) ? o = a : o = [];
    for (const s of o) {
      const l = document.createElementNS("http://www.w3.org/2000/svg", "tspan");
      l.setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve"), l.setAttribute("dy", "1em"), l.setAttribute("x", "0"), r ? l.setAttribute("class", "title-row") : l.setAttribute("class", "row"), l.textContent = s.trim(), n.appendChild(l);
    }
    return n;
  }
}, "createLabel"), Be = gC, ae = /* @__PURE__ */ p((t, e, r, i, a) => [
  "M",
  t + a,
  e,
  // Move to the first point
  "H",
  t + r - a,
  // Draw horizontal line to the beginning of the right corner
  "A",
  a,
  a,
  0,
  0,
  1,
  t + r,
  e + a,
  // Draw arc to the right top corner
  "V",
  e + i - a,
  // Draw vertical line down to the beginning of the right bottom corner
  "A",
  a,
  a,
  0,
  0,
  1,
  t + r - a,
  e + i,
  // Draw arc to the right bottom corner
  "H",
  t + a,
  // Draw horizontal line to the beginning of the left bottom corner
  "A",
  a,
  a,
  0,
  0,
  1,
  t,
  e + i - a,
  // Draw arc to the left bottom corner
  "V",
  e + a,
  // Draw vertical line up to the beginning of the left top corner
  "A",
  a,
  a,
  0,
  0,
  1,
  t + a,
  e,
  // Draw arc to the left top corner
  "Z"
  // Close the path
].join(" "), "createRoundedRectPathD"), mC = /* @__PURE__ */ p((t) => {
  const { handDrawnSeed: e } = it();
  return {
    fill: t,
    hachureAngle: 120,
    // angle of hachure,
    hachureGap: 4,
    fillWeight: 2,
    roughness: 0.7,
    stroke: t,
    seed: e
  };
}, "solidStateFill"), or = /* @__PURE__ */ p((t) => {
  const e = yC([...t.cssCompiledStyles || [], ...t.cssStyles || []]);
  return { stylesMap: e, stylesArray: [...e] };
}, "compileStyles"), yC = /* @__PURE__ */ p((t) => {
  const e = /* @__PURE__ */ new Map();
  return t.forEach((r) => {
    const [i, a] = r.split(":");
    e.set(i.trim(), a?.trim());
  }), e;
}, "styles2Map"), Mu = /* @__PURE__ */ p((t) => t === "color" || t === "font-size" || t === "font-family" || t === "font-weight" || t === "font-style" || t === "text-decoration" || t === "text-align" || t === "text-transform" || t === "line-height" || t === "letter-spacing" || t === "word-spacing" || t === "text-shadow" || t === "text-overflow" || t === "white-space" || t === "word-wrap" || t === "word-break" || t === "overflow-wrap" || t === "hyphens", "isLabelStyle"), G = /* @__PURE__ */ p((t) => {
  const { stylesArray: e } = or(t), r = [], i = [], a = [], n = [];
  return e.forEach((o) => {
    const s = o[0];
    Mu(s) ? r.push(o.join(":") + " !important") : (i.push(o.join(":") + " !important"), s.includes("stroke") && a.push(o.join(":") + " !important"), s === "fill" && n.push(o.join(":") + " !important"));
  }), {
    labelStyles: r.join(";"),
    nodeStyles: i.join(";"),
    stylesArray: e,
    borderStyles: a,
    backgroundStyles: n
  };
}, "styles2String"), j = /* @__PURE__ */ p((t, e) => {
  const { themeVariables: r, handDrawnSeed: i } = it(), { nodeBorder: a, mainBkg: n } = r, { stylesMap: o } = or(t);
  return Object.assign(
    {
      roughness: 0.7,
      fill: o.get("fill") || n,
      fillStyle: "hachure",
      // solid fill
      fillWeight: 4,
      hachureGap: 5.2,
      stroke: o.get("stroke") || a,
      seed: i,
      strokeWidth: o.get("stroke-width")?.replace("px", "") || 1.3,
      fillLineDash: [0, 0]
    },
    e
  );
}, "userNodeOverrides"), Au = /* @__PURE__ */ p(async (t, e) => {
  E.info("Creating subgraph rect for ", e.id, e);
  const r = it(), { themeVariables: i, handDrawnSeed: a } = r, { clusterBkg: n, clusterBorder: o } = i, { labelStyles: s, nodeStyles: l, borderStyles: c, backgroundStyles: h } = G(e), u = t.insert("g").attr("class", "cluster " + e.cssClasses).attr("id", e.id).attr("data-look", e.look), f = ft(r.flowchart.htmlLabels), d = u.insert("g").attr("class", "cluster-label "), g = await me(d, e.label, {
    style: e.labelStyle,
    useHtmlLabels: f,
    isNode: !0
  });
  let m = g.getBBox();
  if (ft(r.flowchart.htmlLabels)) {
    const L = g.children[0], S = et(g);
    m = L.getBoundingClientRect(), S.attr("width", m.width), S.attr("height", m.height);
  }
  const y = e.width <= m.width + e.padding ? m.width + e.padding : e.width;
  e.width <= m.width + e.padding ? e.diff = (y - e.width) / 2 - e.padding : e.diff = -e.padding;
  const x = e.height, b = e.x - y / 2, C = e.y - x / 2;
  E.trace("Data ", e, JSON.stringify(e));
  let w;
  if (e.look === "handDrawn") {
    const L = H.svg(u), S = j(e, {
      roughness: 0.7,
      fill: n,
      // fill: 'red',
      stroke: o,
      fillWeight: 3,
      seed: a
    }), D = L.path(ae(b, C, y, x, 0), S);
    w = u.insert(() => (E.debug("Rough node insert CXC", D), D), ":first-child"), w.select("path:nth-child(2)").attr("style", c.join(";")), w.select("path").attr("style", h.join(";").replace("fill", "stroke"));
  } else
    w = u.insert("rect", ":first-child"), w.attr("style", l).attr("rx", e.rx).attr("ry", e.ry).attr("x", b).attr("y", C).attr("width", y).attr("height", x);
  const { subGraphTitleTopMargin: v } = Yn(r);
  if (d.attr(
    "transform",
    // This puts the label on top of the box instead of inside it
    `translate(${e.x - m.width / 2}, ${e.y - e.height / 2 + v})`
  ), s) {
    const L = d.select("span");
    L && L.attr("style", s);
  }
  const B = w.node().getBBox();
  return e.offsetX = 0, e.width = B.width, e.height = B.height, e.offsetY = m.height - e.padding / 2, e.intersect = function(L) {
    return sr(e, L);
  }, { cluster: u, labelBBox: m };
}, "rect"), xC = /* @__PURE__ */ p((t, e) => {
  const r = t.insert("g").attr("class", "note-cluster").attr("id", e.id), i = r.insert("rect", ":first-child"), a = 0 * e.padding, n = a / 2;
  i.attr("rx", e.rx).attr("ry", e.ry).attr("x", e.x - e.width / 2 - n).attr("y", e.y - e.height / 2 - n).attr("width", e.width + a).attr("height", e.height + a).attr("fill", "none");
  const o = i.node().getBBox();
  return e.width = o.width, e.height = o.height, e.intersect = function(s) {
    return sr(e, s);
  }, { cluster: r, labelBBox: { width: 0, height: 0 } };
}, "noteGroup"), bC = /* @__PURE__ */ p(async (t, e) => {
  const r = it(), { themeVariables: i, handDrawnSeed: a } = r, { altBackground: n, compositeBackground: o, compositeTitleBackground: s, nodeBorder: l } = i, c = t.insert("g").attr("class", e.cssClasses).attr("id", e.id).attr("data-id", e.id).attr("data-look", e.look), h = c.insert("g", ":first-child"), u = c.insert("g").attr("class", "cluster-label");
  let f = c.append("rect");
  const d = u.node().appendChild(await Be(e.label, e.labelStyle, void 0, !0));
  let g = d.getBBox();
  if (ft(r.flowchart.htmlLabels)) {
    const D = d.children[0], O = et(d);
    g = D.getBoundingClientRect(), O.attr("width", g.width), O.attr("height", g.height);
  }
  const m = 0 * e.padding, y = m / 2, x = (e.width <= g.width + e.padding ? g.width + e.padding : e.width) + m;
  e.width <= g.width + e.padding ? e.diff = (x - e.width) / 2 - e.padding : e.diff = -e.padding;
  const b = e.height + m, C = e.height + m - g.height - 6, w = e.x - x / 2, v = e.y - b / 2;
  e.width = x;
  const B = e.y - e.height / 2 - y + g.height + 2;
  let L;
  if (e.look === "handDrawn") {
    const D = e.cssClasses.includes("statediagram-cluster-alt"), O = H.svg(c), A = e.rx || e.ry ? O.path(ae(w, v, x, b, 10), {
      roughness: 0.7,
      fill: s,
      fillStyle: "solid",
      stroke: l,
      seed: a
    }) : O.rectangle(w, v, x, b, { seed: a });
    L = c.insert(() => A, ":first-child");
    const R = O.rectangle(w, B, x, C, {
      fill: D ? n : o,
      fillStyle: D ? "hachure" : "solid",
      stroke: l,
      seed: a
    });
    L = c.insert(() => A, ":first-child"), f = c.insert(() => R);
  } else
    L = h.insert("rect", ":first-child"), L.attr("class", "outer").attr("x", w).attr("y", v).attr("width", x).attr("height", b).attr("data-look", e.look), f.attr("class", "inner").attr("x", w).attr("y", B).attr("width", x).attr("height", C);
  u.attr(
    "transform",
    `translate(${e.x - g.width / 2}, ${v + 1 - (ft(r.flowchart.htmlLabels) ? 0 : 3)})`
  );
  const S = L.node().getBBox();
  return e.height = S.height, e.offsetX = 0, e.offsetY = g.height - e.padding / 2, e.labelBBox = g, e.intersect = function(D) {
    return sr(e, D);
  }, { cluster: c, labelBBox: g };
}, "roundedWithTitle"), CC = /* @__PURE__ */ p(async (t, e) => {
  E.info("Creating subgraph rect for ", e.id, e);
  const r = it(), { themeVariables: i, handDrawnSeed: a } = r, { clusterBkg: n, clusterBorder: o } = i, { labelStyles: s, nodeStyles: l, borderStyles: c, backgroundStyles: h } = G(e), u = t.insert("g").attr("class", "cluster " + e.cssClasses).attr("id", e.id).attr("data-look", e.look), f = ft(r.flowchart.htmlLabels), d = u.insert("g").attr("class", "cluster-label "), g = await me(d, e.label, {
    style: e.labelStyle,
    useHtmlLabels: f,
    isNode: !0,
    width: e.width
  });
  let m = g.getBBox();
  if (ft(r.flowchart.htmlLabels)) {
    const L = g.children[0], S = et(g);
    m = L.getBoundingClientRect(), S.attr("width", m.width), S.attr("height", m.height);
  }
  const y = e.width <= m.width + e.padding ? m.width + e.padding : e.width;
  e.width <= m.width + e.padding ? e.diff = (y - e.width) / 2 - e.padding : e.diff = -e.padding;
  const x = e.height, b = e.x - y / 2, C = e.y - x / 2;
  E.trace("Data ", e, JSON.stringify(e));
  let w;
  if (e.look === "handDrawn") {
    const L = H.svg(u), S = j(e, {
      roughness: 0.7,
      fill: n,
      // fill: 'red',
      stroke: o,
      fillWeight: 4,
      seed: a
    }), D = L.path(ae(b, C, y, x, e.rx), S);
    w = u.insert(() => (E.debug("Rough node insert CXC", D), D), ":first-child"), w.select("path:nth-child(2)").attr("style", c.join(";")), w.select("path").attr("style", h.join(";").replace("fill", "stroke"));
  } else
    w = u.insert("rect", ":first-child"), w.attr("style", l).attr("rx", e.rx).attr("ry", e.ry).attr("x", b).attr("y", C).attr("width", y).attr("height", x);
  const { subGraphTitleTopMargin: v } = Yn(r);
  if (d.attr(
    "transform",
    // This puts the label on top of the box instead of inside it
    `translate(${e.x - m.width / 2}, ${e.y - e.height / 2 + v})`
  ), s) {
    const L = d.select("span");
    L && L.attr("style", s);
  }
  const B = w.node().getBBox();
  return e.offsetX = 0, e.width = B.width, e.height = B.height, e.offsetY = m.height - e.padding / 2, e.intersect = function(L) {
    return sr(e, L);
  }, { cluster: u, labelBBox: m };
}, "kanbanSection"), _C = /* @__PURE__ */ p((t, e) => {
  const r = it(), { themeVariables: i, handDrawnSeed: a } = r, { nodeBorder: n } = i, o = t.insert("g").attr("class", e.cssClasses).attr("id", e.id).attr("data-look", e.look), s = o.insert("g", ":first-child"), l = 0 * e.padding, c = e.width + l;
  e.diff = -e.padding;
  const h = e.height + l, u = e.x - c / 2, f = e.y - h / 2;
  e.width = c;
  let d;
  if (e.look === "handDrawn") {
    const y = H.svg(o).rectangle(u, f, c, h, {
      fill: "lightgrey",
      roughness: 0.5,
      strokeLineDash: [5],
      stroke: n,
      seed: a
    });
    d = o.insert(() => y, ":first-child");
  } else
    d = s.insert("rect", ":first-child"), d.attr("class", "divider").attr("x", u).attr("y", f).attr("width", c).attr("height", h).attr("data-look", e.look);
  const g = d.node().getBBox();
  return e.height = g.height, e.offsetX = 0, e.offsetY = 0, e.intersect = function(m) {
    return sr(e, m);
  }, { cluster: o, labelBBox: {} };
}, "divider"), vC = Au, wC = {
  rect: Au,
  squareRect: vC,
  roundedWithTitle: bC,
  noteGroup: xC,
  divider: _C,
  kanbanSection: CC
}, Fu = /* @__PURE__ */ new Map(), kC = /* @__PURE__ */ p(async (t, e) => {
  const r = e.shape || "rect", i = await wC[r](t, e);
  return Fu.set(e.id, i), i;
}, "insertCluster"), Hk = /* @__PURE__ */ p(() => {
  Fu = /* @__PURE__ */ new Map();
}, "clear");
function $u(t, e) {
  return t.intersect(e);
}
p($u, "intersectNode");
var SC = $u;
function Eu(t, e, r, i) {
  var a = t.x, n = t.y, o = a - i.x, s = n - i.y, l = Math.sqrt(e * e * s * s + r * r * o * o), c = Math.abs(e * r * o / l);
  i.x < a && (c = -c);
  var h = Math.abs(e * r * s / l);
  return i.y < n && (h = -h), { x: a + c, y: n + h };
}
p(Eu, "intersectEllipse");
var Ou = Eu;
function Du(t, e, r) {
  return Ou(t, e, e, r);
}
p(Du, "intersectCircle");
var TC = Du;
function Pu(t, e, r, i) {
  var a, n, o, s, l, c, h, u, f, d, g, m, y, x, b;
  if (a = e.y - t.y, o = t.x - e.x, l = e.x * t.y - t.x * e.y, f = a * r.x + o * r.y + l, d = a * i.x + o * i.y + l, !(f !== 0 && d !== 0 && bn(f, d)) && (n = i.y - r.y, s = r.x - i.x, c = i.x * r.y - r.x * i.y, h = n * t.x + s * t.y + c, u = n * e.x + s * e.y + c, !(h !== 0 && u !== 0 && bn(h, u)) && (g = a * s - n * o, g !== 0)))
    return m = Math.abs(g / 2), y = o * c - s * l, x = y < 0 ? (y - m) / g : (y + m) / g, y = n * l - a * c, b = y < 0 ? (y - m) / g : (y + m) / g, { x, y: b };
}
p(Pu, "intersectLine");
function bn(t, e) {
  return t * e > 0;
}
p(bn, "sameSign");
var BC = Pu;
function Iu(t, e, r) {
  let i = t.x, a = t.y, n = [], o = Number.POSITIVE_INFINITY, s = Number.POSITIVE_INFINITY;
  typeof e.forEach == "function" ? e.forEach(function(h) {
    o = Math.min(o, h.x), s = Math.min(s, h.y);
  }) : (o = Math.min(o, e.x), s = Math.min(s, e.y));
  let l = i - t.width / 2 - o, c = a - t.height / 2 - s;
  for (let h = 0; h < e.length; h++) {
    let u = e[h], f = e[h < e.length - 1 ? h + 1 : 0], d = BC(
      t,
      r,
      { x: l + u.x, y: c + u.y },
      { x: l + f.x, y: c + f.y }
    );
    d && n.push(d);
  }
  return n.length ? (n.length > 1 && n.sort(function(h, u) {
    let f = h.x - r.x, d = h.y - r.y, g = Math.sqrt(f * f + d * d), m = u.x - r.x, y = u.y - r.y, x = Math.sqrt(m * m + y * y);
    return g < x ? -1 : g === x ? 0 : 1;
  }), n[0]) : t;
}
p(Iu, "intersectPolygon");
var LC = Iu, z = {
  node: SC,
  circle: TC,
  ellipse: Ou,
  polygon: LC,
  rect: sr
};
function Ru(t, e) {
  const { labelStyles: r } = G(e);
  e.labelStyle = r;
  const i = K(e);
  let a = i;
  i || (a = "anchor");
  const n = t.insert("g").attr("class", a).attr("id", e.domId || e.id), o = 1, { cssStyles: s } = e, l = H.svg(n), c = j(e, { fill: "black", stroke: "none", fillStyle: "solid" });
  e.look !== "handDrawn" && (c.roughness = 0);
  const h = l.circle(0, 0, o * 2, c), u = n.insert(() => h, ":first-child");
  return u.attr("class", "anchor").attr("style", vt(s)), Y(e, u), e.intersect = function(f) {
    return E.info("Circle intersect", e, o, f), z.circle(e, o, f);
  }, n;
}
p(Ru, "anchor");
function Cn(t, e, r, i, a, n, o) {
  const l = (t + r) / 2, c = (e + i) / 2, h = Math.atan2(i - e, r - t), u = (r - t) / 2, f = (i - e) / 2, d = u / a, g = f / n, m = Math.sqrt(d ** 2 + g ** 2);
  if (m > 1)
    throw new Error("The given radii are too small to create an arc between the points.");
  const y = Math.sqrt(1 - m ** 2), x = l + y * n * Math.sin(h) * (o ? -1 : 1), b = c - y * a * Math.cos(h) * (o ? -1 : 1), C = Math.atan2((e - b) / n, (t - x) / a);
  let v = Math.atan2((i - b) / n, (r - x) / a) - C;
  o && v < 0 && (v += 2 * Math.PI), !o && v > 0 && (v -= 2 * Math.PI);
  const B = [];
  for (let L = 0; L < 20; L++) {
    const S = L / 19, D = C + S * v, O = x + a * Math.cos(D), A = b + n * Math.sin(D);
    B.push({ x: O, y: A });
  }
  return B;
}
p(Cn, "generateArcPoints");
async function Nu(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n } = await Q(t, e, K(e)), o = n.width + e.padding + 20, s = n.height + e.padding, l = s / 2, c = l / (2.5 + s / 50), { cssStyles: h } = e, u = [
    { x: o / 2, y: -s / 2 },
    { x: -o / 2, y: -s / 2 },
    ...Cn(-o / 2, -s / 2, -o / 2, s / 2, c, l, !1),
    { x: o / 2, y: s / 2 },
    ...Cn(o / 2, s / 2, o / 2, -s / 2, c, l, !0)
  ], f = H.svg(a), d = j(e, {});
  e.look !== "handDrawn" && (d.roughness = 0, d.fillStyle = "solid");
  const g = rt(u), m = f.path(g, d), y = a.insert(() => m, ":first-child");
  return y.attr("class", "basic label-container"), h && e.look !== "handDrawn" && y.selectAll("path").attr("style", h), i && e.look !== "handDrawn" && y.selectAll("path").attr("style", i), y.attr("transform", `translate(${c / 2}, 0)`), Y(e, y), e.intersect = function(x) {
    return z.polygon(e, u, x);
  }, a;
}
p(Nu, "bowTieRect");
function ne(t, e, r, i) {
  return t.insert("polygon", ":first-child").attr(
    "points",
    i.map(function(a) {
      return a.x + "," + a.y;
    }).join(" ")
  ).attr("class", "label-container").attr("transform", "translate(" + -e / 2 + "," + r / 2 + ")");
}
p(ne, "insertPolygonShape");
async function qu(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n } = await Q(t, e, K(e)), o = n.height + e.padding, s = 12, l = n.width + e.padding + s, c = 0, h = l, u = -o, f = 0, d = [
    { x: c + s, y: u },
    { x: h, y: u },
    { x: h, y: f },
    { x: c, y: f },
    { x: c, y: u + s },
    { x: c + s, y: u }
  ];
  let g;
  const { cssStyles: m } = e;
  if (e.look === "handDrawn") {
    const y = H.svg(a), x = j(e, {}), b = rt(d), C = y.path(b, x);
    g = a.insert(() => C, ":first-child").attr("transform", `translate(${-l / 2}, ${o / 2})`), m && g.attr("style", m);
  } else
    g = ne(a, l, o, d);
  return i && g.attr("style", i), Y(e, g), e.intersect = function(y) {
    return z.polygon(e, d, y);
  }, a;
}
p(qu, "card");
function Wu(t, e) {
  const { nodeStyles: r } = G(e);
  e.label = "";
  const i = t.insert("g").attr("class", K(e)).attr("id", e.domId ?? e.id), { cssStyles: a } = e, n = Math.max(28, e.width ?? 0), o = [
    { x: 0, y: n / 2 },
    { x: n / 2, y: 0 },
    { x: 0, y: -n / 2 },
    { x: -n / 2, y: 0 }
  ], s = H.svg(i), l = j(e, {});
  e.look !== "handDrawn" && (l.roughness = 0, l.fillStyle = "solid");
  const c = rt(o), h = s.path(c, l), u = i.insert(() => h, ":first-child");
  return a && e.look !== "handDrawn" && u.selectAll("path").attr("style", a), r && e.look !== "handDrawn" && u.selectAll("path").attr("style", r), e.width = 28, e.height = 28, e.intersect = function(f) {
    return z.polygon(e, o, f);
  }, i;
}
p(Wu, "choice");
async function zu(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n, halfPadding: o } = await Q(t, e, K(e)), s = n.width / 2 + o;
  let l;
  const { cssStyles: c } = e;
  if (e.look === "handDrawn") {
    const h = H.svg(a), u = j(e, {}), f = h.circle(0, 0, s * 2, u);
    l = a.insert(() => f, ":first-child"), l.attr("class", "basic label-container").attr("style", vt(c));
  } else
    l = a.insert("circle", ":first-child").attr("class", "basic label-container").attr("style", i).attr("r", s).attr("cx", 0).attr("cy", 0);
  return Y(e, l), e.intersect = function(h) {
    return E.info("Circle intersect", e, s, h), z.circle(e, s, h);
  }, a;
}
p(zu, "circle");
function Hu(t) {
  const e = Math.cos(Math.PI / 4), r = Math.sin(Math.PI / 4), i = t * 2, a = { x: i / 2 * e, y: i / 2 * r }, n = { x: -(i / 2) * e, y: i / 2 * r }, o = { x: -(i / 2) * e, y: -(i / 2) * r }, s = { x: i / 2 * e, y: -(i / 2) * r };
  return `M ${n.x},${n.y} L ${s.x},${s.y}
                   M ${a.x},${a.y} L ${o.x},${o.y}`;
}
p(Hu, "createLine");
function ju(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r, e.label = "";
  const a = t.insert("g").attr("class", K(e)).attr("id", e.domId ?? e.id), n = Math.max(30, e?.width ?? 0), { cssStyles: o } = e, s = H.svg(a), l = j(e, {});
  e.look !== "handDrawn" && (l.roughness = 0, l.fillStyle = "solid");
  const c = s.circle(0, 0, n * 2, l), h = Hu(n), u = s.path(h, l), f = a.insert(() => c, ":first-child");
  return f.insert(() => u), o && e.look !== "handDrawn" && f.selectAll("path").attr("style", o), i && e.look !== "handDrawn" && f.selectAll("path").attr("style", i), Y(e, f), e.intersect = function(d) {
    return E.info("crossedCircle intersect", e, { radius: n, point: d }), z.circle(e, n, d);
  }, a;
}
p(ju, "crossedCircle");
function Kt(t, e, r, i = 100, a = 0, n = 180) {
  const o = [], s = a * Math.PI / 180, h = (n * Math.PI / 180 - s) / (i - 1);
  for (let u = 0; u < i; u++) {
    const f = s + u * h, d = t + r * Math.cos(f), g = e + r * Math.sin(f);
    o.push({ x: -d, y: -g });
  }
  return o;
}
p(Kt, "generateCirclePoints");
async function Yu(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n, label: o } = await Q(t, e, K(e)), s = n.width + (e.padding ?? 0), l = n.height + (e.padding ?? 0), c = Math.max(5, l * 0.1), { cssStyles: h } = e, u = [
    ...Kt(s / 2, -l / 2, c, 30, -90, 0),
    { x: -s / 2 - c, y: c },
    ...Kt(s / 2 + c * 2, -c, c, 20, -180, -270),
    ...Kt(s / 2 + c * 2, c, c, 20, -90, -180),
    { x: -s / 2 - c, y: -l / 2 },
    ...Kt(s / 2, l / 2, c, 20, 0, 90)
  ], f = [
    { x: s / 2, y: -l / 2 - c },
    { x: -s / 2, y: -l / 2 - c },
    ...Kt(s / 2, -l / 2, c, 20, -90, 0),
    { x: -s / 2 - c, y: -c },
    ...Kt(s / 2 + s * 0.1, -c, c, 20, -180, -270),
    ...Kt(s / 2 + s * 0.1, c, c, 20, -90, -180),
    { x: -s / 2 - c, y: l / 2 },
    ...Kt(s / 2, l / 2, c, 20, 0, 90),
    { x: -s / 2, y: l / 2 + c },
    { x: s / 2, y: l / 2 + c }
  ], d = H.svg(a), g = j(e, { fill: "none" });
  e.look !== "handDrawn" && (g.roughness = 0, g.fillStyle = "solid");
  const y = rt(u).replace("Z", ""), x = d.path(y, g), b = rt(f), C = d.path(b, { ...g }), w = a.insert("g", ":first-child");
  return w.insert(() => C, ":first-child").attr("stroke-opacity", 0), w.insert(() => x, ":first-child"), w.attr("class", "text"), h && e.look !== "handDrawn" && w.selectAll("path").attr("style", h), i && e.look !== "handDrawn" && w.selectAll("path").attr("style", i), w.attr("transform", `translate(${c}, 0)`), o.attr(
    "transform",
    `translate(${-s / 2 + c - (n.x - (n.left ?? 0))},${-l / 2 + (e.padding ?? 0) / 2 - (n.y - (n.top ?? 0))})`
  ), Y(e, w), e.intersect = function(v) {
    return z.polygon(e, f, v);
  }, a;
}
p(Yu, "curlyBraceLeft");
function Zt(t, e, r, i = 100, a = 0, n = 180) {
  const o = [], s = a * Math.PI / 180, h = (n * Math.PI / 180 - s) / (i - 1);
  for (let u = 0; u < i; u++) {
    const f = s + u * h, d = t + r * Math.cos(f), g = e + r * Math.sin(f);
    o.push({ x: d, y: g });
  }
  return o;
}
p(Zt, "generateCirclePoints");
async function Gu(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n, label: o } = await Q(t, e, K(e)), s = n.width + (e.padding ?? 0), l = n.height + (e.padding ?? 0), c = Math.max(5, l * 0.1), { cssStyles: h } = e, u = [
    ...Zt(s / 2, -l / 2, c, 20, -90, 0),
    { x: s / 2 + c, y: -c },
    ...Zt(s / 2 + c * 2, -c, c, 20, -180, -270),
    ...Zt(s / 2 + c * 2, c, c, 20, -90, -180),
    { x: s / 2 + c, y: l / 2 },
    ...Zt(s / 2, l / 2, c, 20, 0, 90)
  ], f = [
    { x: -s / 2, y: -l / 2 - c },
    { x: s / 2, y: -l / 2 - c },
    ...Zt(s / 2, -l / 2, c, 20, -90, 0),
    { x: s / 2 + c, y: -c },
    ...Zt(s / 2 + c * 2, -c, c, 20, -180, -270),
    ...Zt(s / 2 + c * 2, c, c, 20, -90, -180),
    { x: s / 2 + c, y: l / 2 },
    ...Zt(s / 2, l / 2, c, 20, 0, 90),
    { x: s / 2, y: l / 2 + c },
    { x: -s / 2, y: l / 2 + c }
  ], d = H.svg(a), g = j(e, { fill: "none" });
  e.look !== "handDrawn" && (g.roughness = 0, g.fillStyle = "solid");
  const y = rt(u).replace("Z", ""), x = d.path(y, g), b = rt(f), C = d.path(b, { ...g }), w = a.insert("g", ":first-child");
  return w.insert(() => C, ":first-child").attr("stroke-opacity", 0), w.insert(() => x, ":first-child"), w.attr("class", "text"), h && e.look !== "handDrawn" && w.selectAll("path").attr("style", h), i && e.look !== "handDrawn" && w.selectAll("path").attr("style", i), w.attr("transform", `translate(${-c}, 0)`), o.attr(
    "transform",
    `translate(${-s / 2 + (e.padding ?? 0) / 2 - (n.x - (n.left ?? 0))},${-l / 2 + (e.padding ?? 0) / 2 - (n.y - (n.top ?? 0))})`
  ), Y(e, w), e.intersect = function(v) {
    return z.polygon(e, f, v);
  }, a;
}
p(Gu, "curlyBraceRight");
function dt(t, e, r, i = 100, a = 0, n = 180) {
  const o = [], s = a * Math.PI / 180, h = (n * Math.PI / 180 - s) / (i - 1);
  for (let u = 0; u < i; u++) {
    const f = s + u * h, d = t + r * Math.cos(f), g = e + r * Math.sin(f);
    o.push({ x: -d, y: -g });
  }
  return o;
}
p(dt, "generateCirclePoints");
async function Uu(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n, label: o } = await Q(t, e, K(e)), s = n.width + (e.padding ?? 0), l = n.height + (e.padding ?? 0), c = Math.max(5, l * 0.1), { cssStyles: h } = e, u = [
    ...dt(s / 2, -l / 2, c, 30, -90, 0),
    { x: -s / 2 - c, y: c },
    ...dt(s / 2 + c * 2, -c, c, 20, -180, -270),
    ...dt(s / 2 + c * 2, c, c, 20, -90, -180),
    { x: -s / 2 - c, y: -l / 2 },
    ...dt(s / 2, l / 2, c, 20, 0, 90)
  ], f = [
    ...dt(-s / 2 + c + c / 2, -l / 2, c, 20, -90, -180),
    { x: s / 2 - c / 2, y: c },
    ...dt(-s / 2 - c / 2, -c, c, 20, 0, 90),
    ...dt(-s / 2 - c / 2, c, c, 20, -90, 0),
    { x: s / 2 - c / 2, y: -c },
    ...dt(-s / 2 + c + c / 2, l / 2, c, 30, -180, -270)
  ], d = [
    { x: s / 2, y: -l / 2 - c },
    { x: -s / 2, y: -l / 2 - c },
    ...dt(s / 2, -l / 2, c, 20, -90, 0),
    { x: -s / 2 - c, y: -c },
    ...dt(s / 2 + c * 2, -c, c, 20, -180, -270),
    ...dt(s / 2 + c * 2, c, c, 20, -90, -180),
    { x: -s / 2 - c, y: l / 2 },
    ...dt(s / 2, l / 2, c, 20, 0, 90),
    { x: -s / 2, y: l / 2 + c },
    { x: s / 2 - c - c / 2, y: l / 2 + c },
    ...dt(-s / 2 + c + c / 2, -l / 2, c, 20, -90, -180),
    { x: s / 2 - c / 2, y: c },
    ...dt(-s / 2 - c / 2, -c, c, 20, 0, 90),
    ...dt(-s / 2 - c / 2, c, c, 20, -90, 0),
    { x: s / 2 - c / 2, y: -c },
    ...dt(-s / 2 + c + c / 2, l / 2, c, 30, -180, -270)
  ], g = H.svg(a), m = j(e, { fill: "none" });
  e.look !== "handDrawn" && (m.roughness = 0, m.fillStyle = "solid");
  const x = rt(u).replace("Z", ""), b = g.path(x, m), w = rt(f).replace("Z", ""), v = g.path(w, m), B = rt(d), L = g.path(B, { ...m }), S = a.insert("g", ":first-child");
  return S.insert(() => L, ":first-child").attr("stroke-opacity", 0), S.insert(() => b, ":first-child"), S.insert(() => v, ":first-child"), S.attr("class", "text"), h && e.look !== "handDrawn" && S.selectAll("path").attr("style", h), i && e.look !== "handDrawn" && S.selectAll("path").attr("style", i), S.attr("transform", `translate(${c - c / 4}, 0)`), o.attr(
    "transform",
    `translate(${-s / 2 + (e.padding ?? 0) / 2 - (n.x - (n.left ?? 0))},${-l / 2 + (e.padding ?? 0) / 2 - (n.y - (n.top ?? 0))})`
  ), Y(e, S), e.intersect = function(D) {
    return z.polygon(e, d, D);
  }, a;
}
p(Uu, "curlyBraces");
async function Xu(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n } = await Q(t, e, K(e)), o = 80, s = 20, l = Math.max(o, (n.width + (e.padding ?? 0) * 2) * 1.25, e?.width ?? 0), c = Math.max(s, n.height + (e.padding ?? 0) * 2, e?.height ?? 0), h = c / 2, { cssStyles: u } = e, f = H.svg(a), d = j(e, {});
  e.look !== "handDrawn" && (d.roughness = 0, d.fillStyle = "solid");
  const g = l, m = c, y = g - h, x = m / 4, b = [
    { x: y, y: 0 },
    { x, y: 0 },
    { x: 0, y: m / 2 },
    { x, y: m },
    { x: y, y: m },
    ...ys(-y, -m / 2, h, 50, 270, 90)
  ], C = rt(b), w = f.path(C, d), v = a.insert(() => w, ":first-child");
  return v.attr("class", "basic label-container"), u && e.look !== "handDrawn" && v.selectChildren("path").attr("style", u), i && e.look !== "handDrawn" && v.selectChildren("path").attr("style", i), v.attr("transform", `translate(${-l / 2}, ${-c / 2})`), Y(e, v), e.intersect = function(B) {
    return z.polygon(e, b, B);
  }, a;
}
p(Xu, "curvedTrapezoid");
var MC = /* @__PURE__ */ p((t, e, r, i, a, n) => [
  `M${t},${e + n}`,
  `a${a},${n} 0,0,0 ${r},0`,
  `a${a},${n} 0,0,0 ${-r},0`,
  `l0,${i}`,
  `a${a},${n} 0,0,0 ${r},0`,
  `l0,${-i}`
].join(" "), "createCylinderPathD"), AC = /* @__PURE__ */ p((t, e, r, i, a, n) => [
  `M${t},${e + n}`,
  `M${t + r},${e + n}`,
  `a${a},${n} 0,0,0 ${-r},0`,
  `l0,${i}`,
  `a${a},${n} 0,0,0 ${r},0`,
  `l0,${-i}`
].join(" "), "createOuterCylinderPathD"), FC = /* @__PURE__ */ p((t, e, r, i, a, n) => [`M${t - r / 2},${-i / 2}`, `a${a},${n} 0,0,0 ${r},0`].join(" "), "createInnerCylinderPathD");
async function Vu(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n, label: o } = await Q(t, e, K(e)), s = Math.max(n.width + e.padding, e.width ?? 0), l = s / 2, c = l / (2.5 + s / 50), h = Math.max(n.height + c + e.padding, e.height ?? 0);
  let u;
  const { cssStyles: f } = e;
  if (e.look === "handDrawn") {
    const d = H.svg(a), g = AC(0, 0, s, h, l, c), m = FC(0, c, s, h, l, c), y = d.path(g, j(e, {})), x = d.path(m, j(e, { fill: "none" }));
    u = a.insert(() => x, ":first-child"), u = a.insert(() => y, ":first-child"), u.attr("class", "basic label-container"), f && u.attr("style", f);
  } else {
    const d = MC(0, 0, s, h, l, c);
    u = a.insert("path", ":first-child").attr("d", d).attr("class", "basic label-container").attr("style", vt(f)).attr("style", i);
  }
  return u.attr("label-offset-y", c), u.attr("transform", `translate(${-s / 2}, ${-(h / 2 + c)})`), Y(e, u), o.attr(
    "transform",
    `translate(${-(n.width / 2) - (n.x - (n.left ?? 0))}, ${-(n.height / 2) + (e.padding ?? 0) / 1.5 - (n.y - (n.top ?? 0))})`
  ), e.intersect = function(d) {
    const g = z.rect(e, d), m = g.x - (e.x ?? 0);
    if (l != 0 && (Math.abs(m) < (e.width ?? 0) / 2 || Math.abs(m) == (e.width ?? 0) / 2 && Math.abs(g.y - (e.y ?? 0)) > (e.height ?? 0) / 2 - c)) {
      let y = c * c * (1 - m * m / (l * l));
      y > 0 && (y = Math.sqrt(y)), y = c - y, d.y - (e.y ?? 0) > 0 && (y = -y), g.y += y;
    }
    return g;
  }, a;
}
p(Vu, "cylinder");
async function Ku(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n, label: o } = await Q(t, e, K(e)), s = n.width + e.padding, l = n.height + e.padding, c = l * 0.2, h = -s / 2, u = -l / 2 - c / 2, { cssStyles: f } = e, d = H.svg(a), g = j(e, {});
  e.look !== "handDrawn" && (g.roughness = 0, g.fillStyle = "solid");
  const m = [
    { x: h, y: u + c },
    { x: -h, y: u + c },
    { x: -h, y: -u },
    { x: h, y: -u },
    { x: h, y: u },
    { x: -h, y: u },
    { x: -h, y: u + c }
  ], y = d.polygon(
    m.map((b) => [b.x, b.y]),
    g
  ), x = a.insert(() => y, ":first-child");
  return x.attr("class", "basic label-container"), f && e.look !== "handDrawn" && x.selectAll("path").attr("style", f), i && e.look !== "handDrawn" && x.selectAll("path").attr("style", i), o.attr(
    "transform",
    `translate(${h + (e.padding ?? 0) / 2 - (n.x - (n.left ?? 0))}, ${u + c + (e.padding ?? 0) / 2 - (n.y - (n.top ?? 0))})`
  ), Y(e, x), e.intersect = function(b) {
    return z.rect(e, b);
  }, a;
}
p(Ku, "dividedRectangle");
async function Zu(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n, halfPadding: o } = await Q(t, e, K(e)), l = n.width / 2 + o + 5, c = n.width / 2 + o;
  let h;
  const { cssStyles: u } = e;
  if (e.look === "handDrawn") {
    const f = H.svg(a), d = j(e, { roughness: 0.2, strokeWidth: 2.5 }), g = j(e, { roughness: 0.2, strokeWidth: 1.5 }), m = f.circle(0, 0, l * 2, d), y = f.circle(0, 0, c * 2, g);
    h = a.insert("g", ":first-child"), h.attr("class", vt(e.cssClasses)).attr("style", vt(u)), h.node()?.appendChild(m), h.node()?.appendChild(y);
  } else {
    h = a.insert("g", ":first-child");
    const f = h.insert("circle", ":first-child"), d = h.insert("circle");
    h.attr("class", "basic label-container").attr("style", i), f.attr("class", "outer-circle").attr("style", i).attr("r", l).attr("cx", 0).attr("cy", 0), d.attr("class", "inner-circle").attr("style", i).attr("r", c).attr("cx", 0).attr("cy", 0);
  }
  return Y(e, h), e.intersect = function(f) {
    return E.info("DoubleCircle intersect", e, l, f), z.circle(e, l, f);
  }, a;
}
p(Zu, "doublecircle");
function Qu(t, e, { config: { themeVariables: r } }) {
  const { labelStyles: i, nodeStyles: a } = G(e);
  e.label = "", e.labelStyle = i;
  const n = t.insert("g").attr("class", K(e)).attr("id", e.domId ?? e.id), o = 7, { cssStyles: s } = e, l = H.svg(n), { nodeBorder: c } = r, h = j(e, { fillStyle: "solid" });
  e.look !== "handDrawn" && (h.roughness = 0);
  const u = l.circle(0, 0, o * 2, h), f = n.insert(() => u, ":first-child");
  return f.selectAll("path").attr("style", `fill: ${c} !important;`), s && s.length > 0 && e.look !== "handDrawn" && f.selectAll("path").attr("style", s), a && e.look !== "handDrawn" && f.selectAll("path").attr("style", a), Y(e, f), e.intersect = function(d) {
    return E.info("filledCircle intersect", e, { radius: o, point: d }), z.circle(e, o, d);
  }, n;
}
p(Qu, "filledCircle");
async function Ju(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n, label: o } = await Q(t, e, K(e)), s = n.width + (e.padding ?? 0), l = s + n.height, c = s + n.height, h = [
    { x: 0, y: -l },
    { x: c, y: -l },
    { x: c / 2, y: 0 }
  ], { cssStyles: u } = e, f = H.svg(a), d = j(e, {});
  e.look !== "handDrawn" && (d.roughness = 0, d.fillStyle = "solid");
  const g = rt(h), m = f.path(g, d), y = a.insert(() => m, ":first-child").attr("transform", `translate(${-l / 2}, ${l / 2})`);
  return u && e.look !== "handDrawn" && y.selectChildren("path").attr("style", u), i && e.look !== "handDrawn" && y.selectChildren("path").attr("style", i), e.width = s, e.height = l, Y(e, y), o.attr(
    "transform",
    `translate(${-n.width / 2 - (n.x - (n.left ?? 0))}, ${-l / 2 + (e.padding ?? 0) / 2 + (n.y - (n.top ?? 0))})`
  ), e.intersect = function(x) {
    return E.info("Triangle intersect", e, h, x), z.polygon(e, h, x);
  }, a;
}
p(Ju, "flippedTriangle");
function tf(t, e, { dir: r, config: { state: i, themeVariables: a } }) {
  const { nodeStyles: n } = G(e);
  e.label = "";
  const o = t.insert("g").attr("class", K(e)).attr("id", e.domId ?? e.id), { cssStyles: s } = e;
  let l = Math.max(70, e?.width ?? 0), c = Math.max(10, e?.height ?? 0);
  r === "LR" && (l = Math.max(10, e?.width ?? 0), c = Math.max(70, e?.height ?? 0));
  const h = -1 * l / 2, u = -1 * c / 2, f = H.svg(o), d = j(e, {
    stroke: a.lineColor,
    fill: a.lineColor
  });
  e.look !== "handDrawn" && (d.roughness = 0, d.fillStyle = "solid");
  const g = f.rectangle(h, u, l, c, d), m = o.insert(() => g, ":first-child");
  s && e.look !== "handDrawn" && m.selectAll("path").attr("style", s), n && e.look !== "handDrawn" && m.selectAll("path").attr("style", n), Y(e, m);
  const y = i?.padding ?? 0;
  return e.width && e.height && (e.width += y / 2 || 0, e.height += y / 2 || 0), e.intersect = function(x) {
    return z.rect(e, x);
  }, o;
}
p(tf, "forkJoin");
async function ef(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const a = 80, n = 50, { shapeSvg: o, bbox: s } = await Q(t, e, K(e)), l = Math.max(a, s.width + (e.padding ?? 0) * 2, e?.width ?? 0), c = Math.max(n, s.height + (e.padding ?? 0) * 2, e?.height ?? 0), h = c / 2, { cssStyles: u } = e, f = H.svg(o), d = j(e, {});
  e.look !== "handDrawn" && (d.roughness = 0, d.fillStyle = "solid");
  const g = [
    { x: -l / 2, y: -c / 2 },
    { x: l / 2 - h, y: -c / 2 },
    ...ys(-l / 2 + h, 0, h, 50, 90, 270),
    { x: l / 2 - h, y: c / 2 },
    { x: -l / 2, y: c / 2 }
  ], m = rt(g), y = f.path(m, d), x = o.insert(() => y, ":first-child");
  return x.attr("class", "basic label-container"), u && e.look !== "handDrawn" && x.selectChildren("path").attr("style", u), i && e.look !== "handDrawn" && x.selectChildren("path").attr("style", i), Y(e, x), e.intersect = function(b) {
    return E.info("Pill intersect", e, { radius: h, point: b }), z.polygon(e, g, b);
  }, o;
}
p(ef, "halfRoundedRectangle");
var $C = /* @__PURE__ */ p((t, e, r, i, a) => [
  `M${t + a},${e}`,
  `L${t + r - a},${e}`,
  `L${t + r},${e - i / 2}`,
  `L${t + r - a},${e - i}`,
  `L${t + a},${e - i}`,
  `L${t},${e - i / 2}`,
  "Z"
].join(" "), "createHexagonPathD");
async function rf(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n } = await Q(t, e, K(e)), o = 4, s = n.height + e.padding, l = s / o, c = n.width + 2 * l + e.padding, h = [
    { x: l, y: 0 },
    { x: c - l, y: 0 },
    { x: c, y: -s / 2 },
    { x: c - l, y: -s },
    { x: l, y: -s },
    { x: 0, y: -s / 2 }
  ];
  let u;
  const { cssStyles: f } = e;
  if (e.look === "handDrawn") {
    const d = H.svg(a), g = j(e, {}), m = $C(0, 0, c, s, l), y = d.path(m, g);
    u = a.insert(() => y, ":first-child").attr("transform", `translate(${-c / 2}, ${s / 2})`), f && u.attr("style", f);
  } else
    u = ne(a, c, s, h);
  return i && u.attr("style", i), e.width = c, e.height = s, Y(e, u), e.intersect = function(d) {
    return z.polygon(e, h, d);
  }, a;
}
p(rf, "hexagon");
async function af(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.label = "", e.labelStyle = r;
  const { shapeSvg: a } = await Q(t, e, K(e)), n = Math.max(30, e?.width ?? 0), o = Math.max(30, e?.height ?? 0), { cssStyles: s } = e, l = H.svg(a), c = j(e, {});
  e.look !== "handDrawn" && (c.roughness = 0, c.fillStyle = "solid");
  const h = [
    { x: 0, y: 0 },
    { x: n, y: 0 },
    { x: 0, y: o },
    { x: n, y: o }
  ], u = rt(h), f = l.path(u, c), d = a.insert(() => f, ":first-child");
  return d.attr("class", "basic label-container"), s && e.look !== "handDrawn" && d.selectChildren("path").attr("style", s), i && e.look !== "handDrawn" && d.selectChildren("path").attr("style", i), d.attr("transform", `translate(${-n / 2}, ${-o / 2})`), Y(e, d), e.intersect = function(g) {
    return E.info("Pill intersect", e, { points: h }), z.polygon(e, h, g);
  }, a;
}
p(af, "hourglass");
async function nf(t, e, { config: { themeVariables: r, flowchart: i } }) {
  const { labelStyles: a } = G(e);
  e.labelStyle = a;
  const n = e.assetHeight ?? 48, o = e.assetWidth ?? 48, s = Math.max(n, o), l = i?.wrappingWidth;
  e.width = Math.max(s, l ?? 0);
  const { shapeSvg: c, bbox: h, label: u } = await Q(t, e, "icon-shape default"), f = e.pos === "t", d = s, g = s, { nodeBorder: m } = r, { stylesMap: y } = or(e), x = -g / 2, b = -d / 2, C = e.label ? 8 : 0, w = H.svg(c), v = j(e, { stroke: "none", fill: "none" });
  e.look !== "handDrawn" && (v.roughness = 0, v.fillStyle = "solid");
  const B = w.rectangle(x, b, g, d, v), L = Math.max(g, h.width), S = d + h.height + C, D = w.rectangle(-L / 2, -S / 2, L, S, {
    ...v,
    fill: "transparent",
    stroke: "none"
  }), O = c.insert(() => B, ":first-child"), A = c.insert(() => D);
  if (e.icon) {
    const R = c.append("g");
    R.html(
      `<g>${await ia(e.icon, {
        height: s,
        width: s,
        fallbackPrefix: ""
      })}</g>`
    );
    const I = R.node().getBBox(), F = I.width, M = I.height, k = I.x, $ = I.y;
    R.attr(
      "transform",
      `translate(${-F / 2 - k},${f ? h.height / 2 + C / 2 - M / 2 - $ : -h.height / 2 - C / 2 - M / 2 - $})`
    ), R.attr("style", `color: ${y.get("stroke") ?? m};`);
  }
  return u.attr(
    "transform",
    `translate(${-h.width / 2 - (h.x - (h.left ?? 0))},${f ? -S / 2 : S / 2 - h.height})`
  ), O.attr(
    "transform",
    `translate(0,${f ? h.height / 2 + C / 2 : -h.height / 2 - C / 2})`
  ), Y(e, A), e.intersect = function(R) {
    if (E.info("iconSquare intersect", e, R), !e.label)
      return z.rect(e, R);
    const I = e.x ?? 0, F = e.y ?? 0, M = e.height ?? 0;
    let k = [];
    return f ? k = [
      { x: I - h.width / 2, y: F - M / 2 },
      { x: I + h.width / 2, y: F - M / 2 },
      { x: I + h.width / 2, y: F - M / 2 + h.height + C },
      { x: I + g / 2, y: F - M / 2 + h.height + C },
      { x: I + g / 2, y: F + M / 2 },
      { x: I - g / 2, y: F + M / 2 },
      { x: I - g / 2, y: F - M / 2 + h.height + C },
      { x: I - h.width / 2, y: F - M / 2 + h.height + C }
    ] : k = [
      { x: I - g / 2, y: F - M / 2 },
      { x: I + g / 2, y: F - M / 2 },
      { x: I + g / 2, y: F - M / 2 + d },
      { x: I + h.width / 2, y: F - M / 2 + d },
      { x: I + h.width / 2 / 2, y: F + M / 2 },
      { x: I - h.width / 2, y: F + M / 2 },
      { x: I - h.width / 2, y: F - M / 2 + d },
      { x: I - g / 2, y: F - M / 2 + d }
    ], z.polygon(e, k, R);
  }, c;
}
p(nf, "icon");
async function sf(t, e, { config: { themeVariables: r, flowchart: i } }) {
  const { labelStyles: a } = G(e);
  e.labelStyle = a;
  const n = e.assetHeight ?? 48, o = e.assetWidth ?? 48, s = Math.max(n, o), l = i?.wrappingWidth;
  e.width = Math.max(s, l ?? 0);
  const { shapeSvg: c, bbox: h, label: u } = await Q(t, e, "icon-shape default"), f = 20, d = e.label ? 8 : 0, g = e.pos === "t", { nodeBorder: m, mainBkg: y } = r, { stylesMap: x } = or(e), b = H.svg(c), C = j(e, {});
  e.look !== "handDrawn" && (C.roughness = 0, C.fillStyle = "solid");
  const w = x.get("fill");
  C.stroke = w ?? y;
  const v = c.append("g");
  e.icon && v.html(
    `<g>${await ia(e.icon, {
      height: s,
      width: s,
      fallbackPrefix: ""
    })}</g>`
  );
  const B = v.node().getBBox(), L = B.width, S = B.height, D = B.x, O = B.y, A = Math.max(L, S) * Math.SQRT2 + f * 2, R = b.circle(0, 0, A, C), I = Math.max(A, h.width), F = A + h.height + d, M = b.rectangle(-I / 2, -F / 2, I, F, {
    ...C,
    fill: "transparent",
    stroke: "none"
  }), k = c.insert(() => R, ":first-child"), $ = c.insert(() => M);
  return v.attr(
    "transform",
    `translate(${-L / 2 - D},${g ? h.height / 2 + d / 2 - S / 2 - O : -h.height / 2 - d / 2 - S / 2 - O})`
  ), v.attr("style", `color: ${x.get("stroke") ?? m};`), u.attr(
    "transform",
    `translate(${-h.width / 2 - (h.x - (h.left ?? 0))},${g ? -F / 2 : F / 2 - h.height})`
  ), k.attr(
    "transform",
    `translate(0,${g ? h.height / 2 + d / 2 : -h.height / 2 - d / 2})`
  ), Y(e, $), e.intersect = function(T) {
    return E.info("iconSquare intersect", e, T), z.rect(e, T);
  }, c;
}
p(sf, "iconCircle");
async function of(t, e, { config: { themeVariables: r, flowchart: i } }) {
  const { labelStyles: a } = G(e);
  e.labelStyle = a;
  const n = e.assetHeight ?? 48, o = e.assetWidth ?? 48, s = Math.max(n, o), l = i?.wrappingWidth;
  e.width = Math.max(s, l ?? 0);
  const { shapeSvg: c, bbox: h, halfPadding: u, label: f } = await Q(
    t,
    e,
    "icon-shape default"
  ), d = e.pos === "t", g = s + u * 2, m = s + u * 2, { nodeBorder: y, mainBkg: x } = r, { stylesMap: b } = or(e), C = -m / 2, w = -g / 2, v = e.label ? 8 : 0, B = H.svg(c), L = j(e, {});
  e.look !== "handDrawn" && (L.roughness = 0, L.fillStyle = "solid");
  const S = b.get("fill");
  L.stroke = S ?? x;
  const D = B.path(ae(C, w, m, g, 5), L), O = Math.max(m, h.width), A = g + h.height + v, R = B.rectangle(-O / 2, -A / 2, O, A, {
    ...L,
    fill: "transparent",
    stroke: "none"
  }), I = c.insert(() => D, ":first-child").attr("class", "icon-shape2"), F = c.insert(() => R);
  if (e.icon) {
    const M = c.append("g");
    M.html(
      `<g>${await ia(e.icon, {
        height: s,
        width: s,
        fallbackPrefix: ""
      })}</g>`
    );
    const k = M.node().getBBox(), $ = k.width, T = k.height, P = k.x, q = k.y;
    M.attr(
      "transform",
      `translate(${-$ / 2 - P},${d ? h.height / 2 + v / 2 - T / 2 - q : -h.height / 2 - v / 2 - T / 2 - q})`
    ), M.attr("style", `color: ${b.get("stroke") ?? y};`);
  }
  return f.attr(
    "transform",
    `translate(${-h.width / 2 - (h.x - (h.left ?? 0))},${d ? -A / 2 : A / 2 - h.height})`
  ), I.attr(
    "transform",
    `translate(0,${d ? h.height / 2 + v / 2 : -h.height / 2 - v / 2})`
  ), Y(e, F), e.intersect = function(M) {
    if (E.info("iconSquare intersect", e, M), !e.label)
      return z.rect(e, M);
    const k = e.x ?? 0, $ = e.y ?? 0, T = e.height ?? 0;
    let P = [];
    return d ? P = [
      { x: k - h.width / 2, y: $ - T / 2 },
      { x: k + h.width / 2, y: $ - T / 2 },
      { x: k + h.width / 2, y: $ - T / 2 + h.height + v },
      { x: k + m / 2, y: $ - T / 2 + h.height + v },
      { x: k + m / 2, y: $ + T / 2 },
      { x: k - m / 2, y: $ + T / 2 },
      { x: k - m / 2, y: $ - T / 2 + h.height + v },
      { x: k - h.width / 2, y: $ - T / 2 + h.height + v }
    ] : P = [
      { x: k - m / 2, y: $ - T / 2 },
      { x: k + m / 2, y: $ - T / 2 },
      { x: k + m / 2, y: $ - T / 2 + g },
      { x: k + h.width / 2, y: $ - T / 2 + g },
      { x: k + h.width / 2 / 2, y: $ + T / 2 },
      { x: k - h.width / 2, y: $ + T / 2 },
      { x: k - h.width / 2, y: $ - T / 2 + g },
      { x: k - m / 2, y: $ - T / 2 + g }
    ], z.polygon(e, P, M);
  }, c;
}
p(of, "iconRounded");
async function lf(t, e, { config: { themeVariables: r, flowchart: i } }) {
  const { labelStyles: a } = G(e);
  e.labelStyle = a;
  const n = e.assetHeight ?? 48, o = e.assetWidth ?? 48, s = Math.max(n, o), l = i?.wrappingWidth;
  e.width = Math.max(s, l ?? 0);
  const { shapeSvg: c, bbox: h, halfPadding: u, label: f } = await Q(
    t,
    e,
    "icon-shape default"
  ), d = e.pos === "t", g = s + u * 2, m = s + u * 2, { nodeBorder: y, mainBkg: x } = r, { stylesMap: b } = or(e), C = -m / 2, w = -g / 2, v = e.label ? 8 : 0, B = H.svg(c), L = j(e, {});
  e.look !== "handDrawn" && (L.roughness = 0, L.fillStyle = "solid");
  const S = b.get("fill");
  L.stroke = S ?? x;
  const D = B.path(ae(C, w, m, g, 0.1), L), O = Math.max(m, h.width), A = g + h.height + v, R = B.rectangle(-O / 2, -A / 2, O, A, {
    ...L,
    fill: "transparent",
    stroke: "none"
  }), I = c.insert(() => D, ":first-child"), F = c.insert(() => R);
  if (e.icon) {
    const M = c.append("g");
    M.html(
      `<g>${await ia(e.icon, {
        height: s,
        width: s,
        fallbackPrefix: ""
      })}</g>`
    );
    const k = M.node().getBBox(), $ = k.width, T = k.height, P = k.x, q = k.y;
    M.attr(
      "transform",
      `translate(${-$ / 2 - P},${d ? h.height / 2 + v / 2 - T / 2 - q : -h.height / 2 - v / 2 - T / 2 - q})`
    ), M.attr("style", `color: ${b.get("stroke") ?? y};`);
  }
  return f.attr(
    "transform",
    `translate(${-h.width / 2 - (h.x - (h.left ?? 0))},${d ? -A / 2 : A / 2 - h.height})`
  ), I.attr(
    "transform",
    `translate(0,${d ? h.height / 2 + v / 2 : -h.height / 2 - v / 2})`
  ), Y(e, F), e.intersect = function(M) {
    if (E.info("iconSquare intersect", e, M), !e.label)
      return z.rect(e, M);
    const k = e.x ?? 0, $ = e.y ?? 0, T = e.height ?? 0;
    let P = [];
    return d ? P = [
      { x: k - h.width / 2, y: $ - T / 2 },
      { x: k + h.width / 2, y: $ - T / 2 },
      { x: k + h.width / 2, y: $ - T / 2 + h.height + v },
      { x: k + m / 2, y: $ - T / 2 + h.height + v },
      { x: k + m / 2, y: $ + T / 2 },
      { x: k - m / 2, y: $ + T / 2 },
      { x: k - m / 2, y: $ - T / 2 + h.height + v },
      { x: k - h.width / 2, y: $ - T / 2 + h.height + v }
    ] : P = [
      { x: k - m / 2, y: $ - T / 2 },
      { x: k + m / 2, y: $ - T / 2 },
      { x: k + m / 2, y: $ - T / 2 + g },
      { x: k + h.width / 2, y: $ - T / 2 + g },
      { x: k + h.width / 2 / 2, y: $ + T / 2 },
      { x: k - h.width / 2, y: $ + T / 2 },
      { x: k - h.width / 2, y: $ - T / 2 + g },
      { x: k - m / 2, y: $ - T / 2 + g }
    ], z.polygon(e, P, M);
  }, c;
}
p(lf, "iconSquare");
async function cf(t, e, { config: { flowchart: r } }) {
  const i = new Image();
  i.src = e?.img ?? "", await i.decode();
  const a = Number(i.naturalWidth.toString().replace("px", "")), n = Number(i.naturalHeight.toString().replace("px", ""));
  e.imageAspectRatio = a / n;
  const { labelStyles: o } = G(e);
  e.labelStyle = o;
  const s = r?.wrappingWidth;
  e.defaultWidth = r?.wrappingWidth;
  const l = Math.max(
    e.label ? s ?? 0 : 0,
    e?.assetWidth ?? a
  ), c = e.constraint === "on" && e?.assetHeight ? e.assetHeight * e.imageAspectRatio : l, h = e.constraint === "on" ? c / e.imageAspectRatio : e?.assetHeight ?? n;
  e.width = Math.max(c, s ?? 0);
  const { shapeSvg: u, bbox: f, label: d } = await Q(t, e, "image-shape default"), g = e.pos === "t", m = -c / 2, y = -h / 2, x = e.label ? 8 : 0, b = H.svg(u), C = j(e, {});
  e.look !== "handDrawn" && (C.roughness = 0, C.fillStyle = "solid");
  const w = b.rectangle(m, y, c, h, C), v = Math.max(c, f.width), B = h + f.height + x, L = b.rectangle(-v / 2, -B / 2, v, B, {
    ...C,
    fill: "none",
    stroke: "none"
  }), S = u.insert(() => w, ":first-child"), D = u.insert(() => L);
  if (e.img) {
    const O = u.append("image");
    O.attr("href", e.img), O.attr("width", c), O.attr("height", h), O.attr("preserveAspectRatio", "none"), O.attr(
      "transform",
      `translate(${-c / 2},${g ? B / 2 - h : -B / 2})`
    );
  }
  return d.attr(
    "transform",
    `translate(${-f.width / 2 - (f.x - (f.left ?? 0))},${g ? -h / 2 - f.height / 2 - x / 2 : h / 2 - f.height / 2 + x / 2})`
  ), S.attr(
    "transform",
    `translate(0,${g ? f.height / 2 + x / 2 : -f.height / 2 - x / 2})`
  ), Y(e, D), e.intersect = function(O) {
    if (E.info("iconSquare intersect", e, O), !e.label)
      return z.rect(e, O);
    const A = e.x ?? 0, R = e.y ?? 0, I = e.height ?? 0;
    let F = [];
    return g ? F = [
      { x: A - f.width / 2, y: R - I / 2 },
      { x: A + f.width / 2, y: R - I / 2 },
      { x: A + f.width / 2, y: R - I / 2 + f.height + x },
      { x: A + c / 2, y: R - I / 2 + f.height + x },
      { x: A + c / 2, y: R + I / 2 },
      { x: A - c / 2, y: R + I / 2 },
      { x: A - c / 2, y: R - I / 2 + f.height + x },
      { x: A - f.width / 2, y: R - I / 2 + f.height + x }
    ] : F = [
      { x: A - c / 2, y: R - I / 2 },
      { x: A + c / 2, y: R - I / 2 },
      { x: A + c / 2, y: R - I / 2 + h },
      { x: A + f.width / 2, y: R - I / 2 + h },
      { x: A + f.width / 2 / 2, y: R + I / 2 },
      { x: A - f.width / 2, y: R + I / 2 },
      { x: A - f.width / 2, y: R - I / 2 + h },
      { x: A - c / 2, y: R - I / 2 + h }
    ], z.polygon(e, F, O);
  }, u;
}
p(cf, "imageSquare");
async function hf(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n } = await Q(t, e, K(e)), o = Math.max(n.width + (e.padding ?? 0) * 2, e?.width ?? 0), s = Math.max(n.height + (e.padding ?? 0) * 2, e?.height ?? 0), l = [
    { x: 0, y: 0 },
    { x: o, y: 0 },
    { x: o + 3 * s / 6, y: -s },
    { x: -3 * s / 6, y: -s }
  ];
  let c;
  const { cssStyles: h } = e;
  if (e.look === "handDrawn") {
    const u = H.svg(a), f = j(e, {}), d = rt(l), g = u.path(d, f);
    c = a.insert(() => g, ":first-child").attr("transform", `translate(${-o / 2}, ${s / 2})`), h && c.attr("style", h);
  } else
    c = ne(a, o, s, l);
  return i && c.attr("style", i), e.width = o, e.height = s, Y(e, c), e.intersect = function(u) {
    return z.polygon(e, l, u);
  }, a;
}
p(hf, "inv_trapezoid");
async function Vr(t, e, r) {
  const { labelStyles: i, nodeStyles: a } = G(e);
  e.labelStyle = i;
  const { shapeSvg: n, bbox: o } = await Q(t, e, K(e)), s = Math.max(o.width + r.labelPaddingX * 2, e?.width || 0), l = Math.max(o.height + r.labelPaddingY * 2, e?.height || 0), c = -s / 2, h = -l / 2;
  let u, { rx: f, ry: d } = e;
  const { cssStyles: g } = e;
  if (r?.rx && r.ry && (f = r.rx, d = r.ry), e.look === "handDrawn") {
    const m = H.svg(n), y = j(e, {}), x = f || d ? m.path(ae(c, h, s, l, f || 0), y) : m.rectangle(c, h, s, l, y);
    u = n.insert(() => x, ":first-child"), u.attr("class", "basic label-container").attr("style", vt(g));
  } else
    u = n.insert("rect", ":first-child"), u.attr("class", "basic label-container").attr("style", a).attr("rx", vt(f)).attr("ry", vt(d)).attr("x", c).attr("y", h).attr("width", s).attr("height", l);
  return Y(e, u), e.intersect = function(m) {
    return z.rect(e, m);
  }, n;
}
p(Vr, "drawRect");
async function uf(t, e) {
  const { shapeSvg: r, bbox: i, label: a } = await Q(t, e, "label"), n = r.insert("rect", ":first-child");
  return n.attr("width", 0.1).attr("height", 0.1), r.attr("class", "label edgeLabel"), a.attr(
    "transform",
    `translate(${-(i.width / 2) - (i.x - (i.left ?? 0))}, ${-(i.height / 2) - (i.y - (i.top ?? 0))})`
  ), Y(e, n), e.intersect = function(l) {
    return z.rect(e, l);
  }, r;
}
p(uf, "labelRect");
async function ff(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n } = await Q(t, e, K(e)), o = Math.max(n.width + (e.padding ?? 0), e?.width ?? 0), s = Math.max(n.height + (e.padding ?? 0), e?.height ?? 0), l = [
    { x: 0, y: 0 },
    { x: o + 3 * s / 6, y: 0 },
    { x: o, y: -s },
    { x: -(3 * s) / 6, y: -s }
  ];
  let c;
  const { cssStyles: h } = e;
  if (e.look === "handDrawn") {
    const u = H.svg(a), f = j(e, {}), d = rt(l), g = u.path(d, f);
    c = a.insert(() => g, ":first-child").attr("transform", `translate(${-o / 2}, ${s / 2})`), h && c.attr("style", h);
  } else
    c = ne(a, o, s, l);
  return i && c.attr("style", i), e.width = o, e.height = s, Y(e, c), e.intersect = function(u) {
    return z.polygon(e, l, u);
  }, a;
}
p(ff, "lean_left");
async function df(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n } = await Q(t, e, K(e)), o = Math.max(n.width + (e.padding ?? 0), e?.width ?? 0), s = Math.max(n.height + (e.padding ?? 0), e?.height ?? 0), l = [
    { x: -3 * s / 6, y: 0 },
    { x: o, y: 0 },
    { x: o + 3 * s / 6, y: -s },
    { x: 0, y: -s }
  ];
  let c;
  const { cssStyles: h } = e;
  if (e.look === "handDrawn") {
    const u = H.svg(a), f = j(e, {}), d = rt(l), g = u.path(d, f);
    c = a.insert(() => g, ":first-child").attr("transform", `translate(${-o / 2}, ${s / 2})`), h && c.attr("style", h);
  } else
    c = ne(a, o, s, l);
  return i && c.attr("style", i), e.width = o, e.height = s, Y(e, c), e.intersect = function(u) {
    return z.polygon(e, l, u);
  }, a;
}
p(df, "lean_right");
function pf(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.label = "", e.labelStyle = r;
  const a = t.insert("g").attr("class", K(e)).attr("id", e.domId ?? e.id), { cssStyles: n } = e, o = Math.max(35, e?.width ?? 0), s = Math.max(35, e?.height ?? 0), l = 7, c = [
    { x: o, y: 0 },
    { x: 0, y: s + l / 2 },
    { x: o - 2 * l, y: s + l / 2 },
    { x: 0, y: 2 * s },
    { x: o, y: s - l / 2 },
    { x: 2 * l, y: s - l / 2 }
  ], h = H.svg(a), u = j(e, {});
  e.look !== "handDrawn" && (u.roughness = 0, u.fillStyle = "solid");
  const f = rt(c), d = h.path(f, u), g = a.insert(() => d, ":first-child");
  return n && e.look !== "handDrawn" && g.selectAll("path").attr("style", n), i && e.look !== "handDrawn" && g.selectAll("path").attr("style", i), g.attr("transform", `translate(-${o / 2},${-s})`), Y(e, g), e.intersect = function(m) {
    return E.info("lightningBolt intersect", e, m), z.polygon(e, c, m);
  }, a;
}
p(pf, "lightningBolt");
var EC = /* @__PURE__ */ p((t, e, r, i, a, n, o) => [
  `M${t},${e + n}`,
  `a${a},${n} 0,0,0 ${r},0`,
  `a${a},${n} 0,0,0 ${-r},0`,
  `l0,${i}`,
  `a${a},${n} 0,0,0 ${r},0`,
  `l0,${-i}`,
  `M${t},${e + n + o}`,
  `a${a},${n} 0,0,0 ${r},0`
].join(" "), "createCylinderPathD"), OC = /* @__PURE__ */ p((t, e, r, i, a, n, o) => [
  `M${t},${e + n}`,
  `M${t + r},${e + n}`,
  `a${a},${n} 0,0,0 ${-r},0`,
  `l0,${i}`,
  `a${a},${n} 0,0,0 ${r},0`,
  `l0,${-i}`,
  `M${t},${e + n + o}`,
  `a${a},${n} 0,0,0 ${r},0`
].join(" "), "createOuterCylinderPathD"), DC = /* @__PURE__ */ p((t, e, r, i, a, n) => [`M${t - r / 2},${-i / 2}`, `a${a},${n} 0,0,0 ${r},0`].join(" "), "createInnerCylinderPathD");
async function gf(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n, label: o } = await Q(t, e, K(e)), s = Math.max(n.width + (e.padding ?? 0), e.width ?? 0), l = s / 2, c = l / (2.5 + s / 50), h = Math.max(n.height + c + (e.padding ?? 0), e.height ?? 0), u = h * 0.1;
  let f;
  const { cssStyles: d } = e;
  if (e.look === "handDrawn") {
    const g = H.svg(a), m = OC(0, 0, s, h, l, c, u), y = DC(0, c, s, h, l, c), x = j(e, {}), b = g.path(m, x), C = g.path(y, x);
    a.insert(() => C, ":first-child").attr("class", "line"), f = a.insert(() => b, ":first-child"), f.attr("class", "basic label-container"), d && f.attr("style", d);
  } else {
    const g = EC(0, 0, s, h, l, c, u);
    f = a.insert("path", ":first-child").attr("d", g).attr("class", "basic label-container").attr("style", vt(d)).attr("style", i);
  }
  return f.attr("label-offset-y", c), f.attr("transform", `translate(${-s / 2}, ${-(h / 2 + c)})`), Y(e, f), o.attr(
    "transform",
    `translate(${-(n.width / 2) - (n.x - (n.left ?? 0))}, ${-(n.height / 2) + c - (n.y - (n.top ?? 0))})`
  ), e.intersect = function(g) {
    const m = z.rect(e, g), y = m.x - (e.x ?? 0);
    if (l != 0 && (Math.abs(y) < (e.width ?? 0) / 2 || Math.abs(y) == (e.width ?? 0) / 2 && Math.abs(m.y - (e.y ?? 0)) > (e.height ?? 0) / 2 - c)) {
      let x = c * c * (1 - y * y / (l * l));
      x > 0 && (x = Math.sqrt(x)), x = c - x, g.y - (e.y ?? 0) > 0 && (x = -x), m.y += x;
    }
    return m;
  }, a;
}
p(gf, "linedCylinder");
async function mf(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n, label: o } = await Q(t, e, K(e)), s = Math.max(n.width + (e.padding ?? 0) * 2, e?.width ?? 0), l = Math.max(n.height + (e.padding ?? 0) * 2, e?.height ?? 0), c = l / 4, h = l + c, { cssStyles: u } = e, f = H.svg(a), d = j(e, {});
  e.look !== "handDrawn" && (d.roughness = 0, d.fillStyle = "solid");
  const g = [
    { x: -s / 2 - s / 2 * 0.1, y: -h / 2 },
    { x: -s / 2 - s / 2 * 0.1, y: h / 2 },
    ...pe(
      -s / 2 - s / 2 * 0.1,
      h / 2,
      s / 2 + s / 2 * 0.1,
      h / 2,
      c,
      0.8
    ),
    { x: s / 2 + s / 2 * 0.1, y: -h / 2 },
    { x: -s / 2 - s / 2 * 0.1, y: -h / 2 },
    { x: -s / 2, y: -h / 2 },
    { x: -s / 2, y: h / 2 * 1.1 },
    { x: -s / 2, y: -h / 2 }
  ], m = f.polygon(
    g.map((x) => [x.x, x.y]),
    d
  ), y = a.insert(() => m, ":first-child");
  return y.attr("class", "basic label-container"), u && e.look !== "handDrawn" && y.selectAll("path").attr("style", u), i && e.look !== "handDrawn" && y.selectAll("path").attr("style", i), y.attr("transform", `translate(0,${-c / 2})`), o.attr(
    "transform",
    `translate(${-s / 2 + (e.padding ?? 0) + s / 2 * 0.1 / 2 - (n.x - (n.left ?? 0))},${-l / 2 + (e.padding ?? 0) - c / 2 - (n.y - (n.top ?? 0))})`
  ), Y(e, y), e.intersect = function(x) {
    return z.polygon(e, g, x);
  }, a;
}
p(mf, "linedWaveEdgedRect");
async function yf(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n, label: o } = await Q(t, e, K(e)), s = Math.max(n.width + (e.padding ?? 0) * 2, e?.width ?? 0), l = Math.max(n.height + (e.padding ?? 0) * 2, e?.height ?? 0), c = 5, h = -s / 2, u = -l / 2, { cssStyles: f } = e, d = H.svg(a), g = j(e, {}), m = [
    { x: h - c, y: u + c },
    { x: h - c, y: u + l + c },
    { x: h + s - c, y: u + l + c },
    { x: h + s - c, y: u + l },
    { x: h + s, y: u + l },
    { x: h + s, y: u + l - c },
    { x: h + s + c, y: u + l - c },
    { x: h + s + c, y: u - c },
    { x: h + c, y: u - c },
    { x: h + c, y: u },
    { x: h, y: u },
    { x: h, y: u + c }
  ], y = [
    { x: h, y: u + c },
    { x: h + s - c, y: u + c },
    { x: h + s - c, y: u + l },
    { x: h + s, y: u + l },
    { x: h + s, y: u },
    { x: h, y: u }
  ];
  e.look !== "handDrawn" && (g.roughness = 0, g.fillStyle = "solid");
  const x = rt(m), b = d.path(x, g), C = rt(y), w = d.path(C, { ...g, fill: "none" }), v = a.insert(() => w, ":first-child");
  return v.insert(() => b, ":first-child"), v.attr("class", "basic label-container"), f && e.look !== "handDrawn" && v.selectAll("path").attr("style", f), i && e.look !== "handDrawn" && v.selectAll("path").attr("style", i), o.attr(
    "transform",
    `translate(${-(n.width / 2) - c - (n.x - (n.left ?? 0))}, ${-(n.height / 2) + c - (n.y - (n.top ?? 0))})`
  ), Y(e, v), e.intersect = function(B) {
    return z.polygon(e, m, B);
  }, a;
}
p(yf, "multiRect");
async function xf(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n, label: o } = await Q(t, e, K(e)), s = Math.max(n.width + (e.padding ?? 0) * 2, e?.width ?? 0), l = Math.max(n.height + (e.padding ?? 0) * 2, e?.height ?? 0), c = l / 4, h = l + c, u = -s / 2, f = -h / 2, d = 5, { cssStyles: g } = e, m = pe(
    u - d,
    f + h + d,
    u + s - d,
    f + h + d,
    c,
    0.8
  ), y = m?.[m.length - 1], x = [
    { x: u - d, y: f + d },
    { x: u - d, y: f + h + d },
    ...m,
    { x: u + s - d, y: y.y - d },
    { x: u + s, y: y.y - d },
    { x: u + s, y: y.y - 2 * d },
    { x: u + s + d, y: y.y - 2 * d },
    { x: u + s + d, y: f - d },
    { x: u + d, y: f - d },
    { x: u + d, y: f },
    { x: u, y: f },
    { x: u, y: f + d }
  ], b = [
    { x: u, y: f + d },
    { x: u + s - d, y: f + d },
    { x: u + s - d, y: y.y - d },
    { x: u + s, y: y.y - d },
    { x: u + s, y: f },
    { x: u, y: f }
  ], C = H.svg(a), w = j(e, {});
  e.look !== "handDrawn" && (w.roughness = 0, w.fillStyle = "solid");
  const v = rt(x), B = C.path(v, w), L = rt(b), S = C.path(L, w), D = a.insert(() => B, ":first-child");
  return D.insert(() => S), D.attr("class", "basic label-container"), g && e.look !== "handDrawn" && D.selectAll("path").attr("style", g), i && e.look !== "handDrawn" && D.selectAll("path").attr("style", i), D.attr("transform", `translate(0,${-c / 2})`), o.attr(
    "transform",
    `translate(${-(n.width / 2) - d - (n.x - (n.left ?? 0))}, ${-(n.height / 2) + d - c / 2 - (n.y - (n.top ?? 0))})`
  ), Y(e, D), e.intersect = function(O) {
    return z.polygon(e, x, O);
  }, a;
}
p(xf, "multiWaveEdgedRectangle");
async function bf(t, e, { config: { themeVariables: r } }) {
  const { labelStyles: i, nodeStyles: a } = G(e);
  e.labelStyle = i, e.useHtmlLabels || Lt().flowchart?.htmlLabels !== !1 || (e.centerLabel = !0);
  const { shapeSvg: o, bbox: s } = await Q(t, e, K(e)), l = Math.max(s.width + (e.padding ?? 0) * 2, e?.width ?? 0), c = Math.max(s.height + (e.padding ?? 0) * 2, e?.height ?? 0), h = -l / 2, u = -c / 2, { cssStyles: f } = e, d = H.svg(o), g = j(e, {
    fill: r.noteBkgColor,
    stroke: r.noteBorderColor
  });
  e.look !== "handDrawn" && (g.roughness = 0, g.fillStyle = "solid");
  const m = d.rectangle(h, u, l, c, g), y = o.insert(() => m, ":first-child");
  return y.attr("class", "basic label-container"), f && e.look !== "handDrawn" && y.selectAll("path").attr("style", f), a && e.look !== "handDrawn" && y.selectAll("path").attr("style", a), Y(e, y), e.intersect = function(x) {
    return z.rect(e, x);
  }, o;
}
p(bf, "note");
var PC = /* @__PURE__ */ p((t, e, r) => [
  `M${t + r / 2},${e}`,
  `L${t + r},${e - r / 2}`,
  `L${t + r / 2},${e - r}`,
  `L${t},${e - r / 2}`,
  "Z"
].join(" "), "createDecisionBoxPathD");
async function Cf(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n } = await Q(t, e, K(e)), o = n.width + e.padding, s = n.height + e.padding, l = o + s, c = [
    { x: l / 2, y: 0 },
    { x: l, y: -l / 2 },
    { x: l / 2, y: -l },
    { x: 0, y: -l / 2 }
  ];
  let h;
  const { cssStyles: u } = e;
  if (e.look === "handDrawn") {
    const f = H.svg(a), d = j(e, {}), g = PC(0, 0, l), m = f.path(g, d);
    h = a.insert(() => m, ":first-child").attr("transform", `translate(${-l / 2}, ${l / 2})`), u && h.attr("style", u);
  } else
    h = ne(a, l, l, c);
  return i && h.attr("style", i), Y(e, h), e.intersect = function(f) {
    return E.debug(
      `APA12 Intersect called SPLIT
point:`,
      f,
      `
node:
`,
      e,
      `
res:`,
      z.polygon(e, c, f)
    ), z.polygon(e, c, f);
  }, a;
}
p(Cf, "question");
async function _f(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n, label: o } = await Q(t, e, K(e)), s = Math.max(n.width + (e.padding ?? 0), e?.width ?? 0), l = Math.max(n.height + (e.padding ?? 0), e?.height ?? 0), c = -s / 2, h = -l / 2, u = h / 2, f = [
    { x: c + u, y: h },
    { x: c, y: 0 },
    { x: c + u, y: -h },
    { x: -c, y: -h },
    { x: -c, y: h }
  ], { cssStyles: d } = e, g = H.svg(a), m = j(e, {});
  e.look !== "handDrawn" && (m.roughness = 0, m.fillStyle = "solid");
  const y = rt(f), x = g.path(y, m), b = a.insert(() => x, ":first-child");
  return b.attr("class", "basic label-container"), d && e.look !== "handDrawn" && b.selectAll("path").attr("style", d), i && e.look !== "handDrawn" && b.selectAll("path").attr("style", i), b.attr("transform", `translate(${-u / 2},0)`), o.attr(
    "transform",
    `translate(${-u / 2 - n.width / 2 - (n.x - (n.left ?? 0))}, ${-(n.height / 2) - (n.y - (n.top ?? 0))})`
  ), Y(e, b), e.intersect = function(C) {
    return z.polygon(e, f, C);
  }, a;
}
p(_f, "rect_left_inv_arrow");
async function vf(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  let a;
  e.cssClasses ? a = "node " + e.cssClasses : a = "node default";
  const n = t.insert("g").attr("class", a).attr("id", e.domId || e.id), o = n.insert("g"), s = n.insert("g").attr("class", "label").attr("style", i), l = e.description, c = e.label, h = s.node().appendChild(await Be(c, e.labelStyle, !0, !0));
  let u = { width: 0, height: 0 };
  if (ft(it()?.flowchart?.htmlLabels)) {
    const S = h.children[0], D = et(h);
    u = S.getBoundingClientRect(), D.attr("width", u.width), D.attr("height", u.height);
  }
  E.info("Text 2", l);
  const f = l || [], d = h.getBBox(), g = s.node().appendChild(
    await Be(
      f.join ? f.join("<br/>") : f,
      e.labelStyle,
      !0,
      !0
    )
  ), m = g.children[0], y = et(g);
  u = m.getBoundingClientRect(), y.attr("width", u.width), y.attr("height", u.height);
  const x = (e.padding || 0) / 2;
  et(g).attr(
    "transform",
    "translate( " + (u.width > d.width ? 0 : (d.width - u.width) / 2) + ", " + (d.height + x + 5) + ")"
  ), et(h).attr(
    "transform",
    "translate( " + (u.width < d.width ? 0 : -(d.width - u.width) / 2) + ", 0)"
  ), u = s.node().getBBox(), s.attr(
    "transform",
    "translate(" + -u.width / 2 + ", " + (-u.height / 2 - x + 3) + ")"
  );
  const b = u.width + (e.padding || 0), C = u.height + (e.padding || 0), w = -u.width / 2 - x, v = -u.height / 2 - x;
  let B, L;
  if (e.look === "handDrawn") {
    const S = H.svg(n), D = j(e, {}), O = S.path(
      ae(w, v, b, C, e.rx || 0),
      D
    ), A = S.line(
      -u.width / 2 - x,
      -u.height / 2 - x + d.height + x,
      u.width / 2 + x,
      -u.height / 2 - x + d.height + x,
      D
    );
    L = n.insert(() => (E.debug("Rough node insert CXC", O), A), ":first-child"), B = n.insert(() => (E.debug("Rough node insert CXC", O), O), ":first-child");
  } else
    B = o.insert("rect", ":first-child"), L = o.insert("line"), B.attr("class", "outer title-state").attr("style", i).attr("x", -u.width / 2 - x).attr("y", -u.height / 2 - x).attr("width", u.width + (e.padding || 0)).attr("height", u.height + (e.padding || 0)), L.attr("class", "divider").attr("x1", -u.width / 2 - x).attr("x2", u.width / 2 + x).attr("y1", -u.height / 2 - x + d.height + x).attr("y2", -u.height / 2 - x + d.height + x);
  return Y(e, B), e.intersect = function(S) {
    return z.rect(e, S);
  }, n;
}
p(vf, "rectWithTitle");
async function wf(t, e) {
  const r = {
    rx: 5,
    ry: 5,
    labelPaddingX: (e?.padding || 0) * 1,
    labelPaddingY: (e?.padding || 0) * 1
  };
  return Vr(t, e, r);
}
p(wf, "roundedRect");
async function kf(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n, label: o } = await Q(t, e, K(e)), s = e?.padding ?? 0, l = Math.max(n.width + (e.padding ?? 0) * 2, e?.width ?? 0), c = Math.max(n.height + (e.padding ?? 0) * 2, e?.height ?? 0), h = -n.width / 2 - s, u = -n.height / 2 - s, { cssStyles: f } = e, d = H.svg(a), g = j(e, {});
  e.look !== "handDrawn" && (g.roughness = 0, g.fillStyle = "solid");
  const m = [
    { x: h, y: u },
    { x: h + l + 8, y: u },
    { x: h + l + 8, y: u + c },
    { x: h - 8, y: u + c },
    { x: h - 8, y: u },
    { x: h, y: u },
    { x: h, y: u + c }
  ], y = d.polygon(
    m.map((b) => [b.x, b.y]),
    g
  ), x = a.insert(() => y, ":first-child");
  return x.attr("class", "basic label-container").attr("style", vt(f)), i && e.look !== "handDrawn" && x.selectAll("path").attr("style", i), f && e.look !== "handDrawn" && x.selectAll("path").attr("style", i), o.attr(
    "transform",
    `translate(${-l / 2 + 4 + (e.padding ?? 0) - (n.x - (n.left ?? 0))},${-c / 2 + (e.padding ?? 0) - (n.y - (n.top ?? 0))})`
  ), Y(e, x), e.intersect = function(b) {
    return z.rect(e, b);
  }, a;
}
p(kf, "shadedProcess");
async function Sf(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n, label: o } = await Q(t, e, K(e)), s = Math.max(n.width + (e.padding ?? 0) * 2, e?.width ?? 0), l = Math.max(n.height + (e.padding ?? 0) * 2, e?.height ?? 0), c = -s / 2, h = -l / 2, { cssStyles: u } = e, f = H.svg(a), d = j(e, {});
  e.look !== "handDrawn" && (d.roughness = 0, d.fillStyle = "solid");
  const g = [
    { x: c, y: h },
    { x: c, y: h + l },
    { x: c + s, y: h + l },
    { x: c + s, y: h - l / 2 }
  ], m = rt(g), y = f.path(m, d), x = a.insert(() => y, ":first-child");
  return x.attr("class", "basic label-container"), u && e.look !== "handDrawn" && x.selectChildren("path").attr("style", u), i && e.look !== "handDrawn" && x.selectChildren("path").attr("style", i), x.attr("transform", `translate(0, ${l / 4})`), o.attr(
    "transform",
    `translate(${-s / 2 + (e.padding ?? 0) - (n.x - (n.left ?? 0))}, ${-l / 4 + (e.padding ?? 0) - (n.y - (n.top ?? 0))})`
  ), Y(e, x), e.intersect = function(b) {
    return z.polygon(e, g, b);
  }, a;
}
p(Sf, "slopedRect");
async function Tf(t, e) {
  const r = {
    rx: 0,
    ry: 0,
    labelPaddingX: (e?.padding || 0) * 2,
    labelPaddingY: (e?.padding || 0) * 1
  };
  return Vr(t, e, r);
}
p(Tf, "squareRect");
async function Bf(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n } = await Q(t, e, K(e)), o = n.height + e.padding, s = n.width + o / 4 + e.padding;
  let l;
  const { cssStyles: c } = e;
  if (e.look === "handDrawn") {
    const h = H.svg(a), u = j(e, {}), f = ae(-s / 2, -o / 2, s, o, o / 2), d = h.path(f, u);
    l = a.insert(() => d, ":first-child"), l.attr("class", "basic label-container").attr("style", vt(c));
  } else
    l = a.insert("rect", ":first-child"), l.attr("class", "basic label-container").attr("style", i).attr("rx", o / 2).attr("ry", o / 2).attr("x", -s / 2).attr("y", -o / 2).attr("width", s).attr("height", o);
  return Y(e, l), e.intersect = function(h) {
    return z.rect(e, h);
  }, a;
}
p(Bf, "stadium");
async function Lf(t, e) {
  return Vr(t, e, {
    rx: 5,
    ry: 5
  });
}
p(Lf, "state");
function Mf(t, e, { config: { themeVariables: r } }) {
  const { labelStyles: i, nodeStyles: a } = G(e);
  e.labelStyle = i;
  const { cssStyles: n } = e, { lineColor: o, stateBorder: s, nodeBorder: l } = r, c = t.insert("g").attr("class", "node default").attr("id", e.domId || e.id), h = H.svg(c), u = j(e, {});
  e.look !== "handDrawn" && (u.roughness = 0, u.fillStyle = "solid");
  const f = h.circle(0, 0, 14, {
    ...u,
    stroke: o,
    strokeWidth: 2
  }), d = s ?? l, g = h.circle(0, 0, 5, {
    ...u,
    fill: d,
    stroke: d,
    strokeWidth: 2,
    fillStyle: "solid"
  }), m = c.insert(() => f, ":first-child");
  return m.insert(() => g), n && m.selectAll("path").attr("style", n), a && m.selectAll("path").attr("style", a), Y(e, m), e.intersect = function(y) {
    return z.circle(e, 7, y);
  }, c;
}
p(Mf, "stateEnd");
function Af(t, e, { config: { themeVariables: r } }) {
  const { lineColor: i } = r, a = t.insert("g").attr("class", "node default").attr("id", e.domId || e.id);
  let n;
  if (e.look === "handDrawn") {
    const s = H.svg(a).circle(0, 0, 14, mC(i));
    n = a.insert(() => s), n.attr("class", "state-start").attr("r", 7).attr("width", 14).attr("height", 14);
  } else
    n = a.insert("circle", ":first-child"), n.attr("class", "state-start").attr("r", 7).attr("width", 14).attr("height", 14);
  return Y(e, n), e.intersect = function(o) {
    return z.circle(e, 7, o);
  }, a;
}
p(Af, "stateStart");
async function Ff(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n } = await Q(t, e, K(e)), o = (e?.padding || 0) / 2, s = n.width + e.padding, l = n.height + e.padding, c = -n.width / 2 - o, h = -n.height / 2 - o, u = [
    { x: 0, y: 0 },
    { x: s, y: 0 },
    { x: s, y: -l },
    { x: 0, y: -l },
    { x: 0, y: 0 },
    { x: -8, y: 0 },
    { x: s + 8, y: 0 },
    { x: s + 8, y: -l },
    { x: -8, y: -l },
    { x: -8, y: 0 }
  ];
  if (e.look === "handDrawn") {
    const f = H.svg(a), d = j(e, {}), g = f.rectangle(c - 8, h, s + 16, l, d), m = f.line(c, h, c, h + l, d), y = f.line(c + s, h, c + s, h + l, d);
    a.insert(() => m, ":first-child"), a.insert(() => y, ":first-child");
    const x = a.insert(() => g, ":first-child"), { cssStyles: b } = e;
    x.attr("class", "basic label-container").attr("style", vt(b)), Y(e, x);
  } else {
    const f = ne(a, s, l, u);
    i && f.attr("style", i), Y(e, f);
  }
  return e.intersect = function(f) {
    return z.polygon(e, u, f);
  }, a;
}
p(Ff, "subroutine");
async function $f(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n } = await Q(t, e, K(e)), o = Math.max(n.width + (e.padding ?? 0) * 2, e?.width ?? 0), s = Math.max(n.height + (e.padding ?? 0) * 2, e?.height ?? 0), l = -o / 2, c = -s / 2, h = 0.2 * s, u = 0.2 * s, { cssStyles: f } = e, d = H.svg(a), g = j(e, {}), m = [
    { x: l - h / 2, y: c },
    { x: l + o + h / 2, y: c },
    { x: l + o + h / 2, y: c + s },
    { x: l - h / 2, y: c + s }
  ], y = [
    { x: l + o - h / 2, y: c + s },
    { x: l + o + h / 2, y: c + s },
    { x: l + o + h / 2, y: c + s - u }
  ];
  e.look !== "handDrawn" && (g.roughness = 0, g.fillStyle = "solid");
  const x = rt(m), b = d.path(x, g), C = rt(y), w = d.path(C, { ...g, fillStyle: "solid" }), v = a.insert(() => w, ":first-child");
  return v.insert(() => b, ":first-child"), v.attr("class", "basic label-container"), f && e.look !== "handDrawn" && v.selectAll("path").attr("style", f), i && e.look !== "handDrawn" && v.selectAll("path").attr("style", i), Y(e, v), e.intersect = function(B) {
    return z.polygon(e, m, B);
  }, a;
}
p($f, "taggedRect");
async function Ef(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n, label: o } = await Q(t, e, K(e)), s = Math.max(n.width + (e.padding ?? 0) * 2, e?.width ?? 0), l = Math.max(n.height + (e.padding ?? 0) * 2, e?.height ?? 0), c = l / 4, h = 0.2 * s, u = 0.2 * l, f = l + c, { cssStyles: d } = e, g = H.svg(a), m = j(e, {});
  e.look !== "handDrawn" && (m.roughness = 0, m.fillStyle = "solid");
  const y = [
    { x: -s / 2 - s / 2 * 0.1, y: f / 2 },
    ...pe(
      -s / 2 - s / 2 * 0.1,
      f / 2,
      s / 2 + s / 2 * 0.1,
      f / 2,
      c,
      0.8
    ),
    { x: s / 2 + s / 2 * 0.1, y: -f / 2 },
    { x: -s / 2 - s / 2 * 0.1, y: -f / 2 }
  ], x = -s / 2 + s / 2 * 0.1, b = -f / 2 - u * 0.4, C = [
    { x: x + s - h, y: (b + l) * 1.4 },
    { x: x + s, y: b + l - u },
    { x: x + s, y: (b + l) * 0.9 },
    ...pe(
      x + s,
      (b + l) * 1.3,
      x + s - h,
      (b + l) * 1.5,
      -l * 0.03,
      0.5
    )
  ], w = rt(y), v = g.path(w, m), B = rt(C), L = g.path(B, {
    ...m,
    fillStyle: "solid"
  }), S = a.insert(() => L, ":first-child");
  return S.insert(() => v, ":first-child"), S.attr("class", "basic label-container"), d && e.look !== "handDrawn" && S.selectAll("path").attr("style", d), i && e.look !== "handDrawn" && S.selectAll("path").attr("style", i), S.attr("transform", `translate(0,${-c / 2})`), o.attr(
    "transform",
    `translate(${-s / 2 + (e.padding ?? 0) - (n.x - (n.left ?? 0))},${-l / 2 + (e.padding ?? 0) - c / 2 - (n.y - (n.top ?? 0))})`
  ), Y(e, S), e.intersect = function(D) {
    return z.polygon(e, y, D);
  }, a;
}
p(Ef, "taggedWaveEdgedRectangle");
async function Of(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n } = await Q(t, e, K(e)), o = Math.max(n.width + e.padding, e?.width || 0), s = Math.max(n.height + e.padding, e?.height || 0), l = -o / 2, c = -s / 2, h = a.insert("rect", ":first-child");
  return h.attr("class", "text").attr("style", i).attr("rx", 0).attr("ry", 0).attr("x", l).attr("y", c).attr("width", o).attr("height", s), Y(e, h), e.intersect = function(u) {
    return z.rect(e, u);
  }, a;
}
p(Of, "text");
var IC = /* @__PURE__ */ p((t, e, r, i, a, n) => `M${t},${e}
    a${a},${n} 0,0,1 0,${-i}
    l${r},0
    a${a},${n} 0,0,1 0,${i}
    M${r},${-i}
    a${a},${n} 0,0,0 0,${i}
    l${-r},0`, "createCylinderPathD"), RC = /* @__PURE__ */ p((t, e, r, i, a, n) => [
  `M${t},${e}`,
  `M${t + r},${e}`,
  `a${a},${n} 0,0,0 0,${-i}`,
  `l${-r},0`,
  `a${a},${n} 0,0,0 0,${i}`,
  `l${r},0`
].join(" "), "createOuterCylinderPathD"), NC = /* @__PURE__ */ p((t, e, r, i, a, n) => [`M${t + r / 2},${-i / 2}`, `a${a},${n} 0,0,0 0,${i}`].join(" "), "createInnerCylinderPathD");
async function Df(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n, label: o, halfPadding: s } = await Q(
    t,
    e,
    K(e)
  ), l = e.look === "neo" ? s * 2 : s, c = n.height + l, h = c / 2, u = h / (2.5 + c / 50), f = n.width + u + l, { cssStyles: d } = e;
  let g;
  if (e.look === "handDrawn") {
    const m = H.svg(a), y = RC(0, 0, f, c, u, h), x = NC(0, 0, f, c, u, h), b = m.path(y, j(e, {})), C = m.path(x, j(e, { fill: "none" }));
    g = a.insert(() => C, ":first-child"), g = a.insert(() => b, ":first-child"), g.attr("class", "basic label-container"), d && g.attr("style", d);
  } else {
    const m = IC(0, 0, f, c, u, h);
    g = a.insert("path", ":first-child").attr("d", m).attr("class", "basic label-container").attr("style", vt(d)).attr("style", i), g.attr("class", "basic label-container"), d && g.selectAll("path").attr("style", d), i && g.selectAll("path").attr("style", i);
  }
  return g.attr("label-offset-x", u), g.attr("transform", `translate(${-f / 2}, ${c / 2} )`), o.attr(
    "transform",
    `translate(${-(n.width / 2) - u - (n.x - (n.left ?? 0))}, ${-(n.height / 2) - (n.y - (n.top ?? 0))})`
  ), Y(e, g), e.intersect = function(m) {
    const y = z.rect(e, m), x = y.y - (e.y ?? 0);
    if (h != 0 && (Math.abs(x) < (e.height ?? 0) / 2 || Math.abs(x) == (e.height ?? 0) / 2 && Math.abs(y.x - (e.x ?? 0)) > (e.width ?? 0) / 2 - u)) {
      let b = u * u * (1 - x * x / (h * h));
      b != 0 && (b = Math.sqrt(Math.abs(b))), b = u - b, m.x - (e.x ?? 0) > 0 && (b = -b), y.x += b;
    }
    return y;
  }, a;
}
p(Df, "tiltedCylinder");
async function Pf(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n } = await Q(t, e, K(e)), o = n.width + e.padding, s = n.height + e.padding, l = [
    { x: -3 * s / 6, y: 0 },
    { x: o + 3 * s / 6, y: 0 },
    { x: o, y: -s },
    { x: 0, y: -s }
  ];
  let c;
  const { cssStyles: h } = e;
  if (e.look === "handDrawn") {
    const u = H.svg(a), f = j(e, {}), d = rt(l), g = u.path(d, f);
    c = a.insert(() => g, ":first-child").attr("transform", `translate(${-o / 2}, ${s / 2})`), h && c.attr("style", h);
  } else
    c = ne(a, o, s, l);
  return i && c.attr("style", i), e.width = o, e.height = s, Y(e, c), e.intersect = function(u) {
    return z.polygon(e, l, u);
  }, a;
}
p(Pf, "trapezoid");
async function If(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n } = await Q(t, e, K(e)), o = 60, s = 20, l = Math.max(o, n.width + (e.padding ?? 0) * 2, e?.width ?? 0), c = Math.max(s, n.height + (e.padding ?? 0) * 2, e?.height ?? 0), { cssStyles: h } = e, u = H.svg(a), f = j(e, {});
  e.look !== "handDrawn" && (f.roughness = 0, f.fillStyle = "solid");
  const d = [
    { x: -l / 2 * 0.8, y: -c / 2 },
    { x: l / 2 * 0.8, y: -c / 2 },
    { x: l / 2, y: -c / 2 * 0.6 },
    { x: l / 2, y: c / 2 },
    { x: -l / 2, y: c / 2 },
    { x: -l / 2, y: -c / 2 * 0.6 }
  ], g = rt(d), m = u.path(g, f), y = a.insert(() => m, ":first-child");
  return y.attr("class", "basic label-container"), h && e.look !== "handDrawn" && y.selectChildren("path").attr("style", h), i && e.look !== "handDrawn" && y.selectChildren("path").attr("style", i), Y(e, y), e.intersect = function(x) {
    return z.polygon(e, d, x);
  }, a;
}
p(If, "trapezoidalPentagon");
async function Rf(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n, label: o } = await Q(t, e, K(e)), s = ft(it().flowchart?.htmlLabels), l = n.width + (e.padding ?? 0), c = l + n.height, h = l + n.height, u = [
    { x: 0, y: 0 },
    { x: h, y: 0 },
    { x: h / 2, y: -c }
  ], { cssStyles: f } = e, d = H.svg(a), g = j(e, {});
  e.look !== "handDrawn" && (g.roughness = 0, g.fillStyle = "solid");
  const m = rt(u), y = d.path(m, g), x = a.insert(() => y, ":first-child").attr("transform", `translate(${-c / 2}, ${c / 2})`);
  return f && e.look !== "handDrawn" && x.selectChildren("path").attr("style", f), i && e.look !== "handDrawn" && x.selectChildren("path").attr("style", i), e.width = l, e.height = c, Y(e, x), o.attr(
    "transform",
    `translate(${-n.width / 2 - (n.x - (n.left ?? 0))}, ${c / 2 - (n.height + (e.padding ?? 0) / (s ? 2 : 1) - (n.y - (n.top ?? 0)))})`
  ), e.intersect = function(b) {
    return E.info("Triangle intersect", e, u, b), z.polygon(e, u, b);
  }, a;
}
p(Rf, "triangle");
async function Nf(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n, label: o } = await Q(t, e, K(e)), s = Math.max(n.width + (e.padding ?? 0) * 2, e?.width ?? 0), l = Math.max(n.height + (e.padding ?? 0) * 2, e?.height ?? 0), c = l / 8, h = l + c, { cssStyles: u } = e, d = 70 - s, g = d > 0 ? d / 2 : 0, m = H.svg(a), y = j(e, {});
  e.look !== "handDrawn" && (y.roughness = 0, y.fillStyle = "solid");
  const x = [
    { x: -s / 2 - g, y: h / 2 },
    ...pe(
      -s / 2 - g,
      h / 2,
      s / 2 + g,
      h / 2,
      c,
      0.8
    ),
    { x: s / 2 + g, y: -h / 2 },
    { x: -s / 2 - g, y: -h / 2 }
  ], b = rt(x), C = m.path(b, y), w = a.insert(() => C, ":first-child");
  return w.attr("class", "basic label-container"), u && e.look !== "handDrawn" && w.selectAll("path").attr("style", u), i && e.look !== "handDrawn" && w.selectAll("path").attr("style", i), w.attr("transform", `translate(0,${-c / 2})`), o.attr(
    "transform",
    `translate(${-s / 2 + (e.padding ?? 0) - (n.x - (n.left ?? 0))},${-l / 2 + (e.padding ?? 0) - c - (n.y - (n.top ?? 0))})`
  ), Y(e, w), e.intersect = function(v) {
    return z.polygon(e, x, v);
  }, a;
}
p(Nf, "waveEdgedRectangle");
async function qf(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n } = await Q(t, e, K(e)), o = 100, s = 50, l = Math.max(n.width + (e.padding ?? 0) * 2, e?.width ?? 0), c = Math.max(n.height + (e.padding ?? 0) * 2, e?.height ?? 0), h = l / c;
  let u = l, f = c;
  u > f * h ? f = u / h : u = f * h, u = Math.max(u, o), f = Math.max(f, s);
  const d = Math.min(f * 0.2, f / 4), g = f + d * 2, { cssStyles: m } = e, y = H.svg(a), x = j(e, {});
  e.look !== "handDrawn" && (x.roughness = 0, x.fillStyle = "solid");
  const b = [
    { x: -u / 2, y: g / 2 },
    ...pe(-u / 2, g / 2, u / 2, g / 2, d, 1),
    { x: u / 2, y: -g / 2 },
    ...pe(u / 2, -g / 2, -u / 2, -g / 2, d, -1)
  ], C = rt(b), w = y.path(C, x), v = a.insert(() => w, ":first-child");
  return v.attr("class", "basic label-container"), m && e.look !== "handDrawn" && v.selectAll("path").attr("style", m), i && e.look !== "handDrawn" && v.selectAll("path").attr("style", i), Y(e, v), e.intersect = function(B) {
    return z.polygon(e, b, B);
  }, a;
}
p(qf, "waveRectangle");
async function Wf(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const { shapeSvg: a, bbox: n, label: o } = await Q(t, e, K(e)), s = Math.max(n.width + (e.padding ?? 0) * 2, e?.width ?? 0), l = Math.max(n.height + (e.padding ?? 0) * 2, e?.height ?? 0), c = 5, h = -s / 2, u = -l / 2, { cssStyles: f } = e, d = H.svg(a), g = j(e, {}), m = [
    { x: h - c, y: u - c },
    { x: h - c, y: u + l },
    { x: h + s, y: u + l },
    { x: h + s, y: u - c }
  ], y = `M${h - c},${u - c} L${h + s},${u - c} L${h + s},${u + l} L${h - c},${u + l} L${h - c},${u - c}
                M${h - c},${u} L${h + s},${u}
                M${h},${u - c} L${h},${u + l}`;
  e.look !== "handDrawn" && (g.roughness = 0, g.fillStyle = "solid");
  const x = d.path(y, g), b = a.insert(() => x, ":first-child");
  return b.attr("transform", `translate(${c / 2}, ${c / 2})`), b.attr("class", "basic label-container"), f && e.look !== "handDrawn" && b.selectAll("path").attr("style", f), i && e.look !== "handDrawn" && b.selectAll("path").attr("style", i), o.attr(
    "transform",
    `translate(${-(n.width / 2) + c / 2 - (n.x - (n.left ?? 0))}, ${-(n.height / 2) + c / 2 - (n.y - (n.top ?? 0))})`
  ), Y(e, b), e.intersect = function(C) {
    return z.polygon(e, m, C);
  }, a;
}
p(Wf, "windowPane");
async function xs(t, e) {
  const r = e;
  if (r.alias && (e.label = r.alias), e.look === "handDrawn") {
    const { themeVariables: P } = Lt(), { background: q } = P, J = {
      ...e,
      id: e.id + "-background",
      look: "default",
      cssStyles: ["stroke: none", `fill: ${q}`]
    };
    await xs(t, J);
  }
  const i = Lt();
  e.useHtmlLabels = i.htmlLabels;
  let a = i.er?.diagramPadding ?? 10, n = i.er?.entityPadding ?? 6;
  const { cssStyles: o } = e, { labelStyles: s } = G(e);
  if (r.attributes.length === 0 && e.label) {
    const P = {
      rx: 0,
      ry: 0,
      labelPaddingX: a,
      labelPaddingY: a * 1.5
    };
    ee(e.label, i) + P.labelPaddingX * 2 < i.er.minEntityWidth && (e.width = i.er.minEntityWidth);
    const q = await Vr(t, e, P);
    if (!ft(i.htmlLabels)) {
      const J = q.select("text"), tt = J.node()?.getBBox();
      J.attr("transform", `translate(${-tt.width / 2}, 0)`);
    }
    return q;
  }
  i.htmlLabels || (a *= 1.25, n *= 1.25);
  let l = K(e);
  l || (l = "node default");
  const c = t.insert("g").attr("class", l).attr("id", e.domId || e.id), h = await We(c, e.label ?? "", i, 0, 0, ["name"], s);
  h.height += n;
  let u = 0;
  const f = [];
  let d = 0, g = 0, m = 0, y = 0, x = !0, b = !0;
  for (const P of r.attributes) {
    const q = await We(
      c,
      P.type,
      i,
      0,
      u,
      ["attribute-type"],
      s
    );
    d = Math.max(d, q.width + a);
    const J = await We(
      c,
      P.name,
      i,
      0,
      u,
      ["attribute-name"],
      s
    );
    g = Math.max(g, J.width + a);
    const tt = await We(
      c,
      P.keys.join(),
      i,
      0,
      u,
      ["attribute-keys"],
      s
    );
    m = Math.max(m, tt.width + a);
    const nt = await We(
      c,
      P.comment,
      i,
      0,
      u,
      ["attribute-comment"],
      s
    );
    y = Math.max(y, nt.width + a), u += Math.max(q.height, J.height, tt.height, nt.height) + n, f.push(u);
  }
  f.pop();
  let C = 4;
  m <= a && (x = !1, m = 0, C--), y <= a && (b = !1, y = 0, C--);
  const w = c.node().getBBox();
  if (h.width + a * 2 - (d + g + m + y) > 0) {
    const P = h.width + a * 2 - (d + g + m + y);
    d += P / C, g += P / C, m > 0 && (m += P / C), y > 0 && (y += P / C);
  }
  const v = d + g + m + y, B = H.svg(c), L = j(e, {});
  e.look !== "handDrawn" && (L.roughness = 0, L.fillStyle = "solid");
  const S = Math.max(w.width + a * 2, e?.width || 0, v), D = Math.max(w.height + (f[0] || u) + n, e?.height || 0), O = -S / 2, A = -D / 2;
  c.selectAll("g:not(:first-child)").each((P, q, J) => {
    const tt = et(J[q]), nt = tt.attr("transform");
    let ot = 0, bt = 0;
    if (nt) {
      const Ot = RegExp(/translate\(([^,]+),([^)]+)\)/).exec(nt);
      Ot && (ot = parseFloat(Ot[1]), bt = parseFloat(Ot[2]), tt.attr("class").includes("attribute-name") ? ot += d : tt.attr("class").includes("attribute-keys") ? ot += d + g : tt.attr("class").includes("attribute-comment") && (ot += d + g + m));
    }
    tt.attr(
      "transform",
      `translate(${O + a / 2 + ot}, ${bt + A + h.height + n / 2})`
    );
  }), c.select(".name").attr("transform", "translate(" + -h.width / 2 + ", " + (A + n / 2) + ")");
  const R = B.rectangle(O, A, S, D, L), I = c.insert(() => R, ":first-child").attr("style", o.join("")), { themeVariables: F } = Lt(), { rowEven: M, rowOdd: k, nodeBorder: $ } = F;
  f.push(0);
  for (const [P, q] of f.entries()) {
    if (P === 0 && f.length > 1)
      continue;
    const J = P % 2 === 0 && q !== 0, tt = B.rectangle(O, h.height + A + q, S, h.height, {
      ...L,
      fill: J ? M : k,
      stroke: $
    });
    c.insert(() => tt, "g.label").attr("style", o.join("")).attr("class", `row-rect-${P % 2 === 0 ? "even" : "odd"}`);
  }
  let T = B.line(O, h.height + A, S + O, h.height + A, L);
  c.insert(() => T).attr("class", "divider"), T = B.line(d + O, h.height + A, d + O, D + A, L), c.insert(() => T).attr("class", "divider"), x && (T = B.line(
    d + g + O,
    h.height + A,
    d + g + O,
    D + A,
    L
  ), c.insert(() => T).attr("class", "divider")), b && (T = B.line(
    d + g + m + O,
    h.height + A,
    d + g + m + O,
    D + A,
    L
  ), c.insert(() => T).attr("class", "divider"));
  for (const P of f)
    T = B.line(
      O,
      h.height + A + P,
      S + O,
      h.height + A + P,
      L
    ), c.insert(() => T).attr("class", "divider");
  return Y(e, I), e.intersect = function(P) {
    return z.rect(e, P);
  }, c;
}
p(xs, "erBox");
async function We(t, e, r, i = 0, a = 0, n = [], o = "") {
  const s = t.insert("g").attr("class", `label ${n.join(" ")}`).attr("transform", `translate(${i}, ${a})`).attr("style", o);
  e !== Ss(e) && (e = Ss(e), e = e.replaceAll("<", "&lt;").replaceAll(">", "&gt;"));
  const l = s.node().appendChild(
    await me(
      s,
      e,
      {
        width: ee(e, r) + 100,
        style: o,
        useHtmlLabels: r.htmlLabels
      },
      r
    )
  );
  if (e.includes("&lt;") || e.includes("&gt;")) {
    let h = l.children[0];
    for (h.textContent = h.textContent.replaceAll("&lt;", "<").replaceAll("&gt;", ">"); h.childNodes[0]; )
      h = h.childNodes[0], h.textContent = h.textContent.replaceAll("&lt;", "<").replaceAll("&gt;", ">");
  }
  let c = l.getBBox();
  if (ft(r.htmlLabels)) {
    const h = l.children[0];
    h.style.textAlign = "start";
    const u = et(l);
    c = h.getBoundingClientRect(), u.attr("width", c.width), u.attr("height", c.height);
  }
  return c;
}
p(We, "addText");
async function zf(t, e, r, i, a = r.class.padding ?? 12) {
  const n = i ? 0 : 3, o = t.insert("g").attr("class", K(e)).attr("id", e.domId || e.id);
  let s = null, l = null, c = null, h = null, u = 0, f = 0, d = 0;
  if (s = o.insert("g").attr("class", "annotation-group text"), e.annotations.length > 0) {
    const b = e.annotations[0];
    await _r(s, { text: `«${b}»` }, 0), u = s.node().getBBox().height;
  }
  l = o.insert("g").attr("class", "label-group text"), await _r(l, e, 0, ["font-weight: bolder"]);
  const g = l.node().getBBox();
  f = g.height, c = o.insert("g").attr("class", "members-group text");
  let m = 0;
  for (const b of e.members) {
    const C = await _r(c, b, m, [b.parseClassifier()]);
    m += C + n;
  }
  d = c.node().getBBox().height, d <= 0 && (d = a / 2), h = o.insert("g").attr("class", "methods-group text");
  let y = 0;
  for (const b of e.methods) {
    const C = await _r(h, b, y, [b.parseClassifier()]);
    y += C + n;
  }
  let x = o.node().getBBox();
  if (s !== null) {
    const b = s.node().getBBox();
    s.attr("transform", `translate(${-b.width / 2})`);
  }
  return l.attr("transform", `translate(${-g.width / 2}, ${u})`), x = o.node().getBBox(), c.attr(
    "transform",
    `translate(0, ${u + f + a * 2})`
  ), x = o.node().getBBox(), h.attr(
    "transform",
    `translate(0, ${u + f + (d ? d + a * 4 : a * 2)})`
  ), x = o.node().getBBox(), { shapeSvg: o, bbox: x };
}
p(zf, "textHelper");
async function _r(t, e, r, i = []) {
  const a = t.insert("g").attr("class", "label").attr("style", i.join("; ")), n = Lt();
  let o = "useHtmlLabels" in e ? e.useHtmlLabels : ft(n.htmlLabels) ?? !0, s = "";
  "text" in e ? s = e.text : s = e.label, !o && s.startsWith("\\") && (s = s.substring(1)), Ke(s) && (o = !0);
  const l = await me(
    a,
    In(Ie(s)),
    {
      width: ee(s, n) + 50,
      // Add room for error when splitting text into multiple lines
      classes: "markdown-node-label",
      useHtmlLabels: o
    },
    n
  );
  let c, h = 1;
  if (o) {
    const u = l.children[0], f = et(l);
    h = u.innerHTML.split("<br>").length, u.innerHTML.includes("</math>") && (h += u.innerHTML.split("<mrow>").length - 1);
    const d = u.getElementsByTagName("img");
    if (d) {
      const g = s.replace(/<img[^>]*>/g, "").trim() === "";
      await Promise.all(
        [...d].map(
          (m) => new Promise((y) => {
            function x() {
              if (m.style.display = "flex", m.style.flexDirection = "column", g) {
                const b = n.fontSize?.toString() ?? window.getComputedStyle(document.body).fontSize, w = parseInt(b, 10) * 5 + "px";
                m.style.minWidth = w, m.style.maxWidth = w;
              } else
                m.style.width = "100%";
              y(m);
            }
            p(x, "setupImage"), setTimeout(() => {
              m.complete && x();
            }), m.addEventListener("error", x), m.addEventListener("load", x);
          })
        )
      );
    }
    c = u.getBoundingClientRect(), f.attr("width", c.width), f.attr("height", c.height);
  } else {
    i.includes("font-weight: bolder") && et(l).selectAll("tspan").attr("font-weight", ""), h = l.children.length;
    const u = l.children[0];
    (l.textContent === "" || l.textContent.includes("&gt")) && (u.textContent = s[0] + s.substring(1).replaceAll("&gt;", ">").replaceAll("&lt;", "<").trim(), s[1] === " " && (u.textContent = u.textContent[0] + " " + u.textContent.substring(1))), u.textContent === "undefined" && (u.textContent = ""), c = l.getBBox();
  }
  return a.attr("transform", "translate(0," + (-c.height / (2 * h) + r) + ")"), c.height;
}
p(_r, "addText");
async function Hf(t, e) {
  const r = it(), i = r.class.padding ?? 12, a = i, n = e.useHtmlLabels ?? ft(r.htmlLabels) ?? !0, o = e;
  o.annotations = o.annotations ?? [], o.members = o.members ?? [], o.methods = o.methods ?? [];
  const { shapeSvg: s, bbox: l } = await zf(t, e, r, n, a), { labelStyles: c, nodeStyles: h } = G(e);
  e.labelStyle = c, e.cssStyles = o.styles || "";
  const u = o.styles?.join(";") || h || "";
  e.cssStyles || (e.cssStyles = u.replaceAll("!important", "").split(";"));
  const f = o.members.length === 0 && o.methods.length === 0 && !r.class?.hideEmptyMembersBox, d = H.svg(s), g = j(e, {});
  e.look !== "handDrawn" && (g.roughness = 0, g.fillStyle = "solid");
  const m = l.width;
  let y = l.height;
  o.members.length === 0 && o.methods.length === 0 ? y += a : o.members.length > 0 && o.methods.length === 0 && (y += a * 2);
  const x = -m / 2, b = -y / 2, C = d.rectangle(
    x - i,
    b - i - (f ? i : o.members.length === 0 && o.methods.length === 0 ? -i / 2 : 0),
    m + 2 * i,
    y + 2 * i + (f ? i * 2 : o.members.length === 0 && o.methods.length === 0 ? -i : 0),
    g
  ), w = s.insert(() => C, ":first-child");
  w.attr("class", "basic label-container");
  const v = w.node().getBBox();
  s.selectAll(".text").each((D, O, A) => {
    const R = et(A[O]), I = R.attr("transform");
    let F = 0;
    if (I) {
      const T = RegExp(/translate\(([^,]+),([^)]+)\)/).exec(I);
      T && (F = parseFloat(T[2]));
    }
    let M = F + b + i - (f ? i : o.members.length === 0 && o.methods.length === 0 ? -i / 2 : 0);
    n || (M -= 4);
    let k = x;
    (R.attr("class").includes("label-group") || R.attr("class").includes("annotation-group")) && (k = -R.node()?.getBBox().width / 2 || 0, s.selectAll("text").each(function($, T, P) {
      window.getComputedStyle(P[T]).textAnchor === "middle" && (k = 0);
    })), R.attr("transform", `translate(${k}, ${M})`);
  });
  const B = s.select(".annotation-group").node().getBBox().height - (f ? i / 2 : 0) || 0, L = s.select(".label-group").node().getBBox().height - (f ? i / 2 : 0) || 0, S = s.select(".members-group").node().getBBox().height - (f ? i / 2 : 0) || 0;
  if (o.members.length > 0 || o.methods.length > 0 || f) {
    const D = d.line(
      v.x,
      B + L + b + i,
      v.x + v.width,
      B + L + b + i,
      g
    );
    s.insert(() => D).attr("class", "divider").attr("style", u);
  }
  if (f || o.members.length > 0 || o.methods.length > 0) {
    const D = d.line(
      v.x,
      B + L + S + b + a * 2 + i,
      v.x + v.width,
      B + L + S + b + i + a * 2,
      g
    );
    s.insert(() => D).attr("class", "divider").attr("style", u);
  }
  if (o.look !== "handDrawn" && s.selectAll("path").attr("style", u), w.select(":nth-child(2)").attr("style", u), s.selectAll(".divider").select("path").attr("style", u), e.labelStyle ? s.selectAll("span").attr("style", e.labelStyle) : s.selectAll("span").attr("style", u), !n) {
    const D = RegExp(/color\s*:\s*([^;]*)/), O = D.exec(u);
    if (O) {
      const A = O[0].replace("color", "fill");
      s.selectAll("tspan").attr("style", A);
    } else if (c) {
      const A = D.exec(c);
      if (A) {
        const R = A[0].replace("color", "fill");
        s.selectAll("tspan").attr("style", R);
      }
    }
  }
  return Y(e, w), e.intersect = function(D) {
    return z.rect(e, D);
  }, s;
}
p(Hf, "classBox");
async function jf(t, e) {
  const { labelStyles: r, nodeStyles: i } = G(e);
  e.labelStyle = r;
  const a = e, n = e, o = 20, s = 20, l = "verifyMethod" in e, c = K(e), h = t.insert("g").attr("class", c).attr("id", e.domId ?? e.id);
  let u;
  l ? u = await Nt(
    h,
    `&lt;&lt;${a.type}&gt;&gt;`,
    0,
    e.labelStyle
  ) : u = await Nt(h, "&lt;&lt;Element&gt;&gt;", 0, e.labelStyle);
  let f = u;
  const d = await Nt(
    h,
    a.name,
    f,
    e.labelStyle + "; font-weight: bold;"
  );
  if (f += d + s, l) {
    const B = await Nt(
      h,
      `${a.requirementId ? `Id: ${a.requirementId}` : ""}`,
      f,
      e.labelStyle
    );
    f += B;
    const L = await Nt(
      h,
      `${a.text ? `Text: ${a.text}` : ""}`,
      f,
      e.labelStyle
    );
    f += L;
    const S = await Nt(
      h,
      `${a.risk ? `Risk: ${a.risk}` : ""}`,
      f,
      e.labelStyle
    );
    f += S, await Nt(
      h,
      `${a.verifyMethod ? `Verification: ${a.verifyMethod}` : ""}`,
      f,
      e.labelStyle
    );
  } else {
    const B = await Nt(
      h,
      `${n.type ? `Type: ${n.type}` : ""}`,
      f,
      e.labelStyle
    );
    f += B, await Nt(
      h,
      `${n.docRef ? `Doc Ref: ${n.docRef}` : ""}`,
      f,
      e.labelStyle
    );
  }
  const g = (h.node()?.getBBox().width ?? 200) + o, m = (h.node()?.getBBox().height ?? 200) + o, y = -g / 2, x = -m / 2, b = H.svg(h), C = j(e, {});
  e.look !== "handDrawn" && (C.roughness = 0, C.fillStyle = "solid");
  const w = b.rectangle(y, x, g, m, C), v = h.insert(() => w, ":first-child");
  if (v.attr("class", "basic label-container").attr("style", i), h.selectAll(".label").each((B, L, S) => {
    const D = et(S[L]), O = D.attr("transform");
    let A = 0, R = 0;
    if (O) {
      const k = RegExp(/translate\(([^,]+),([^)]+)\)/).exec(O);
      k && (A = parseFloat(k[1]), R = parseFloat(k[2]));
    }
    const I = R - m / 2;
    let F = y + o / 2;
    (L === 0 || L === 1) && (F = A), D.attr("transform", `translate(${F}, ${I + o})`);
  }), f > u + d + s) {
    const B = b.line(
      y,
      x + u + d + s,
      y + g,
      x + u + d + s,
      C
    );
    h.insert(() => B).attr("style", i);
  }
  return Y(e, v), e.intersect = function(B) {
    return z.rect(e, B);
  }, h;
}
p(jf, "requirementBox");
async function Nt(t, e, r, i = "") {
  if (e === "")
    return 0;
  const a = t.insert("g").attr("class", "label").attr("style", i), n = it(), o = n.htmlLabels ?? !0, s = await me(
    a,
    In(Ie(e)),
    {
      width: ee(e, n) + 50,
      // Add room for error when splitting text into multiple lines
      classes: "markdown-node-label",
      useHtmlLabels: o,
      style: i
    },
    n
  );
  let l;
  if (o) {
    const c = s.children[0], h = et(s);
    l = c.getBoundingClientRect(), h.attr("width", l.width), h.attr("height", l.height);
  } else {
    const c = s.children[0];
    for (const h of c.children)
      h.textContent = h.textContent.replaceAll("&gt;", ">").replaceAll("&lt;", "<"), i && h.setAttribute("style", i);
    l = s.getBBox(), l.height += 6;
  }
  return a.attr("transform", `translate(${-l.width / 2},${-l.height / 2 + r})`), l.height;
}
p(Nt, "addText");
var qC = /* @__PURE__ */ p((t) => {
  switch (t) {
    case "Very High":
      return "red";
    case "High":
      return "orange";
    case "Medium":
      return null;
    // no stroke
    case "Low":
      return "blue";
    case "Very Low":
      return "lightblue";
  }
}, "colorFromPriority");
async function Yf(t, e, { config: r }) {
  const { labelStyles: i, nodeStyles: a } = G(e);
  e.labelStyle = i || "";
  const n = 10, o = e.width;
  e.width = (e.width ?? 200) - 10;
  const {
    shapeSvg: s,
    bbox: l,
    label: c
  } = await Q(t, e, K(e)), h = e.padding || 10;
  let u = "", f;
  "ticket" in e && e.ticket && r?.kanban?.ticketBaseUrl && (u = r?.kanban?.ticketBaseUrl.replace("#TICKET#", e.ticket), f = s.insert("svg:a", ":first-child").attr("class", "kanban-ticket-link").attr("xlink:href", u).attr("target", "_blank"));
  const d = {
    useHtmlLabels: e.useHtmlLabels,
    labelStyle: e.labelStyle || "",
    width: e.width,
    img: e.img,
    padding: e.padding || 8,
    centerLabel: !1
  };
  let g, m;
  f ? { label: g, bbox: m } = await Oa(
    f,
    "ticket" in e && e.ticket || "",
    d
  ) : { label: g, bbox: m } = await Oa(
    s,
    "ticket" in e && e.ticket || "",
    d
  );
  const { label: y, bbox: x } = await Oa(
    s,
    "assigned" in e && e.assigned || "",
    d
  );
  e.width = o;
  const b = 10, C = e?.width || 0, w = Math.max(m.height, x.height) / 2, v = Math.max(l.height + b * 2, e?.height || 0) + w, B = -C / 2, L = -v / 2;
  c.attr(
    "transform",
    "translate(" + (h - C / 2) + ", " + (-w - l.height / 2) + ")"
  ), g.attr(
    "transform",
    "translate(" + (h - C / 2) + ", " + (-w + l.height / 2) + ")"
  ), y.attr(
    "transform",
    "translate(" + (h + C / 2 - x.width - 2 * n) + ", " + (-w + l.height / 2) + ")"
  );
  let S;
  const { rx: D, ry: O } = e, { cssStyles: A } = e;
  if (e.look === "handDrawn") {
    const R = H.svg(s), I = j(e, {}), F = D || O ? R.path(ae(B, L, C, v, D || 0), I) : R.rectangle(B, L, C, v, I);
    S = s.insert(() => F, ":first-child"), S.attr("class", "basic label-container").attr("style", A || null);
  } else {
    S = s.insert("rect", ":first-child"), S.attr("class", "basic label-container __APA__").attr("style", a).attr("rx", D ?? 5).attr("ry", O ?? 5).attr("x", B).attr("y", L).attr("width", C).attr("height", v);
    const R = "priority" in e && e.priority;
    if (R) {
      const I = s.append("line"), F = B + 2, M = L + Math.floor((D ?? 0) / 2), k = L + v - Math.floor((D ?? 0) / 2);
      I.attr("x1", F).attr("y1", M).attr("x2", F).attr("y2", k).attr("stroke-width", "4").attr("stroke", qC(R));
    }
  }
  return Y(e, S), e.height = v, e.intersect = function(R) {
    return z.rect(e, R);
  }, s;
}
p(Yf, "kanbanItem");
var WC = [
  {
    semanticName: "Process",
    name: "Rectangle",
    shortName: "rect",
    description: "Standard process shape",
    aliases: ["proc", "process", "rectangle"],
    internalAliases: ["squareRect"],
    handler: Tf
  },
  {
    semanticName: "Event",
    name: "Rounded Rectangle",
    shortName: "rounded",
    description: "Represents an event",
    aliases: ["event"],
    internalAliases: ["roundedRect"],
    handler: wf
  },
  {
    semanticName: "Terminal Point",
    name: "Stadium",
    shortName: "stadium",
    description: "Terminal point",
    aliases: ["terminal", "pill"],
    handler: Bf
  },
  {
    semanticName: "Subprocess",
    name: "Framed Rectangle",
    shortName: "fr-rect",
    description: "Subprocess",
    aliases: ["subprocess", "subproc", "framed-rectangle", "subroutine"],
    handler: Ff
  },
  {
    semanticName: "Database",
    name: "Cylinder",
    shortName: "cyl",
    description: "Database storage",
    aliases: ["db", "database", "cylinder"],
    handler: Vu
  },
  {
    semanticName: "Start",
    name: "Circle",
    shortName: "circle",
    description: "Starting point",
    aliases: ["circ"],
    handler: zu
  },
  {
    semanticName: "Decision",
    name: "Diamond",
    shortName: "diam",
    description: "Decision-making step",
    aliases: ["decision", "diamond", "question"],
    handler: Cf
  },
  {
    semanticName: "Prepare Conditional",
    name: "Hexagon",
    shortName: "hex",
    description: "Preparation or condition step",
    aliases: ["hexagon", "prepare"],
    handler: rf
  },
  {
    semanticName: "Data Input/Output",
    name: "Lean Right",
    shortName: "lean-r",
    description: "Represents input or output",
    aliases: ["lean-right", "in-out"],
    internalAliases: ["lean_right"],
    handler: df
  },
  {
    semanticName: "Data Input/Output",
    name: "Lean Left",
    shortName: "lean-l",
    description: "Represents output or input",
    aliases: ["lean-left", "out-in"],
    internalAliases: ["lean_left"],
    handler: ff
  },
  {
    semanticName: "Priority Action",
    name: "Trapezoid Base Bottom",
    shortName: "trap-b",
    description: "Priority action",
    aliases: ["priority", "trapezoid-bottom", "trapezoid"],
    handler: Pf
  },
  {
    semanticName: "Manual Operation",
    name: "Trapezoid Base Top",
    shortName: "trap-t",
    description: "Represents a manual task",
    aliases: ["manual", "trapezoid-top", "inv-trapezoid"],
    internalAliases: ["inv_trapezoid"],
    handler: hf
  },
  {
    semanticName: "Stop",
    name: "Double Circle",
    shortName: "dbl-circ",
    description: "Represents a stop point",
    aliases: ["double-circle"],
    internalAliases: ["doublecircle"],
    handler: Zu
  },
  {
    semanticName: "Text Block",
    name: "Text Block",
    shortName: "text",
    description: "Text block",
    handler: Of
  },
  {
    semanticName: "Card",
    name: "Notched Rectangle",
    shortName: "notch-rect",
    description: "Represents a card",
    aliases: ["card", "notched-rectangle"],
    handler: qu
  },
  {
    semanticName: "Lined/Shaded Process",
    name: "Lined Rectangle",
    shortName: "lin-rect",
    description: "Lined process shape",
    aliases: ["lined-rectangle", "lined-process", "lin-proc", "shaded-process"],
    handler: kf
  },
  {
    semanticName: "Start",
    name: "Small Circle",
    shortName: "sm-circ",
    description: "Small starting point",
    aliases: ["start", "small-circle"],
    internalAliases: ["stateStart"],
    handler: Af
  },
  {
    semanticName: "Stop",
    name: "Framed Circle",
    shortName: "fr-circ",
    description: "Stop point",
    aliases: ["stop", "framed-circle"],
    internalAliases: ["stateEnd"],
    handler: Mf
  },
  {
    semanticName: "Fork/Join",
    name: "Filled Rectangle",
    shortName: "fork",
    description: "Fork or join in process flow",
    aliases: ["join"],
    internalAliases: ["forkJoin"],
    handler: tf
  },
  {
    semanticName: "Collate",
    name: "Hourglass",
    shortName: "hourglass",
    description: "Represents a collate operation",
    aliases: ["hourglass", "collate"],
    handler: af
  },
  {
    semanticName: "Comment",
    name: "Curly Brace",
    shortName: "brace",
    description: "Adds a comment",
    aliases: ["comment", "brace-l"],
    handler: Yu
  },
  {
    semanticName: "Comment Right",
    name: "Curly Brace",
    shortName: "brace-r",
    description: "Adds a comment",
    handler: Gu
  },
  {
    semanticName: "Comment with braces on both sides",
    name: "Curly Braces",
    shortName: "braces",
    description: "Adds a comment",
    handler: Uu
  },
  {
    semanticName: "Com Link",
    name: "Lightning Bolt",
    shortName: "bolt",
    description: "Communication link",
    aliases: ["com-link", "lightning-bolt"],
    handler: pf
  },
  {
    semanticName: "Document",
    name: "Document",
    shortName: "doc",
    description: "Represents a document",
    aliases: ["doc", "document"],
    handler: Nf
  },
  {
    semanticName: "Delay",
    name: "Half-Rounded Rectangle",
    shortName: "delay",
    description: "Represents a delay",
    aliases: ["half-rounded-rectangle"],
    handler: ef
  },
  {
    semanticName: "Direct Access Storage",
    name: "Horizontal Cylinder",
    shortName: "h-cyl",
    description: "Direct access storage",
    aliases: ["das", "horizontal-cylinder"],
    handler: Df
  },
  {
    semanticName: "Disk Storage",
    name: "Lined Cylinder",
    shortName: "lin-cyl",
    description: "Disk storage",
    aliases: ["disk", "lined-cylinder"],
    handler: gf
  },
  {
    semanticName: "Display",
    name: "Curved Trapezoid",
    shortName: "curv-trap",
    description: "Represents a display",
    aliases: ["curved-trapezoid", "display"],
    handler: Xu
  },
  {
    semanticName: "Divided Process",
    name: "Divided Rectangle",
    shortName: "div-rect",
    description: "Divided process shape",
    aliases: ["div-proc", "divided-rectangle", "divided-process"],
    handler: Ku
  },
  {
    semanticName: "Extract",
    name: "Triangle",
    shortName: "tri",
    description: "Extraction process",
    aliases: ["extract", "triangle"],
    handler: Rf
  },
  {
    semanticName: "Internal Storage",
    name: "Window Pane",
    shortName: "win-pane",
    description: "Internal storage",
    aliases: ["internal-storage", "window-pane"],
    handler: Wf
  },
  {
    semanticName: "Junction",
    name: "Filled Circle",
    shortName: "f-circ",
    description: "Junction point",
    aliases: ["junction", "filled-circle"],
    handler: Qu
  },
  {
    semanticName: "Loop Limit",
    name: "Trapezoidal Pentagon",
    shortName: "notch-pent",
    description: "Loop limit step",
    aliases: ["loop-limit", "notched-pentagon"],
    handler: If
  },
  {
    semanticName: "Manual File",
    name: "Flipped Triangle",
    shortName: "flip-tri",
    description: "Manual file operation",
    aliases: ["manual-file", "flipped-triangle"],
    handler: Ju
  },
  {
    semanticName: "Manual Input",
    name: "Sloped Rectangle",
    shortName: "sl-rect",
    description: "Manual input step",
    aliases: ["manual-input", "sloped-rectangle"],
    handler: Sf
  },
  {
    semanticName: "Multi-Document",
    name: "Stacked Document",
    shortName: "docs",
    description: "Multiple documents",
    aliases: ["documents", "st-doc", "stacked-document"],
    handler: xf
  },
  {
    semanticName: "Multi-Process",
    name: "Stacked Rectangle",
    shortName: "st-rect",
    description: "Multiple processes",
    aliases: ["procs", "processes", "stacked-rectangle"],
    handler: yf
  },
  {
    semanticName: "Stored Data",
    name: "Bow Tie Rectangle",
    shortName: "bow-rect",
    description: "Stored data",
    aliases: ["stored-data", "bow-tie-rectangle"],
    handler: Nu
  },
  {
    semanticName: "Summary",
    name: "Crossed Circle",
    shortName: "cross-circ",
    description: "Summary",
    aliases: ["summary", "crossed-circle"],
    handler: ju
  },
  {
    semanticName: "Tagged Document",
    name: "Tagged Document",
    shortName: "tag-doc",
    description: "Tagged document",
    aliases: ["tag-doc", "tagged-document"],
    handler: Ef
  },
  {
    semanticName: "Tagged Process",
    name: "Tagged Rectangle",
    shortName: "tag-rect",
    description: "Tagged process",
    aliases: ["tagged-rectangle", "tag-proc", "tagged-process"],
    handler: $f
  },
  {
    semanticName: "Paper Tape",
    name: "Flag",
    shortName: "flag",
    description: "Paper tape",
    aliases: ["paper-tape"],
    handler: qf
  },
  {
    semanticName: "Odd",
    name: "Odd",
    shortName: "odd",
    description: "Odd shape",
    internalAliases: ["rect_left_inv_arrow"],
    handler: _f
  },
  {
    semanticName: "Lined Document",
    name: "Lined Document",
    shortName: "lin-doc",
    description: "Lined document",
    aliases: ["lined-document"],
    handler: mf
  }
], zC = /* @__PURE__ */ p(() => {
  const e = [
    ...Object.entries({
      // States
      state: Lf,
      choice: Wu,
      note: bf,
      // Rectangles
      rectWithTitle: vf,
      labelRect: uf,
      // Icons
      iconSquare: lf,
      iconCircle: sf,
      icon: nf,
      iconRounded: of,
      imageSquare: cf,
      anchor: Ru,
      // Kanban diagram
      kanbanItem: Yf,
      // class diagram
      classBox: Hf,
      // er diagram
      erBox: xs,
      // Requirement diagram
      requirementBox: jf
    }),
    ...WC.flatMap((r) => [
      r.shortName,
      ..."aliases" in r ? r.aliases : [],
      ..."internalAliases" in r ? r.internalAliases : []
    ].map((a) => [a, r.handler]))
  ];
  return Object.fromEntries(e);
}, "generateShapeMap"), Gf = zC();
function HC(t) {
  return t in Gf;
}
p(HC, "isValidShape");
var xa = /* @__PURE__ */ new Map();
async function Uf(t, e, r) {
  let i, a;
  e.shape === "rect" && (e.rx && e.ry ? e.shape = "roundedRect" : e.shape = "squareRect");
  const n = e.shape ? Gf[e.shape] : void 0;
  if (!n)
    throw new Error(`No such shape: ${e.shape}. Please check your syntax.`);
  if (e.link) {
    let o;
    r.config.securityLevel === "sandbox" ? o = "_top" : e.linkTarget && (o = e.linkTarget || "_blank"), i = t.insert("svg:a").attr("xlink:href", e.link).attr("target", o ?? null), a = await n(i, e, r);
  } else
    a = await n(t, e, r), i = a;
  return e.tooltip && a.attr("title", e.tooltip), xa.set(e.id, i), e.haveCallback && i.attr("class", i.attr("class") + " clickable"), i;
}
p(Uf, "insertNode");
var jk = /* @__PURE__ */ p((t, e) => {
  xa.set(e.id, t);
}, "setNodeElem"), Yk = /* @__PURE__ */ p(() => {
  xa.clear();
}, "clear"), Gk = /* @__PURE__ */ p((t) => {
  const e = xa.get(t.id);
  E.trace(
    "Transforming node",
    t.diff,
    t,
    "translate(" + (t.x - t.width / 2 - 5) + ", " + t.width / 2 + ")"
  );
  const r = 8, i = t.diff || 0;
  return t.clusterNode ? e.attr(
    "transform",
    "translate(" + (t.x + i - t.width / 2) + ", " + (t.y - t.height / 2 - r) + ")"
  ) : e.attr("transform", "translate(" + t.x + ", " + t.y + ")"), i;
}, "positionNode"), jC = /* @__PURE__ */ p((t, e, r, i, a, n) => {
  e.arrowTypeStart && Bo(t, "start", e.arrowTypeStart, r, i, a, n), e.arrowTypeEnd && Bo(t, "end", e.arrowTypeEnd, r, i, a, n);
}, "addEdgeMarkers"), YC = {
  arrow_cross: { type: "cross", fill: !1 },
  arrow_point: { type: "point", fill: !0 },
  arrow_barb: { type: "barb", fill: !0 },
  arrow_circle: { type: "circle", fill: !1 },
  aggregation: { type: "aggregation", fill: !1 },
  extension: { type: "extension", fill: !1 },
  composition: { type: "composition", fill: !0 },
  dependency: { type: "dependency", fill: !0 },
  lollipop: { type: "lollipop", fill: !1 },
  only_one: { type: "onlyOne", fill: !1 },
  zero_or_one: { type: "zeroOrOne", fill: !1 },
  one_or_more: { type: "oneOrMore", fill: !1 },
  zero_or_more: { type: "zeroOrMore", fill: !1 },
  requirement_arrow: { type: "requirement_arrow", fill: !1 },
  requirement_contains: { type: "requirement_contains", fill: !1 }
}, Bo = /* @__PURE__ */ p((t, e, r, i, a, n, o) => {
  const s = YC[r];
  if (!s) {
    E.warn(`Unknown arrow type: ${r}`);
    return;
  }
  const l = s.type, h = `${a}_${n}-${l}${e === "start" ? "Start" : "End"}`;
  if (o && o.trim() !== "") {
    const u = o.replace(/[^\dA-Za-z]/g, "_"), f = `${h}_${u}`;
    if (!document.getElementById(f)) {
      const d = document.getElementById(h);
      if (d) {
        const g = d.cloneNode(!0);
        g.id = f, g.querySelectorAll("path, circle, line").forEach((y) => {
          y.setAttribute("stroke", o), s.fill && y.setAttribute("fill", o);
        }), d.parentNode?.appendChild(g);
      }
    }
    t.attr(`marker-${e}`, `url(${i}#${f})`);
  } else
    t.attr(`marker-${e}`, `url(${i}#${h})`);
}, "addEdgeMarker"), Vi = /* @__PURE__ */ new Map(), pt = /* @__PURE__ */ new Map(), Uk = /* @__PURE__ */ p(() => {
  Vi.clear(), pt.clear();
}, "clear"), gr = /* @__PURE__ */ p((t) => t ? t.reduce((r, i) => r + ";" + i, "") : "", "getLabelStyles"), GC = /* @__PURE__ */ p(async (t, e) => {
  let r = ft(it().flowchart.htmlLabels);
  const i = await me(t, e.label, {
    style: gr(e.labelStyle),
    useHtmlLabels: r,
    addSvgBackground: !0,
    isNode: !1
  });
  E.info("abc82", e, e.labelType);
  const a = t.insert("g").attr("class", "edgeLabel"), n = a.insert("g").attr("class", "label");
  n.node().appendChild(i);
  let o = i.getBBox();
  if (r) {
    const l = i.children[0], c = et(i);
    o = l.getBoundingClientRect(), c.attr("width", o.width), c.attr("height", o.height);
  }
  n.attr("transform", "translate(" + -o.width / 2 + ", " + -o.height / 2 + ")"), Vi.set(e.id, a), e.width = o.width, e.height = o.height;
  let s;
  if (e.startLabelLeft) {
    const l = await Be(
      e.startLabelLeft,
      gr(e.labelStyle)
    ), c = t.insert("g").attr("class", "edgeTerminals"), h = c.insert("g").attr("class", "inner");
    s = h.node().appendChild(l);
    const u = l.getBBox();
    h.attr("transform", "translate(" + -u.width / 2 + ", " + -u.height / 2 + ")"), pt.get(e.id) || pt.set(e.id, {}), pt.get(e.id).startLeft = c, vr(s, e.startLabelLeft);
  }
  if (e.startLabelRight) {
    const l = await Be(
      e.startLabelRight,
      gr(e.labelStyle)
    ), c = t.insert("g").attr("class", "edgeTerminals"), h = c.insert("g").attr("class", "inner");
    s = c.node().appendChild(l), h.node().appendChild(l);
    const u = l.getBBox();
    h.attr("transform", "translate(" + -u.width / 2 + ", " + -u.height / 2 + ")"), pt.get(e.id) || pt.set(e.id, {}), pt.get(e.id).startRight = c, vr(s, e.startLabelRight);
  }
  if (e.endLabelLeft) {
    const l = await Be(e.endLabelLeft, gr(e.labelStyle)), c = t.insert("g").attr("class", "edgeTerminals"), h = c.insert("g").attr("class", "inner");
    s = h.node().appendChild(l);
    const u = l.getBBox();
    h.attr("transform", "translate(" + -u.width / 2 + ", " + -u.height / 2 + ")"), c.node().appendChild(l), pt.get(e.id) || pt.set(e.id, {}), pt.get(e.id).endLeft = c, vr(s, e.endLabelLeft);
  }
  if (e.endLabelRight) {
    const l = await Be(e.endLabelRight, gr(e.labelStyle)), c = t.insert("g").attr("class", "edgeTerminals"), h = c.insert("g").attr("class", "inner");
    s = h.node().appendChild(l);
    const u = l.getBBox();
    h.attr("transform", "translate(" + -u.width / 2 + ", " + -u.height / 2 + ")"), c.node().appendChild(l), pt.get(e.id) || pt.set(e.id, {}), pt.get(e.id).endRight = c, vr(s, e.endLabelRight);
  }
  return i;
}, "insertEdgeLabel");
function vr(t, e) {
  it().flowchart.htmlLabels && t && (t.style.width = e.length * 9 + "px", t.style.height = "12px");
}
p(vr, "setTerminalWidth");
var UC = /* @__PURE__ */ p((t, e) => {
  E.debug("Moving label abc88 ", t.id, t.label, Vi.get(t.id), e);
  let r = e.updatedPath ? e.updatedPath : e.originalPath;
  const i = it(), { subGraphTitleTotalMargin: a } = Yn(i);
  if (t.label) {
    const n = Vi.get(t.id);
    let o = t.x, s = t.y;
    if (r) {
      const l = Wt.calcLabelPosition(r);
      E.debug(
        "Moving label " + t.label + " from (",
        o,
        ",",
        s,
        ") to (",
        l.x,
        ",",
        l.y,
        ") abc88"
      ), e.updatedPath && (o = l.x, s = l.y);
    }
    n.attr("transform", `translate(${o}, ${s + a / 2})`);
  }
  if (t.startLabelLeft) {
    const n = pt.get(t.id).startLeft;
    let o = t.x, s = t.y;
    if (r) {
      const l = Wt.calcTerminalLabelPosition(t.arrowTypeStart ? 10 : 0, "start_left", r);
      o = l.x, s = l.y;
    }
    n.attr("transform", `translate(${o}, ${s})`);
  }
  if (t.startLabelRight) {
    const n = pt.get(t.id).startRight;
    let o = t.x, s = t.y;
    if (r) {
      const l = Wt.calcTerminalLabelPosition(
        t.arrowTypeStart ? 10 : 0,
        "start_right",
        r
      );
      o = l.x, s = l.y;
    }
    n.attr("transform", `translate(${o}, ${s})`);
  }
  if (t.endLabelLeft) {
    const n = pt.get(t.id).endLeft;
    let o = t.x, s = t.y;
    if (r) {
      const l = Wt.calcTerminalLabelPosition(t.arrowTypeEnd ? 10 : 0, "end_left", r);
      o = l.x, s = l.y;
    }
    n.attr("transform", `translate(${o}, ${s})`);
  }
  if (t.endLabelRight) {
    const n = pt.get(t.id).endRight;
    let o = t.x, s = t.y;
    if (r) {
      const l = Wt.calcTerminalLabelPosition(t.arrowTypeEnd ? 10 : 0, "end_right", r);
      o = l.x, s = l.y;
    }
    n.attr("transform", `translate(${o}, ${s})`);
  }
}, "positionEdgeLabel"), XC = /* @__PURE__ */ p((t, e) => {
  const r = t.x, i = t.y, a = Math.abs(e.x - r), n = Math.abs(e.y - i), o = t.width / 2, s = t.height / 2;
  return a >= o || n >= s;
}, "outsideNode"), VC = /* @__PURE__ */ p((t, e, r) => {
  E.debug(`intersection calc abc89:
  outsidePoint: ${JSON.stringify(e)}
  insidePoint : ${JSON.stringify(r)}
  node        : x:${t.x} y:${t.y} w:${t.width} h:${t.height}`);
  const i = t.x, a = t.y, n = Math.abs(i - r.x), o = t.width / 2;
  let s = r.x < e.x ? o - n : o + n;
  const l = t.height / 2, c = Math.abs(e.y - r.y), h = Math.abs(e.x - r.x);
  if (Math.abs(a - e.y) * o > Math.abs(i - e.x) * l) {
    let u = r.y < e.y ? e.y - l - a : a - l - e.y;
    s = h * u / c;
    const f = {
      x: r.x < e.x ? r.x + s : r.x - h + s,
      y: r.y < e.y ? r.y + c - u : r.y - c + u
    };
    return s === 0 && (f.x = e.x, f.y = e.y), h === 0 && (f.x = e.x), c === 0 && (f.y = e.y), E.debug(`abc89 top/bottom calc, Q ${c}, q ${u}, R ${h}, r ${s}`, f), f;
  } else {
    r.x < e.x ? s = e.x - o - i : s = i - o - e.x;
    let u = c * s / h, f = r.x < e.x ? r.x + h - s : r.x - h + s, d = r.y < e.y ? r.y + u : r.y - u;
    return E.debug(`sides calc abc89, Q ${c}, q ${u}, R ${h}, r ${s}`, { _x: f, _y: d }), s === 0 && (f = e.x, d = e.y), h === 0 && (f = e.x), c === 0 && (d = e.y), { x: f, y: d };
  }
}, "intersection"), Lo = /* @__PURE__ */ p((t, e) => {
  E.warn("abc88 cutPathAtIntersect", t, e);
  let r = [], i = t[0], a = !1;
  return t.forEach((n) => {
    if (E.info("abc88 checking point", n, e), !XC(e, n) && !a) {
      const o = VC(e, i, n);
      E.debug("abc88 inside", n, i, o), E.debug("abc88 intersection", o, e);
      let s = !1;
      r.forEach((l) => {
        s = s || l.x === o.x && l.y === o.y;
      }), r.some((l) => l.x === o.x && l.y === o.y) ? E.warn("abc88 no intersect", o, r) : r.push(o), a = !0;
    } else
      E.warn("abc88 outside", n, i), i = n, a || r.push(n);
  }), E.debug("returning points", r), r;
}, "cutPathAtIntersect");
function Xf(t) {
  const e = [], r = [];
  for (let i = 1; i < t.length - 1; i++) {
    const a = t[i - 1], n = t[i], o = t[i + 1];
    (a.x === n.x && n.y === o.y && Math.abs(n.x - o.x) > 5 && Math.abs(n.y - a.y) > 5 || a.y === n.y && n.x === o.x && Math.abs(n.x - a.x) > 5 && Math.abs(n.y - o.y) > 5) && (e.push(n), r.push(i));
  }
  return { cornerPoints: e, cornerPointPositions: r };
}
p(Xf, "extractCornerPoints");
var Mo = /* @__PURE__ */ p(function(t, e, r) {
  const i = e.x - t.x, a = e.y - t.y, n = Math.sqrt(i * i + a * a), o = r / n;
  return { x: e.x - o * i, y: e.y - o * a };
}, "findAdjacentPoint"), KC = /* @__PURE__ */ p(function(t) {
  const { cornerPointPositions: e } = Xf(t), r = [];
  for (let i = 0; i < t.length; i++)
    if (e.includes(i)) {
      const a = t[i - 1], n = t[i + 1], o = t[i], s = Mo(a, o, 5), l = Mo(n, o, 5), c = l.x - s.x, h = l.y - s.y;
      r.push(s);
      const u = Math.sqrt(2) * 2;
      let f = { x: o.x, y: o.y };
      if (Math.abs(n.x - a.x) > 10 && Math.abs(n.y - a.y) >= 10) {
        E.debug(
          "Corner point fixing",
          Math.abs(n.x - a.x),
          Math.abs(n.y - a.y)
        );
        const d = 5;
        o.x === s.x ? f = {
          x: c < 0 ? s.x - d + u : s.x + d - u,
          y: h < 0 ? s.y - u : s.y + u
        } : f = {
          x: c < 0 ? s.x - u : s.x + u,
          y: h < 0 ? s.y - d + u : s.y + d - u
        };
      } else
        E.debug(
          "Corner point skipping fixing",
          Math.abs(n.x - a.x),
          Math.abs(n.y - a.y)
        );
      r.push(f, l);
    } else
      r.push(t[i]);
  return r;
}, "fixCorners"), ZC = /* @__PURE__ */ p(function(t, e, r, i, a, n, o) {
  const { handDrawnSeed: s } = it();
  let l = e.points, c = !1;
  const h = a;
  var u = n;
  const f = [];
  for (const D in e.cssCompiledStyles)
    Mu(D) || f.push(e.cssCompiledStyles[D]);
  u.intersect && h.intersect && (l = l.slice(1, e.points.length - 1), l.unshift(h.intersect(l[0])), E.debug(
    "Last point APA12",
    e.start,
    "-->",
    e.end,
    l[l.length - 1],
    u,
    u.intersect(l[l.length - 1])
  ), l.push(u.intersect(l[l.length - 1]))), e.toCluster && (E.info("to cluster abc88", r.get(e.toCluster)), l = Lo(e.points, r.get(e.toCluster).node), c = !0), e.fromCluster && (E.debug(
    "from cluster abc88",
    r.get(e.fromCluster),
    JSON.stringify(l, null, 2)
  ), l = Lo(l.reverse(), r.get(e.fromCluster).node).reverse(), c = !0);
  let d = l.filter((D) => !Number.isNaN(D.y));
  d = KC(d);
  let g = pi;
  switch (g = Pi, e.curve) {
    case "linear":
      g = Pi;
      break;
    case "basis":
      g = pi;
      break;
    case "cardinal":
      g = Bh;
      break;
    case "bumpX":
      g = vh;
      break;
    case "bumpY":
      g = wh;
      break;
    case "catmullRom":
      g = Mh;
      break;
    case "monotoneX":
      g = Dh;
      break;
    case "monotoneY":
      g = Ph;
      break;
    case "natural":
      g = Rh;
      break;
    case "step":
      g = Nh;
      break;
    case "stepAfter":
      g = Wh;
      break;
    case "stepBefore":
      g = qh;
      break;
    default:
      g = pi;
  }
  const { x: m, y } = r0(e), x = Kx().x(m).y(y).curve(g);
  let b;
  switch (e.thickness) {
    case "normal":
      b = "edge-thickness-normal";
      break;
    case "thick":
      b = "edge-thickness-thick";
      break;
    case "invisible":
      b = "edge-thickness-invisible";
      break;
    default:
      b = "edge-thickness-normal";
  }
  switch (e.pattern) {
    case "solid":
      b += " edge-pattern-solid";
      break;
    case "dotted":
      b += " edge-pattern-dotted";
      break;
    case "dashed":
      b += " edge-pattern-dashed";
      break;
    default:
      b += " edge-pattern-solid";
  }
  let C, w = x(d);
  const v = Array.isArray(e.style) ? e.style : [e.style];
  let B = v.find((D) => D?.startsWith("stroke:"));
  if (e.look === "handDrawn") {
    const D = H.svg(t);
    Object.assign([], d);
    const O = D.path(w, {
      roughness: 0.3,
      seed: s
    });
    b += " transition", C = et(O).select("path").attr("id", e.id).attr("class", " " + b + (e.classes ? " " + e.classes : "")).attr("style", v ? v.reduce((R, I) => R + ";" + I, "") : "");
    let A = C.attr("d");
    C.attr("d", A), t.node().appendChild(C.node());
  } else {
    const D = f.join(";"), O = v ? v.reduce((I, F) => I + F + ";", "") : "";
    let A = "";
    e.animate && (A = " edge-animation-fast"), e.animation && (A = " edge-animation-" + e.animation);
    const R = D ? D + ";" + O + ";" : O;
    C = t.append("path").attr("d", w).attr("id", e.id).attr(
      "class",
      " " + b + (e.classes ? " " + e.classes : "") + (A ?? "")
    ).attr("style", R), B = R.match(/stroke:([^;]+)/)?.[1];
  }
  let L = "";
  (it().flowchart.arrowMarkerAbsolute || it().state.arrowMarkerAbsolute) && (L = window.location.protocol + "//" + window.location.host + window.location.pathname + window.location.search, L = L.replace(/\(/g, "\\(").replace(/\)/g, "\\)")), E.info("arrowTypeStart", e.arrowTypeStart), E.info("arrowTypeEnd", e.arrowTypeEnd), jC(C, e, L, o, i, B);
  let S = {};
  return c && (S.updatedPath = l), S.originalPath = e.points, S;
}, "insertEdge"), QC = /* @__PURE__ */ p((t, e, r, i) => {
  e.forEach((a) => {
    p_[a](t, r, i);
  });
}, "insertMarkers"), JC = /* @__PURE__ */ p((t, e, r) => {
  E.trace("Making markers for ", r), t.append("defs").append("marker").attr("id", r + "_" + e + "-extensionStart").attr("class", "marker extension " + e).attr("refX", 18).attr("refY", 7).attr("markerWidth", 190).attr("markerHeight", 240).attr("orient", "auto").append("path").attr("d", "M 1,7 L18,13 V 1 Z"), t.append("defs").append("marker").attr("id", r + "_" + e + "-extensionEnd").attr("class", "marker extension " + e).attr("refX", 1).attr("refY", 7).attr("markerWidth", 20).attr("markerHeight", 28).attr("orient", "auto").append("path").attr("d", "M 1,1 V 13 L18,7 Z");
}, "extension"), t_ = /* @__PURE__ */ p((t, e, r) => {
  t.append("defs").append("marker").attr("id", r + "_" + e + "-compositionStart").attr("class", "marker composition " + e).attr("refX", 18).attr("refY", 7).attr("markerWidth", 190).attr("markerHeight", 240).attr("orient", "auto").append("path").attr("d", "M 18,7 L9,13 L1,7 L9,1 Z"), t.append("defs").append("marker").attr("id", r + "_" + e + "-compositionEnd").attr("class", "marker composition " + e).attr("refX", 1).attr("refY", 7).attr("markerWidth", 20).attr("markerHeight", 28).attr("orient", "auto").append("path").attr("d", "M 18,7 L9,13 L1,7 L9,1 Z");
}, "composition"), e_ = /* @__PURE__ */ p((t, e, r) => {
  t.append("defs").append("marker").attr("id", r + "_" + e + "-aggregationStart").attr("class", "marker aggregation " + e).attr("refX", 18).attr("refY", 7).attr("markerWidth", 190).attr("markerHeight", 240).attr("orient", "auto").append("path").attr("d", "M 18,7 L9,13 L1,7 L9,1 Z"), t.append("defs").append("marker").attr("id", r + "_" + e + "-aggregationEnd").attr("class", "marker aggregation " + e).attr("refX", 1).attr("refY", 7).attr("markerWidth", 20).attr("markerHeight", 28).attr("orient", "auto").append("path").attr("d", "M 18,7 L9,13 L1,7 L9,1 Z");
}, "aggregation"), r_ = /* @__PURE__ */ p((t, e, r) => {
  t.append("defs").append("marker").attr("id", r + "_" + e + "-dependencyStart").attr("class", "marker dependency " + e).attr("refX", 6).attr("refY", 7).attr("markerWidth", 190).attr("markerHeight", 240).attr("orient", "auto").append("path").attr("d", "M 5,7 L9,13 L1,7 L9,1 Z"), t.append("defs").append("marker").attr("id", r + "_" + e + "-dependencyEnd").attr("class", "marker dependency " + e).attr("refX", 13).attr("refY", 7).attr("markerWidth", 20).attr("markerHeight", 28).attr("orient", "auto").append("path").attr("d", "M 18,7 L9,13 L14,7 L9,1 Z");
}, "dependency"), i_ = /* @__PURE__ */ p((t, e, r) => {
  t.append("defs").append("marker").attr("id", r + "_" + e + "-lollipopStart").attr("class", "marker lollipop " + e).attr("refX", 13).attr("refY", 7).attr("markerWidth", 190).attr("markerHeight", 240).attr("orient", "auto").append("circle").attr("stroke", "black").attr("fill", "transparent").attr("cx", 7).attr("cy", 7).attr("r", 6), t.append("defs").append("marker").attr("id", r + "_" + e + "-lollipopEnd").attr("class", "marker lollipop " + e).attr("refX", 1).attr("refY", 7).attr("markerWidth", 190).attr("markerHeight", 240).attr("orient", "auto").append("circle").attr("stroke", "black").attr("fill", "transparent").attr("cx", 7).attr("cy", 7).attr("r", 6);
}, "lollipop"), a_ = /* @__PURE__ */ p((t, e, r) => {
  t.append("marker").attr("id", r + "_" + e + "-pointEnd").attr("class", "marker " + e).attr("viewBox", "0 0 10 10").attr("refX", 5).attr("refY", 5).attr("markerUnits", "userSpaceOnUse").attr("markerWidth", 8).attr("markerHeight", 8).attr("orient", "auto").append("path").attr("d", "M 0 0 L 10 5 L 0 10 z").attr("class", "arrowMarkerPath").style("stroke-width", 1).style("stroke-dasharray", "1,0"), t.append("marker").attr("id", r + "_" + e + "-pointStart").attr("class", "marker " + e).attr("viewBox", "0 0 10 10").attr("refX", 4.5).attr("refY", 5).attr("markerUnits", "userSpaceOnUse").attr("markerWidth", 8).attr("markerHeight", 8).attr("orient", "auto").append("path").attr("d", "M 0 5 L 10 10 L 10 0 z").attr("class", "arrowMarkerPath").style("stroke-width", 1).style("stroke-dasharray", "1,0");
}, "point"), n_ = /* @__PURE__ */ p((t, e, r) => {
  t.append("marker").attr("id", r + "_" + e + "-circleEnd").attr("class", "marker " + e).attr("viewBox", "0 0 10 10").attr("refX", 11).attr("refY", 5).attr("markerUnits", "userSpaceOnUse").attr("markerWidth", 11).attr("markerHeight", 11).attr("orient", "auto").append("circle").attr("cx", "5").attr("cy", "5").attr("r", "5").attr("class", "arrowMarkerPath").style("stroke-width", 1).style("stroke-dasharray", "1,0"), t.append("marker").attr("id", r + "_" + e + "-circleStart").attr("class", "marker " + e).attr("viewBox", "0 0 10 10").attr("refX", -1).attr("refY", 5).attr("markerUnits", "userSpaceOnUse").attr("markerWidth", 11).attr("markerHeight", 11).attr("orient", "auto").append("circle").attr("cx", "5").attr("cy", "5").attr("r", "5").attr("class", "arrowMarkerPath").style("stroke-width", 1).style("stroke-dasharray", "1,0");
}, "circle"), s_ = /* @__PURE__ */ p((t, e, r) => {
  t.append("marker").attr("id", r + "_" + e + "-crossEnd").attr("class", "marker cross " + e).attr("viewBox", "0 0 11 11").attr("refX", 12).attr("refY", 5.2).attr("markerUnits", "userSpaceOnUse").attr("markerWidth", 11).attr("markerHeight", 11).attr("orient", "auto").append("path").attr("d", "M 1,1 l 9,9 M 10,1 l -9,9").attr("class", "arrowMarkerPath").style("stroke-width", 2).style("stroke-dasharray", "1,0"), t.append("marker").attr("id", r + "_" + e + "-crossStart").attr("class", "marker cross " + e).attr("viewBox", "0 0 11 11").attr("refX", -1).attr("refY", 5.2).attr("markerUnits", "userSpaceOnUse").attr("markerWidth", 11).attr("markerHeight", 11).attr("orient", "auto").append("path").attr("d", "M 1,1 l 9,9 M 10,1 l -9,9").attr("class", "arrowMarkerPath").style("stroke-width", 2).style("stroke-dasharray", "1,0");
}, "cross"), o_ = /* @__PURE__ */ p((t, e, r) => {
  t.append("defs").append("marker").attr("id", r + "_" + e + "-barbEnd").attr("refX", 19).attr("refY", 7).attr("markerWidth", 20).attr("markerHeight", 14).attr("markerUnits", "userSpaceOnUse").attr("orient", "auto").append("path").attr("d", "M 19,7 L9,13 L14,7 L9,1 Z");
}, "barb"), l_ = /* @__PURE__ */ p((t, e, r) => {
  t.append("defs").append("marker").attr("id", r + "_" + e + "-onlyOneStart").attr("class", "marker onlyOne " + e).attr("refX", 0).attr("refY", 9).attr("markerWidth", 18).attr("markerHeight", 18).attr("orient", "auto").append("path").attr("d", "M9,0 L9,18 M15,0 L15,18"), t.append("defs").append("marker").attr("id", r + "_" + e + "-onlyOneEnd").attr("class", "marker onlyOne " + e).attr("refX", 18).attr("refY", 9).attr("markerWidth", 18).attr("markerHeight", 18).attr("orient", "auto").append("path").attr("d", "M3,0 L3,18 M9,0 L9,18");
}, "only_one"), c_ = /* @__PURE__ */ p((t, e, r) => {
  const i = t.append("defs").append("marker").attr("id", r + "_" + e + "-zeroOrOneStart").attr("class", "marker zeroOrOne " + e).attr("refX", 0).attr("refY", 9).attr("markerWidth", 30).attr("markerHeight", 18).attr("orient", "auto");
  i.append("circle").attr("fill", "white").attr("cx", 21).attr("cy", 9).attr("r", 6), i.append("path").attr("d", "M9,0 L9,18");
  const a = t.append("defs").append("marker").attr("id", r + "_" + e + "-zeroOrOneEnd").attr("class", "marker zeroOrOne " + e).attr("refX", 30).attr("refY", 9).attr("markerWidth", 30).attr("markerHeight", 18).attr("orient", "auto");
  a.append("circle").attr("fill", "white").attr("cx", 9).attr("cy", 9).attr("r", 6), a.append("path").attr("d", "M21,0 L21,18");
}, "zero_or_one"), h_ = /* @__PURE__ */ p((t, e, r) => {
  t.append("defs").append("marker").attr("id", r + "_" + e + "-oneOrMoreStart").attr("class", "marker oneOrMore " + e).attr("refX", 18).attr("refY", 18).attr("markerWidth", 45).attr("markerHeight", 36).attr("orient", "auto").append("path").attr("d", "M0,18 Q 18,0 36,18 Q 18,36 0,18 M42,9 L42,27"), t.append("defs").append("marker").attr("id", r + "_" + e + "-oneOrMoreEnd").attr("class", "marker oneOrMore " + e).attr("refX", 27).attr("refY", 18).attr("markerWidth", 45).attr("markerHeight", 36).attr("orient", "auto").append("path").attr("d", "M3,9 L3,27 M9,18 Q27,0 45,18 Q27,36 9,18");
}, "one_or_more"), u_ = /* @__PURE__ */ p((t, e, r) => {
  const i = t.append("defs").append("marker").attr("id", r + "_" + e + "-zeroOrMoreStart").attr("class", "marker zeroOrMore " + e).attr("refX", 18).attr("refY", 18).attr("markerWidth", 57).attr("markerHeight", 36).attr("orient", "auto");
  i.append("circle").attr("fill", "white").attr("cx", 48).attr("cy", 18).attr("r", 6), i.append("path").attr("d", "M0,18 Q18,0 36,18 Q18,36 0,18");
  const a = t.append("defs").append("marker").attr("id", r + "_" + e + "-zeroOrMoreEnd").attr("class", "marker zeroOrMore " + e).attr("refX", 39).attr("refY", 18).attr("markerWidth", 57).attr("markerHeight", 36).attr("orient", "auto");
  a.append("circle").attr("fill", "white").attr("cx", 9).attr("cy", 18).attr("r", 6), a.append("path").attr("d", "M21,18 Q39,0 57,18 Q39,36 21,18");
}, "zero_or_more"), f_ = /* @__PURE__ */ p((t, e, r) => {
  t.append("defs").append("marker").attr("id", r + "_" + e + "-requirement_arrowEnd").attr("refX", 20).attr("refY", 10).attr("markerWidth", 20).attr("markerHeight", 20).attr("orient", "auto").append("path").attr(
    "d",
    `M0,0
      L20,10
      M20,10
      L0,20`
  );
}, "requirement_arrow"), d_ = /* @__PURE__ */ p((t, e, r) => {
  const i = t.append("defs").append("marker").attr("id", r + "_" + e + "-requirement_containsStart").attr("refX", 0).attr("refY", 10).attr("markerWidth", 20).attr("markerHeight", 20).attr("orient", "auto").append("g");
  i.append("circle").attr("cx", 10).attr("cy", 10).attr("r", 9).attr("fill", "none"), i.append("line").attr("x1", 1).attr("x2", 19).attr("y1", 10).attr("y2", 10), i.append("line").attr("y1", 1).attr("y2", 19).attr("x1", 10).attr("x2", 10);
}, "requirement_contains"), p_ = {
  extension: JC,
  composition: t_,
  aggregation: e_,
  dependency: r_,
  lollipop: i_,
  point: a_,
  circle: n_,
  cross: s_,
  barb: o_,
  only_one: l_,
  zero_or_one: c_,
  one_or_more: h_,
  zero_or_more: u_,
  requirement_arrow: f_,
  requirement_contains: d_
}, g_ = QC, m_ = {
  common: ir,
  getConfig: Lt,
  insertCluster: kC,
  insertEdge: ZC,
  insertEdgeLabel: GC,
  insertMarkers: g_,
  insertNode: Uf,
  interpolateToCurve: ls,
  labelHelper: Q,
  log: E,
  positionEdgeLabel: UC
}, Nr = {}, Vf = /* @__PURE__ */ p((t) => {
  for (const e of t)
    Nr[e.name] = e;
}, "registerLayoutLoaders"), y_ = /* @__PURE__ */ p(() => {
  Vf([
    {
      name: "dagre",
      loader: /* @__PURE__ */ p(async () => await import("./dagre-OKDRZEBW-Ce5RA6Yk.js"), "loader")
    }
  ]);
}, "registerDefaultLayoutLoaders");
y_();
var Xk = /* @__PURE__ */ p(async (t, e) => {
  if (!(t.layoutAlgorithm in Nr))
    throw new Error(`Unknown layout algorithm: ${t.layoutAlgorithm}`);
  const r = Nr[t.layoutAlgorithm];
  return (await r.loader()).render(t, e, m_, {
    algorithm: r.algorithm
  });
}, "render"), Vk = /* @__PURE__ */ p((t = "", { fallback: e = "dagre" } = {}) => {
  if (t in Nr)
    return t;
  if (e in Nr)
    return E.warn(`Layout algorithm ${t} is not registered. Using ${e} as fallback.`), e;
  throw new Error(`Both layout algorithms ${t} and ${e} are not registered.`);
}, "getRegisteredLayoutAlgorithm"), Ao = {
  name: "mermaid",
  version: "11.6.0",
  description: "Markdown-ish syntax for generating flowcharts, mindmaps, sequence diagrams, class diagrams, gantt charts, git graphs and more.",
  type: "module",
  module: "./dist/mermaid.core.mjs",
  types: "./dist/mermaid.d.ts",
  exports: {
    ".": {
      types: "./dist/mermaid.d.ts",
      import: "./dist/mermaid.core.mjs",
      default: "./dist/mermaid.core.mjs"
    },
    "./*": "./*"
  },
  keywords: [
    "diagram",
    "markdown",
    "flowchart",
    "sequence diagram",
    "gantt",
    "class diagram",
    "git graph",
    "mindmap",
    "packet diagram",
    "c4 diagram",
    "er diagram",
    "pie chart",
    "pie diagram",
    "quadrant chart",
    "requirement diagram",
    "graph"
  ],
  scripts: {
    clean: "rimraf dist",
    dev: "pnpm -w dev",
    "docs:code": "typedoc src/defaultConfig.ts src/config.ts src/mermaid.ts && prettier --write ./src/docs/config/setup",
    "docs:build": "rimraf ../../docs && pnpm docs:code && pnpm docs:spellcheck && tsx scripts/docs.cli.mts",
    "docs:verify": "pnpm docs:code && pnpm docs:spellcheck && tsx scripts/docs.cli.mts --verify",
    "docs:pre:vitepress": "pnpm --filter ./src/docs prefetch && rimraf src/vitepress && pnpm docs:code && tsx scripts/docs.cli.mts --vitepress && pnpm --filter ./src/vitepress install --no-frozen-lockfile --ignore-scripts",
    "docs:build:vitepress": "pnpm docs:pre:vitepress && (cd src/vitepress && pnpm run build) && cpy --flat src/docs/landing/ ./src/vitepress/.vitepress/dist/landing",
    "docs:dev": 'pnpm docs:pre:vitepress && concurrently "pnpm --filter ./src/vitepress dev" "tsx scripts/docs.cli.mts --watch --vitepress"',
    "docs:dev:docker": 'pnpm docs:pre:vitepress && concurrently "pnpm --filter ./src/vitepress dev:docker" "tsx scripts/docs.cli.mts --watch --vitepress"',
    "docs:serve": "pnpm docs:build:vitepress && vitepress serve src/vitepress",
    "docs:spellcheck": 'cspell "src/docs/**/*.md"',
    "docs:release-version": "tsx scripts/update-release-version.mts",
    "docs:verify-version": "tsx scripts/update-release-version.mts --verify",
    "types:build-config": "tsx scripts/create-types-from-json-schema.mts",
    "types:verify-config": "tsx scripts/create-types-from-json-schema.mts --verify",
    checkCircle: "npx madge --circular ./src",
    prepublishOnly: "pnpm docs:verify-version"
  },
  repository: {
    type: "git",
    url: "https://github.com/mermaid-js/mermaid"
  },
  author: "Knut Sveidqvist",
  license: "MIT",
  standard: {
    ignore: [
      "**/parser/*.js",
      "dist/**/*.js",
      "cypress/**/*.js"
    ],
    globals: [
      "page"
    ]
  },
  dependencies: {
    "@braintree/sanitize-url": "^7.0.4",
    "@iconify/utils": "^2.1.33",
    "@mermaid-js/parser": "workspace:^",
    "@types/d3": "^7.4.3",
    cytoscape: "^3.29.3",
    "cytoscape-cose-bilkent": "^4.1.0",
    "cytoscape-fcose": "^2.2.0",
    d3: "^7.9.0",
    "d3-sankey": "^0.12.3",
    "dagre-d3-es": "7.0.11",
    dayjs: "^1.11.13",
    dompurify: "^3.2.4",
    katex: "^0.16.9",
    khroma: "^2.1.0",
    "lodash-es": "^4.17.21",
    marked: "^15.0.7",
    roughjs: "^4.6.6",
    stylis: "^4.3.6",
    "ts-dedent": "^2.2.0",
    uuid: "^11.1.0"
  },
  devDependencies: {
    "@adobe/jsonschema2md": "^8.0.2",
    "@iconify/types": "^2.0.0",
    "@types/cytoscape": "^3.21.9",
    "@types/cytoscape-fcose": "^2.2.4",
    "@types/d3-sankey": "^0.12.4",
    "@types/d3-scale": "^4.0.9",
    "@types/d3-scale-chromatic": "^3.1.0",
    "@types/d3-selection": "^3.0.11",
    "@types/d3-shape": "^3.1.7",
    "@types/jsdom": "^21.1.7",
    "@types/katex": "^0.16.7",
    "@types/lodash-es": "^4.17.12",
    "@types/micromatch": "^4.0.9",
    "@types/stylis": "^4.2.7",
    "@types/uuid": "^10.0.0",
    ajv: "^8.17.1",
    chokidar: "^4.0.3",
    concurrently: "^9.1.2",
    "csstree-validator": "^4.0.1",
    globby: "^14.0.2",
    jison: "^0.4.18",
    "js-base64": "^3.7.7",
    jsdom: "^26.0.0",
    "json-schema-to-typescript": "^15.0.4",
    micromatch: "^4.0.8",
    "path-browserify": "^1.0.1",
    prettier: "^3.5.2",
    remark: "^15.0.1",
    "remark-frontmatter": "^5.0.0",
    "remark-gfm": "^4.0.1",
    rimraf: "^6.0.1",
    "start-server-and-test": "^2.0.10",
    "type-fest": "^4.35.0",
    typedoc: "^0.27.8",
    "typedoc-plugin-markdown": "^4.4.2",
    typescript: "~5.7.3",
    "unist-util-flatmap": "^1.0.0",
    "unist-util-visit": "^5.0.0",
    vitepress: "^1.0.2",
    "vitepress-plugin-search": "1.0.4-alpha.22"
  },
  files: [
    "dist/",
    "README.md"
  ],
  publishConfig: {
    access: "public"
  }
}, x_ = /* @__PURE__ */ p((t) => {
  const { securityLevel: e } = it();
  let r = et("body");
  if (e === "sandbox") {
    const n = et(`#i${t}`).node()?.contentDocument ?? document;
    r = et(n.body);
  }
  return r.select(`#${t}`);
}, "selectSvgElement"), Kf = "comm", Zf = "rule", Qf = "decl", b_ = "@import", C_ = "@namespace", __ = "@keyframes", v_ = "@layer", w_ = Math.abs, Lr = String.fromCharCode;
function Jf(t) {
  return t.trim();
}
function _n(t, e, r) {
  return t.replace(e, r);
}
function Ye(t, e) {
  return t.charCodeAt(e) | 0;
}
function er(t, e, r) {
  return t.slice(e, r);
}
function qt(t) {
  return t.length;
}
function k_(t) {
  return t.length;
}
function ni(t, e) {
  return e.push(t), t;
}
var ba = 1, rr = 1, td = 0, Et = 0, ct = 0, lr = "";
function bs(t, e, r, i, a, n, o, s) {
  return { value: t, root: e, parent: r, type: i, props: a, children: n, line: ba, column: rr, length: o, return: "", siblings: s };
}
function S_() {
  return ct;
}
function T_() {
  return ct = Et > 0 ? Ye(lr, --Et) : 0, rr--, ct === 10 && (rr = 1, ba--), ct;
}
function It() {
  return ct = Et < td ? Ye(lr, Et++) : 0, rr++, ct === 10 && (rr = 1, ba++), ct;
}
function ce() {
  return Ye(lr, Et);
}
function yi() {
  return Et;
}
function Ca(t, e) {
  return er(lr, t, e);
}
function qr(t) {
  switch (t) {
    // \0 \t \n \r \s whitespace token
    case 0:
    case 9:
    case 10:
    case 13:
    case 32:
      return 5;
    // ! + , / > @ ~ isolate token
    case 33:
    case 43:
    case 44:
    case 47:
    case 62:
    case 64:
    case 126:
    // ; { } breakpoint token
    case 59:
    case 123:
    case 125:
      return 4;
    // : accompanied token
    case 58:
      return 3;
    // " ' ( [ opening delimit token
    case 34:
    case 39:
    case 40:
    case 91:
      return 2;
    // ) ] closing delimit token
    case 41:
    case 93:
      return 1;
  }
  return 0;
}
function B_(t) {
  return ba = rr = 1, td = qt(lr = t), Et = 0, [];
}
function L_(t) {
  return lr = "", t;
}
function Da(t) {
  return Jf(Ca(Et - 1, vn(t === 91 ? t + 2 : t === 40 ? t + 1 : t)));
}
function M_(t) {
  for (; (ct = ce()) && ct < 33; )
    It();
  return qr(t) > 2 || qr(ct) > 3 ? "" : " ";
}
function A_(t, e) {
  for (; --e && It() && !(ct < 48 || ct > 102 || ct > 57 && ct < 65 || ct > 70 && ct < 97); )
    ;
  return Ca(t, yi() + (e < 6 && ce() == 32 && It() == 32));
}
function vn(t) {
  for (; It(); )
    switch (ct) {
      // ] ) " '
      case t:
        return Et;
      // " '
      case 34:
      case 39:
        t !== 34 && t !== 39 && vn(ct);
        break;
      // (
      case 40:
        t === 41 && vn(t);
        break;
      // \
      case 92:
        It();
        break;
    }
  return Et;
}
function F_(t, e) {
  for (; It() && t + ct !== 57; )
    if (t + ct === 84 && ce() === 47)
      break;
  return "/*" + Ca(e, Et - 1) + "*" + Lr(t === 47 ? t : It());
}
function $_(t) {
  for (; !qr(ce()); )
    It();
  return Ca(t, Et);
}
function E_(t) {
  return L_(xi("", null, null, null, [""], t = B_(t), 0, [0], t));
}
function xi(t, e, r, i, a, n, o, s, l) {
  for (var c = 0, h = 0, u = o, f = 0, d = 0, g = 0, m = 1, y = 1, x = 1, b = 0, C = 0, w = "", v = a, B = n, L = i, S = w; y; )
    switch (g = C, C = It()) {
      // (
      case 40:
        g != 108 && Ye(S, u - 1) == 58 ? (b++, S += "(") : S += Da(C);
        break;
      // )
      case 41:
        b--, S += ")";
        break;
      // " ' [
      case 34:
      case 39:
      case 91:
        S += Da(C);
        break;
      // \t \n \r \s
      case 9:
      case 10:
      case 13:
      case 32:
        if (b > 0) {
          S += Lr(C);
          break;
        }
        S += M_(g);
        break;
      // \
      case 92:
        S += A_(yi() - 1, 7);
        continue;
      // /
      case 47:
        switch (ce()) {
          case 42:
          case 47:
            ni(O_(F_(It(), yi()), e, r, l), l), (qr(g || 1) == 5 || qr(ce() || 1) == 5) && qt(S) && er(S, -1, void 0) !== " " && (S += " ");
            break;
          default:
            S += "/";
        }
        break;
      // {
      case 123 * m:
        s[c++] = qt(S) * x;
      // } ; \0
      case 125 * m:
      case 59:
      case 0:
        if (b > 0 && C) {
          S += Lr(C);
          break;
        }
        switch (C) {
          // \0 }
          case 0:
          case 125:
            y = 0;
          // ;
          case 59 + h:
            x == -1 && (S = _n(S, /\f/g, "")), d > 0 && (qt(S) - u || m === 0) && ni(d > 32 ? $o(S + ";", i, r, u - 1, l) : $o(_n(S, " ", "") + ";", i, r, u - 2, l), l);
            break;
          // @ ;
          case 59:
            S += ";";
          // { rule/at-rule
          default:
            if (ni(L = Fo(S, e, r, c, h, a, s, w, v = [], B = [], u, n), n), C === 123)
              if (h === 0)
                xi(S, e, L, L, v, n, u, s, B);
              else {
                switch (f) {
                  // c(ontainer)
                  case 99:
                    if (Ye(S, 3) === 110) break;
                  // l(ayer)
                  case 108:
                    if (Ye(S, 2) === 97) break;
                  default:
                    h = 0;
                  // d(ocument) m(edia) s(upports)
                  case 100:
                  case 109:
                  case 115:
                }
                h ? xi(t, L, L, i && ni(Fo(t, L, L, 0, 0, a, s, w, a, v = [], u, B), B), a, B, u, s, i ? v : B) : xi(S, L, L, L, [""], B, 0, s, B);
              }
        }
        c = h = d = 0, m = x = 1, w = S = "", u = o;
        break;
      // :
      case 58:
        u = 1 + qt(S), d = g;
      default:
        if (m < 1) {
          if (C == 123)
            --m;
          else if (C == 125 && m++ == 0 && T_() == 125)
            continue;
        }
        switch (S += Lr(C), C * m) {
          // &
          case 38:
            x = h > 0 ? 1 : (S += "\f", -1);
            break;
          // ,
          case 44:
            if (b > 0) break;
            s[c++] = (qt(S) - 1) * x, x = 1;
            break;
          // @
          case 64:
            ce() === 45 && (S += Da(It())), f = ce(), h = u = qt(w = S += $_(yi())), C++;
            break;
          // -
          case 45:
            g === 45 && qt(S) == 2 && (m = 0);
        }
    }
  return n;
}
function Fo(t, e, r, i, a, n, o, s, l, c, h, u) {
  for (var f = a - 1, d = a === 0 ? n : [""], g = k_(d), m = 0, y = 0, x = 0; m < i; ++m)
    for (var b = 0, C = er(t, f + 1, f = w_(y = o[m])), w = t; b < g; ++b)
      (w = Jf(y > 0 ? d[b] + " " + C : _n(C, /&\f/g, d[b]))) && (l[x++] = w);
  return bs(t, e, r, a === 0 ? Zf : s, l, c, h, u);
}
function O_(t, e, r, i) {
  return bs(t, e, r, Kf, Lr(S_()), er(t, 2, -2), 0, i);
}
function $o(t, e, r, i, a) {
  return bs(t, e, r, Qf, er(t, 0, i), er(t, i + 1, -1), i, a);
}
function wn(t, e) {
  for (var r = "", i = 0; i < t.length; i++)
    r += e(t[i], i, t, e) || "";
  return r;
}
function D_(t, e, r, i) {
  switch (t.type) {
    case v_:
      if (t.children.length) break;
    case b_:
    case C_:
    case Qf:
      return t.return = t.return || t.value;
    case Kf:
      return "";
    case __:
      return t.return = t.value + "{" + wn(t.children, i) + "}";
    case Zf:
      if (!qt(t.value = t.props.join(","))) return "";
  }
  return qt(r = wn(t.children, i)) ? t.return = t.value + "{" + r + "}" : "";
}
var P_ = Yh(Object.keys, Object), I_ = Object.prototype, R_ = I_.hasOwnProperty;
function N_(t) {
  if (!fa(t))
    return P_(t);
  var e = [];
  for (var r in Object(t))
    R_.call(t, r) && r != "constructor" && e.push(r);
  return e;
}
var kn = Pe(Gt, "DataView"), Sn = Pe(Gt, "Promise"), Tn = Pe(Gt, "Set"), Bn = Pe(Gt, "WeakMap"), Eo = "[object Map]", q_ = "[object Object]", Oo = "[object Promise]", Do = "[object Set]", Po = "[object WeakMap]", Io = "[object DataView]", W_ = De(kn), z_ = De(Rr), H_ = De(Sn), j_ = De(Tn), Y_ = De(Bn), ve = ar;
(kn && ve(new kn(new ArrayBuffer(1))) != Io || Rr && ve(new Rr()) != Eo || Sn && ve(Sn.resolve()) != Oo || Tn && ve(new Tn()) != Do || Bn && ve(new Bn()) != Po) && (ve = function(t) {
  var e = ar(t), r = e == q_ ? t.constructor : void 0, i = r ? De(r) : "";
  if (i)
    switch (i) {
      case W_:
        return Io;
      case z_:
        return Eo;
      case H_:
        return Oo;
      case j_:
        return Do;
      case Y_:
        return Po;
    }
  return e;
});
var G_ = "[object Map]", U_ = "[object Set]", X_ = Object.prototype, V_ = X_.hasOwnProperty;
function Ro(t) {
  if (t == null)
    return !0;
  if (da(t) && (Hi(t) || typeof t == "string" || typeof t.splice == "function" || ss(t) || os(t) || zi(t)))
    return !t.length;
  var e = ve(t);
  if (e == G_ || e == U_)
    return !t.size;
  if (fa(t))
    return !N_(t).length;
  for (var r in t)
    if (V_.call(t, r))
      return !1;
  return !0;
}
var ed = "c4", K_ = /* @__PURE__ */ p((t) => /^\s*C4Context|C4Container|C4Component|C4Dynamic|C4Deployment/.test(t), "detector"), Z_ = /* @__PURE__ */ p(async () => {
  const { diagram: t } = await import("./c4Diagram-VJAJSXHY-B6OKLpd_.js");
  return { id: ed, diagram: t };
}, "loader"), Q_ = {
  id: ed,
  detector: K_,
  loader: Z_
}, J_ = Q_, rd = "flowchart", tv = /* @__PURE__ */ p((t, e) => e?.flowchart?.defaultRenderer === "dagre-wrapper" || e?.flowchart?.defaultRenderer === "elk" ? !1 : /^\s*graph/.test(t), "detector"), ev = /* @__PURE__ */ p(async () => {
  const { diagram: t } = await import("./flowDiagram-4HSFHLVR-CfqjEZgF.js");
  return { id: rd, diagram: t };
}, "loader"), rv = {
  id: rd,
  detector: tv,
  loader: ev
}, iv = rv, id = "flowchart-v2", av = /* @__PURE__ */ p((t, e) => e?.flowchart?.defaultRenderer === "dagre-d3" ? !1 : (e?.flowchart?.defaultRenderer === "elk" && (e.layout = "elk"), /^\s*graph/.test(t) && e?.flowchart?.defaultRenderer === "dagre-wrapper" ? !0 : /^\s*flowchart/.test(t)), "detector"), nv = /* @__PURE__ */ p(async () => {
  const { diagram: t } = await import("./flowDiagram-4HSFHLVR-CfqjEZgF.js");
  return { id, diagram: t };
}, "loader"), sv = {
  id,
  detector: av,
  loader: nv
}, ov = sv, ad = "er", lv = /* @__PURE__ */ p((t) => /^\s*erDiagram/.test(t), "detector"), cv = /* @__PURE__ */ p(async () => {
  const { diagram: t } = await import("./erDiagram-Q7BY3M3F-C9CynQLQ.js");
  return { id: ad, diagram: t };
}, "loader"), hv = {
  id: ad,
  detector: lv,
  loader: cv
}, uv = hv, nd = "gitGraph", fv = /* @__PURE__ */ p((t) => /^\s*gitGraph/.test(t), "detector"), dv = /* @__PURE__ */ p(async () => {
  const { diagram: t } = await import("./gitGraphDiagram-7IBYFJ6S-CUdsEDeX.js");
  return { id: nd, diagram: t };
}, "loader"), pv = {
  id: nd,
  detector: fv,
  loader: dv
}, gv = pv, sd = "gantt", mv = /* @__PURE__ */ p((t) => /^\s*gantt/.test(t), "detector"), yv = /* @__PURE__ */ p(async () => {
  const { diagram: t } = await import("./ganttDiagram-APWFNJXF-D0ZUKEw6.js");
  return { id: sd, diagram: t };
}, "loader"), xv = {
  id: sd,
  detector: mv,
  loader: yv
}, bv = xv, od = "info", Cv = /* @__PURE__ */ p((t) => /^\s*info/.test(t), "detector"), _v = /* @__PURE__ */ p(async () => {
  const { diagram: t } = await import("./infoDiagram-PH2N3AL5-Dvct7Fcp.js");
  return { id: od, diagram: t };
}, "loader"), vv = {
  id: od,
  detector: Cv,
  loader: _v
}, ld = "pie", wv = /* @__PURE__ */ p((t) => /^\s*pie/.test(t), "detector"), kv = /* @__PURE__ */ p(async () => {
  const { diagram: t } = await import("./pieDiagram-IB7DONF6-BaFJs3hz.js");
  return { id: ld, diagram: t };
}, "loader"), Sv = {
  id: ld,
  detector: wv,
  loader: kv
}, cd = "quadrantChart", Tv = /* @__PURE__ */ p((t) => /^\s*quadrantChart/.test(t), "detector"), Bv = /* @__PURE__ */ p(async () => {
  const { diagram: t } = await import("./quadrantDiagram-7GDLP6J5-BB_CS8u8.js");
  return { id: cd, diagram: t };
}, "loader"), Lv = {
  id: cd,
  detector: Tv,
  loader: Bv
}, Mv = Lv, hd = "xychart", Av = /* @__PURE__ */ p((t) => /^\s*xychart-beta/.test(t), "detector"), Fv = /* @__PURE__ */ p(async () => {
  const { diagram: t } = await import("./xychartDiagram-VJFVF3MP-DGjJ4m_p.js");
  return { id: hd, diagram: t };
}, "loader"), $v = {
  id: hd,
  detector: Av,
  loader: Fv
}, Ev = $v, ud = "requirement", Ov = /* @__PURE__ */ p((t) => /^\s*requirement(Diagram)?/.test(t), "detector"), Dv = /* @__PURE__ */ p(async () => {
  const { diagram: t } = await import("./requirementDiagram-KVF5MWMF-grXOkuze.js");
  return { id: ud, diagram: t };
}, "loader"), Pv = {
  id: ud,
  detector: Ov,
  loader: Dv
}, Iv = Pv, fd = "sequence", Rv = /* @__PURE__ */ p((t) => /^\s*sequenceDiagram/.test(t), "detector"), Nv = /* @__PURE__ */ p(async () => {
  const { diagram: t } = await import("./sequenceDiagram-X6HHIX6F-DS9f9wE9.js");
  return { id: fd, diagram: t };
}, "loader"), qv = {
  id: fd,
  detector: Rv,
  loader: Nv
}, Wv = qv, dd = "class", zv = /* @__PURE__ */ p((t, e) => e?.class?.defaultRenderer === "dagre-wrapper" ? !1 : /^\s*classDiagram/.test(t), "detector"), Hv = /* @__PURE__ */ p(async () => {
  const { diagram: t } = await import("./classDiagram-GIVACNV2-hBF8TtWO.js");
  return { id: dd, diagram: t };
}, "loader"), jv = {
  id: dd,
  detector: zv,
  loader: Hv
}, Yv = jv, pd = "classDiagram", Gv = /* @__PURE__ */ p((t, e) => /^\s*classDiagram/.test(t) && e?.class?.defaultRenderer === "dagre-wrapper" ? !0 : /^\s*classDiagram-v2/.test(t), "detector"), Uv = /* @__PURE__ */ p(async () => {
  const { diagram: t } = await import("./classDiagram-v2-COTLJTTW-hBF8TtWO.js");
  return { id: pd, diagram: t };
}, "loader"), Xv = {
  id: pd,
  detector: Gv,
  loader: Uv
}, Vv = Xv, gd = "state", Kv = /* @__PURE__ */ p((t, e) => e?.state?.defaultRenderer === "dagre-wrapper" ? !1 : /^\s*stateDiagram/.test(t), "detector"), Zv = /* @__PURE__ */ p(async () => {
  const { diagram: t } = await import("./stateDiagram-DGXRK772-CR4q7yUD.js");
  return { id: gd, diagram: t };
}, "loader"), Qv = {
  id: gd,
  detector: Kv,
  loader: Zv
}, Jv = Qv, md = "stateDiagram", tw = /* @__PURE__ */ p((t, e) => !!(/^\s*stateDiagram-v2/.test(t) || /^\s*stateDiagram/.test(t) && e?.state?.defaultRenderer === "dagre-wrapper"), "detector"), ew = /* @__PURE__ */ p(async () => {
  const { diagram: t } = await import("./stateDiagram-v2-YXO3MK2T-hBZ2Yzv1.js");
  return { id: md, diagram: t };
}, "loader"), rw = {
  id: md,
  detector: tw,
  loader: ew
}, iw = rw, yd = "journey", aw = /* @__PURE__ */ p((t) => /^\s*journey/.test(t), "detector"), nw = /* @__PURE__ */ p(async () => {
  const { diagram: t } = await import("./journeyDiagram-U35MCT3I-C_ptD1KM.js");
  return { id: yd, diagram: t };
}, "loader"), sw = {
  id: yd,
  detector: aw,
  loader: nw
}, ow = sw, lw = /* @__PURE__ */ p((t, e, r) => {
  E.debug(`rendering svg for syntax error
`);
  const i = x_(e), a = i.append("g");
  i.attr("viewBox", "0 0 2412 512"), ll(i, 100, 512, !0), a.append("path").attr("class", "error-icon").attr(
    "d",
    "m411.313,123.313c6.25-6.25 6.25-16.375 0-22.625s-16.375-6.25-22.625,0l-32,32-9.375,9.375-20.688-20.688c-12.484-12.5-32.766-12.5-45.25,0l-16,16c-1.261,1.261-2.304,2.648-3.31,4.051-21.739-8.561-45.324-13.426-70.065-13.426-105.867,0-192,86.133-192,192s86.133,192 192,192 192-86.133 192-192c0-24.741-4.864-48.327-13.426-70.065 1.402-1.007 2.79-2.049 4.051-3.31l16-16c12.5-12.492 12.5-32.758 0-45.25l-20.688-20.688 9.375-9.375 32.001-31.999zm-219.313,100.687c-52.938,0-96,43.063-96,96 0,8.836-7.164,16-16,16s-16-7.164-16-16c0-70.578 57.422-128 128-128 8.836,0 16,7.164 16,16s-7.164,16-16,16z"
  ), a.append("path").attr("class", "error-icon").attr(
    "d",
    "m459.02,148.98c-6.25-6.25-16.375-6.25-22.625,0s-6.25,16.375 0,22.625l16,16c3.125,3.125 7.219,4.688 11.313,4.688 4.094,0 8.188-1.563 11.313-4.688 6.25-6.25 6.25-16.375 0-22.625l-16.001-16z"
  ), a.append("path").attr("class", "error-icon").attr(
    "d",
    "m340.395,75.605c3.125,3.125 7.219,4.688 11.313,4.688 4.094,0 8.188-1.563 11.313-4.688 6.25-6.25 6.25-16.375 0-22.625l-16-16c-6.25-6.25-16.375-6.25-22.625,0s-6.25,16.375 0,22.625l15.999,16z"
  ), a.append("path").attr("class", "error-icon").attr(
    "d",
    "m400,64c8.844,0 16-7.164 16-16v-32c0-8.836-7.156-16-16-16-8.844,0-16,7.164-16,16v32c0,8.836 7.156,16 16,16z"
  ), a.append("path").attr("class", "error-icon").attr(
    "d",
    "m496,96.586h-32c-8.844,0-16,7.164-16,16 0,8.836 7.156,16 16,16h32c8.844,0 16-7.164 16-16 0-8.836-7.156-16-16-16z"
  ), a.append("path").attr("class", "error-icon").attr(
    "d",
    "m436.98,75.605c3.125,3.125 7.219,4.688 11.313,4.688 4.094,0 8.188-1.563 11.313-4.688l32-32c6.25-6.25 6.25-16.375 0-22.625s-16.375-6.25-22.625,0l-32,32c-6.251,6.25-6.251,16.375-0.001,22.625z"
  ), a.append("text").attr("class", "error-text").attr("x", 1440).attr("y", 250).attr("font-size", "150px").style("text-anchor", "middle").text("Syntax error in text"), a.append("text").attr("class", "error-text").attr("x", 1250).attr("y", 400).attr("font-size", "100px").style("text-anchor", "middle").text(`mermaid version ${r}`);
}, "draw"), xd = { draw: lw }, cw = xd, hw = {
  db: {},
  renderer: xd,
  parser: {
    parse: /* @__PURE__ */ p(() => {
    }, "parse")
  }
}, uw = hw, bd = "flowchart-elk", fw = /* @__PURE__ */ p((t, e = {}) => (
  // If diagram explicitly states flowchart-elk
  /^\s*flowchart-elk/.test(t) || // If a flowchart/graph diagram has their default renderer set to elk
  /^\s*flowchart|graph/.test(t) && e?.flowchart?.defaultRenderer === "elk" ? (e.layout = "elk", !0) : !1
), "detector"), dw = /* @__PURE__ */ p(async () => {
  const { diagram: t } = await import("./flowDiagram-4HSFHLVR-CfqjEZgF.js");
  return { id: bd, diagram: t };
}, "loader"), pw = {
  id: bd,
  detector: fw,
  loader: dw
}, gw = pw, Cd = "timeline", mw = /* @__PURE__ */ p((t) => /^\s*timeline/.test(t), "detector"), yw = /* @__PURE__ */ p(async () => {
  const { diagram: t } = await import("./timeline-definition-BDJGKUSR-Bzy9ryy7.js");
  return { id: Cd, diagram: t };
}, "loader"), xw = {
  id: Cd,
  detector: mw,
  loader: yw
}, bw = xw, _d = "mindmap", Cw = /* @__PURE__ */ p((t) => /^\s*mindmap/.test(t), "detector"), _w = /* @__PURE__ */ p(async () => {
  const { diagram: t } = await import("./mindmap-definition-ALO5MXBD-BSTk8tN4.js");
  return { id: _d, diagram: t };
}, "loader"), vw = {
  id: _d,
  detector: Cw,
  loader: _w
}, ww = vw, vd = "kanban", kw = /* @__PURE__ */ p((t) => /^\s*kanban/.test(t), "detector"), Sw = /* @__PURE__ */ p(async () => {
  const { diagram: t } = await import("./kanban-definition-NDS4AKOZ-DgUd1kYV.js");
  return { id: vd, diagram: t };
}, "loader"), Tw = {
  id: vd,
  detector: kw,
  loader: Sw
}, Bw = Tw, wd = "sankey", Lw = /* @__PURE__ */ p((t) => /^\s*sankey-beta/.test(t), "detector"), Mw = /* @__PURE__ */ p(async () => {
  const { diagram: t } = await import("./sankeyDiagram-QLVOVGJD-DIMvDK-Y.js");
  return { id: wd, diagram: t };
}, "loader"), Aw = {
  id: wd,
  detector: Lw,
  loader: Mw
}, Fw = Aw, kd = "packet", $w = /* @__PURE__ */ p((t) => /^\s*packet-beta/.test(t), "detector"), Ew = /* @__PURE__ */ p(async () => {
  const { diagram: t } = await import("./diagram-VNBRO52H-C1iNhxqb.js");
  return { id: kd, diagram: t };
}, "loader"), Ow = {
  id: kd,
  detector: $w,
  loader: Ew
}, Sd = "radar", Dw = /* @__PURE__ */ p((t) => /^\s*radar-beta/.test(t), "detector"), Pw = /* @__PURE__ */ p(async () => {
  const { diagram: t } = await import("./diagram-SSKATNLV-DmPLR7Wd.js");
  return { id: Sd, diagram: t };
}, "loader"), Iw = {
  id: Sd,
  detector: Dw,
  loader: Pw
}, Td = "block", Rw = /* @__PURE__ */ p((t) => /^\s*block-beta/.test(t), "detector"), Nw = /* @__PURE__ */ p(async () => {
  const { diagram: t } = await import("./blockDiagram-JOT3LUYC-BkkVITg-.js");
  return { id: Td, diagram: t };
}, "loader"), qw = {
  id: Td,
  detector: Rw,
  loader: Nw
}, Ww = qw, Bd = "architecture", zw = /* @__PURE__ */ p((t) => /^\s*architecture/.test(t), "detector"), Hw = /* @__PURE__ */ p(async () => {
  const { diagram: t } = await import("./architectureDiagram-IEHRJDOE-wdgNpLrG.js");
  return { id: Bd, diagram: t };
}, "loader"), jw = {
  id: Bd,
  detector: zw,
  loader: Hw
}, Yw = jw, No = !1, _a = /* @__PURE__ */ p(() => {
  No || (No = !0, vi("error", uw, (t) => t.toLowerCase().trim() === "error"), vi(
    "---",
    // --- diagram type may appear if YAML front-matter is not parsed correctly
    {
      db: {
        clear: /* @__PURE__ */ p(() => {
        }, "clear")
      },
      styles: {},
      // should never be used
      renderer: {
        draw: /* @__PURE__ */ p(() => {
        }, "draw")
      },
      parser: {
        parse: /* @__PURE__ */ p(() => {
          throw new Error(
            "Diagrams beginning with --- are not valid. If you were trying to use a YAML front-matter, please ensure that you've correctly opened and closed the YAML front-matter with un-indented `---` blocks"
          );
        }, "parse")
      },
      init: /* @__PURE__ */ p(() => null, "init")
      // no op
    },
    (t) => t.toLowerCase().trimStart().startsWith("---")
  ), Vo(
    J_,
    Bw,
    Vv,
    Yv,
    uv,
    bv,
    vv,
    Sv,
    Iv,
    Wv,
    gw,
    ov,
    iv,
    ww,
    bw,
    gv,
    iw,
    Jv,
    ow,
    Mv,
    Fw,
    Ow,
    Ev,
    Ww,
    Yw,
    Iw
  ));
}, "addDiagrams"), Gw = /* @__PURE__ */ p(async () => {
  E.debug("Loading registered diagrams");
  const e = (await Promise.allSettled(
    Object.entries(Ue).map(async ([r, { detector: i, loader: a }]) => {
      if (a)
        try {
          qa(r);
        } catch {
          try {
            const { diagram: n, id: o } = await a();
            vi(o, n, i);
          } catch (n) {
            throw E.error(`Failed to load external diagram with key ${r}. Removing from detectors.`), delete Ue[r], n;
          }
        }
    })
  )).filter((r) => r.status === "rejected");
  if (e.length > 0) {
    E.error(`Failed to load ${e.length} external diagrams`);
    for (const r of e)
      E.error(r);
    throw new Error(`Failed to load ${e.length} external diagrams`);
  }
}, "loadRegisteredDiagrams"), Uw = "graphics-document document";
function Ld(t, e) {
  t.attr("role", Uw), e !== "" && t.attr("aria-roledescription", e);
}
p(Ld, "setA11yDiagramInfo");
function Md(t, e, r, i) {
  if (t.insert !== void 0) {
    if (r) {
      const a = `chart-desc-${i}`;
      t.attr("aria-describedby", a), t.insert("desc", ":first-child").attr("id", a).text(r);
    }
    if (e) {
      const a = `chart-title-${i}`;
      t.attr("aria-labelledby", a), t.insert("title", ":first-child").attr("id", a).text(e);
    }
  }
}
p(Md, "addSVGa11yTitleDescription");
var Ln = class Ad {
  constructor(e, r, i, a, n) {
    this.type = e, this.text = r, this.db = i, this.parser = a, this.renderer = n;
  }
  static {
    p(this, "Diagram");
  }
  static async fromText(e, r = {}) {
    const i = Lt(), a = Fn(e, i);
    e = K2(e) + `
`;
    try {
      qa(a);
    } catch {
      const c = rp(a);
      if (!c)
        throw new Xo(`Diagram ${a} not found.`);
      const { id: h, diagram: u } = await c();
      vi(h, u);
    }
    const { db: n, parser: o, renderer: s, init: l } = qa(a);
    return o.parser && (o.parser.yy = n), n.clear?.(), l?.(i), r.title && n.setDiagramTitle?.(r.title), await o.parse(e), new Ad(a, e, n, o, s);
  }
  async render(e, r) {
    await this.renderer.draw(this.text, e, r, this);
  }
  getParser() {
    return this.parser;
  }
  getType() {
    return this.type;
  }
}, qo = [], Xw = /* @__PURE__ */ p(() => {
  qo.forEach((t) => {
    t();
  }), qo = [];
}, "attachFunctions"), Vw = /* @__PURE__ */ p((t) => t.replace(/^\s*%%(?!{)[^\n]+\n?/gm, "").trimStart(), "cleanupComments");
function Fd(t) {
  const e = t.match(Uo);
  if (!e)
    return {
      text: t,
      metadata: {}
    };
  let r = e0(e[1], {
    // To support config, we need JSON schema.
    // https://www.yaml.org/spec/1.2/spec.html#id2803231
    schema: t0
  }) ?? {};
  r = typeof r == "object" && !Array.isArray(r) ? r : {};
  const i = {};
  return r.displayMode && (i.displayMode = r.displayMode.toString()), r.title && (i.title = r.title.toString()), r.config && (i.config = r.config), {
    text: t.slice(e[0].length),
    metadata: i
  };
}
p(Fd, "extractFrontMatter");
var Kw = /* @__PURE__ */ p((t) => t.replace(/\r\n?/g, `
`).replace(
  /<(\w+)([^>]*)>/g,
  (e, r, i) => "<" + r + i.replace(/="([^"]*)"/g, "='$1'") + ">"
), "cleanupText"), Zw = /* @__PURE__ */ p((t) => {
  const { text: e, metadata: r } = Fd(t), { displayMode: i, title: a, config: n = {} } = r;
  return i && (n.gantt || (n.gantt = {}), n.gantt.displayMode = i), { title: a, config: n, text: e };
}, "processFrontmatter"), Qw = /* @__PURE__ */ p((t) => {
  const e = Wt.detectInit(t) ?? {}, r = Wt.detectDirective(t, "wrap");
  return Array.isArray(r) ? e.wrap = r.some(({ type: i }) => i === "wrap") : r?.type === "wrap" && (e.wrap = !0), {
    text: I2(t),
    directive: e
  };
}, "processDirectives");
function Cs(t) {
  const e = Kw(t), r = Zw(e), i = Qw(r.text), a = ds(r.config, i.directive);
  return t = Vw(i.text), {
    code: t,
    title: r.title,
    config: a
  };
}
p(Cs, "preprocessDiagram");
function $d(t) {
  const e = new TextEncoder().encode(t), r = Array.from(e, (i) => String.fromCodePoint(i)).join("");
  return btoa(r);
}
p($d, "toBase64");
var Jw = 5e4, tk = "graph TB;a[Maximum text size in diagram exceeded];style a fill:#faa", ek = "sandbox", rk = "loose", ik = "http://www.w3.org/2000/svg", ak = "http://www.w3.org/1999/xlink", nk = "http://www.w3.org/1999/xhtml", sk = "100%", ok = "100%", lk = "border:0;margin:0;", ck = "margin:0", hk = "allow-top-navigation-by-user-activation allow-popups", uk = 'The "iframe" tag is not supported by your browser.', fk = ["foreignobject"], dk = ["dominant-baseline"];
function _s(t) {
  const e = Cs(t);
  return Ci(), xp(e.config ?? {}), e;
}
p(_s, "processAndSetConfigs");
async function Ed(t, e) {
  _a();
  try {
    const { code: r, config: i } = _s(t);
    return { diagramType: (await Dd(r)).type, config: i };
  } catch (r) {
    if (e?.suppressErrors)
      return !1;
    throw r;
  }
}
p(Ed, "parse");
var Wo = /* @__PURE__ */ p((t, e, r = []) => `
.${t} ${e} { ${r.join(" !important; ")} !important; }`, "cssImportantStyles"), pk = /* @__PURE__ */ p((t, e = /* @__PURE__ */ new Map()) => {
  let r = "";
  if (t.themeCSS !== void 0 && (r += `
${t.themeCSS}`), t.fontFamily !== void 0 && (r += `
:root { --mermaid-font-family: ${t.fontFamily}}`), t.altFontFamily !== void 0 && (r += `
:root { --mermaid-alt-font-family: ${t.altFontFamily}}`), e instanceof Map) {
    const o = t.htmlLabels ?? t.flowchart?.htmlLabels ? ["> *", "span"] : ["rect", "polygon", "ellipse", "circle", "path"];
    e.forEach((s) => {
      Ro(s.styles) || o.forEach((l) => {
        r += Wo(s.id, l, s.styles);
      }), Ro(s.textStyles) || (r += Wo(
        s.id,
        "tspan",
        (s?.textStyles || []).map((l) => l.replace("color", "fill"))
      ));
    });
  }
  return r;
}, "createCssStyles"), gk = /* @__PURE__ */ p((t, e, r, i) => {
  const a = pk(t, r), n = Ip(e, a, t.themeVariables);
  return wn(E_(`${i}{${n}}`), D_);
}, "createUserStyles"), mk = /* @__PURE__ */ p((t = "", e, r) => {
  let i = t;
  return !r && !e && (i = i.replace(
    /marker-end="url\([\d+./:=?A-Za-z-]*?#/g,
    'marker-end="url(#'
  )), i = Ie(i), i = i.replace(/<br>/g, "<br/>"), i;
}, "cleanUpSvgCode"), yk = /* @__PURE__ */ p((t = "", e) => {
  const r = e?.viewBox?.baseVal?.height ? e.viewBox.baseVal.height + "px" : ok, i = $d(`<body style="${ck}">${t}</body>`);
  return `<iframe style="width:${sk};height:${r};${lk}" src="data:text/html;charset=UTF-8;base64,${i}" sandbox="${hk}">
  ${uk}
</iframe>`;
}, "putIntoIFrame"), zo = /* @__PURE__ */ p((t, e, r, i, a) => {
  const n = t.append("div");
  n.attr("id", r), i && n.attr("style", i);
  const o = n.append("svg").attr("id", e).attr("width", "100%").attr("xmlns", ik);
  return a && o.attr("xmlns:xlink", a), o.append("g"), t;
}, "appendDivSvgG");
function Mn(t, e) {
  return t.append("iframe").attr("id", e).attr("style", "width: 100%; height: 100%;").attr("sandbox", "");
}
p(Mn, "sandboxedIframe");
var xk = /* @__PURE__ */ p((t, e, r, i) => {
  t.getElementById(e)?.remove(), t.getElementById(r)?.remove(), t.getElementById(i)?.remove();
}, "removeExistingElements"), bk = /* @__PURE__ */ p(async function(t, e, r) {
  _a();
  const i = _s(e);
  e = i.code;
  const a = Lt();
  E.debug(a), e.length > (a?.maxTextSize ?? Jw) && (e = tk);
  const n = "#" + t, o = "i" + t, s = "#" + o, l = "d" + t, c = "#" + l, h = /* @__PURE__ */ p(() => {
    const I = et(f ? s : c).node();
    I && "remove" in I && I.remove();
  }, "removeTempElements");
  let u = et("body");
  const f = a.securityLevel === ek, d = a.securityLevel === rk, g = a.fontFamily;
  if (r !== void 0) {
    if (r && (r.innerHTML = ""), f) {
      const R = Mn(et(r), o);
      u = et(R.nodes()[0].contentDocument.body), u.node().style.margin = 0;
    } else
      u = et(r);
    zo(u, t, l, `font-family: ${g}`, ak);
  } else {
    if (xk(document, t, l, o), f) {
      const R = Mn(et("body"), o);
      u = et(R.nodes()[0].contentDocument.body), u.node().style.margin = 0;
    } else
      u = et("body");
    zo(u, t, l);
  }
  let m, y;
  try {
    m = await Ln.fromText(e, { title: i.title });
  } catch (R) {
    if (a.suppressErrorRendering)
      throw h(), R;
    m = await Ln.fromText("error"), y = R;
  }
  const x = u.select(c).node(), b = m.type, C = x.firstChild, w = C.firstChild, v = m.renderer.getClasses?.(e, m), B = gk(a, b, v, n), L = document.createElement("style");
  L.innerHTML = B, C.insertBefore(L, w);
  try {
    await m.renderer.draw(e, t, Ao.version, m);
  } catch (R) {
    throw a.suppressErrorRendering ? h() : cw.draw(e, t, Ao.version), R;
  }
  const S = u.select(`${c} svg`), D = m.db.getAccTitle?.(), O = m.db.getAccDescription?.();
  Pd(b, S, D, O), u.select(`[id="${t}"]`).selectAll("foreignobject > *").attr("xmlns", nk);
  let A = u.select(c).node().innerHTML;
  if (E.debug("config.arrowMarkerAbsolute", a.arrowMarkerAbsolute), A = mk(A, f, ft(a.arrowMarkerAbsolute)), f) {
    const R = u.select(c + " svg").node();
    A = yk(A, R);
  } else d || (A = Ge.sanitize(A, {
    ADD_TAGS: fk,
    ADD_ATTR: dk,
    HTML_INTEGRATION_POINTS: { foreignobject: !0 }
  }));
  if (Xw(), y)
    throw y;
  return h(), {
    diagramType: b,
    svg: A,
    bindFunctions: m.db.bindFunctions
  };
}, "render");
function Od(t = {}) {
  const e = gt({}, t);
  e?.fontFamily && !e.themeVariables?.fontFamily && (e.themeVariables || (e.themeVariables = {}), e.themeVariables.fontFamily = e.fontFamily), mp(e), e?.theme && e.theme in Qt ? e.themeVariables = Qt[e.theme].getThemeVariables(
    e.themeVariables
  ) : e && (e.themeVariables = Qt.default.getThemeVariables(e.themeVariables));
  const r = typeof e == "object" ? gp(e) : el();
  An(r.logLevel), _a();
}
p(Od, "initialize");
var Dd = /* @__PURE__ */ p((t, e = {}) => {
  const { code: r } = Cs(t);
  return Ln.fromText(r, e);
}, "getDiagramFromText");
function Pd(t, e, r, i) {
  Ld(e, t), Md(e, r, i, e.attr("id"));
}
p(Pd, "addA11yInfo");
var Ee = Object.freeze({
  render: bk,
  parse: Ed,
  getDiagramFromText: Dd,
  initialize: Od,
  getConfig: Lt,
  setConfig: rl,
  getSiteConfig: el,
  updateSiteConfig: yp,
  reset: /* @__PURE__ */ p(() => {
    Ci();
  }, "reset"),
  globalReset: /* @__PURE__ */ p(() => {
    Ci(Xe);
  }, "globalReset"),
  defaultConfig: Xe
});
An(Lt().logLevel);
Ci(Lt());
var Ck = /* @__PURE__ */ p((t, e, r) => {
  E.warn(t), fs(t) ? (r && r(t.str, t.hash), e.push({ ...t, message: t.str, error: t })) : (r && r(t), t instanceof Error && e.push({
    str: t.message,
    message: t.message,
    hash: t.name,
    error: t
  }));
}, "handleError"), Id = /* @__PURE__ */ p(async function(t = {
  querySelector: ".mermaid"
}) {
  try {
    await _k(t);
  } catch (e) {
    if (fs(e) && E.error(e.str), re.parseError && re.parseError(e), !t.suppressErrors)
      throw E.error("Use the suppressErrors option to suppress these errors"), e;
  }
}, "run"), _k = /* @__PURE__ */ p(async function({ postRenderCallback: t, querySelector: e, nodes: r } = {
  querySelector: ".mermaid"
}) {
  const i = Ee.getConfig();
  E.debug(`${t ? "" : "No "}Callback function found`);
  let a;
  if (r)
    a = r;
  else if (e)
    a = document.querySelectorAll(e);
  else
    throw new Error("Nodes and querySelector are both undefined");
  E.debug(`Found ${a.length} diagrams`), i?.startOnLoad !== void 0 && (E.debug("Start On Load: " + i?.startOnLoad), Ee.updateSiteConfig({ startOnLoad: i?.startOnLoad }));
  const n = new Wt.InitIDGenerator(i.deterministicIds, i.deterministicIDSeed);
  let o;
  const s = [];
  for (const l of Array.from(a)) {
    if (E.info("Rendering diagram: " + l.id), l.getAttribute("data-processed"))
      continue;
    l.setAttribute("data-processed", "true");
    const c = `mermaid-${n.next()}`;
    o = l.innerHTML, o = hu(Wt.entityDecode(o)).trim().replace(/<br\s*\/?>/gi, "<br/>");
    const h = Wt.detectInit(o);
    h && E.debug("Detected early reinit: ", h);
    try {
      const { svg: u, bindFunctions: f } = await Wd(c, o, l);
      l.innerHTML = u, t && await t(c), f && f(l);
    } catch (u) {
      Ck(u, s, re.parseError);
    }
  }
  if (s.length > 0)
    throw s[0];
}, "runThrowsErrors"), Rd = /* @__PURE__ */ p(function(t) {
  Ee.initialize(t);
}, "initialize"), vk = /* @__PURE__ */ p(async function(t, e, r) {
  E.warn("mermaid.init is deprecated. Please use run instead."), t && Rd(t);
  const i = { postRenderCallback: r, querySelector: ".mermaid" };
  typeof e == "string" ? i.querySelector = e : e && (e instanceof HTMLElement ? i.nodes = [e] : i.nodes = e), await Id(i);
}, "init"), wk = /* @__PURE__ */ p(async (t, {
  lazyLoad: e = !0
} = {}) => {
  _a(), Vo(...t), e === !1 && await Gw();
}, "registerExternalDiagrams"), Nd = /* @__PURE__ */ p(function() {
  if (re.startOnLoad) {
    const { startOnLoad: t } = Ee.getConfig();
    t && re.run().catch((e) => E.error("Mermaid failed to initialize", e));
  }
}, "contentLoaded");
typeof document < "u" && window.addEventListener("load", Nd, !1);
var kk = /* @__PURE__ */ p(function(t) {
  re.parseError = t;
}, "setParseErrorHandler"), Ki = [], Pa = !1, qd = /* @__PURE__ */ p(async () => {
  if (!Pa) {
    for (Pa = !0; Ki.length > 0; ) {
      const t = Ki.shift();
      if (t)
        try {
          await t();
        } catch (e) {
          E.error("Error executing queue", e);
        }
    }
    Pa = !1;
  }
}, "executeQueue"), Sk = /* @__PURE__ */ p(async (t, e) => new Promise((r, i) => {
  const a = /* @__PURE__ */ p(() => new Promise((n, o) => {
    Ee.parse(t, e).then(
      (s) => {
        n(s), r(s);
      },
      (s) => {
        E.error("Error parsing", s), re.parseError?.(s), o(s), i(s);
      }
    );
  }), "performCall");
  Ki.push(a), qd().catch(i);
}), "parse"), Wd = /* @__PURE__ */ p((t, e, r) => new Promise((i, a) => {
  const n = /* @__PURE__ */ p(() => new Promise((o, s) => {
    Ee.render(t, e, r).then(
      (l) => {
        o(l), i(l);
      },
      (l) => {
        E.error("Error parsing", l), re.parseError?.(l), s(l), a(l);
      }
    );
  }), "performCall");
  Ki.push(n), qd().catch(a);
}), "render"), re = {
  startOnLoad: !0,
  mermaidAPI: Ee,
  parse: Sk,
  render: Wd,
  init: vk,
  run: Id,
  registerExternalDiagrams: wk,
  registerLayoutLoaders: Vf,
  initialize: Rd,
  parseError: void 0,
  contentLoaded: Nd,
  setParseErrorHandler: kk,
  detectType: Fn,
  registerIconPacks: k0
}, Tk = re;
/*! Check if previously processed */
/*!
 * Wait for document loaded before starting the execution
 */
const Kk = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  default: Tk
}, Symbol.toStringTag, { value: "Module" }));
export {
  Gx as $,
  kr as A,
  tp as B,
  Gp as C,
  ds as D,
  Jo as E,
  Lt as F,
  z2 as G,
  x_ as H,
  Ao as I,
  t0 as J,
  lp as K,
  Ke as L,
  Lk as M,
  pa as N,
  $n as O,
  Ss as P,
  Kx as Q,
  pi as R,
  W2 as S,
  zr as T,
  Op as U,
  Wr as V,
  W,
  X,
  cl as Y,
  E2 as Z,
  p as _,
  qp as a,
  as as a$,
  Jn as a0,
  Ok as a1,
  Ik as a2,
  Re as a3,
  Qs as a4,
  Zs as a5,
  Nk as a6,
  Rk as a7,
  Pk as a8,
  $k as a9,
  Ux as aA,
  da as aB,
  Hi as aC,
  eu as aD,
  ia as aE,
  k0 as aF,
  w0 as aG,
  o2 as aH,
  Jh as aI,
  Gh as aJ,
  u1 as aK,
  qi as aL,
  f1 as aM,
  Ur as aN,
  ve as aO,
  r2 as aP,
  po as aQ,
  Oe as aR,
  d1 as aS,
  ss as aT,
  h1 as aU,
  m1 as aV,
  nr as aW,
  s2 as aX,
  M2 as aY,
  _1 as aZ,
  v2 as a_,
  Ek as aa,
  Dk as ab,
  Wk as ac,
  qk as ad,
  kC as ae,
  Uf as af,
  Gk as ag,
  r0 as ah,
  ft as ai,
  me as aj,
  Yn as ak,
  Cu as al,
  Ie as am,
  ou as an,
  Z as ao,
  Ht as ap,
  g_ as aq,
  Yk as ar,
  Uk as as,
  Hk as at,
  Y as au,
  jk as av,
  ZC as aw,
  UC as ax,
  GC as ay,
  Z2 as az,
  Np as b,
  Ro as b0,
  Bt as b1,
  by as b2,
  Xn as b3,
  sh as b4,
  Yr as b5,
  ch as b6,
  Fk as b7,
  Gd as b8,
  Vn as b9,
  le as ba,
  Dr as bb,
  Ys as bc,
  Ty as bd,
  L2 as be,
  _2 as bf,
  A2 as bg,
  ca as bh,
  l1 as bi,
  ns as bj,
  Qh as bk,
  $2 as bl,
  ar as bm,
  d2 as bn,
  N_ as bo,
  Gr as bp,
  zi as bq,
  ge as br,
  lo as bs,
  os as bt,
  Xh as bu,
  Tn as bv,
  Kk as bw,
  it as c,
  et as d,
  ll as e,
  gt as f,
  zp as g,
  ee as h,
  Me as i,
  L0 as j,
  ir as k,
  E as l,
  cu as m,
  Mk as n,
  Vk as o,
  Hp as p,
  jp as q,
  Xk as r,
  Wp as s,
  e0 as t,
  Wt as u,
  HC as v,
  Y2 as w,
  zk as x,
  Rp as y,
  Ak as z
};
//# sourceMappingURL=mermaid.core-DGw8sRkf.js.map
