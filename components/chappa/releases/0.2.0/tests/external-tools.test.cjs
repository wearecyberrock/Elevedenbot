'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {plan,normalizeSubfinder,validateTool}=require('../lib/external-tools.cjs');
test('External tool plans are fixed argument arrays with no shell, updates, credentials or active probes',()=>{
 const p=plan('subfinder',{kind:'domain',value:'example.com'},'/fixture/home');
 assert.ok(Array.isArray(p.args));assert.ok(p.args.includes('-duc'));assert.equal(p.args.includes('-active'),false);assert.ok(p.args.includes('crtsh'));assert.equal(p.args[p.args.indexOf('-d')+1],'example.com');
 const s=plan('sherlock',{kind:'person',value:'fixture_subject'},'/fixture/home');assert.equal(s.binary,'/usr/bin/python3');assert.equal(s.args.at(-1),'fixture_subject');
 for(const id of ['shell','nmap','../subfinder'])assert.throws(()=>validateTool(id,{kind:'domain',value:'example.com'}),/Unknown/);
 assert.throws(()=>validateTool('subfinder',{kind:'person',value:'fixture_subject'}),/supports domain/);
 for(const value of ['--help','$(id)','a;id','/etc/passwd'])assert.throws(()=>validateTool('sherlock',{kind:'person',value}),/username/i);
});
test('Subfinder normalization uses only in-scope actual JSONL observations and never invents clean source completion',()=>{
 const lines=JSON.stringify({host:'a.example.com',source:'crtsh'})+'\n'+JSON.stringify({host:'outside.invalid',source:'crtsh'});
 const r=normalizeSubfinder('example.com',lines,'',0);assert.deepEqual(r.subdomains,['a.example.com']);assert.equal(r.sources[0].status,'completed');
 const empty=normalizeSubfinder('example.com','','source unavailable',0);assert.ok(empty.error);assert.equal(empty.sources[0].status,'unavailable');
 const malformed=normalizeSubfinder('example.com','not json','',0);assert.ok(malformed.error);
});
