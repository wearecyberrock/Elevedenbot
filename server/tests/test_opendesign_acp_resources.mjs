import test from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const modulePath=process.env.OD_SESSION_PARAMS_MODULE || '/opt/assimilis-opendesign/apps/daemon/dist/agent-protocol/acp/session-params.js';
const {buildPromptBlocks,buildAcpSessionNewParams}=await import(pathToFileURL(modulePath));
test('ACP attachments include required resource names without changing URIs or order',()=>{
 const paths=['/work/reference one.png','/work/日本語.png','/work/reference one.png'];
 const blocks=buildPromptBlocks('fixture',paths);
 assert.deepEqual(blocks,[{type:'text',text:'fixture'},...paths.map(uri=>({type:'resource_link',name:uri.split('/').at(-1),uri}))]);
});
test('empty paths remain skipped and text-only requests remain unchanged',()=>{
 assert.deepEqual(buildPromptBlocks('fixture',['',null,'   ',42]),[{type:'text',text:'fixture'}]);
 assert.deepEqual(buildAcpSessionNewParams('/work',{mcpServers:[]}),{cwd:'/work',mcpServers:[]});
});
