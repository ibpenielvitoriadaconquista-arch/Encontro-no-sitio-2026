# Confirmação manual do Encontro

A prévia usa a conta individual do Supabase, a chave publicável e a função sitio_preview_portal da migração 004. A identidade vem da sessão verificada pelo Supabase e a autorização administrativa vem de sitio_admins. O navegador não precisa de chave privada. As rotas antigas de checkout e webhook devolvem HTTP 410 durante a pausa. Nenhuma credencial de pagamento é necessária.

1. O participante confirma o e-mail, entra na conta e combina o pagamento diretamente com a equipe. A inscrição aparece no primeiro acesso autenticado.
2. O administrador entra com a conta autorizada, atualiza a lista e confere nome e e-mail. Após receber R$ 80, escolhe **Confirmar R$ 80 e liberar** e confirma. A operação grava o administrador, valor e horário. Não existe estorno automático.
3. O participante clica em **Já paguei · atualizar status**. A programação é liberada. O administrador pode sortear uma vez com 15 ou mais confirmações. Pagamentos posteriores ao sorteio não alteram os pares.

A prévia usa dados de teste separados, com Auth e lista de administradores compartilhados. Não use a prévia para inscrições reais. O arquivo manual_production.sql.pending é somente para avaliação após autorização de produção. Antes de reativar integrações, concilie pagamentos e proteja recebimentos manuais de notificações antigas. Preserve os dados históricos.

Execute npm ci, npm run build e npm test. Os testes SQL usam tabelas temporárias e rollback. Para a interface, sirva public na porta 8082 e execute python test/browser.py com Playwright e Chromium instalados.
