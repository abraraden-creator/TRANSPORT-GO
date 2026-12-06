const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const root=require('node:path').resolve(__dirname,'../..');
require(root+'/node_modules/dotenv').config({path:root+'/backend/.env.test',override:true});
const url=new URL(process.env.DATABASE_URL);assert.equal(url.pathname,'/transportgo_test');url.hostname='127.0.0.1';process.env.DATABASE_URL=url.toString();process.env.NODE_ENV='test';
const request=require(root+'/node_modules/supertest');const {app}=require(root+'/backend/dist/app');const {prisma}=require(root+'/backend/dist/lib/prisma');const {createToken}=require(root+'/backend/dist/services/auth.service');
const users=[];let checks=0;const check=(r,s)=>{assert.equal(r.status,s,JSON.stringify(r.body));checks++;return r.body;};
(async()=>{try{
 for(const role of ['ADMIN','CLIENT','CARRIER'])users.push(await prisma.user.create({data:{email:randomUUID()+'@admin.test',passwordHash:'unused',firstName:'Test',lastName:'Admin',phone:'test',role,...(role==='CARRIER'?{carrierProfile:{create:{companyName:'Contrôle admin',licenseNumber:randomUUID()}}}:{})},include:{carrierProfile:true}}));
 const tokens=users.map(u=>createToken(u.id));const endpoint='/api/admin/carriers';const target=endpoint+'/'+users[2].carrierProfile.id+'/verify';
 check(await request(app).get(endpoint),401);
 for(const i of [1,2]){check(await request(app).get(endpoint).auth(tokens[i],{type:'bearer'}),403);check(await request(app).post(target).auth(tokens[i],{type:'bearer'}).send({confirmed:true}),403);}
 check(await request(app).post(target).send({confirmed:true}),401);
 const get=p=>request(app).get(p).auth(tokens[0],{type:'bearer'});const post=(p,b)=>request(app).post(p).auth(tokens[0],{type:'bearer'}).send(b);
 for(const query of ['?page=0','?page=1.5','?status=no','?page=abc','?extra=1'])check(await get(endpoint+query),400);
 const list=check(await get(endpoint),200);assert(list.carriers.some(c=>c.id===users[2].carrierProfile.id));assert(!JSON.stringify(list).includes('passwordHash'));assert.equal(list.pageSize,20);assert(list.summary.pending>=1);
 check(await post(target,{}),400);check(await post(target,{confirmed:false}),400);check(await post(target,{confirmed:true,isVerified:false}),400);
 assert.equal((await prisma.carrierProfile.findUnique({where:{id:users[2].carrierProfile.id}})).isVerified,false);
 check(await post(endpoint+'/invalid/verify',{confirmed:true}),400);check(await post(endpoint+'/'+randomUUID()+'/verify',{confirmed:true}),404);
 const replies=await Promise.all([post(target,{confirmed:true}),post(target,{confirmed:true})]);for(const reply of replies)check(reply,200);
 assert.equal((await prisma.carrierProfile.findUnique({where:{id:users[2].carrierProfile.id}})).isVerified,true);
 const pending=check(await get(endpoint),200);assert(!pending.carriers.some(c=>c.id===users[2].carrierProfile.id));
 const all=check(await get(endpoint+'?status=verified'),200);assert(all.carriers.every(c=>c.isVerified));assert.equal(all.carriers.find(c=>c.id===users[2].carrierProfile.id).user.passwordHash,undefined);
 const empty=check(await get(endpoint+'?status=all&page=100000'),200);assert.equal(empty.carriers.length,0);
 assert.equal((await get(endpoint)).headers['cache-control'],'no-store');
 console.log(JSON.stringify({passed:true,checks,database:'transportgo_test'}));
}finally{if(users.length)await prisma.user.deleteMany({where:{id:{in:users.map(u=>u.id)}}});await prisma.$disconnect();}})().catch(e=>{console.error(e);process.exitCode=1;});
