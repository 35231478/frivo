# Auditoria de padrão Field, lote 8: garantia e retorno

O caminho da garantia de ponta a ponta, no computador, com a gestora de teste do banco local. Os cliques contam a
partir da tela onde o passo começa. Digitar não conta como clique.

## O que o Field tem

Nos prints do Field, a garantia só aparece no **equipamento**: Início e Fim da garantia, na ficha e como colunas da
lista. Não há OS de garantia, prazo de garantia do serviço, aviso na abertura nem retrabalho no desempenho. A
documentação pública do Field também não descreve esse caminho. Por isso cada passo abaixo é do Frivo e fica marcado
como "melhor" quando o Field não tem.

## Cliques

| Passo | Field | Frivo antes | Frivo agora | O que mudou |
|---|---|---|---|---|
| Serviço com garantia | Só a do equipamento, no cadastro | Garantia do serviço só como texto no orçamento ("90 dias") | 0 | Prazo da garantia do serviço em dias (Configurações › Ordens de serviço, padrão 90), contado do dia da conclusão |
| Defeito volta **dentro** do prazo | Abrir OS comum e lembrar de não cobrar | Abrir OS comum; nada avisava; Faturar cobrava | 1 a mais que uma OS comum | Ao escolher o local ou o equipamento, a Nova OS mostra o serviço anterior, o técnico e as peças. "Abrir como garantia, sem cobrar" (1) e, se quiser, "Usar o técnico do serviço" (1) |
| Defeito volta **fora** do prazo | Sem aviso | Sem aviso | 0 | A Nova OS diz "Garantia do serviço da OS 1200 venceu em 10/12/2026. A OS é cobrada." "Abrir como garantia" não aparece. Com a permissão: "Abrir como garantia por cortesia" e o motivo (1 clique + o motivo) |
| OS que chegou sem marcar (portal, app, telefone) | — | — | 1 | No topo da OS: "Serviço anterior em garantia" e "Marcar como garantia" |
| O escritório abre a OS | Abrir o equipamento para ver a garantia | Só nas atividades, e só para equipamento de obra | 0 | Selo ao lado do número: "Em garantia", "Serviço anterior em garantia" ou "Equipamento em garantia". Embaixo: a OS original, o técnico, o equipamento e as peças |
| Sem cobrar | — | — | 0 | A OS de garantia sai da fila "A faturar" e do "Faturar o mês"; Faturar recusa com "OS de garantia não gera cobrança." A aba Cobrança diz o mesmo |
| Custo da garantia | — | Sem custo na OS | 0 | No topo da OS de garantia, para quem vê custo: peças que saíram do estoque, pelo custo de compra, mais as despesas de campo aprovadas |
| Reclamação do cliente pelo portal | — | Entrava ligada só ao equipamento | 0 | Vai ligada à OS do último serviço quando ele está em garantia ou venceu há até 30 dias, com a garantia escrita no evento |
| Retrabalho no desempenho | — | Só com tipos de OS marcados como corretiva | 0 | A OS de garantia entra em Desempenho › A revisar como retorno de quem fez o serviço original, mesmo sem tipo marcado |
| Garantia do fabricante da peça | — | Só como texto no orçamento | 1 campo | "Garantia do fabricante (meses)" no produto. Na volta do defeito, a peça usada aparece com a data no topo da OS e na Nova OS |
| Garantia do fabricante do equipamento | Início e Fim no cadastro | Início e Fim no cadastro | 0 | O fim da garantia do equipamento da OS aparece no topo da OS e na Nova OS |

## Regras

- **Prazo do serviço:** conta do dia da conclusão da OS em Brasília. O último dia vale inteiro. A OS aberta dentro do
  prazo continua "em garantia" depois que o prazo passa.
- **Qual é o serviço anterior:** o último concluído no mesmo equipamento (o da OS ou um atendido numa atividade
  concluída). Sem equipamento escolhido, o último no mesmo local, com a marca "No mesmo local".
- **Marcar como garantia:** só com o serviço anterior ainda em garantia na abertura da OS, sem fatura e com a OS não
  cancelada. "Cobrar normalmente" desfaz. As duas ações ficam no Histórico. Pedem "Ordens › Editar".
