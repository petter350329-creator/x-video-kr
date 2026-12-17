// ==UserScript==
// @name         X 꾹 눌러 저장
// @namespace    https://petter350329-creator.github.io/x-video-kr/
// @version      2.0.0
// @description  X에 로그인한 내 홈 피드 영상만 모아 넘겨 보고, 꾹 누르면 바로 저장해요.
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
  var api = W.__xSave = { media: byMedia, version: "2.0.0" };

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
    if (!t || (t.indexOf("video_info") === -1 && t.indexOf("home_timeline_urt") === -1)) return;
    var j; try { j = JSON.parse(t); } catch (e) { return; }
    try { walk(j); } catch (e) {}
    try { feedIngest(j); } catch (e) {}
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
            else if (x.responseType === "json" && x.response) { walk(x.response); feedIngest(x.response); }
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
        if (isApi(u)) { try { walk(d); } catch (e) {} try { feedIngest(d); } catch (e) {} }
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
    if (overlayOpen || (target && target.closest && target.closest("#xs-feed-overlay"))) return;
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
  // ---------- 6. my X home timeline -> full-screen video feed ----------
  var feedState = { items: [], seen: {}, version: "2.0.0" };
  api.feed = feedState;
  var overlayOpen = false;
  var pageScrollY = 0;

  function numOf(v) { var n = parseInt(v, 10); return isFinite(n) ? n : 0; }
  function unixTs(s) { if (!s) return 0; var t = Date.parse(s); return isNaN(t) ? 0 : Math.floor(t / 1000); }
  function mp4List(info) {
    var vs = (info && info.variants) || [], out = [];
    for (var i = 0; i < vs.length; i++) {
      var v = vs[i];
      if (v && v.url && (v.content_type === "video/mp4" || /\.mp4(\?|$)/i.test(v.url))) out.push({ url: v.url, bitrate: v.bitrate || 0 });
    }
    out.sort(function (a, b) { return b.bitrate - a.bitrate; });
    return out;
  }
  function unwrapTweet(res) {
    while (res && res.__typename === "TweetWithVisibilityResults" && res.tweet) res = res.tweet;
    if (!res || res.__typename === "TweetTombstone") return null;
    if (!res.rest_id && !res.id_str) return null;
    if (!res.legacy) return null;
    return res;
  }
  function mediaOf(res) {
    var L = res.legacy || {};
    var arr = (L.extended_entities && L.extended_entities.media) || (L.entities && L.entities.media) || [];
    var out = [];
    for (var i = 0; i < arr.length; i++) {
      var m = arr[i];
      if (!m) continue;
      if (m.type === "video" || m.type === "gif") {
        var v = mp4List(m.video_info);
        if (!v.length) continue;
        var play = v[v.length - 1];
        for (var j = 0; j < v.length; j++) { if (v[j].bitrate && v[j].bitrate <= 2300000) { play = v[j]; break; } }
        var dur = m.video_info && m.video_info.duration_millis ? m.video_info.duration_millis / 1000 : 0;
        out.push({ kind: m.type, best: v[0].url, play: play.url, poster: m.media_url_https || "", duration: dur });
      } else if (m.type === "photo" && m.media_url_https) {
        var orig = m.media_url_https.indexOf("?") === -1 ? m.media_url_https + "?name=orig" : m.media_url_https;
        out.push({ kind: "photo", best: orig, play: m.media_url_https, poster: m.media_url_https, duration: 0 });
      }
    }
    return out;
  }
  function authorOf(res) {
    var u = res.core && res.core.user_results && res.core.user_results.result;
    if (u && u.__typename === "UserWithVisibilityResults" && u.user) u = u.user;
    var L = (u && u.legacy) || {};
    var av = L.profile_image_url_https || (u && u.avatar && u.avatar.image_url) || "";
    return { name: L.name || L.screen_name || "X", handle: L.screen_name || "", avatar: av };
  }
  function textOf(res) {
    var L = res.legacy || {};
    var nt = res.note_tweet && res.note_tweet.note_tweet_results && res.note_tweet.note_tweet_results.result;
    var t = (nt && nt.text) || L.full_text || "";
    var ent = (L.entities && L.entities.media) || [];
    for (var i = 0; i < ent.length; i++) { if (ent[i] && ent[i].url) t = t.split(ent[i].url).join(""); }
    return t.replace(/[ \t]+/g, " ").trim();
  }
  function toItem(res) {
    res = unwrapTweet(res);
    if (!res) return null;
    var media = mediaOf(res);
    if (!media.length) return null;
    var id = String(res.rest_id || res.id_str || "");
    if (!id) return null;
    var L = res.legacy || {};
    var au = authorOf(res);
    var views = res.views && res.views.count != null ? numOf(res.views.count) : 0;
    return {
      id: id,
      url: "https://x.com/" + (au.handle || "i") + "/status/" + id,
      author: au,
      text: textOf(res),
      ts: unixTs(L.created_at),
      likes: numOf(L.favorite_count),
      views: views,
      media: media,
      hasVideo: media.some(function (x) { return x.kind !== "photo"; })
    };
  }
  function feedIngest(j) {
    if (!j || typeof j !== "object") return;
    var urt = j.data && j.data.home && j.data.home.home_timeline_urt;
    if (!urt) return;
    var found = [], seenT = {};
    (function scan(node, depth) {
      if (!node || typeof node !== "object" || depth > 16) return;
      if (Array.isArray(node)) { for (var i = 0; i < node.length; i++) scan(node[i], depth + 1); return; }
      if (node.itemContent && typeof node.itemContent === "object") {
        var ic = node.itemContent;
        if (!(ic.promotedMetadata || ic.promoted_by_user_result)) {
          var tr = ic.tweet_results && ic.tweet_results.result;
          if (tr) {
            var r = unwrapTweet(tr);
            if (r) { var id = String(r.rest_id || r.id_str || ""); if (id && !seenT[id]) { seenT[id] = 1; found.push(r); } }
          }
        }
        return;
      }
      for (var k in node) { var v = node[k]; if (v && typeof v === "object") scan(v, depth + 1); }
    })(urt.instructions || urt, 0);
    for (var i = 0; i < found.length; i++) {
      var it = toItem(found[i]);
      if (it) feedAdd(it);
    }
  }
  api.feed.ingest = feedIngest;

  function videoCount() {
    var n = 0;
    for (var i = 0; i < feedState.items.length; i++) if (feedState.items[i].hasVideo) n++;
    return n;
  }
  var pill = null, pillN = null;
  function isHomePath() { return /^\/(home|explore)?\/?$/.test(location.pathname); }
  function paintPill() {
    var n = videoCount();
    if (!n && !isHomePath()) { if (pill) pill.style.display = "none"; return; }
    if (!pill) {
      pill = document.createElement("button");
      pill.type = "button";
      pill.id = "xs-feed-pill";
      pill.setAttribute("aria-label", "내 X 영상 피드 열기");
      pill.style.cssText = "position:fixed;z-index:2147483645;left:12px;bottom:calc(76px + env(safe-area-inset-bottom));display:flex;align-items:center;gap:7px;height:44px;padding:0 14px 0 11px;border:0;border-radius:22px;background:#1D9BF0;color:#04121D;font:800 14px/1 -apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif;box-shadow:0 6px 22px rgba(0,0,0,.45);cursor:pointer;-webkit-tap-highlight-color:transparent";
      pill.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg><span>영상 피드</span><span data-n style="background:#04121D;color:#fff;border-radius:10px;padding:3px 6px;font-size:11.5px;font-weight:800"></span>';
      pill.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); openFeed(); });
      document.documentElement.appendChild(pill);
      pillN = pill.querySelector("[data-n]");
    }
    pill.style.display = "flex";
    pillN.style.display = n ? "" : "none";
    pillN.textContent = n;
  }
  function feedAdd(it) {
    if (feedState.seen[it.id]) return;
    feedState.seen[it.id] = 1;
    feedState.items.push(it);
    paintPill();
    if (overlayOpen && it.hasVideo) oAddSlide(it);
  }

  var ICON_PLAY = '<svg viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
  var ICON_DL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11"/><path d="M7 11l5 5 5-5"/><path d="M5 20h14"/></svg>';
  var ICON_OK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  var ICON_MUTE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l5 6M22 9l-5 6"/></svg>';
  var ICON_SND = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19.5 5.5a9 9 0 0 1 0 13"/></svg>';
  var ICON_OPEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';

  var OV_CSS = [
    ".wrap{position:absolute;inset:0;background:#000;color:#EDF1F6;font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif;overflow:hidden;text-align:left}",
    ".wrap *{box-sizing:border-box}",
    ".scroller{position:absolute;inset:0;overflow-y:auto;overflow-x:hidden;scroll-snap-type:y mandatory;overscroll-behavior:contain;scrollbar-width:none;-webkit-overflow-scrolling:touch;background:#000}",
    ".scroller::-webkit-scrollbar{display:none}",
    ".slide{position:relative;height:100%;scroll-snap-align:start;scroll-snap-stop:always;overflow:hidden;background:#000;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}",
    ".track{position:absolute;inset:0;display:flex;overflow-x:auto;overflow-y:hidden;scroll-snap-type:x mandatory;scrollbar-width:none}",
    ".track::-webkit-scrollbar{display:none}",
    ".cell{flex:0 0 100%;height:100%;display:grid;place-items:center;position:relative}",
    ".cell video{width:100%;height:100%;object-fit:contain;display:block;pointer-events:none}",
    ".shade{position:absolute;left:0;right:0;bottom:0;height:46%;background:linear-gradient(to top,rgba(0,0,0,.78),rgba(0,0,0,.35) 45%,rgba(0,0,0,0));pointer-events:none}",
    ".meta{position:absolute;left:16px;right:84px;bottom:calc(22px + env(safe-area-inset-bottom));pointer-events:none}",
    ".who{display:flex;align-items:center;gap:10px;pointer-events:auto}",
    ".who img{width:36px;height:36px;border-radius:50%;object-fit:cover;background:#1C232D;flex:none}",
    ".who strong{font-size:15px;font-weight:700;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    ".who span{font-size:13px;color:rgba(237,241,246,.72);display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    ".who div{min-width:0}",
    ".text{margin:10px 0 0;font-size:14.5px;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;pointer-events:auto;text-shadow:0 1px 2px rgba(0,0,0,.5)}",
    ".text.open{-webkit-line-clamp:12}",
    ".stats{margin:6px 0 0;font-size:12.5px;color:rgba(237,241,246,.66);font-variant-numeric:tabular-nums}",
    ".rail{position:absolute;right:10px;bottom:calc(26px + env(safe-area-inset-bottom));display:flex;flex-direction:column;align-items:center;gap:14px}",
    ".rbtn{width:52px;min-height:52px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;border:0;background:transparent;color:#fff;padding:0;text-decoration:none;font-size:11.5px;font-weight:600;text-shadow:0 1px 2px rgba(0,0,0,.6);font-family:inherit;cursor:pointer}",
    ".rbtn .ic{width:46px;height:46px;border-radius:50%;display:grid;place-items:center;background:rgba(20,25,32,.62);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}",
    ".rbtn svg{width:23px;height:23px}",
    ".rbtn.saved .ic{background:#7EE2A8;color:#05210F}",
    ".rbtn.saving .ic{background:#1D9BF0;color:#04121D}",
    ".dots{position:absolute;left:0;right:0;top:calc(112px + env(safe-area-inset-top));display:flex;justify-content:center;gap:6px;pointer-events:none}",
    ".dots i{width:6px;height:6px;border-radius:50%;background:rgba(255,255,255,.4)}",
    ".dots i.on{background:#fff}",
    ".prog{position:absolute;left:0;right:0;bottom:0;height:2px;background:rgba(255,255,255,.15)}",
    ".prog b{display:block;height:100%;width:0;background:rgba(255,255,255,.85)}",
    ".dur{position:absolute;left:16px;top:calc(112px + env(safe-area-inset-top));font-size:12px;font-weight:600;background:rgba(0,0,0,.55);padding:2px 8px;border-radius:8px;pointer-events:none}",
    ".paused-ic{position:absolute;left:50%;top:50%;width:72px;height:72px;margin:-36px 0 0 -36px;border-radius:50%;background:rgba(0,0,0,.45);display:grid;place-items:center;pointer-events:none;opacity:0;transition:opacity 160ms ease}",
    ".paused-ic svg{width:30px;height:30px}",
    ".slide.paused .paused-ic{opacity:1}",
    ".vid-err{position:absolute;left:24px;right:24px;top:50%;transform:translateY(-50%);text-align:center;color:#9AA6B5;font-size:14px;pointer-events:none}",
    ".ring{position:absolute;width:84px;height:84px;margin:-42px 0 0 -42px;pointer-events:none;opacity:0}",
    ".ring svg{width:84px;height:84px;transform:rotate(-90deg)}",
    ".ring .bg{stroke:rgba(255,255,255,.25)}",
    ".ring .fg{stroke:#1D9BF0;stroke-dasharray:226;stroke-dashoffset:226}",
    ".ring.on{animation:ringIn 120ms ease 90ms forwards}",
    ".ring.on .fg{animation:ringFill 360ms linear 90ms forwards}",
    ".ring.done{opacity:1;animation:ringPop 260ms ease-out forwards}",
    ".ring.done .fg{stroke-dashoffset:0;stroke:#7EE2A8}",
    "@keyframes ringIn{to{opacity:1}}",
    "@keyframes ringFill{to{stroke-dashoffset:0}}",
    "@keyframes ringPop{from{opacity:1;transform:scale(1)}to{opacity:0;transform:scale(1.35)}}",
    ".top{position:absolute;left:0;right:0;top:0;z-index:5;padding:calc(10px + env(safe-area-inset-top)) 10px 16px;background:linear-gradient(to bottom,rgba(0,0,0,.65),rgba(0,0,0,0));display:flex;align-items:center;gap:8px;pointer-events:none}",
    ".top>*{pointer-events:auto}",
    ".obtn{flex:none;width:42px;height:42px;border-radius:50%;display:grid;place-items:center;border:0;background:rgba(20,25,32,.6);color:#fff;-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);cursor:pointer}",
    ".obtn svg{width:21px;height:21px}",
    ".ttl{font-size:15px;font-weight:800;text-shadow:0 1px 2px rgba(0,0,0,.6)}",
    ".hint{margin-left:auto;font-size:12px;font-weight:600;color:rgba(237,241,246,.8);background:rgba(20,25,32,.55);padding:6px 10px;border-radius:12px;-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}",
    ".tail{display:grid;place-items:center;text-align:center;padding:24px;background:#0B0D10;height:100%;scroll-snap-align:start}",
    ".tail[data-state=idle]{scroll-snap-align:none}",
    ".tail p{margin:0 0 14px;color:#9AA6B5;font-size:15px;line-height:1.5}",
    ".tail strong{display:block;color:#EDF1F6;font-size:18px;margin-bottom:6px}",
    ".spin{width:30px;height:30px;border-radius:50%;border:3px solid #2A3340;border-top-color:#1D9BF0;animation:spin 800ms linear infinite;margin:0 auto 14px}",
    "@keyframes spin{to{transform:rotate(360deg)}}",
    ".obtn2{min-height:46px;padding:0 18px;border-radius:12px;border:0;background:#1D9BF0;color:#04121D;font-weight:700;font-size:15px;margin:0 4px;cursor:pointer;font-family:inherit}",
    ".obtn2.ghost{background:#1C232D;color:#EDF1F6}",
    ".toasts{position:absolute;left:0;right:0;bottom:calc(96px + env(safe-area-inset-bottom));z-index:8;display:flex;flex-direction:column;align-items:center;gap:8px;pointer-events:none;padding:0 16px}",
    ".toast{max-width:420px;width:max-content;background:rgba(20,25,32,.94);border:1px solid #2A3340;border-radius:14px;padding:10px 14px;font-size:14px;line-height:1.4;display:flex;align-items:center;gap:10px;pointer-events:auto;box-shadow:0 8px 28px rgba(0,0,0,.4)}",
    ".toast .tdot{width:8px;height:8px;border-radius:50%;background:#1D9BF0;flex:none}",
    ".toast.ok .tdot{background:#7EE2A8}",
    ".toast.err .tdot{background:#FF8A8A}",
    ".toast a{color:#1D9BF0;font-weight:700}",
    ".coach{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:6;background:rgba(11,13,16,.92);border:1px solid #2A3340;border-radius:18px;padding:18px 20px;text-align:center;width:min(300px,84%)}",
    ".coach .hand{width:54px;height:54px;margin:0 auto 10px;border-radius:50%;display:grid;place-items:center;background:#1C232D}",
    ".coach .hand svg{width:28px;height:28px}",
    ".coach strong{display:block;font-size:17px;margin-bottom:4px}",
    ".coach p{margin:0 0 14px;color:#9AA6B5;font-size:14px;line-height:1.5}",
    ".coach button{min-height:44px;padding:0 20px;border-radius:12px;border:0;background:#1D9BF0;color:#04121D;font-weight:700;font-size:15px;cursor:pointer;font-family:inherit}",
    "@media (min-width:700px){.meta{left:calc(50% - 270px);right:auto;width:430px}.rail{right:calc(50% - 340px)}}",
    "@media (prefers-reduced-motion:reduce){.ring.done{animation:none;opacity:0}}"
  ].join("");

  var OV_HTML = '<div class="wrap"><div class="scroller"></div>' +
    '<div class="top"><button class="obtn" data-close type="button" aria-label="피드 닫기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button><span class="ttl">내 X 영상 피드</span><span class="hint">꾹 누르면 저장</span></div>' +
    '<div class="toasts" aria-live="polite"></div>' +
    '<div class="coach" hidden><div class="hand"><svg viewBox="0 0 24 24" fill="none" stroke="#1D9BF0" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11"/><path d="M7 11l5 5 5-5"/><path d="M5 20h14"/></svg></div><strong>꾸욱 누르면 바로 저장</strong><p>위아래로 넘겨 보다가 화면을 길게 누르면 그 영상이 최고 화질로 저장돼요. 짧게 탭하면 멈춰요.</p><button type="button" data-ok>알겠어요</button></div></div>';

  var ovHost = null, ovSh = null, oScroller = null, oTail = null, oToasts = null, oCoach = null;
  var oItems = [], oSeen = {}, oActive = null, oLoadingMore = false, oNoMore = false, oMoreTries = 0, oMuted = true;
  var oNear = null, oActiveObs = null, oTailObs = null, oRaf = 0, oPress = null, oLastFire = 0;

  function ovEl(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function fmtCount(n) {
    if (!n) return "0";
    if (n >= 1e8) return (n / 1e8).toFixed(n >= 1e9 ? 0 : 1).replace(/\.0$/, "") + "억";
    if (n >= 1e4) return (n / 1e4).toFixed(n >= 1e5 ? 0 : 1).replace(/\.0$/, "") + "만";
    if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, "") + "천";
    return String(n);
  }
  function fmtAgo(ts) {
    if (!ts) return "";
    var secs = Math.max(0, Date.now() / 1000 - ts);
    if (secs < 3600) return Math.max(1, Math.floor(secs / 60)) + "분 전";
    if (secs < 86400) return Math.floor(secs / 3600) + "시간 전";
    if (secs < 86400 * 30) return Math.floor(secs / 86400) + "일 전";
    var d = new Date(ts * 1000);
    return d.getFullYear() + "." + (d.getMonth() + 1) + "." + d.getDate();
  }
  function fmtDur(sec) {
    var m = Math.floor(sec / 60), s = Math.round(sec % 60);
    if (s === 60) { m++; s = 0; }
    return m + ":" + (s < 10 ? "0" : "") + s;
  }
  function oSafeName(s) { return String(s || "x").replace(/[^A-Za-z0-9_\-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40) || "x"; }
  function oFmtMB(b) { var m = b / 1048576; return (m < 10 ? m.toFixed(1) : Math.round(m)) + " MB"; }

  function oToast(text, cls) {
    var t = ovEl("div", "toast" + (cls ? " " + cls : ""));
    t.setAttribute("role", "status");
    t.appendChild(ovEl("span", "tdot"));
    var body = ovEl("span"); t.appendChild(body);
    oToasts.appendChild(t);
    while (oToasts.children.length > 3) oToasts.removeChild(oToasts.firstChild);
    var api = {
      set: function (txt, c, link) {
        t.className = "toast" + (c ? " " + c : "");
        body.textContent = txt;
        if (link) {
          body.appendChild(document.createTextNode(" "));
          var a = ovEl("a"); a.href = link.href; a.textContent = link.label;
          if (link.download) a.download = link.download;
          if (link.blank) { a.target = "_blank"; a.rel = "noopener noreferrer"; }
          body.appendChild(a);
        }
        return api;
      },
      close: function (ms) { setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, ms || 0); }
    };
    api.set(text, cls);
    return api;
  }

  function oRenderTail(state) {
    if (!oTail) return;
    oTail.dataset.state = state;
    if (state === "end") {
      oTail.innerHTML = '<div><strong>여기까지 봤어요</strong><p>더 보려면 X 홈으로 돌아가 아래로 더 내린 뒤 다시 열어 주세요.</p><button class="obtn2" type="button" data-act="close">X로 돌아가기</button> <button class="obtn2 ghost" type="button" data-act="top">맨 위로</button></div>';
    } else if (state === "none") {
      oTail.innerHTML = '<div><strong>아직 영상이 없어요</strong><p>X 홈을 조금 내려본 뒤 다시 열어 주세요.</p><button class="obtn2" type="button" data-act="close">X로 돌아가기</button></div>';
    } else {
      oTail.innerHTML = '<div><div class="spin" aria-hidden="true"></div><p>더 불러오는 중…</p></div>';
    }
  }

  function oUpdateDur(s) {
    var m = s._item.media[s._cell] || s._item.media[0];
    var d = s.querySelector(".dur");
    if (!d) return;
    if (m.kind === "video" && m.duration) { d.hidden = false; d.textContent = fmtDur(m.duration); }
    else if (m.kind === "gif") { d.hidden = false; d.textContent = "GIF"; }
    else d.hidden = true;
  }
  function oPaintSave(s) {
    var b = s._save;
    var isSaved = !!s._saved;
    var isSaving = !!b._busy;
    b.className = "rbtn save" + (isSaved ? " saved" : "") + (isSaving ? " saving" : "");
    b.innerHTML = '<span class="ic">' + (isSaved ? ICON_OK : ICON_DL) + '</span>' + (isSaving ? "저장 중" : isSaved ? "저장됨" : "저장");
    b.setAttribute("aria-label", isSaved ? "다시 저장" : "저장");
  }
  function oPaintSound(b) {
    b.innerHTML = '<span class="ic">' + (oMuted ? ICON_MUTE : ICON_SND) + '</span>' + (oMuted ? "소리 끔" : "소리 켬");
    b.setAttribute("aria-label", oMuted ? "소리 켜기" : "소리 끄기");
  }
  function oSetMuted(m) {
    oMuted = m;
    Array.prototype.forEach.call(oScroller.querySelectorAll("video"), function (v) { v.muted = oMuted; });
    Array.prototype.forEach.call(oScroller.querySelectorAll(".rbtn.snd"), oPaintSound);
    if (!oMuted) oPlayActive();
  }
  function oCurrentMedia(s) {
    var cells = s.querySelectorAll(".cell");
    var c = cells[s._cell] || cells[0];
    return c ? c.querySelector("video,img.pic") : null;
  }
  function oAttach(s) {
    Array.prototype.forEach.call(s.querySelectorAll("video,img.pic"), function (m) {
      if (!m.getAttribute("src") && m.dataset.src) {
        m.src = m.dataset.src;
        if (m.tagName === "VIDEO") { m.preload = "metadata"; m.muted = oMuted; oBindVideo(s, m); }
      }
    });
  }
  function oDetach(s) {
    if (s === oActive) return;
    Array.prototype.forEach.call(s.querySelectorAll("video"), function (v) {
      if (v.getAttribute("src")) { v.pause(); v.removeAttribute("src"); v.load(); }
    });
  }
  function oBindVideo(s, v) {
    if (v._bound) return;
    v._bound = true;
    v.addEventListener("error", function () {
      var m = s._item.media.filter(function (x) { return x.kind !== "photo"; })[0];
      if (m && v.getAttribute("src") !== m.best && !v._retried) { v._retried = true; v.src = m.best; if (s === oActive) v.play().catch(function () {}); return; }
      if (!v.parentNode.querySelector(".vid-err")) v.parentNode.appendChild(ovEl("p", "vid-err", "미리보기를 못 띄웠어요. 길게 누르면 저장은 돼요."));
    });
  }
  function oPlayActive() {
    if (!oActive) return;
    oAttach(oActive);
    Array.prototype.forEach.call(oActive.querySelectorAll("video"), function (v) {
      if (v !== oCurrentMedia(oActive)) v.pause();
    });
    var v = oCurrentMedia(oActive);
    oActive.classList.remove("paused");
    if (v && v.tagName === "VIDEO") {
      v.muted = oMuted;
      var p = v.play();
      if (p && p.catch) p.catch(function () {
        if (!v.muted) { oSetMuted(true); v.play().catch(function () {}); }
      });
    }
    oPaintSave(oActive);
  }
  function oSetActive(s) {
    if (oActive === s) return;
    if (oActive) {
      Array.prototype.forEach.call(oActive.querySelectorAll("video"), function (v) { v.pause(); });
      oActive.classList.remove("paused");
    }
    oActive = s;
    oPlayActive();
  }

  function oAddSlide(it) {
    if (oSeen[it.id]) return;
    oSeen[it.id] = 1;
    oItems.push(it);
    var s = ovEl("section", "slide");
    s.dataset.id = it.id;
    s.setAttribute("aria-label", it.author.name + " 게시물");
    s._item = it;
    s._cell = 0;
    var track = ovEl("div", "track");
    it.media.forEach(function (m, i) {
      var cell = ovEl("div", "cell");
      if (m.kind === "photo") {
        var img = ovEl("img", "pic");
        img.alt = "게시물 사진 " + (i + 1);
        img.loading = "lazy";
        img.referrerPolicy = "no-referrer";
        img.dataset.src = m.play;
        img.draggable = false;
        cell.appendChild(img);
      } else {
        var v = document.createElement("video");
        v.muted = true; v.loop = true; v.playsInline = true;
        v.setAttribute("playsinline", ""); v.setAttribute("webkit-playsinline", "");
        v.preload = "none";
        v.disablePictureInPicture = true;
        v.setAttribute("disableremoteplayback", "");
        if (m.poster) v.poster = m.poster;
        v.dataset.src = m.play;
        cell.appendChild(v);
      }
      track.appendChild(cell);
    });
    s.appendChild(track);
    s.appendChild(ovEl("div", "shade"));
    s.appendChild(ovEl("div", "paused-ic", ICON_PLAY));
    if (it.media.length > 1) {
      var dots = ovEl("div", "dots");
      it.media.forEach(function (_, i) { dots.appendChild(ovEl("i", i === 0 ? "on" : "")); });
      s.appendChild(dots);
      track.addEventListener("scroll", function () {
        var idx = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
        if (idx === s._cell) return;
        s._cell = idx;
        Array.prototype.forEach.call(dots.children, function (d, i) { d.className = i === idx ? "on" : ""; });
        oUpdateDur(s);
        if (s === oActive) oPlayActive();
      }, { passive: true });
    }
    s.appendChild(ovEl("span", "dur"));
    var meta = ovEl("div", "meta");
    var who = ovEl("div", "who");
    if (it.author.avatar) {
      var av = document.createElement("img"); av.alt = ""; av.referrerPolicy = "no-referrer"; av.loading = "lazy"; av.src = it.author.avatar;
      who.appendChild(av);
    }
    var nm = ovEl("div");
    var st = ovEl("strong"); st.textContent = it.author.name;
    var hd = ovEl("span"); hd.textContent = "@" + it.author.handle + " · " + fmtAgo(it.ts);
    nm.appendChild(st); nm.appendChild(hd); who.appendChild(nm);
    meta.appendChild(who);
    if (it.text) {
      var tx = ovEl("p", "text"); tx.textContent = it.text;
      tx.addEventListener("click", function (e) { e.stopPropagation(); tx.classList.toggle("open"); });
      meta.appendChild(tx);
    }
    var stats = ovEl("p", "stats");
    stats.textContent = "조회 " + fmtCount(it.views) + " · 좋아요 " + fmtCount(it.likes);
    meta.appendChild(stats);
    s.appendChild(meta);
    var rail = ovEl("div", "rail");
    var saveB = ovEl("button", "rbtn save"); saveB.type = "button";
    saveB.addEventListener("click", function (e) { e.stopPropagation(); oSaveSlide(s); });
    rail.appendChild(saveB);
    var sndB = ovEl("button", "rbtn snd"); sndB.type = "button";
    sndB.addEventListener("click", function (e) { e.stopPropagation(); oSetMuted(!oMuted); });
    rail.appendChild(sndB);
    var openB = ovEl("a", "rbtn", '<span class="ic">' + ICON_OPEN + '</span>X에서');
    openB.href = it.url; openB.target = "_blank"; openB.rel = "noopener noreferrer";
    openB.addEventListener("click", function (e) { e.stopPropagation(); });
    rail.appendChild(openB);
    s.appendChild(rail);
    s._save = saveB; s._snd = sndB;
    oPaintSave(s); oPaintSound(sndB);
    var prog = ovEl("div", "prog", "<b></b>");
    s.appendChild(prog);
    s._prog = prog.firstChild;
    oScroller.insertBefore(s, oTail);
    oUpdateDur(s);
    if (oNear) oNear.observe(s);
    if (oActiveObs) oActiveObs.observe(s);
  }

  function oRingAt(s, x, y) {
    var r = ovEl("div", "ring", '<svg viewBox="0 0 84 84" aria-hidden="true"><circle class="bg" cx="42" cy="42" r="36" fill="none" stroke-width="5"/><circle class="fg" cx="42" cy="42" r="36" fill="none" stroke-width="5" stroke-linecap="round"/></svg>');
    var rect = s.getBoundingClientRect();
    r.style.left = (x - rect.left) + "px";
    r.style.top = (y - rect.top) + "px";
    s.appendChild(r);
    void r.offsetWidth;
    r.classList.add("on");
    return r;
  }
  function oCancelPress() {
    if (!oPress) return;
    clearTimeout(oPress.timer);
    if (!oPress.fired && oPress.ring && oPress.ring.parentNode) oPress.ring.parentNode.removeChild(oPress.ring);
    oPress = null;
  }

  function oSaveSlide(s) {
    if (!s || !s._item) return;
    var it = s._item, i = s._cell || 0, m = it.media[i];
    if (!m) return;
    var b = s._save;
    if (b._busy) return;
    var url = m.best;
    var name = oSafeName(it.author.handle) + "_" + it.id + (it.media.length > 1 ? "_" + (i + 1) : "") + (m.kind === "photo" ? ".jpg" : ".mp4");
    var label = m.kind === "photo" ? "사진" : "영상";
    b._busy = true; oPaintSave(s);
    var t = oToast(label + " 저장 준비 중…");
    fetch(url, { credentials: "omit", referrerPolicy: "no-referrer" }).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      var total = parseInt(res.headers.get("content-length") || "0", 10) || 0;
      if (!res.body || !res.body.getReader) return res.blob();
      var reader = res.body.getReader(), chunks = [], got = 0, last = 0;
      function pump() {
        return reader.read().then(function (r) {
          if (r.done) return new Blob(chunks);
          chunks.push(r.value); got += r.value.length;
          var now = Date.now();
          if (now - last > 150) { last = now; t.set(label + " 받는 중 " + oFmtMB(got) + (total ? " / " + oFmtMB(total) + " (" + Math.round(got / total * 100) + "%)" : "")); }
          return pump();
        });
      }
      return pump();
    }).then(function (blob) {
      var type = m.kind === "photo" ? "image/jpeg" : "video/mp4";
      var obj = URL.createObjectURL(new Blob([blob], { type: type }));
      var a = document.createElement("a"); a.href = obj; a.download = name; a.style.display = "none";
      document.documentElement.appendChild(a); a.click();
      setTimeout(function () { a.remove(); }, 1500);
      setTimeout(function () { URL.revokeObjectURL(obj); }, 120000);
      s._saved = true;
      b._busy = false; oPaintSave(s);
      t.set(label + " 저장했어요 · " + oFmtMB(blob.size) + ".", "ok", { href: obj, label: "안 보이면 여기", download: name }).close(5000);
    }).catch(function () {
      b._busy = false; oPaintSave(s);
      t.set("바로 저장이 막혔어요.", "err", { href: url, label: "원본 열기", blank: true }).close(9000);
    });
  }

  function oRequestMore() {
    if (oLoadingMore || oNoMore || !overlayOpen) return;
    oLoadingMore = true;
    var before = feedState.items.length;
    oRenderTail("idle");
    try {
      window.scrollTo(0, Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0));
      window.dispatchEvent(new Event("scroll")); document.dispatchEvent(new Event("scroll"));
    } catch (e) {}
    setTimeout(function () {
      oLoadingMore = false;
      if (!overlayOpen) return;
      if (feedState.items.length > before) { oMoreTries = 0; return; }
      oMoreTries++;
      if (oMoreTries >= 2) { oNoMore = true; oRenderTail(oItems.length ? "end" : "none"); }
      else setTimeout(oRequestMore, 300);
    }, 1600);
  }
  function oStartTick() {
    if (oRaf) return;
    var step = function () {
      if (!overlayOpen) { oRaf = 0; return; }
      if (oActive && oActive._prog) {
        var v = oCurrentMedia(oActive);
        var pct = v && v.tagName === "VIDEO" && v.duration ? (v.currentTime / v.duration) * 100 : 0;
        oActive._prog.style.width = pct + "%";
      }
      oRaf = requestAnimationFrame(step);
    };
    oRaf = requestAnimationFrame(step);
  }
  function oStopTick() { if (oRaf) { cancelAnimationFrame(oRaf); oRaf = 0; } }

  function ovMount() {
    if (ovHost) return;
    ovHost = document.createElement("div");
    ovHost.id = "xs-feed-overlay";
    ovHost.style.cssText = "position:fixed;inset:0;z-index:2147483646;display:none;background:#000";
    ovSh = ovHost.attachShadow ? ovHost.attachShadow({ mode: "open" }) : ovHost;
    ovSh.innerHTML = "<style>" + OV_CSS + "</style>" + OV_HTML;
    document.documentElement.appendChild(ovHost);
    oScroller = ovSh.querySelector(".scroller");
    oToasts = ovSh.querySelector(".toasts");
    oCoach = ovSh.querySelector(".coach");
    oTail = ovEl("section", "tail");
    oTail.dataset.state = "idle";
    oScroller.appendChild(oTail);
    oRenderTail("idle");
    ovSh.querySelector("[data-close]").addEventListener("click", function (e) { e.stopPropagation(); closeFeed(); });
    ovSh.querySelector("[data-ok]").addEventListener("click", function () {
      oCoach.hidden = true;
      try { localStorage.setItem("xs.feed.coach", "1"); } catch (e) {}
      oSetMuted(false);
    });
    oTail.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("[data-act]");
      if (!b) return;
      if (b.getAttribute("data-act") === "close") closeFeed();
      else if (b.getAttribute("data-act") === "top") oScroller.scrollTo({ top: 0, behavior: "smooth" });
    });
    oNear = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) oAttach(en.target); else oDetach(en.target); });
    }, { root: oScroller, rootMargin: "150% 0px" });
    oActiveObs = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting && en.intersectionRatio >= 0.6) oSetActive(en.target); });
    }, { root: oScroller, threshold: [0.6] });
    oTailObs = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) oRequestMore(); });
    }, { root: oScroller, rootMargin: "200% 0px" });
    oTailObs.observe(oTail);

    oScroller.addEventListener("pointerdown", function (e) {
      if (e.button && e.button !== 0) return;
      if (e.target.closest("button, a, .text, .tail, .top")) return;
      var s = e.target.closest(".slide");
      if (!s || !s._item) return;
      oCancelPress();
      var p = { s: s, x: e.clientX, y: e.clientY, fired: false, ring: oRingAt(s, e.clientX, e.clientY) };
      p.timer = setTimeout(function () {
        if (oPress !== p) return;
        p.fired = true; oLastFire = Date.now();
        p.ring.classList.remove("on"); p.ring.classList.add("done");
        setTimeout(function () { if (p.ring.parentNode) p.ring.parentNode.removeChild(p.ring); }, 320);
        if (navigator.vibrate) { try { navigator.vibrate(18); } catch (err) {} }
        oSaveSlide(s);
      }, 450);
      oPress = p;
    });
    oScroller.addEventListener("pointermove", function (e) {
      if (!oPress || oPress.fired) return;
      if (Math.abs(e.clientX - oPress.x) > MOVE_TOL || Math.abs(e.clientY - oPress.y) > MOVE_TOL) oCancelPress();
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach(function (ev) {
      oScroller.addEventListener(ev, function () { if (oPress && !oPress.fired) oCancelPress(); else oPress = null; });
    });
    oScroller.addEventListener("scroll", function () { if (oPress && !oPress.fired) oCancelPress(); }, { passive: true });
    oScroller.addEventListener("contextmenu", function (e) { if (e.target.closest(".slide") && !e.target.closest("a, .text")) e.preventDefault(); });
    oScroller.addEventListener("click", function (e) {
      if (Date.now() - oLastFire < 700) return;
      if (e.target.closest("button, a, .text, .tail, .who, .top")) return;
      var s = e.target.closest(".slide");
      if (!s || s !== oActive) return;
      var v = oCurrentMedia(s);
      if (!v || v.tagName !== "VIDEO") return;
      if (v.paused) { v.play().catch(function () {}); s.classList.remove("paused"); }
      else { v.pause(); s.classList.add("paused"); }
    });
  }

  function openFeed() {
    if (!videoCount() && !isHomePath()) {
      toast("").set("X 홈에서 연 다음 영상 피드를 다시 눌러 주세요.", "err").close(4000);
      return;
    }
    ovMount();
    pageScrollY = window.scrollY || window.pageYOffset || 0;
    oNoMore = false; oMoreTries = 0; oLoadingMore = false;
    feedState.items.forEach(function (it) { if (it.hasVideo && !oSeen[it.id]) oAddSlide(it); });
    overlayOpen = true;
    ovHost.style.display = "block";
    oScroller.scrollTop = 0;
    oRenderTail("idle");
    oStartTick();
    var coachSeen = false;
    try { coachSeen = localStorage.getItem("xs.feed.coach") === "1"; } catch (e) {}
    oCoach.hidden = !!coachSeen;
    setTimeout(function () {
      if (!overlayOpen) return;
      if (!oActive) { var first = oScroller.querySelector(".slide"); if (first) oSetActive(first); }
    }, 90);
    if (videoCount() < 4) setTimeout(oRequestMore, 250);
  }
  function closeFeed() {
    if (!overlayOpen) return;
    overlayOpen = false;
    oCancelPress();
    if (ovHost) ovHost.style.display = "none";
    if (oScroller) Array.prototype.forEach.call(oScroller.querySelectorAll("video"), function (v) { v.pause(); });
    oStopTick();
    try { window.scrollTo(0, pageScrollY); } catch (e) {}
  }
  api.openFeed = openFeed;
  api.closeFeed = closeFeed;

  // X's own timeline videos must not play behind the overlay.
  document.addEventListener("play", function (e) {
    if (overlayOpen && e.target && e.target.tagName === "VIDEO") e.target.pause();
  }, true);
  document.addEventListener("visibilitychange", function () {
    if (!overlayOpen) return;
    if (document.hidden) Array.prototype.forEach.call(oScroller.querySelectorAll("video"), function (v) { v.pause(); });
    else if (oActive && !oActive.classList.contains("paused")) oPlayActive();
  });
  W.addEventListener("keydown", function (e) {
    if (overlayOpen && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeFeed(); }
  }, true);
  ready(function () {
    setTimeout(paintPill, 700);
    setInterval(paintPill, 1500);
  });

})();

