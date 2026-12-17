import {json,requiredEnv} from './shared.mjs';

// Supabase verifies the JWT. The RPC derives the actor and role from the database.
export async function portal(request,action) {
  const authorization=request.headers.get('authorization');
  if (!/^Bearer [^ ]+$/.test(authorization || '')) return json({error:'Entre novamente.'},401);
  const args={action};
  if(action==='confirm'){
    const body=await request.json().catch(()=>null);
    if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(body?.participant_id))
      return json({error:'Inscrição inválida.'},400);
    args.participant_id=body.participant_id;
  }
  const preview=process.env.VERCEL_ENV!=='production';
  const rpc=preview?'sitio_preview_portal':'sitio_portal';
  try {
    const response=await fetch(requiredEnv('SUPABASE_URL')+'/rest/v1/rpc/'+rpc,{
      method:'POST',headers:{apikey:requiredEnv('SUPABASE_PUBLISHABLE_KEY'),authorization,'Content-Type':'application/json'},
      body:JSON.stringify(args)
    });
    if(response.status===401 || response.status===403) return json({error:'Acesso restrito. Confira sua conta e a confirmação do e-mail.'},response.status);
    const data=await response.json();
    if(!response.ok){
      if(data.code==='P0001') return json({error:action==='draw'?'Confira se há 15 pagamentos e se o sorteio já ocorreu.':'Pagamento já registrado ou inscrição indisponível. Atualize a lista.'},409);
      throw Error();
    }
    if(action==='status'){
      data.preview=preview;
      data.schedule=data.participant.payment_status==='paid'?[
        ['08h30','Chegada'],['09h','Café da manhã'],['10h','Piscina'],
        ['12h30','Churrasco'],['16h','Café da tarde'],['20h','Amigo oculto']
      ]:[];
    }
    return json(data);
  } catch {
    return json({error:'Não foi possível concluir a operação. Atualize para conferir o status.'},503);
  }
}
