"use strict";
(() => {
  const $ = (id) => document.getElementById(id),
    text = (id, value) => {
      $(id).textContent = value;
    },
    api = async (path, body) => {
      const r = await fetch("/api/quant/" + path, {
        method: body === undefined ? "GET" : "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok)
        throw new Error(data.error || "Request failed (" + r.status + ").");
      return data;
    };
  const navIcons = {
    eden: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M8 8h8 M8 12h6 M8 16h8 M8 8v8",
    trade: "M3 17l5-7 5 3 8-10 M3 21h18",
    research: "M12 3l9 9-9 9-9-9Z M12 8v8 M8 12h8",
    journal: "M5 3h14v18H5Z M8 8h8 M8 12h8 M8 16h5",
    connections: "M4 6h16 M4 12h16 M4 18h16 M8 3v6 M16 9v6 M10 15v6",
    logout: "M10 3H4v18h6 M9 12h12 M17 8l4 4-4 4",
    guide: "M4 4h6l2 2 2-2h6v16h-6l-2 2-2-2H4Z M12 6v16",
  };
  for (const button of document.querySelectorAll(".rail-tab")) {
    const kind = button.hasAttribute("data-quant-guide")
      ? "guide"
      : button.dataset.view || "logout";
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"),
      path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.5");
    path.setAttribute("d", navIcons[kind]);
    svg.append(path);
    if (button.firstChild?.nodeType === 3) button.firstChild.textContent = "";
    button.prepend(svg);
  }
  let user = null,
    workspace = null,
    symbol = "R_100",
    view = "eden",
    authMode = "login",
    manual = true,
    quote = null,
    dataset = null,
    report = null,
    market = null,
    chart = null,
    candleSeries = null,
    emaSeries = [],
    overlays = [],
    priceLines = [],
    drawMode = null,
    firstPoint = null,
    showStructure = true,
    showEma = true,
    socket = null,
    lastState = null,
    toastTimer = null,
    datasetRevision = 0,
    marketRequest = 0,
    markerApi = null,
    markerSeries = null;
  const enabledPatternCats = new Set([
    "harmonic",
    "classical",
    "candlestick",
    "smc",
    "support_resistance",
    "elliott_wyckoff",
    "indicator",
    "volume_liquidity",
  ]);
  const names = {
    R_10: "Volatility 10",
    R_25: "Volatility 25",
    R_50: "Volatility 50",
    R_75: "Volatility 75",
    R_100: "Volatility 100",
  };
  const fmt = (n, dp = 2) =>
    Number.isFinite(Number(n))
      ? Number(n).toLocaleString(undefined, {
          minimumFractionDigits: dp,
          maximumFractionDigits: dp,
        })
      : "—";
  const money = (n) => (user?.deriv?.currency || "USD") + " " + fmt(n),
    error = (e) => toast(e.message || String(e));
  function toast(message) {
    text("toast", message);
    $("toast").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => ($("toast").hidden = true), 6500);
  }
  function setView(next) {
    if (!["eden", "trade", "research", "journal", "connections"].includes(next))
      return;
    view = next;
    if (next === "research") loadPatternEvidence();
    document
      .querySelectorAll(".view")
      .forEach((e) => (e.hidden = e.id !== "view-" + next));
    document
      .querySelectorAll("[data-view]")
      .forEach((b) => b.classList.toggle("selected", b.dataset.view === next));
    window.dispatchEvent(
      new CustomEvent("eden:status", {
        detail: {
          phase: "idle",
          label: next.toUpperCase() + " MODE",
          ...(next === "eden"
            ? {
                message: lastState?.running
                  ? "Session active · check the account strip"
                  : "Choose a workspace. I’m right here.",
              }
            : {}),
        },
      }),
    );
    window.dispatchEvent(
      new CustomEvent("eden:surface", {
        detail: { mode: "quantgent", panel: next },
      }),
    );
    if (next === "trade")
      requestAnimationFrame(() =>
        chart?.resize($("chart").clientWidth, $("chart").clientHeight),
      );
  }
  document
    .querySelectorAll("[data-view]")
    .forEach((b) => (b.onclick = () => setView(b.dataset.view)));
  $("emptyConnect").onclick = () => setView("connections");
  $("openJse").onclick = () => setView("connections");
  function setAuth(mode) {
    authMode = mode;
    text("authGo", mode === "login" ? "Sign in →" : "Create your account →");
    $("tabLogin").classList.toggle("selected", mode === "login");
    $("tabSignup").classList.toggle("selected", mode === "signup");
    $("password").autocomplete =
      mode === "login" ? "current-password" : "new-password";
  }
  $("tabLogin").onclick = () => setAuth("login");
  $("tabSignup").onclick = () => setAuth("signup");
  $("authForm").onsubmit = async (e) => {
    e.preventDefault();
    text("authErr", "");
    $("authGo").disabled = true;
    try {
      await api(authMode, {
        email: $("email").value.trim(),
        password: $("password").value,
      });
      $("password").value = "";
      await boot();
    } catch (e) {
      text("authErr", e.message);
    } finally {
      $("authGo").disabled = false;
    }
  };
  $("logout").onclick = async () => {
    try {
      await api("logout", {});
      location.reload();
    } catch (e) {
      error(e);
    }
  };
  function risk() {
    return {
      maxStakePctPerTrade: +$("riskStake").value,
      dailyLossLimitPct: +$("riskLoss").value,
      maxDrawdownPct: +$("riskDrawdown").value,
      maxTradesPerDay: +$("riskTrades").value,
      maxConsecutiveLosses: +$("riskStreak").value,
      coolOffMinutes: +$("riskCooling").value,
      tradeCooldownSeconds: 2,
    };
  }
  function connection() {
    const d = user.deriv;
    $("connectionBadge").className =
      "badge" + (d ? (d.isVirtual ? " connected" : " live") : "");
    text(
      "connectionBadge",
      d ? (d.isVirtual ? "DERIV · DEMO" : "DERIV · LIVE") : "NOT CONNECTED",
    );
    text("accountLabel", d ? d.loginid : "Add a broker");
    text("avatar", user.email.slice(0, 1).toUpperCase());
    text(
      "brokerStatus",
      d
        ? "Connected: " +
            d.loginid +
            " · " +
            d.currency +
            " · " +
            (d.isVirtual
              ? "Demo account"
              : "Live account · permission " +
                (user.liveApproved || user.plan === "pro"
                  ? "enabled"
                  : "required"))
        : "No token connected. An application ID can load public market data.",
    );
    $("appId").value = d?.appId || user.appId || "";
    $("liveConfirmWrap").hidden = !d || d.isVirtual;
    text(
      "executionBadge",
      d ? (d.isVirtual ? "DEMO" : "REAL MONEY") : "DEMO FIRST",
    );
  }
  async function refreshMe() {
    user = (await api("me")).user;
    connection();
  }
  // The market browser: Real markets and Synthetic markets, each in its groups (from /api/quant/markets).
  let marketGroups = null, browserFamily = "real";
  async function loadMarkets() {
    try { marketGroups = await api("markets"); } catch (_) { return; }
    for (const fam of ["real", "synthetic"])
      for (const g of marketGroups[fam] || []) for (const mk of g.markets) names[mk.id] = mk.name;
    const sel = $("mobileMarket");
    if (sel) {
      sel.replaceChildren();
      for (const fam of ["real", "synthetic"])
        for (const g of marketGroups[fam] || []) {
          const og = document.createElement("optgroup");
          og.label = (fam === "real" ? "Real · " : "Synthetic · ") + g.label;
          for (const mk of g.markets) { const o = document.createElement("option"); o.value = mk.id; o.textContent = mk.name; og.append(o); }
          sel.append(og);
        }
      sel.value = symbol;
      sel.onchange = () => pickMarket(sel.value);
    }
    marketBrowser();
    watchlist();
  }
  async function pickMarket(id) {
    if (!workspace.watchlist.includes(id)) {
      workspace.watchlist = [...workspace.watchlist, id].slice(-30);
      try { workspace = await api("workspace", { watchlist: workspace.watchlist }); } catch (_) {}
    }
    selectMarket(id);
  }
  function marketBrowser() {
    const box = $("marketBrowser");
    if (!box || !marketGroups) return;
    box.replaceChildren();
    const tabs = document.createElement("div");
    tabs.className = "mb-tabs";
    for (const [fam, label] of [["real", "Real markets"], ["synthetic", "Synthetic markets"]]) {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = label; b.className = fam === browserFamily ? "selected" : "";
      b.title = fam === "real" ? "Follow real-world prices and news" : "Deriv's simulated prices: 24/7, unaffected by news";
      b.onclick = () => { browserFamily = fam; marketBrowser(); };
      tabs.append(b);
    }
    box.append(tabs);
    for (const g of marketGroups[browserFamily] || []) {
      const d = document.createElement("details");
      d.open = g.markets.some((mk) => mk.id === symbol) || g === marketGroups[browserFamily][0];
      const sm = document.createElement("summary");
      sm.textContent = g.label + " (" + g.markets.length + ")";
      d.append(sm);
      for (const mk of g.markets) {
        const b = document.createElement("button");
        b.type = "button"; b.className = "mb-item" + (mk.id === symbol ? " selected" : "") + (mk.suspended ? " off" : "");
        b.textContent = mk.name;
        b.onclick = () => pickMarket(mk.id);
        d.append(b);
      }
      box.append(d);
    }
  }
  function watchlist() {
    const target = $("watchlist");
    target.replaceChildren();
    for (const id of workspace.watchlist) {
      const b = document.createElement("button");
      b.className = "watch-item" + (id === symbol ? " selected" : "");
      const a = document.createElement("span"),
        tag = document.createElement("small");
      a.textContent = /^(JSE|US):/.test(id) ? id.split(":")[1] : names[id] || id;
      tag.textContent = /^(JSE|US):/.test(id) ? id.split(":")[0] : "DERIV";
      b.append(a, tag);
      b.onclick = () => selectMarket(id);
      target.append(b);
    }
  }
  async function selectMarket(id) {
    symbol = id;
    quote = null;
    $("quotePreview").hidden = true;
    watchlist();
    marketBrowser();
    if ($("mobileMarket")) $("mobileMarket").value = id;
    text("marketTitle", names[id] || id);
    const jse = /^(JSE|US):/.test(id);
    $("jseNotice").hidden = !jse;
    $("derivTicket").hidden = jse;
    $("timeframe").disabled = jse;
    await loadMarket();
  }
  function initChart() {
    if (chart || !window.LightweightCharts) return;
    const L = window.LightweightCharts;
    chart = L.createChart($("chart"), {
      width: $("chart").clientWidth,
      height: $("chart").clientHeight,
      layout: {
        background: { type: "solid", color: "#111620" },
        textColor: "#8491a7",
        fontSize: 10,
        attributionLogo: true,
      },
      grid: {
        vertLines: { color: "#1b2330" },
        horzLines: { color: "#1b2330" },
      },
      crosshair: { mode: 0 },
      rightPriceScale: { borderColor: "#283244" },
      timeScale: {
        borderColor: "#283244",
        timeVisible: true,
        secondsVisible: false,
      },
      handleScroll: true,
      handleScale: true,
    });
    candleSeries = chart.addSeries(L.CandlestickSeries, {
      upColor: "#57c99a",
      downColor: "#e76a79",
      borderVisible: false,
      wickUpColor: "#57c99a",
      wickDownColor: "#e76a79",
    });
    for (const color of ["#eab367", "#6d91dd"])
      emaSeries.push(
        chart.addSeries(L.LineSeries, {
          color,
          lineWidth: 1,
          priceLineVisible: false,
          lastValueVisible: false,
        }),
      );
    chart.subscribeClick(onChartClick);
    new ResizeObserver(() => {
      if ($("chart").clientWidth > 0)
        chart.resize($("chart").clientWidth, $("chart").clientHeight);
    }).observe($("chart"));
  }
  function emaData(rows, period) {
    if (rows.length < period) return [];
    let avg = rows.slice(0, period).reduce((a, c) => a + c.close, 0) / period;
    const result = [{ time: rows[period - 1].time, value: avg }];
    for (let i = period; i < rows.length; i++) {
      avg += (2 / (period + 1)) * (rows[i].close - avg);
      result.push({ time: rows[i].time, value: avg });
    }
    return result;
  }
  function clearOverlays() {
    for (const s of overlays) chart.removeSeries(s);
    overlays = [];
    for (const p of priceLines) candleSeries.removePriceLine(p);
    priceLines = [];
    levelPrices = [];
  }
  // Levels closer than this share one line (the first, most important one wins): no stacked lines.
  let levelPrices = [];
  function level(price, title, color = "#b99b6c", style = 2) {
    if (!Number.isFinite(price)) return;
    const gap = Math.abs(price) * 0.0012;
    if (levelPrices.some((p) => Math.abs(p - price) < gap)) return;
    levelPrices.push(price);
    priceLines.push(
      candleSeries.createPriceLine({
        price,
        color,
        lineWidth: 1,
        lineStyle: style,
        axisLabelVisible: false,
        title,
      }),
    );
  }
  function line(points, color = "#8e9fb9", dashed = false) {
    if (points.length !== 2 || points[0].time >= points[1].time) return;
    const series = chart.addSeries(window.LightweightCharts.LineSeries, {
      color,
      lineWidth: 1,
      lineStyle: dashed ? 2 : 0,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    });
    series.setData(points);
    overlays.push(series);
  }
  function renderOverlays() {
    if (!market || !chart) return;
    clearOverlays();
    const a = market.analysis;
    const allMarkers = [];
    if (showStructure && a) {
      a.levels
        .slice(0, 4)
        .forEach((l) =>
          level(
            l.price,
            (l.side === "support" ? "S" : "R") + " · " + l.touches + " touches",
            l.side === "support" ? "#3c9476" : "#a96874",
          ),
        );
      a.fibonacci
        .filter((f) => [0.382, 0.5, 0.618].includes(f.ratio))
        .forEach((f) =>
          level(f.price, "Fib " + (f.ratio * 100).toFixed(1), "#a48b61", 3),
        );
      const c = a.channel;
      line([c.start, c.end], "#7388b9");
      for (const side of [-2, 2])
        line(
          [
            { time: c.start.time, value: c.start.value + c.residualSd * side },
            { time: c.end.time, value: c.end.value + c.residualSd * side },
          ],
          "#46536e",
          true,
        );
    }
    const pat = market.patterns;
    if (pat?.overlays) {
      for (const ln of (pat.overlays.lines || []).filter((x) => enabledPatternCats.has(x.category)).slice(-10)) {
        if (ln.from && ln.to && Number(ln.from.time) < Number(ln.to.time)) {
          line([ln.from, ln.to], ln.color || "#60a5fa", Boolean(ln.dashed));
        }
      }
      for (const z of (pat.overlays.zones || []).filter((x) => enabledPatternCats.has(x.category)).slice(-6)) {
        if (Number(z.fromTime) < Number(z.toTime)) {
          line([{ time: z.fromTime, value: z.top }, { time: z.toTime, value: z.top }], z.borderColor || "#a78bfa", false);
          line([{ time: z.fromTime, value: z.bottom }, { time: z.toTime, value: z.bottom }], z.borderColor || "#a78bfa", true);
        }
      }
      // One marker per bar (the most confident; a clear buy/sell beats a neutral doji), only the 8 strongest
      // in the last 80 bars, words on the 4 strongest: readable instead of a pile of labels.
      const bars = (market && market.candles) || [];
      const recent = bars.length ? Number(bars[Math.max(0, bars.length - 80)].time) : 0;
      const byBar = new Map();
      for (const m of (pat.overlays.markers || []).filter((x) => enabledPatternCats.has(x.category))) {
        const t = Number(m.time);
        if (!Number.isFinite(t) || t < recent) continue;
        const score = (Number(m.confidence) || 0.5) + (m.direction === "neutral" ? -0.3 : 0);
        const prev = byBar.get(t);
        if (!prev || score > prev.score) byBar.set(t, { m, score });
      }
      const strongest = [...byBar.values()].sort((a, b) => b.score - a.score).slice(0, 8);
      strongest.forEach(({ m }, i) => {
        allMarkers.push({
          time: Number(m.time),
          position: m.position === "aboveBar" ? "aboveBar" : "belowBar",
          color: m.color || "#60a5fa",
          shape: m.shape || "circle",
          text: i < 4 ? String(m.text || m.name || "").slice(0, 16) : "",
        });
      });
    }
    // Trade levels first so they always show; structure levels that sit on them are merged away.
    const conf = market.confluence;
    if (conf && (conf.verdict === "BUY" || conf.verdict === "SELL")) {
      level(conf.entryPrice, `Conf ${conf.verdict} (${conf.netScore})`, "#60a5fa", 0);
      level(conf.stopLoss, "Conf SL", "#ff6b81", 2);
      level(conf.takeProfit, `Conf TP (${conf.riskReward}R)`, "#3dd9a4", 2);
    }
    try {
      allMarkers.sort((x, y) => x.time - y.time);
      if (window.LightweightCharts?.createSeriesMarkers && (!markerApi || markerSeries !== candleSeries)) {
        markerApi = window.LightweightCharts.createSeriesMarkers(candleSeries, []);
        markerSeries = candleSeries;
      }
      markerApi?.setMarkers(allMarkers);
    } catch (_) {}
    for (const d of workspace.drawings[symbol] || []) {
      if (d.kind === "horizontal")
        level(d.points[0].price, d.label || "My level", "#deb675", 0);
      else
        line(
          d.points.map((p) => ({ time: p.time, value: p.price })),
          "#deb675",
        );
    }
  }
  function renderConfluenceAndPine(data) {
    const conf = data?.confluence;
    const pat = data?.patterns;
    if ($("confluenceVerdictBadge")) {
      const v = conf?.verdict || "WAIT";
      text("confluenceVerdictBadge", `CONFLUENCE: ${v} (${conf?.netScore ?? 0})`);
      $("confluenceVerdictBadge").className =
        "badge " + (v === "BUY" ? "connected" : v === "SELL" ? "live" : "");
    }
    if ($("patternSummaryText")) {
      if (pat?.counts) {
        const activeList = (pat.patterns || []).slice(0, 6).map((p) => `${p.name} [${p.status}]`).join(" · ");
        text(
          "patternSummaryText",
          `${pat.counts.total} active patterns (${pat.counts.bullish}↑ / ${pat.counts.bearish}↓ out of ${pat.counts.catalogSize} rules)` +
            (activeList ? ` — ${activeList}` : ""),
        );
      } else {
        text("patternSummaryText", "No patterns detected on current window.");
      }
    }
    if ($("dataQualityNotice")) {
      const dq = pat?.dataQuality;
      const mtf = conf?.mtf ? `MTF (${conf.mtf.source}): ${conf.mtf.bullCount}↑ / ${conf.mtf.bearCount}↓` : "";
      text("dataQualityNotice", [mtf, dq?.note].filter(Boolean).join(" · "));
    }
    if ($("pineCodeOut") && data?.pineScript) {
      text("pineCodeOut", data.pineScript);
    }
  }
  function renderPerfTable(rep) {
    if (!$("patternPerfRows")) return;
    if ($("perfSummaryBadge")) {
      text("perfSummaryBadge", `${rep?.totalTrackedPatterns || 0} TRACKED · ${rep?.demotedCount || 0} DEMOTED`);
    }
    const rows = (rep?.patterns || []).slice(0, 20).map((p) => [
      p.name,
      p.category,
      String(p.trades),
      p.winRatePct + "%",
      String(p.expectancy),
      p.dynamicWeight + "x",
      p.demoted ? "DEMOTED" : p.boosted ? "BOOSTED" : "ACTIVE",
    ]);
    if (rows.length) renderTable("patternPerfRows", rows);
  }
  async function refreshPatternPanels() {
    try {
      const [hist, perf] = await Promise.all([
        api("plot-history?limit=15&symbol=" + encodeURIComponent(symbol)).catch(() => null),
        api("pattern-performance").catch(() => null),
      ]);
      if (hist?.entries && $("plotHistoryList")) {
        const target = $("plotHistoryList");
        target.replaceChildren();
        if (!hist.entries.length) {
          target.textContent = "No historical plot snapshots recorded yet.";
        } else {
          for (const e of hist.entries) {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "plot-hist-item";
            const outcomeTxt = e.outcome
              ? `Outcome: ${e.outcome.win ? "WIN" : "LOSS"} (${Number(e.outcome.pnl).toFixed(2)})`
              : "Pending / Observation";
            const head = document.createElement("strong");
            head.textContent = `${e.verdict} (${e.netScore ?? 0}) · ${new Date((e.barTime || 0) * 1000).toLocaleString()} · ${outcomeTxt}`;
            const sub = document.createElement("span");
            sub.className = "small muted";
            sub.textContent = `${(e.patterns || []).length} patterns · ${(e.agreeingCategories || []).join(", ") || "none"}`;
            btn.append(head, sub);
            btn.onclick = () => {
              if ($("pineCodeOut") && e.pineScript) text("pineCodeOut", e.pineScript);
              toast("Loaded historical Pine Script plot snapshot " + e.snapshotId);
            };
            target.append(btn);
          }
        }
      }
      if (perf) renderPerfTable(perf);
    } catch {}
  }
  async function loadMarket({ fit = true } = {}) {
    if (!user) return;
    const requested = symbol,
      requestId = ++marketRequest;
    text("dataAsOf", "Loading…");
    $("refreshChart").disabled = true;
    try {
      const data = await api(
        "market?symbol=" +
          encodeURIComponent(requested) +
          "&granularity=" +
          $("timeframe").value,
      );
      if (symbol !== requested || requestId !== marketRequest) return;
      market = data;
      initChart();
      if (!chart)
        throw new Error(
          "Chart library unavailable. Refresh after installing dependencies.",
        );
      candleSeries.setData(data.candles);
      emaSeries[0].setData(showEma ? emaData(data.candles, 20) : []);
      emaSeries[1].setData(showEma ? emaData(data.candles, 50) : []);
      renderOverlays();
      renderConfluenceAndPine(data);
      void refreshPatternPanels();
      if (fit) chart.timeScale().fitContent();
      $("chartEmpty").hidden = true;
      text(
        "marketMeta",
        data.source +
          (data.currency ? " · " + data.currency : "") +
          (data.execution
            ? " · closed candles"
            : " · imported data · analysis only"),
      );
      text(
        "dataAsOf",
        "Last closed bar " + new Date(data.asOf * 1000).toLocaleString(),
      );
      const a = data.analysis;
      text("rsiValue", a.rsi14 === null ? "—" : fmt(a.rsi14, 1));
      text("atrValue", a.atr14 === null ? "—" : fmt(a.atr14, 4));
      text("trendValue", fmt(a.channel.slope, 4));
      text(
        "structureText",
        a.trend +
          " regression · " +
          a.levels.length +
          " clustered levels · " +
          a.pivots.length +
          " confirmed swings. Pivots appear only after three later closed bars. These are descriptive tools, not guaranteed turning points.",
      );
    } catch (e) {
      if (symbol === requested && requestId === marketRequest) {
        market = null;
        if (candleSeries) {
          candleSeries.setData([]);
          emaSeries.forEach((s) => s.setData([]));
          clearOverlays();
        }
        $("chartEmpty").hidden = false;
        text("dataAsOf", e.message);
        text("marketMeta", "Data unavailable · " + e.message);
      }
    } finally {
      $("refreshChart").disabled = false;
    }
  }
  $("refreshChart").onclick = loadMarket;
  $("timeframe").onchange = loadMarket;
  $("autoLevels").onclick = () => {
    showStructure = !showStructure;
    $("autoLevels").classList.toggle("selected", showStructure);
    renderOverlays();
  };
  $("emaToggle").onclick = () => {
    showEma = !showEma;
    $("emaToggle").classList.toggle("selected", showEma);
    if (market)
      emaSeries.forEach((s, i) =>
        s.setData(showEma ? emaData(market.candles, i ? 50 : 20) : []),
      );
  };
  document.querySelectorAll("[data-pat-cat]").forEach((btn) => {
    btn.onclick = () => {
      const cat = btn.dataset.patCat;
      if (enabledPatternCats.has(cat)) enabledPatternCats.delete(cat);
      else enabledPatternCats.add(cat);
      btn.classList.toggle("selected", enabledPatternCats.has(cat));
      renderOverlays();
    };
  });
  if ($("copyPineBtn")) {
    $("copyPineBtn").onclick = async () => {
      const code = $("pineCodeOut")?.textContent || "";
      try {
        await navigator.clipboard.writeText(code);
        toast("Copied TradingView Pine Script v5 to clipboard.");
      } catch {
        toast("Select and copy the Pine Script code block.");
      }
    };
  }
  if ($("downloadPineBtn")) {
    $("downloadPineBtn").onclick = () => {
      const code = $("pineCodeOut")?.textContent || "";
      const blob = new Blob([code], { type: "text/plain;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `quantgent-${symbol}-${$("timeframe").value}s.pine`;
      a.click();
      URL.revokeObjectURL(a.href);
    };
  }
  if ($("loadPlotHistoryGo")) {
    $("loadPlotHistoryGo").onclick = refreshPatternPanels;
  }
  if ($("aiAnalyzeHistoryGo")) {
    $("aiAnalyzeHistoryGo").onclick = async () => {
      const btn = $("aiAnalyzeHistoryGo");
      const out = $("aiHistoryOut");
      btn.disabled = true;
      out.hidden = false;
      out.textContent = "Analyzing current Pine Script plot + historical outcomes…";
      try {
        const res = await api("ai-analyze-history", {
          symbol,
          granularity: Number($("timeframe").value),
          candles: market?.candles || undefined,
        });
        const a = res.analysis || {};
        out.textContent =
          `AI Verdict: ${a.verdict || "WAIT"} (${a.confidence ?? 0}%)\n` +
          `Provider: ${a.provider || "deterministic"}\n` +
          `Reasoning: ${a.reasoning || ""}\n\n` +
          `Historical Lessons:\n- ${(a.historicalLessons || []).join("\n- ")}\n\n` +
          `Pattern Adjustments:\n- ${(a.patternAdjustmentHints || []).join("\n- ")}\n\n` +
          `Invalidation: ${a.invalidation || "—"}\n` +
          `Cannot Establish: ${a.uncertainty || "—"}`;
        void refreshPatternPanels();
      } catch (e) {
        out.textContent = "AI history analysis failed: " + e.message;
      } finally {
        btn.disabled = false;
      }
    };
  }
  function drawingMode(mode) {
    drawMode = drawMode === mode ? null : mode;
    firstPoint = null;
    text(
      "drawHint",
      drawMode === "trend"
        ? "Click two chart points"
        : drawMode === "horizontal"
          ? "Click a price level"
          : "",
    );
    $("drawHorizontal").classList.toggle("selected", drawMode === "horizontal");
    $("drawTrend").classList.toggle("selected", drawMode === "trend");
  }
  $("drawHorizontal").onclick = () => drawingMode("horizontal");
  $("drawTrend").onclick = () => drawingMode("trend");
  async function onChartClick(param) {
    if (!drawMode || !param.point || typeof param.time !== "number") return;
    const price = candleSeries.coordinateToPrice(param.point.y);
    if (!Number.isFinite(price) || price <= 0) return;
    const point = { time: param.time, price };
    let drawing;
    if (drawMode === "horizontal")
      drawing = { kind: "horizontal", points: [point] };
    else if (!firstPoint) {
      firstPoint = point;
      text("drawHint", "Click the second point");
      return;
    } else {
      if (firstPoint.time === point.time) {
        toast("Choose a different candle for the second point.");
        return;
      }
      drawing = {
        kind: "trend",
        points: [firstPoint, point].sort((a, b) => a.time - b.time),
      };
    }
    try {
      workspace = await api("workspace", {
        symbol,
        drawings: [...(workspace.drawings[symbol] || []), drawing],
      });
      drawingMode(drawMode);
      renderOverlays();
    } catch (e) {
      error(e);
    }
  }
  $("clearDrawings").onclick = async () => {
    try {
      workspace = await api("workspace", { symbol, drawings: [] });
      renderOverlays();
    } catch (e) {
      error(e);
    }
  };
  function activity(e) {
    const row = document.createElement("div");
    row.className = "event";
    const time = document.createElement("time"),
      message = document.createElement("span");
    time.textContent = new Date(e.at || Date.now()).toLocaleTimeString();
    message.textContent = e.msg;
    row.append(time, message);
    if (e.kind === "loss" || e.kind === "error") message.className = "bad";
    if (e.kind === "win") message.className = "good";
    $("activity").prepend(row);
    while ($("activity").children.length > 100)
      $("activity").lastChild.remove();
  }
  function renderStats(s) {
    if (!s) return;
    text("netPnl", money(s.netProfit));
    $("netPnl").className =
      s.netProfit > 0 ? "good" : s.netProfit < 0 ? "bad" : "";
    text("balance", money(s.balance ?? s.finalBalance));
    text("tradeCount", s.trades);
    text("drawdown", fmt(s.maxDrawdownPct) + "%");
  }
  function state(st) {
    if (!st) return;
    lastState = st;
    window.dispatchEvent(
      new CustomEvent("eden:status", {
        detail: {
          phase: st.inTrade
            ? "thinking"
            : st.risk.killSwitch
              ? "error"
              : "idle",
          label: st.inTrade
            ? "CONTRACT ACTIVE"
            : st.risk.killSwitch
              ? "ENTRIES STOPPED"
              : "QUANTGENT MODE",
        },
      }),
    );
    for (const id of [
      "riskStake",
      "riskLoss",
      "riskDrawdown",
      "riskTrades",
      "riskStreak",
      "riskCooling",
    ])
      $(id).disabled = !!st.running && st.mode !== "manual";
    const context = st.marketContext;
    if (context) {
      const broker = context.broker;
      text(
        "brokerGuard",
        broker?.siteStatus === "up" && broker.available
          ? "Broker reports this market available"
          : "Broker availability needs attention",
      );
      text(
        "guardDetails",
        broker
          ? "Deriv website_status + active_symbols · last verified " +
              new Date(broker.checkedAt).toLocaleTimeString() +
              ". Rechecked before entries. " +
              (broker.reason || "")
          : "Waiting for broker verification.",
      );
      const a = context.adaptive;
      text(
        "adaptiveState",
        !a.enabled
          ? "Adaptive reduction off. Your configured stake cap still applies."
          : !a.warmed
            ? "Adaptive reduction enabled · warming up 81 broker ticks."
            : (a.stressed
                ? "Volatility pressure detected"
                : "Volatility pressure below trigger") +
              " · latest stake cap " +
              fmt(a.stakeMultiplier * 100) +
              "% of your normal budget.",
      );
    }
    $("adaptiveRisk").disabled = !!st.running;
    renderStats(st.stats);
    if ($("riskStateBadge") && st.risk) {
      const lbl = st.risk.stateLabel || (st.risk.killSwitch ? "KILL SWITCH" : st.risk.coolingOff ? "COOLDOWN" : st.risk.recoveryMode ? "RECOVERY 0.5x" : "ACTIVE");
      text("riskStateBadge", "RISK: " + lbl);
      $("riskStateBadge").className = "badge " + (lbl === "ACTIVE" ? "connected" : "live");
    }
    if (st.patternPerformance) renderPerfTable(st.patternPerformance);
    text(
      "sessionState",
      st.inTrade
        ? "Contract in progress"
        : st.running
          ? st.mode === "manual"
            ? "Manual ticket ready"
            : "Automated strategy active"
          : st.risk.killSwitch
            ? "Kill switch engaged"
            : "Session paused",
    );
    text(
      "riskTitle",
      st.pendingReconciliation
        ? "Contract verification required"
        : st.risk.killSwitch
          ? "New entries are stopped"
          : st.running
            ? "Risk controls active"
            : "Session stopped",
    );
    text(
      "riskText",
      "Daily risk remaining: " +
        money(st.risk.remainingLossBudget) +
        ". " +
        st.risk.tradesToday +
        " trades recorded today. " +
        (st.pendingReconciliation
          ? "Use Journal → Recover to verify the broker contract."
          : "Stopping prevents new entries; submitted contracts still settle."),
    );
    $("buyGo").disabled = !!st.risk.killSwitch || st.inTrade;
    syncFullAutoUi(Boolean(st.running && st.mode !== "manual"));
    renderTradeRows(st.recentTrades || []);
  }
  let fullAutoSimActive = false;
  function syncFullAutoUi(active) {
    fullAutoSimActive = Boolean(active);
    const label = fullAutoSimActive
      ? "⚡ Full Auto Mode: ON"
      : "⚡ Full Auto Mode: OFF";
    if ($("fullAutoBtn")) {
      text("fullAutoBtn", label);
      $("fullAutoBtn").className = fullAutoSimActive ? "positive" : "primary";
    }
    if ($("fullAutoDeskBtn")) {
      text("fullAutoDeskBtn", label);
      $("fullAutoDeskBtn").className =
        (fullAutoSimActive ? "positive" : "primary") + " wide";
    }
  }
  async function toggleFullAutoMode() {
    text("orderError", "");
    const currentlyRunning =
      fullAutoSimActive || Boolean(lastState?.running && lastState?.mode !== "manual");
    if (currentlyRunning) {
      try {
        if (user?.deriv) {
          await api("stop", {});
          await stoppedState();
        } else {
          syncFullAutoUi(false);
          text("sessionState", "Session paused");
        }
        $("adaptiveRisk").disabled = false;
        activity({
          kind: "info",
          msg: "⚡ Full Auto Mode turned OFF by operator.",
        });
        toast("⚡ Full Auto Mode OFF. Automated entries paused.");
      } catch (e) {
        error(e);
      }
      return;
    }
    if (view !== "trade") setView("trade");
    mode(false);
    $("adaptiveRisk").checked = true;
    if (user?.deriv) {
      try {
        const r = await api("start", {
          ...sessionBody(),
          strategyId: $("strategy").value,
        });
        state(r.status);
        syncFullAutoUi(true);
        activity({
          kind: "win",
          msg:
            "⚡ Full Auto Mode ON · Adaptive risk + " +
            ($("strategy").selectedOptions?.[0]?.textContent ||
              $("strategy").value) +
            " active.",
        });
        toast("⚡ Full Auto Mode ON · Automated strategy + adaptive risk active.");
      } catch (e) {
        text("orderError", e.message);
        error(e);
      }
    } else {
      syncFullAutoUi(true);
      text("sessionState", "Full Auto Mode ready (Paper / Demo)");
      activity({
        kind: "win",
        msg: "⚡ Full Auto Mode ON (Paper / Adaptive Standby) · Connect Deriv demo/live or use Research Lab.",
      });
      toast(
        "⚡ Full Auto Mode ON (Adaptive Risk enabled). Connect a Deriv token in Connections to execute live/demo orders.",
      );
    }
  }
  if ($("fullAutoBtn")) $("fullAutoBtn").onclick = toggleFullAutoMode;
  if ($("fullAutoDeskBtn")) $("fullAutoDeskBtn").onclick = toggleFullAutoMode;
  async function account() {
    try {
      const d = await api("account");
      if (d.saved)
        renderStats({
          ...d.saved.stats,
          maxDrawdownPct: d.saved.stats.maxDrawdown,
        });
      text("balance", money(d.balance.balance));
      renderTradeRows(d.saved?.recentTrades?.slice().reverse() || []);
      text(
        "portfolio",
        d.portfolio.length
          ? d.portfolio
              .map(
                (c) =>
                  "#" +
                  c.contract_id +
                  " · " +
                  c.contract_type +
                  " · " +
                  (c.symbol || c.underlying || "") +
                  " · " +
                  money(c.buy_price),
              )
              .join(" | ")
          : "No open contracts reported by Deriv.",
      );
      renderTable(
        "statementRows",
        d.statement.map((t) => [
          new Date(Number(t.transaction_time) * 1000).toLocaleString(),
          t.action_type,
          String(t.contract_id || "—"),
          fmt(Number(t.amount)),
        ]),
      );
      if (d.saved?.pendingTrade) {
        $("reconcileId").value = d.saved.pendingTrade.contractId || "";
        text("riskTitle", "Unresolved contract");
        text("riskText", "Verify this contract in Journal before restarting.");
      }
      return d;
    } catch (e) {
      error(e);
    }
  }
  $("refreshAccount").onclick = account;
  $("journalRefresh").onclick = account;
  function renderTable(id, rows) {
    const target = $(id);
    target.replaceChildren();
    for (const row of rows) {
      const tr = document.createElement("tr");
      for (const value of row) {
        const td = document.createElement("td");
        td.textContent = String(value);
        tr.append(td);
      }
      target.append(tr);
    }
  }
  function renderTradeRows(trades) {
    renderTable(
      "tradeRows",
      trades.map((t) => [
        new Date(t.at).toLocaleString(),
        t.contractId || "—",
        t.type,
        money(t.stake),
        money(t.profit),
        money(t.balance),
      ]),
    );
  }
  function sessionBody() {
    return {
      symbol,
      risk: risk(),
      adaptiveRisk: $("adaptiveRisk").checked,
      liveConfirmation: $("liveConfirmation").value.trim(),
    };
  }
  function mode(isManual) {
    manual = isManual;
    $("manualTab").classList.toggle("selected", manual);
    $("autoTab").classList.toggle("selected", !manual);
    $("manualControls").hidden = !manual;
    $("autoControls").hidden = manual;
    $("quoteGo").hidden = !manual;
    $("autoStart").hidden = manual;
    $("quotePreview").hidden = true;
    quote = null;
  }
  $("manualTab").onclick = () => mode(true);
  $("autoTab").onclick = () => mode(false);
  $("quoteGo").onclick = async () => {
    text("orderError", "");
    $("quoteGo").disabled = true;
    try {
      quote = await api("order/quote", {
        ...sessionBody(),
        type: $("direction").value,
        stake: +$("stake").value,
        duration: +$("duration").value,
      });
      $("quotePreview").hidden = false;
      $("buyGo").disabled = false;
      text(
        "quoteDetails",
        quote.type +
          " · " +
          quote.duration +
          " ticks\nStake " +
          quote.currency +
          " " +
          fmt(quote.stake) +
          " · Net win " +
          fmt(quote.netWin) +
          "\nBreak-even win rate " +
          fmt(quote.breakEvenWinRatePct) +
          "%\nAccount " +
          quote.account +
          " · " +
          (quote.isVirtual ? "DEMO" : "REAL MONEY"),
      );
      text(
        "quoteExpiry",
        "Expires " +
          new Date(quote.expiresAt).toLocaleTimeString() +
          ". Changing market or order inputs invalidates this preview.",
      );
    } catch (e) {
      text("orderError", e.message);
    } finally {
      $("quoteGo").disabled = false;
    }
  };
  for (const id of [
    "direction",
    "stake",
    "duration",
    "liveConfirmation",
    "riskStake",
    "riskLoss",
    "riskDrawdown",
    "riskTrades",
    "riskStreak",
    "riskCooling",
  ])
    $(id).oninput = () => {
      quote = null;
      $("quotePreview").hidden = true;
    };
  $("buyGo").onclick = async () => {
    if (!quote) return;
    const q = quote;
    quote = null;
    $("buyGo").disabled = true;
    text("orderError", "");
    try {
      await api("order/buy", {
        quoteId: q.quoteId,
        liveConfirmation: $("liveConfirmation").value.trim(),
      });
      $("quotePreview").hidden = true;
      activity({
        kind: "buy",
        msg: "Purchase submitted. Awaiting broker settlement.",
      });
    } catch (e) {
      text("orderError", e.message);
    }
  };
  $("autoStart").onclick = async () => {
    text("orderError", "");
    $("autoStart").disabled = true;
    try {
      const r = await api("start", {
        ...sessionBody(),
        strategyId: $("strategy").value,
      });
      state(r.status);
    } catch (e) {
      text("orderError", e.message);
    } finally {
      $("autoStart").disabled = false;
    }
  };
  async function stoppedState(killed = false) {
    const current = await api("status");
    if (current.status) state(current.status);
    else if (lastState)
      state({
        ...lastState,
        running: false,
        inTrade: false,
        risk: {
          ...lastState.risk,
          killSwitch: killed || lastState.risk.killSwitch,
        },
      });
  }
  $("stopSession").onclick = async () => {
    try {
      await api("stop", {});
      await stoppedState();
      syncFullAutoUi(false);
      $("adaptiveRisk").disabled = false;
      for (const id of [
        "riskStake",
        "riskLoss",
        "riskDrawdown",
        "riskTrades",
        "riskStreak",
        "riskCooling",
      ])
        $(id).disabled = false;
      quote = null;
      $("quotePreview").hidden = true;
      toast(
        "New entries stopped. An already submitted contract may still be settling.",
      );
    } catch (e) {
      error(e);
    }
  };
  $("killAll").onclick = async () => {
    try {
      await api("kill", { on: true });
      await api("stop", {});
      await stoppedState(true);
      $("adaptiveRisk").disabled = false;
      for (const id of [
        "riskStake",
        "riskLoss",
        "riskDrawdown",
        "riskTrades",
        "riskStreak",
        "riskCooling",
      ])
        $(id).disabled = false;
      quote = null;
      $("quotePreview").hidden = true;
      toast(
        "Kill switch engaged. Submitted contracts must settle or be reconciled.",
      );
    } catch (e) {
      error(e);
    }
  };
  $("clearKill").onclick = async () => {
    try {
      await api("kill", { on: false });
      toast(
        "Kill switch cleared. This does not start trading or clear an unresolved contract.",
      );
    } catch (e) {
      error(e);
    }
  };
  $("saveAppId").onclick = async () => {
    try {
      await api("settings", { appId: $("appId").value.trim() });
      await refreshMe();
      toast("Application ID saved. Market data can now be requested.");
    } catch (e) {
      error(e);
    }
  };
  $("connectDeriv").onclick = async () => {
    $("connectDeriv").disabled = true;
    try {
      await api("connect-deriv", {
        appId: $("appId").value.trim(),
        token: $("brokerToken").value.trim(),
      });
      $("brokerToken").value = "";
      await refreshMe();
      await account();
      toast("Account verified. No order has been placed.");
    } catch (e) {
      error(e);
    } finally {
      $("connectDeriv").disabled = false;
    }
  };
  $("disconnectDeriv").onclick = async () => {
    try {
      await api("disconnect-deriv", {});
      await refreshMe();
      toast("Broker disconnected.");
    } catch (e) {
      error(e);
    }
  };
  function parseCsv(raw) {
    const lines = [];
    let row = [],
      value = "",
      quoted = false;
    for (let i = 0; i < raw.length; i++) {
      const c = raw[i];
      if (c === '"') {
        if (quoted && raw[i + 1] === '"') {
          value += '"';
          i++;
        } else quoted = !quoted;
      } else if (c === "," && !quoted) {
        row.push(value);
        value = "";
      } else if ((c === "\n" || c === "\r") && !quoted) {
        if (c === "\r" && raw[i + 1] === "\n") i++;
        row.push(value);
        if (row.some((v) => v.trim())) lines.push(row);
        row = [];
        value = "";
      } else value += c;
    }
    if (quoted) throw new Error("Unclosed CSV quote.");
    row.push(value);
    if (row.some((v) => v.trim())) lines.push(row);
    const headers = (lines.shift() || []).map((s) =>
      s
        .trim()
        .toLowerCase()
        .replace(/^\uFEFF/, ""),
    );
    for (const key of ["open", "high", "low", "close"])
      if (!headers.includes(key))
        throw new Error("CSV is missing " + key + ".");
    const timeCol = headers.indexOf("time") >= 0 ? "time" : "date";
    if (!headers.includes(timeCol))
      throw new Error("CSV needs date or UTC-second time.");
    return lines.map((cols) => {
      const get = (k) => cols[headers.indexOf(k)]?.trim();
      const t = get(timeCol);
      const time = /^\d{9,11}$/.test(t)
        ? Number(t)
        : Math.floor(Date.parse(t) / 1000);
      const c = { time };
      for (const k of ["open", "high", "low", "close", "volume"]) {
        const v = get(k);
        if (k !== "volume" && !v) throw new Error("Missing " + k + " value.");
        c[k] = Number(v || 0);
      }
      return c;
    });
  }
  $("equityVenue").onchange = () => {
    const us = $("equityVenue").value === "US";
    $("jseCurrency").value = us ? "USD" : "JMD";
    $("jseCurrency").disabled = us;
    $("jseSymbol").placeholder = us ? "AAPL" : "NCBFG";
  };
  $("importJse").onclick = async () => {
    try {
      const file = $("jseFile").files[0];
      if (!file || file.size > 800000)
        throw new Error("Choose an OHLCV file smaller than 800 KB.");
      const raw = await file.text(),
        candles = file.name.toLowerCase().endsWith(".json")
          ? JSON.parse(raw)
          : parseCsv(raw);
      const id =
        $("equityVenue").value +
        ":" +
        $("jseSymbol").value.trim().toUpperCase();
      await api("equities/import", {
        symbol: id,
        candles,
        source: $("jseSource").value.trim(),
        currency: $("jseCurrency").value,
      });
      workspace = await api("workspace");
      setView("trade");
      await selectMarket(id);
      toast(
        "Imported " + id + ". Analysis only; no equity order API is connected.",
      );
    } catch (e) {
      error(e);
    }
  };
  function loaded(data, label) {
    const prices = Array.isArray(data) ? data : data.prices;
    if (
      !Array.isArray(prices) ||
      prices.length < 100 ||
      prices.length > 10000 ||
      prices.some((p) => !Number.isFinite(p) || p <= 0)
    )
      throw new Error("Need 100–10,000 numeric chronological tick prices.");
    dataset = Array.isArray(data) ? { prices } : data;
    datasetRevision++;
    report = null;
    $("exportReport").disabled = true;
    $("comparisonRows").innerHTML =
      '<tr><td colspan="7" class="muted">Dataset changed. Run a new comparison.</td></tr>';
    text("researchEquity", "Run a comparison to see the six equity paths.");
    $("equityLegend").replaceChildren();
    text("evidenceData", "New dataset loaded");
    text(
      "researchNotes",
      "New dataset loaded. Run a comparison to see results for these ticks.",
    );
    text("researchError", "");
    text("datasetIdentity", "");
    text(
      "evidenceQuality",
      dataset.practiceOnly ? "Practice data only" : "Awaiting comparison",
    );
    text(
      "evidenceDetail",
      dataset.practiceOnly
        ? "Generated practice ticks teach the interface; their returns are not market evidence."
        : "Run a fresh comparison for this dataset.",
    );
    $("diagnosticStrategy").replaceChildren(
      new Option("Run a comparison first", ""),
    );
    $("diagnosticStrategy").disabled = true;
    riskDrilldown();
    text(
      "datasetLabel",
      label +
        " · " +
        prices.length.toLocaleString() +
        " ticks" +
        (dataset.times
          ? " · " +
            new Date(dataset.times[0] * 1000).toLocaleString() +
            " → " +
            new Date(dataset.times.at(-1) * 1000).toLocaleString()
          : ""),
    );
    if (Number.isInteger(dataset.pipSize))
      $("researchPips").value = dataset.pipSize;
    $("exportTicks").disabled = false;
  }
  $("researchFile").onchange = async () => {
    try {
      const file = $("researchFile").files[0];
      if (!file || file.size > 350000)
        throw new Error("Choose a JSON tick file smaller than 350 KB.");
      loaded(JSON.parse(await file.text()), file.name);
    } catch (e) {
      error(e);
    }
  };
  $("downloadHistory").onclick = async () => {
    $("downloadHistory").disabled = true;
    try {
      if (/^(JSE|US):/.test(symbol))
        throw new Error("Deriv tick research needs a Deriv market.");
      const end = $("historyEnd").value
        ? Math.floor(new Date($("historyEnd").value).getTime() / 1000)
        : null;
      const data = await api(
        "history?symbol=" + symbol + (end ? "&end=" + end : ""),
      );
      loaded(data, "Deriv " + symbol);
    } catch (e) {
      error(e);
    } finally {
      $("downloadHistory").disabled = false;
    }
  };
  function download(name, data) {
    const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      }),
      url = URL.createObjectURL(blob),
      a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  $("exportTicks").onclick = () =>
    dataset && download("quantgent-ticks.json", dataset);
  $("exportReport").onclick = () =>
    report && download("quantgent-comparison.json", report);
  function riskDrilldown() {
    const r = report?.results.find(
        (r) => r.id === $("diagnosticStrategy").value,
      ),
      d = r?.riskDiagnostics;
    text(
      "diagnosticStreak",
      d ? d.longestLosingStreak + " consecutive losses" : "No settled trades",
    );
    text(
      "diagnosticRecovery",
      !d
        ? "—"
        : d.recoveryUnbounded
          ? "No finite recovery after total loss"
          : fmt(d.recoveryFromMaxDrawdownPct) +
            "% gain to recover worst drawdown",
    );
    text(
      "diagnosticUnderwater",
      d ? d.longestUnderwaterTrades + " trades below the prior peak" : "—",
    );
    text(
      "diagnosticTail",
      d?.tail
        ? fmt(d.tail.expectedShortfall95LossPerStake, 4) +
            " loss per unit staked"
        : "Needs at least 20 settled trades",
    );
    renderTable(
      "payoutRows",
      d
        ? d.payoutSensitivity.map((s) => [
            fmt(s.netWinPerStake * 100) + "%",
            fmt(s.breakEvenWinRatePct) + "%",
            fmt(s.outcomeReplayPerStake, 4),
          ])
        : [["—", "—", "No settled trades"]],
    );
  }
  $("diagnosticStrategy").onchange = riskDrilldown;
  function researchEvidence(report) {
    text(
      "evidenceData",
      (report.ticks - report.splitIndex).toLocaleString() + " held-out ticks",
    );
    const small = report.results.filter((r) => r.holdout.trades < 100).length;
    text(
      "evidenceQuality",
      report.dataset.kind === "generated-practice"
        ? "Practice data only"
        : small
          ? "Limited sample size"
          : "Inspect uncertainty and stability",
    );
    text(
      "evidenceDetail",
      (report.dataset.kind === "generated-practice"
        ? "Generated practice ticks teach the interface; their returns are not market evidence. "
        : "") +
        small +
        " of " +
        report.results.length +
        " strategies have fewer than 100 held-out trades. Positive P&L alone does not establish a repeatable edge.",
    );
    text(
      "datasetIdentity",
      "Input " +
        report.dataset.sha256.slice(0, 16) +
        "… · engine " +
        report.engineVersion +
        " · full fingerprint in exported report",
    );
    const pick = $("diagnosticStrategy"),
      previous = pick.value;
    pick.replaceChildren();
    for (const r of report.results) {
      const option = document.createElement("option");
      option.value = r.id;
      option.textContent = r.name;
      pick.append(option);
    }
    if (report.results.some((r) => r.id === previous)) pick.value = previous;
    pick.disabled = false;
    riskDrilldown();
    const target = $("researchEquity"),
      legend = $("equityLegend");
    target.replaceChildren();
    legend.replaceChildren();
    const ns = "http://www.w3.org/2000/svg",
      svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 900 285");
    svg.setAttribute("role", "img");
    svg.setAttribute(
      "aria-label",
      "Held-out simulated equity paths for previous and current strategies",
    );
    const values = report.results.flatMap((r) =>
      r.equityPath.map((p) => p.balance),
    );
    let lo = Math.min(...values),
      hi = Math.max(...values);
    if (hi === lo) {
      lo -= 1;
      hi += 1;
    }
    const pad = (hi - lo) * 0.08;
    lo -= pad;
    hi += pad;
    const X = (t) =>
        65 +
        ((t - report.splitIndex) /
          Math.max(1, report.ticks - report.splitIndex)) *
          810,
      Y = (v) => 245 - ((v - lo) / (hi - lo)) * 215;
    const add = (tag, attrs, textValue) => {
      const e = document.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
      if (textValue !== undefined) e.textContent = textValue;
      svg.append(e);
      return e;
    };
    for (let i = 0; i <= 4; i++) {
      const value = lo + ((hi - lo) * i) / 4,
        y = Y(value);
      add("line", { x1: 65, x2: 875, y1: y, y2: y, stroke: "#253040" });
      add(
        "text",
        {
          x: 55,
          y: y + 4,
          "text-anchor": "end",
          fill: "#91a2b6",
          "font-size": 11,
        },
        fmt(value, 0),
      );
    }
    add(
      "text",
      { x: 65, y: 275, fill: "#91a2b6", "font-size": 11 },
      "Holdout begins",
    );
    add(
      "text",
      {
        x: 875,
        y: 275,
        "text-anchor": "end",
        fill: "#91a2b6",
        "font-size": 11,
      },
      "Last observed decision",
    );
    const colors = [
      "#77839a",
      "#ba8ba1",
      "#f6a64f",
      "#60c7b6",
      "#7b9ef0",
      "#d5bc70",
    ];
    report.results.forEach((r, i) => {
      const points = r.equityPath
        .map((p) => X(p.tick) + "," + Y(p.balance))
        .join(" ");
      add("polyline", {
        points,
        fill: "none",
        stroke: colors[i],
        "stroke-width": r.legacy ? 1.5 : 2,
        "stroke-dasharray": r.legacy ? "5 5" : "none",
      });
      const entry = document.createElement("span"),
        dot = document.createElement("i");
      dot.style.backgroundColor = colors[i];
      entry.append(
        dot,
        document.createTextNode(r.name + (r.legacy ? " · previous" : "")),
      );
      legend.append(entry);
    });
    target.append(svg);
  }
  $("compareGo").onclick = async () => {
    text("researchError", "");
    $("compareGo").disabled = true;
    try {
      if (!dataset) throw new Error("Load a recorded tick dataset first.");
      const revision = datasetRevision;
      const comparison = await api("research/compare", {
        prices: dataset.prices,
        times: dataset.times,
        datasetKind:
          dataset.practiceOnly === true ? "generated-practice" : "unverified",
        startingBalance: +$("researchBalance").value,
        netPayout: +$("researchPayout").value / 100,
        pipSize: +$("researchPips").value,
        entryDelayTicks: +$("researchDelay").value,
        tickIntervalMs: +$("researchInterval").value,
        risk: risk(),
      });
      if (revision !== datasetRevision) return;
      report = comparison;
      renderTable(
        "comparisonRows",
        report.results.map((r) => [
          r.name + (r.legacy ? " · previous" : ""),
          r.holdout.trades,
          fmt(r.holdout.netProfit),
          fmt(r.holdout.maxDrawdownPct) + "%",
          r.holdout.expectancyPerTrade === null
            ? "—"
            : fmt(r.holdout.expectancyPerTrade, 4),
          r.sequenceStress
            ? fmt(r.sequenceStress.shuffledDrawdownP95Pct) + "%"
            : "Insufficient trades",
          r.windows.map((w) => fmt(w.netProfit)).join(" / "),
        ]),
      );
      researchEvidence(report);
      text(
        "researchNotes",
        selectionNote(report.selection) +
          report.notes.join(" ") +
          " Samples below 100 trades are weak evidence. Inspect exported reports for uncertainty intervals.",
      );
      $("exportReport").disabled = false;
    } catch (e) {
      text("researchError", e.message);
    } finally {
      $("compareGo").disabled = false;
    }
  };
  // Pattern evidence: the recorded walk-forward study (patternEvidence.js), drawn from data with DOM nodes only.
  let patternData = null,
    patternLoading = false;
  async function loadPatternEvidence() {
    if (patternData || patternLoading) return;
    patternLoading = true;
    try {
      patternData = await api("research/patterns");
    } catch (e) {
      text("patternSummary", "Pattern evidence unavailable: " + e.message);
      return;
    } finally {
      patternLoading = false;
    }
    const sets = Object.entries(patternData.sets || {});
    if (!sets.length) {
      text("patternSummary", "No recorded pattern study yet: run node tools/pattern-evidence.js.");
      return;
    }
    $("patternSet").replaceChildren(
      ...sets.map(([key, s]) => {
        const o = document.createElement("option");
        o.value = key;
        o.textContent = s.label;
        return o;
      }),
    );
    $("patternSet").onchange = () => {
      patternHorizons();
      drawPatternForest();
    };
    $("patternHorizon").onchange = drawPatternForest;
    patternHorizons();
    drawPatternForest();
  }
  function patternHorizons() {
    const s = patternData.sets[$("patternSet").value];
    $("patternHorizon").replaceChildren(
      ...s.horizons.map((h) => {
        const o = document.createElement("option");
        o.value = String(h);
        o.textContent = h + " bar" + (h === 1 ? "" : "s");
        return o;
      }),
    );
    $("patternHorizon").value = String(s.plotHorizon || s.horizons[0]);
  }
  function drawPatternForest() {
    const s = patternData.sets[$("patternSet").value],
      h = $("patternHorizon").value,
      rows = (s.forest && s.forest[h]) || [],
      total = (s.forestTotal && s.forestTotal[h]) || rows.length,
      u = s.summary;
    text(
      "patternSummary",
      s.bars + " bars · " + u.events + " confirmations · " + u.tested + " pattern-and-horizon tests. " +
        (u.heldOut ? u.heldOut + " held out of sample." : "None survived the false-discovery correction and the hold-out.") +
        (s.hasVolume ? "" : " The data has no volume, so volume patterns (pale) ran on zeros.") +
        (rows.length < total ? " Showing the " + rows.length / 2 + " best and worst of " + total + "." : ""),
    );
    const target = $("patternForest");
    target.replaceChildren();
    if (!rows.length) {
      const p = document.createElement("p");
      p.className = "small muted";
      p.textContent = "No pattern had 10 or more separate events here.";
      target.append(p);
      return;
    }
    const ns = "http://www.w3.org/2000/svg",
      W = 900,
      left = 290,
      rowH = 18,
      top = 10,
      gap = rows.length < total ? 1 : 0,
      H = top + (rows.length + gap) * rowH + 28,
      span = Math.max(0.25, ...rows.map((r) => Math.max(Math.abs(r.low), Math.abs(r.high)))),
      x = (v) => (left + ((v + span) / (2 * span)) * (W - left - 30)).toFixed(1),
      svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Average move after each pattern with 95% intervals, " + s.label + ", " + h + " bars ahead");
    const el = (parent, tag, attrs, words) => {
      const e = document.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
      if (words !== undefined) e.textContent = words;
      parent.append(e);
      return e;
    };
    el(svg, "line", { x1: x(0), y1: 0, x2: x(0), y2: H - 22, class: "pf-zero" });
    rows.forEach((r, i) => {
      const y = top + (i + (gap && i >= rows.length / 2 ? 1 : 0)) * rowH + rowH / 2,
        cls = r.verdict === "held_out_of_sample" ? "pf-held" : /^found/.test(r.verdict) ? "pf-found" : "pf-none";
      el(svg, "text", { x: left - 46, y: y + 4, "text-anchor": "end", class: "pf-label" },
        (r.name.length > 34 ? r.name.slice(0, 33) + "…" : r.name) + (r.direction === "bullish" ? " ▲" : " ▼"));
      el(svg, "text", { x: left - 8, y: y + 4, "text-anchor": "end", class: "pf-n" }, String(r.n));
      el(svg, "line", { x1: x(r.low), y1: y, x2: x(r.high), y2: y, class: cls });
      const dot = el(svg, "circle", { cx: x(r.mean), cy: y, r: 4, class: cls + (r.flags && r.flags.length ? " pf-pale" : "") });
      el(dot, "title", {}, r.name + " · " + r.n + " events · " + r.mean.toFixed(3) + " ATR (" + r.low.toFixed(3) + " to " + r.high.toFixed(3) + ")");
    });
    if (gap)
      el(svg, "text", { x: left - 46, y: top + (rows.length / 2) * rowH + rowH / 2 + 4, "text-anchor": "end", class: "pf-n" },
        "… " + (total - rows.length) + " more in between");
    for (const v of [-span, 0, span])
      el(svg, "text", { x: x(v), y: H - 6, "text-anchor": "middle", class: "pf-n" }, v.toFixed(2) + " ATR");
    target.append(svg);
  }
  // The winner of a comparison, deflated for how many strategies were tried (robustStats.js on the server).
  function selectionNote(sel) {
    if (!sel || !sel.best || !sel.overfitting) return "";
    const pct = (x) => (x === null || x === undefined ? "·" : Math.round(x * 100) + "%");
    const name = (report.results.find((r) => r.id === sel.best.id) || {}).name || sel.best.id;
    return (
      "Best of " + sel.compared + " by Sharpe: " + name + ". Chance its edge is real, allowing for the " +
      sel.compared + " tries: " + pct(sel.deflatedSharpe && sel.deflatedSharpe.probability) +
      " (" + pct(sel.probabilisticSharpe) + " on its own). Chance the in-sample winner is overfitted: " +
      pct(sel.overfitting.probability) + ". "
    );
  }
  function notes() {
    const target = $("notes");
    target.replaceChildren();
    for (const note of workspace.journal || []) {
      const div = document.createElement("div"),
        time = document.createElement("time"),
        p = document.createElement("p");
      time.textContent =
        new Date(note.at).toLocaleString() +
        " · " +
        (note.symbol || "Research");
      p.textContent = note.text;
      div.append(time, p);
      target.append(div);
    }
  }
  $("saveNote").onclick = async () => {
    try {
      workspace = await api("workspace", {
        symbol,
        journalNote: $("journalNote").value,
      });
      $("journalNote").value = "";
      notes();
    } catch (e) {
      error(e);
    }
  };
  $("reconcileGo").onclick = async () => {
    $("reconcileGo").disabled = true;
    try {
      const r = await api("reconcile", {
        contractId: $("reconcileId").value.trim(),
      });
      text(
        "reconcileResult",
        r.resolved
          ? "Broker settlement recorded: " +
              money(r.profit) +
              ". Kill switch remains on until you clear it."
          : "Contract is still open at Deriv. No settlement recorded.",
      );
      if (r.status) state(r.status);
    } catch (e) {
      text("reconcileResult", e.message);
    } finally {
      $("reconcileGo").disabled = false;
    }
  };
  async function boot() {
    await refreshMe();
    $("auth").hidden = true;
    $("desk").hidden = false;
    workspace = await api("workspace");
    watchlist();
    loadMarkets();
    notes();
    const d = await api("strategies");
    $("strategy").replaceChildren();
    for (const s of d.strategies) {
      const o = document.createElement("option");
      o.value = s.id;
      o.textContent = s.name;
      $("strategy").append(o);
    }
    const description = () =>
      text(
        "strategyDescription",
        d.strategies.find((s) => s.id === $("strategy").value)?.blurb || "",
      );
    $("strategy").onchange = description;
    description();
    if (window.io && !socket) {
      socket = io("/quant", { path: "/quant-io", withCredentials: true });
      socket.on("log", activity);
      socket.on("state", state);
      socket.on("connect_error", () =>
        text(
          "footerStatus",
          "Session updates disconnected. Refresh account to verify broker state.",
        ),
      );
    }
    const st = await api("status");
    if (st.status) state(st.status);
    if (user.deriv) await account();
    initChart();
    if (user.deriv || user.appId) await loadMarket();
    setView(view);
    window.dispatchEvent(new CustomEvent("quantgent-ready"));
  }
  window.QuantgentWorkspace = {
    navigate: (next) => {
      if (
        user &&
        ["eden", "trade", "research", "connections", "journal"].includes(next)
      )
        setView(next);
    },
    summary: () => ({
      signedIn: !!user,
      email: user?.email,
      connected: !!user?.deriv,
      isVirtual: user?.deriv?.isVirtual,
      account: user?.deriv?.loginid,
      hasDataset: !!dataset,
    }),
    practice: () => {
      if (!user) return false;
      let seed = 24681,
        price = 100;
      const prices = Array.from({ length: 2000 }, () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        price = Math.max(1, price + (seed / 4294967296 - 0.5) * 0.24);
        return Number(price.toFixed(3));
      });
      loaded(
        { prices, pipSize: 3, practiceOnly: true },
        "GENERATED PRACTICE DATA · not broker history",
      );
      setView("research");
      return true;
    },
  };
  boot().catch(() => {
    setAuth("login");
  });
  window.addEventListener("eden-mode-action", (e) => {
    if (
      ["eden", "trade", "research", "journal", "connections"].includes(e.detail)
    )
      setView(e.detail);
    if (e.detail === "guide") window.QuantgentGuide?.open();
  });
  setInterval(() => {
    if (
      user &&
      market &&
      view === "trade" &&
      !document.hidden &&
      !drawMode &&
      !/^(JSE|US):/.test(symbol)
    )
      loadMarket({ fit: false });
  }, 30000);
  window.addEventListener("beforeunload", () => {
    socket?.disconnect();
  });
})();
