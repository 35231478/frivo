# Boletos: passagem

Estado da sessão BOLETOS (virada da Termofrio). O retrato do código e o plano estão em `levantamento.md`.

## Regra do dono (16/12): o Inter já emite em produção para a Termofrio

- Nada pode quebrar o que funciona: a credencial e a configuração do Inter que estão no banco continuam valendo sem
  reconectar; boletos já emitidos continuam abrindo (PDF, link, baixa). Telas e interface única vão POR CIMA do que
  existe, sem trocar o comportamento do Inter.
- Todo PR roda `tests/unit/boletos-regressao-inter-pg.test.ts` (rede simulada no módulo `https`, código real de
  `lib/inter-api.ts`: Testar conexão com a integração de produção, emitir, PDF, link público, cancelar, baixa pelo
  aviso e pela sincronização, boleto antigo). Nada chama a API real. O PR lista o que muda para quem já usa.

## Feito

### PR 1 — Integrações bancárias (telas)

- Configurações › **Integrações bancárias** (`?secao=banco-inter`): um cartão por banco do registro
  (`lib/bancos/registro.ts`) com a situação **Conectado / Pendente / Erro** e o motivo, ambiente, conta do Frivo
  e último aviso; **Testar conexão** e **Configurar** no cartão. Itaú aparece "Em breve" até o PR 3.
- Gaveta do Inter (`components/config/bancos/gaveta-inter.tsx`): conexão, certificado (validade), **conta do
  Frivo** escolhida ali (só contas ativas do 077 da empresa), aviso de pagamento registrado ou não, ligar/desligar,
  Testar conexão. Ajuda só em `Dica`. Salvar só com mudança; pergunta antes de fechar com rascunho.
- `GET /api/integracoes/bancos` (cartões); `PUT /api/integracoes/inter` aceita `contaBancariaId` e grava
  `webhook_registrado_em`.
- SQL: `prisma/sql/2027-06-06_integracao_bancaria_aviso_registrado.sql` (uma coluna, aditivo, idempotente).
- Saiu `components/config/inter-config-client.tsx` (a tela antiga) e os textos explicativos da tela.

## Falta

### PR 2 — Ciclo do boleto fechado (base: master depois do PR 1)

1. Interface única `lib/bancos/tipos.ts` (`AdaptadorBanco`: testar, emitir, consultar, cancelar, alterarVencimento,
   pdf, registrarAviso, situação da consulta e códigos) e `lib/bancos/inter.ts` envolvendo `lib/inter-api.ts`.
   `contas_receber.boleto_banco` (VARCHAR, vazio = INTER): emissão grava; consulta, cancelamento, PDF, link,
   portal, e-mail e conferência vão ao adaptador do banco do boleto. Trocar os `import ... from "@/lib/inter-api"`
   de `boleto-server`, `boleto-conferir-server`, `lote-cobranca-server`, `email`, rotas de PDF e cancelamento.
2. Emitir em lote: ação "Emitir boletos" nas marcadas de Contas a receber (`lib/financeiro/acoes-lote.ts`,
   `lote-server.ts`), pelo `emitirBoletoDaConta`, com o motivo de cada uma de fora.
3. Página pública `/boleto/[token]` (mobile): valor, vencimento, linha digitável com Copiar, QR do Pix (lib
   `qrcode`, já no package.json) e copia e cola, botão do PDF (o PDF continua em `/api/publico/boleto/[token]`).
   O e-mail (`link_boleto`) e o WhatsApp (`mensagemDoBoleto`) levam esse link. Liberar `/boleto` no middleware.
4. QR do Pix também na janela do boleto (Contas a receber).
5. Segunda via: boleto VENCIDO/CANCELADO no banco = "Emitir segunda via" com nova data (já permitido por
   `motivoSemBoleto`; falta o botão e o texto); em aberto = "Editar vencimento" (existe).
6. Boletos com problema: filtro em Contas a receber (emitido sem linha digitável há mais de 1 h; recusa na rotina;
   pago no banco com conta já baixada à mão; conferência com erro) e contagem no cartão do banco.
7. Conferência agendada por todos os bancos ligados (`conferirBoletosDeTodasEmpresas`).

### PR 3 — Itaú

- Tabela `integracoes_bancarias` (empresa + banco únicos; segredos cifrados; ambiente; conta do Frivo; webhook;
  último aviso/erro) e `lib/bancos/itau.ts` no mesmo `AdaptadorBanco`: API de cobrança do Itaú (boleto com Pix),
  OAuth2 client_credentials com certificado (mTLS), sandbox e produção, webhook. Conferir os endpoints na
  documentação oficial do Itaú (developer portal) antes de codificar; testes só com respostas simuladas.
- `BANCOS_COBRANCA` passa o Itaú a `disponivel: true`; gaveta do Itaú no mesmo molde da do Inter.

## Como testar aqui

- PostgreSQL local: `PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/integracoes-bancarias-pg`.
- Prints: banco local `prints` com `scripts/vendas/seed-demo.ts`, `next dev -p 3123`, login da demonstração.
