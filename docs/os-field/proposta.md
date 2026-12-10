# OS aberta: proposta

Fase 1, só documento. O diagnóstico está em `diagnostico.md` e as perguntas, com as respostas, em `perguntas.md`.

**Resposta do Edione (10/12, 08:22): "Quero igual ao Field e depois iremos melhorar".** Esta proposta já está
escrita assim: em cada pergunta vale o jeito do Field. O que o Frivo usa hoje e o Field não tem continua na tela,
no lugar que esta proposta dá, até o Edione confirmar ponto a ponto (`perguntas.md`, lista no fim).

**Regra desta fase (Edione, 10/12).** A OS aberta segue o Field de perto: a mesma ordem, os mesmos blocos e o
mesmo caminho. O que muda é só a casca: componentes, cores e identidade do Frivo, sem a marca e sem os textos
deles. As melhorias próprias do Frivo ficam para depois. Na prática:

- **não se inventa** nada que o Field não tenha;
- **não se tira** o que o Frivo já tem e o Field não (próxima ação, conferência, adicionais, cobrança, prazos e
  etapas, revisar e enviar, plano de visitas, conversa entre equipes). Fica onde está, sem crescer, até o Edione
  confirmar (`perguntas.md`, "Confirmado pelo Edione": em 10/12, 09:47, ele confirmou que todos ficam);
- onde o Frivo não tem como fazer igual, a diferença fica escrita, com o motivo;
- prints do Field nunca entram no repositório.

E continuam valendo as regras da direção A:

- um PR pequeno por parte, a partir da master;
- nenhuma função some (tabela da seção 3);
- os links antigos com `?aba=` continuam abrindo o lugar certo (seção 2);
- a permissão é checada no servidor;
- prints 1366 e 390, antes e depois;
- testes para as regras puras;
- sem mexer em `components/ui/*`.

| Parte | O quê | Banco |
|---|---|---|
| 1 | O painel por cima da lista, as abas do Field e o topo novo (Compartilhar, Exportar em PDF, Mais opções). O que está nas seções vai, sem mudar, para a aba certa | Não |
| 2 | Geral, coluna da esquerda: Dados do cliente, Localização e Dados da OS, com lápis em cada card | Não |
| 3 | Geral, coluna da direita: os cards curtos de atividade, Arquivar e o Editar atividade em página | Sim (atividade arquivada) |
| 4 | Formulários (com pontos, visibilidade e arquivar) e Anexos | Sim (pontos, visibilidade, formulário arquivado) |
| 5 | Produtos, Serviços, Orçamentos, Despesas, Movimentações, Vínculos (com o vínculo livre) e Cobrança | Sim (vínculo livre) |
| 6 | Comentários (interna e externa) e Histórico com o antes e o depois | Sim (anexos do comentário, o que mudou no histórico) |
| 7 | Compartilhar, Exportar em PDF e o relatório do cliente na ordem do Field, com idioma e totais | Não |
| 8 | Dados novos: Resumo da OS, Etiquetas, Classificação, Tipo de OS na OS e "Visualizado em" | Sim |

Cada parte inclui o celular (390). Não há uma parte só para ele.

## 1. Rascunho

HTML estático com dados fictícios: `rascunho/index.html`. As abas se trocam clicando ou pelo endereço:

- `#geral`, `#editar-atividade`, `#formularios`, `#vinculos`, `#produtos`, `#servicos`;
- `#despesas`, `#movimentacoes`, `#anexos`, `#orcamentos`, `#comentarios`, `#historico`, `#cobranca`;
- `#compartilhar` e `#mais-opcoes` (as janelas do topo);
- `#relatorio-cliente` (o que o cliente recebe).

Prints gerados por `node docs/os-field/rascunho/prints.mjs`.

