# Ficha da OS, parte 5b: o perfil pronto Administrativo e a fila OS a faturar

Direção A aprovada (proposta, seção 3.9; diagnóstico, seção 6). A parte 5 vai em três PRs:

- **5a (#644, publicada):** a etapa A conferir.
- **5b (este):** o perfil pronto Administrativo e a fila **OS a faturar** em Pendências, no sino e na lista de OS.
- **5c:** o painel único Conferir (material e valores na mesma tela, com "Conferir e faturar"), o "Conferir e enviar" renomeado e o A conferir no sino.

## A fila OS a faturar

Uma OS entra na fila quando:

- está concluída a partir de `conferencia_desde`, a data gravada pela 5a. Assim a fila não nasce cheia com as OS antigas;
- tem algo a cobrar: um item executado, material do campo a cobrar ou um adicional a cobrar (a mesma regra da conferência, `ALGO_A_COBRAR`);
- ainda não foi faturada: não tem medição viva, relatório de medição completa vivo nem medição viva no orçamento de origem (os três caminhos de `osJaFaturada`);
- está no escopo de quem vê ("ver só os próprios" vale aqui também).

Quando a conferência está ligada, a OS passa pela conferência antes de entrar na fila:

| Configuração (Configurações › Preferências) | Quem entra na fila |
|---|---|
| Conferência ligada, "Todas as concluídas com algo a cobrar", Faturar espera (padrão de fábrica) | Só as conferidas |
| Conferência ligada, "Só com destaque", Faturar espera | As que não estão esperando a conferência (a OS sem destaque não passa por ela) |
| Faturar não espera, ou conferência desligada | Todas as concluídas com algo a cobrar |

A regra pura fica em `lib/os/a-faturar.ts` e a consulta em `lib/os/a-faturar-server.ts`, que serve às três telas.

### Onde aparece

| Tela | O que muda |
|---|---|
| Pendências de hoje | Área Financeiro, item **OS a faturar**, com a quantidade e o valor somado (itens executados e adicionais a cobrar). Com uma OS só, o link abre a OS na aba Financeiro. Com mais, abre a lista filtrada |
| Sino | O mesmo item, com o valor embaixo. Fica **fora do número vermelho**: faturar é trabalho do dia, não alerta. Conferido nos prints: o número é 44 antes e depois |
| Lista de OS | Filtro rápido **OS a faturar**, com a quantidade. Só aparece com algo na fila, ou com o filtro ligado. O link é `/ordens?faturar=os&periodo=todos` |

Só vê a fila quem fatura (`financeiro.medicoes`) em empresa com o módulo Financeiro. O filtro da URL também é resolvido no servidor (`lib/listas/filtros-server.ts`), dentro do escopo da pessoa.

O "Materiais a conferir" da Operação continua como está. O A conferir no sino fica para a 5c.

## O perfil pronto Administrativo

É para quem confere e fatura a OS concluída (o auxiliar administrativo). Fica na cor ciano `#0F766E`.

| Módulo | Permissões | Por quê |
|---|---|---|
| Painel | Ver | |
| Ordens de serviço | Ver, Editar, Conferir materiais do campo | Corrigir uma linha lançada e marcar itens executados pedem "Editar". Não conclui, não cria e não exclui OS |
| Clientes, Orçamentos, Contratos, Estoque | Ver | Para conferir os valores |
| Financeiro | Ver, Medições, Contas a receber | Faturar e gerar medição pedem "Medições". Sem fluxo de caixa, folha e fiscal |
| Conversas | Ver (só no perfil criado com a empresa, como os outros perfis prontos) | |

Ele não tem Agenda. A **Emissão fiscal** (`financeiro.fiscal`) ficou de fora, e a empresa que emite a nota pelo Frivo marca com um clique.

### Onde o perfil aparece

- **Empresa nova:** nasce com 6 perfis. O Administrativo vem depois dos 5 de sempre (`lib/empresa/padroes.ts`).
- **Empresa que já existe:** em Configurações › Pessoas e acesso › Perfis de acesso › Novo, o tipo **Administrativo** carrega o modelo de permissões. Também dá para rodar o INSERT opcional (abaixo).
- **Nenhum perfil existente muda.** Na Termofrio, o perfil "Financeiro e Auxiliar Administrativo (Elano)" continua como está, sem Conferir materiais. Marcar a permissão nele, ou trocar o Elano de perfil, é decisão do Edione.

## SQL

**Rodar ANTES do merge, em produção:**

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-15_perfil_administrativo.sql
```

Faz só `ALTER TYPE "TipoPerfilAcesso" ADD VALUE IF NOT EXISTS 'ADMINISTRATIVO'`. É aditivo e idempotente.

**Opcional, NÃO roda sozinho:** `prisma/sql/2027-05-15_perfil_administrativo_empresas.sql`

- Cria o perfil Administrativo nas empresas que já existem, igual ao da empresa nova.
- Pula a empresa que já tem um perfil com esse nome ou desse tipo.
- Não põe ninguém no perfil.
- Não tem UPDATE nem DELETE.
- Mostra antes quantas empresas vão ganhar o perfil.

Fica a critério do Edione. Sem ele, cada empresa cria o perfil pela tela.

Teste: `tests/unit/sql-perfil-administrativo.test.ts`. Ele roda o enum três vezes e confere que bate com o Prisma. Também confere que o INSERT é idempotente e igual ao `perfisPadrao`.

## Mapa de funções (nada sai)

| Função | Antes | Depois |
|---|---|---|
| Itens de Pendências e do sino | Como estavam | Iguais, mais o OS a faturar |
| Número vermelho do sino | `AVISOS_DO_NUMERO` | Igual. A fila não entra |
| Filtros rápidos da lista de OS (pedido, material, conferência, orçamento) | Como estavam | Iguais, mais o faturar |
| Os 5 perfis prontos e os tipos de perfil | Como estavam | Iguais, mais o tipo Administrativo |
| Faturar, Gerar medição e o portão da conferência | 5a | Iguais |
| Links antigos (`?aba=`, `?conferencia=`) | Funcionam | Funcionam |

## Prints (demonstração local, Polar Climatização, como Marina Duarte, administradora)

No banco local de QA, para a fila ter o que mostrar:

- **OS-1223 (R$ 1.180) e OS-1222 (R$ 650):** cada uma ganhou um item de serviço executado e foi marcada como conferida.
- **OS-1220 (R$ 420):** ganhou um item, mas ficou sem conferir. Ela está em "Materiais a conferir" e, por isso, fora da fila.
- **OS-1225:** já tinha o item da 5a. Ela também entra na fila.

A fila soma 3 OS, R$ 2.210,00. O banco local também recebeu os SQL aditivos da master que faltavam nele.

| Tela | Antes | Depois |
|---|---|---|
| Pendências de hoje | `antes-pendencias-1366.png`, `antes-pendencias-390.png` | `depois-pendencias-1366.png`, `depois-pendencias-390.png` |
| Sino aberto | `antes-sino-1366.png`, `antes-sino-390.png` | `depois-sino-1366.png`, `depois-sino-390.png` |
| Lista de OS com `?faturar=os` | `antes-lista-a-faturar-1366.png`, `antes-lista-a-faturar-390.png` (o parâmetro é ignorado: todas as OS) | `depois-lista-a-faturar-1366.png`, `depois-lista-a-faturar-390.png` |
| Perfis de acesso | `antes-perfis-1366.png`, `antes-perfis-390.png` | `depois-perfis-1366.png`, `depois-perfis-390.png` |
| Novo perfil, campo Tipo | `antes-perfil-tipo-1366.png`, `antes-perfil-tipo-390.png` (Financeiro: não há Administrativo) | `depois-perfil-tipo-1366.png`, `depois-perfil-tipo-390.png` |
| Novo perfil, permissões | `antes-perfil-permissoes-1366.png`, `antes-perfil-permissoes-390.png` | `depois-perfil-permissoes-1366.png`, `depois-perfil-permissoes-390.png` |

## Vocabulário

"OS a faturar" entrou em `docs/vocabulario.md`.

## Testes

- `tests/unit/os-a-faturar.test.ts`:
  - o modo da fila por configuração;
  - o resumo (soma em centavos, o id com uma OS só);
  - o item de Pendências e o escopo;
  - a fila fora do número;
  - o preset e o perfil da empresa nova.
- `tests/unit/os-a-faturar-pg.test.ts` (PostgreSQL real):
  - quem entra e quem fica de fora: antes de `conferencia_desde`, sem nada a cobrar, a conferir, já com medição, com medição completa, com medição pelo orçamento, outra empresa e fora do escopo;
  - os três modos de configuração;
  - o sino e Pendências;
  - o filtro `?faturar=os` e o filtro rápido da lista.
- `tests/unit/sql-perfil-administrativo.test.ts`: os dois SQL no PostgreSQL real.
- Testes que já existiam, atualizados para 6 perfis e o item novo:
  - `pronto-janeiro-2`, `pronto-janeiro-2-pg`;
  - `pendencias-regras`, `sino-lidos`;
  - `os-lista-desempenho-pg`.
