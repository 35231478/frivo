# Assinatura do Frivo pelo Asaas

O Frivo cobrando as empresas clientes: 2 planos configuráveis, teste grátis sem cartão, cartão, Pix e boleto pela
página de pagamento do Asaas (o Frivo nunca recebe dado de cartão), aviso do Asaas conferido, atraso sem apagar dado.

## Como liga

| Variáveis na Vercel                         | Modo          | O que acontece                                                   |
|---------------------------------------------|---------------|------------------------------------------------------------------|
| nenhuma (produção)                          | desligado     | Plano e faturamento não existe para nenhuma empresa. Sem trava.    |
| nenhuma (desenvolvimento e QA)              | simulado      | Faturas e página de pagamento simuladas, nada sai para a rede.    |
| `ASAAS_API_KEY` (+ `ASAAS_WEBHOOK_TOKEN`)   | sandbox       | Asaas de teste (api-sandbox).                                      |
| as duas + `ASAAS_AMBIENTE=producao`         | produção      | Asaas de verdade.                                                  |

A chave é cadastrada só pelo Edione, nas variáveis de ambiente da Vercel. Ela não passa pelo código, pelo chat nem
pelo PR.

**Quem vê a assinatura** (`lib/assinatura/ligada.ts`):

- Sem a chave em produção, "Plano e faturamento" não existe para a empresa cliente: some de Configurações, a página dá
  404 e as rotas de ver, começar teste, assinar e cupom também. Sem faixa, sem limite de plano, sem aviso por e-mail e
  ninguém em somente leitura. Só o dono do Frivo abre Admin › Assinaturas.
- Com a chave, quem já usa o Frivo (sem linha em `assinaturas_frivo`) e a isenta (Termofrio) continuam com uso livre,
  sem a tela, sem teste, sem aviso e sem trava. A empresa passa a ver "Plano e faturamento" quando o dono liga a
  cobrança dela no painel: "Ligar cobrança" (escolhe o plano e assina, sem teste) ou "Dar teste grátis".
- Teste: `tests/unit/assinatura-cobranca-desligada-pg.test.ts`.

## Planos (Admin › Assinaturas)

Os valores do PR são os da base aprovada pelo Edione. O SQL os grava uma única vez e, depois, tudo muda pelo painel.

| Plano     | Valor        | Teste grátis | Técnicos | Usuários de escritório | Frivo IA | Licitações |
|-----------|--------------|--------------|----------|------------------------|----------|------------|
| Essencial | R$ 397/mês   | não          | até 5    | até 3                  | não      | não        |
| Completo  | R$ 697/mês   | 30 dias      | até 15   | ilimitados             | sim      | sim        |

- Usuários de escritório ilimitados no Completo: decisão do Edione. O cartão do plano mostra "Usuários de escritório
  ilimitados".
- Os dias de teste vão de 0 a 120 no painel.
- O limite de uso da Frivo IA durante o teste fica vazio (sem limite) até ser preenchido no painel.
- Mudar o preço de um plano não altera quem já assinou: a assinatura guarda o valor contratado, e trocar a forma de
  pagamento não reajusta.
- Mudar de plano grava o valor do plano novo.

## Regras

- **Teste grátis:** só no plano com dias de teste (o Completo), sem pedir cartão. A faixa do topo avisa nos últimos
  7 dias. O e-mail aos administradores sai faltando 7, 3 e 1 dia, um de cada, pelo cron diário
  (`/api/cron/assinaturas`). Se o cron não rodar no dia, o aviso sai na rodada seguinte, com os dias que faltam de verdade; dois
  atrasados saem num e-mail só, e depois do fim do teste nada sai.
