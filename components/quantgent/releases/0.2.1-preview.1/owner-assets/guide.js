(() => {
  "use strict";
  const ui = window.QuantgentWorkspace;
  if (!ui) return;
  const steps = [
    {
      title: "Start with your demo workspace",
      short: "Your workspace",
      copy: "Your Assimilis owner session opens this workstation directly. Public charts work before you connect a broker. Research practice data is explicitly labelled and never used as live prices.",
      detail:
        "A demo account uses virtual funds. Check that the account badge says DEMO before testing orders. This guide never starts a strategy or places an order.",
      action: "Open Connections",
      view: "connections",
      target: "#derivSettingsForm",
    },
    {
      title: "Connect your Deriv demo account",
      short: "Connect Deriv",
      copy: "Open Settings, paste your PAT, App ID and demo account ID into Deriv connection settings, then choose Save credentials. After the service reloads, choose Verify demo connection. Never send your PAT through chat.",
      detail:
        "Create a trade-scoped PAT and App ID at Deriv. The server verifies an active demo account and a demo OTP socket. Never add payment permission. Public charts need no token. Verify account ID, DEMO badge, currency and balance before starting.",
      action: "Show server connection",
      view: "connections",
      target: "#derivSettingsForm",
    },
    {
      title: "Understand the candle chart",
      short: "Read the chart",
      copy: "Each candle shows the open, high, low and close for the selected timeframe. Green means it closed higher; red means lower. A 1-minute candle is different from a single tick.",
      detail:
        "Auto structure draws descriptive levels and channels. Level adds a horizontal line; Trendline joins two points you click. EMA smooths prices, RSI describes recent momentum and ATR measures price range. These tools do not guarantee the next move.",
      action: "Show the chart",
      view: "trade",
      target: "#chart",
    },
    {
      title: "Try the Strategy lab",
      short: "Test a hypothesis",
      copy: "Research compares the two previous strategies and four current hypotheses on the same last 30% of your ticks. Load recorded tick JSON or download public Deriv history without account credentials. You can also start with the generated practice dataset below.",
      detail:
        "Set the assumed net winning payout, starting balance, entry delay and tick precision. Compare, then inspect P&L, drawdown, trade count, later windows and Risk microscope. Few trades or profits on generated data are not evidence of a profitable strategy. The live adaptive volatility option is not replayed by this comparison.",
      action: "Open Strategy lab",
      view: "research",
      target: "#researchFile",
      practice: true,
    },
    {
      title: "Preview a manual demo contract",
      short: "Manual ticket",
      copy: "On Trade, choose Manual ticket. Check market, direction, stake, duration and risk limits. Preview broker quote shows the cost, total payout and break-even win rate. A quote preview is not a purchase.",
      detail:
        "Confirm purchase sends a real order to the connected account, including a virtual order on demo. Review the DEMO badge and exact quote yourself. A winning payout of 95% means a stake of 1 earns 0.95 profit on a win, with 1.95 returned in total. This guide does not press Preview or Confirm for you.",
      action: "Show the ticket",
      view: "trade",
      target: "#manualTab",
    },
    {
      title: "Understand automated mode",
      short: "Automation & limits",
      copy: "Automation runs the selected fixed strategy on server ticks after warmup. Configure the stake cap, daily loss limit, drawdown, trade limit and cooldowns before you choose Start automated strategy.",
      detail:
        "Closing your browser does not stop server trading. Use Stop session or Stop new entries to halt entries. An already purchased contract still settles. Optional volatility reduction can lower the budget after warmup; it does not choose a better strategy or guarantee fewer losses.",
      action: "Show execution controls",
      view: "trade",
      target: "#autoTab",
    },
    {
      title: "Check the broker record",
      short: "Journal & recovery",
      copy: "In Journal, refresh the broker statement and open contracts, compare recorded settlements and add notes about your decisions. If a connection fails after purchase, verify the exact contract with the broker.",
      detail:
        "Recover an unresolved contract using its Deriv contract ID only after stopping the session. Quantgent verifies the broker record. Do not delete trading state or change accounts to bypass an unresolved contract or a loss limit. JSE and U.S. equity imports are separate chart research; share orders are not connected.",
      action: "Open Journal",
      view: "journal",
      target: "#journalRefresh",
    },
  ];
  const terms = [
    [
      "Candle vs tick",
      "A tick is one quote update. A candle summarizes quotes over a timeframe. Upload real ticks to the tick backtest, rather than candle closes.",
    ],
    [
      "EMA",
      "Exponential moving average: a smoothed price line that puts more weight on recent prices. It can lag a reversal.",
    ],
    [
      "RSI",
      "Relative Strength Index: recent gains compared with losses, on a 0–100 scale. A high reading does not guarantee a fall.",
    ],
    [
      "ATR",
      "Average True Range: the typical price range over recent candles. It measures movement size, not direction.",
    ],
    [
      "Drawdown",
      "The decline from an earlier account-equity peak. A 20% loss needs a 25% gain on the remaining balance to recover.",
    ],
    [
      "Net payout & break-even",
      "Net payout is the profit on a win per unit staked. With a 95% net payout and full-stake losses, break-even requires about 51.28% wins.",
    ],
    [
      "Expectancy",
      "Average profit per completed simulated trade. Positive historical expectancy can disappear when payouts, costs or market behavior change.",
    ],
    [
      "Holdout & later windows",
      "The final 30% is evaluated chronologically. Repeatedly tuning against it makes it familiar data; use fresh data for a new assessment. Later windows expose unstable results.",
    ],
    [
      "Worst-tail loss",
      "Risk microscope describes the worst 5% of observed normalized trade returns. It is a sample statistic, not a maximum future loss.",
    ],
    [
      "Shuffled-order drawdown",
      "Reorders fixed historical P&L amounts to show ordering sensitivity. It does not replay strategy decisions, stake compounding or loss limits.",
    ],
    [
      "No chart or account data",
      "Check server credential status in Connections. Verify the demo account, trade scope and broker availability. Public charts are independent of trading credentials.",
    ],
    [
      "No automated trades",
      "Check that a session is running, warmup has completed and an entry signal occurred. Loss limits, cooldowns, an open contract or unavailable market can block entries. Do not raise risk just to force trades.",
    ],
    [
      "Jamaican and U.S. stocks",
      "Import licensed/broker OHLCV history in Connections to study the chart. Equity orders and live stock data feeds are not connected by the Deriv token.",
    ],
    [
      "Eden sound",
      "Open Enable sound, enable the local spoken welcome and adjust volume. Say hello replays Eden. Your browser may need a click after opening a new page. No microphone is required.",
    ],
  ];
  const dialog = document.createElement("dialog");
  dialog.id = "quantGuide";
  dialog.className = "quant-guide";
  dialog.setAttribute("aria-labelledby", "qgTitle");
  dialog.innerHTML =
    '<header class="qg-header"><div><span class="eyebrow">EDEN / YOUR FIRST SESSION</span><h2 id="qgTitle">A clear route through Quantgent.</h2></div><button type="button" id="qgClose" class="quiet" aria-label="Close Quantgent guide">×</button></header><div class="qg-tabs" role="tablist" aria-label="Guide sections"><button type="button" id="qgQuick" role="tab" aria-controls="qgSteps" aria-selected="true">Quick start</button><button type="button" id="qgReference" role="tab" aria-controls="qgTerms" aria-selected="false">Explain the screen</button></div><div id="qgSteps" role="tabpanel" aria-labelledby="qgQuick"><div class="qg-layout"><nav id="qgNav" aria-label="Quick start steps"></nav><article class="qg-article"><div id="qgAccount" class="qg-account"></div><span id="qgCount" class="eyebrow"></span><h3 id="qgStepTitle"></h3><p id="qgCopy"></p><p id="qgDetail" class="small muted"></p><div class="qg-actions"><button type="button" id="qgShow" class="primary"></button><button type="button" id="qgPractice" class="quiet">Load generated practice ticks</button></div><label class="qg-read"><input type="checkbox" id="qgRead"> I understand this step</label><div class="qg-pagination"><button type="button" id="qgPrev" class="quiet">← Previous</button><span id="qgProgress" class="small muted"></span><button type="button" id="qgNext" class="quiet">Next →</button></div></article></div></div><section id="qgTerms" role="tabpanel" aria-labelledby="qgReference" hidden><label>Find a term or problem<input type="search" id="qgSearch" placeholder="Try RSI, payout, no trades…"></label><div id="qgTermList"></div><p id="qgNoTerms" class="muted" hidden>No matching topics. Try another word.</p></section><footer class="qg-footer">Learning guide · opening a screen never starts trading.</footer>';
  document.body.append(dialog);
  const $ = (id) => document.getElementById(id);
  let step = 0,
    completed = [],
    returnFocus,
    storageKey = "";
  function restore() {
    storageKey = "quantgent-guide-v1:" + (ui.summary().email || "visitor");
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
      step = Number.isInteger(saved.step)
        ? Math.max(0, Math.min(steps.length - 1, saved.step))
        : 0;
      completed = Array.isArray(saved.completed)
        ? saved.completed.filter(
            (n) => Number.isInteger(n) && n >= 0 && n < steps.length,
          )
        : [];
    } catch {
      step = 0;
      completed = [];
    }
  }
  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ step, completed }));
    } catch {}
  }
  function render() {
    const s = steps[step],
      account = ui.summary();
    $("qgNav").replaceChildren();
    steps.forEach((s, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent =
        (completed.includes(i) ? "✓" : String(i + 1).padStart(2, "0")) +
        "  " +
        s.short;
      b.setAttribute("aria-current", i === step ? "step" : "false");
      b.onclick = () => {
        step = i;
        save();
        render();
      };
      $("qgNav").append(b);
    });
    $("qgAccount").textContent = !account.signedIn
      ? "You can read the guide before signing in."
      : !account.connected
        ? "Broker not connected. You can still practice in Research."
        : account.isVirtual
          ? "DEMO ACCOUNT · " + account.account
          : "LIVE ACCOUNT · this guide is designed for demo practice. Switch to your virtual account before testing orders.";
    $("qgAccount").classList.toggle(
      "qg-live",
      account.connected && !account.isVirtual,
    );
    $("qgCount").textContent = "STEP " + (step + 1) + " / " + steps.length;
    $("qgStepTitle").textContent = s.title;
    $("qgCopy").textContent = s.copy;
    $("qgDetail").textContent = s.detail;
    $("qgShow").textContent = account.signedIn
      ? s.action
      : "Sign in to explore the screens";
    $("qgPractice").hidden = !s.practice || !account.signedIn;
    $("qgRead").checked = completed.includes(step);
    $("qgPrev").disabled = step === 0;
    $("qgNext").textContent =
      step === steps.length - 1 ? "Finish guide" : "Next →";
    $("qgProgress").textContent =
      completed.length + " of " + steps.length + " understood";
  }
  function close() {
    dialog.close();
    if (returnFocus?.isConnected) returnFocus.focus();
  }
  function tab(reference) {
    $("qgSteps").hidden = reference;
    $("qgTerms").hidden = !reference;
    $("qgQuick").setAttribute("aria-selected", String(!reference));
    $("qgReference").setAttribute("aria-selected", String(reference));
    $("qgQuick").tabIndex = reference ? -1 : 0;
    $("qgReference").tabIndex = reference ? 0 : -1;
  }
  function open() {
    if (dialog.open) return;
    returnFocus = document.activeElement;
    restore();
    if (ui.summary().signedIn) {
      try {
        localStorage.setItem(storageKey + ":dismissed", "1");
      } catch {}
      $("guideWelcome").hidden = true;
    }
    render();
    tab(false);
    dialog.showModal();
    $("qgClose").focus();
  }
  document
    .querySelectorAll("[data-quant-guide]")
    .forEach((b) => b.addEventListener("click", open));
  $("qgClose").onclick = close;
  dialog.addEventListener("cancel", (e) => {
    e.preventDefault();
    close();
  });
  $("qgQuick").onclick = () => tab(false);
  $("qgReference").onclick = () => tab(true);
  dialog.querySelector(".qg-tabs").addEventListener("keydown", (e) => {
    if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
      e.preventDefault();
      const reference = e.key === "End" || e.key === "ArrowRight";
      tab(reference);
      $(reference ? "qgReference" : "qgQuick").focus();
    }
  });
  $("qgPrev").onclick = () => {
    step = Math.max(0, step - 1);
    save();
    render();
  };
  $("qgNext").onclick = () => {
    if (step === steps.length - 1) {
      close();
      return;
    }
    step++;
    save();
    render();
  };
  $("qgRead").onchange = () => {
    completed = completed.filter((i) => i !== step);
    if ($("qgRead").checked) completed.push(step);
    save();
    render();
  };
  $("qgShow").onclick = () => {
    const s = steps[step];
    close();
    if (!ui.summary().signedIn) {
      $("email").focus();
      return;
    }
    ui.navigate(s.view);
    requestAnimationFrame(() => {
      const target = document.querySelector(s.target);
      if (!target) return;
      target.scrollIntoView({ block: "center", behavior: "instant" });
      target.classList.add("qg-highlight");
      if (target.matches("input,button")) target.focus({ preventScroll: true });
      setTimeout(() => target.classList.remove("qg-highlight"), 2200);
    });
  };
  $("qgPractice").onclick = () => {
    if (ui.practice()) close();
  };
  const termRows = terms.map(([title, copy]) => {
    const d = document.createElement("details"),
      s = document.createElement("summary"),
      p = document.createElement("p");
    s.textContent = title;
    p.textContent = copy;
    d.append(s, p);
    $("qgTermList").append(d);
    return d;
  });
  $("qgSearch").oninput = () => {
    const query = $("qgSearch").value.toLowerCase().trim();
    let shown = 0;
    termRows.forEach((d) => {
      d.hidden = !d.textContent.toLowerCase().includes(query);
      if (!d.hidden) shown++;
    });
    $("qgNoTerms").hidden = shown > 0;
  };
  function ready() {
    restore();
    const account = ui.summary();
    let dismissed = false;
    try {
      dismissed = localStorage.getItem(storageKey + ":dismissed") === "1";
    } catch {}
    $("guideWelcome").hidden = !account.signedIn || dismissed;
  }
  $("dismissGuideWelcome").onclick = () => {
    try {
      localStorage.setItem(storageKey + ":dismissed", "1");
    } catch {}
    $("guideWelcome").hidden = true;
  };
  window.addEventListener("quantgent-ready", ready);
  ready();
  window.QuantgentGuide = { open };
})();
