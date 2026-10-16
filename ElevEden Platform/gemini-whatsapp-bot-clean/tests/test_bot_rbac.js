"use strict";
const assert = require("assert/strict"), fs = require("fs"), os = require("os"), path = require("path"), express = require("express");
const {AccessService} = require("../modules/access/accessService");
const {createPlatform,syncBusiness} = require("../modules/platform/createPlatform");
const {installPlatformRoutes} = require("../modules/platform/routes");
const {installBotRoutes,applyOperations} = require("../modules/access/botRoutes");
const {InstanceService} = require("../modules/instances/instanceService");
const {setupInstances} = require("../modules/instances/routes");
(async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"eden-bot-rbac-")); let server;
  try {
    const access=new AccessService({file:path.join(dir,"users.json"),env:{ SEED_DEMO_USERS: "true", DASHBOARD_USER:"root",DASHBOARD_PASS:"configured-password"}});
    assert.equal(access.authenticate("root","123"),null);
    assert.equal(access.authenticate("creator","admin"),null);
    assert.equal(access.authenticate("creator","configured-password").role,"admin");
    access.users.push({username:"creator",passwordHash:require("../modules/access/accessService").hash("legacy-staff-password"),role:"staff",instances:["primary"],enabled:true});
    assert.equal(access.authenticate("creator","legacy-staff-password"),null);
    assert.throws(()=>access.upsert({username:"creator",role:"staff",instances:["primary"],password:"123"}));
    assert.throws(()=>access.upsert({username:"system-owner",role:"owner",instances:["system"],password:"123"}));
    for(const [username,role,instances,toolPermissions] of [
      ["bot-owner","owner",["primary","chappa"]], ["bot-staff","staff",["primary","chappa"],[]],
      ["quant-owner","owner",["quantgent"]], ["foreign-staff","staff",["other"]],
    ])access.upsert({username,role,instances,password:"test-pass",...(toolPermissions ? {toolPermissions}: {})});
    const runtime=createPlatform({root:path.join(dir,"platform"),env:{GEMINI_API_KEY:"not-a-real-key"}});
    // Exercise upgrading persisted legacy records, not only fresh seeding.
    for(const botId of ["chappa","quantgent"])runtime.registry.registerBot({...runtime.registry.bot(botId),tenant:"system",instructions:"Custom "+botId});
    runtime.store.remove("settings","specialist-scopes-v1");
    const upgraded=createPlatform({root:path.join(dir,"platform"),env:{GEMINI_API_KEY:"not-a-real-key"}});
    for(const botId of ["chappa","quantgent"]){
      assert.equal(upgraded.registry.bot(botId).tenant,botId);
      assert.equal(upgraded.registry.bot(botId).instructions,"Custom "+botId);
      assert(upgraded.registry.bot(botId).owner_view.endsWith("/owner"));
      assert(upgraded.registry.bot(botId).staff_view.endsWith("/staff"));
      assert(upgraded.router.candidates(upgraded.registry.bot(botId),{capability:"text",input:{text:"x"},maxOutputTokens:16}).length);
    }
    assert.equal(createPlatform({root:path.join(dir,"platform"),env:{}}).registry.bot("chappa").tenant,"chappa");
    const instances=new InstanceService({root:path.join(dir,"instances")});
    instances.create({id:"alpha",playbook:"Locked SOP"});
    access.upsert({username:"alpha-owner",role:"owner",instances:["alpha"],password:"test-pass"});
    const sync=()=>{
      syncBusiness(upgraded,{id:"primary",label:"BURMONTE",playbook:"Private primary SOP",dailyBudgetUsd:5});
      for(const bot of upgraded.registry.bots.values())applyOperations(upgraded,bot);
    };
    const app=express();access.install(app);installPlatformRoutes(app,upgraded,{sync});installBotRoutes(app,{runtime:upgraded,access,sync});setupInstances(app,{service:instances,access});
    app.get("/burmonte",(req,res)=>res.send("Engineering console"));
    app.get("/api/system/health",(req,res)=>res.json({secret:true}));
    server=app.listen(0,"127.0.0.1");await new Promise(r=>server.once("listening",r));
    const base="http://127.0.0.1:"+server.address().port;
    const call=(username,url,method="GET",body)=>fetch(base+url,{method,redirect:"manual",headers:{authorization:"Basic "+Buffer.from(username+":"+(username==="root"?"configured-password":"test-pass")).toString("base64"),"content-type":"application/json"},body:body?JSON.stringify(body):undefined});
    for(const user of ["bot-owner","bot-staff"]){
      const r=await call(user,"/api/platform/catalogue");assert.equal(r.status,200);const catalogue=await r.json();
      assert.equal(catalogue.bots.filter(b=>b.name==="BURMONTE").length,1);
      assert(catalogue.bots.some(b=>b.id==="quantgent"&&!b.accessible));
      assert(catalogue.bots.every(b=>!Object.hasOwn(b,"instructions")&&!Object.hasOwn(b,"providers")));
      assert(catalogue.tools.some(t=>t.id==="market-data"));
      assert(catalogue.tools.some(t=>t.id==="chappa:ping"&&!t.accessible));
      assert.equal((await call(user,"/api/system/health")).status,403);
      assert.equal((await call(user,"/api/platform/bots/chappa","PUT",{instructions:"attack"})).status,403);
      assert.equal((await call(user,"/api/platform/grants","PUT",{})).status,403);
      assert.equal((await call(user,"/api/platform/jobs","POST",{botId:"quantgent",capability:"math",input:{text:"2+2"}})).status,403);
    }
    assert.equal((await call("bot-staff","/instances")).status,403);
    assert.equal((await call("bot-staff","/bots/business%3Aprimary/owner")).status,403);
    assert.equal((await call("bot-owner","/bots/business%3Aprimary/owner")).status,200);
    assert.equal((await call("bot-staff","/bots/business%3Aprimary/staff")).status,200);
    assert.equal((await call("quant-owner","/bots/chappa/owner")).status,403);
    assert.equal((await call("quant-owner","/bots/quantgent/owner")).status,200);
    assert.equal((await call("bot-staff","/burmonte")).headers.get("location"),"/bots/business:primary/staff");
    assert.equal((await call("bot-owner","/burmonte")).headers.get("location"),"/bots/business:primary/owner");
    for(const body of [{playbook:"attack"},{instructions:"attack"},{providers:[]},{promptId:"pmpt_hackhack"}])assert.equal((await call("bot-owner","/api/bots/business%3Aprimary/settings","PUT",body)).status,403);
    assert.equal((await call("bot-staff","/api/bots/chappa/settings","PUT",{enabled:false})).status,403);
    assert.equal((await call("bot-owner","/api/bots/chappa/settings","PUT",{dailyBudgetUsd:2,jobBudgetUsd:0.01})).status,200);
    assert.equal((await (await call("bot-owner","/api/bots/chappa")).json()).settings.dailyBudgetUsd,2);
    const restarted=createPlatform({root:path.join(dir,"platform"),env:{}});applyOperations(restarted,restarted.registry.bot("chappa"));assert.equal(restarted.registry.bot("chappa").dailyBudgetUsd,2);
    assert.equal((await call("bot-staff","/api/bots/chappa/team")).status,403);
    assert.equal((await call("bot-owner","/api/bots/chappa/team","PUT",{username:"foreign-staff",assigned:true})).status,403);
    assert.equal((await call("bot-owner","/api/bots/chappa/team","PUT",{username:"new-staff",password:"initial-password"})).status,200);
    assert.deepEqual(access.authenticate("new-staff","initial-password").instances,["chappa"]);
    assert.equal((await call("bot-owner","/api/bots/chappa/team","PUT",{username:"new-staff",instances:["quantgent"]})).status,403);
    assert.equal((await call("bot-owner","/api/bots/chappa/team","PUT",{username:"new-staff",assigned:false})).status,200);
    assert.equal(access.authenticate("new-staff","initial-password"),null);
    assert.equal((await call("bot-owner","/api/bots/chappa/team","PUT",{username:"new-staff",assigned:true})).status,200);
    assert.equal(access.authenticate("new-staff","initial-password").role,"staff");
    for(const url of ["/tools/calculator","/tools/market-data"])assert.equal((await call("bot-staff",url)).status,403);
    assert.equal((await call("bot-owner","/tools/calculator")).status,302);
    assert.equal((await call("bot-owner","/tools/market-data")).status,403);
    assert.equal((await call("bot-owner","/tools/chappa%3Aping")).status,403);
    const pingOpen=await call("root","/tools/chappa%3Aping");
    if(require("../modules/catalog/readiness").toolReadiness(upgraded.registry.tools.get("chappa:ping")).state==="ready")assert.equal(pingOpen.headers.get("location"),"/chappa/");else assert.equal(pingOpen.status,503);
    assert.equal((await call("bot-staff","/api/platform/jobs","POST",{botId:"chappa",input:{text:"2+2"},steps:[{id:"tool",capability:"math",toolId:"calculator",input:{text:"2+2"}}]})).status,403);
    // Implicit calculator selection cannot bypass an explicit tool restriction.
    const restricted=access.authenticate("bot-staff","test-pass");
    const job=await upgraded.run(restricted,{botId:"business:primary",capability:"math",input:{text:"2+2"}});
    assert.notEqual(job.status,"completed");
    const allowed=await upgraded.run(access.authenticate("bot-owner","test-pass"),{botId:"business:primary",capability:"math",input:{text:"2+2"}});assert.equal(allowed.output.text,"4");
    for(const [url,method,body] of [["/api/instances/alpha","PUT",{playbook:"attack"}],["/api/instances/alpha","PUT",{promptId:"pmpt_hackhack"}],["/api/instances/alpha/approve-lesson","POST",{}],["/api/instances/alpha/duplicate","POST",{id:"copy"}]])assert.equal((await call("alpha-owner",url,method,body)).status,403);
    assert.equal(instances.entry("alpha").config.playbook,"Locked SOP");
    console.log("PASS: complete registry visibility, role and tool gates, immutable owner playbooks, scoped teams, independent specialists, migration restart, persistent operations, and one Burmonte entity with two guarded views.");
  } finally {if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