- **Fim do teste sem assinar:** somente leitura e exportação no dia seguinte ao último dia. Nada é apagado.
- **Atraso de fatura:** 7 dias de carência com aviso, depois somente leitura até pagar. Pagou, destrava em segundos.
- **Somente leitura:**
  - Toda gravação é recusada no servidor (middleware), menos a própria conta, a assinatura (para pagar) e as
    exportações que saem por POST: a exportação de dados da empresa e o "exportar" das ações em massa.
  - Os botões de gravar somem onde a tela confere a permissão.
  - A cobrança em lote de boletos não é exportação e continua recusada.
  - **App do colaborador:** o técnico nunca fica preso no meio da OS. A OS que já começou (saiu de Agendada, ou teve
    "A caminho" ou "Cheguei") segue até a conclusão, e o que está na fila do aparelho sobe. A OS nova mostra o motivo no
    lugar do "Cheguei". Criar OS pelo app, reabrir e enviar relatório continuam recusados. Regras em
    `lib/permissoes.ts` (`comMarcaDoCampo`), `lib/assinatura/bloqueio.ts` (`ROTAS_DO_CAMPO`) e
    `lib/tecnico/assinatura-pendente.ts`.
- **Recursos:** a Frivo IA e as Licitações só existem para quem tem o recurso no plano. No plano que os inclui, nascem
  ligados, e a empresa ainda pode desligar em Módulos.
- **Vagas:**
  - Técnicos de campo ativos e usuários de escritório ativos contam. O login do app do colaborador e o contador
    (que tem as 2 vagas próprias) não contam.
  - No limite, o cadastro novo e a reativação são recusados com o aviso de mudar de plano.
  - Quem já está cadastrado continua, e as OS em andamento seguem.
  - A tela "Plano e faturamento" mostra "X de N".
- **Uso livre (sem assinatura) ou isenta:** a empresa segue como hoje. A que já usa o Frivo e não tem linha em
  `assinaturas_frivo` não vê faixa nem aviso, não é travada, não tem limite de vagas nem de recursos e não recebe e-mail
  nem cobrança, mesmo com o Asaas ligado (`tests/unit/assinatura-empresa-existente-pg.test.ts`). A empresa da casa (Termofrio) é isentada pelo
  menu da linha em Admin › Assinaturas.
- **Aviso do Asaas (webhook):**
  - O token é conferido em tempo constante.
  - O aviso repetido é registrado uma vez e não é aplicado de novo.
  - O aviso antigo não desfaz pagamento.
  - Com a chave, a cobrança é relida no Asaas antes de aplicar.

## Cupons (Admin › Assinaturas › Cupons)

O dono cria, edita, pausa e exclui cupons. Excluir só vale para cupom sem uso; o usado se pausa. Cada cupom tem:

- código (sem diferença entre maiúsculas e minúsculas), validade, limite de usos, plano (ou todos) e "uma vez por
  CNPJ, só para quem nunca assinou";
- dias de teste **no total** (o FUNDADOR dá 60 dias contados do 1º dia do teste, não 30 + 60);
- um desconto, ou nenhum: % de desconto, valor fixo por mês, ou preço garantido por N meses.

"Quem usou" lista empresa, CNPJ, data e se foi a empresa ou o dono que aplicou. O uso guarda as condições do dia:
editar o cupom depois não muda quem já usou.

**Modelo FUNDADOR** (só no seed local, `prisma/seed.ts`; o SQL não grava cupom): 60 dias de teste no total, preço
garantido por 12 meses, 10 empresas, uma vez por CNPJ.

### Regras

- **A regra mora no Frivo.** O Asaas recebe o valor já com desconto. O campo `discount` da assinatura do Asaas nunca é
  usado: pela documentação do Asaas, ele impede o Pix Automático.
- **Fim do desconto (% e valor fixo):** 7 dias antes da primeira fatura cheia, o cron manda um e-mail aos
  administradores e mostra a faixa no sistema. No mesmo dia, a assinatura no Asaas passa para o valor cheio sem mexer
  nas faturas em aberto (`updatePendingPayments: false`); as faturas já geradas que vencem depois do fim são
  atualizadas uma a uma. Se o Asaas falhar, o cron tenta de novo no dia seguinte.
- **Preço garantido:** trava o preço do plano no dia em que o cupom é usado. Se o preço do plano subir antes de
  assinar, a empresa assina pelo preço travado. Vale só para o plano em que foi travado. Ao fim dos N meses nada
  muda sozinho (decisão do Edione): o preço só muda com "Reajustar preço", no painel, com aviso 30 dias antes.
