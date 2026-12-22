# Caçada de defeitos: Cobrança (22/12/2026)

Varredura da régua de cobrança (e-mail e WhatsApp), da Análise de inadimplentes e dos alertas do sino e de Pendências.
Foram testados o duplo clique, a permissão (o perfil Contador e o Gerente sem Financeiro), a troca de vencimento, o
boleto pago sem baixa, o fuso e a largura de 390.

Tudo rodou na base de QA (`frivo_qa`), com dados fictícios: as contas `CR-QA-K*` do cliente de demonstração "Casa &
Estilo Móveis". Os prints estão em `docs/varredura/prints/cacada-cobranca/`. "Antes" é o master; "depois" é este ramo.
Os dois estão em 1440 e 390.

## Corrigidos

### K-1. Enviar lembrete: o duplo clique registrava a cobrança duas vezes
- **Reproduzir:**
  1. Abra Inadimplentes › ⋮ do cliente › Enviar lembrete.
  2. Dê dois cliques rápidos em "WhatsApp" (ou "E-mail").
  3. Saem dois POSTs: abrem duas janelas do WhatsApp e cada conta ganha duas linhas "Cobrança enviada" no histórico.
- **Correção:** uma trava (`useRef`) no envio, com os dois botões apagados enquanto envia. O erro destrava.
- **Teste:** `inadimplentes-trabalho-ui` › "caçada K-1…". Falha sem a correção.
- **Prints:** `antes|depois-lembrete-duplo-clique-historico-{1440,390}.png`. Antes: 8 linhas para 4 contas. Depois: 4.

### K-2. "Boletos pagos hoje": o número não batia com a lista que o alerta abre
- **Reproduzir:**
  1. Tenha um boleto pago hoje, um pago ontem e um pago hoje cuja conta foi excluída.
  2. O sino mostra "Boletos pagos hoje 2": a contagem pega a conta excluída e não tem limite de data.
  3. Clique no alerta. Abre Contas a receber › Recebidos de todo o período (49 contas na QA), sem filtro de boleto nem de dia.
- **Correção:**
  - A contagem e o link usam a mesma lista: recebidas hoje (dia de Brasília), pelo boleto pago no banco, sem as excluídas.
  - O link é `hrefBoletosPagosHoje` (`lib/financeiro/boleto-problema.ts`).
  - O filtro "Boleto" de Contas a receber ganhou a opção "Pago no banco".
- **Teste:** `alertas-c5-pg` › "caçada da cobrança K-2…". Confere que o número do sino é a lista do link. Falha sem a correção (4 em vez de 1).
- **Prints:** `antes|depois-sino-boletos-pagos-{1440,390}.png` (2 → 1) e `antes|depois-sino-boletos-pagos-lista-{1440,390}.png` (49 contas → a conta paga hoje).

### K-3. A régua cobrava o boleto que o banco já deu por pago
- **Reproduzir:**
  1. Tenha uma conta em aberto cujo boleto o banco deu por pago, sem a baixa ter entrado.
  2. Na tela é "Boleto com problema · Pago no banco e a conta não baixou".
  3. Em Configurações › Régua de cobrança › Lembretes de hoje, a conta aparece (`CR-QA-K3`, D0), e a rotina manda o lembrete ao cliente que já pagou.
- **Correção:** a régua deixa de fora as contas com `boletoStatus = PAGO`. Quem tem boleto nulo continua na régua.
- **Teste:** `regua-cobranca-pg` (a conta `crBP` fica fora da prévia e da rotina).
- **Prints:** `antes|depois-regua-previa-{1440,390}.png`. Antes há `CR-QA-K3`; depois, não.

### K-4. Pendências: "Receita de serviço sem NFS-e" levava o Contador a "Sem permissão"
- **Reproduzir:**
  1. Entre com o perfil Contador (Fiscal, sem Medições) e abra Pendências.
  2. Aparece "Receita de serviço sem NFS-e".
  3. Clique: o alerta abre a fatura (ou a lista de faturas), que pede Medições, e a tela é "Sem permissão para esta área".
