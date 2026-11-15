'use strict';

/**
 * TradingView Pine Script v5 Generator ("Plot as Code").
 *
 * Converts deterministic pattern detections, indicators, confluence levels, and
 * AI reasoning verdicts into reproducible `//@version=5` TradingView Pine Script
 * so every plot snapshot can be inspected, copied into TradingView, and analyzed
 * historically by the AI alongside trade outcomes.
 */

function pineColor(hex, transp = 0) {
  const clean = String(hex || '#60a5fa').trim();
  if (clean.startsWith('#') && (clean.length === 7 || clean.length === 4)) {
    const full = clean.length === 4
      ? `#${clean[1]}${clean[1]}${clean[2]}${clean[2]}${clean[3]}${clean[3]}`
      : clean;
    return `color.new(${full}, ${transp})`;
  }
  if (clean.includes('61, 217') || clean.includes('67, 217')) return `color.new(#3dd9a4, ${transp})`;
  if (clean.includes('255, 107')) return `color.new(#ff6b81, ${transp})`;
  if (clean.includes('243, 186')) return `color.new(#f3ba2f, ${transp})`;
  return `color.new(#60a5fa, ${transp})`;
}

function escapeStr(s) {
  return String(s || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ');
}

function generatePineScript({
  symbol = 'frxXAUUSD',
  timeframe = '15m',
  candles = [],
  detection = null,
  confluence = null,
  aiVerdict = null,
} = {}) {
  const patterns = detection?.patterns || [];
  const overlays = detection?.overlays || { lines: [], zones: [], markers: [] };
  const barTime = detection?.barTime || candles.at(-1)?.time || 0;
  const price = confluence?.price ?? detection?.price ?? candles.at(-1)?.close ?? 0;

  const lines = [];
  lines.push('//@version=5');
  lines.push(`indicator("Quantgent Ultimate Bot [${escapeStr(symbol)} ${escapeStr(timeframe)}]", overlay=true, max_lines_count=200, max_boxes_count=100, max_labels_count=100)`);
  lines.push('');
  lines.push(`// Snapshot Time (UTC unix): ${barTime}`);
  lines.push(`// Price: ${price} | Detected Patterns: ${patterns.length} | Verdict: ${confluence?.verdict || 'WAIT'} (Net Score: ${confluence?.netScore ?? 0})`);
  if (detection?.dataQuality?.note) {
    lines.push(`// Data Quality: ${escapeStr(detection.dataQuality.note)}`);
  }
  if (aiVerdict?.reasoning) {
    lines.push(`// AI Reasoning: ${escapeStr(aiVerdict.reasoning.slice(0, 220))}`);
  }
  lines.push('');
  lines.push('// --- Core Moving Averages & Bollinger Bands ---');
  lines.push('ema20 = ta.ema(close, 20)');
  lines.push('ema50 = ta.ema(close, 50)');
  lines.push('ema200 = ta.ema(close, 200)');
  lines.push('[bbMid, bbUp, bbLo] = ta.bb(close, 20, 2.0)');
  lines.push('plot(ema20, "EMA 20", color=color.new(#60a5fa, 15), linewidth=1)');
  lines.push('plot(ema50, "EMA 50", color=color.new(#f3ba2f, 15), linewidth=1)');
  lines.push('plot(ema200, "EMA 200", color=color.new(#a78bfa, 25), linewidth=2)');
  lines.push('plot(bbUp, "BB Upper", color=color.new(#94a3b8, 70))');
  lines.push('plot(bbLo, "BB Lower", color=color.new(#94a3b8, 70))');
  lines.push('');

  lines.push('if barstate.islast');
  const maxLines = (overlays.lines || []).slice(0, 40);
  if (maxLines.length === 0) {
    lines.push('    // No geometric trendlines active on snapshot bar');
  }
  for (const ln of maxLines) {
    if (!ln.from || !ln.to) continue;
    const t1 = Math.round(Number(ln.from.time) * 1000);
    const t2 = Math.round(Number(ln.to.time) * 1000);
    const y1 = Number(ln.from.value).toFixed(4);
    const y2 = Number(ln.to.value).toFixed(4);
    const style = ln.dashed ? 'line.style_dashed' : 'line.style_solid';
    lines.push(`    line.new(${t1}, ${y1}, ${t2}, ${y2}, xloc=xloc.bar_time, color=${pineColor(ln.color, 10)}, style=${style}, width=2) // ${escapeStr(ln.label || ln.name)}`);
  }

  const maxZones = (overlays.zones || []).slice(0, 25);
  for (const z of maxZones) {
    const t1 = Math.round(Number(z.fromTime) * 1000);
    const t2 = Math.round(Number(z.toTime || barTime) * 1000);
    const top = Number(z.top).toFixed(4);
    const bot = Number(z.bottom).toFixed(4);
    lines.push(`    box.new(${t1}, ${top}, ${t2}, ${bot}, xloc=xloc.bar_time, bgcolor=${pineColor(z.borderColor || z.color, 82)}, border_color=${pineColor(z.borderColor || z.color, 25)}, text="${escapeStr(z.label || z.name)}", text_size=size.tiny)`);
  }

  const maxMarkers = (overlays.markers || []).slice(0, 20);
  for (const m of maxMarkers) {
    const t = Math.round(Number(m.time || barTime) * 1000);
    const y = Number(candles.find((c) => c.time === m.time)?.close ?? price).toFixed(4);
    const style = m.position === 'aboveBar' ? 'label.style_label_down' : 'label.style_label_up';
    lines.push(`    label.new(${t}, ${y}, "${escapeStr(m.text || m.name)}", xloc=xloc.bar_time, style=${style}, color=${pineColor(m.color, 15)}, textcolor=color.white, size=size.tiny)`);
  }

  if (confluence && confluence.verdict && confluence.verdict !== 'WAIT' && barTime > 0) {
    const tNow = Math.round(barTime * 1000);
    const tEnd = tNow + 3600 * 1000 * 4;
    const isBuy = confluence.verdict === 'BUY';
    lines.push(`    // --- Confluence ${confluence.verdict} Plan (R:R ${confluence.riskReward}) ---`);
    lines.push(`    line.new(${tNow}, ${confluence.entryPrice}, ${tEnd}, ${confluence.entryPrice}, xloc=xloc.bar_time, color=color.new(#60a5fa, 0), style=line.style_solid, width=2)`);
    lines.push(`    line.new(${tNow}, ${confluence.stopLoss}, ${tEnd}, ${confluence.stopLoss}, xloc=xloc.bar_time, color=color.new(#ff6b81, 0), style=line.style_dashed, width=2)`);
    lines.push(`    line.new(${tNow}, ${confluence.takeProfit}, ${tEnd}, ${confluence.takeProfit}, xloc=xloc.bar_time, color=color.new(#3dd9a4, 0), style=line.style_dashed, width=2)`);
    lines.push(`    label.new(${tNow}, ${confluence.entryPrice}, "${confluence.verdict} (${confluence.netScore})", xloc=xloc.bar_time, style=${isBuy ? 'label.style_label_up' : 'label.style_label_down'}, color=${isBuy ? 'color.new(#3dd9a4, 0)' : 'color.new(#ff6b81, 0)'}, textcolor=color.black, size=size.small)`);
  }

  return lines.join('\n') + '\n';
}

module.exports = { generatePineScript };