- **Dias grátis = data da 1ª cobrança.** Depois que a empresa escolhe a forma de pagamento, a 1ª fatura já tem data no
  Asaas: os dias do cupom e o "Prorrogar teste" deixam de valer.
- **Limite de usos à prova de dois cadastros ao mesmo tempo:** o uso conta num único `UPDATE ... WHERE usos < limite`
  dentro da transação, e um índice único impede o mesmo cupom duas vezes no mesmo CNPJ.
- **Um cupom por empresa.** O mesmo CNPJ não repete o teste grátis, nem em outra empresa do Frivo.
- **Fatura mínima de R$ 5,00** (mínimo do Asaas): o cupom que deixaria a fatura abaixo disso é recusado.
- **Cupom que não vale explica o motivo:** não encontrado, pausado, vencido em dd/mm/aaaa, esgotado (com o limite),
  outro plano, já usado neste CNPJ, só para a 1ª contratação.

### Cliente (Configurações › Plano e faturamento)

- "Tenho um cupom" no teste e na assinatura. Antes de confirmar, cada cartão de plano mostra o preço cheio, o desconto,
  o valor por mês e até quando vale (ou o motivo de não valer naquele plano).
- Link com o cupom preenchido: `https://<domínio do Frivo>/configuracoes/assinatura?cupom=FUNDADOR`. O botão "Copiar link", na
  linha do cupom, copia o link para mandar por WhatsApp. Ainda não há página pública de cadastro de empresa, por isso o link abre na tela do plano,
  depois do login.
- Já no teste ou assinada, "Aplicar cupom" confirma e grava. Assinada, o valor no Asaas muda na hora.

## Empresas (Admin › Assinaturas › Empresas)

A página tem o resumo em cima e três abas: Empresas (abre nela, o que se olha todo dia), Planos e Cupons. Cada ação
pede confirmação e entra no histórico da empresa, com data e quem fez:

- **Prorrogar teste:** de 1 a 120 dias, a partir do fim atual (ou de hoje, se já acabou). A janela mostra o novo fim
  antes de confirmar. Só no teste e antes de a empresa escolher a forma de pagamento.
- **Trocar plano:** assinada, o valor muda no Asaas (com o cupom, enquanto valer).
- **Aplicar cupom:** o mesmo cupom do cliente, com as mesmas regras. Vale no teste, assinada, em carência e em somente
  leitura. Sem assinatura ou já com um cupom, o item aparece desabilitado com o motivo.
- **Reajustar preço:** só para empresa que já assinou. O dono informa o valor novo e a data da 1ª fatura com ele.
  A data vale de hoje + 30 em diante e nunca antes do fim do preço garantido nem do desconto do cupom. Um reajuste
  por vez; "Cancelar reajuste" desfaz antes de o valor mudar.
  - O aviso sai por e-mail aos administradores 30 dias antes, uma vez. A faixa do topo e a tela do plano mostram o
    valor novo e a data.
  - O valor da assinatura muda no Asaas 7 dias antes, só nas faturas que vencem a partir da data. As anteriores não
    mudam.
  - A fatura já gerada para essa data muda antes: na rotina do dia do aviso. O Asaas gera a fatura até 40 dias antes do
    vencimento, e a empresa não vê nem paga o preço antigo numa fatura do preço novo. Vale também para o fim do
    desconto do cupom, na rotina seguinte à geração (`lib/assinatura/faturas-futuras.ts`). "Cancelar reajuste" devolve a
    fatura ao valor de antes. Fatura paga nunca muda.
  - Cancelado depois do aviso, os administradores recebem o cancelamento. Trocar de plano cancela o reajuste marcado.
  - Se o Asaas recusar, o cron tenta de novo no dia seguinte.
- **Ligar cobrança:** para quem usa livre. A empresa passa a ver "Plano e faturamento" e escolhe o plano; sem teste
  grátis, sem fatura e sem trava até assinar.
- **Dar teste grátis, Isentar e Tirar isenção.** Ao tirar a isenção, o teste que ainda corre volta; o que acabou durante a
  isenção não conta, e a empresa usa normalmente até escolher o plano. A cancelada que já perdeu o acesso pode receber
  outro teste.
