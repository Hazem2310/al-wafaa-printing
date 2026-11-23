// Local mock only: no Netlify account, token, or production data is used.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
const listen = server => new Promise(resolve => server.listen(0,"127.0.0.1",()=>resolve(server.address().port)));
let requests=0;
const mock=createServer((_request,response)=>{requests++;response.writeHead(500);response.end("mock unavailable");});
const mockPort=await listen(mock);
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
try {
  for(const mode of ["missing-context","timeout"]) {
    const probe=createServer(); const port=await listen(probe); await new Promise(resolve=>probe.close(resolve));
    const password=randomBytes(24).toString("hex");
    const env={...process.env,NODE_ENV:"production",CATALOG_STORAGE:"netlify",ADMIN_PASSWORD:password,ADMIN_SESSION_SECRET:randomBytes(40).toString("hex")};
    for(const name of ["NETLIFY","SITE_ID","NETLIFY_SITE_ID","NETLIFY_BLOBS_TOKEN","NETLIFY_BLOBS_CONTEXT"]) delete env[name];
    // Explicit empty values prevent any developer .env file from supplying credentials.
    env.NETLIFY_SITE_ID=""; env.SITE_ID=""; env.NETLIFY_BLOBS_TOKEN=""; env.NETLIFY_BLOBS_CONTEXT="";
    if(mode==="timeout") env.NETLIFY_BLOBS_CONTEXT=Buffer.from(JSON.stringify({siteID:"qa-local",token:"fake-qa-token",edgeURL:`http://127.0.0.1:${mockPort}`,uncachedEdgeURL:`http://127.0.0.1:${mockPort}`})).toString("base64");
    const server=spawn(process.execPath,["node_modules/next/dist/bin/next","start","--hostname","127.0.0.1","--port",String(port)],{env,stdio:"ignore"});
    const base=`http://127.0.0.1:${port}`;
    try {
      let ready=false;
      for(let i=0;i<80;i++){try {if((await fetch(`${base}/api/auth`)).ok){ready=true;break;}}catch{} await delay(150);}
      assert.ok(ready,"Test server must start");
      const start=Date.now();
      const result=await fetch(`${base}/api/auth`,{method:"POST",headers:{Origin:base,"Content-Type":"application/json"},body:JSON.stringify({password})});
      const elapsed=Date.now()-start;
      assert.equal(result.status,503);
      assert.equal(result.headers.get("set-cookie"),null,"Storage failure must never grant a session");
      const data=await result.json();
      assert.equal(data.code,mode==="timeout"?"STORAGE_TIMEOUT":"STORAGE_CONTEXT_MISSING");
      assert.ok(elapsed<8000,`Failure should be bounded, not a 30-second gateway error (${elapsed} ms)`);
      if(mode==="timeout") { assert.ok(elapsed>=4500); const count=requests; await delay(1200); assert.equal(requests,count,"No network retry after abort"); assert.ok(count>0); }
      console.log(`PASS ${mode}: HTTP 503, fail-closed authentication, ${elapsed} ms`);
    } finally { server.kill("SIGTERM"); await new Promise(resolve=>server.once("exit",resolve)); }
  }
} finally { await new Promise(resolve=>mock.close(resolve)); }
