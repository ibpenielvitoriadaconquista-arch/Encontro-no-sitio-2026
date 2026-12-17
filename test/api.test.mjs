import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {POST as confirm} from '../api/confirm-payment.mjs';
import {POST as checkout} from '../api/create-checkout.mjs';
import {POST as webhook} from '../api/mercadopago-webhook.mjs';
import {GET as status} from '../api/participant-status.mjs';
process.env.VERCEL_ENV='preview';
const participant_id=randomUUID();
const request=(body={},headers={authorization:'Bearer fake'})=>new Request('https://example.org/',{method:'POST',headers,body:JSON.stringify(body)});
test('pagamentos externos pausados',()=>{
  for (const endpoint of [checkout,webhook]) assert.equal(endpoint().status,410);
});
test('exige sessão e cadastro válido',async()=>{
  assert.equal((await confirm(request({},{}))).status,401);
  assert.equal((await confirm(request({participant_id:'bad'}))).status,400);
});
test('apenas a identidade validada pelo banco pode confirmar',async t=>{
  t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:403}));
  assert.equal((await confirm(request({participant_id,is_admin:true}))).status,403);
});
test('não aceita valor ou administrador indicado pelo cliente',async t=>{
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    assert.match(url,/rpc\/sitio_preview_portal$/);
    assert.deepEqual(JSON.parse(opts.body),{participant_id,action:'confirm'});
    assert.equal(opts.headers.authorization,'Bearer fake');
    return Response.json({paid_at:'now'});
  });
  assert.equal((await confirm(request({participant_id,amount:1,actor:'other'}))).status,200);
});
test('duplicata retorna conflito',async t=>{
  t.mock.method(globalThis,'fetch',async()=>Response.json({code:'P0001'},{status:400}));
  assert.equal((await confirm(request({participant_id}))).status,409);
});
test('programação depende de pagamento',async t=>{
  let participant={payment_status:'pending'};
  t.mock.method(globalThis,'fetch',async()=>Response.json({participant}));
  assert.deepEqual((await (await status(request())).json()).schedule,[]);
  participant.payment_status='paid';
  assert.equal((await (await status(request())).json()).schedule.length,6);
});