- **Cancelar assinatura:** a cobrança para no Asaas e as faturas em aberto são canceladas. A empresa usa normalmente
  até o fim do mês pago (no teste, até o fim do teste) e depois fica somente leitura, sem apagar nada. A linha mostra
  "Cancelada" e "uso até". Assinar de novo antes do fim do mês pago não cobra esse período outra vez: a 1ª fatura
  vence no dia seguinte ao "uso até".
  - A confirmação tem "Voltar" e "Cancelar assinatura" em vermelho. A recusa de gravar diz "Assinatura cancelada",
    não "Assinatura pendente".
  - A própria empresa também cancela: veja "Cancelamento pela empresa".
  - Assinatura removida no painel do Asaas também cancela, pelo aviso `SUBSCRIPTION_DELETED` (o Frivo relê a
    assinatura no Asaas antes) ou pelo cron diário. Assinatura não encontrada no Asaas (404) nunca cancela.

**Cancelamento pela empresa** (Configurações › Plano e faturamento, só o administrador da empresa): o botão
"Cancelar assinatura" fica à vista na Situação. A janela diz até quando a empresa usa, que nada é apagado e que pode
assinar de novo a qualquer hora. O motivo é opcional (até 300 caracteres), sem segunda pergunta.

- No teste grátis nada é cobrado: a assinatura e a fatura do fim do teste somem do Asaas. A empresa usa até o fim
  do teste e depois fica somente leitura.
- Com cupom, a janela avisa que o benefício se perde (FUNDADOR: "perde o preço garantido"). Qualquer
  cancelamento encerra o preço garantido e o desconto; ao assinar de novo, vale o preço do plano no dia.
- O dono do Frivo recebe um e-mail (empresa, plano, quem cancelou e motivo) e vê no painel o aviso "N empresas
  cancelaram pela própria tela nos últimos 30 dias" e, na linha, "pela empresa em …. Motivo: …".
- O histórico da empresa guarda o cancelamento com o motivo. Assinar de novo limpa o motivo da linha.
- Sem mês pago em vigor, a janela diz que o sistema fica somente leitura a partir de hoje.
- Empresa só com a cobrança ligada, sem assinar, não vê o botão: não há o que cancelar.

**Reativar assinatura:** o botão aparece na Situação enquanto a empresa cancelada ainda tem acesso. Passado o "uso até",
some, e a volta é por "Assinar".

- Volta o mesmo plano e a mesma forma de pagamento, pelo preço do plano no dia. A confirmação mostra o valor e o
  vencimento.
- A próxima fatura vence no dia seguinte ao período já pago, sem cobrar esse período de novo.
- No teste sem forma de pagamento escolhida, o teste continua até o fim, sem cobrança. Com a forma escolhida, a 1ª
  fatura volta ao último dia do teste.
- O benefício do cupom perdido no cancelamento não volta. A tela mostra "Cupom X encerrado".

**Estorno e contestação** não travam o acesso. A empresa aparece por 90 dias com o selo "Estorno" ou "Contestação",
o valor e a data, e o resumo avisa quantas são. Se a contestação volta a paga, o selo da fatura some.

O resumo do topo mostra a receita por mês (assinantes em dia), assinantes, empresas em teste, testes que acabam em 7
dias, garantias que acabam em 60 dias (sem reajuste marcado), atrasados (só com fatura vencida; o teste que acabou sem
assinar mostra o dia em que acabou) e o recebido em cada um dos últimos 6 meses.
Na lista, o "Preço garantido até" fica em destaque nos últimos 60 dias, e o reajuste marcado aparece com valor e data.

## Nota fiscal da mensalidade (Admin › Assinaturas › Nota fiscal)

Decisão do Edione (23/12): a nota sai sozinha, pelo Asaas, depois do pagamento. Feito pela documentação oficial da nota
de assinatura do Asaas.

- **Nasce desligada e em branco.** Nenhum valor fiscal está no código nem no SQL. Em branco é "falta preencher", nunca
  zero: a chave só liga com tudo preenchido e com a chave da API no ar.