- **Correção:** o alerta pede Fiscal e Medições.
- **Teste:** `alertas-c5-pg` › "permissão…". Só Fiscal: 0; com Medições: 1.
- **Prints:** `antes-contador-pendencias-{1440,390}.png`, `antes-contador-pendencias-destino-{1440,390}.png` (Sem permissão) e `depois-contador-pendencias-{1440,390}.png` (sem o item).

### K-5. A prévia da régua dizia "amanhã cedo"
- **Reproduzir:** em Configurações › Régua de cobrança, "Lembretes de hoje" explicava "O que a rotina de amanhã cedo mandaria…". A lista, porém, é a de hoje, e a rotina roda às 9h31.
- **Correção:** "O que a rotina de hoje manda (ou mandou, se já rodou às 9h30)…".
- **Teste:** só texto. O comportamento da prévia já tem testes em `regua-cobranca-pg`.
- **Prints:** o cabeçalho de `antes|depois-regua-previa-{1440,390}.png`.

### K-6. Vencimento alterado: a régua não mandava o lembrete da data nova
- **Reproduzir:**
  1. Uma conta vencia em 15/12 e recebeu o D-3 em 12/12.
  2. Prorrogue o vencimento para 25/12 (pedido do cliente, segunda via do boleto).
  3. Em 22/12 (D-3 da data nova) a prévia não lista a conta, e a rotina não manda: a etapa -3 constava como enviada. O D0 de 25/12 saía, mas o aviso antes do vencimento se perdia.
- **Correção:**
  - A chave do lembrete leva o vencimento (`cr:<id>:<canal>:<etapa>:<AAAA-MM-DD>`), e só contam as etapas do vencimento atual.
  - A chave antiga, sem a data, conta como do vencimento atual. Assim nada é reenviado depois do deploy.
  - Não muda o banco: a coluna `chave` já é texto único.
- **Teste:** `regua-cobranca-ui` (a chave e `lembreteDoVencimento`) e `regua-cobranca-pg` › "caçada K-6…" (sai o D-3 da data nova; rodar de novo não repete).
- **Prints:** `antes|depois-regua-previa-{1440,390}.png`. Antes não há `CR-QA-K6`; depois há.

### K-7. O lembrete automático da régua deixava a parcela "Em andamento" para sempre
- **Reproduzir:**
  1. Uma conta da régua recebe o lembrete automático D0 no dia do vencimento e não é paga.
  2. Em Inadimplentes ela não aparece em Atrasadas: fica em "Em andamento · Cobrada em <vencimento>", sem ninguém ter cobrado.
  3. Com a régua ligada, toda parcela vencida ia para Em andamento, e a aba Atrasadas esvaziava.
- **Correção:** só a cobrança feita por alguém (evento com usuário) põe a parcela "Em andamento". O lembrete da rotina continua no histórico.
- **Teste:** `inadimplentes-trabalho-pg` (a `cr4` com o lembrete automático continua em Atrasadas). Falha sem a correção.
- **Prints:** `antes|depois-inadimplentes-atrasadas-{1440,390}.png` e `antes|depois-inadimplentes-andamento-{1440,390}.png` (`CR-QA-K7`).

### K-8. Inadimplentes: a linha "Total" era só da aba aberta
- **Reproduzir:**
  1. Abra Inadimplentes sem filtro.
  2. O cartão "Total vencido" soma as duas abas (R$ 7.180,00 na QA), e a linha "Total · 2 clientes" da tabela soma só as Atrasadas.
  3. Os dois parecem o mesmo número e não batem.
- **Correção:** a linha diz "Total das atrasadas" ou "Total em andamento". Com filtro, continua "Total do filtro".
- **Teste:** `inadimplentes-trabalho-ui` › "caçada K-8…".
- **Prints:** `antes|depois-inadimplentes-total-{1440,390}.png`.

