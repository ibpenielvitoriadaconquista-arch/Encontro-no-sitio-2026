import {json} from '../lib/shared.mjs';
export function POST() {
  return json({error:'Pagamento on-line suspenso. Fale com a organização.'},410);
}
