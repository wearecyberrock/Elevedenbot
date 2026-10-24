type UsageInput={context_used?:number|null;context_max?:number|null;context_percent?:number|null;context_estimated?:boolean|null;cache_hit_pct?:number|null;cost_status?:string|null;cost_usd?:number|null}

const count=(n:number)=>new Intl.NumberFormat('en-US',{maximumFractionDigits:0}).format(n)
export function usageSummary(u:UsageInput, jmdPerUsd:number|null){
 const knownContext=typeof u.context_used==='number' && typeof u.context_max==='number' && u.context_max>0
 const percent=knownContext ? (u.context_used! / u.context_max! * 100) : undefined
 const context=knownContext
  ? `Chat space: ${u.context_estimated?'~':''}${count(u.context_used!)} / ${count(u.context_max!)} tokens (${percent!.toFixed(1)}% used)`
  : 'Chat space: waiting for token usage'
 const cache=typeof u.cache_hit_pct==='number' && Number.isFinite(u.cache_hit_pct)
  ? `Input reused: ${u.cache_hit_pct}% (cache, not your balance)`
  : 'Input reused: cache measurement not yet available'
 const knownCost=(u.cost_status==='estimated'||u.cost_status==='exact') && typeof u.cost_usd==='number' && Number.isFinite(u.cost_usd) && u.cost_usd>=0
 const hasFx=typeof jmdPerUsd==='number' && Number.isFinite(jmdPerUsd) && jmdPerUsd>0
 const cost=u.cost_status==='included' && u.cost_usd===0
  ? 'Extra token charge: US$0.00 | J$0.00 (subscription included; plan fee excluded)'
  : knownCost
  ? `Session ${u.cost_status==='exact'?'reported cost':'API estimate'}: US$${u.cost_usd!.toFixed(4)} | ${hasFx?'J$'+(u.cost_usd!*jmdPerUsd!).toFixed(2)+' (JMD est.)':'JMD unavailable'}`
  : 'Session cost: USD unavailable | JMD unavailable (no verified model price)'
 return {context,cache,cost}
}
