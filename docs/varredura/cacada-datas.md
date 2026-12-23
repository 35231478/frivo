# Caçada de defeitos: horário e data (22/12/2026)

O alvo é o que muda conforme a hora: noite de Brasília (depois das 21h o servidor, em UTC, já está no dia seguinte),
virada do mês e do ano, dias 29 a 31 em mês curto, feriado, fim de semana e aparelho em outro fuso (Manaus, UTC−4;
Rio Branco, UTC−5). Tudo rodou em base local, com dados fictícios.

- `tests/unit/virada-do-ano.test.ts`: as regras em quatro fusos (UTC, São Paulo, Manaus, Rio Branco). No código anterior, 11 dos 14 casos falhavam.
- `tests/unit/virada-do-ano-pg.test.ts`: as rotas de verdade com PostgreSQL e o relógio de 31/12 às 23h50 até 02/01.
- `tests/robo/rotinas.mjs`: ganhou 31/12 às 23h50, 1º/01 às 00h10 e 02/01 (sábado), e as seis rotinas do `vercel.json` que faltavam.

## Corrigidos

### DT-01. Visita das 21:00 aparecia no dia seguinte, à meia-noite
- **Reproduzir:** marcar uma visita para 31/12/2026 às 21:00. O cartão da OS mostrava "01/01/2027 às 00:00", o aviso do celular saía no dia errado e sem hora, e o prazo sugerido contava a partir de 01/01.
- **Causa:** 21:00 em Brasília é a meia-noite UTC, o mesmo valor com que o sistema grava um dia sem hora.
- **Correção:** o instante das 21:00 é gravado com 1 milésimo de segundo a mais (`instanteBR`). As telas e o relatório da OS leem a visita antiga, já gravada, no dia e na hora certos (`formatarInstante`).
- **Limite:** em visita antiga das 21:00 ainda não refeita, o aviso de reagendamento no celular segue saindo só com o dia. Reagendar a visita resolve.

### DT-02. Pedido de compra recorrente do dia 31 virava dia 28 para sempre
- **Reproduzir:** pedido mensal com a próxima data em 31/01. Depois de fevereiro ele passava a sair todo dia 28.
- **Correção:** a regra guarda o dia escolhido (`dia_base`). Sai em 28/02 e volta a 31/03. A prévia do formulário segue a mesma conta.
- **SQL:** `prisma/sql/2027-07-03_compras_recorrentes_dia_base.sql`, aditivo. Precisa estar aplicado antes da publicação.
- **Limite:** a regra que já tinha caído no dia 28 continua no 28, porque o dia de origem não estava gravado. Basta corrigir a próxima data.

### DT-03. Fechamento de comissões à noite vencia no dia seguinte
- **Reproduzir:** fechar em 31/12 às 23h50 uma competência atrasada. A conta a pagar vencia em 01/01/2027.
- **Correção:** o vencimento usa o dia de Brasília.

### DT-04. Obras sugeria a data de amanhã depois das 21h
- **Onde:** Financeiro da obra e liberação da retenção nas medições.
- **Correção:** a data sugerida é a de Brasília.

### DT-05. Arquivos do ZIP com 3 horas a mais
- **Reproduzir:** baixar o pacote do contador ou de documentos em 31/12 às 23h50. Os arquivos saíam com data de 01/01/2027 às 02h50.
- **Correção:** a data e a hora dentro do ZIP são as de Brasília.

### DT-06. Hora do aparelho no lugar da hora de Brasília
- **Onde:** "Rascunho salvo em…" da nota, "Relato das…" e o aviso de outro aparelho no app do técnico, e o filtro por data dos formulários.
- **Correção:** tudo no horário de Brasília, igual ao resto do sistema.

### DT-07. Visita de hoje sumia de "Próxima manutenção"
- **Reproduzir:** visita de hoje sem horário marcado. Depois do meio-dia, a página do QR e o relatório mensal do contrato pulavam para a visita seguinte.
- **Correção:** a visita agendada para hoje conta até o fim do dia.

