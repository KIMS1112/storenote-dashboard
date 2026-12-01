/* 매장경영노트 수익 대시보드 — v2 (그래프 중심)
   UI는 이 파일, 데이터는 data.json 입니다.
   data.json만 갱신해서 배포하면 웹·앱이 같은 내용을 표시합니다.
   원칙: 숫자와 그래프가 먼저, 설명 문단은 접어 둡니다(더보기). */
(function () {
  "use strict";

  var state = { data: null, view: "overview", channel: null, radarFilter: "all" };
  var STATUS = {
    operating: { label: "운영 중", color: "#0f9d58" },
    preparing: { label: "준비 중", color: "#f59e0b" },
    waiting: { label: "대기", color: "#64748b" }
  };
  var WEEK = ["일", "월", "화", "수", "목", "금", "토"];

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var main = $("#main");
  var nav = $("#nav");
  var mobileNav = $("#mobileNav");

  /* ---------------- 작은 도구 ---------------- */
  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function statusOf(key) { return STATUS[key] || STATUS.waiting; }
  function sum(a) { return a.reduce(function (x, y) { return x + y; }, 0); }
  function pad2(n) { return n < 10 ? "0" + n : String(n); }
  function won(n) {
    var v = Number(n || 0);
    return v.toLocaleString("ko-KR");
  }
  function num(v, digits) {
    if (v == null || v === "") return "—";
    var n = Number(v);
    if (isNaN(n)) return String(v);
    return digits ? n.toFixed(digits) : n.toLocaleString("ko-KR");
  }
  function pct1(v) { return (Math.round(Number(v || 0) * 1000) / 10).toFixed(1); }

  function toast(msg) {
    var t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(t._h);
    t._h = setTimeout(function () { t.classList.remove("show"); }, 2200);
  }

  /* 날짜: "2026-11-29 (일)" / "11.29" */
  function parseDay(s) {
    var m = /(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ""));
    if (!m) return null;
    return { y: +m[1], mo: +m[2], d: +m[3] };
  }
  function dayLabel(s) {
    var p = parseDay(s);
    if (!p) return "";
    var wd = WEEK[new Date(p.y, p.mo - 1, p.d).getDay()];
    return p.y + "-" + pad2(p.mo) + "-" + pad2(p.d) + " (" + wd + ")";
  }
  function shortDate(s) {
    var p = parseDay(s);
    return p ? p.mo + "/" + p.d : "";
  }
  function syncISO(d) {
    var s = (d.sync && (d.sync.last_synced_at || "")) || (d.meta && d.meta.updated_at) || "";
    return s;
  }

  /* 접어 둔 설명: 기본 화면에는 한 줄, 필요할 때만 펼침 */
  function more(text, label) {
    if (!text) return "";
    return '<details class="more"><summary>' + esc(label || "자세히") + '</summary><p>' + esc(text) + '</p></details>';
  }
  function noteList(items) {
    var list = (items || []).filter(Boolean);
    if (!list.length) return "";
    var head = list.slice(0, 2).map(function (n) { return "<li>" + esc(n) + "</li>"; }).join("");
    var rest = list.slice(2);
    return '<ul class="note-list">' + head + '</ul>' +
      (rest.length ? '<details class="more"><summary>+' + rest.length + '건 더보기</summary><ul class="note-list">' +
        rest.map(function (n) { return "<li>" + esc(n) + "</li>"; }).join("") + '</ul></details>' : "");
  }

  /* ---------------- 데이터 ---------------- */
  function loadData(bust) {
    var url = "./data.json" + (bust ? "?t=" + Date.now() : "");
    return fetch(url, { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(function(data){return window.ExistingProducts?ExistingProducts.prepare(data):data;});
  }

  function renderError(err) {
    main.innerHTML =
      '<div class="error-card"><h2>데이터를 불러오지 못했습니다</h2>' +
      '<p><code>data.json</code>을 읽을 수 없습니다. 같은 폴더에 <code>data.json</code>이 있는지 확인해 주세요.</p>' +
      '<p style="color:#94a3b8;font-size:12px">' + esc(err && err.message ? err.message : "") + '</p>' +
      '<button class="link-btn" id="retryBtn">다시 시도</button></div>';
    var b = $("#retryBtn");
    if (b) b.addEventListener("click", boot);
  }

  /* ---------------- 내비게이션 ---------------- */
  function renderNav() {
    var d = state.data;
    var overview = '<a class="nav-item' + (state.view === "overview" ? " is-active" : "") +
      '" href="#/overview" data-nav="overview"><span class="nav-dot" style="background:#0b1220"></span>' +
      '<span class="nav-name">통합 대시보드</span></a>';
    var navChannels = window.StoreRoom ? StoreRoom.ids.map(function(id){return d.channels.find(function(c){return c.id===id;}) || {id:id,name:StoreRoom.names[id],accent:'#526783',status:'waiting'};}) : d.channels;
    var items = navChannels.map(function (ch) {
      var st = statusOf(ch.status);
      return '<a class="nav-item' + (["channel","room","legacy"].includes(state.view) && state.channel === ch.id ? " is-active" : "") +
        '" href="#/' + esc(ch.id) + '">' +
        '<span class="nav-dot" style="background:' + esc(ch.accent) + '"></span>' +
        '<span class="nav-name">' + esc(ch.name) + '</span>' +
        '<span class="nav-state" style="background:' + st.color + '"></span></a>';
    }).join("");
    var radarN = radarOpenCount(d);
    var tools = '<a class="nav-item" href="#/strategy">디어러스 성장전략</a><a class="nav-item" href="#/sourcing">소싱·원가 한도</a><a class="nav-item" href="#/products">기존 판매상품 점검</a><div class="nav-label">도구</div><a class="nav-item" href="#/shorts">쇼츠 제작 작업실</a><a class="nav-item" href="#/automation">자동화 연결 현황</a>' +
      '<a class="nav-item' + (state.view === "radar" ? " is-active" : "") + '" href="#/radar">' +
      '<span class="nav-dot" style="background:#e11d48"></span><span class="nav-name">수익화 레이더</span>' +
      (radarN ? '<span class="nav-count">' + radarN + '</span>' : '') + '</a>' +
      '<a class="nav-item' + (state.view === "board" ? " is-active" : "") + '" href="#/board">' +
      '<span class="nav-dot" style="background:#2563eb"></span><span class="nav-name">진행 작업 보드</span>' +
      (boardCount(d, "doing") ? '<span class="nav-count">' + boardCount(d, "doing") + '</span>' : '') + '</a>' +
      '<a class="nav-item" href="./generator.html">' +
      '<span class="nav-dot" style="background:#f97316"></span><span class="nav-name">상세·마진 생성기</span>' +
      '<span class="nav-ext">↗</span></a>';
    nav.innerHTML = '<div class="nav-label">통합</div>' + overview +
      '<div class="nav-label">채널</div>' + items + tools;

    mobileNav.innerHTML =
      '<a class="m-pill' + (state.view === "overview" ? " is-active" : "") + '" href="#/overview">통합</a>' +
      '<a class="m-pill' + (state.view === "radar" ? " is-active" : "") + '" href="#/radar">레이더</a>' +
      '<a class="m-pill' + (state.view === "board" ? " is-active" : "") + '" href="#/board">작업 보드</a>' +
      '<a class="m-pill" href="#/strategy">성장전략</a><a class="m-pill" href="#/sourcing">소싱·원가</a><a class="m-pill" href="#/products">판매상품 점검</a><a class="m-pill" href="#/shorts">쇼츠 제작</a><a class="m-pill" href="./generator.html">마진 생성기</a>' +
      navChannels.map(function (ch) {
        return '<a class="m-pill' + (["channel","room","legacy"].includes(state.view) && state.channel === ch.id ? " is-active" : "") +
          '" href="#/' + esc(ch.id) + '"><span class="nav-dot" style="background:' + esc(ch.accent) + '"></span>' +
          esc(ch.name) + '</a>';
      }).join("");
  }

  function parseHash() {
    var h = (location.hash || "#/overview").replace(/^#\/?/, "");
    if (h === 'reports') return {view:'reports'};
    if (h.split('?')[0] === 'products') return {view:'products'};
    if (h === 'sourcing') return {view:'sourcing'};
    if (h === 'strategy') return {view:'strategy'};
    if (h === 'shorts') return {view:'shorts'};
    if (h === 'automation') return {view:'automation'};
    if (h.indexOf('legacy/') === 0) return {view:'legacy',id:h.split('/')[1]};
    if (window.StoreRoom && window.StoreRoom.ids.indexOf(h)>=0) return {view:'room',id:h};
    if (!h || h === "overview") return { view: "overview", id: null };
    if (h === "radar") return { view: "radar", id: null };
    if (h === "board") return { view: "board", id: null };
    var found = state.data.channels.some(function (c) { return c.id === h; });
    return found ? { view: "channel", id: h } : { view: "overview", id: null };
  }

  function route() {
    var r = parseHash();
    state.view = r.view;
    state.channel = r.id;
    renderNav();
    document.querySelectorAll('canvas').forEach(function(c){if(c._observer)c._observer.disconnect();});
    if (r.view === "overview" && window.StoreRoom) {main.innerHTML=StoreRoom.overview(state.data);StoreRoom.bind(state.data);main.insertAdjacentHTML('afterbegin','<p><a class="cr-primary-btn" href="#/strategy">DearUs · 매출 목표와 사업 실행안 보기 →</a></p>');}
    else if (r.view === 'room') {main.innerHTML=StoreRoom.channel(state.data,r.id);StoreRoom.bind(state.data,r.id);if(window.CommerceRoom&&['smartstore','coupang','forest'].indexOf(r.id)>=0)CommerceRoom.mount(main,r.id,state.data);}
    else if (r.view === 'automation') main.innerHTML='<p><a class="cr-primary-btn" href="#/shorts">쇼츠 제작·자동화 작업실 열기</a></p>'+StoreRoom.automation();
    else if (r.view === 'products') ExistingProducts.mount(main);
    else if (r.view === 'sourcing') MarginRoom.mount(main);
    else if (r.view === 'strategy') StrategyRoom.mount(main);
    else if (r.view === 'shorts') ShortsRoom.mount(main);
    else if (r.view === 'reports') renderOverview();
    else if (r.view === 'legacy') renderChannel(state.data.channels.filter(function(c){return c.id===r.id;})[0]);
    else if (r.view === "overview") renderOverview();
    else if (r.view === "radar") renderRadar();
    else if (r.view === "board") renderBoard();
    else renderChannel(state.data.channels.filter(function (c) { return c.id === r.id; })[0]);
    window.scrollTo(0, 0);
  }

  /* ---------------- 차트 ---------------- */
  var CH = { W: 720, H: 200 };

  function chartCfg(h) {
    var compact = window.innerWidth <= 720;
    return {
      W: CH.W, H: h || CH.H,
      L: compact ? 50 : 44, R: 12, T: 14, B: compact ? 34 : 26,
      fs: compact ? 17 : 11,
      stride: compact ? 3 : 2,
      dot: compact ? 4.4 : 3,
      stroke: compact ? 3.2 : 2.2
    };
  }

  function niceMax(v) {
    if (!(v > 0)) return 1;
    var pow = Math.pow(10, Math.floor(Math.log10(v)));
    var n = v / pow;
    var steps = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
    for (var i = 0; i < steps.length; i++) { if (n <= steps[i]) return steps[i] * pow; }
    return 10 * pow;
  }

  function chartGrid(c, max) {
    var ih = c.H - c.T - c.B, out = "";
    [0, 0.5, 1].forEach(function (t) {
      var y = c.T + ih - ih * t;
      out += '<line x1="' + c.L + '" x2="' + (c.W - c.R) + '" y1="' + y + '" y2="' + y +
        '" stroke="' + (t === 0 ? "#dbe1ea" : "#eef1f6") + '" stroke-width="1"/>' +
        '<text x="' + (c.L - 8) + '" y="' + (y + c.fs * 0.36) + '" text-anchor="end" font-size="' + c.fs + '" fill="#9aa6b8">' +
        won(Math.round(max * t)) + '</text>';
    });
    return out;
  }

  function xLabels(c, labels, stride) {
    return labels.map(function (l, i) {
      if (i % stride) return "";
      return '<text x="' + c._x(i).toFixed(1) + '" y="' + (c.H - c.fs * 0.6) + '" text-anchor="middle" font-size="' +
        c.fs + '" fill="#8c99ab">' + esc(l) + '</text>';
    }).join("");
  }

  /* 여러 줄 추이(방문자 · 조회수처럼 단위가 같은 값) */
  function multiLineChart(cfg) {
    var c = chartCfg(cfg.h);
    var series = cfg.series || [];
    var all = [];
    series.forEach(function (s) {
      s.values.forEach(function (v) { if (v != null) all.push(Number(v)); });
    });
    var max = niceMax((all.length ? Math.max.apply(null, all) : 1) * 1.05);
    var iw = c.W - c.L - c.R, ih = c.H - c.T - c.B;
    var n = cfg.labels.length;
    var step = n > 1 ? iw / (n - 1) : 0;
    c._x = function (i) { return c.L + step * i; };

    var body = series.map(function (s) {
      var pts = s.values.map(function (v, i) {
        var val = v == null ? null : Number(v);
        return val == null ? null : [c.L + step * i, c.T + ih - (val / max) * ih];
      }).filter(Boolean);
      if (!pts.length) return "";
      var line = pts.map(function (p, i) { return (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1); }).join(" ");
      var dots = pts.map(function (p, i) {
        return '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="' + c.dot +
          '" fill="#fff" stroke="' + esc(s.color) + '" stroke-width="' + (c.stroke * 0.72).toFixed(1) + '"></circle>';
      }).join("");
      return '<path d="' + line + '" fill="none" stroke="' + esc(s.color) + '" stroke-width="' + c.stroke +
        '" stroke-linejoin="round" stroke-linecap="round"/>' + dots;
    }).join("");

    return '<div class="chart-wrap"><svg class="chart" viewBox="0 0 ' + c.W + ' ' + c.H +
      '" role="img" aria-label="' + esc(cfg.title || "추이") + '">' +
      chartGrid(c, max) + body + xLabels(c, cfg.labels, c.stride) + '</svg></div>';
  }

  /* 작은 일별 막대(노출·클릭·광고비) — 카드 안에 3줄로 쌓습니다 */
  function miniBars(cfg) {
    var W = 420, H = 66, T = 6, B = 16;
    var vals = (cfg.values || []).map(function (v) { return v == null ? null : Number(v); });
    var max = 1;
    vals.forEach(function (v) { if (v != null && v > max) max = v; });
    var n = vals.length || 1;
    var slot = W / n, bw = Math.max(3, slot * 0.54);
    var ih = H - T - B;
    var bars = vals.map(function (v, i) {
      if (v == null) return "";
      var h = v <= 0 ? 1.6 : Math.max(2.5, (v / max) * ih);
      var x = slot * i + (slot - bw) / 2, y = H - B - h;
      return '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + h.toFixed(1) +
        '" rx="1.6" fill="' + esc(cfg.color) + '" opacity="' + (v <= 0 ? 0.22 : 0.92) + '"><title>' +
        esc((cfg.labels || [])[i] || "") + " · " + num(v) + esc(cfg.unit || "") + '</title></rect>';
    }).join("");
    var labels = (cfg.labels || []).map(function (l, i) {
      return '<text x="' + (slot * i + slot / 2).toFixed(1) + '" y="' + (H - 3) + '" text-anchor="middle" font-size="10.5" fill="#9aa6b8">' +
        esc(l) + '</text>';
    }).join("");
    return '<svg class="mr-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(cfg.title || "") + '">' +
      '<line x1="0" x2="' + W + '" y1="' + (H - B) + '" y2="' + (H - B) + '" stroke="#e4e9f0" stroke-width="1"/>' +
      bars + labels + '</svg>';
  }

  function donut(segments, centerValue, centerLabel) {
    var size = 128, r = 48, c = 2 * Math.PI * r, gap = 2;
    var total = sum(segments.map(function (s) { return s.value; })) || 1;
    var offset = 0;
    var arcs = segments.map(function (s) {
      var len = (s.value / total) * c;
      var dash = Math.max(len - gap, 0.6) + " " + (c - Math.max(len - gap, 0.6));
      var el = '<circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r +
        '" fill="none" stroke="' + s.color + '" stroke-width="14" stroke-linecap="butt"' +
        ' stroke-dasharray="' + dash + '" stroke-dashoffset="' + (-offset) + '"' +
        ' transform="rotate(-90 ' + size / 2 + ' ' + size / 2 + ')"></circle>';
      offset += len;
      return el;
    }).join("");
    return '<div class="donut" style="width:' + size + 'px;height:' + size + 'px">' +
      '<svg viewBox="0 0 ' + size + ' ' + size + '" width="' + size + '" height="' + size + '">' +
      '<circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" fill="none" stroke="#eff2f7" stroke-width="14"></circle>' +
      arcs + '</svg>' +
      '<div class="donut-center"><strong>' + esc(centerValue) + '</strong><span>' + esc(centerLabel) + '</span></div></div>';
  }

  function ring(pct, color) {
    var size = 82, r = 33, c = 2 * Math.PI * r;
    var dash = (pct / 100) * c;
    return '<div class="ring-wrap" style="width:' + size + 'px;height:' + size + 'px">' +
      '<svg viewBox="0 0 82 82" width="' + size + '" height="' + size + '">' +
      '<circle cx="41" cy="41" r="' + r + '" fill="none" stroke="#eef1f6" stroke-width="8"></circle>' +
      '<circle cx="41" cy="41" r="' + r + '" fill="none" stroke="' + color + '" stroke-width="8" stroke-linecap="round"' +
      ' stroke-dasharray="' + dash + ' ' + (c - dash) + '" transform="rotate(-90 41 41)"></circle></svg>' +
      '<div class="ring-center"><strong>' + pct + '%</strong><span>준비도</span></div></div>';
  }

  /* ---------------- 공통 컴포넌트 ---------------- */
  function statCell(label, value, unit) {
    return '<div class="ss-cell"><span>' + esc(label) + '</span><b>' + esc(value) +
      (unit && value !== "—" ? '<small>' + esc(unit) + '</small>' : '') + '</b></div>';
  }
  function statStrip(cells) {
    return '<div class="stat-strip">' + cells.join("") + '</div>';
  }
  function legend(series) {
    return '<div class="chart-legend">' + series.map(function (s) {
      return '<span class="lg"><i style="background:' + esc(s.color) + '"></i>' + esc(s.label) + '</span>';
    }).join("") + '</div>';
  }
  function hbars(items, opts) {
    var max = 1;
    items.forEach(function (it) { if (Math.abs(Number(it.value)) > max) max = Math.abs(Number(it.value)); });
    var rows = items.map(function (it) {
      var v = Number(it.value) || 0;
      var w = Math.max(v > 0 ? 2 : 0, (Math.abs(v) / max) * 100);
      return '<div class="hb-row">' +
        '<span class="hb-label">' + esc(it.label) + (it.state ? '<small>' + esc(it.state) + '</small>' : '') + '</span>' +
        '<span class="hb-track"><i class="hb-fill" style="width:' + w.toFixed(1) + '%;background:' + esc(it.color || "#94a3b8") + '"></i></span>' +
        '<b class="hb-value">' + (it.text != null ? esc(it.text) : won(v) + (opts && opts.unit ? opts.unit : "")) + '</b></div>';
    }).join("");
    return '<div class="hbars">' + rows + '</div>';
  }
  function openPanel(title, sub, tools, body, cls) {
    return '<section class="panel' + (cls ? " " + cls : "") + '">' +
      '<div class="panel-head"><div class="ph-main"><h2>' + title + '</h2>' +
      (sub ? '<p>' + sub + '</p>' : '') + '</div>' +
      (tools ? '<div class="panel-tools">' + tools + '</div>' : '') + '</div>' + body + '</section>';
  }

  /* ---------------- 판매 데이터 가공 ---------------- */
  function account(d, id) {
    var list = (d.sales && d.sales.accounts) || [];
    return list.filter(function (a) { return a.id === id; })[0] || null;
  }
  function blogAvg(d) {
    var bs = d.blog_stats;
    if (!bs || !bs.visitors) return "—";
    return bs.visitors.avg != null ? bs.visitors.avg : "—";
  }
  function adsData(d) {
    var a = d.coupang_ads;
    if (a && a.labels && a.labels.length) return a;
    var sp = ((d.fruitAutomation || {}).adSpend || {}).total;
    return {
      caption: "이번 달 광고비", labels: [], impressions: [], clicks: [], spend: [],
      totals: { spend: sp == null ? null : sp, clicks: null, impressions: null, ctr: null },
      note: "일별 자료가 아직 data.json에 없어 누계만 표시합니다."
    };
  }
  function pipelineData(d) {
    if (d.revenue_pipeline && d.revenue_pipeline.items) return d.revenue_pipeline;
    return {
      items: [{ label: "실현 수익", value: 5836, state: "실현", color: "#03c75a", note: "" }],
      note: ""
    };
  }

  /* ---------------- 통합 대시보드 ---------------- */
  function kpiGrid(d) {
    var list = d.kpis || [];
    if (!list.length) return "";
    return '<div class="kpi-grid">' + list.slice(0, 4).map(function (k) {
      return '<div class="kpi" style="--kpi-accent:' + esc(k.accent) + '">' +
        '<div class="kpi-label">' + esc(k.label) + '</div>' +
        '<div class="kpi-value">' + esc(k.value) + '<span class="unit">' + esc(k.unit) + '</span></div>' +
        '<div class="kpi-sub">' + esc(k.sub) + '</div></div>';
    }).join("") + '</div>';
  }

  function blogCard(d) {
    var bs = d.blog_stats;
    if (!bs) return "";
    var v = bs.visitors, w = bs.views;
    var body = statStrip([
      statCell("일평균 방문", v.avg, "명"),
      statCell("14일 방문", won(v.sum), "명"),
      statCell("어제", won(v.last), "명")
    ]) +
      multiLineChart({
        labels: bs.labels, h: 190,
        series: [
          { label: v.label, color: v.color, values: v.values },
          { label: "조회수", color: w.color, values: w.values }
        ],
        title: "블로그 방문자·조회수 추이"
      }) +
      legend([{ label: "방문자", color: v.color }, { label: "조회수", color: w.color }]) +
      more(v.note + " / " + w.note, "수치 출처");
    return openPanel("블로그 방문자 · 조회수", esc(bs.period) + " · 일별",
      '<span class="chip">14일 조회 ' + won(w.sum) + '회</span>', body);
  }

  function adsCard(d) {
    var a = adsData(d);
    var t = a.totals || {};
    var today = a.today || null;
    var rows = "";
    if (a.labels && a.labels.length) {
      rows = '<div class="mini-rows">' +
        '<div class="mini-row"><span class="mr-label">노출</span><span class="mr-chart">' +
        miniBars({ labels: a.labels, values: a.impressions, color: "#fbbf24", unit: "회", title: "일별 노출" }) +
        '</span><b class="mr-value">' + num(t.impressions) + '<small>회</small></b></div>' +
        '<div class="mini-row"><span class="mr-label">클릭</span><span class="mr-chart">' +
        miniBars({ labels: a.labels, values: a.clicks, color: "#f97316", unit: "회", title: "일별 클릭" }) +
        '</span><b class="mr-value">' + num(t.clicks) + '<small>회</small></b></div>' +
        '<div class="mini-row"><span class="mr-label">광고비</span><span class="mr-chart">' +
        miniBars({ labels: a.labels, values: a.spend, color: "#ea580c", unit: "원", title: "일별 광고비" }) +
        '</span><b class="mr-value">' + num(t.spend) + '<small>원</small></b></div>' +
        '</div>';
    }
    var body = statStrip([
      statCell("누계 집행", num(t.spend), "원"),
      statCell("오늘", today ? num(today.spend) : "—", "원"),
      statCell("클릭", num(t.clicks), "회")
    ]) + rows + more(a.note, "집계 기준");
    return openPanel("쿠팡 광고 성과", esc(a.caption || ""),
      '<span class="chip' + (today && today.spend > 0 ? " live-chip" : "") + '">오늘 ' + (today ? won(today.spend) : "—") + '원</span>', body);
  }

  /* 상품별 예상 마진율 — 판매가 대비 순익률 */
  function marginCard(d) {
    var fa = d.fruitAutomation;
    if (!fa || !fa.simulation || !fa.simulation.length) return "";
    var bySku = {};
    fa.simulation.forEach(function (r) {
      var key = r.sku || r.name;
      if (!bySku[key]) bySku[key] = { name: r.name, unit: r.unit || "", ss: null, cp: null };
      var v = Math.round(Number(r.marginRate) * 1000) / 10;
      if (r.channel === "coupang") bySku[key].cp = v; else bySku[key].ss = v;
    });
    var rows = Object.keys(bySku).map(function (k) { return bySku[k]; });
    rows.sort(function (a, b) { return Math.max(b.ss || 0, b.cp || 0) - Math.max(a.ss || 0, a.cp || 0); });
    var top = rows.slice(0, 8);
    var max = 1;
    rows.forEach(function (r) { max = Math.max(max, r.ss || 0, r.cp || 0); });
    var body = '<div class="mg-list">' + top.map(function (r) {
      var unitParts = String(r.unit || "").split("/").map(function (s) { return s.trim(); }).filter(Boolean);
      var nm = String(r.name || "");
      unitParts.forEach(function (p) {
        nm = nm.split(p).join(" ");
      });
      nm = nm.replace(/\s+/g, " ").trim();
      var label = shortFruit(nm) || r.name;
      return '<div class="mg-row">' +
        '<span class="mg-name">' + esc(label) + (unitParts.length ? '<small>' + esc(unitParts.join(" · ")) + '</small>' : '') + '</span>' +
        '<span class="mg-bars">' +
        '<i class="mg-bar ss" style="width:' + ((r.ss || 0) / max * 100).toFixed(1) + '%" title="스마트스토어 ' + (r.ss == null ? "—" : r.ss + "%") + '"></i>' +
        '<i class="mg-bar cp" style="width:' + ((r.cp || 0) / max * 100).toFixed(1) + '%" title="쿠팡 ' + (r.cp == null ? "—" : r.cp + "%") + '"></i>' +
        '</span>' +
        '<b class="mg-val">' + (r.ss == null ? "—" : r.ss + "%") + '<small>' + (r.cp == null ? "—" : r.cp + "%") + '</small></b></div>';
    }).join("") + '</div>' +
      '<div class="chart-legend"><span class="lg"><i style="background:#03c75a"></i>스마트스토어</span>' +
      '<span class="lg"><i style="background:#f97316"></i>쿠팡</span>' +
      '<span class="lg muted">오른쪽 작은 숫자 = 쿠팡</span></div>' +
      '<p class="chart-note">공급가(택배 포함)·수수료 기준 예상치 · 광고비 제외 · 마진 상위 8개</p>';
    return openPanel("상품별 마진율", "판매가 대비 순익률(예상)",
      '<span class="chip">' + rows.length + '개 옵션</span>', body, "panel-margin");
  }

  function revenueCard(d) {
    var rp = pipelineData(d);
    var items = rp.items || [];
    var confirmed = 0, pending = 0;
    items.forEach(function (it) {
      if (it.state === "대기") pending += Number(it.value) || 0;
      else confirmed += Number(it.value) || 0;
    });
    var body = '<div class="rev-sum">' +
      '<div><span>실현 · 매출</span><b>' + won(confirmed) + '<small>원</small></b></div>' +
      '<div><span>대기</span><b class="pend">' + won(pending) + '<small>원</small></b></div>' +
      '</div>' +
      hbars(items.map(function (it) {
        return { label: it.label, value: it.value, state: it.state, color: it.color };
      }), { unit: "원" }) +
      (rp.note ? '<p class="chart-note">' + esc(rp.note) + '</p>' : "");
    return openPanel("수익 파이프라인", "애드포스트 · 브랜드커넥트 · 판매",
      '<a class="chip season-more" href="#/brandconnect" data-nav="brandconnect">채널별 →</a>', body);
  }

  function productRows(d) {
    var ss = account(d, "smartstore");
    var cp = account(d, "coupang");
    var list = (ss && ss.products) || (cp && cp.products) || [];
    var cpNames = ((cp && cp.products) || []).map(function (p) { return p.name.replace(/\s/g, ""); });
    return list.map(function (p) {
      var onCoupang = cpNames.indexOf(p.name.replace(/\s/g, "")) !== -1;
      var on = p.status === "판매중";
      return '<tr>' +
        '<td class="p-name"><b>' + esc(p.name) + '</b>' + (onCoupang ? '<span class="p-tag cp">쿠팡</span>' : '') + '</td>' +
        '<td class="p-spec">' + esc(p.spec || "-") + '</td>' +
        '<td class="p-price">' + won(p.price) + '원</td>' +
        '<td><span class="p-state ' + (on ? "on" : "off") + '">' + esc(p.status) + '</span></td></tr>';
    }).join("");
  }

  function productsCard(d) {
    var rows = productRows(d);
    if (!rows) return "";
    var ss = account(d, "smartstore"), cp = account(d, "coupang");
    var nSs = ss ? ss.products.length : 0, nCp = cp ? cp.products.length : 0;
    var body = '<div class="p-table-wrap"><table class="p-table p-table-v2"><thead><tr>' +
      '<th>품목</th><th>규격</th><th>판매가</th><th>상태</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="chart-note">스마트스토어 ' + nSs + '종 · 쿠팡 ' + nCp + '종(18개 옵션) 판매중</p>';
    return openPanel("상품 · 판매가", "판매중 6종",
      '<a class="chip season-more" href="#/forest" data-nav="forest">모두의 숲 →</a>', body);
  }

  function alertsCard(d) {
    var list = d.alerts || [];
    if (!list.length) return "";
    var body = '<div class="al-list">' + list.map(function (a) {
      var tone = a.tone === "now" ? "now" : a.tone === "decide" ? "decide" : "today";
      var ch = (d.channels || []).filter(function (c) { return c.id === a.channel; })[0] || {};
      return '<a class="al-row" href="#/' + esc(a.channel) + '">' +
        '<span class="al-prio ' + tone + '">' + esc(a.priority) + '</span>' +
        '<span class="al-body"><b>' + esc(a.title) + '</b><span>' + esc(a.detail) + '</span></span>' +
        '<span class="al-ch"><i style="background:' + esc(ch.accent || "#94a3b8") + '"></i>' + esc(ch.name || "") + '</span>' +
        '</a>';
    }).join("") + '</div>';
    return openPanel("지금 확인할 일", "결정·확인이 필요한 " + list.length + "건",
      '<span class="chip">' + list.length + '건</span>', body);
  }

  function updatesCard(d) {
    var list = d.updates || [];
    if (!list.length) return "";
    var chip = { done: ["완료", "done"], waiting: ["대기", "waiting"], scheduled: ["예약", "scheduled"] };
    function row(u) {
      var c = chip[u.state] || chip.done;
      var ch = (d.channels || []).filter(function (x) { return x.id === u.channel; })[0] || {};
      return '<div class="up-row" style="--c:' + esc(ch.accent || "#94a3b8") + '">' +
        '<span class="up-time">' + esc(u.time) + '</span>' +
        '<span class="up-dot"></span>' +
        '<span class="up-body"><b>' + esc(u.title) + '</b><span>' + esc(u.detail) + '</span></span>' +
        '<span class="upd-state ' + c[1] + '">' + c[0] + '</span></div>';
    }
    var head = list.slice(0, 4).map(row).join("");
    var rest = list.slice(4);
    var body = '<div class="up-list">' + head + '</div>' +
      (rest.length ? '<details class="more"><summary>이전 동기화 ' + rest.length + '건</summary><div class="up-list">' +
        rest.map(row).join("") + '</div></details>' : "");
    return openPanel("최근 동기화", "동기화 " + esc((d.sync || {}).last_synced_label || "—"),
      '<span class="chip">' + esc((d.sync || {}).schedule || "") + '</span>', body);
  }

  function channelsCard(d) {
    var rows = d.channels.map(function (ch) {
      var st = statusOf(ch.status);
      return '<a class="row-item" href="#/' + esc(ch.id) + '">' +
        '<div class="row-name"><span class="ch-dot" style="background:' + esc(ch.accent) + '"></span><span>' + esc(ch.name) + '</span></div>' +
        '<div class="bar" style="--c:' + esc(ch.accent) + '"><i style="width:' + ch.progress + '%"></i></div>' +
        '<div class="row-pct">' + ch.progress + '%</div>' +
        '<div><span class="row-state"><i style="background:' + st.color + '"></i>' + st.label + '</span></div>' +
        '</a>';
    }).join("");
    var autoOn = (d.automation && d.automation.running) || 0;
    var body = '<div class="rows">' + rows + '</div>' +
      '<p class="chart-note">' + esc((d.automation && d.automation.detail) || "") + '</p>';
    return openPanel("채널 준비도", "수익화까지 얼마나 왔는지",
      '<span class="chip operating"><span class="d" style="background:#0f9d58"></span>자동 ' + autoOn + '개</span>', body, "v2-block");
  }

  /* ---------------- v3: 목표 · 상품 · 채널 액션 ---------------- */
  function goalCard(d) {
    var g = d.goal;
    if (!g || !g.target) return "";
    var target = Number(g.target) || 0;
    var cur = Number(g.current) || 0;
    var pct = target ? Math.min(100, (cur / target) * 100) : 0;
    var pctLabel = pct >= 10 ? (Math.round(pct * 10) / 10).toFixed(1) : (Math.round(pct * 100) / 100).toFixed(2);
    var dd = ddayOf(g.deadline || "2026-12-21");
    var cells = [
      { label: "남은 날", value: (g.days_left != null ? g.days_left + "일" : ddayLabel(dd)) },
      { label: "하루 필요", value: won(g.per_day) + "원" },
      { label: "실현 수익", value: won(((d.blog_stats || {}).revenue || {}).balance) + "원" },
      { label: "지급 대기", value: won(((d.revenue_pipeline || {}).items || []).filter(function (x) { return x.state === "대기"; }).reduce(function (a, x) { return a + (Number(x.value) || 0); }, 0)) + "원" }
    ].map(function (c) {
      return '<div class="goal-cell"><span>' + esc(c.label) + '</span><b>' + esc(c.value) + '</b></div>';
    }).join("");
    var body =
      '<div class="goal-top"><div class="goal-num"><b>' + won(cur) + '</b><span>원</span>' +
      '<em>/ ' + won(target) + '원 목표</em></div>' +
      '<strong>' + pctLabel + '%</strong></div>' +
      '<div class="goal-track"><i style="width:' + Math.max(pct, 0.6).toFixed(2) + '%"></i></div>' +
      '<div class="goal-cells">' + cells + '</div>' +
      (g.note ? '<p class="goal-note">' + esc(g.note) + '</p>' : "");
    return openPanel(esc(g.label || "목표"), esc(g.period || "") + (dd == null ? "" : " · " + ddayLabel(dd)),
      '<span class="chip goal-chip">' + esc(g.current_label || "") + '</span>', body, "panel-goal");
  }

  var CH_COLOR = { "스마트스토어": "#03c75a", "쿠팡": "#f97316" };

  function productsGrid(d) {
    var sp = d.shop_products;
    if (!sp || !sp.items || !sp.items.length) return "";
    var cards = sp.items.map(function (p) {
      var first = (p.channels || [])[0] || {};
      var chRows = (p.channels || []).map(function (c) {
        if(!c.url)return '<span class="pc-ch" aria-disabled="true"><span>'+esc(c.label)+' · 판매 링크 확인 필요</span><small>관리번호 '+esc(c.sellerProductId)+'</small></span>';
        return '<a class="pc-ch" href="' + esc(c.url) + '" target="_blank" rel="noopener">' +
          '<i class="pc-dot" style="background:' + esc(CH_COLOR[c.label] || "#94a3b8") + '"></i>' +
          '<span>' + esc(c.label) + '</span><b>' + esc(c.price) + '</b><em>↗</em></a>';
      }).join("");
      var tags = (p.tags || []).map(function (t) {
        var cls = t.indexOf("신규") === 0 ? "new" : t.indexOf("리뷰") === 0 ? "event" : t.indexOf("재고") === 0 ? "warn" : "iw";
        return '<span class="pc-tag ' + cls + '">' + esc(t) + '</span>';
      }).join("");
      return '<article class="prod-card">' +
        '<a class="pc-img" href="' + esc(first.url || "#") + '" target="_blank" rel="noopener" aria-label="' + esc(p.name) + ' 판매페이지">' +
        '<img src="' + esc(p.img) + '" alt="' + esc(p.name) + '" loading="lazy" width="480" height="480">' +
        '</a>' +
        '<div class="pc-body"><h3>' + esc(p.name) + '</h3>' +
        '<p class="pc-spec">' + esc(p.spec) + '</p>' +
        '<div class="pc-tags">' + tags + '</div>' +
        '<div class="pc-chs">' + chRows + '</div></div></article>';
    }).join("");
    var nSs = 0, nCp = 0;
    sp.items.forEach(function (p) {
      (p.channels || []).forEach(function (c) {
        if (c.label === "스마트스토어") nSs++;
        if (c.label === "쿠팡") nCp++;
      });
    });
    return openPanel("상품 · 판매 링크", "카드를 누르면 판매페이지가 바로 열립니다",
      '<span class="chip">스마트스토어 ' + nSs + '</span><span class="chip">쿠팡 ' + nCp + '</span>',
      '<div class="prod-grid">' + cards + '</div>', "panel-products");
  }

  function channelActions(d) {
    var list = d.channel_actions || [];
    if (!list.length) return "";
    var rows = list.map(function (c) {
      var btns = (c.links || []).map(function (l, i) {
        return '<a class="ca-btn' + (i === 0 ? " primary" : "") + '" href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.label) + ' ↗</a>';
      }).join("");
      return '<div class="ca-row" style="--c:' + esc(c.accent) + '">' +
        '<span class="ca-mark"></span>' +
        '<div class="ca-main"><b>' + esc(c.name) + '</b><span>' + esc(c.today) + '</span>' +
        (c.detail ? '<small>' + esc(c.detail) + '</small>' : '') + '</div>' +
        '<div class="ca-btns">' + btns + '</div></div>';
    }).join("");
    return openPanel("채널별 오늘 · 바로가기", "채널·게시물·관리 화면으로 바로 이동",
      '<span class="chip">' + list.length + '개 채널</span>', '<div class="ca-list">' + rows + '</div>', "panel-channels");
  }

  function todayActions(d) {
    var list = d.today_actions || [];
    if (!list.length) return "";
    var rows = list.map(function (t) {
      var ch = (d.channels || []).filter(function (x) { return x.id === t.channel; })[0] || {};
      var done = t.state === "done";
      var tag = done ? '<span class="ta-state done">완료</span>' : '<span class="ta-state waiting">진행</span>';
      var inner = '<span class="ta-time">' + esc(t.time) + '</span>' +
        '<span class="ta-dot" style="background:' + esc(ch.accent || "#94a3b8") + '"></span>' +
        '<span class="ta-body"><b>' + esc(t.title) + '</b><span>' + esc(t.detail) + '</span></span>' + tag +
        (t.url ? '<span class="ta-go">↗</span>' : "");
      return t.url ? '<a class="ta-row" href="' + esc(t.url) + '" target="_blank" rel="noopener">' + inner + '</a>'
        : '<div class="ta-row">' + inner + '</div>';
    }).join("");
    return openPanel("오늘 한 일", "신상품 · 리뷰 이벤트 · 게시물",
      '<span class="chip">' + list.length + '건</span>', '<div class="ta-list">' + rows + '</div>');
  }

  function renderOverview() {
    var d = state.data;
    var orders = (d.sales && d.sales.new_orders_total) || 0;
    var avg = blogAvg(d);
    var rev = Number(((d.blog_stats || {}).revenue || {}).balance) || 0;
    var line = "주문 " + orders + "건 · 실현 " + won(rev) + "원 · 방문 " + avg + "명/일";
    main.innerHTML =
      '<div class="page-head v2-head">' +
      '<div class="page-eyebrow"><span class="live"></span>통합 대시보드 · ' + esc(dayLabel(syncISO(d))) + '</div>' +
      '<h1>수익 한눈에</h1>' +
      '<p>' + esc(line) + '</p></div>' +
      goalCard(d) +
      kpiGrid(d) +
      productsGrid(d) +
      '<div class="grid grid-2 v2-row">' + channelActions(d) + todayActions(d) + '</div>' +
      '<div class="grid grid-2 v2-row">' + revenueCard(d) + marginCard(d) + '</div>' +
      '<div class="grid grid-2 v2-row">' + blogCard(d) + adsCard(d) + '</div>' +
      alertsCard(d) +
      updatesCard(d) +
      '<div class="grid grid-2 v2-row v2-last">' + radarSection(d, { compact: true }) + seasonSection(d, { compact: true }) + '</div>' +
      foot();
    bindLinks();
  }

  /* ---------------- 판매 · 주문 (모두의 숲) ---------------- */
  function salesSection(d) {
    var s = d.sales;
    if (!s) return "";
    var sync = d.sync || {};
    var live = s.new_orders_total > 0;
    var accounts = (s.accounts || []).map(function (a) {
      return '<div class="acct-line" style="--c:' + esc(a.accent) + '">' +
        '<span class="acct-mark" style="background:' + esc(a.accent) + '">' + esc(a.name.slice(0, 1)) + '</span>' +
        '<div class="acct-id"><b>' + esc(a.name) + '</b><span>' + esc(a.platform) + '</span></div>' +
        '<div class="acct-nums">' +
        '<span>오늘 주문 <b>' + won(a.orders.new_today) + '</b></span>' +
        '<span>오늘 매출 <b>' + won(a.revenue.today) + '</b></span>' +
        '<span>배송준비 <b>' + a.orders.prepare + '</b></span>' +
        '<span>배송중 <b>' + a.orders.shipping + '</b></span>' +
        '</div>' +
        (live ? '<span class="sale-badge live"><span class="bdot"></span>신규 ' + a.orders.new_today + '건</span>' : '') +
        '</div>';
    }).join("");
    var body =
      '<div class="sale-banner ' + (live ? "is-live" : "is-idle") + '">' +
      '<span class="sb-dot"></span><div class="sb-body"><b>' + esc(s.alert.badge) + '</b>' +
      '<p>' + esc(s.alert.detail) + '</p></div>' +
      '<span class="sb-total">오늘 <b>' + won(s.new_orders_total) + '건</b></span></div>' +
      '<div class="acct-grid">' + accounts + '</div>' +
      '<div class="sync-line">동기화 ' + esc(sync.last_synced_label || "—") + ' · 조회 화면 10곳' +
      ((sync.sources && sync.sources.length) ? ' (스마트스토어센터·쿠팡 윙·광고센터·블로그 통계·애드포스트·크리에이터샵·브랜드커넥트)' : '') + '</div>';
    return openPanel("판매 · 주문", "스마트스토어(모두의 숲) · 쿠팡(디어러스)",
      '<span class="chip">동기화 ' + esc(sync.last_synced_label || "—") + '</span>', body, "panel-sales");
  }

  /* ---------------- 블로그 통계 ---------------- */
  function blogStatsSection(d) {
    var bs = d.blog_stats;
    if (!bs) return "";
    var v = bs.visitors, w = bs.views;
    var body = statStrip([
      statCell("일평균", v.avg, "명"), statCell("14일", won(v.sum), "명"), statCell("최고", won(v.max), "명")
    ]) + multiLineChart({
      labels: bs.labels, h: 210,
      series: [
        { label: v.label, color: v.color, values: v.values },
        { label: w.label, color: w.color, values: w.values }
      ]
    }) + legend([{ label: "방문자", color: v.color }, { label: "조회수", color: w.color }]) +
      '<p class="chart-note">오늘 실시간 조회 ' + won((bs.live || {}).realtime_views) + '회 · ' + esc((bs.live || {}).at) + '</p>' +
      more(bs.live && bs.live.note, "오늘 실시간 상세");
    return openPanel("블로그 방문자 · 조회수", esc(bs.period),
      '<a class="chip season-more" href="https://admin.blog.naver.com/take1112/stat/uv" target="_blank" rel="noopener">통계 ↗</a>', body);
  }

  function revenueChartCard(d) {
    var bs = d.blog_stats;
    if (!bs) return "";
    var rev = bs.revenue || {};
    var sources = rev.sources || [];
    var totals = sources.map(function (s) { return { label: s.label, value: s.total, color: s.color }; });
    var body = statStrip([
      statCell("잔액", won(rev.balance), "원"),
      statCell("14일 발생", won(sources.reduce(function (a, s) { return a + (Number(s.total) || 0); }, 0)), "원")
    ]) + hbars(totals, { unit: "원" }) +
      more(rev.note || "", "정산 기준");
    return openPanel("예상수익", "애드포스트 · 쇼핑커넥트", "", body);
  }

  /* 차트용 짧은 과일 이름: 지역·브랜드 접두사만 덜어냅니다 */
  function shortFruit(n) {
    return String(n || "")
      .replace(/^(경북|논산|제주|해남)\s*/, "")
      .replace(/^베니하루카\s*/, "")
      .replace(/타이벡\s*노지감귤/, "타이벡감귤")
      .replace(/조생\s*노지감귤/, "노지감귤")
      .replace(/\s+/g, " ")
      .trim();
  }

  /* ---------------- 과일 자동발주 · 순수익 ---------------- */
  function fruitSection(d) {
    var fa = d.fruitAutomation;
    if (!fa || !fa.engine) return "";
    var k = fa.kpi || {};
    var eng = fa.engine;
    var srcs = eng.sources || [];
    var okN = srcs.filter(function (s) { return s.status === "ok"; }).length;

    var kpis = [
      { label: "이번 달 주문", value: won(k.orders), unit: "건" },
      { label: "매출", value: won(k.revenue), unit: "원" },
      { label: "도매원가", value: won(k.supplyCost), unit: "원" },
      { label: "수수료·광고", value: won(Number(k.fees || 0) + Number(k.adSpend || 0)), unit: "원" },
      { label: "순수익", value: won(k.netProfit), unit: "원", cls: Number(k.netProfit) > 0 ? "pos" : "" },
      { label: "마진율", value: k.revenue ? pct1(k.marginRate) : "—", unit: k.revenue ? "%" : "", cls: "" }
    ].map(function (c) {
      return '<div class="fk-card ' + (c.cls || "") + '"><span>' + esc(c.label) + '</span>' +
        '<b>' + esc(c.value) + (c.unit ? '<small>' + esc(c.unit) + '</small>' : '') + '</b></div>';
    }).join("");

    /* 예상 마진율: SKU × 채널 */
    var sim = fa.simulation || [];
    var bySku = {};
    sim.forEach(function (r) {
      var key = r.sku || r.name;
      if (!bySku[key]) bySku[key] = { name: r.name, cp: null, ss: null };
      bySku[key][r.channel === "coupang" ? "cp" : "ss"] = Math.round(Number(r.marginRate) * 1000) / 10;
    });
    var simRows = Object.keys(bySku).map(function (key) {
      var r = bySku[key];
      var spec = (r.name.match(/\d+(\.\d+)?(kg|g)[^\s]*.*$/i) || [""])[0];
      var base = spec ? r.name.slice(0, r.name.indexOf(spec)).trim() : r.name;
      return '<div class="sim-row"><span class="sim-name">' + esc(shortFruit(base)) +
        (spec ? '<small>' + esc(spec) + '</small>' : '') + '</span>' +
        '<span class="sim-bars">' +
        '<i class="sim-bar cp" style="width:' + Math.min(100, (r.cp || 0)) + '%" title="쿠팡 ' + (r.cp == null ? "—" : r.cp + "%") + '"></i>' +
        '<i class="sim-bar ss" style="width:' + Math.min(100, (r.ss || 0)) + '%" title="스마트스토어 ' + (r.ss == null ? "—" : r.ss + "%") + '"></i>' +
        '</span>' +
        '<b class="sim-val">' + (r.ss == null ? "—" : r.ss + "%") + '<small>' + (r.cp == null ? "—" : r.cp + "%") + '</small></b></div>';
    }).join("");

    var simBlock = simRows
      ? '<div class="sim-chart">' + simRows + '</div>' +
        '<div class="chart-legend"><span class="lg"><i style="background:#03c75a"></i>스마트스토어</span>' +
        '<span class="lg"><i style="background:#f97316"></i>쿠팡</span><span class="lg muted">숫자는 예상 마진율</span></div>'
      : '';

    var supplierRows = (fa.suppliers || []).map(function (s) {
      return '<tr><td class="f-name"><b>' + esc(s.name) + '</b></td>' +
        '<td class="f-num">' + won(s.orders) + '</td>' +
        '<td class="f-num">' + won(s.revenue) + '</td>' +
        '<td class="f-num ' + (Number(s.netProfit) > 0 ? "pos" : "") + '">' + won(s.netProfit) + '</td></tr>';
    }).join("");

    var simTable = sim.map(function (r) {
      return '<tr class="' + (r.isLoss ? "is-loss" : "") + '">' +
        '<td class="f-name"><b>' + esc(r.name) + '</b><span class="f-mini">' + esc(r.option || "") + '</span></td>' +
        '<td><span class="f-ch" style="--c:' + (r.channel === "coupang" ? "#f97316" : "#03c75a") + '">' + esc(r.channelLabel) + '</span></td>' +
        '<td class="f-sup">' + esc(r.supplier || "—") + '</td>' +
        '<td class="f-num">' + won(r.supplyCost) + '</td>' +
        '<td class="f-num">' + won(r.price) + '</td>' +
        '<td class="f-num ' + (r.isLoss ? "neg" : "pos") + '">' + won(r.netProfit) + '</td>' +
        '<td class="f-num">' + pct1(r.marginRate) + '%</td></tr>';
    }).join("");

    var srcRows = srcs.map(function (s) {
      var ok = s.status === "ok";
      return '<div class="fsrc-line ' + (ok ? "is-ok" : "is-blocked") + '">' +
        '<span class="fsrc-dot"></span><b>' + esc(s.name) + '</b>' +
        '<span class="fsrc-state">' + (ok ? "정상" : "차단") + '</span>' +
        '<span class="fsrc-time">' + esc(s.checkedAt || "") + '</span>' +
        more(s.detail, "사유") + '</div>';
    }).join("");

    var body =
      '<div class="fk-grid">' + kpis + '</div>' +
      simBlock +
      '<div class="fsub"><h3>연동 상태</h3></div><div class="fsrc">' + srcRows + '</div>' +
      '<details class="fold"><summary>도매처별 발주 · 수익 표</summary>' +
      '<div class="p-table-wrap"><table class="f-table"><thead><tr><th>도매처</th><th class="f-num">주문</th><th class="f-num">매출</th><th class="f-num">순수익</th></tr></thead><tbody>' +
      (supplierRows || '<tr><td colspan="4" class="f-muted">카탈로그에 도매처가 없습니다.</td></tr>') + '</tbody></table></div></details>' +
      '<details class="fold"><summary>품목·옵션별 예상 마진 표 (' + sim.length + '행)</summary>' +
      '<div class="p-table-wrap"><table class="f-table"><thead><tr><th>품목</th><th>채널</th><th>최저가</th><th class="f-num">공급가</th><th class="f-num">판매가</th><th class="f-num">순수익</th><th class="f-num">마진율</th></tr></thead><tbody>' +
      simTable + '</tbody></table></div></details>' +
      '<div class="f-foot"><span>공급가 택배 포함 · 수수료 상품금액 기준 · 표는 예상치</span>' +
      '<span>' + esc(eng.windowLabel || "") + ' · 카탈로그 ' + esc(String(eng.skuCount || 0)) + '개 SKU</span></div>' +
      (noteList(fa.notes) ? '<div class="f-notes">' + noteList(fa.notes) + '</div>' : "");

    return openPanel("과일 자동발주 · 순수익", "주문 → 최저가 도매처 → 순수익",
      '<span class="chip">v' + esc(eng.version) + '</span>' +
      '<span class="chip ' + (eng.allOk ? "operating" : "waiting") + '"><span class="d"></span>연동 ' + okN + '/' + srcs.length + '</span>',
      body, "panel-fruit");
  }

  /* ---------------- 1년 제철 과일 족보 ---------------- */
  var SEASON_RANK = [
    { key: "now", tag: "지금 주력 판매", accent: "#16a34a", when: "지금" },
    { key: "next", tag: "소싱·등록 준비", accent: "#f59e0b", when: "다음 달" },
    { key: "watch", tag: "미리 체크", accent: "#3b82f6", when: "다다음 달" }
  ];

  function seasonSection(d, opts) {
    var fc = d.fruit_calendar;
    if (!fc || !fc.months || !fc.months.length) return "";
    var compact = !!(opts && opts.compact);
    var nowMonth = new Date().getMonth() + 1;
    var byMonth = {};
    fc.months.forEach(function (m) { byMonth[m.month] = m; });
    function shift(off) { return ((nowMonth - 1 + off) % 12) + 1; }

    var cards = SEASON_RANK.map(function (r, off) {
      var mm = shift(off);
      var m = byMonth[mm] || { items: [] };
      var body = off === 0 ? m.todo : off === 1 ? m.prep : (m.watch || m.prep);
      return '<article class="season-card is-' + r.key + '" style="--c:' + r.accent + '">' +
        '<div class="sc-top"><span class="sc-when">' + mm + '월 · ' + r.when + '</span>' +
        '<span class="sc-tag">' + r.tag + '</span></div>' +
        '<h3>' + esc((m.items || []).join(" · ")) + '</h3>' +
        '<div class="sc-meta"><span>출하</span>' + esc(m.supply || "—") + '</div>' +
        '<p class="sc-act">' + esc(body || "") + '</p></article>';
    }).join("");

    if (compact) {
      return openPanel("제철 과일", nowMonth + "월 기준 · 지금 / 다음 / 다다음",
        '<a class="chip season-more" href="#/forest" data-nav="forest">족보 전체 →</a>',
        '<div class="season-cards">' + cards + '</div>', "panel-season panel-season-compact");
    }

    var cells = fc.months.map(function (m) {
      var off = (m.month - nowMonth + 12) % 12;
      var cls = off === 0 ? "is-now" : off === 1 ? "is-next" : off === 2 ? "is-watch" : "";
      var badge = off === 0 ? "지금" : off === 1 ? "준비" : off === 2 ? "체크" : "";
      return '<div class="sm-cell ' + cls + '">' +
        '<div class="sm-top"><b>' + m.month + '월</b>' + (badge ? '<span class="sm-badge">' + badge + '</span>' : '') + '</div>' +
        '<span class="sm-items">' + esc((m.items || []).join(" · ")) + '</span>' +
        (cls ? '<span class="sm-todo">' + esc(m.todo || "") + '</span>' : '') + '</div>';
    }).join("");

    return openPanel("1년 제철 과일 족보", "출하 시기와 지금 할 일",
      '<span class="chip">기준 ' + nowMonth + '월</span>',
      '<div class="season-cards">' + cards + '</div><div class="season-months">' + cells + '</div>' +
      more(fc.rule + " / " + fc.supplier_note + " / " + fc.basis, "실행 규칙 · 근거"),
      "panel-season");
  }

  /* ---------------- 수익화 레이더 · 진행 작업 보드 ---------------- */
  var TYPE_COLOR = { brand: "#0ea5e9", cpa: "#7c3aed", clip: "#6d5efc", fruit: "#16a34a", support: "#f59e0b" };
  var OWNER_CLS = { "파인": "me", "보현님": "user" };

  function todayStart() {
    var n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), n.getDate());
  }
  function ddayOf(deadline) {
    if (!deadline) return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(deadline));
    if (!m) return null;
    return Math.round((new Date(+m[1], +m[2] - 1, +m[3]) - todayStart()) / 86400000);
  }
  function ddayLabel(dd) {
    if (dd == null) return "상시";
    if (dd < 0) return "마감";
    if (dd === 0) return "D-DAY";
    return "D-" + dd;
  }
  function ddayClass(dd) {
    if (dd == null) return "dd-none";
    if (dd < 0) return "dd-past";
    if (dd <= 2) return "dd-urgent";
    if (dd <= 7) return "dd-soon";
    return "dd-ok";
  }
  function radarItems(d) {
    var r = d.radar;
    if (!r || !r.items || !r.items.length) return [];
    return r.items.slice().sort(function (a, b) {
      var da = ddayOf(a.deadline), db = ddayOf(b.deadline);
      var ka = da == null ? 9999 : (da < 0 ? 9000 : da);
      var kb = db == null ? 9999 : (db < 0 ? 9000 : db);
      if (ka !== kb) return ka - kb;
      return (a.priority || 9) - (b.priority || 9);
    });
  }
  function radarOpenCount(d) {
    return radarItems(d).filter(function (it) {
      var dd = ddayOf(it.deadline);
      return dd == null || dd >= 0;
    }).length;
  }
  function boardCount(d, key) {
    var b = d.board;
    if (!b || !b.tasks) return 0;
    return b.tasks.filter(function (t) { return t.status === key; }).length;
  }

  function radarCard(it) {
    var dd = ddayOf(it.deadline);
    var color = TYPE_COLOR[it.type] || "#64748b";
    var isPast = dd != null && dd < 0;
    var meta = [];
    meta.push('<div><span>' + (it.deadline ? "마감" : "시기") + '</span><b>' + (it.deadline ? shortDate(it.deadline) : (it.window || "상시")) + '</b></div>');
    if (it.reward) meta.push('<div><span>리워드</span><b>' + esc(it.reward) + '</b></div>');
    meta.push('<div><span>상태</span><b>' + esc(it.status || "") + '</b></div>');
    return '<article class="radar-card' + (isPast ? " is-past" : "") + '" style="--c:' + esc(color) + '">' +
      '<div class="rc-top"><span class="rc-type">' + esc(it.type_label || "기회") + '</span>' +
      (it.deadline ? '<span class="dd big ' + ddayClass(dd) + '">' + ddayLabel(dd) + '</span>' : '<span class="dd big dd-none">상시</span>') + '</div>' +
      '<h3>' + esc(it.title) + '</h3>' +
      '<p class="rc-org">' + esc(it.org || "") + '</p>' +
      '<div class="rc-meta">' + meta.join("") + '</div>' +
      '<div class="rc-foot"><div class="rc-action"><span>다음 액션</span>' + esc(it.action || "—") + '</div>' +
      '<span class="owner ' + (OWNER_CLS[it.owner] || "") + '">' + esc(it.owner || "") + '</span></div>' +
      (it.note ? more(it.note, "메모") : "") +
      (it.link ? '<a class="rc-link" href="' + esc(it.link) + '" target="_blank" rel="noopener">' + esc(it.link_label || "열기") + ' ↗</a>' : "") +
      '</article>';
  }

  function radarSection(d, opts) {
    var r = d.radar;
    var items = radarItems(d);
    if (!r || !items.length) return "";
    var compact = !!(opts && opts.compact);
    if (!compact) {
      return openPanel("수익화 레이더", "마감·리워드·다음 액션",
        '<span class="chip">열린 기회 ' + radarOpenCount(d) + '</span>',
        '<div class="radar-grid">' + items.map(radarCard).join("") + '</div>', "panel-radar");
    }
    var top = items.filter(function (it) { var dd = ddayOf(it.deadline); return dd == null || dd >= 0; }).slice(0, 4);
    var rows = top.map(function (it) {
      var dd = ddayOf(it.deadline);
      return '<a class="radar-row" href="#/radar" style="--c:' + esc(TYPE_COLOR[it.type] || "#64748b") + '">' +
        '<span class="dd ' + ddayClass(dd) + '">' + (it.deadline ? ddayLabel(dd) : "상시") + '</span>' +
        '<span class="rr-body"><b>' + esc(it.title) + '</b><span>' + esc(it.org || "") + '</span></span>' +
        '<span class="rr-reward">' + esc(it.reward || "") + '</span></a>';
    }).join("");
    return openPanel("수익화 레이더", "마감 임박 순",
      '<a class="chip season-more" href="#/radar" data-nav="radar">전체 ' + radarOpenCount(d) + ' →</a>',
      '<div class="radar-rows">' + rows + '</div>', "panel-radar panel-radar-compact");
  }

  function renderRadar() {
    var d = state.data;
    var r = d.radar;
    var items = radarItems(d);
    if (!r || !items.length) {
      main.innerHTML = '<div class="page-head"><h1>수익화 레이더</h1>' +
        '<p>아직 <code>data.json</code>에 <code>radar</code> 블록이 없습니다.</p></div>' + foot();
      return;
    }
    var soon = items.filter(function (it) { var dd = ddayOf(it.deadline); return dd != null && dd >= 0 && dd <= 3; }).length;
    var rewards = items.reduce(function (s, it) {
      var dd = ddayOf(it.deadline);
      if (dd != null && dd < 0) return s;
      return s + (Number(it.reward_value) || 0);
    }, 0);
    var decision = items.filter(function (it) { return it.state === "decide"; }).length;

    var filters = (r.filters || [{ key: "all", label: "전체" }]).map(function (f) {
      var n = f.key === "all" ? items.length : items.filter(function (it) { return it.type === f.key; }).length;
      return '<button class="rf-chip' + (state.radarFilter === f.key ? " is-active" : "") + '" type="button" data-filter="' + esc(f.key) + '">' +
        esc(f.label) + '<span>' + n + '</span></button>';
    }).join("");

    var list = items.filter(function (it) { return state.radarFilter === "all" || it.type === state.radarFilter; });

    main.innerHTML =
      '<div class="page-head"><div class="page-eyebrow"><span class="live"></span>도구 · 수익화 레이더</div>' +
      '<h1>지금 열린 기회</h1></div>' +
      '<div class="radar-stats">' +
      '<div class="rs-card" style="--c:#e11d48"><span>마감 3일 이내</span><b>' + soon + '<small>건</small></b></div>' +
      '<div class="rs-card" style="--c:#2563eb"><span>결정만 하면</span><b>' + decision + '<small>건</small></b></div>' +
      '<div class="rs-card" style="--c:#0d9488"><span>확인된 리워드</span><b>' + won(rewards) + '<small>원</small></b></div>' +
      '<div class="rs-card" style="--c:#7c3aed"><span>열린 기회</span><b>' + radarOpenCount(d) + '<small>건</small></b></div>' +
      '</div>' +
      '<div class="radar-filters" role="group" aria-label="기회 종류">' + filters + '</div>' +
      (list.length ? '<div class="radar-grid">' + list.map(radarCard).join("") + '</div>'
        : '<div class="radar-empty">이 종류에 열린 기회가 없습니다.</div>') +
      '<div class="tool-links">' +
      '<a class="tool-card" href="#/board" data-nav="board"><strong>진행 작업 보드</strong><span>진행중 ' + boardCount(d, "doing") + ' · 대기중 ' + boardCount(d, "waiting") + ' · 완료 ' + boardCount(d, "done") + '</span></a>' +
      '<a class="tool-card" href="./generator.html"><strong>과일 상세·마진 생성기 ↗</strong><span>공급가·판매가만 넣으면 마진표와 이미지 3장</span></a>' +
      '</div>' + foot();

    Array.prototype.forEach.call(main.querySelectorAll("[data-filter]"), function (b) {
      b.addEventListener("click", function () {
        state.radarFilter = b.getAttribute("data-filter");
        renderRadar();
      });
    });
    bindLinks();
  }

  function boardCard(t, d) {
    var ch = d.channels.filter(function (c) { return c.id === t.channel; })[0] || {};
    var cls = t.status === "doing" ? "doing" : t.status === "waiting" ? "waiting" : "done";
    return '<article class="task-card is-' + cls + '" style="--c:' + esc(ch.accent || "#94a3b8") + '">' +
      '<div class="tc-top"><span class="tc-ch">' + esc(ch.name || t.channel || "") + '</span>' +
      (t.due_label ? '<span class="tc-due">' + esc(t.due_label) + '</span>' : '') + '</div>' +
      '<h4>' + esc(t.title) + '</h4>' +
      (typeof t.progress === "number" ? '<div class="tc-bar-row"><div class="tc-bar"><i style="width:' + Math.max(0, Math.min(100, t.progress)) + '%"></i></div><span class="tc-pct">' + t.progress + '%</span></div>' : "") +
      (t.detail ? more(t.detail, "내용") : "") +
      '<div class="tc-foot"><span class="owner ' + (OWNER_CLS[t.owner] || "") + '">' + esc(t.owner || "") + '</span>' +
      (t.scheduled ? '<span class="tc-sched">🔁 ' + esc(String(t.scheduled).replace(/^🔁\s*/, "")) + '</span>' : '') + '</div></article>';
  }

  function renderBoard() {
    var d = state.data;
    var b = d.board;
    if (!b || !b.tasks) {
      main.innerHTML = '<div class="page-head"><h1>진행 작업 보드</h1>' +
        '<p>아직 <code>data.json</code>에 <code>board</code> 블록이 없습니다.</p></div>' + foot();
      return;
    }
    var cols = (b.columns || []).map(function (c) {
      var list = b.tasks.filter(function (t) { return t.status === c.key; });
      return '<section class="board-col" style="--c:' + esc(c.accent) + '">' +
        '<div class="bc-head"><span class="bc-dot"></span><h3>' + esc(c.label) + '</h3>' +
        '<span class="bc-count">' + list.length + '</span></div>' +
        '<div class="bc-body">' + (list.length ? list.map(function (t) { return boardCard(t, d); }).join("") : '<p class="bc-empty">비어 있습니다</p>') + '</div></section>';
    }).join("");

    main.innerHTML =
      '<div class="page-head"><div class="page-eyebrow"><span class="live"></span>도구 · 진행 작업 보드</div>' +
      '<h1>진행중 · 대기중 · 완료</h1></div>' + '<div class="board">' + cols + '</div>' + foot();
    bindLinks();
  }

  /* ---------------- 채널 상세 ---------------- */
  function renderChannel(ch) {
    if (!ch) return renderOverview();
    var st = statusOf(ch.status);
    var d = state.data;

    var metrics = (ch.metrics || []).map(function (m) {
      return '<div class="metric"><div class="metric-label">' + esc(m.label) + '</div>' +
        '<div class="metric-value">' + esc(m.value) + (m.unit ? '<small>' + esc(m.unit) + '</small>' : '') + '</div>' +
        more(m.note, "설명") + '</div>';
    }).join("");

    var done = (ch.done || []).map(function (x) {
      return '<div class="done-item"><div class="done-mark">' +
        '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 6.4 4.6 9 10 3.4"/></svg></div>' +
        '<div class="done-body"><div class="done-date">' + esc(x.date) + '</div>' +
        '<h4>' + esc(x.title) + '</h4>' + more(x.detail, "내용") + '</div></div>';
    }).join("");

    var next = (ch.next || []).map(function (x, i) {
      var ownerCls = x.owner === "파인" ? "me" : x.owner === "보현님" ? "user" : "";
      return '<div class="next-item"><div class="next-num">' + (i + 1) + '</div><div class="next-body">' +
        '<div class="next-top"><h4>' + esc(x.title) + '</h4>' +
        '<span class="owner ' + ownerCls + '">' + esc(x.owner) + '</span>' +
        (x.due ? '<span class="due">' + esc(x.due) + '</span>' : '') + '</div>' +
        more(x.detail, "내용") + '</div></div>';
    }).join("");

    var auto = (ch.automation || []).map(function (a) {
      var cls = a.state === "on" ? "on" : a.state === "once" ? "once" : "off";
      var label = a.state === "on" ? "가동" : a.state === "once" ? "예약" : "없음";
      return '<div class="auto-item"><div class="auto-time">' + esc(a.time) + '</div>' +
        '<div class="auto-label"><strong>' + esc(a.label) + '</strong><span>' + esc(a.note) + '</span></div>' +
        '<span class="state ' + cls + '"><span class="d"></span>' + label + '</span></div>';
    }).join("");

    var cols = ch.collections ? (
      '<section class="panel" style="margin-bottom:18px"><div class="panel-head"><div><h2>컬렉션</h2>' +
      '<p>' + esc(ch.collections_note || (ch.collections.length + "개")) + '</p></div></div>' +
      '<div class="col-list">' + ch.collections.map(function (c) {
        return '<a class="col-item" href="' + esc(c.url) + '" target="_blank" rel="noopener">' +
          '<span class="col-count">' + c.count + '</span>' +
          '<span class="col-name">' + esc(c.title) + '</span>' +
          '<span class="col-arrow">→</span></a>';
      }).join("") + '</div></section>'
    ) : "";

    var links = (ch.links || []).map(function (l) {
      if (!l.url) return '<span class="link-btn disabled" title="작업 폴더 파일입니다">' + esc(l.label) + '</span>';
      return '<a class="link-btn" href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.label) + ' ↗</a>';
    }).join("");

    main.innerHTML =
      '<div class="ch-head" style="--c:' + esc(ch.accent) + '">' +
      '<div class="ch-head-main">' +
      '<div class="ch-eyebrow"><a class="back" href="#/overview">← 통합</a>' +
      '<span class="chip ' + esc(ch.status) + '"><span class="d" style="background:' + st.color + '"></span>' + st.label + '</span></div>' +
      '<h1>' + esc(ch.name) + '</h1>' +
      '<div class="ch-handle">' + esc(ch.handle) + '</div>' +
      '</div>' +
      '<div class="ch-head-right">' + ring(ch.progress, ch.accent) +
      '<div class="ring-basis">' + esc(ch.progress_basis) + '</div></div></div>' +
      '<div class="metric-grid">' + metrics + '</div>' +
      '<div class="revenue">' +
      '<div class="rev-cell"><div class="rev-label">실현 수익</div><div class="rev-value">' + esc(ch.revenue.confirmed) + '</div></div>' +
      '<div class="rev-cell"><div class="rev-label">' + esc(ch.revenue.pending_label) + '</div><div class="rev-value pending-num">' + esc(ch.revenue.pending) + '</div></div>' +
      '<div class="rev-cell">' + more(ch.revenue.note, "수익 기준") + '</div></div>' +
      (ch.id === "forest" ? salesSection(d) : "") +
      (ch.id === "forest" ? fruitSection(d) : "") +
      (ch.id === "forest" ? seasonSection(d) : "") +
      (ch.id === "blog" ? blogStatsSection(d) + revenueChartCard(d) : "") +
      cols +
      '<div class="duo">' +
      '<section class="panel"><div class="panel-head"><div><h2>완료</h2><p>' + (ch.done || []).length + '건</p></div></div><div class="done-list">' + done + '</div></section>' +
      '<section class="panel"><div class="panel-head"><div><h2>앞으로 할 일</h2><p>위에서부터</p></div></div><div class="next-list">' + next + '</div></section>' +
      '</div>' +
      '<div class="duo">' +
      '<section class="panel"><div class="panel-head"><div><h2>자동화</h2><p>파인이 자동으로 돌리는 루틴</p></div></div><div class="auto-list">' + auto + '</div></section>' +
      '<section class="panel"><div class="panel-head"><div><h2>바로가기</h2><p>실제 채널·상품 페이지</p></div></div><div class="link-row">' + links + '</div>' +
      ((ch.notes && ch.notes.length) ? '<div style="margin-top:14px">' + noteList(ch.notes) + '</div>' : '') +
      '</section></div>' +
      foot();
    bindLinks();
  }

  function foot() {
    var d = state.data;
    return '<div class="foot"><span>데이터 <code>data.json</code> · 갱신 ' + esc(d.meta.updated_label) + ' · v' + esc(d.meta.data_version) + '</span>' +
      '<span>파인이 이 파일만 갱신하면 웹과 앱에 같은 내용이 반영됩니다</span></div>';
  }

  function bindLinks() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-nav]"), function (a) {
      a.addEventListener("click", function (e) {
        e.preventDefault();
        location.hash = "#/" + a.getAttribute("data-nav");
      });
    });
  }

  /* ---------------- 시작 ---------------- */
  function boot() {
    loadData(false).then(async function (data) {
      if(window.StoreRoom)await StoreRoom.load();
      state.data = data;
      $("#updatedAt").textContent = "업데이트 " + data.meta.updated_label;
      $("#brandTitle").textContent = "매장경영노트";
      route();
    }).catch(renderError);
  }

  window.addEventListener("hashchange", function () {
    if (state.data) route();
  });

  $("#refreshBtn").addEventListener("click", function () {
    var btn = this;
    btn.classList.add("spinning");
    loadData(true).then(async function (data) {
      if(window.StoreRoom)await StoreRoom.load();
      state.data = data;
      $("#updatedAt").textContent = "업데이트 " + data.meta.updated_label;
      route();
      toast("저장된 최신 자료를 다시 불러왔습니다. 기준일을 확인하세요.");
    }).catch(function () { toast("데이터를 새로고침하지 못했습니다"); })
      .then(function () { setTimeout(function () { btn.classList.remove("spinning"); }, 400); });
  });

  // PWA
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("./sw.js").catch(function () {});
    });
  }
  var deferredPrompt = null;
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferredPrompt = e;
    var b = $("#installBtn");
    if (b) b.hidden = false;
  });
  var installBtn = $("#installBtn");
  if (installBtn) {
    installBtn.addEventListener("click", function () {
      if (!deferredPrompt) { toast("브라우저 메뉴에서 '홈 화면에 추가'를 눌러 주세요"); return; }
      deferredPrompt.prompt();
      deferredPrompt = null;
      installBtn.hidden = true;
    });
  }
  window.addEventListener("appinstalled", function () {
    var b = $("#installBtn");
    if (b) b.hidden = true;
  });

  boot();
})();
