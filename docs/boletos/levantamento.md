# Boletos: levantamento (16/12/2026)

O que trava a virada da Termofrio é o boleto. Decisão do dono (Edione, 08/12): a Termofrio emite pelo Banco
Inter e/ou pelo Itaú, e depois por outros bancos que cadastrar. As telas de integração e da lista de bancos
são refeitas no padrão do resto do sistema. Este documento é o retrato do código em `master` (0fa1d16d) e o
que falta, na ordem dos três PRs.

## 1. O que existe hoje (só Banco Inter)

### Dados

| Onde | O quê |
|---|---|
| `integracoes_inter` (`IntegracaoInter`) | UMA por empresa (`empresa_id` único). `ativo`, `ambiente` (SANDBOX/PRODUCAO), `client_id`, `client_secret`, `certificado`, `chave_privada` (os três cifrados com `lib/crypto`), `conta_corrente`, `webhook_secret`, `pix_chave` (não usado), `conta_bancaria_id` (a conta do Frivo em que o dinheiro cai), `ultimo_aviso_em/texto`, `ultimo_erro/_em`. |
| `contas_receber` | `boleto_id` (o `codigoSolicitacao` do Inter), `boleto_nosso_numero`, `boleto_linha_digitavel`, `boleto_codigo_barras`, `boleto_pix_copia_e_cola`, `boleto_emitido_em`, `boleto_vencimento`, `boleto_status` (PENDENTE/EMITIDO/PAGO/CANCELADO/VENCIDO), `boleto_url`/`boleto_pdf_url` (registro à mão). **Não guarda por qual banco o boleto saiu.** |
| `configuracoes` | `boleto_multa_percentual` (2) e `boleto_juros_mes_percentual` (1) por empresa; quem tem Financeiro › "Mudar multa e juros do boleto" muda na emissão. |
| `contas_bancarias` | `codigo_banco` (COMPE). "Emite boleto" liga a conta à integração (só 077). |

### Cliente do banco: `lib/inter-api.ts`

Cobrança v3 do Inter com mTLS (certificado + chave) e OAuth2 client_credentials; token em memória por
empresa + ambiente + credencial; 20 s de limite por chamada; erros traduzidos (`lib/financeiro/inter-cobranca.ts`).
Funções: `testarConexaoInter`, `emitirBoletoInter` (confere pagador e limites antes; depois da emissão consulta
de novo até vir linha digitável e Pix), `consultarBoletoInter`, `cancelarBoletoInter`,
`alterarVencimentoBoletoInter` (PATCH, mesmo boleto), `baixarPdfBoletoInter`, `configurarWebhookInter`.

### Fluxo de ponta a ponta

1. **Configurar** — Configurações › Integração bancária (`components/config/inter-config-client.tsx`, na gaveta de
   Configurações, `?secao=banco-inter`): um formulário longo do Inter com textos explicativos na tela; as outras
   contas aparecem como cartões "Sem integração". PUT `/api/integracoes/inter` grava (segredos só quando enviados,
   certificado conferido: legível, não vencido, par com a chave) e registra o webhook no Inter com
   `?token=<webhook_secret>`; POST testa (token OAuth). A conta do Frivo é ligada em outra tela (Contas financeiras ›
   "Emite boleto", PUT `/api/contas-bancarias/[id]/boleto`).
2. **Emitir** — núcleo único `emitirBoletoDaConta` (`lib/financeiro/boleto-server.ts`): conta trancada
   (`FOR UPDATE`), regras de quem pode receber boleto, pagador sem dado inventado, multa/juros da empresa, evento
   na linha do tempo, boleto órfão gravado de novo ou cancelado no banco, e-mail ao cliente com o PDF.
   Entradas: conta a receber (POST `/api/contas-receber/[id]/boleto`), fatura/medição
   (`boleto-medicao-server.ts`) e rotina diária dos contratos (`lib/faturamento/rotina-contratos-server.ts`,
   chave "Emitir e enviar o boleto sozinho"). **Lote**: só "Download de cobrança" (junta os PDFs); não emite.
3. **Mostrar ao cliente** — e-mail `BOLETO_EMITIDO` (`lib/email.ts › enviarBoleto`) com PDF anexo, linha
   digitável, Pix copia e cola e link assinado `/api/publico/boleto/<token>` (HMAC do boleto atual; morre quando o
   boleto deixa de valer). O link devolve o **PDF cru do banco**. Portal do cliente: `/api/portal/boletos/[id]/pdf`.
   WhatsApp: `wa.me` com a mensagem (linha digitável + Pix), **sem o link**. QR do Pix: **não existe** (só o texto).
4. **Mudar** — "Editar vencimento" (PATCH no banco, mesmo boleto; conta acompanha). Cancelar (DELETE; se o banco
   recusar, confere e aplica o que o banco diz). Boleto vencido/cancelado no banco libera emitir outro.