### DT-08. Conta do contrato e das recorrências dependia do fuso da máquina
- **Situação:** no servidor de produção (UTC) o resultado já era certo. Em máquina no fuso do Brasil, o contrato que começa em 01/01 era lido como 31/12, e os testes locais divergiam do CI.
- **Correção:** a conta é toda em dia civil, igual em qualquer fuso.

### DT-09. Ano do rodapé e ano máximo do veículo
- **Correção:** viram o ano à meia-noite de Brasília, e não às 21h de 31/12.

### DT-10. Visita em curso saía do dia à meia-noite
- **Regra:** a visita de quem chegou às 23h58 continua no dia de hoje até concluir ou pausar (`lib/os/em-curso-server.ts`).
- **Reproduzir:** chegar às 23h58 e abrir às 00h02.
  - **Escritório:** a visita em andamento sumia de Equipe hoje, da Operação do dia, da Linha do tempo e do Mapa. Na Agenda ficava só no dia anterior, e na visão Semana sumia de sábado para domingo.
  - **App, caminho normal:** o "Cheguei" já inicia a visita, e ela continuava no Meu dia, mas em "Parado", como se estivesse esquecida.
  - **App, chegada sem início:** a visita sumia do Meu dia, da Agenda do app e da leitura do QR, e a OS pedia outro "Cheguei".
  - **App, "Cheguei" ainda na fila sem sinal:** a lista do novo dia chegava antes do toque, e a visita sumia até a fila subir.
- **Correção:** a visita segue em destaque no app. No escritório ela aparece em hoje com "desde 31/12" no lugar da hora, além do dia dela, e o total do mês conta uma vez.
- **Pausada:** continua no app, em "Parado", para retomar. No escritório fica no dia dela e volta para hoje ao retomar.
- **Não vem junto:** concluída, cancelada, não concluída, sem chegada e reagendada depois da chegada.
- **Testes:** `virada-visita-em-curso-pg.test.ts` (virada do dia, da semana, do mês e do ano) e `virada-visita-no-aparelho.test.ts`.

### DT-11. Parcelas da nota de compra perdiam o dia 31
- **Reproduzir:** nota com parcelas em 31/01 e 28/02, aumentar para 4. As novas caíam em 28/03 e 28/04.
- **Correção:** as mensais voltam ao dia de origem: 31/03 e 30/04.

### DT-12. Renovação do contrato que termina em 28/02
- **Reproduzir:** renovar por 12 meses um contrato que termina em 28/02/2027. O fim sugerido era 28/02/2028, e 29/02 ficava fora da vigência.
- **Correção:** a vigência que termina no último dia do mês continua no último dia. O número de cobranças não muda.

### DT-13. Visita em andamento virava "1 dia de atraso" à meia-noite
- **Reproduzir:** visita das 23:00 iniciada às 23:50. Às 00:02 ela contava como atrasada no painel, no sino, nas pendências, na lista de OS e na de Atividades, na planilha, na Agenda e nos relatórios.
- **Decisão (23/12/2026):** atrasada é a visita que não começou e passou do dia. A regra única fica em `lib/os/comecou.ts` e vale também para o PMOC e o relatório de manutenções do contrato.
- **Começou:** em andamento, pausada, ou com o "Cheguei" de ontem ou de hoje. A chegada mais antiga sem início volta a contar.
- **Prazo próprio da OS vencido:** continua como atraso, porque é compromisso, não horário de visita.
- **Desempenho:** não mudou. A atividade concluída depois do dia continua fora do prazo na nota do colaborador.

### Robô das rotinas que aprovava sem conferir
- **Situação:** a coluna da planilha de contas a receber passou de "Status" para "Situação", e a conferência de dias vencidos deixou de olhar qualquer linha. A tela `/agenda`, que não existe, respondia 404 e contava como certa.
- **Correção:** o robô lê a coluna "Situação", acusa a falta dela, acusa a conta vencida que ainda aparece em aberto e só aceita tela que abre.
- **Produto:** estava certo. A conta que vence em 24/12 mostra 7 dias às 23h50 e 8 dias às 00h10.

## Ensaio da virada (servidor de produção local, relógio simulado)

