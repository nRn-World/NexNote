/**
 * Helpers for controlling media playback inside sandboxed preview iframes.
 * Prevents unwanted audio/video autoplay on login and enables Play/Pause/Stop.
 */

import { buildPreviewSrcDoc } from './utils';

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
  function makeNoopProxy() {
    var fn = function() { return makeNoopProxy(); };
    if (typeof Proxy === 'undefined') return fn;
    return new Proxy(fn, {
      get: function(_t, prop) {
        if (prop === 'then') return undefined;
        if (prop === 'state') return 'suspended';
        if (prop === 'currentTime' || prop === 'sampleRate' || prop === 'value') return 0;
        if (prop === 'suspend' || prop === 'resume' || prop === 'close') return function() { return Promise.resolve(); };
        return makeNoopProxy();
      },
      set: function() { return true; }
    });
  }
  var OrigAC = window.AudioContext || window.webkitAudioContext;
  if (OrigAC) {
    var SilentAC = function() {
      try {
        var ctx = new (Function.prototype.bind.apply(OrigAC, [null].concat(Array.prototype.slice.call(arguments))))();
        try { ctx.suspend(); } catch (e) {}
        try {
          Object.defineProperty(ctx, 'resume', { configurable: true, value: function() { return Promise.resolve(); } });
        } catch (e) {
          try { ctx.resume = function() { return Promise.resolve(); }; } catch (e2) {}
        }
        return ctx;
      } catch (e) {
        return makeNoopProxy();
      }
    };
    SilentAC.prototype = OrigAC.prototype;
    if (window.AudioContext) window.AudioContext = SilentAC;
    if (window.webkitAudioContext) window.webkitAudioContext = SilentAC;
  }
  var OrigAudio = window.Audio;
  if (OrigAudio) {
    var SilentAudio = function() {
      try {
        var el = new (Function.prototype.bind.apply(OrigAudio, [null].concat(Array.prototype.slice.call(arguments))))();
        el.muted = true;
        el.autoplay = false;
        try { el.pause(); } catch (e) {}
        return el;
      } catch (e) {
        return { play: function() { return Promise.resolve(); }, pause: function() {}, muted: true };
      }
    };
    SilentAudio.prototype = OrigAudio.prototype;
    window.Audio = SilentAudio;
  }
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
  const stopIdx = docHtml.search(/<(body|script)(\s[^>]*)?>/i);
  const headMatch = /<head(\s[^>]*)?>/i.exec(docHtml);
  if (headMatch && (stopIdx === -1 || headMatch.index < stopIdx)) {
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
  return injectPreviewHelper(buildPreviewSrcDoc(html, css, js, false), SILENT_THUMBNAIL_GUARD_SCRIPT);
}
