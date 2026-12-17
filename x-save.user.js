// ==UserScript==
// @name         X 꾹 눌러 저장
// @namespace    https://petter350329-creator.github.io/x-video-kr/
// @version      1.0.0
// @description  X를 평소처럼 보다가 영상을 꾹 누르면 바로 저장해요.
// @match        https://x.com/*
// @match        https://twitter.com/*
// @match        https://mobile.x.com/*
// @match        https://mobile.twitter.com/*
// @run-at       document-start
// @inject-into  page
// @grant        none
// @sandbox      raw
// @downloadURL  https://petter350329-creator.github.io/x-video-kr/x-save.user.js
// @updateURL    https://petter350329-creator.github.io/x-video-kr/x-save.user.js
// ==/UserScript==

(function () {
  "use strict";
  var W = window;
  if (W.__xSave) return;

  var HOLD_MS = 500, MOVE_TOL = 12;
  var HELPER = "https://petter350329-creator.github.io/x-video-kr/?url=";
  var byMedia = {};   // media id -> { tweetId, handle, kind, variants: [{url, bitrate}] }
  var api = W.__xSave = { media: byMedia, version: "1.0.0" };

  // ---------- 1. remember every video X itself loads into the feed ----------
  function recordMedia(m) {
    if (!m || !m.id_str || !m.video_info || !m.video_info.variants) return;
    var variants = m.video_info.variants.filter(function (v) {
      return v && v.url && (v.content_type === "video/mp4" || /\.mp4(\?|$)/.test(v.url));
    }).map(function (v) { return { url: v.url, bitrate: v.bitrate || 0 }; });
    if (!variants.length) return;
    variants.sort(function (a, b) { return b.bitrate - a.bitrate; });
    var tweetId = null, handle = "";
    var mm = String(m.expanded_url || "").match(/\/([A-Za-z0-9_]{1,15})\/status\/(\d+)/);
    if (mm) { handle = mm[1]; tweetId = mm[2]; }
    byMedia[m.id_str] = { tweetId: tweetId, handle: handle, kind: m.type || "video", variants: variants };
  }
  function walk(root) {
    var stack = [root], seen = 0;
    while (stack.length && seen < 200000) {
      var o = stack.pop(); seen++;
      if (!o || typeof o !== "object") continue;
      if (o.video_info && o.id_str) recordMedia(o);
      if (Array.isArray(o)) { for (var i = 0; i < o.length; i++) if (o[i] && typeof o[i] === "object") stack.push(o[i]); }
      else { for (var k in o) { var v = o[k]; if (v && typeof v === "object") stack.push(v); } }
    }
  }
  function scanText(t) {
    if (!t || t.indexOf("video_info") === -1) return;
    try { walk(JSON.parse(t)); } catch (e) {}
  }
  api.scan = scanText;

  var XP = W.XMLHttpRequest && W.XMLHttpRequest.prototype;
  if (XP) {
    var oOpen = XP.open, oSend = XP.send;
    XP.open = function (method, url) { this.__xsUrl = String(url || ""); return oOpen.apply(this, arguments); };
    XP.send = function () {
      var x = this;
      if (/\/graphql\/|\/i\/api\/|\/2\/timeline|api\.(x|twitter)\.com/.test(x.__xsUrl || "")) {
        x.addEventListener("load", function () {
          try {
            if (x.responseType === "" || x.responseType === "text") scanText(x.responseText);
            else if (x.responseType === "json" && x.response) walk(x.response);
          } catch (e) {}
        });
      }
      return oSend.apply(this, arguments);
    };
  }
  // X reads its feed with fetch(): look at every JSON body it parses.
  var RP = W.Response && W.Response.prototype;
  if (RP && RP.json) {
    var oJson = RP.json, oText = RP.text;
    var isApi = function (u) { return /\/graphql\/|\/i\/api\/|api\.(x|twitter)\.com|\/1\.1\//.test(u || ""); };
    RP.json = function () {
      var u = this.url;
      return oJson.apply(this, arguments).then(function (d) {
        if (isApi(u)) { try { walk(d); } catch (e) {} }
        return d;
      });
    };
    RP.text = function () {
      var u = this.url;
      return oText.apply(this, arguments).then(function (t) {
        if (isApi(u)) scanText(t);
        return t;
      });
    };
  }

  // ---------- 2. small UI: ring + toast ----------
  function ready(fn) { if (document.body) fn(); else document.addEventListener("DOMContentLoaded", fn); }
  var box = null;
  function ui() {
    if (box) return box;
    box = document.createElement("div");
    box.style.cssText = "position:fixed;left:0;right:0;bottom:calc(88px + env(safe-area-inset-bottom));z-index:2147483647;display:flex;flex-direction:column;align-items:center;gap:8px;pointer-events:none;padding:0 16px;font:600 14px/1.4 -apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic',sans-serif";
    document.documentElement.appendChild(box);
    return box;
  }
  function toast(text) {
    var t = document.createElement("div");
    t.style.cssText = "max-width:420px;background:rgba(20,25,32,.95);color:#EDF1F6;border:1px solid #2A3340;border-radius:14px;padding:10px 14px;box-shadow:0 8px 28px rgba(0,0,0,.4);pointer-events:auto;display:flex;gap:10px;align-items:center";
    var dot = document.createElement("span");
    dot.style.cssText = "width:8px;height:8px;border-radius:50%;background:#1D9BF0;flex:none";
    var body = document.createElement("span");
    t.appendChild(dot); t.appendChild(body);
    var b = ui(); b.appendChild(t);
    while (b.children.length > 3) b.removeChild(b.firstChild);
    var o = {
      set: function (txt, state, link) {
        body.textContent = txt;
        dot.style.background = state === "ok" ? "#7EE2A8" : state === "err" ? "#FF8A8A" : "#1D9BF0";
        if (link) {
          var a = document.createElement("a");
          a.href = link.href; a.textContent = " " + link.label;
          a.style.cssText = "color:#1D9BF0;font-weight:700;text-decoration:none";
          if (link.download) a.download = link.download;
          if (link.blank) { a.target = "_blank"; a.rel = "noopener"; }
          body.appendChild(a);
        }
        return o;
      },
      close: function (ms) { setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, ms || 0); }
    };
    return o.set(text);
  }
  function ring(x, y) {
    var r = document.createElement("div");
    r.style.cssText = "position:fixed;left:" + (x - 42) + "px;top:" + (y - 42) + "px;width:84px;height:84px;z-index:2147483647;pointer-events:none;opacity:0;transition:opacity 120ms ease 100ms";
    r.innerHTML = '<svg viewBox="0 0 84 84" width="84" height="84" style="transform:rotate(-90deg)"><circle cx="42" cy="42" r="36" fill="none" stroke="rgba(255,255,255,.3)" stroke-width="5"/><circle cx="42" cy="42" r="36" fill="none" stroke="#1D9BF0" stroke-width="5" stroke-linecap="round" stroke-dasharray="226" stroke-dashoffset="226" style="transition:stroke-dashoffset ' + (HOLD_MS - 100) + 'ms linear 100ms"/></svg>';
    document.documentElement.appendChild(r);
    void r.offsetWidth;
    r.style.opacity = "1";
    r.querySelector("circle:last-child").style.strokeDashoffset = "0";
    return r;
  }

  // ---------- 3. find the video under the finger ----------
  var PLAYER = '[data-testid="videoPlayer"], [data-testid="videoComponent"], [data-testid="previewInterstitial"]';
  function playerAt(target, x, y) {
    if (!target || !target.closest) return null;
    var p = target.closest(PLAYER);
    if (p) return p;
    if (target.tagName === "VIDEO") return target.parentElement;
    // X lays its controls over the video, so look at everything under the finger.
    if (x != null && document.elementsFromPoint) {
      var els = document.elementsFromPoint(x, y);
      for (var i = 0; i < els.length && i < 12; i++) if (els[i].tagName === "VIDEO") return els[i].parentElement;
    }
    return null;
  }

  // Tweets X shows from its own cache never pass through the network, so read
  // the video's file list from the data React already holds for this element.
  function fromReact(player, mediaId) {
    var node = player, hops = 0, best = null;
    while (node && hops < 12 && !best) {
      var key = null;
      for (var k in node) { if (k.indexOf("__reactFiber$") === 0 || k.indexOf("__reactInternalInstance$") === 0) { key = k; break; } }
      if (key) {
        var f = node[key], depth = 0;
        while (f && depth < 80 && !best) {
          if (f.memoizedProps) best = findVideo(f.memoizedProps, mediaId);
          f = f.return; depth++;
        }
        break;
      }
      node = node.parentElement; hops++;
    }
    return best;
  }
  function findVideo(root, mediaId) {
    var stack = [[root, 0]], n = 0, fallback = null;
    while (stack.length && n < 4000) {
      var it = stack.pop(), o = it[0], d = it[1]; n++;
      if (!o || typeof o !== "object" || o.nodeType || o === W) continue;
      if (o.video_info && o.id_str) {
        recordMedia(o);
        if (!mediaId || o.id_str === mediaId) return byMedia[o.id_str] || null;
        if (!fallback) fallback = byMedia[o.id_str] || null;
      }
      if (d >= 7) continue;
      if (Array.isArray(o)) { for (var i = 0; i < o.length && i < 50; i++) stack.push([o[i], d + 1]); }
      else {
        for (var k in o) {
          if (k === "children" || k === "_owner") continue;
          var v; try { v = o[k]; } catch (e) { continue; }
          if (v && typeof v === "object") stack.push([v, d + 1]);
        }
      }
    }
    return mediaId ? null : fallback;
  }
  api.fromReact = fromReact;
  function mediaIdFrom(player) {
    var urls = [];
    var v = player.querySelector("video") || (player.tagName === "VIDEO" ? player : null);
    if (v) {
      var src = v.currentSrc || v.getAttribute("src") || "";
      if (/^https:\/\/video\.twimg\.com\/.+\.mp4/.test(src)) return { direct: src };
      urls.push(v.getAttribute("poster") || ""); urls.push(src);
    }
    Array.prototype.forEach.call(player.querySelectorAll("img"), function (i) { urls.push(i.src || ""); });
    for (var i = 0; i < urls.length; i++) {
      var u = urls[i];
      var m = u.match(/(?:amplify_video_thumb|ext_tw_video_thumb|amplify_video|ext_tw_video)\/(\d+)/);
      if (m) return { id: m[1] };
      m = u.match(/tweet_video_thumb\/([A-Za-z0-9_-]+)/);
      if (m) return { gif: "https://video.twimg.com/tweet_video/" + m[1] + ".mp4", name: m[1] };
    }
    return null;
  }
  function tweetFrom(player) {
    var art = player.closest("article");
    if (art) {
      var links = art.querySelectorAll('a[href*="/status/"]');
      for (var i = 0; i < links.length; i++) {
        if (links[i].querySelector("time")) {
          var m = links[i].getAttribute("href").match(/\/([A-Za-z0-9_]{1,15})\/status\/(\d+)/);
          if (m) return { handle: m[1], id: m[2] };
        }
      }
    }
    var p = location.pathname.match(/\/([A-Za-z0-9_]{1,15})\/status\/(\d+)/);
    if (p) return { handle: p[1], id: p[2] };
    return null;
  }

  // ---------- 4. save ----------
  function mb(n) { var v = n / 1048576; return (v < 10 ? v.toFixed(1) : Math.round(v)) + " MB"; }
  function download(url, name) {
    var t = toast("영상 저장 준비 중…");
    fetch(url, { credentials: "omit", referrerPolicy: "no-referrer" }).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      var total = +res.headers.get("content-length") || 0;
      if (!res.body || !res.body.getReader) return res.blob();
      var rd = res.body.getReader(), parts = [], got = 0, last = 0;
      function pump() {
        return rd.read().then(function (r) {
          if (r.done) return new Blob(parts, { type: "video/mp4" });
          parts.push(r.value); got += r.value.length;
          if (Date.now() - last > 150) { last = Date.now(); t.set("받는 중 " + mb(got) + (total ? " / " + mb(total) : "")); }
          return pump();
        });
      }
      return pump();
    }).then(function (blob) {
      var obj = URL.createObjectURL(new Blob([blob], { type: "video/mp4" }));
      var a = document.createElement("a");
      a.href = obj; a.download = name; a.style.display = "none";
      document.documentElement.appendChild(a); a.click();
      setTimeout(function () { a.remove(); }, 1500);
      setTimeout(function () { URL.revokeObjectURL(obj); }, 120000);
      t.set("저장했어요 · " + mb(blob.size) + ".", "ok", { href: obj, label: "안 보이면 여기", download: name }).close(5000);
    }).catch(function () {
      t.set("여기서는 저장이 막혔어요.", "err", { href: url, label: "원본 열기", blank: true }).close(9000);
    });
  }
  function save(player) {
    var mid = mediaIdFrom(player);
    var tw = tweetFrom(player);
    if (mid && mid.gif) { download(mid.gif, (tw ? tw.handle + "_" + tw.id : mid.name) + ".mp4"); return; }
    if (mid && mid.direct) { download(mid.direct, (tw ? tw.handle + "_" + tw.id : "x_video") + ".mp4"); return; }
    var rec = (mid && byMedia[mid.id]) || fromReact(player, mid && mid.id);
    if (rec) {
      var handle = rec.handle || (tw && tw.handle) || "x";
      var id = rec.tweetId || (tw && tw.id) || mid.id;
      download(rec.variants[0].url, handle + "_" + id + ".mp4");
      return;
    }
    if (tw) {
      // X did not hand us this video's file list: let the helper page fetch it.
      var t = toast("저장 페이지에서 받을게요…");
      W.open(HELPER + encodeURIComponent("https://x.com/" + tw.handle + "/status/" + tw.id), "_blank");
      t.close(3000);
      return;
    }
    toast("").set("이 영상을 못 찾았어요. 게시물을 열고 다시 꾹 눌러 주세요.", "err").close(5000);
  }
  api.save = save;

  // ---------- 5. long press ----------
  var press = null, lastFire = 0;
  function cancel() {
    if (!press) return;
    clearTimeout(press.timer);
    if (press.ring && press.ring.parentNode) press.ring.parentNode.removeChild(press.ring);
    press = null;
  }
  function start(target, x, y) {
    var player = playerAt(target, x, y);
    if (!player) return;
    cancel();
    var p = { x: x, y: y, ring: ring(x, y) };
    p.timer = setTimeout(function () {
      if (press !== p) return;
      lastFire = Date.now();
      p.ring.style.transition = "opacity 200ms ease, transform 200ms ease";
      p.ring.style.transform = "scale(1.3)"; p.ring.style.opacity = "0";
      setTimeout(function () { if (p.ring.parentNode) p.ring.parentNode.removeChild(p.ring); }, 250);
      press = null;
      if (navigator.vibrate) { try { navigator.vibrate(18); } catch (e) {} }
      save(player);
    }, HOLD_MS);
    press = p;
  }
  function move(x, y) {
    if (press && (Math.abs(x - press.x) > MOVE_TOL || Math.abs(y - press.y) > MOVE_TOL)) cancel();
  }
  var opt = { capture: true, passive: true };
  var lastTouch = 0;
  W.addEventListener("touchstart", function (e) {
    lastTouch = Date.now();
    if (e.touches.length !== 1) { cancel(); return; }
    start(e.target, e.touches[0].clientX, e.touches[0].clientY);
  }, opt);
  W.addEventListener("touchmove", function (e) { if (e.touches[0]) move(e.touches[0].clientX, e.touches[0].clientY); }, opt);
  W.addEventListener("touchend", cancel, opt);
  W.addEventListener("touchcancel", cancel, opt);
  W.addEventListener("mousedown", function (e) {
    if (e.button !== 0 || Date.now() - lastTouch < 1000) return;
    if (e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents) return;
    start(e.target, e.clientX, e.clientY);
  }, opt);
  W.addEventListener("mousemove", function (e) { move(e.clientX, e.clientY); }, opt);
  W.addEventListener("mouseup", cancel, opt);
  W.addEventListener("scroll", cancel, opt);
  // After a save, swallow the tap X would treat as "open / pause", and the long-press menu.
  W.addEventListener("click", function (e) {
    if (Date.now() - lastFire < 800 && playerAt(e.target, e.clientX, e.clientY)) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  W.addEventListener("contextmenu", function (e) {
    if (playerAt(e.target, e.clientX, e.clientY)) { e.preventDefault(); }
  }, true);
  ready(function () {
    var s = document.createElement("style");
    s.textContent = "video," + PLAYER.split(",").map(function (q) { return q + "," + q + " *"; }).join(",") + "{-webkit-touch-callout:none!important;-webkit-user-select:none!important;user-select:none!important}";
    (document.head || document.documentElement).appendChild(s);
  });
})();

