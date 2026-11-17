'use strict';

/**
 * AI Historical Plot & Pine Script Reasoning Layer.
 *
 * Strictly adheres to Cardinal Rule #1:
 *   The AI NEVER places trades or overrides Risk Engine caps.
 *   It interprets deterministic Pattern State, Pine Script v5 code, historical
 *   plot outcomes, and pattern performance statistics to produce structured
 *   BUY / SELL / WAIT reasoning and calibration hints, explicitly separating:
 *     1. What we calculate (math/OHLCV)
 *     2. What we observe in the Pine plot
 *     3. What evidence suggests
 *     4. What cannot be established (e.g., lack of exchange volume/OI on Deriv)
 */

function buildAnalysisPrompt({
  symbol = 'frxXAUUSD',
  timeframe = '15m',
  detection,
  confluence,
  pineScript,
  historicalSummaries = [],
  performanceReport = null,
}) {
  const topPatterns = (detection?.patterns || []).slice(0, 15).map((p) => ({
    name: p.name,
    category: p.category,
    direction: p.direction,
    status: p.status,
    confidence: p.confidence,
  }));

  return [
    `Analyze Deriv ${symbol} (${timeframe}) pattern state and Pine Script v5 plot history.`,
    `Determine verdict (BUY / SELL / WAIT) and concrete lessons from past plots & outcomes.`,
    `Explicitly state what cannot be established (e.g., Deriv frxXAUUSD lacks exchange OI/lot volume).`,
    '',
    '1) DETERMINISTIC CONFLUENCE:',
    JSON.stringify({
      verdict: confluence?.verdict,
      netScore: confluence?.netScore,
      bullScore: confluence?.bullScore,
      bearScore: confluence?.bearScore,
      agreeingCategories: confluence?.agreeingCategories,
      riskReward: confluence?.riskReward,
      blockers: confluence?.blockers,
      mtf: confluence?.mtf?.details,
    }),
    '',
    '2) TOP DETECTED PATTERNS:',
    JSON.stringify(topPatterns),
    '',
    '3) CURRENT PINE SCRIPT v5 SNAPSHOT:',
    String(pineScript || '').slice(0, 2200),
    '',
    '4) HISTORICAL PLOT SNAPSHOTS & OUTCOMES:',
    JSON.stringify(historicalSummaries.slice(-10)),
    '',
    '5) PATTERN PERFORMANCE REPORT:',
    JSON.stringify({
      demoted: (performanceReport?.patterns || []).filter((p) => p.demoted).slice(0, 6),
      boosted: (performanceReport?.patterns || []).filter((p) => p.boosted).slice(0, 6),
    }),
    '',
    'Respond with JSON: {"verdict":"BUY|SELL|WAIT","confidence":0-100,"reasoning":"...","historicalLessons":["..."],"patternAdjustmentHints":["..."],"uncertainty":"...","invalidation":"..."}',
  ].join('\n');
}

function parseLlmJson(text) {
  if (!text) return null;
  if (typeof text === 'object') return text;
  const str = String(text).trim();
  const match = str.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    return JSON.parse(match[0]);
  } catch {
    return null;
  }
}

