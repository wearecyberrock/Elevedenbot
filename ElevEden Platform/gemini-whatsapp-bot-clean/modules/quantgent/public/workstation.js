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
    trade: "M3 17l5-7 5 3 8-10 M3 21h18",
    research: "M12 3l9 9-9 9-9-9Z M12 8v8 M8 12h8",
    journal: "M5 3h14v18H5Z M8 8h8 M8 12h8 M8 16h5",
    connections: "M4 6h16 M4 12h16 M4 18h16 M8 3v6 M16 9v6 M10 15v6",
    logout: "M10 3H4v18h6 M9 12h12 M17 8l4 4-4 4",
  };
  for (const button of document.querySelectorAll(".rail-tab")) {
    const kind = button.dataset.view || "logout";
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
    view = "trade",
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
    marketRequest = 0;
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
    view = next;
    document
      .querySelectorAll(".view")
      .forEach((e) => (e.hidden = e.id !== "view-" + next));
    document
      .querySelectorAll("[data-view]")
      .forEach((b) => b.classList.toggle("selected", b.dataset.view === next));
    window.dispatchEvent(
      new CustomEvent("eden:status", {
        detail: { phase: "idle", label: next.toUpperCase() + " MODE" },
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
  function watchlist() {
    const target = $("watchlist");
    target.replaceChildren();
    for (const id of workspace.watchlist) {
      const b = document.createElement("button");
      b.className = "watch-item" + (id === symbol ? " selected" : "");
      const a = document.createElement("span"),
        tag = document.createElement("small");
      a.textContent = id.startsWith("JSE:") ? id.slice(4) : names[id];
      tag.textContent = id.startsWith("JSE:") ? "JSE" : "DERIV";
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
    text("marketTitle", names[id] || id);
    const jse = id.startsWith("JSE:");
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
  }
  function level(price, title, color = "#b99b6c", style = 2) {
    if (!Number.isFinite(price)) return;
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
    renderStats(st.stats);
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
    renderTradeRows(st.recentTrades || []);
  }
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
  $("stopSession").onclick = async () => {
    try {
      await api("stop", {});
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
  $("importJse").onclick = async () => {
    try {
      const file = $("jseFile").files[0];
      if (!file || file.size > 800000)
        throw new Error("Choose an OHLCV file smaller than 800 KB.");
      const raw = await file.text(),
        candles = file.name.toLowerCase().endsWith(".json")
          ? JSON.parse(raw)
          : parseCsv(raw);
      const id = "JSE:" + $("jseSymbol").value.trim().toUpperCase();
      await api("jse/import", {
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
      if (symbol.startsWith("JSE:"))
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
  $("compareGo").onclick = async () => {
    text("researchError", "");
    $("compareGo").disabled = true;
    try {
      if (!dataset) throw new Error("Load a recorded tick dataset first.");
      report = await api("research/compare", {
        prices: dataset.prices,
        times: dataset.times,
        startingBalance: +$("researchBalance").value,
        netPayout: +$("researchPayout").value / 100,
        pipSize: +$("researchPips").value,
        entryDelayTicks: +$("researchDelay").value,
        tickIntervalMs: +$("researchInterval").value,
        risk: risk(),
      });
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
          r.windows.map((w) => fmt(w.netProfit)).join(" / "),
        ]),
      );
      text(
        "researchNotes",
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
  }
  boot().catch(() => {
    setAuth("login");
  });
  window.addEventListener("eden-mode-action", (e) => {
    if (["trade", "research", "journal", "connections"].includes(e.detail))
      setView(e.detail);
  });
  setInterval(() => {
    if (
      user &&
      market &&
      view === "trade" &&
      !document.hidden &&
      !drawMode &&
      !symbol.startsWith("JSE:")
    )
      loadMarket({ fit: false });
  }, 30000);
  window.addEventListener("beforeunload", () => {
    socket?.disconnect();
  });
})();