| | 1366 | 390 |
|---|---|---|
| Geral | ![](prints/rascunho-geral-1366.png) | <img width="240" src="prints/rascunho-geral-390.png"> |
| Editar atividade | ![](prints/rascunho-editar-atividade-1366.png) | <img width="240" src="prints/rascunho-editar-atividade-390.png"> |
| Formulários | ![](prints/rascunho-formularios-1366.png) | <img width="240" src="prints/rascunho-formularios-390.png"> |
| Vínculos | ![](prints/rascunho-vinculos-1366.png) | <img width="240" src="prints/rascunho-vinculos-390.png"> |
| Produtos | ![](prints/rascunho-produtos-1366.png) | <img width="240" src="prints/rascunho-produtos-390.png"> |
| Serviços | ![](prints/rascunho-servicos-1366.png) | <img width="240" src="prints/rascunho-servicos-390.png"> |
| Despesas | ![](prints/rascunho-despesas-1366.png) | <img width="240" src="prints/rascunho-despesas-390.png"> |
| Movimentações | ![](prints/rascunho-movimentacoes-1366.png) | <img width="240" src="prints/rascunho-movimentacoes-390.png"> |
| Anexos | ![](prints/rascunho-anexos-1366.png) | <img width="240" src="prints/rascunho-anexos-390.png"> |
| Orçamentos | ![](prints/rascunho-orcamentos-1366.png) | <img width="240" src="prints/rascunho-orcamentos-390.png"> |
| Comentários | ![](prints/rascunho-comentarios-1366.png) | <img width="240" src="prints/rascunho-comentarios-390.png"> |
| Histórico | ![](prints/rascunho-historico-1366.png) | <img width="240" src="prints/rascunho-historico-390.png"> |
| Cobrança | ![](prints/rascunho-cobranca-1366.png) | <img width="240" src="prints/rascunho-cobranca-390.png"> |
| Compartilhar | ![](prints/rascunho-compartilhar-1366.png) | <img width="240" src="prints/rascunho-compartilhar-390.png"> |
| Mais opções | ![](prints/rascunho-mais-opcoes-1366.png) | <img width="240" src="prints/rascunho-mais-opcoes-390.png"> |
| Relatório do cliente | ![](prints/rascunho-relatorio-cliente-1366.png) | <img width="240" src="prints/rascunho-relatorio-cliente-390.png"> |

O rascunho mostra o painel da OS por cima de uma faixa da lista (a 1366) e em tela inteira (a 390). Na tela
real, a barra lateral e o topo do sistema continuam como hoje. O que está na lista para confirmar aparece no
rascunho onde a proposta o põe; a conversa entre as equipes leva a marca "Do Frivo, a confirmar".

## 2. As abas e os links antigos

Ordem do Field, com a Cobrança do Frivo no fim (`perguntas.md`, lista, item 2, confirmado). O número aparece num
selo, como no Field: nas abas que contam itens (Formulários, Vínculos, Despesas, Anexos, Orçamentos) aparece
sempre, inclusive o 0 (visto nos prints extras de 10/12); em Comentários, as não lidas. Uma aba sem permissão não
aparece. Isso é decidido no servidor, como hoje.

| Aba | Número | Quem vê |
|---|---|---|
| Geral | | Todos que veem a OS |
| Formulários (n) | Formulários da OS (um por equipamento atendido, mais os avulsos) | Todos |
| Vínculos (n) | Ligações que existem | Todos |
| Produtos | | Todos; valores só com `financeiro.visualizar`, como hoje |
| Serviços | | Idem |
| Despesas (n) | Despesas de campo | Quem vê despesas hoje |
| Movimentações | | Quem vê estoque hoje |
| Anexos (n) | Fotos, arquivos e a assinatura | Todos |
| Orçamentos (n) | Orçamentos ligados | Quem vê orçamentos hoje |
| Comentários | Não lidas, como o contador de hoje | Todos (a comunicação externa também chega ao cliente) |
| Histórico | | Todos |
| Cobrança | | Só com `financeiro.visualizar` |

Os links antigos continuam funcionando. A regra fica em `lib/os/abas.ts` e ganha testes:

| `?aba=` de hoje (e os antigos) | Abre |
|---|---|
| `resumo`, `geral`, nenhum | Geral |
| `atividades` | Geral, com os cards de atividade em destaque |
| `prazos` | Geral, com Dados da OS em destaque (prazo e acordo de atendimento) |
| `formularios` | Formulários |
| `comercial`, `itens` | Serviços |
| `orcamentos`, `orcamento` | Orçamentos |
| `materiais`, `compras` | Movimentações |
| `financeiro`, `cobranca` | Cobrança (quem não tem permissão cai na Geral, como hoje) |
| `relatorios`, `anexos` | Anexos |
| `historico` | Histórico |
| `conversa`, `tecnico`, `equipes` e as âncoras `#conversa-os` e `#comentarios` | Comentários, na conversa certa |
| Novos: `produtos`, `despesas`, `movimentacoes`, `vinculos` | A própria aba |

