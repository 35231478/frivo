# Mudar de sistema para o Frivo (24/12/2026)

Uma empresa fictícia de 12 pessoas sai do Field Control e do Conta Azul na sexta e trabalha no Frivo na segunda. Tudo pela tela, com arquivos fictícios no formato em que esses sistemas exportam: coluna com o nome deles, acento, data brasileira, CPF e CNPJ misturados, telefone fora do padrão, linha repetida e cliente que também é fornecedor.

- **Antes**: a master com o Pacote Y.
- **Agora**: a mesma master com os PRs #1856 a #1862 (Pacote AD) e as dez correções deste trabalho.

O relógio soma o que o sistema demorou de verdade com o tempo de uma pessoa: 2,5 s por clique e 8 s para ler cada tela nova. O tempo de editar a planilha no Excel **não** entra na conta.

## Resultado

| | Antes | Agora |
|---|---|---|
| Tempo na tela, 1440 | 15m48 | **6m17** |
| Tempo na tela, 390 | não medido | 6m17 |
| Telas e cliques, 1440 | 71 e 150 | 34 e 41 |
| Planilhas que precisaram ser editadas no Excel | 7 de 13 | **0 de 13** |
| Colunas ligadas à mão | em 6 planilhas | em nenhuma |
| Entrava errado sem aviso claro | 7 casos | 1 caso (local em dobro) |
| Desfazer | só dentro da Implantação | no resultado e em Importar dados |

O que mais pesava não aparece no relógio. Antes, era preciso digitar o CNPJ do cliente em 122 linhas das planilhas do Field, que só trazem o nome.

## O que foi trazido e se bate com o sistema antigo

| O que | Sistema antigo | Frivo |
|---|---|---|
| Clientes | 48 (49 linhas, 1 repetida) | 48 |
| Fornecedores | 12, dos quais 2 também clientes | 12, os 2 ligados ao cliente |
| Locais | 28 | 28, mais 1 “Principal” por cliente |
| Contatos | 16 | 16 |
| Equipamentos | 64 | 64 |
| Colaboradores | 12 | 12 |
| Produtos | 30 | 30 |
| Estoque | 411 un., R$ 347.534,33 | 411 un., R$ 347.534,33 |
| Serviços | 12 | 12 |
| Contratos | 14, R$ 18.560,50 | 14, R$ 18.560,50, todos suspensos até a revisão (Reativar, na lista, ativa todos de uma vez) |
| A receber em aberto | 42, R$ 47.651,17 | 42, R$ 47.651,17 |
| A pagar em aberto | 34, R$ 37.563,20 | 34, R$ 37.563,20 |
| Saldo das contas bancárias | R$ 17.861,82 | R$ 17.861,82 |

**Onde a empresa confere**: a conferência de Receitas e despesas mostra os totais antes de gravar. Depois, Configurações › Implantação › Financeiro do sistema anterior soma o que está em aberto, e Contas financeiras soma os saldos. A quantidade dos cadastros aparece em cada etapa da Implantação. Falta um lugar só com tudo lado a lado (ver a lista no fim).

## O que o Frivo não reconhecia

| Arquivo | O que acontecia | Agora |
|---|---|---|
| Contas a receber e a pagar (Conta Azul) | O arquivo vem em .xls, e o Frivo recusava | Lê o .xls |
| Clientes e fornecedores (Conta Azul) | “CNPJ / CPF / ID Estrangeiro”, “E-mail principal” e “Telefone principal” ficavam de fora | Reconhece |
| Fornecedores (Conta Azul) | Razão social, inscrição estadual e endereço ignorados | Lê todos |
| Locais, contatos, equipamentos e contratos (Field) | Só têm o nome do cliente: 100% de erro | Acha o cliente pelo nome |
| Equipamentos (Field) | “Nome do modelo”, janela e capacidade em HP recusados; marca vazia bloqueava | Entram; a marca que falta vira aviso |
| Equipamentos (Field) | Início e fim da garantia ignorados, embora o cadastro tenha os campos | Lê as datas |
| Colaboradores (Field) | “CPF/CNPJ” e funções como Vendedora recusados | Reconhece |
| Situação de estoque (Conta Azul) | Só tem o código do produto: 30 de 30 linhas com erro | Acha pelo código |
| Contas a pagar (Conta Azul) | “Débito Automático” bloqueava 11 de 34 | Entra sem a forma, com aviso |

**Continua sem lugar no Frivo**, e a prévia diz: data de criação, data de aniversário, código do cliente, data de admissão, observações do produto e quantidade reservada.

## O que entrava errado sem avisar

| Caso | Antes | Agora |
|---|---|---|
| 48 clientes sem CNPJ, e-mail nem telefone | Só uma linha cinza com os nomes das colunas | Entram completos; coluna importante sem ligação aparece em amarelo |
| Produto sem o código e sem o EAN | Linha cinza | Entram |
| Contrato trimestral como mensal (4 de 14) | Nenhum sinal | Entra trimestral |
| Quem já saiu da empresa entrava ativo | Nenhum sinal | Fica de fora, com o motivo |
| Telefone sem DDD | Nenhum sinal | Aviso na linha |
| Cliente que é fornecedor em dois cadastros soltos | Nenhum sinal | Um cadastro só, com aviso |
| Local em dobro: o “Principal” criado com o cliente e a “Matriz” do Field, no mesmo endereço (16 de 28) | Nenhum sinal | **Continua**: ver a lista no fim |

## O que obrigava a editar a planilha

Fornecedores, locais, contatos, equipamentos, colaboradores, contratos e contas a pagar. Agora, nenhuma. Duas coisas ainda pedem uma planilha feita à mão, porque o Conta Azul não exporta:

