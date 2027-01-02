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
    const result = { length: cues.length, sorted, lastEnd, overlapping: null };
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
    const last = lastStartingIndex(cues, time, index);
    if (last < 0 || time >= index.lastEnd[last]) return -1;
    // Most playback or short overlaps use the original inexpensive path.
    if (time < cues[last].end) return last;
    let prior = last - 1;
    if (!index.overlapping) {
      const limit = Math.max(0, last - 16);
      for (; prior >= limit && time < index.lastEnd[prior]; prior--)
        if (time < cues[prior].end) return prior;
      if (prior < 0 || time >= index.lastEnd[prior]) return -1;
      index.overlapping = buildOverlapIndex(cues);
    }
    const overlap = index.overlapping;
    return rightmostCovering(overlap, time, prior, 1, 0, overlap.leaves);
  }
  function buildOverlapIndex(cues) {
    // Lazily retain maximum end times for ranges of cue indices only when
    // a long overlap defeats the bounded backward scan.
    let leaves = 1;
    while (leaves < cues.length) leaves *= 2;
    const maxEnd = new Float64Array(leaves * 2).fill(-Infinity);
    for (let index = 0; index < cues.length; index++) {
      const end = Number(cues[index].end);
      if (!Number.isNaN(end)) maxEnd[leaves + index] = end;
    }
    for (let node = leaves - 1; node > 0; node--)
      maxEnd[node] = Math.max(maxEnd[node * 2], maxEnd[node * 2 + 1]);
    return { maxEnd, leaves };
  }
  function rightmostCovering(index, time, last, node, left, right) {
    if (left > last || index.maxEnd[node] <= time) return -1;
    if (right - left === 1) return left;
    const middle = (left + right) >>> 1;
    const later = rightmostCovering(index, time, last, node * 2 + 1, middle, right);
    return later >= 0 ? later : rightmostCovering(index, time, last, node * 2, left, middle);
  }
  // A live source can close or extend its current cue without adding a row.
  // Invalidate in this same operation so future seeks never use stale ends.
  function updateCueEnd(cues, cue, end) {
    if (cue.end === end) return;
    cue.end = end;
    timelines.delete(cues);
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
  const api = { createBoundary, activeIndex, readableIndex, updateCueEnd };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ImmersedSubtitlePlayback = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