As pendências da central ("Também falta" e a lista de OS) usam a mesma regra.

## 3. Cada ação de hoje e onde fica

Nenhuma some. As do topo e do Mais:

| Hoje | Onde fica |
|---|---|
| Voltar | O X do painel, que fecha a OS e volta à lista como estava (pergunta 1) |
| Conversa e histórico (botão com contador) | Abas Comentários (com o contador) e Histórico |
| Próxima ação (Reabrir, Agendar visita, Definir quem executa, Decidir adicionais, Informar o consumo, Conferir materiais, Conferir e faturar, Marcar os itens executados, Faturar, Gerar medição, Devolver a sobra, Pedir a confirmação do cliente, Cobrar o cliente, Acompanhar) | Topo, à direita, como hoje. Cada uma leva à aba onde se faz (Movimentações, Serviços, Cobrança…) |
| Também falta (n) | Topo, ao lado da próxima ação |
| Mais › Editar a OS | Lápis nos cards da Geral. A janela fica no Mais até todos os campos terem lápis |
| Mais › Faturar o saldo, Gerar medição, Emitir NFS-e, Ver a fatura | Mais opções, no lugar de "Exportar para o sistema financeiro" do Field; e na aba Cobrança |
| Mais › Pedir a confirmação do cliente, Copiar o link, Colher a assinatura na hora | Compartilhar, parte "Link de assinatura" |
| Mais › Ajustar o status à mão | Mais opções |
| Mais › Cancelar a OS | Mais opções, por último |
| (novo do Field) Exportar em PDF, Imprimir, Abrir relatório, Arquivar atividades | Topo e Mais opções |

As da visita e das seções:

| Hoje | Onde fica |
|---|---|
| Nova atividade | Geral, acima dos cards |
| Abrir e fechar a visita | Sai: o card é curto. O detalhe está em Formulários, Anexos e Editar atividade |
| Seletor de status da visita | Editar atividade › Situação |
| Lápis da visita (Editar atividade) | Ícone de editar do card |
| Lixeira (Excluir) | O card ganha o ícone de arquivar do Field (pergunta 7). Excluir fica em Editar atividade, para a que nunca começou, até o Edione confirmar (lista, item 8) |
| Executar | No card, para quem executa |
| Revisar e enviar, Reenviar, Ver relatório | Ícone de compartilhar do card (o relatório daquela visita) e Compartilhar do topo (o da OS) |
| Quem estava › Corrigir | Editar atividade › Atribuição de equipe |
| Recado para a próxima equipe › Escrever | Editar atividade. O card mostra o recado quando há |
| Adicional pedido aqui (A avaliar, Cobrar, Não cobrar) | Aba Serviços, na linha do adicional |
| Checklist do equipamento | Aba Formulários |
| Lista de equipamentos da visita (adicionar, tirar, editar) | Aba Formulários, botão "Equipamentos da visita" |
| Itens: catálogo, linha livre, marcar executado, valor manual, motivo da troca de preço | Abas Serviços e Produtos |
| Previsto × executado | Abas Serviços e Produtos, no rodapé de cada uma |
| Orçamentos: vincular, criar, remover, orçamento a fazer | Aba Orçamentos |
| Materiais: conferir, separar, consumir, devolver, corrigir, estornar | Aba Movimentações |
| Compras: solicitar | Aba Movimentações |
| Despesas de campo | Aba Despesas |
| Medições, faturas, NFS-e, contas a receber, Faturar | Aba Cobrança |
| Relatório: versão interna, versão do cliente, links por atividade | Compartilhar, Exportar em PDF e Mais opções › Abrir relatório |
| Conteúdo do relatório (quem acompanhou, situação de cada equipamento, produto aplicado, conclusão, próximo passo) | Editar atividade, parte "Relatório ao cliente" |
| Fotos e anexos: adicionar, legenda, No relatório, Ver, Baixar, Excluir | Aba Anexos |
| Prazos: prazo de atendimento, prazo de execução, justificar atraso | Geral › Dados da OS |
| Etapas com prazo | Geral › Dados da OS, com "Ver etapas" |
| Conversa com o técnico, entre as equipes | Aba Comentários: a do técnico vira a "Comunicação interna"; a entre as equipes fica ao lado até o Edione confirmar (lista, item 7) |
| Histórico: Resumo e Registro completo, filtros | Aba Histórico |
| Plano de visitas, Precisa de você (OS grande) | Geral, acima dos cards |

