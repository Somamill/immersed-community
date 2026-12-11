/* Dictionary-confirmed lexical joins, independent of any particular word. */
(function(root){
  function groupKey(group){return JSON.stringify(group.map(c=>[c.start,c.end,c.text]));}
  function key(a,b){return groupKey([a,b]);}
  function candidateGroup(group){
    if(group.length<2||group.length>4||group.some(c=>!c||c.sentenceStart!==undefined||c.screenVerified))return false;
    if(group.reduce((n,c)=>n+(c.readingParts||1),0)>4||group.at(-1).end-group[0].start>12||group.map(c=>c.text).join('').length>80)return false;
    return group.every((b,i)=>!i||(!group[i-1].hardEnd&&b.start>=group[i-1].end-.02&&b.start-group[i-1].end<=.12&&/[ぁ-ヿ㐀-鿿々]$/.test(group[i-1].text)&&/^[ぁ-ヿ㐀-鿿々]/.test(b.text)));
  }
  function candidate(a,b){return candidateGroup([a,b]);}
  function pass(cues, joins, starts) {
    let result;
    for (let i = 0; i < cues.length; i++) {
      let match;
      if (starts.has(cues[i].start)) {
        for (let size = Math.min(4, cues.length - i); size >= 2; size--) {
          const group = cues.slice(i, i + size);
          if (candidateGroup(group) && joins.get(groupKey(group)) === true) {
            match = group;
            break;
          }
        }
      }
      if (!match) {
        result?.push(cues[i]);
        continue;
      }
      result ??= cues.slice(0, i);
      const last = match.at(-1);
      result.push({
        ...match[0], end: last.end, text: match.map(c => c.text).join(''),
        readingParts: match.reduce((count, c) => count + (c.readingParts || 1), 0),
        ...(match.some(c => c.uncertain) ? {uncertain: true} : {}),
        ...(last.hardEnd ? {hardEnd: true} : {})
      });
      i += match.length - 1;
    }
    return result || cues;
  }
  function apply(cues, joins) {
    if (!joins.size) return cues;
    // Only cues at the start of a confirmed group need candidate slices.
    const starts = new Set();
    for (const [key, confirmed] of joins) {
      if (confirmed !== true) continue;
      try {
        const start = JSON.parse(key)?.[0]?.[0];
        if (Number.isFinite(start)) starts.add(start);
      } catch { /* An unrecognized key cannot match a cue group. */ }
    }
    if (!starts.size) return cues;
    for (let i = 0; i < 3; i++) {
      const next = pass(cues, joins, starts);
      if (next === cues) break;
      cues = next;
    }
    return cues;
  }
  const api={key,groupKey,candidate,candidateGroup,apply};if(typeof module==='object')module.exports=api;else root.ImmersedReadingCues=api;
})(typeof globalThis!=='undefined'?globalThis:this);
