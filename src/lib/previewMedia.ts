/**
 * Helpers for controlling media playback inside sandboxed preview iframes.
 * Prevents unwanted audio/video autoplay on login and enables Play/Pause/Stop.
 */

export type PreviewPlaybackState = 'stopped' | 'playing' | 'paused';

export const PREVIEW_MEDIA_CONTROLLER_SCRIPT = `<style data-nexnote-media-style="1">
html.__nexnote-paused *, html.__nexnote-paused *::before, html.__nexnote-paused *::after {
  animation-play-state: paused !important;
  transition: none !important;
}
</style>
<script data-nexnote-media-ctrl="1">
(function(){
  if (window.__nexnoteMediaCtrl) return;
  window.__nexnoteMediaCtrl = true;
  var audioCtxs = [];
  var pausedMedia = new WeakSet();
  var OrigAC = window.AudioContext || window.webkitAudioContext;
  if (OrigAC) {
    var WrappedAC = function() {
      var ctx = new (Function.prototype.bind.apply(OrigAC, [null].concat(Array.prototype.slice.call(arguments))))();
      audioCtxs.push(ctx);
      return ctx;
    };
    WrappedAC.prototype = OrigAC.prototype;
    if (window.AudioContext) window.AudioContext = WrappedAC;
    if (window.webkitAudioContext) window.webkitAudioContext = WrappedAC;
  }

  function pauseAll() {
    document.documentElement.classList.add('__nexnote-paused');
    document.querySelectorAll('video, audio').forEach(function(el) {
      if (!el.paused) pausedMedia.add(el);
      try { el.pause(); } catch (e) {}
    });
    audioCtxs.forEach(function(ctx) {
      try { if (ctx.state === 'running') ctx.suspend(); } catch (e) {}
    });
  }

  function playAll() {
    document.documentElement.classList.remove('__nexnote-paused');
    audioCtxs.forEach(function(ctx) {
      try { if (ctx.state === 'suspended') ctx.resume(); } catch (e) {}
    });
    document.querySelectorAll('video, audio').forEach(function(el) {
      if (pausedMedia.has(el) || el.autoplay) {
        pausedMedia.delete(el);
        try {
          var p = el.play();
          if (p && typeof p.catch === 'function') p.catch(function(){});
        } catch (e) {}
      }
    });
  }

  function stopAll() {
    document.documentElement.classList.add('__nexnote-paused');
    document.querySelectorAll('video, audio').forEach(function(el) {
      pausedMedia.delete(el);
      try { el.pause(); el.currentTime = 0; } catch (e) {}
    });
    audioCtxs.forEach(function(ctx) {
      try { if (ctx.state === 'running') ctx.suspend(); } catch (e) {}
    });
  }

  window.addEventListener('message', function(ev) {
    if (!ev.data || ev.data.type !== 'nexnote-preview-control') return;
    if (ev.data.action === 'pause') pauseAll();
    else if (ev.data.action === 'play') playAll();
    else if (ev.data.action === 'stop') stopAll();
  }, true);
})();
<\/script>`;

export const SILENT_THUMBNAIL_GUARD_SCRIPT = `<script data-nexnote-silent="1">
(function(){
  if (window.__nexnoteSilent) return;
  window.__nexnoteSilent = true;
  if (typeof HTMLMediaElement !== 'undefined') {
    HTMLMediaElement.prototype.play = function() {
      try { this.muted = true; this.pause(); } catch (e) {}
      return Promise.resolve();
    };
  }
  var NoopCtx = function() {
    return {
      state: 'suspended',
      destination: {},
      suspend: function() { return Promise.resolve(); },
      resume: function() { return Promise.resolve(); },
      close: function() { return Promise.resolve(); },
      createGain: function() { return { gain: { value: 0 }, connect: function(){} }; },
      createOscillator: function() { return { connect: function(){}, start: function(){}, stop: function(){} }; }
    };
  };
  if (window.AudioContext) window.AudioContext = NoopCtx;
  if (window.webkitAudioContext) window.webkitAudioContext = NoopCtx;
  window.Audio = function() {
    return { play: function() { return Promise.resolve(); }, pause: function() {}, muted: true };
  };
  function silenceMedia(root) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll('video, audio').forEach(function(el) {
      el.muted = true;
      el.autoplay = false;
      try { el.pause(); } catch (e) {}
    });
  }
  var obs = new MutationObserver(function(mutations) {
    for (var i = 0; i < mutations.length; i++) {
      var nodes = mutations[i].addedNodes;
      for (var j = 0; j < nodes.length; j++) {
        var n = nodes[j];
        if (n.nodeType !== 1) continue;
        if (n.tagName === 'VIDEO' || n.tagName === 'AUDIO') {
          n.muted = true; n.autoplay = false;
          try { n.pause(); } catch (e) {}
        } else {
          silenceMedia(n);
        }
      }
    }
  });
  obs.observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', function() { silenceMedia(document); });
})();
<\/script>`;

export function injectPreviewHelper(docHtml: string, helper: string): string {
  if (!docHtml) return '';
  const headMatch = /<head(\s[^>]*)?>/i.exec(docHtml);
  if (headMatch) {
    const idx = headMatch.index + headMatch[0].length;
    return docHtml.slice(0, idx) + helper + docHtml.slice(idx);
  }
  const htmlMatch = /<html(\s[^>]*)?>/i.exec(docHtml);
  if (htmlMatch) {
    const idx = htmlMatch.index + htmlMatch[0].length;
    return docHtml.slice(0, idx) + `<head>${helper}</head>` + docHtml.slice(idx);
  }
  return `<!DOCTYPE html><html><head>${helper}</head><body>${docHtml}</body></html>`;
}

export function buildSilentThumbnailDoc(html = '', css = '', js = ''): string {
  const raw = (html.includes('<html') || html.includes('<!DOCTYPE')) && !css && !js
    ? html
    : `<!DOCTYPE html><html><head><base target="_self"><style>html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;}${css || ''}</style></head><body>${html || ''}<script>${js || ''}<\/script></body></html>`;
  return injectPreviewHelper(raw, SILENT_THUMBNAIL_GUARD_SCRIPT);
}