## Parte 1. O painel, as abas e o topo

**Dois PRs.** A parte 1 vai em dois PRs pequenos: a **1a** traz as abas, o topo e os links antigos; a **1b**, o
painel por cima da lista com o X. Na 1a, Formulários e Vínculos ainda não são abas (chegam nas partes 4 e 5, com o
conteúdo; até lá, o link que pede por eles abre a Geral, onde está hoje o que vão mostrar) e Produtos e Serviços
são uma aba só, "Produtos e serviços" (a lista de itens de hoje mistura os dois; a parte 5 separa). Na Geral, as
duas colunas ficam iguais até a parte 3: no Field a coluna das atividades é a estreita, mas na 1a ela ainda leva o
atendimento inteiro.

**Painel por cima da lista (pergunta 1).** Como no Field, a OS abre num painel grande por cima da lista de OS,
com um X para fechar. Fechar devolve à lista como estava (filtros, página e rolagem). O endereço `/ordens/[id]`
continua valendo: quem chega por um link (WhatsApp, e-mail, aviso) vê o painel aberto por cima da lista, e os
`?aba=` abrem a aba certa. No celular, o painel ocupa a tela inteira e o X fica no lugar da seta de voltar.

**O quê.** A tela ganha a barra de abas da seção 2. Nesta parte, cada aba mostra o que hoje está na seção
correspondente, sem mudar o conteúdo: Itens e valores dentro de Serviços e Produtos, Materiais e compras dentro
de Movimentações, e assim por diante. Assim o PR é pequeno e nada some. A Geral mostra, nesta parte, a ficha à
esquerda e o atendimento de hoje à direita (os cards curtos chegam na parte 3).

**Topo.**
- Linha 1: número da OS, prioridade, "Atualizado em". À direita: Compartilhar, Exportar em PDF, Mais opções e
  o X que fecha o painel.
- Linha 2: cliente · local.
- Linha 3: a frase da situação, a trilha pequena e, à direita, a próxima ação e o "Também falta (n)". Não tem
  no Field: fica até o Edione confirmar (lista, item 1).

No celular, as linhas 1 e 3 viram duas: o número com os ícones de compartilhar, PDF, mais e fechar; e a
situação com o botão da próxima ação embaixo, na largura toda. Na Geral, a ordem é a do Field (pergunta 15): a
coluna da esquerda (Resumo, Dados do cliente, Localização, Dados da OS) e depois a da direita (Atividades).

**Sai.** O botão "Conversa e histórico" e a gaveta (viram abas). As cinco seções fechadas.

**Testes.** A regra dos links antigos (seção 2), o painel aberto por link direto, as abas por permissão e o
número de cada aba.

## Parte 2. Geral, coluna da esquerda

Quatro cards, na ordem do Field. O Resumo da OS entra na parte 8.

**Dados do cliente.**
- O nome do cliente, com botões de copiar e de editar (troca o cliente, como o lápis de hoje).
- Um quadro embaixo com o CPF ou CNPJ e "Ver mais detalhes", que abre o cadastro do cliente.

**Localização.**
- O nome do Local, com o lápis de hoje.
- "Endereço da OS" com o endereço por extenso e o botão Abrir no mapa.

**Dados da OS.** Nesta ordem, com o lápis no card:
- Identificador: o Nº do chamado, quando há.
- Prazo, com o selo e "Justificar atraso".
- Tipo de OS, com a duração prevista (o campo novo da parte 8; até lá, os tipos das atividades com a duração
  somada).
- Descrição, com contador.
- Acordo de atendimento: comparecer até e resolver até.

Depois, o que é do Frivo e o Field não mostra, no mesmo card, separado por uma linha, até o Edione confirmar
(lista, itens 6 e 13):
- Prioridade, Responsável, Origem, Aberta, Data prevista, Início e Conclusão;
- Contrato, PMOC e Obra, com link (também em Vínculos);
- as etapas com prazo, com "Ver etapas".

**Valores.** O card de hoje, embaixo, só para quem tem `financeiro.visualizar`. Não tem no Field: fica até o
Edione confirmar (lista, item 3).

**Tipo de OS.** Como no Field, o tipo passa a ser da OS (parte 8), e a atividade nova já vem com ele. O tipo de
cada atividade, que o Frivo usa para mostrar só quem tem a competência, fica até o Edione confirmar (lista,
item 15).