function synthesizeDeterministicAnalysis({
  detection,
  confluence,
  historicalSummaries = [],
  performanceReport = null,
}) {
  const verdict = confluence?.verdict || 'WAIT';
  const settled = historicalSummaries.filter((h) => h.outcome);
  const wins = settled.filter((h) => h.outcome.win).length;
  const winRate = settled.length ? Math.round((wins / settled.length) * 100) : null;

  const lessons = [];
  if (settled.length > 0) {
    lessons.push(
      `Across ${settled.length} settled Pine plot snapshot(s), historical win rate is ${winRate}% (${wins}W/${settled.length - wins}L).`
    );
    const best = settled.filter((s) => s.outcome.win);
    const worst = settled.filter((s) => !s.outcome.win);
    if (best.length) {
      lessons.push(`Winning plots averaged net score ${(best.reduce((s, b) => s + (b.netScore || 0), 0) / best.length).toFixed(2)} with ${(best[0].agreeingCategories || []).length}+ agreeing categories.`);
    }
    if (worst.length) {
      lessons.push(`Losing plots often showed weaker category breadth or lower R:R; keep strict category >= ${confluence?.minCategories || 3} gating.`);
    }
  } else {
    lessons.push('No settled historical plot snapshots recorded yet; live and demo outcomes will populate calibration automatically.');
  }

  const hints = [];
  const demoted = (performanceReport?.patterns || []).filter((p) => p.demoted);
  const boosted = (performanceReport?.patterns || []).filter((p) => p.boosted);
  if (demoted.length) {
    hints.push(`Demoted low-expectancy patterns: ${demoted.map((d) => `${d.name} (${d.winRatePct}%)`).join(', ')}.`);
  }
  if (boosted.length) {
    hints.push(`High-expectancy boosted patterns: ${boosted.map((b) => `${b.name} (${b.winRatePct}%)`).join(', ')}.`);
  }
  if (!hints.length) {
    hints.push('All pattern weights currently near 1.0x baseline until >= 8 settled trades accumulate per setup.');
  }

  const uncertainty = detection?.dataQuality?.exchangeVolumeAvailable === false
    ? 'Deriv frxXAUUSD does not expose centralized exchange volume, Open Interest, or futures CVD; Module 8 relies on tick-density and tick-delta proxies. Future order flow after macro news cannot be established.'
    : 'Future macro/news volatility cannot be established from OHLCV alone.';

  const reasoning = verdict === 'WAIT'
    ? `Confluence recommends WAIT (${confluence?.blockers?.join('; ') || 'insufficient directional edge'}). Bull score ${(confluence?.bullScore ?? 0).toFixed(2)} vs Bear ${(confluence?.bearScore ?? 0).toFixed(2)}.`
    : `Confluence favors ${verdict} with net score ${confluence?.netScore} across ${(confluence?.agreeingCategories || []).join(', ')} (R:R ${confluence?.riskReward}:1).`;

  const invalidation = confluence?.stopLoss
    ? `Structural invalidation if price closes beyond stop loss ${confluence.stopLoss}.`
    : 'No active trade setup to invalidate.';

  return {
    verdict,
    confidence: confluence?.confidencePct ?? 40,
    reasoning,
    historicalLessons: lessons,
    patternAdjustmentHints: hints,
    uncertainty,
    invalidation,
    usedLlm: false,
    provider: 'deterministic_synthesizer',
  };
}

async function callConfiguredLlm(prompt) {
  if (process.env.OPENAI_API_KEY) {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: process.env.QUANTGENT_AI_MODEL || 'gpt-4o-mini',
        messages: [
          { role: 'system', content: 'You are a quantitative trading analyst. Output strict JSON only.' },
          { role: 'user', content: prompt },
        ],
        temperature: 0.2,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      return { text: data?.choices?.[0]?.message?.content || '', provider: 'openai' };
    }
  }
  return null;
}

async function analyzeWithAI(payload = {}, options = {}) {
  const prompt = buildAnalysisPrompt(payload);
  let llmRaw = null;
  let provider = null;

  try {
    if (typeof options.llm === 'function') {
      llmRaw = await options.llm(prompt, payload);
      provider = 'injected_llm';
    } else if (options.allowRemoteLlm !== false && process.env.OPENAI_API_KEY) {
      const res = await callConfiguredLlm(prompt);
      if (res) {
        llmRaw = res.text;
        provider = res.provider;
      }
    }
  } catch {
    llmRaw = null;
  }

  const parsed = parseLlmJson(llmRaw);
  const fallback = synthesizeDeterministicAnalysis(payload);

  if (parsed && (parsed.verdict || parsed.reasoning)) {
    const normVerdict = ['BUY', 'SELL', 'WAIT'].includes(String(parsed.verdict).toUpperCase())
      ? String(parsed.verdict).toUpperCase()
      : fallback.verdict;
    return {
      verdict: normVerdict,
      confidence: Number.isFinite(Number(parsed.confidence)) ? Number(parsed.confidence) : fallback.confidence,
      reasoning: String(parsed.reasoning || fallback.reasoning),
      historicalLessons: Array.isArray(parsed.historicalLessons) ? parsed.historicalLessons : fallback.historicalLessons,
      patternAdjustmentHints: Array.isArray(parsed.patternAdjustmentHints) ? parsed.patternAdjustmentHints : fallback.patternAdjustmentHints,
      uncertainty: String(parsed.uncertainty || fallback.uncertainty),
      invalidation: String(parsed.invalidation || fallback.invalidation),
      usedLlm: true,
      provider: provider || 'llm',
      analyzedAt: new Date().toISOString(),
    };
  }

  return {
    ...fallback,
    analyzedAt: new Date().toISOString(),
  };
}

module.exports = {
  buildAnalysisPrompt,
  synthesizeDeterministicAnalysis,
  analyzeWithAI,
};