- **Garantia por cortesia (fora do prazo):** com o motivo escrito (5 caracteres ou mais) e a permissão "Ordens ›
  Dar garantia fora do prazo", que o Administrador e o Supervisor têm por padrão. Vale na Nova OS ("Abrir como
  garantia por cortesia") e no topo da OS ("Garantia por cortesia"). O motivo fica na OS e no Histórico.
- **OS de contrato:** a OS de garantia não entra na medição por serviço (itens, adicionais e material "Junto na fatura
  do mês"); a mensalidade não muda. "Gerar medição" recusa com "OS de garantia não gera cobrança."
- **Custo:** mão de obra não entra, porque o Frivo não tem custo por hora do técnico. A ⓘ do custo diz isso.
- **Desempenho:** o retorno nasce "A revisar" e só pesa depois que alguém decide "Conta". A reclamação do cliente
  ligada à OS original não conta como "o técnico registrou o problema" e não livra o técnico do retorno. Desmarcar a
  garantia não apaga o item; quem revisa decide.
- **Multiempresa:** tudo filtra pela empresa da sessão. Equipamento, local ou OS de outra empresa não acha nada.

## Banco (SQL aditivo, aplicar antes de publicar)

`prisma/sql/2027-07-03_garantia_retorno.sql`, só cria e pode rodar mais de uma vez:

- `configuracoes.garantia_servico_dias` (inteiro, padrão 90);
- `ordens_servico.em_garantia` (padrão falso) e `ordens_servico.garantia_de_os_id` (OS original; apagar a original
  deixa vazio), com índice;
- `produtos.garantia_fabricante_meses` (inteiro, vazio = sem garantia).

`prisma/sql/2027-07-04_garantia_cortesia.sql`, só cria e pode rodar mais de uma vez:

- `ordens_servico.garantia_cortesia_motivo` (texto, vazio = garantia no prazo);
- a permissão `ordens.garantiaCortesia` ligada nos perfis Administrador e Supervisor já gravados que não a têm.

## Decididos pelo Edione

| Assunto | Decisão | Como ficou |
|---|---|---|
| OS de garantia de contrato | Não entra na medição por serviço; a mensalidade não muda | Varredura do contrato, "Faturar o mês" e "Gerar medição" pulam a OS de garantia |
| Mão de obra no custo | Fica fora, dito na ⓘ | ⓘ: "A mão de obra não entra: o técnico não tem custo por hora no cadastro." |
| Garantia por cortesia fora do prazo | Sim, com motivo e permissão própria | Permissão "Dar garantia fora do prazo" (Administrador e Supervisor) |
| "Cobrar normalmente" na 390 | No fim do quadro | No celular, a ação vai para a última linha do quadro |

## Para decidir

| Achado | Onde | Por que não mudei |
|---|---|---|
| Comissão do técnico na OS de garantia | Comissões | Aguarda o Edione. A revisão da comissão (COM-2) continua pelos tipos de OS corretiva |
| "OS de garantia" no app do técnico | App do técnico | Os arquivos da execução são da sessão do app. Achado enviado a ela |
| Garantia do serviço no e-mail e no relatório do cliente | Relatório e e-mails | O modelo de relatório "Garantia" está marcado como não implementado; pede definição do texto |

## Prints

Em `docs/os-field/prints/auditoria/`, todos com dados fictícios do banco local:

- `h1-nova-os-garantia-1440.png` e `h1-nova-os-garantia-390.png`: o aviso na Nova OS, dentro do prazo;
- `h2-nova-os-fora-do-prazo-1440.png`: fora do prazo, a OS é cobrada (prazo local de 40 dias só para o print);
- `h3-os-em-garantia-1440.png` e `h3-os-em-garantia-390.png`: a OS de garantia aberta, com o selo, a original, o
  técnico, a peça e o custo;
- `h4-servico-anterior-em-garantia-1440.png`: a OS que chegou sem marcar, com "Marcar como garantia";
- `h5-nova-os-cortesia-1440.png`: fora do prazo, "Abrir como garantia por cortesia" com o motivo;
- `h6-os-cortesia-1440.png` e `h6-os-cortesia-390.png`: a OS de garantia por cortesia, com o motivo e "Cobrar
  normalmente" no fim do quadro na 390. Os prints h5 e h6 usam o prazo local de 40 dias.