**Testes.** A soma das durações e o tipo exibido (um tipo, vários tipos, nenhum).

## Parte 3. Geral, coluna da direita: atividades e Editar atividade

**Cards.**
- Título "Atividades (1/20)", Nova atividade e o filtro por situação (Todas, Agendadas, Em execução,
  Concluídas, Canceladas), com "Arquivadas" no fim.
- Cada card mostra:
  - o título e a situação;
  - os ícones de compartilhar, editar e arquivar;
  - responsável e equipe;
  - agendamento;
  - duração estimada e real;
  - observação;
  - o recado para a próxima equipe, quando há;
  - "Visualizado em" (parte 8);
  - "3 de 3 equipamentos feitos", com link para Formulários.
- Executar fica no card, para quem executa.
- O plano de visitas e o "Precisa de você" ficam acima dos cards, até o Edione confirmar (lista, item 10).

**Arquivar (pergunta 7).** Como no Field: o ícone no card arquiva uma atividade, e "Arquivar atividades" no Mais
opções arquiva várias de uma vez. A arquivada sai da lista, da agenda e das contas da OS, mas a situação fica como
estava; no filtro "Arquivadas" ela aparece com Desarquivar. Só quem pode editar a OS arquiva; isso é conferido no
servidor e fica no histórico.

```sql
ALTER TABLE atividades_os ADD COLUMN IF NOT EXISTS arquivada_em timestamp(3);
ALTER TABLE atividades_os ADD COLUMN IF NOT EXISTS arquivada_por_id text;
```

**Editar atividade em página.** O ícone de editar troca a coluna inteira pela página "Geral › Editar
atividade".
- À esquerda:
  - Situação, Classificação (parte 8), Título, Tipo de OS, Duração estimada, Data e hora do agendamento, Prazo,
    Observação;
  - Data e hora de início e de conclusão, com "Ajuste se necessário" (a troca fica no histórico);
  - Descrição da conclusão e Próximo passo;
  - "Visualizado em" (parte 8);
  - Recado para a próxima equipe e a parte "Relatório ao cliente" (quem acompanhou, produto aplicado, situação
    de cada equipamento): não têm no Field e ficam até o Edione confirmar (lista, item 9).
- À direita, "Atribuição de equipe": Responsável e Outros colaboradores (n/10), como no Field; Quem estava e
  Veículo embaixo. O contador mostra "n/10", mas não trava em 10 até o Edione decidir (lista, item 12).
- Botões Salvar e "Salvar e continuar". Excluir só para a atividade que nunca começou (lista, item 8).

No celular, a atribuição de equipe vem embaixo dos campos.

**Testes.** A duração real (com pausas), o contador de colaboradores, o que a atividade arquivada deixa de contar
e quem pode arquivar, desarquivar e excluir.

## Parte 4. Formulários e Anexos

**Formulários (pergunta 9).**
- À esquerda, a lista, com as colunas do Field: situação, pontos, nome, visibilidade, quem respondeu e quando,
  quem editou e quando. Um item por equipamento atendido (e um por formulário avulso). Na OS grande, a busca e o
  filtro da parte 6 ficam em cima da lista. O filtro "Arquivados" mostra os arquivados.
- À direita, as respostas do item escolhido: checklist, relato, fotos com legenda e os adicionais daquele
  equipamento. Editáveis por quem tem permissão, com Salvar.
- Botões do Field: Responder, Salvar, Visibilidade (o cliente vê ou não no relatório) e Arquivar (sai da lista e
  do relatório, com Desarquivar no filtro).
- Pontos: cada pergunta do modelo pode valer pontos, e o formulário mostra o total feito sobre o possível. Onde
  se dá ponto a cada pergunta é no cadastro do modelo, em Configurações: isso é pedido à sessão Configurações.
- Botão "Equipamentos da visita" (adicionar, tirar, editar).

**Anexos.**
- Grade de cards com miniatura, título (ou "Sem título"), data e "No relatório".
- A assinatura do cliente aparece como um card.
- Busca por título e o botão Adicionar (foto, com referência e legenda, ou arquivo). Ver, Baixar e Excluir no
  card.
- O contador do Field aparece, sem travar (confirmado pelo Edione, lista, item 12). Os prints extras de 10/12
  mostraram que o limite do Field não é fixo em 20: numa OS de PMOC com 59 anexos o aviso diz "Limite de anexos:
  59/59" e lembra o tamanho (documentos até 10 MB, imagens e vídeos até 50 MB). O contador acompanha o total.

