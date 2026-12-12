import {test,expect} from '@playwright/test';
import {loopbackFrontend} from './loopback-frontend.mjs';

const setHidden=(page,hidden)=>page.evaluate(value=>{
 Object.defineProperty(document,'hidden',{configurable:true,get:()=>value});
 Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>value?'hidden':'visible'});
 document.dispatchEvent(new Event('visibilitychange'));
},hidden);

test('sign-in settings load again when a page hidden during loading returns',async({page,baseURL})=>{
 const server=await loopbackFrontend(baseURL,()=>false);
 let configRequests=0,firstSeen;const firstRequest=new Promise(resolve=>{firstSeen=resolve;});
 let releaseFirst;const firstHeld=new Promise(resolve=>{releaseFirst=resolve;});
 try{
  await page.route('**/api/v1/**',async route=>{
   const path=new URL(route.request().url()).pathname;
   if(path==='/api/v1/auth/identity/config'){
    configRequests++;
    if(configRequests===1){firstSeen();await firstHeld;}
    await route.fulfill({json:{enabled:true,account_url:'https://account.example.test/account'}}).catch(()=>{});
    return;
   }
   await route.fulfill({status:401,json:{detail:'Sign in required'}}).catch(()=>{});
  });
  await page.goto(server.origin+'/console');
  await firstRequest;
  // Hiding the page cancels its in-flight requests, as a tab or app switch does.
  await setHidden(page,true);
  releaseFirst();
  await setHidden(page,false);
  const signIn=page.getByRole('button',{name:'Sign in',exact:true});
  await expect(signIn).toBeEnabled();
  await expect(page.locator('#notice')).not.toContainText('temporarily unavailable');
  expect(configRequests).toBe(2);
  expect(server.errors).toEqual([]);
 }finally{await server.close();}
});