Resultado em `docs/varredura/robo/rotinas.md`: 360 verificações com os instantes de fevereiro, nenhum achado. À base de demonstração foram somados um
contrato sem data de fim, um com faturamento automático no dia 1º, um pedido recorrente do dia 31 e uma conta que vence em 31/12.

| Instante (Brasília) | Contas vencidas | Fatura de janeiro do contrato | Pedido recorrente do dia 31 |
|---|---|---|---|
| 31/12 às 23h50 | 2 | não sai | sai 1 |
| 1º/01 às 00h10 | 3 | sai 1 | não repete |
| 1º/01 às 08h30 | 3 | não repete | não repete |
| 02/01 às 08h30 | 3 | não repete | não repete |

## Ensaio de fevereiro: o primeiro dia de uma empresa nova (02/02/2027)
Servidor e PostgreSQL com o mesmo relógio, em nove instantes: 02/02 às 00:10, 08:00, 14:00, 21:30 e 23:55, 03/02 às 00:10, 28/02 às 23:50 e 01/03 às 00:10 e 08:30. Em cada um, as 16 rotinas duas vezes e 14 telas do escritório.
- **Cadastro:** empresa, administrador, cliente, técnico, quatro contratos (dias 28, 29, 30 e 31) e contas criadas às 00:10 ficam em 02/02.
- **Dia de campo:** o Meu dia mostra as três visitas de hoje. Às 21:30 a de 03/02 ainda não aparece, e a conta que vence em 02/02 consta como "Vence hoje".
- **Virada:** a visita iniciada às 23:55 segue no app, no painel, na Linha do tempo e na Agenda às 00:10, e sai do app ao concluir.
- **Vencimentos:** os quatro contratos vencem em 28/02 e voltam para 28, 29, 30 e 31/03. O aluguel do dia 31 segue 31/01, 28/02, 31/03, 30/04 e 31/05.
- **Faturar o mês no dia 1º:** fevereiro é faturado uma vez só. A conta que venceria em 28/02 passa a vencer em 01/03, o dia da fatura, pela regra que não deixa a fatura nascer vencida.
- **Não conferido:** a consulta de notas na prefeitura, porque a rede fica bloqueada no ensaio.

## Conferidos, sem defeito
- Conta que vence em 31/12 só fica atrasada depois da meia-noite de Brasília.
- "Este mês" é dezembro até a meia-noite e janeiro depois.
- Contrato com vencimento no dia 31: 28/02, 29/02 em 2028, 30/04 e volta ao 31.
- 1º/01/2027 (feriado, sexta): adiantar leva a 31/12/2026, e postergar leva a 04/01/2027.
- Contas a pagar e a receber recorrentes, inclusive a semanal que atravessa o ano.
- As rotinas do `vercel.json` rodam entre 6h e 10h de Brasília, longe da virada do dia.

## Decisões em aberto
- **Empresa em outro fuso.** O sistema inteiro usa o horário de Brasília. Em Manaus ou Rio Branco, o horário digitado volta igual em qualquer aparelho. O que o sistema carimba (chegada, início, fim, atraso) aparece 1 hora adiantado em Manaus e 2 em Rio Branco. Fuso por empresa é funcionalidade nova, com coluna própria e revisão das telas e das rotinas.
- **Feriado.** Contratos e licitações consideram os feriados nacionais. Contas recorrentes consideram só o fim de semana (decisão FX-25). Feriado estadual e municipal não existe no sistema.
- **"5º dia útil" conta feriado.** O fechamento de comissões e o reembolso junto do salário contam de segunda a sexta, como a tela informa. O 1º dia útil de janeiro sai em 01/01/2027. Descontar o feriado levaria novembro de 2026 de 06/11 para 09/11, depois do prazo legal do salário (que conta o sábado). Por isso não foi alterado.
- **Carnaval e Corpus Christi.** Não são feriado nacional, mas os bancos fecham. Um vencimento em 08 ou 09/02/2027 não é adiantado nem postergado.
- **Boleto.** `lib/bancos/itau.ts` usa o dia UTC quando a cobrança não tem vencimento. Não foi alterado: é código de emissão de boleto.