**Banco.** Os pontos de cada pergunta do modelo e, para cada formulário respondido (atividade, equipamento e
modelo), a visibilidade e o arquivamento. Sem linha nessa tabela, o formulário fica visível e não arquivado, como
hoje:

```sql
ALTER TABLE formulario_campos ADD COLUMN IF NOT EXISTS pontos integer;
CREATE TABLE IF NOT EXISTS os_formulario_estado (
  id text PRIMARY KEY, empresa_id text NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  atividade_id text NOT NULL REFERENCES atividades_os(id) ON DELETE CASCADE,
  equipamento_id text, formulario_id text NOT NULL,
  no_relatorio boolean NOT NULL DEFAULT true,
  arquivado_em timestamp(3), arquivado_por_id text,
  atualizado_em timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS os_formulario_estado_chave
  ON os_formulario_estado (atividade_id, COALESCE(equipamento_id, ''), formulario_id);
```

## Parte 5. Produtos, Serviços, Orçamentos, Despesas, Movimentações, Vínculos e Cobrança

São as abas que reorganizam o que já existe, mais o vínculo livre do Field.

- **Serviços.** Os itens de serviço do catálogo e as linhas livres, com "Adicionar". Os adicionais pedidos em
  campo vêm numa faixa no alto, com A avaliar, Cobrar e Não cobrar (não têm no Field: lista, item 5). Rodapé
  com previsto × executado.
- **Produtos.** Os itens de produto do catálogo e os materiais (previstos e usados em campo), com "Adicionar".
  Rodapé com previsto × executado.
- **Orçamentos.** Os orçamentos ligados, Vincular, Criar e Remover, e o "orçamento a fazer".
- **Despesas.** As despesas de campo, com custo aprovado e o link.
- **Movimentações.** Uma linha do tempo dos movimentos de estoque da OS (separado, levado, consumido, devolvido),
  com Conferir, Separar, Devolver a sobra e Solicitar compra no alto (a conferência não tem no Field: lista,
  item 4).
- **Vínculos (pergunta 10).** Como no Field: a lista, o filtro por tipo e "Adicionar vínculo", que liga a OS a
  outro registro (outra OS, orçamento, contrato, obra, pedido). Na mesma lista aparecem as ligações que o Frivo
  já tem: contrato, PMOC, obra, orçamento de origem, pedido do cliente, conversa do WhatsApp, pedidos de compra,
  retorno combinado e OS de origem, cada uma com link. Os tipos exatos que o Field oferece vêm com os prints da
  próxima ronda.
- **Cobrança.** Medições, faturas, NFS-e e contas a receber, com Faturar, Gerar medição e Emitir NFS-e. Não tem
  no Field: fica numa aba no fim até o Edione confirmar (lista, item 2).

**Banco (vínculo livre):**

```sql
CREATE TABLE IF NOT EXISTS os_vinculos (
  id text PRIMARY KEY, empresa_id text NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  ordem_servico_id text NOT NULL REFERENCES ordens_servico(id) ON DELETE CASCADE,
  tipo text NOT NULL, ref_id text NOT NULL,
  criado_por_id text, criado_em timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS os_vinculos_chave ON os_vinculos (ordem_servico_id, tipo, ref_id);
```

Cada vínculo é conferido no servidor: o registro ligado tem de ser da mesma empresa.

**Diferença escrita.** O Field separa serviço de produto. O Frivo também tem as linhas livres, que não são nem uma
coisa nem outra: ficam em Serviços.

**Testes.** A separação de cada item na aba certa, o número de cada aba e o vínculo recusado entre empresas.

Os prints do Field com estas abas preenchidas (pedidos em `perguntas.md`) podem mudar detalhes desta parte.

## Parte 6. Comentários e Histórico

**Comentários (pergunta 11).** Como no Field, duas conversas:
- **Comunicação interna:** a conversa de hoje com o técnico, com "Comentar para", o Responder de hoje e até 10
  anexos de 2 MB por comentário.
- **Comunicação externa:** com o cliente. O cliente vê no Portal do cliente, no chamado, e recebe por e-mail. O
  que se escreve aqui sai da empresa: o campo avisa isso antes de enviar.