- **Contas bancárias com o saldo**: 3 linhas no modelo do Frivo, ou direto na tela.
- **Categorias financeiras**: não é preciso. As que estão nas contas em aberto são criadas junto, na importação.

## Como desfazer

O Frivo já tinha o desfazer por arquivo: apaga o que a importação criou, protege o que já foi usado e mostra a lista antes. Levava 7 segundos por arquivo, mas ficava em etapas recolhidas da Implantação. Agora o botão está no resultado da importação, e Importar dados lista os arquivos com quem, quando e situação.

- O que a planilha só **atualizou** não volta: a janela lista e diz isso.
- Com fornecedores ligados a clientes, o arquivo de fornecedores se desfaz primeiro.

## Correções, um assunto por PR

Nenhuma tem SQL. Os dez ramos se juntam sem conflito.

| PR | Assunto |
|---|---|
| [35231478/frivo#1988](https://github.com/35231478/frivo/pull/1988) | Lê a planilha .xls |
| [35231478/frivo#1989](https://github.com/35231478/frivo/pull/1989) | Colunas do Conta Azul e do Field, e aviso do que não entra |
| [35231478/frivo#1990](https://github.com/35231478/frivo/pull/1990) | Locais, contatos, equipamentos e contratos pelo nome do cliente |
| [35231478/frivo#1991](https://github.com/35231478/frivo/pull/1991) | Produtos e estoque pelo código do sistema anterior |
| [35231478/frivo#1992](https://github.com/35231478/frivo/pull/1992) | Colaboradores: quem saiu fica de fora, função do outro sistema |
| [35231478/frivo#1993](https://github.com/35231478/frivo/pull/1993) | Forma de pagamento que só o outro sistema tem |
| [35231478/frivo#1994](https://github.com/35231478/frivo/pull/1994) | Fornecedores com endereço e ligados ao cliente |
| [35231478/frivo#1995](https://github.com/35231478/frivo/pull/1995) | Aviso de telefone sem DDD |
| [35231478/frivo#1996](https://github.com/35231478/frivo/pull/1996) | Instalação e garantia do equipamento |
| [35231478/frivo#1997](https://github.com/35231478/frivo/pull/1997) | Desfazer no resultado e arquivos importados em Importar dados |

## Comparação com o Conta Azul

| Ponto | Conta Azul | Frivo |
|---|---|---|
| Entrada | “Importar ▾” ao lado de Imprimir e Exportar, em cada lista, e o item “Importações” no menu | “Importar” em cada lista e Configurações › Importar dados, com tudo numa tela |
| Limite | 500 linhas por vez em clientes | 5.000 linhas |
| Planilha de fora | Pede o modelo dele, ou a leitura pela IA | Aceita a planilha do outro sistema, e as colunas se ligam na tela |
| Já cadastrado | Produtos: só novos | Atualiza pelo CNPJ, código ou nome |
| Contas | Uma conta bancária por planilha | A conta pode vir em cada linha |
| Arquivos importados | Item “Importações” no menu | Em Importar dados, com Desfazer |

O Conta Azul ganha em achar. No Frivo, “Importações” no menu é a fila de notas e recibos, e quem procura por planilhas ali não encontra: elas ficam em Configurações.

## O que não deu para confirmar

- **Colunas do Field**: a ajuda dele não abre deste ambiente. Os arquivos seguem as colunas das telas, registradas em docs/os-field. Uma exportação de cada tela, só com a linha do cabeçalho, confirma. Outra saída é liberar o endereço da ajuda do Field para esta sessão.
- As colunas do Conta Azul vêm dos artigos de ajuda dele: [clientes](https://ajuda.contaazul.com/hc/pt-br/articles/44908294134285), [fornecedores](https://ajuda.contaazul.com/hc/pt-br/articles/44908318166541), [estoque](https://ajuda.contaazul.com/hc/pt-br/articles/44908315439373), [serviços](https://ajuda.contaazul.com/hc/pt-br/articles/9982298987149), [contas a pagar e a receber](https://ajuda.contaazul.com/hc/pt-br/articles/44908348418317). Os limites de importação dele: [clientes](https://ajuda.contaazul.com/hc/pt-br/articles/45982389066253) e [produtos](https://ajuda.contaazul.com/hc/pt-br/articles/45987044922509). O arquivo exportado de verdade não foi visto.

## Para o Edione decidir

Nada disto foi construído. A recomendação vem junto, na ordem de importância.

| Função | Recomendação |
|---|---|
| **Conferência da mudança**: uma tela com o total do sistema antigo digitado ao lado do total do Frivo, por assunto | Fazer. É a dúvida de quem troca de sistema, e os totais do Frivo já existem |
| **Local em dobro**: o local importado com o mesmo endereço do “Principal” ainda vazio ocupa o lugar dele | Fazer. Muda a regra do cadastro de locais, por isso ficou para decisão |
| **Planilhas em “Importações”**: o item do menu hoje só recebe notas e recibos | Fazer. Um botão “Por planilha” ali, que abre Importar dados, como no menu Importar do Conta Azul |
| **Vários arquivos de uma vez**: soltar os 13 e o Frivo reconhecer cada um e importar na ordem certa | Fazer depois da conferência. Corta a maior parte dos cliques |
| **Importar por nota fiscal**, como o “Por nota fiscal de venda” do Conta Azul | Esperar. Serve a quem perdeu o cadastro, não a quem exporta |
| **Histórico de OS do Field** | Esperar pedido de cliente. Enquanto isso, guardar os relatórios do Field em PDF |
