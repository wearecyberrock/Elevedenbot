import {describe,it,expect} from 'vitest'
import {usageSummary} from '../lib/usageSummary.js'

describe('plain language usage and currency estimates',()=>{
 it('separates context occupancy from cached input',()=>{
  const s=usageSummary({context_used:19300,context_max:500000,context_percent:3.86,cache_hit_pct:98.6},158.776236)
  expect(s.context).toContain('19,300 / 500,000 tokens')
  expect(s.context).toContain('3.9% used')
  expect(s.cache).toBe('Input reused: 98.6% (cache, not your balance)')
 })
 it('converts a known USD estimate into JMD',()=>{
  const s=usageSummary({cost_usd:1,cost_status:'estimated'},158.776236)
  expect(s.cost).toContain('US$1.0000')
  expect(s.cost).toContain('J$158.78')
  expect(s.cost).toContain('estimate')
 })
 it('never treats unavailable pricing as zero dollars',()=>{
  for(const u of [{},{cost_usd:0},{cost_usd:NaN,cost_status:'estimated'},{cost_usd:-1,cost_status:'estimated'}]){
   expect(usageSummary(u,158.776236).cost).toContain('unavailable')
   expect(usageSummary(u,158.776236).cost).not.toContain('US$0')
  }
 })
 it('does not invent an FX rate',()=>{
  expect(usageSummary({cost_usd:1,cost_status:'estimated'},null).cost).toContain('JMD unavailable')
 })
 it('labels subscription-included usage separately from the plan fee',()=>{
  const s=usageSummary({cost_usd:0,cost_status:'included'},158.776236)
  expect(s.cost).toContain('US$0.00')
  expect(s.cost).toContain('J$0.00')
  expect(s.cost).toContain('subscription')
  expect(s.cost).toContain('plan fee excluded')
 })
 it('distinguishes measured zero from unpriced usage',()=>{
  expect(usageSummary({cost_usd:0,cost_status:'exact'},158.776236).cost).toContain('US$0.0000')
 })
})
