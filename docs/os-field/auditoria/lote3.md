# Auditoria de padrão Field, lote 3 (22/12/2026)

Critérios: o mesmo desenho do Field e o **aproveitamento da tela**: topo enxuto, primeira linha de dado visível sem
rolar em 1440 e nada de cartão vazio. A largura geral (1606) e a tela cheia estão com a sessão de paridade financeira
com o Conta Azul, por isso ficaram fora deste lote.

**Revisão de 22/12 à tarde:** a comparação foi refeita **contra os prints do Field** (enviados de novo pelo Edione; eles
não entram no repositório nem em PR). Tinham print do Field: as listas de Atividades, OS, Veículos, Clientes,
Equipamentos, Orçamentos e Colaboradores, o cliente aberto, o editar equipamento, a OS aberta (Geral, Dados da OS,
Editar atividade, Formulários e Histórico) e o painel Filtros. Não tinham print, e por isso foram comparados só com o
padrão das listas e da OS: Produtos, Serviços, Tipos, Nova OS e as fichas abertas de colaborador, veículo e orçamento.

Legenda: **igual** ao Field; **diferente** (corrigido aqui, ou com o motivo de ficar); **melhor**, quando o Frivo tem a
mais e isso foi mantido.

## Resultado por tela

| Tela | Print do Field | Igual | Diferente | Melhor que o Field | Situação |
|---|---|---|---|---|---|
| Lista de Atividades | Sim | Topo numa linha com Nova OS; colunas Identificador, Data do agendamento, Cliente, Localização; Editar na ponta; 25 por página | O Field põe Ver hoje e Colunas no topo; o Frivo põe na barra da tabela (uma faixa a mais) | Busca pelo número da OS | **Proposital**: decisão de 12/12 (passagem-listas, item 4: Colunas na barra da tabela) |
| Lista de OS | Sim | Colunas, Filtrar e Atualizar; Editar na ponta; rodapé | Faixa do período (mês) acima da tabela; mais colunas no padrão (Situação, Abertura, Previsão) | Período, filas de pendências como contadores | **Proposital** (PR 4 das listas); as colunas se escolhem no Colunas |
| Painel Filtros | Sim | Título, aba Todos, "Pesquisar filtros…", um cartão por filtro com estrela e seta | O Field tem um aviso fixo no alto; os nomes começam com "Por" (Por identificador) | Limpar filtros e Ver a lista no rodapé | Igual no essencial |
| Menu Colunas | Não (só o botão) | Pesquisar, Todas as colunas, arrastar, Restaurar padrão | - | Contador "4/9" | Igual |
| Lista de Veículos | Sim | Topo (Filtrar, Novo veículo), Editar na ponta, rodapé | Colunas: o Field tem Nome, Placa, Modelo e Marca separados; o Frivo junta em "Veículo" e mostra Responsável e Avisos | Checklist na linha, responsável, avisos | Mantido (o Checklist é do Frivo, decidido no #1267) |
| Lista de Colaboradores | Sim | Topo, Editar na ponta, rodapé | Colunas: o Field mostra CPF, E-mail, Geolocalização, Admissão; o Frivo, Cargo, Equipe, Contato, Atividades | Equipe e atividades | Mantido; as colunas se escolhem no Colunas |
| Lista de Orçamentos | Sim | Topo (Colunas, Atualizar, Novo orçamento), rodapé | **A linha tinha 4 ícones** (baixar, e-mail, WhatsApp, cancelar); no Field, só o Editar. Totais do período e "Vistorias e orçamentos" abaixo da lista | Funil com R$ na faixa | **Corrigido**: só o Editar (abre o orçamento por cima); PDF e Cancelar no Mais ações, e-mail e WhatsApp no Compartilhar. Os painéis de baixo esperam o Edione (A10) |
| Lista de Clientes | Sim | Colunas, Filtrar, Atualizar, Novo cliente, Editar na ponta | - | - | Da sessão Portal (A12) |
| Lista de Equipamentos | Sim (tela antiga do Field: ícones soltos, 200 por página) | - | O Frivo segue o padrão novo das listas, não essa tela antiga | Padrão único das listas | Mantido |
| Cliente aberto | Sim | Painel sobre a lista, Atualizado ao lado do nome, abas, Dados do cliente (imagem, etiquetas, nome, CPF/CNPJ, observações), Contatos à direita | **Contatos (0)**: o Frivo tinha o título, o aviso e um botão largo embaixo; o Field põe o botão na linha do título. O topo do Frivo tinha 3 linhas (nome; razão social e CNPJ; sinais) | Sinais (inadimplência, contrato, nota), Portal, Comunicação | **Corrigido**: "Contatos (N)" e Novo contato na mesma linha, aviso curto; subtítulo e sinais na mesma linha. As abas Atendimento (juntada ao Histórico, decisão de 17/12), Modelos e Campos customizados seguem com a sessão Portal e o A9 |
| Equipamento aberto | Sim (Editar equipamento) | Abas Geral, Anexos, Atendimento, Histórico; imagem, cliente, localização, setor, ambiente na Geral | O Field não tem a aba Campos personalizados do Frivo (A9) | Cabeçalho com próxima manutenção, garantia, atendimentos; Visão geral; unidade externa | Melhor; nada a corrigir |
| OS aberta, Geral | Sim | Topo (Compartilhar, Exportar em PDF, Mais opções), as 11 abas na mesma ordem, Resumo da OS, Dados do cliente, Atividades à direita com Nova atividade e Filtrar por | A coluna de atividades repetia "1 atividade" embaixo de "Atividades (1/20)" | Faixa da situação, aba Cobrança | **Corrigido**: a segunda linha só aparece quando diz algo a mais ("2 de 4 concluídas") |
| OS aberta, Dados da OS | Sim | Marcadores, Tipo de OS, Descrição, prazo | - | - | Igual |
| Editar atividade | Sim | Caminho "Geral › Editar atividade", Situação, Classificação, duração, agendamento, observação, "Visualizado em", Salvar e continuar | O Field pede Responsável e Outros colaboradores (0/10); o Frivo pede a equipe e os colaboradores, mais o veículo | Equipe e veículo | Igual no essencial |
| OS › Formulários e Histórico | Sim | Lista à esquerda e respostas à direita; histórico por dia com antes e depois | - | - | Igual (Formulários é da sessão PMOC) |
| Produtos, Serviços, Tipos de OS, Tipos de equipamento | Não | - | O topo tinha duas linhas, filtros e planilhas soltos, Inativar na linha, rodapé antigo | Planilha de ida e volta, materiais padrão, NFS-e | **Corrigido**: topo numa linha, filtros no painel, planilhas no Mais ações, só o Editar na linha (Tipos de equipamento mantém, editor próprio), rodapé do Field |
| Veículo aberto | Não | - | A placa só aparecia depois de rolar (o leitor do CRLV e as 4 fotos vinham antes) | CRLV por foto, pedir fotos pelo app | **Corrigido**: Dados do veículo primeiro |
| Orçamento aberto | Não | - | Cartão "Compras" vazio | Pedido de compra direto do orçamento | **Corrigido**: sem pedidos, uma linha só |
| Colaborador aberto | Não | - | As 7 abas quebram em duas linhas no painel | Admissão, Folha, Acesso ao app | **Proposital**: "Leva J" (quebrar linha como na ficha do cliente) |
| Nova OS | Não | - | - | Prazo para concluir, veículo da equipe | Os campos começam no alto; nada a corrigir sem o print |
| Relatório da OS | - | - | - | - | Fechado no #1227 |

## O que cada clique faz (o que mudou neste lote)

| Clique | Field | Frivo antes | Frivo agora | Ligado |
|---|---|---|---|---|
| Linha de produto | Abre o registro | Abre a visualização | Igual; o Inativar e o Excluir passaram para o rodapé | Sim |
| Lápis da linha (Produtos, Serviços, Tipos de OS) | Editar | Editar | Editar; o Inativar e o Reativar ficam no rodapé do editor | Sim |
| Mais ações › Baixar planilha | Exportar | Botão solto ao lado do Novo | Item do Mais ações (o mesmo arquivo) | Sim |
| Mais ações › Importar planilha | Importar | Botão solto ao lado do Novo | Item do Mais ações (abre a mesma gaveta de importação) | Sim |
| Filtros (Produtos, Serviços) | Painel lateral | Selects soltos no topo | Painel Filtros, com o filtro aplicado como etiqueta | Sim |
| Lápis da linha de orçamento | Editar (abre o orçamento) | Não havia: baixar, e-mail, WhatsApp, cancelar | Editar: abre o orçamento por cima da lista | Sim |
| Novo contato (cliente aberto) | Botão na linha do título dos contatos | Botão largo embaixo da lista | Botão na linha do título; abre o mesmo formulário | Sim |

## Prints

`docs/os-field/prints/auditoria/`: `b7-*` (cadastros), `c1-*` (veículo), `c2-*` (orçamento aberto), `c3-*` (cliente
aberto), `c4-*` (lista de orçamentos) e `c5-*` (atividades da OS), antes e depois em 1440, mais o depois em 390.
Os prints do Field nunca entram aqui.
