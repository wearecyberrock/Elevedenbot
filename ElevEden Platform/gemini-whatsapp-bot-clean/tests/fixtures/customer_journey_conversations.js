'use strict';
const BASE=Date.parse('2026-10-01T14:00:00Z');
function turn(day,minute,role,text,staff){return {role,text,at:BASE+day*86400000+minute*60000,whatsappId:`${day}-${minute}-${role}`,...(staff?{staff,sender:'staff'}:{sender:role==='user'?'customer':'bot'})};}
const day=[
 turn(0,0,'assistant','Hi, welcome to BURMONTE. How can we help?','alex'),
 turn(0,1,'user','My name is Jamal Brown.'),
 turn(0,2,'assistant','Please create your Deriv account and let me know.'),
 turn(0,3,'user','I completed the Deriv account setup. I completed identity verification.'),
 turn(0,4,'assistant','Have you traded before?','alex'),
 turn(0,5,'user','I am a beginner and have never traded.'),
 turn(0,6,'user','My goal is to learn risk management and build a long-term skill.'),
 turn(0,7,'user','I am learning from YouTube.'),
 turn(0,8,'user','I work full-time and am free in the evenings.'),
 turn(0,9,'user','I plan to start trading with 200 USD.'),
 turn(0,10,'assistant','Blueprint Starter, Pro and Elite packages were explained. Pro suits guided learning.','alex'),
];
const selected=[...day,turn(0,11,'user','I choose Blueprint Pro.')];
const payment=[...selected,turn(0,12,'user','I will pay tomorrow.'),turn(0,13,'user','I prefer NCB for the payment.')];
const reported=[...payment,turn(1,0,'user','I already paid and sent the receipt.')];
const week=[...reported,turn(1,1,'assistant','Your selected package is Pro. I will send your course access tomorrow.','alex'),
 ...Array.from({length:230},(_,i)=>turn(2+Math.floor(i/50),i%50,i%2?'assistant':'user',i%2?'Thanks for the update.':'Okay, noted.')),
 turn(7,0,'user','Still waiting for my course access.'),
];
const staffFirst=[turn(0,0,'assistant','Hi, I am Alex from BURMONTE. What do you need help with?','alex'),
 turn(0,1,'user','My name is Nia. I already have a Deriv account.'),
 turn(0,2,'assistant','We discussed Blueprint Starter and Pro package options yesterday.','alex'),
 turn(0,3,'user','I choose Pro.'),turn(0,4,'user','I will pay Friday.'),
 turn(1,0,'assistant','Your selected package is Pro. We agreed on Pro. Which bank do you prefer?','alex')];
const intervention=[...payment,turn(1,0,'assistant','Have you traded before, and would you like to go over our packages again?'),
 turn(1,1,'assistant','Please disregard that repeated question. Your selected package is Pro. I will send your course access tomorrow.','sarah'),
 turn(1,2,'user','Okay, I will wait for the login.')];
module.exports={turn,day,selected,payment,reported,week,staffFirst,intervention,BASE};
