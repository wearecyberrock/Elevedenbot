const assert = require('assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const {normalizeNumbers, primaryNumbers, savePrimaryNumbers, isAdminSender} = require('../modules/access/adminNumbers');
async function main() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'eleveden-admin-'));
  try {
    assert.deepEqual(normalizeNumbers(['+1 (876) 555-0001','18765550001']),['18765550001']);
    for(const value of ['18765550001',null,['bad'],['123'],['18765550001@c.us'],Array(51).fill('18765550001')]) assert.throws(()=>normalizeNumbers(value));
    assert.deepEqual(primaryNumbers(root,{ADMIN_PHONE:'18765550001'}),['18765550001']);
    assert.deepEqual(primaryNumbers(root,{ADMIN_PHONES:'18765550001,18765550002'}),['18765550001','18765550002']);
    savePrimaryNumbers(root,[]);
    assert.deepEqual(primaryNumbers(root,{ADMIN_PHONE:'18765550001'}),[]);
    savePrimaryNumbers(root,['18765550002']);
    assert.deepEqual(primaryNumbers(root,{}),['18765550002']);
    const numbers=['18765550002'];
    assert(await isAdminSender('18765550002@c.us',numbers));
    assert(!await isAdminSender('18765550001@c.us',numbers));
    assert(!await isAdminSender('18765550002@g.us',numbers));
    assert(!await isAdminSender('18765550002@lid',numbers,async()=>({number:'18765550001'})));
    assert(await isAdminSender('123456789@lid',numbers,async()=>({number:'18765550002'})));
    assert(!await isAdminSender('123456789@lid',numbers,async()=>{throw Error('offline')}));
    assert(!await isAdminSender('123456789@lid',numbers,async()=>({number:'18765550001',name:'Shakir Creator'})));
    console.log('PASS: admin number validation, migration, persistence, explicit revocation, groups and LID sender resolution.');
  } finally {fs.rmSync(root,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
