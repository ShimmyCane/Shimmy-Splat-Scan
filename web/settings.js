// Shimmy Splat Scan: settings (units and walk eye height), kept in this browser's localStorage.
// The helpers are plain functions, so tests/settings.test.cjs can run them in Node.
// Units: feet and inches is the default (US). Metres are kept for the data, and shown beside it.
(() => {
  'use strict';
  const M = (window.MakeScan = window.MakeScan || {});
  const KEY = 'makescan.settings.v1';
  const M_PER_IN = 0.0254;
  const DEFAULTS = { units: 'imperial', eyeHeightIn: 63 };   // 63 in = 5 ft 3 in, about 1.6 m

  function sanitize(s) {
    const eye = Number(s && s.eyeHeightIn);
    return {
      units: s && s.units === 'metric' ? 'metric' : 'imperial',
      eyeHeightIn: Number.isFinite(eye) ? Math.min(90, Math.max(36, Math.round(eye))) : DEFAULTS.eyeHeightIn,
    };
  }

  function read() {
    try {
      return sanitize(JSON.parse(localStorage.getItem(KEY) || '{}'));
    } catch (e) {
      return sanitize({});
    }
  }

  let current = read();
  const listeners = [];

  function get() {
    return { ...current };
  }

  function set(patch) {
    current = sanitize({ ...current, ...patch });
    try {
      localStorage.setItem(KEY, JSON.stringify(current));
    } catch (e) {
      // Storage can be blocked. The setting then lasts for this page only.
    }
    for (const fn of listeners) fn(get());
  }

  // Whole inches: "3 ft 2 in", or "4 in" under a foot.
  function feetInches(m) {
    const totalIn = Math.round(Math.abs(m) / M_PER_IN);
    const sign = m < 0 ? '-' : '';
    const feet = Math.floor(totalIn / 12);
    const inches = totalIn % 12;
    return feet ? `${sign}${feet} ft ${inches} in` : `${sign}${inches} in`;
  }

  // A length in the chosen units. Imperial: "3 ft 2 in (0.97 m)". Metric: "0.97 m".
  function length(m) {
    if (current.units === 'metric') return `${m.toFixed(2)} m`;
    return `${feetInches(m)} (${m.toFixed(2)} m)`;
  }

  function eyeHeightM() {
    return current.eyeHeightIn * M_PER_IN;
  }

  M.settings = {
    DEFAULTS, KEY, get, set, sanitize, feetInches, length, eyeHeightM,
    onChange(fn) { listeners.push(fn); },
  };
})();
