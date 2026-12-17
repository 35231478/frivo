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

### PR 2 — Ciclo do boleto fechado

- Interface única de banco: `lib/bancos/tipos.ts` (`AdaptadorBanco`), `lib/bancos/inter.ts` (envolve
  `lib/inter-api.ts` sem mudar nada) e `lib/bancos/index.ts` (`bancoDeEmissao`, `adaptadorDoBoleto`). Emissão,
  consulta, cancelamento, vencimento, PDF (conta, link, portal, e-mail, lote) e conferência vão ao banco do boleto.
- `contas_receber.boleto_banco` (SQL `prisma/sql/2027-06-07_boleto_banco.sql`): a emissão grava; vazio = Inter.
- Página pública `/boleto/<token>` (celular): valor, vencimento, Pix com QR e copia e cola, linha digitável,
  PDF. O link do e-mail e do WhatsApp abre a página; o link antigo do PDF continua abrindo o PDF.
- Janela do boleto: QR do Pix e "Copiar link"; segunda via (boleto vencido no banco ou cancelado) com data nova.
- Ações em lote de Contas a receber: **Emitir boletos** (`/api/contas-receber/lote/boletos`, uma conta por vez
  pelo `emitirBoletoDaConta`, motivo de cada uma de fora).
- Boletos com problema (`lib/financeiro/boleto-problema.ts`): sem linha digitável há mais de 1 h, pago no banco
  sem baixa, pago no banco e baixado à mão, vencido no banco com a conta em aberto. Filtro "Boleto › Com problema"
  na lista, código de barras vermelho na linha e contagem no cartão do banco (leva à lista filtrada).
- Conferência diária percorre todos os bancos ligados.

### PR 3 — Base do Itaú (sem emissão)

- Tabela `integracoes_bancarias` (SQL `prisma/sql/2027-06-08_integracoes_bancarias.sql`): uma linha por empresa e
  banco; Client ID, Client Secret, certificado e chave cifrados com `lib/crypto`; ambiente; agência, conta e
  carteira; conta do Frivo; webhook; último aviso e erro. O Inter continua em `integracoes_inter`, intocado.
- `BANCOS_COBRANCA` ganhou `emite`: Inter `true`, Itaú `false` (configurável, não emite). Situação nova
  "Configurado" (código `AGUARDANDO`) para banco configurado que ainda não emite.
- `/api/integracoes/bancos/[banco]`: GET (sem segredos), PUT (salva cifrado; recusa ligar enquanto `emite` é
  falso), POST de teste recusado com o mesmo motivo.
- Gaveta do Itaú (`components/config/bancos/gaveta-itau.tsx`): Conexão, Certificado, Beneficiário, Recebimento;
  só "Salvar". Cartão do Itaú sem "Testar conexão".
- O adaptador do Itaú não está em `ADAPTADORES`: nada sai pelo Itaú.

### PR 4 — Adaptador do Itaú (documentação oficial em `itau/README.md`)

- `lib/bancos/itau.ts` na interface única. É apoiado por:
  - `itau-api.ts`: mTLS e o token de 5 min;
  - `itau-regras.ts`: corpo, leitura, linha e código de barras, aviso e token;
  - `itau-pdf.ts`: o PDF do boleto, montado aqui porque a API não devolve PDF.

  O Itaú está registrado em `ADAPTADORES`, com `emite: true`.
- O que o adaptador faz:
  - emite com `etapa_processo_boleto`: "validacao" no modo Teste (nada é registrado), "efetivacao" em Produção;
  - consulta em boletoscash v2;
  - cancela com o PATCH `baixa`;
  - muda o vencimento com o PATCH `data_vencimento`.

  O `boleto_id` tem 23 números: beneficiário, carteira e nosso número.
- O nosso número é sequencial por empresa e sobe no próprio `UPDATE`, sob trava. Está em
  `integracoes_bancarias.nosso_numero_proximo` (SQL `prisma/sql/2027-06-09_itau_nosso_numero.sql`) e nunca volta.
- O aviso de pagamento usa o OAuth2 do Itaú:
  - `POST /api/webhooks/itau/token`: Basic com o id da integração e um segredo cifrado;
  - `POST /api/webhooks/itau`: o aviso só dispara a conferência.

  O aviso é registrado no Itaú ao ligar em Produção. Sem ele, a conferência diária baixa os pagos.
- A gaveta do Itaú tem:
  - o modo Teste ou Produção;
  - Testar conexão e Ligar/Desligar;
  - o próximo nosso número;
  - a situação do aviso;
  - "Como gerar o certificado": 5 passos, com os comandos do guia para copiar.
- Com o Inter e o Itaú ligados, a emissão nova continua pelo Inter, o primeiro do registro.

## Falta

### Itaú: conferir no primeiro uso real

- **O formato das respostas.** A coleção não traz exemplos da resposta da emissão nem da consulta. O leitor aceita
  os nomes da v2 e da listagem (ver `itau/README.md`). O primeiro boleto em Teste (Validação) e o primeiro em
  Produção confirmam os nomes. Se divergirem, ajustar `codigosDaRespostaItau` e `situacaoDaRespostaItau`.
- **Pix no boleto (bolecode).** É a "API PIX Bolecode", outro serviço do Itaú, que não veio na documentação. Sem ela,
  o boleto do Itaú sai sem QR. A homologação do Itaú pede "1 boleto em PDF com QR code": pedir ao gerente a ativação
  e a documentação do Bolecode. Sem o QR, a alternativa é homologar pelo Bankline (validar a linha digitável).
- **Os códigos de `desconto` e `recebimento_divergente`.** Não estão explicados na coleção: a Validação aponta se o
  banco discordar.
- **A falha da conferência do Itaú** aparece no cartão pelo aviso e pelo teste de conexão. A rodada diária
  (`conferirBoletosEmAberto`) ainda grava a falha só na linha do Inter, como sempre gravou.
- **Escolha do banco de emissão.** Hoje vale o primeiro ligado na ordem do registro. Se a empresa quiser os dois
  ligados e emitir pelo Itaú, falta a escolha na tela.

## Como testar aqui

- PostgreSQL local: `PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/integracoes-bancarias-pg`.
- Prints: banco local `prints` com `scripts/vendas/seed-demo.ts`, `next dev -p 3123`, login da demonstração.