- **O que o dono preenche:**
  - nome do serviço;
  - um código: o municipal, o da lista da prefeitura (busca no Asaas) ou o de Tributação Nacional;
  - regime, alíquota do ISS, ISS retido e as retenções (sem retenção, 0);
  - no regime normal, a situação do PIS/COFINS e, quando ela pede, as alíquotas da operação;
  - opcionais: NBS, IBS/CBS, indicador da operação e observações.
- **Ligar:** cada assinatura do Asaas recebe `invoiceSettings` com `effectiveDatePeriod: ON_PAYMENT_CONFIRMATION`. Quem
  assina depois recebe na hora. Mudou a configuração, vai para todas. O bloco de impostos vai sempre completo, porque o
  Asaas zera o que faltar.
- **Falha do Asaas não impede assinar nem pagar.** Ela aparece ao dono e a rotina diária tenta de novo.
- **Situação da nota:** vem do aviso INVOICE_* (relido no Asaas) e da conferência diária. Só `AUTHORIZED` é emitida.
- **Notas com problema:** a recusada (com o motivo), a fatura paga sem nota no dia seguinte e a estornada com nota
  emitida. O resumo do painel avisa.
- **Tentar de novo:** relê o Asaas antes, para não emitir em dobro. A nota recusada é corrigida com a configuração atual
  (`PUT /invoices/{id}` e `authorize`). Se o código do serviço mudou, sai outra (`POST /invoices`), porque o Asaas não
  troca o serviço da nota que já existe.
- **Desligar:** o Asaas cancela as notas agendadas. As emitidas não mudam.
- **Sem a chave da API, nada chama o Asaas.**

SQL: `prisma/sql/2027-07-13_nota_da_mensalidade.sql`, 3 tabelas novas. Antes dele, tudo segue como está e a aba avisa.

Para ligar:

1. No painel do Asaas, preencher as informações fiscais da conta (inscrição municipal, certificado ou acesso da prefeitura).
2. Incluir os eventos INVOICE_* no webhook que já existe.
3. Em Admin › Assinaturas › Nota fiscal, preencher com a contabilidade e ligar.

Conferir no sandbox do Asaas, que a documentação não esclarece:

- se o `authorize` reenvia a nota que está em erro, depois de corrigida;
- se o Asaas aceita uma nota nova para a cobrança que já tem uma em erro;
- se o Código de Tributação Nacional vale na configuração da assinatura junto com o código municipal.

Testes: `tests/unit/assinatura-nota-pg.test.ts` (Asaas falso e PostgreSQL), `assinatura-nota-regras.test.ts`,
`assinatura-nota-ui.test.ts` e `sql-nota-mensalidade.test.ts`.

## Prova contra um Asaas falso

`tests/unit/assinatura-asaas-falso-pg.test.ts` sobe um servidor local que imita a API v3 do Asaas (clientes,
assinaturas, cobranças, avisos) e passa pelas rotas de verdade do Frivo, num PostgreSQL de teste, sem chave real.
Cobre Pix, boleto e cartão; aviso repetido, fora de ordem e forjado; cartão recusado e nova tentativa; atraso,
carência, somente leitura e volta ao pagar; aviso perdido corrigido pelo cron; estorno e contestação; troca de plano
no meio do mês; cancelamento pelo Frivo e pelo Asaas; cupom vencido; FUNDADOR com 60 dias e preço garantido por 12
meses; a 11ª empresa disputando a vaga; resposta do Asaas perdida e dois cliques ao mesmo tempo.

No fim, confere que nenhuma empresa tem duas assinaturas ativas no Asaas e que nenhuma cobrança se repete.

Corrigido com a prova:

- **Assinatura em dobro:** se a resposta do Asaas se perdia depois de criar a assinatura, o clique seguinte criava
  outra. Agora o Frivo procura a assinatura ativa da empresa no Asaas antes de criar e adota a que existe.
- **Cliente em dobro:** o mesmo caso com o cliente; agora o Frivo procura o cliente da empresa antes de criar.
- **Cancelamento:** não existia; entrou como descrito em Empresas.

## O que o Edione precisa fazer

O dia de ligar, passo a passo, com o teste de R$ 5,00 e a volta atrás: [dia-de-ligar.md](dia-de-ligar.md).

