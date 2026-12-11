(function (root) {
  "use strict";
  const timelines = new WeakMap();
  function timeline(cues) {
    const cached = timelines.get(cues);
    if (cached?.length === cues.length) return cached;
    const lastEnd = new Float64Array(cues.length);
    let sorted = true, end = -Infinity;
    for (let index = 0; index < cues.length; index++) {
      const cue = cues[index];
      sorted &&= Number.isFinite(cue.start) && (!index || cues[index - 1].start <= cue.start);
      if (cue.end > end) end = cue.end;
      lastEnd[index] = end;
    }
    const result = { length: cues.length, sorted, lastEnd };
    timelines.set(cues, result);
    return result;
  }
  function lastStartingIndex(cues, time, index = timeline(cues)) {
    if (!index.sorted) return cues.findLastIndex(cue => cue.start <= time);
    let low = 0, high = cues.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (cues[middle].start <= time) low = middle + 1;
      else high = middle;
    }
    return low - 1;
  }
  function activeIndex(cues, time, index = timeline(cues)) {
    if (!Number.isFinite(time)) return -1;
    if (!index.sorted) return cues.findLastIndex(cue => cue.start <= time && time < cue.end);
    for (let i = lastStartingIndex(cues, time, index); i >= 0 && time < index.lastEnd[i]; i--)
      if (time < cues[i].end) return i;
    return -1;
  }
  function createBoundary() {
    let previous = null, armed = null, completed = null;
    const key = cue => JSON.stringify([cue.start, cue.end, cue.text]);
    function reset() { previous = armed = completed = null; }
    function update({ time, playing, enabled, cues, rate = 1 }) {
      if (!enabled || !Number.isFinite(time)) { reset(); return null; }
      if (!playing) { previous = null; armed = null; return null; }
      const jump = previous !== null && (time < previous - .05 || time - previous > Math.max(1, rate * .75));
      if (jump) reset();
      const ended = armed && previous !== null && previous < armed.end && time >= armed.end;
      previous = time;
      if (ended) {
        const cue = armed; completed = key(cue); armed = null;
        return cue;
      }
      let cue = armed && armed.start <= time && time < armed.end ? armed : cues[activeIndex(cues, time)];
      if (cue && (!Number.isFinite(cue.start) || !Number.isFinite(cue.end)))
        cue = cues.findLast(c => Number.isFinite(c.start) && Number.isFinite(c.end) && c.start <= time && time < c.end);
      armed = cue && key(cue) !== completed ? cue : null;
      return null;
    }
    return { update, reset };
  }
  // Keep a line readable briefly after its timed end, but never show it over
  // the next line or across an explicit clear in the source caption track.
  function readableIndex(cues, time, rate = 1, source) {
    if (!Number.isFinite(time)) return -1;
    const index = timeline(cues);
    if (!index.sorted) {
      const active = cues.findLastIndex((cue, i) => cue.start <= time && time < cue.end && (!cues[i + 1] || cues[i + 1].start > time));
      if (active >= 0) return active;
    }
    const previous = lastStartingIndex(cues, time, index);
    if (previous < 0) return -1;
    const cue = cues[previous], next = cues[previous + 1];
    if (index.sorted && time < cue.end) return previous;
    const speed = Math.max(.5, Number(rate) || 1);
    const normalGrace = Math.min(2.4, 1.6 * speed);
    // Some YouTube automatic tracks pack many words into a short cue. Allow
    // extra reading time without affecting seek or pause timestamps.
    const readingTime = source === 'youtube-asr' && cue.text.length > 24 ? cue.text.length / 12 * speed : 0;
    const grace = Math.max(normalGrace, Math.min(6, readingTime - (cue.end - cue.start)));
    return !cue.hardEnd && time >= cue.end && time < Math.min(cue.end + grace, next?.start ?? Infinity) ? previous : -1;
  }
  const api = { createBoundary, activeIndex, readableIndex };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ImmersedSubtitlePlayback = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
