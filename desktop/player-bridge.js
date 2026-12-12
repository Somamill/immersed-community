/* The YouTube iframe handles its own keys before the study document can see
   them. Route its seek controls to the same subtitle navigation as the reader. */
(() => {
  if (!['www.youtube.com','www.youtube-nocookie.com'].includes(location.hostname) || !location.pathname.startsWith('/embed/')) return;
  const bridge = window.webkit?.messageHandlers?.immersedPlayer;
  const post = payload => bridge?.postMessage(payload);
  let studyFullscreen = false, lookupActive = false;
  const originalDisplay = new Map();
  function updateCaptions() {
    if (!studyFullscreen) {
      for (const [container, [display, priority]] of originalDisplay) {
        container.style.setProperty('display', display, priority);
      }
      originalDisplay.clear();
      return;
    }
    for (const container of originalDisplay.keys()) if (!container.isConnected) originalDisplay.delete(container);
    for (const container of document.querySelectorAll('.ytp-caption-window-container')) {
      if (!originalDisplay.has(container)) {
        originalDisplay.set(container, [container.style.display, container.style.getPropertyPriority('display')]);
      }
      container.style.setProperty('display', 'none', 'important');
    }
  }
  window.addEventListener('message', event => {
    if (event.source !== window.parent || !/^http:\/\/127\.0\.0\.1:\d+$/.test(event.origin) ||
        event.data?.type !== 'immersed-study-fullscreen' || typeof event.data.active !== 'boolean') return;
    lookupActive = event.data.lookupActive === true;
    if (studyFullscreen !== event.data.active) {
      studyFullscreen = event.data.active;
      updateCaptions();
    }
  });
  document.addEventListener('keydown', event => {
    if(event.ctrlKey||event.altKey||event.metaKey||event.target.closest?.('input,textarea,select,[contenteditable="true"]'))return;
    if (!bridge || event.isComposing) return;
    if (lookupActive && /^[1-4]$/.test(event.key)) {
      event.preventDefault(); event.stopImmediatePropagation();
      if (!event.repeat) post({wordStatus: event.key});
      return;
    }
    if (event.key.toLowerCase() === 'f' || (event.key === 'Escape' && studyFullscreen)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) post({exitFullscreen: event.key === 'Escape'});
      return;
    }
    const direction = ['ArrowLeft','j','J'].includes(event.key) ? -1 : ['ArrowRight','l','L'].includes(event.key) ? 1 : 0;
    if(!direction)return;
    event.preventDefault();event.stopImmediatePropagation();post({direction});
  },true);
  document.addEventListener('dblclick', event => {
    const target = event.target;
    if (!bridge || event.button !== 0 ||
        !target.closest?.('.html5-video-player, video, .html5-video-container, .ytp-cued-thumbnail-overlay') ||
        target.closest('.ytp-chrome-top, .ytp-chrome-bottom, .ytp-popup, .ytp-ce-element, a, input') ||
        (target.closest('button, [role="button"]') && !target.closest('.ytp-large-play-button'))) return;
    event.preventDefault(); event.stopImmediatePropagation(); post({exitFullscreen:false});
  },true);
  const labelButtons = () => {
    for(const button of document.querySelectorAll('button[aria-label]')) {
      if(button.dataset.immersedJump)continue;
      const label=button.getAttribute('aria-label')||'';
      const direction=/^(?:Rewind\b|巻き戻し)|\d+\s*秒.*戻/u.test(label)?-1:/^(?:Fast forward\b|早送り)|\d+\s*秒.*進/u.test(label)?1:0;
      if(!direction)continue;
      button.dataset.immersedJump=String(direction);
      button.setAttribute('aria-label',direction<0?'Previous subtitle':'Next subtitle');
      button.title=direction<0?'Previous subtitle':'Next subtitle';
    }
  };
  document.addEventListener('click', event => {
    const button=event.target.closest?.('[data-immersed-jump]');
    if(!button)return;
    event.preventDefault();event.stopImmediatePropagation();post({direction: Number(button.dataset.immersedJump)});
  },true);
  new MutationObserver(() => { labelButtons(); if (studyFullscreen) updateCaptions(); }).observe(document,{childList:true,subtree:true});
  labelButtons();
})();
