# PMOC B-2 — planejado × executado

Segunda parte do PR B aprovado (B4 e B5). O plano passa a mostrar se as manutenções foram feitas:

- **no documento**, por equipamento e por mês;
- **na lista de PMOC**;
- **no Painel de Pendências**.

Não há tela nova nem SQL (🟢).

## A regra, uma só (`lib/pmoc-cumprimento.ts`)

Cada execução que o cronograma gerou (item × equipamento × mês, com a OS dela) tem uma situação.

| Situação | Quando | Entra no percentual? |
|---|---|---|
| **Realizada** | O técnico marcou o equipamento como atendido, ou a OS foi concluída com ele dentro. Vale mesmo adiantada. | Sim, conta como feita. |
| **Atrasada** | A OS segue aberta e a data já passou. Vale a data da **agenda**, que pode ter sido mudada à mão; sem agenda, a data prevista. O dia de hoje ainda não é atraso. | Sim, conta como não feita. |
| **Não realizada** | A data passou e a OS foi cancelada ou excluída, ou foi concluída sem este equipamento. | Sim, conta como não feita. |
| **Cancelada** | A OS foi cancelada antes da data, por exemplo no cancelamento em lote do B-1. | Não. |
| **Prevista** | A data ainda não chegou. | Não. |

**Cumprido** é o número de manutenções realizadas dividido pelo número de manutenções devidas, em percentual inteiro arredondado para baixo: 99,5% aparece como 99%, nunca como 100%.

- **Devida** é a manutenção que já venceu, ou que já foi feita mesmo adiantada.
- **Pendências** são as atrasadas mais as não realizadas.
- **OS atrasadas** conta cada OS uma vez: uma OS com 3 equipamentos atrasados conta 1.
- Só entram as execuções dentro da vigência do plano. O que ficou de fora ao encurtar a vigência não é deste plano.
- A manutenção que passou sem nunca ter virado OS também não entra. É o caso do plano publicado no meio do ano: os meses anteriores à publicação nunca geraram OS, como já era a regra do cronograma.

O documento, a lista e o Painel usam essa mesma função, então os números batem entre si.

## B4 — no documento: seção "4. Planejado × executado"

A seção nova vem logo depois do cronograma, em página paisagem.

- **Resumo no topo**, por exemplo: "Até 29/11/2026: 7 de 12 manutenções devidas realizadas (58%); 3 atrasadas e 2 não realizadas."
- **Tabela por equipamento × mês**, do início do plano até o mês da emissão.
  - Cada célula traz a sigla da situação e o dia: OK, ATR, NÃO, PREV ou CANC.
  - Quando o mesmo equipamento tem duas execuções no mês, a célula mostra a pior.
  - Uma coluna **Cumprido** dá o percentual de cada equipamento.
  - Uma linha **Cumprido no mês** dá o percentual de cada mês e, no fim, o do plano.
- **Legenda** com as cores.
- **Pendências**: data prevista, equipamento, serviço, número da OS e situação.
  - Para a não realizada, o motivo aparece: "OS cancelada", "OS excluída" ou "OS concluída sem este equipamento".
  - Sem pendência, a seção diz "Nenhuma pendência: todas as manutenções que já venceram foram realizadas."
- **Plano sem OS geradas** (rascunho): a seção explica que o acompanhamento começa quando o plano for publicado.
- **Equipamento que saiu do plano** depois de ter manutenção aparece no fim, como "Equipamento retirado do plano", para o histórico ficar completo.

Planejamento das atividades e Ocorrências passam a ser as seções 5 e 6.

## B5 — na lista e no Painel, sem tela nova

- **Lista de PMOC**:
  - duas colunas novas, **Cumprido** e **OS atrasadas**, com o número de atrasadas em vermelho;
  - no celular, o cartão ganha a linha "Cumprido 58% · 2 OS atrasadas";
  - um filtro novo, **Só com OS atrasadas**;
  - para tudo caber em 1366 px sem rolar de lado, a coluna "Local" passa a vir escondida (volta em "Colunas") e "Equipamentos" vira "Equip.". O cartão do celular continua mostrando o local.
  - A conta é feita com uma leitura só para a página inteira, não uma por plano.
- **Painel de Pendências**: a linha **OS do PMOC atrasadas**, na área Operação.
  - Aparece só para quem vê PMOC e só quando há alguma.
  - Conta apenas os planos **ativos e publicados**: o rascunho e o inativo não cobram ninguém.
  - Com um plano só, o toque abre o cronograma dele. Com mais, abre a lista já filtrada.
  - Fica **fora do número do sino**, como as contas do dia, porque as OS atrasadas em geral já estão no sino.
  - É calculada só quando o Painel abre. O sino, que consulta a cada pouco, não paga essa leitura.

## Testes

- `tests/unit/pmoc-b2.test.ts` (15 testes, puros):
  - cada situação, incluindo a agenda mudada à mão e a virada do dia no fuso do Brasil;
  - o percentual: arredondamento, nada vencido, vigência;
  - as frases do resumo;
  - o modelo do documento: tabela, pior célula, retirado no fim, pendências;
  - o PDF: seção na ordem, siglas, legenda, sem pendência, sem OS;
  - a linha do Painel: destino, escopo, resposta antiga;
  - o filtro da lista e a página.
- `tests/unit/pmoc-b2-pg.test.ts` (4 testes, PostgreSQL real): um plano publicado em 12/11/2026 e o relógio em 15/03/2027.
  - A lista e o documento dizem o mesmo: 3 de 8, 37%, 2 OS atrasadas.
  - O Painel só conta quando é pedido e respeita a agenda adiantada ou empurrada à mão.
  - Inativo e rascunho não cobram; outra empresa não vê nada.
  - Plano em dia dá 100%; plano sem OS fica sem percentual.
- **Mutação:** 39 mutantes, 38 mortos. Os 2 que sobraram na primeira rodada viraram prova: o equipamento retirado vai para o fim da tabela, e o filtro liga só com "1". O vivo é equivalente: o filtro "OS aberta" da consulta do Painel só poupa leitura, e a regra pura decide o mesmo sem ele.
- **Testes antigos ajustados:**
  - a numeração das seções do documento (`pmoc-documento`, `pmoc-ocorrencias`, `pmoc-ocorrencias-pg`);
  - o campo novo do Painel (`pendencias-regras`, `pendencias-pg`, `sino-lidos`).

## Prints

Os prints usam dados fictícios do banco local.

- **Os dados:** o plano "PMOC Clínica Boa Saúde 2028", da Ventura (fictícia), foi recuado 6 meses e ganhou uma história:
  - junho a agosto feitos;
  - setembro com só 1 equipamento atendido;
  - outubro cancelado;
  - novembro esquecido.
- **Onde estão:** `docs/prints/pmoc-b2/antes` e `docs/prints/pmoc-b2/depois`.
- **O que mostram:**
  - a lista em 1366 px, 390 px e 360 px;
  - o Painel de Pendências;
  - a lista filtrada;
  - a página do documento.