A conversa entre as equipes fica ao lado, até o Edione confirmar (lista, item 7). No celular, uma chave escolhe a
conversa.

**Banco (comentários).** A comunicação externa é um canal novo da mesma tabela (`canal = 'EXTERNO'`; a coluna já é
texto, então não muda o banco). Os anexos vão numa tabela nova, porque hoje cada comentário tem uma foto só:

```sql
CREATE TABLE IF NOT EXISTS os_comentario_anexos (
  id text PRIMARY KEY, empresa_id text NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  comentario_id text NOT NULL REFERENCES os_comentarios(id) ON DELETE CASCADE,
  nome text NOT NULL, tipo text NOT NULL, tamanho integer NOT NULL, chave_arquivo text NOT NULL,
  criado_em timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS os_comentario_anexos_comentario ON os_comentario_anexos (comentario_id);
```

**Histórico.**
- Agrupado por dia: quem, o quê e quando.
- Nas edições, um quadro "Antes" e um "Depois" com os campos que mudaram.
- Os envios do relatório entram na lista, com os destinatários.
- Os filtros de hoje ficam (Tudo, Atendimento, Valores, Sistema).

**Banco (histórico).** O que mudou, em cada linha do histórico:

```sql
ALTER TABLE os_historico ADD COLUMN IF NOT EXISTS alteracoes jsonb;
```

Uma lista com o campo, o valor de antes e o de depois. As linhas antigas ficam com a coluna vazia e aparecem como
hoje. Passam a ser gravadas as edições que hoje não entram no histórico: descrição, prioridade, observações,
responsável, prazo, e o início e a conclusão ajustados à mão.

**Testes.** A comparação de antes e depois (quais campos entram, como cada um é escrito), o agrupamento por dia, o
limite de 10 anexos de 2 MB e quem vê a comunicação externa (o cliente só a dele).

## Parte 7. Compartilhar, Exportar em PDF e o relatório do cliente

**Compartilhar.** Uma janela com duas partes:
- **A OS:** o relatório do cliente (`/relatorio/os/[token]`), por E-mail, WhatsApp ou Copiar link. Quando a
  empresa usa a revisão, o botão leva antes ao "Revisar e enviar" de hoje (não tem no Field: lista, item 9).
- **Link de assinatura:** o aceite (`/relatorio/aceite/[token]`), por E-mail, WhatsApp ou Copiar link, e
  "Colher a assinatura na hora".

**Exportar em PDF.** Gera o PDF do relatório da OS inteira.

**Mais opções.**
- Os do Field: Imprimir, Arquivar atividades e Abrir relatório.
- No lugar do "Exportar para o sistema financeiro" do Field: Faturar, Faturar o saldo, Gerar medição, Emitir
  NFS-e e Ver a fatura (os que valem para a situação da OS), até o Edione confirmar (lista, item 2).
- Editar a OS (enquanto existir).
- Ajustar o status à mão e Cancelar a OS, que não têm no Field (lista, item 14).

**Relatório do cliente.** A ordem do Field:
1. cabeçalho com a marca da empresa, número e tipo, e o seletor de idioma (português, inglês, espanhol);
2. Resumo (quando há, parte 8);
3. Dados do cliente e Localização;
4. Informações complementares (identificador, prazo);
5. Descrição do serviço;
6. Atendimento de cada atividade, com data, início, fim, duração, responsável e descrição da conclusão;
7. Formulários, que abrem e fecham (só os visíveis e não arquivados);
8. a linha de totais: serviços + produtos = total (pergunta 13);
9. Anexos com legenda;
10. Assinatura.

**Idioma (pergunta 12).** Como no Field: o seletor troca os títulos e os rótulos do relatório e do PDF. O texto
escrito pela equipe (descrição, conclusão, respostas) sai como foi escrito.

**Testes.** A soma da linha de totais (igual à dos itens executados da OS) e os rótulos nos três idiomas.

## Parte 8. Dados novos

Respostas 4, 5, 6 e 8, e o Tipo de OS do Field.

**Resumo da OS (pergunta 4).** Como no Field, o resumo aparece pronto:
- Ao abrir a OS, se não há resumo ou se a OS mudou desde o último (atividade concluída, descrição editada,
  adicional decidido), a IA do Frivo faz um novo com o que a OS tem (descrição, atividades, conclusões,
  adicionais) e grava o texto. Enquanto faz, o card mostra "Gerando o resumo".
