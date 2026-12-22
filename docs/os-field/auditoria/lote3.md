# Auditoria de padrão Field, lote 3 (22/12/2026)

Critérios: o mesmo desenho do Field e o **aproveitamento da tela**: topo enxuto, primeira linha de dado visível sem
rolar em 1440 e nada de cartão vazio. A largura geral (1606) e a tela cheia estão com a sessão de paridade financeira
com o Conta Azul, por isso ficaram fora deste lote. Os prints do Field não estão no repositório: a comparação usa a
descrição deles anotada em `auditoria-padrao-field.md` (#1276).

Legenda: **igual** ao Field; **diferente** (corrigido aqui, ou com o motivo de ficar); **melhor**, quando o Frivo tem a
mais e isso foi mantido.

## Resultado por tela

| Tela | Igual | Diferente | Melhor que o Field | Situação |
|---|---|---|---|---|
| Produtos (Configurações › Operação) | Busca, colunas, Novo | O topo tinha duas linhas, com os filtros Categoria e "Disponível para" e as duas planilhas soltos. A linha tinha Editar e Inativar. O rodapé era o antigo | Planilha de ida e volta (baixar, editar, subir) | **Corrigido**: topo numa linha; filtros no painel Filtros; planilhas no Mais ações; linha só com o Editar; Inativar no rodapé do produto aberto; rodapé do Field |
| Serviços | Busca, colunas, Novo | Igual a Produtos | Materiais padrão por serviço; dados da NFS-e | **Corrigido** como Produtos; Inativar no rodapé do editor |
| Tipos de OS | Abas Ativos/Inativos/Todos, busca | Cabeçalho de página com voltar e cartão em volta; Inativar na linha | Prazo padrão, "pede orçamento", abas do app | **Corrigido**: topo numa linha; Inativar no rodapé do editor |
| Tipos de equipamento | Busca, colunas | Cabeçalho de página e cartão; o topo quebrava em duas linhas | Ícone por tipo, checklist por tipo | **Corrigido** o topo (busca mais estreita na gaveta). O Inativar fica na linha: o editor é próprio, sem o rodapé comum |
| Cliente aberto | Abas, Dados do cliente, localização | O cartão "Contatos (0)" aparece vazio ao lado dos dados | Portal, Comunicação | **Para a sessão Portal**: sem contatos, deixar só o "Novo contato" numa linha (o cliente é dela) |
| Equipamento aberto | Cabeçalho com foto, ações, abas, Dados do equipamento | - | Próxima manutenção, garantia, unidade externa (climatização) | Igual; nada a corrigir |
| Nova OS | Formulário numa coluna, cliente primeiro | - | Prazo para concluir, veículo puxado da equipe | Igual no essencial; os campos começam no alto |
| OS aberta | Abas, Resumo, Dados do cliente, atividades ao lado | - | Cobrança, Movimentações com estoque | Igual (lotes 1 e 2) |
| Atividades | Topo numa linha, coluna Editar, rodapé com 25 | - | "Ver hoje" | Igual |
| Colaborador aberto | Abas, dados pessoais à vista | No painel, as 7 abas quebram em duas linhas | Admissão, Folha, Acesso ao app | **Proposital**: "Leva J" decidiu que as abas quebram linha como na ficha do cliente, sem rolagem lateral |
| Veículo aberto | Painel sobre a lista, abas | A aba Identificação abria com o leitor do CRLV e as 4 fotos: a placa só aparecia depois de rolar | Leitura do CRLV por foto; pedir fotos pelo app | **Corrigido**: Dados do veículo primeiro; CRLV, pedido de fotos e fotos juntos logo abaixo |
| Orçamento aberto | Abas, Dados do orçamento, Dados do cliente | O cartão "Compras" vazio, com "Nenhum pedido de compra" | Pedido de compra direto do orçamento | **Corrigido**: sem pedidos, uma linha só (título e Solicitar compra) |
| Relatório da OS | - | - | - | Fechado no #1227; não revisto aqui |
| Painel Filtros (todas as listas) | "Pesquisar filtros…", cartões que recolhem, estrela, Limpar filtros, Ver a lista | - | - | Igual |
| Menu Colunas | Pesquisar coluna, Todas as colunas, arrastar, Restaurar padrão | - | Contador "4/9 colunas" | Igual |

## O que cada clique faz (o que mudou neste lote)

| Clique | Field | Frivo antes | Frivo agora | Ligado |
|---|---|---|---|---|
| Linha de produto | Abre o registro | Abre a visualização | Igual; o Inativar e o Excluir passaram para o rodapé | Sim |
| Lápis da linha (Produtos, Serviços, Tipos de OS) | Editar | Editar | Editar; o Inativar e o Reativar ficam no rodapé do editor | Sim |
| Mais ações › Baixar planilha | Exportar | Botão solto ao lado do Novo | Item do Mais ações (o mesmo arquivo) | Sim |
| Mais ações › Importar planilha | Importar | Botão solto ao lado do Novo | Item do Mais ações (abre a mesma gaveta de importação) | Sim |
| Filtros (Produtos, Serviços) | Painel lateral | Selects soltos no topo | Painel Filtros, com o filtro aplicado como etiqueta | Sim |

## Prints

`docs/os-field/prints/auditoria/`: `b7-*` (cadastros), `c1-*` (veículo) e `c2-*` (orçamento), antes e depois em 1440,
mais o depois em 390.