0. Nota fiscal da mensalidade: aplicar `prisma/sql/2027-07-13_nota_da_mensalidade.sql` (aditivo, idempotente: 3 tabelas novas).
1. Aplicar `prisma/sql/2027-07-04_assinatura_cancelamento_pela_empresa.sql` (aditivo, idempotente: 2 colunas
   novas em `assinaturas_frivo`, `cancelada_por` e `cancelamento_motivo`), antes do deploy.
   Os arquivos `2027-07-01_assinatura_frivo_asaas.sql` e `2027-07-03_assinatura_cancelamento.sql` já estão aplicados.
2. Já aplicado: `prisma/sql/2027-07-01_assinatura_frivo_asaas.sql`, no banco de produção. Ele é aditivo
   e pode rodar mais de uma vez: cria 7 tabelas novas (planos, assinaturas, faturas, avisos do Asaas, cupons, usos dos
   cupons e histórico) e grava os 2 planos iniciais. Quem rodou uma versão anterior recebe só as colunas novas
   (`ADD COLUMN IF NOT EXISTS`). Nenhum cupom entra pelo SQL.
3. Na Vercel, cadastrar:
   - `ASAAS_API_KEY` e `ASAAS_WEBHOOK_TOKEN`; e `ASAAS_AMBIENTE=producao` quando sair do sandbox;
   - para os e-mails do fim do teste saírem com o remetente do Frivo, `FRIVO_EMAIL_API_KEY` (Resend) e
     `FRIVO_EMAIL_REMETENTE`. Sem elas, o e-mail usa a configuração de e-mail da própria empresa. Sem nenhuma, o
     aviso fica só na faixa do sistema.
4. No Asaas, criar o webhook `https://<domínio do Frivo>/api/webhooks/asaas` com o mesmo token, os eventos de
   cobrança (PAYMENT_*), os de assinatura (SUBSCRIPTION_DELETED e SUBSCRIPTION_INACTIVATED) e, com a nota automática,
   os de nota fiscal (INVOICE_*).
5. Em Admin › Assinaturas:
   - isentar a Termofrio;
   - confirmar os dias de teste;
   - preencher o limite de uso da IA no teste;
   - criar o FUNDADOR (ou outros cupons) em Cupons, se for usar em produção.
6. Decidir quando as empresas que já usam o Frivo recebem um teste. Até lá, elas seguem sem assinatura e sem nenhuma
   trava.
7. Conferir no sandbox o cabeçalho do token do webhook (`asaas-access-token`) e as URLs da API. Elas vieram dos SDKs
   públicos.

## A tela da empresa: Plano e faturamento

Configurações › Plano e faturamento, só para o administrador da empresa. Quatro abas (`?aba=`):

- **Resumo do plano:**
  - cartão Plano atual com plano, recorrência, período, valor pago, valor original e o cupom com a validade. O mês pago
    antes de trocar de plano diz em qual plano foi pago; o estornado ou contestado diz "Estornado"; sem mês correndo
    (isenção tirada antes de assinar), período e valor ficam com traço. O período vai até a véspera da fatura seguinte;
  - no mesmo cartão, o uso (técnicos, usuários de escritório e Frivo IA no teste), "Mudar de plano" e, discreto,
    "Cancelar assinatura";
  - embaixo, Próxima renovação e Forma de pagamento, com "Editar";
  - no teste grátis, os dias que faltam e "Escolher plano".
- **Histórico de pagamento** (as 60 últimas faturas): cada fatura guarda o plano e o valor cheio do dia em que foi
  gerada. Em Ações: ver, baixar a nota e 2ª via.
  - A coluna Nota fiscal traz, na linha do pagamento, o número com o PDF ou "Em emissão". A mesma nota está em Ações ›
    Baixar nota. Só nota emitida e só das faturas da própria empresa. A recusa não aparece para a empresa.
  - A fatura paga sem nota gravada ainda é procurada no Asaas (`GET /invoices`): cobre a nota emitida à mão no painel
    do Asaas.
- **Dados de faturamento:** razão social, CNPJ e endereço são os de Dados da empresa, um lugar só. O e-mail que recebe a
  cobrança é próprio da assinatura (`assinaturas_frivo.email_cobranca`; vazio = o da empresa). O Asaas recebe a mudança
  antes de gravar. A mudança feita em Dados da empresa também vai para o Asaas.