### K-9. Marcar como perda pelos Inadimplentes: "Já recebido R$ 0,00" na conta recebida em parte
- **Reproduzir:**
  1. Tenha uma conta de R$ 1.000,00 com R$ 400,00 recebidos.
  2. Vá a Inadimplentes › ⋮ da parcela › Marcar como perda.
  3. O modal mostra "Vira perda R$ 600,00 · Já recebido (continua) R$ 0,00". Pela tela de Contas a receber, o mesmo modal mostra R$ 400,00.
- **Correção:** a parcela da análise leva o valor e o recebido da conta para o modal.
- **Teste:** `inadimplentes-trabalho-ui` › "caçada K-9…".
- **Prints:** `antes|depois-perda-recebida-em-parte-{1440,390}.png`.

### K-10. Lembrete preso em "ENVIANDO" nunca mais saía
- **Reproduzir:** a rotina reserva a etapa (ENVIANDO) e depois manda. Se a função cai no meio (prazo estourado, deploy), a linha fica ENVIANDO. A reserva só retomava ERRO e SEM_DESTINATARIO, então aquela etapa daquela parcela nunca mais saía.
- **Correção:** o ENVIANDO com mais de 1 h é retomado. O recente não é, porque outra rotina pode estar mandando.
- **Teste:** `regua-cobranca-pg` › "caçada K-10…".
- **Prints:** sem tela (é a rotina).

## Registrado, sem correção

- **Só WhatsApp ligado não manda nada.** A rotina só olha as empresas com a régua (e-mail) ligada.
  - É coerente com o botão "Mandar os lembretes **também** por WhatsApp" e com o aviso "A régua está desligada: nada sai até ligar e salvar", que aparece na prévia.
  - Se a empresa quiser só WhatsApp, isso vira D-xx: separar o "ligar a régua" do canal e-mail. Recomendação: esperar alguém pedir.
- **Os cartões de Contas a receber não seguem o filtro "Boleto" nem "Recebimento".** Por exemplo, "Recebidos 49 contas" com a lista em 1.
  - É o desenho atual (os cartões são do período). O "Total do filtro" no rodapé bate.
  - Não mexi.
- **Celular, Inadimplentes:** o ⋮ do último cliente pode ficar atrás da barra de navegação de baixo até rolar a tela. Rolando, ele abre normalmente.

### Fatura do cartão (Cobrança C6/C7)
- **D-xx: o saldo inicial do cartão não entra em nenhuma fatura.**
  - `faturasDaConta` (`lib/financeiro/fatura-cartao-server.ts`) monta as faturas só com os movimentos, e ignora `saldoInicial`/`saldoInicialEm`.
  - Um cartão cadastrado com R$ 1.500,00 já devidos aparece com saldo −1.500,00 em "Saldo em contas", mas nenhuma fatura cobra esse valor. Depois de "Pagar fatura", o cartão continua devendo.
  - Recomendação (como o Conta Azul, que pede a fatura em aberto no cadastro do cartão): o saldo inicial entra na fatura que vence logo depois de `saldoInicialEm`, numa linha "Saldo anterior". É regra nova, então só registro.
- **Leve: "Pagar fatura" em duas abas ao mesmo tempo grava dois pagamentos.**
  - O servidor confere o valor da fatura, mas não trava a fatura. O excedente vira crédito no cartão e abate a próxima fatura: não se perde dinheiro, mas a conta corrente sai duas vezes.
  - Recomendação: conferir de novo, dentro da transação, se a fatura ainda tem saldo.
- **Sem defeito:** o duplo clique em "Registrar pagamento" grava uma vez só. Conferido na QA com o cartão fictício `qa-cartao`: 1 POST. O `setSalvando(true)` roda antes do `await`, e o React 19 renderiza o clique na hora.

## Sem defeito (conferido)

- O total de Inadimplentes (R$ 7.180,00 na QA) bate com a soma das contas vencidas em aberto no banco.
- O Contador recebe 403 em todas as gravações de cobrança (lembrete, régua, clientes fora da régua).
- O Gerente salva a régua: é de propósito (Configurações › gerenciar, a mesma regra de "Configurar cobranças").
- Na prévia, a etapa perdida (D-3 de quem vence em 2 dias) continua saindo dentro da janela, como manda a régua.
