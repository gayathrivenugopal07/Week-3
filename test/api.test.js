import {before,after,beforeEach,test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {MongoMemoryServer} from 'mongodb-memory-server-core';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import sharp from 'sharp';
let mongo,server,base;
const secret='daymark-test-secret-at-least-32-bytes';
async function req(path,{method='GET',token,body}={}){
 const headers={};if(token)headers.Authorization='Bearer '+token;
 if(body&&!(body instanceof FormData)){headers['Content-Type']='application/json';body=JSON.stringify(body);}
 const response=await fetch(base+'/api/'+path,{method,headers,body});
 const text=await response.text();let data;try{data=JSON.parse(text);}catch{data=text;}
 return {status:response.status,data,headers:response.headers};
}
async function register(email='student@example.com'){const r=await req('register',{method:'POST',body:{email,password:'DemoPassword123!'}});assert.equal(r.status,200);return r.data.token;}
const json=(token,body,method='POST')=>({token,body,method});
before(async()=>{
 mongo=await MongoMemoryServer.create({binary:{version:'7.0.24'}});
 process.env.MONGO_URI=mongo.getUri();process.env.JWT_SECRET=secret;process.env.PORT='0';process.env.NODE_ENV='test';
 ({server}=await import('../server.js'));if(!server.listening)await once(server,'listening');base='http://127.0.0.1:'+server.address().port;
});
after(async()=>{if(server)await new Promise(resolve=>server.close(resolve));await mongoose.disconnect();await mongo?.stop();});
beforeEach(async()=>{await Promise.all([mongoose.model('User').deleteMany({}),mongoose.model('Task').deleteMany({})]);});
test('registration and login normalize email and store a bcrypt hash',async()=>{
 const token=await register(' Student@Example.com ');assert.ok(token);
 const user=await mongoose.model('User').findOne();assert.equal(user.email,'student@example.com');assert.ok(await bcrypt.compare('DemoPassword123!',user.hash));
 const login=await req('login',{method:'POST',body:{email:'student@example.com',password:'DemoPassword123!'}});assert.equal(login.status,200);assert.equal(login.data.hash,undefined);
 assert.equal((await req('login',{method:'POST',body:{email:'student@example.com',password:'wrong-password'}})).status,401);
 assert.equal((await req('register',{method:'POST',body:{email:'STUDENT@example.com',password:'DemoPassword123!'}})).status,409);
});
test('input validation rejects invalid credentials and bcrypt-overlong passwords',async()=>{
 for(const body of [{email:'bad',password:'DemoPassword123!'},{email:'a@b.com',password:'short'},{email:'a@b.com',password:'😀'.repeat(20)},{email:['a@b.com'],password:'DemoPassword123!'}])assert.equal((await req('register',{method:'POST',body})).status,400);
});
test('protected API rejects missing, malformed, expired and wrong-audience tokens',async()=>{
 const token=await register();const sub=jwt.decode(token).sub;
 const expired=jwt.sign({sub},secret,{expiresIn:-1,issuer:'daymark',audience:'daymark-client'});
 const wrong=jwt.sign({sub},secret,{expiresIn:'1h',issuer:'daymark',audience:'other'});
 for(const t of [undefined,'invalid',expired,wrong])assert.equal((await req('tasks',{token:t})).status,401);
});
test('text task lifecycle persists create, list, title edit, completion and deletion',async()=>{
 const token=await register();const task=await req('tasks',json(token,{title:'First task'}));assert.equal(task.status,200);const id=task.data._id;
 assert.ok(await mongoose.model('Task').findById(id));assert.equal((await req('tasks',{token})).data.length,1);
 const changed=await req('tasks/'+id,json(token,{title:'Updated',done:true},'PATCH'));assert.equal(changed.data.title,'Updated');assert.equal(changed.data.done,true);
 assert.equal((await req('tasks/'+id,{method:'DELETE',token})).data.deleted,true);assert.equal(await mongoose.model('Task').findById(id),null);
 assert.equal((await req('tasks/'+id,{method:'DELETE',token})).status,404);
});
test('multipart image uploads resize to WebP, replace, and remove the stored image',async()=>{
 const token=await register();const png=await sharp({create:{width:1600,height:900,channels:3,background:'#c6dfcb'}}).png().toBuffer();
 const form=new FormData();form.set('title','Image task');form.set('image',new Blob([png],{type:'image/png'}),'sample.png');
 const made=await req('tasks',json(token,form));assert.equal(made.status,200);assert.match(made.data.image,/^data:image\/webp;base64,/);const id=made.data._id;
 const meta=await sharp(Buffer.from(made.data.image.split(',')[1],'base64')).metadata();assert.equal(meta.format,'webp');assert.ok(meta.width<=800&&meta.height<=800);
 const replacement=await sharp({create:{width:120,height:90,channels:3,background:'#f0c8b0'}}).jpeg().toBuffer();
 const swap=new FormData();swap.set('title','Replaced image');swap.set('image',new Blob([replacement],{type:'image/jpeg'}),'replacement.jpg');
 const changed=await req('tasks/'+id,{token,method:'PATCH',body:swap});assert.equal(changed.status,200);assert.notEqual(changed.data.image,made.data.image);
 const removed=await req('tasks/'+id,json(token,{remove:true},'PATCH'));assert.equal(removed.status,200);assert.equal(removed.data.image,undefined);
});
test('rejects fake, unsupported, oversized, excessive-pixel and extra image uploads',async()=>{
 const token=await register();
 const invalid=[{bytes:Buffer.from('not an image'),name:'fake.png',type:'image/png'},
 {bytes:await sharp({create:{width:10,height:10,channels:3,background:'#fff'}}).gif().toBuffer(),name:'unsupported.gif',type:'image/gif'},
 {bytes:Buffer.alloc(5*1024*1024+1),name:'large.png',type:'image/png'},
 {bytes:await sharp({create:{width:5001,height:5000,channels:3,background:'#fff'}}).png().toBuffer(),name:'too-many-pixels.png',type:'image/png'}];
 for(const f of invalid){const form=new FormData();form.set('title','Invalid image');form.set('image',new Blob([f.bytes],{type:f.type}),f.name);assert.equal((await req('tasks',{token,method:'POST',body:form})).status,400,f.name);}
 const f=new FormData();f.set('title','Too many files');f.append('image',new Blob(['x']),'a.png');f.append('image',new Blob(['x']),'b.png');assert.equal((await req('tasks',{token,method:'POST',body:f})).status,400);
 assert.equal(await mongoose.model('Task').countDocuments(),0);
});
test('one user cannot list, edit or delete another user’s task',async()=>{
 const a=await register('first@example.com'),b=await register('second@example.com');
 const t=await req('tasks',json(a,{title:'Private task'}));const path='tasks/'+t.data._id;
 assert.equal((await req('tasks',{token:b})).data.length,0);assert.equal((await req(path,json(b,{title:'Other user'},'PATCH'))).status,404);assert.equal((await req(path,{method:'DELETE',token:b})).status,404);assert.equal((await req('tasks',{token:a})).data[0].title,'Private task');
});
test('rejects invalid task IDs and invalid typed fields without changing data',async()=>{
 const token=await register();for(const body of [{title:' '},{title:{}},{title:'Valid',done:'maybe'},{title:'Valid',remove:123},{title:'Valid',owner:'other'}])assert.equal((await req('tasks',json(token,body))).status,400);
 assert.equal((await req('tasks/not-an-id',json(token,{title:'Valid'},'PATCH'))).status,400);
 assert.equal((await req('tasks/not-an-id',{method:'DELETE',token})).status,400);assert.equal(await mongoose.model('Task').countDocuments(),0);
});
test('tokens stop working for deleted accounts; unknown endpoints return 404',async()=>{const token=await register();assert.equal((await req('missing',{token})).status,404);await mongoose.model('User').deleteMany({});assert.equal((await req('tasks',{token})).status,401);});
test('malformed JSON and oversized JSON return controlled errors',async()=>{
 const a=await fetch(base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:'{'});assert.equal(a.status,400);
 assert.equal((await req('login',{method:'POST',body:{email:'x'.repeat(20000),password:'DemoPassword123!'}})).status,413);
 const token=await register();const r=await req('tasks',{token});assert.equal(r.headers.get('x-powered-by'),null);assert.equal(r.headers.get('x-content-type-options'),'nosniff');
});