- **Backup da conta:** leva a Configurações › Exportar dados.

**Cartão:** o Frivo guarda só a bandeira e os 4 últimos dígitos (`cartao_bandeira` e `cartao_final`, este com no máximo
4 caracteres no banco). O cartão novo é informado na página do Asaas, ao pagar a fatura.

SQL: `prisma/sql/2027-07-05_assinatura_plano_e_faturamento.sql`, 5 colunas novas, antes do deploy.

## Prints

Nota fiscal (`nota-dono-*`, `nota-empresa-*`) e percurso da empresa nova (`percurso-*`, relatório em
`docs/varredura/percurso-assinatura.md`): servidor de produção local com um Asaas falso e dados fictícios.

Em `prints/`, nas larguras de 390 e 1440. Os de "antes" foram tirados do master e os de "depois", do QA local com o
Asaas simulado.

Cupons, empresas e resumo (`depois-cupom*`, `depois-cupons-*`, `depois-empresa-*`). O "antes" deles são os prints
`depois-painel-*` e `depois-assinatura-sem-*`, da versão anterior deste PR:

- `cupons-resumo`, `painel-aba-empresas`, `painel-aba-planos`, `painel-aba-cupons`: o resumo (receita, em teste,
  teste acaba em 7 dias, atrasados, recebido por mês) e cada aba;
- `cupom-novo`, `cupons-lista`, `cupom-menu`, `cupom-quem-usou`: criar, a lista com usos e situação, o menu e quem
  usou;
- `cupom-vencido`, `cupom-link-previa`, `cupom-confirmar-teste`, `cupom-teste`: o cliente com o motivo da recusa, o
  link com o cupom preenchido e a prévia no cartão de cada plano, a confirmação e o teste com o cupom;
- `empresa-menu`, `empresa-prorrogar`, `empresa-trocar-plano`, `empresa-historico`: as ações do dono e o histórico;
- `empresa-garantia`, `empresa-reajustar`, `empresa-reajuste-marcado`: a garantia perto do fim, a janela do reajuste e a
  linha com o reajuste marcado.

Cancelamento (`depois-cancelar-*`, `depois-cancelada-*`):

- `cancelar-menu`, `cancelar-confirmar`: a ação no menu da empresa e a confirmação;
- `estorno-painel`: o aviso no resumo e o selo "Contestação" na linha da empresa;
- `cancelada-painel`: a linha com "Cancelada" e "uso até", fora da receita e dos assinantes;
- `cancelada-uso`, `cancelada-leitura`: a tela da empresa antes e depois do "uso até", com a faixa do topo.

Cancelamento pela empresa (`depois-empresa-*`):

- `cancelar-botao`: o botão "Cancelar assinatura" na Situação;
- `cancelar-janela`: a janela com o motivo preenchido, "Voltar" e "Cancelar assinatura" em vermelho;
- `cancelar-fundador`: no teste com o FUNDADOR, "nada é cobrado" e o aviso do preço garantido;
- `cancelada`: a tela depois de cancelar, com "Reativar assinatura";
- `reativar`: a confirmação com o valor e o próximo vencimento;
- `reativada`: a tela depois de reativar;
- `cancelada-painel`: o aviso no resumo do dono e a linha com "pela empresa" e o motivo.

Plano e faturamento em abas (`depois-plano-*`, dado fictício):

- `resumo`, `mudar`, `alterar-forma`: em dia no cartão, com cupom; os planos abertos; a janela da forma de pagamento;
- `historico`, `historico-acoes`, `fatura`: a lista, o menu Ações e a fatura aberta em "Ver";
- `dados`, `dados-editar`: os dados de faturamento e a edição;
- `backup`: o atalho para a exportação completa;
- `teste`, `em-atraso`: o Resumo no teste grátis e com a fatura vencida.

Os prints `depois-assinatura-*` e `depois-cupom-*` são da tela antes das abas.
- `tecnico-em-campo/`: o app do técnico com a assinatura em atraso, antes e depois: Meu dia, OS que não começou, OS em
  andamento e a conclusão.
