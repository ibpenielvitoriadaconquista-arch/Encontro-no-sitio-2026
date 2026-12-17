# Prévia do Encontro

Use a branch de revisão com destino Preview na Vercel. Mantenha a produção sem alterações. O projeto usa a raiz do repositório, preset Other, npm run build e saída public. O build copia o cliente Supabase do pacote fixado no lockfile.

## Variáveis privadas

Configure pelo painel da Vercel somente para Preview e refaça a prévia.

- SUPABASE_SERVICE_ROLE_KEY do projeto existente indicado em public/config.js. Somente no servidor.
- MERCADOPAGO_ACCESS_TOKEN de teste com prefixo TEST-.
- MERCADOPAGO_WEBHOOK_SECRET da aplicação de teste, para validar a assinatura do webhook.
- SITE_URL opcional com a origem HTTPS estável da prévia. Por padrão, usa VERCEL_URL.

No Supabase, confira se a URL exata da prévia com barra final é permitida para confirmação e recuperação de senha. Preserve a URL principal e as demais entradas do projeto compartilhado. A conta individual precisa de e-mail confirmado. Auth e a lista de administradores são compartilhados, logo uma alteração de senha afeta a mesma conta nos demais serviços desse Auth.

O banco já contém as tabelas de 001 e as funções de 002. A migração 003 separa os dados de teste em sitio_preview_* no mesmo projeto. Os clientes não têm acesso direto às tabelas. Somente VERCEL_ENV=production seleciona as tabelas reais. Revise o acesso ao código antes de disponibilizar segredos para branches de terceiros.

## Homologação

1. No Mercado Pago, configure notificações de Orders no ambiente de teste para https://HOST-DA-PREVIA/api/mercadopago-webhook. O endpoint precisa receber POST externo sem a tela de login da Vercel. Preserve a proteção das demais rotas. Nunca registre segredos no código ou em URLs públicas.
2. Crie uma conta de teste com e-mail confirmado. Confira o estado pendente e pague em sandbox com comprador de teste. O retorno do navegador apenas consulta a inscrição. O webhook valida HMAC e consulta GET /v1/orders/{id} antes de aceitar a ordem vinculada, BRL 80,00, processed/accredited. Confira a entrega e o painel. Teste reenvio e estorno.
3. Confira a programação herdada do material original com a organização. Verifique a lista completa antes de sortear. O sorteio é definitivo. Estornos posteriores removem o acesso individual e exigem acompanhamento da organização, sem refazer pares.

## Verificações locais

Execute npm ci, npm run build e npm test. O teste de banco test/database.sql usa cópias temporárias das funções de prévia e rollback. Para verificar a interface com serviços simulados, sirva public na porta 8082 e execute python test/browser.py com Playwright e Chromium instalados.
