import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {POST as webhook} from '../api/mercadopago-webhook.mjs';
import {POST as checkout} from '../api/create-checkout.mjs';
import {GET as friend} from '../api/my-friend.mjs';
import {GET as admin} from '../api/admin-dashboard.mjs';
import {GET as status} from '../api/participant-status.mjs';
import {POST as draw} from '../api/run-draw.mjs';
import {state,matchesEnvironment} from '../lib/mercado.mjs';

const id='ORDTST01234567890123456789';
const user={id:randomUUID(),email:'test@example.com',email_confirmed_at:'2026-01-01'};
const order={id,type:'online',external_reference:user.id,status:'processed',status_detail:'accredited',currency:'BRL',total_amount:'80.00',total_paid_amount:'80.00'};
const secret=randomUUID();
Object.assign(process.env,{VERCEL_ENV:'preview',VERCEL_URL:'preview.example.com',SUPABASE_SERVICE_ROLE_KEY:randomUUID(),MERCADOPAGO_ACCESS_TOKEN:'TEST-'+randomUUID(),MERCADOPAGO_WEBHOOK_SECRET:secret});
const request=(method='GET')=>new Request('https://example.com/?checkout=returned&user_id=other',{method,headers:{authorization:'Bearer fake'}});
function notify(key=secret){
 const ts=Date.now();
 const hash=createHmac('sha256',key).update('id:'+id.toLowerCase()+';request-id:abc;ts:'+ts+';').digest('hex');
 return new Request('https://example.com/?data.id='+id,{method:'POST',body:JSON.stringify({type:'order',data:{id}}),headers:{'x-request-id':'abc','x-signature':'ts='+ts+',v1='+hash}});
}
function mock(t,handler){
 t.mock.method(globalThis,'fetch',async (url,options)=>Response.json(await handler(url,options)));
}
test('valor, moeda, ambiente e situação',()=>{
 assert.equal(state(order),'paid');
 for(const change of [{currency:undefined},{currency:'USD'},{total_amount:'80.01'},{total_paid_amount:'79.999'},{status:'pending'},{status_detail:'waiting'}])
   assert.notEqual(state({...order,...change}),'paid');
 assert.equal(state({...order,status:'refunded'}),'refunded');
 assert.equal(matchesEnvironment(id.replace('TST','')),false);
});
test('assinatura inválida não consulta o servidor',async t=>{
 mock(t,()=>{throw Error()});
 assert.equal((await webhook(notify('invalid'))).status,401);
 assert.equal(fetch.mock.callCount(),0);
});
test('somente a ordem verificada e do titular libera',async t=>{
 let owner='other',calls=[];
 mock(t,(url,opt)=>{
  if(url.endsWith('/orders/'+id))return order;
  if(url.includes('sitio_preview_payments?'))return [{user_id:owner}];
  if(url.endsWith('rpc/sitio_preview_apply_order'))calls.push(JSON.parse(opt.body));
  return true;
 });
 assert.equal((await (await webhook(notify())).json()).ignored,true);
 assert.equal(calls.length,0);
 owner=user.id;
 assert.equal((await webhook(notify())).status,200);
 assert.equal(calls.length,1);
 assert.equal(calls[0].p_state,'paid');
});
test('retorno do checkout não libera conteúdo nem permissões',async t=>{
 mock(t,url=>url.endsWith('/auth/v1/user')?user:url.includes('participants?')?[{payment_status:'pending'}]:[]);
 assert.equal((await admin(request())).status,403);
 assert.equal((await draw(request('POST'))).status,403);
 assert.equal((await friend(request())).status,403);
 assert.deepEqual((await (await status(request())).json()).schedule,[]);
 assert.equal((await admin(new Request('https://example.com'))).status,401);
});
test('resultado filtra pelo usuário autenticado e devolve só o nome',async t=>{
 mock(t,url=>{
  if(url.endsWith('/auth/v1/user'))return user;
  if(url.includes('draws?giver_user_id=eq.'+user.id))return [{receiver_user_id:'dest'}];
  if(url.includes('user_id=eq.dest'))return [{full_name:'Ana',phone:'private'}];
  if(url.includes('participants?'))return [{payment_status:'paid'}];
  throw Error();
 });
 assert.deepEqual(await (await friend(request())).json(),{drawn:true,friend_name:'Ana'});
});
test('checkout individual a preço fixo',async t=>{
 const checkout_url='https://www.mercadopago.com.br/checkout/v1/redirect?order_id='+id;
 mock(t,(url,opt)=>{
  if(url.endsWith('/auth/v1/user'))return user;
  if(url.includes('participants?'))return [{payment_status:'pending'}];
  if(url.endsWith('/v1/orders')){
   const body=JSON.parse(opt.body);
   assert.equal(body.total_amount,'80.00');
   assert.equal(body.external_reference,user.id);
   assert.equal(body.items[0].quantity,1);
   return {id,currency:'BRL',checkout_url};
  }
  if(url.endsWith('sitio_preview_attach_order'))return checkout_url;
  throw Error();
 });
 assert.deepEqual(await (await checkout(request('POST'))).json(),{checkout_url});
});