5. **Baixar** — webhook `/api/webhooks/inter?token=` (o aviso só dispara a conferência; nunca vale como prova),
   "Sincronizar boletos", "Conferir boleto no banco" e o cron diário `/api/cron/conferir-boletos` (12:13 UTC),
   todos por `conferirBoletoDaConta` (`boleto-conferir-server.ts`): pago no banco = `registrarRecebimento` com o
   valor e o dia do banco (juros/multa ou desconto separados) na conta bancária ligada ao Inter, o que atualiza a
   conta a receber, o extrato e o caixa; cancelado/expirado = boleto Cancelado/Vencido; códigos que faltavam entram.
6. **Falhas** — `ultimo_erro` na integração (teste, conferência, registro do webhook) aparece no cartão; a rotina
   dos contratos vira pendência no contrato; o órfão vira mensagem com o código para cancelar à mão. **Não há um
   lugar único** onde o escritório veja os boletos com problema.

### Testes que já cobrem

`tests/unit/boleto*.test.ts`, `inter-*.test.ts` (emissão segura, baixa real, alterar vencimento, Pix, situação,
webhook, sem resposta), `integracao-bancaria-*.test.ts`, `cliente-cobranca-*`. Os `-pg` rodam em PostgreSQL real
com `PG_TESTE_URL` e o banco simulado (`vi.mock("@/lib/inter-api")`).

## 2. O que falta

### PR 1 — Telas (integrações bancárias e lista de bancos)

- Um **cartão por banco** (Inter, Itaú; os próximos entram pelo registro de bancos) com a situação
  **Conectado / Pendente / Erro / Desligado**, ambiente, conta do Frivo ligada, último aviso e a causa do erro.
- **Gaveta de configuração** por banco (padrão `Drawer`): ambiente, credenciais (segredos nunca voltam: "Salvo"
  + Trocar), certificado e chave com a validade, **conta bancária do Frivo** escolhida ali mesmo (só contas
  daquele banco), aviso de pagamento, ligar/desligar, **Testar conexão**. Ajuda só em `Dica`; sem parágrafo
  explicativo na tela.
- A "lista de bancos" (as contas sem integração, os textos "Sem integração. Este banco ainda não emite…") sai;
  o link de Contas financeiras passa a "Integrações bancárias".
- Base para multibanco: `lib/bancos/` com o registro dos bancos que emitem boleto (código COMPE, nome, campos
  da credencial) e a situação de cada um, para o Itaú (PR 3) entrar só como mais um item.

### PR 2 — Ciclo do boleto fechado

- **Interface única de banco** (`BancoCobranca`: testar, emitir, consultar, cancelar, alterar vencimento, PDF,
  registrar aviso) com o Inter como primeiro adaptador; `contas_receber.boleto_banco` diz por qual banco o boleto
  saiu (vazio = Inter, os antigos); consulta, cancelamento, PDF, link e conferência vão ao banco do boleto.
- **Emitir em lote** (ação das marcadas em Contas a receber), pelo mesmo núcleo, com o motivo de cada uma que
  ficou de fora.
- **Página pública do boleto** (`/boleto/<token>`), legível no celular: valor, vencimento, linha digitável com
  Copiar, **QR do Pix** e copia e cola, botão do PDF. O e-mail e o WhatsApp levam esse link.
- WhatsApp com o link; e-mail já sai.
- **Segunda via**: boleto vencido no banco ou cancelado = "Emitir segunda via" com nova data (multa e juros da
  empresa); em aberto = "Editar vencimento" (já existe).
- **Boletos com problema** num lugar só: filtro em Contas a receber ("Boleto com problema": emitido sem linha
  digitável há mais de 1 h, recusado na rotina, pago no banco sem baixa por regra da conta, falha de conferência)
  e o aviso no cartão do banco.
- Conferência agendada passa a percorrer todos os bancos ligados.

### PR 3 — Itaú

- Adaptador Itaú na mesma interface: API de cobrança oficial (boleto com Pix, "BolePix"), OAuth2 com certificado
  (mTLS), sandbox e produção, webhook do Itaú; credenciais na tabela nova `integracoes_bancarias` (uma por
  empresa e banco, segredos cifrados), que serve aos próximos bancos.
- Testes com respostas simuladas do Itaú (nada de boleto de verdade).

## 3. Regras que valem para os três

- Credenciais e certificados só na tela, cifrados por empresa (`lib/crypto`); nunca em código, log ou resposta.
- SQL só aditivo em `prisma/sql`, idempotente (aplicado pelo dono antes do merge).
- Multiempresa (tudo por `empresaId` da sessão; o webhook acha a empresa pelo token) e RBAC (configurar banco
  = Configurações › gerenciar; emitir = Financeiro › Contas a receber).
- Testes com sandbox simulado e mocks; nenhum boleto real.