- "Refazer" gera de novo; se alguém editou o texto à mão, pergunta antes. O lápis edita, e a edição à mão não é
  trocada sozinha.
- "Mostrar mais" abre o texto inteiro. Sai no relatório do cliente.
- Na Descrição, "Reescrever com IA" usa o mesmo serviço da descrição do orçamento.

```sql
ALTER TABLE ordens_servico ADD COLUMN IF NOT EXISTS resumo text;
ALTER TABLE ordens_servico ADD COLUMN IF NOT EXISTS resumo_em timestamp(3);
ALTER TABLE ordens_servico ADD COLUMN IF NOT EXISTS resumo_por_id text;
ALTER TABLE ordens_servico ADD COLUMN IF NOT EXISTS resumo_editado boolean NOT NULL DEFAULT false;
```

**Etiquetas (pergunta 5).** Como no Field: cada empresa cadastra as suas (nome e cor) e, em Dados da OS, marca
quantas quiser, com "+". O nome na tela fica "Marcadores" até o Edione decidir o conflito com a etiqueta do QR
(lista, item 11). Se o nome na tela mudar, as tabelas ficam como estão.

```sql
CREATE TABLE IF NOT EXISTS os_marcadores (
  id text PRIMARY KEY, empresa_id text NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  nome text NOT NULL, cor text NOT NULL, ativo boolean NOT NULL DEFAULT true,
  criado_em timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS os_marcadores_empresa_nome ON os_marcadores (empresa_id, nome);
CREATE TABLE IF NOT EXISTS os_marcador_vinculos (
  ordem_servico_id text NOT NULL REFERENCES ordens_servico(id) ON DELETE CASCADE,
  marcador_id text NOT NULL REFERENCES os_marcadores(id) ON DELETE CASCADE,
  PRIMARY KEY (ordem_servico_id, marcador_id)
);
```

**Classificação (pergunta 6).** Como no Field: um campo em Editar atividade, com uma lista que cada empresa
cadastra. Os valores que a equipe usa vêm com os prints da próxima ronda.

```sql
CREATE TABLE IF NOT EXISTS classificacoes_atividade (
  id text PRIMARY KEY, empresa_id text NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  nome text NOT NULL, ativo boolean NOT NULL DEFAULT true,
  criado_em timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS classificacoes_atividade_empresa_nome ON classificacoes_atividade (empresa_id, nome);
ALTER TABLE atividades_os ADD COLUMN IF NOT EXISTS classificacao_id text REFERENCES classificacoes_atividade(id);
```

**Tipo de OS na OS.** Como no Field: Dados da OS mostra o Tipo de OS com a duração prevista, e a atividade nova
vem com ele. As OS de hoje ficam sem tipo na OS e continuam mostrando os tipos das atividades. Preencher as
antigas seria um UPDATE: só em arquivo separado e com o OK do Edione.

```sql
ALTER TABLE ordens_servico ADD COLUMN IF NOT EXISTS tipo_os_id text REFERENCES tipos_os(id);
```

**"Visualizado em" (pergunta 8).**
- A primeira vez que o colaborador abre a atividade no app.
- Esta tela só mostra. A gravação no app é pedida à sessão do app.

```sql
ALTER TABLE atividades_os ADD COLUMN IF NOT EXISTS visualizada_em timestamp(3);
```

Todo SQL é aditivo, vai em `prisma/sql/` e não tem UPDATE. Se algum dado antigo precisar ser preenchido, o UPDATE
vai num arquivo separado e não é rodado sem o OK do Edione.

## 4. Ordem dos PRs da fase 2

Um PR por parte, nesta ordem, cada um só depois do anterior verde e publicado. A parte 8 pode ir antes da 7 se o
Edione preferir. O que está na lista para confirmar não muda de lugar em nenhum PR antes da resposta dele.

1. Parte 1, o painel, as abas e o topo (o maior ganho de clareza, sem banco).
2. Parte 2.
3. Parte 3.
4. Parte 4.
5. Parte 5 (pode virar dois PRs: Serviços, Produtos e Orçamentos; depois Despesas, Movimentações, Vínculos e
   Cobrança).
6. Parte 6.
7. Parte 7.
8. Parte 8.

A limpeza do componente antigo `components/os/central/cabecalho-os.tsx` (sem uso desde a direção A) fica para
depois da parte 1, que troca o topo de novo.
