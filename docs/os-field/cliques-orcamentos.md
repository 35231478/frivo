# Orçamentos: o que cada clique faz

A continuação de `cliques.md` (a OS aberta) e `cliques-operacional.md` (Atividades) para os Orçamentos, com os prints
op04 (lista), op05 (Geral) e op06 (Itens) do Field como referência. A regra é a mesma: copiar o desenho não basta,
cada botão funciona de verdade e nenhum fica sem ação. O Field vem descrito com palavras nossas; os prints dele não
entram no repositório. Tela de gestão: só no computador, prints em 1366 com a empresa de demonstração (dados
fictícios). O link público do orçamento continua pensado para o celular.

"Ligado" quer dizer conferido de ponta a ponta no navegador e nos testes citados.

## Lista (parte 18a)

Testes: `tests/unit/orcamentos-lista-field.test.ts`. Prints: `prints/parte18-antes-lista-1366.png` (antes),
`prints/parte18-lista-1366.png` e `prints/parte18-chip-situacoes-1366.png` (depois).

### O alto da lista

| Clique | Field | Frivo | Situação |
|---|---|---|---|
| Exportar Excel | Baixa a planilha | Baixa a planilha (CSV com ";", abre no Excel) das linhas da tela: o mesmo período, os mesmos chips, a mesma busca e a mesma ordem, até 5000 linhas. Colunas: Identificador, Cliente, Nome, Situação, Moeda, Serviços, Produtos, Desconto, Total, Validade, Criado em, Criado por, Vendedor e OS gerada. O "Ver só os próprios" do vendedor vale também (`GET /api/orcamentos/exportar`) | Ligado |
| Colunas | Liga e desliga colunas | O menu Colunas da tabela (pesquisar, "Todas as colunas", arrastar, Restaurar padrão), agora no alto, como no Field. Guardado por pessoa | Ligado |
| Atualizar | Carrega a lista de novo | Igual, girando enquanto carrega, sem perder filtros nem página | Ligado |
| Novo orçamento | Abre o orçamento novo | Abre `/orcamentos/novo`. Só para quem pode criar orçamento | Ligado |

### Filtrar por (os chips)

Cada chip abre a lista de opções com marcar e desmarcar e vale na hora (a escolha vai para o endereço: recarregar
ou mandar o link mantém o filtro). Ligado, o chip fica destacado, mostra o que está escolhido e ganha um X que o
limpa. "Limpar", ao lado, desliga todos os chips. Esc e o clique fora fecham a lista do chip.

| Chip | Field | Frivo | Situação |
|---|---|---|---|
| Situações | Escolhe uma ou mais situações | Rascunho, Enviado, Visualizado, Aprovado, Recusado, Vencido, Cancelado e Convertido (o ciclo do Frivo). Mais de uma soma. Sem o chip, o cancelado fica fora da lista, como antes; escolher "Cancelado" traz os cancelados | Ligado |
| Moeda | Escolhe a moeda | O Frivo trabalha só em real: a única opção é "Real (R$)" | Ligado |
| Cliente | Escolhe um ou mais clientes | Igual, com Pesquisar. O link antigo `?clienteId=` continua valendo | Ligado |
| Criado por | Escolhe quem criou | Igual, com Pesquisar: só quem já criou orçamento na empresa | Ligado |
| Etiquetas (do orçamento) | Escolhe uma ou mais etiquetas | **Marcadores**, com Pesquisar: a mesma lista de Configurações › Marcadores da OS. Mais de um soma (com qualquer um deles). Sem marcador cadastrado, a lista diz onde cadastrar (parte 18e) | Ligado |
| Contratante | Escolhe quem contratou | Igual, com Pesquisar: só os clientes que já são contratante de algum orçamento (parte 18e) | Ligado |
| Etiquetas do cliente | Filtra pelas etiquetas do cadastro do cliente | Não aparece: o cadastro de clientes é de outra sessão (ver Pendências) | A fazer |

O que era "Status" e "Cliente" no "Mais filtros" virou chip. No "Mais filtros" ficam o Tipo (comum ou proposta de
contrato) e "Mostrar cancelados".

### Só o Frivo (ficam)

- O período pela criação, com ‹ › e "Todo o período", a busca e o "Mais filtros".
- Os cartões Em aberto, Aprovados, Recusados, Vencidos e Total do período, que filtram ao clicar.
- O indicador Vistorias e orçamentos e o painel de totais embaixo da tabela.
- Na linha: baixar o PDF, enviar por e-mail e WhatsApp, e Cancelar/Reabrir.

### Marcadores e Contratante (parte 18e)

No Field são "Etiquetas" e "Contratante". No Frivo, "Etiqueta" é o adesivo com QR do equipamento (decisão do dono,
10/12), então as etiquetas do orçamento se chamam **Marcadores** e usam a mesma lista dos marcadores da OS
(Configurações › Marcadores). O **Contratante** é outro cliente cadastrado que contrata e paga o serviço feito no
cliente do orçamento (ex.: a administradora do condomínio). SQL aditivo:
`prisma/sql/2027-05-31_orcamento_marcadores_contratante.sql` (rodar antes do merge).
Prints: `prints/parte18e-antes-lista-1366.png`, `prints/parte18e-antes-geral-1366.png` (antes),
`prints/parte18e-marcadores-1366.png`, `prints/parte18e-contratante-busca-1366.png`, `prints/parte18e-contratante-1366.png`,
`prints/parte18e-lista-chip-marcadores-1366.png`, `prints/parte18e-lista-chip-contratante-1366.png` (depois).

| Clique (aba Geral) | O que acontece | Situação |
|---|---|---|
| Marcadores › + Adicionar | Abre a lista da empresa com Pesquisar e "Gerenciar marcadores" (vai para Configurações › Marcadores) | Ligado |
| Marcar ou desmarcar na lista | Grava na hora (PUT `/api/orcamentos/[id]/marcadores`); a pílula aparece ou some | Ligado |
| X da pílula | Tira o marcador na hora | Ligado |
| Contratante › Definir / Trocar | Abre a busca de clientes, sem o próprio cliente do orçamento; escolher grava na hora | Ligado |
| Contratante › Tirar | Volta a "O próprio cliente" | Ligado |
| Contratante › Cancelar | Fecha a busca sem gravar | Ligado |

Regras:

- Só com Orçamentos › Editar, na empresa da sessão (outra empresa: 404). Vale em qualquer situação, mesmo vencido: não muda valor nem o que o cliente vê.
- Marcador de outra empresa, ou desativado que não estava no orçamento, é recusado. O que já estava continua mesmo desativado depois.
- O contratante nunca é o próprio cliente, nem cliente de outra empresa.
- Cada mudança entra na linha do tempo ("Marcadores alterados" e "Contratante alterado", com o antes e o depois).
- Apagar o marcador tira o vínculo; apagar o cliente contratante só limpa o campo.
- Junto: a busca de clientes (`components/ui/cliente-combobox.tsx`) achava todo cliente com CNPJ quando o texto não tinha número. Agora compara o documento só quando há número.

## Orçamento aberto (parte 18b)

Testes: `tests/unit/orcamento-painel-field.test.ts`. Prints: `prints/parte18-antes-orcamento-1366.png` (antes: a
página inteira, sem abas) e `prints/parte18b-*-1366.png` (depois: Geral, Itens, Anexos, Histórico, Mais ações e
Compartilhar), com um orçamento vencido da empresa de demonstração.

### Entrar, sair e voltar

| Ação | Field | Frivo | Situação |
|---|---|---|---|
| Abrir (clique no código ou na linha) | Abre por cima da lista | Igual: a lista fica montada por baixo, com os chips, a página e a rolagem | Ligado |
| Link direto `/orcamentos/<id>` (e-mail, aviso, sino) | — | Abre no mesmo painel, com a lista por baixo; o X leva à lista | Ligado |
| X do topo | Fecha e volta à lista | Igual: aberto pela lista, volta a ela como estava; aberto por link, vai à lista | Ligado |
| Esc | — | Fecha o orçamento, como o X. Não fecha com menu, janela ou lista de opções por cima (fecha o de cima), nem com o foco num campo | Ligado |
| Clique no fundo escuro | — | Fecha, como o X | Ligado |
| Voltar do navegador | Volta à lista | Igual | Ligado |
| Trocar de aba | Clica no nome | Igual; a aba vai para o endereço (`?aba=itens`), sem criar um passo a mais no histórico | Ligado |
| Novo orçamento (da lista) | — | Abre a página de criação no lugar da lista, sem painel | Ligado |

### Topo

| Clique | Field | Frivo | Situação |
|---|---|---|---|
| Lápis no círculo | Edita | Abre a edição (`/orcamentos/<id>/editar`) no rascunho, para quem pode editar. Fora do rascunho, apagado, com o motivo (no vencido: "use Reabrir para editar") | Ligado |
| Atualizado em | Data e hora da última mudança | Igual | Ligado |
| Reabrir | Reabre o expirado | Volta para Rascunho, pergunta antes. Vale para enviado, visualizado, vencido e recusado (PUT da situação) e para o cancelado (reativa). Apagado, com o motivo, no rascunho, no aprovado (já virou OS e cobrança) e no convertido | Ligado |
| Mais ações › Editar | — | O mesmo do lápis | Ligado |
| Mais ações › Gerar PDF ou imprimir | Exporta | Abre a impressão do documento do cliente, em outra aba | Ligado |
| Mais ações › Abrir o link do cliente | — | Abre o link público, como o cliente vê | Ligado |
| Mais ações › Cancelar orçamento | Cancela | Pergunta e cancela (nada é apagado; o Reabrir desfaz). Só com Orçamentos › Excluir; apagado no cancelado e no convertido | Ligado |
| Compartilhar | Janela de envio | Janela "Compartilhar orçamento": Enviar por e-mail, WhatsApp, Copiar link, Gerar PDF e, do Frivo, "Cliente aprovou" e "Cliente recusou" registrados pela equipe e "Voltar para rascunho". No vencido, só o PDF e o Voltar para rascunho, com o aviso | Ligado |

### Abas

| Aba | Field | Frivo | Situação |
|---|---|---|---|
| Geral | Dados do orçamento à esquerda (Identificador, Nome, Situação, Data de expiração, Modelo, Descrição) e Dados do cliente à direita (Cliente, Localização, Moeda, Ordem de serviço) | Igual, com Criado por e o Vendedor (Trocar). Embaixo, do Frivo: "Documento do cliente", Gerar obra, Contrato e Compras, cada um como antes (Gerar OS e Faturar foram para as abas Ordem de serviço e Cobrança, parte 18d). "Nasceu da vistoria" leva à OS de onde o orçamento veio | Ligado |
| Itens (com o número de linhas, despesas incluídas) | Produtos, Serviços e Despesas | Igual: as três tabelas e, embaixo, Subtotal, Desconto e Total (parte 18c, abaixo) | Ligado |
| Anexos (com o número) | Arquivos do orçamento | Os anexos e as fotos da OS (Adicionar no rascunho) | Ligado |
| Histórico | O que aconteceu | "Andamento da proposta": criado, enviado, visualizado, aprovado ou recusado ou vencido, e a linha do tempo dos eventos | Ligado |

### Vencido travado

Passou da validade sem resposta: no rodapé do painel, preso, "Este orçamento expirou e não pode mais ser editado.".
Nada se edita até o Reabrir: o lápis e o Editar ficam apagados com o motivo, as linhas perdem o lápis, as opções do
documento e os anexos travam (também no servidor: a rota das opções recusa o vencido). O link do cliente já não aceita
aprovar nem recusar, e o envio já era recusado.

## Itens em Produtos, Serviços e Despesas (parte 18c)

A aba Itens deixou de mostrar o documento interno e ficou como a do Field: Produtos, Serviços e Despesas, cada um com
a sua tabela e o subtotal, e o fecho Subtotal, Desconto e Total. O ISS, quando há, aparece em linha própria (é a tela
do escritório; no documento do cliente ele vem embutido nos preços, como sempre). O documento do cliente continua no
"Gerar PDF ou imprimir" e no link. Prints: `prints/parte18c-antes-itens-1366.png` (antes),
`prints/parte18c-itens-1366.png`, `prints/parte18c-adicionar-despesa-1366.png` e `prints/parte18c-despesa-salva-1366.png`.

| Clique | Field | Frivo | Situação |
|---|---|---|---|
| Incluir produto | Adiciona produto | Abre o formulário do orçamento (catálogo, materiais, preço de tabela), só no rascunho | Ligado |
| Incluir serviço | Adiciona serviço | O mesmo formulário, só no rascunho | Ligado |
| Lápis da linha (produto ou serviço) | Edita o item | "Editando este item do orçamento": descrição, quantidade, preço e observação só neste orçamento | Ligado |
| Adicionar despesa | Adiciona despesa | Janela com descrição, quantidade, valor unitário e observação; mostra o total antes de gravar. Grava e refaz o total (conferido: 2 × R$ 85,00 → total de R$ 890,00 para R$ 1.060,00) | Ligado |
| Lápis da despesa | Edita a despesa | Edita só o que mudou; "Remover despesa" pergunta antes | Ligado |
| Subtotal, Desconto, Total | Fecho | Subtotal = produtos + serviços + despesas; Desconto = o dos grupos; Total = o total geral | Ligado |

Regras:

- A despesa soma no total **como veio**: sem desconto e sem ISS.
- Só no rascunho, com Orçamentos › Editar (a mesma trava das linhas); o vencido fica sem lápis e sem incluir até o Reabrir.
- No documento do cliente, no PDF e no link (legível no celular), as despesas saem na tabela "Despesas", depois dos produtos.
- Na fatura do orçamento, cada despesa vira uma linha "Despesa — ...". O total fecha no total geral.
- A OS gerada leva só serviços e produtos; a despesa é cobrada pela fatura do orçamento.
- O Exportar Excel ganhou a coluna Despesas.
- Tabela nova `orcamento_despesas` e coluna `orcamentos.total_despesas`: SQL aditivo
  `prisma/sql/2027-05-31_orcamento_despesas.sql`, para rodar antes do merge. Os orçamentos de antes ficam com zero despesa e o
  mesmo total.

## Aprovado vira OS e cobrança (parte 18d)

Operacional e financeiro num sistema só: aprovou, a OS e a conta a receber nascem sozinhas, sem digitar de novo.
Prints: `prints/parte18d-os-1366.png`, `prints/parte18d-cobranca-1366.png`, `prints/parte18d-historico-1366.png`.

| Clique | O que acontece | Situação |
|---|---|---|
| Cliente aprova no link (página pública) | Grava Aprovado, avisa o responsável e, no mesmo pedido, gera a OS (gerar-os-server) e a cobrança (faturar-server) | Ligado |
| Aprovar pelo escritório (perm. aprovar) | Mesmo caminho; a resposta traz o que foi gerado | Ligado |
| Aba **Ordem de serviço** (com o número) | As OS vinculadas, com link; o Gerar OS manual continua ali para mais uma OS | Ligado |
| Aba **Cobrança** (com o número) | A medição e as contas a receber do orçamento; o Faturar manual continua ali | Ligado |
| Histórico | Evento "Gerado na aprovação" com o resumo (ex.: "OS OS-1273 gerada · Cobrança MED-1 gerada") | Ligado |

Regras:

- A OS nasce **sem técnico e sem data**: cai na fila "Sem técnico" do escritório, que agenda como sempre.
- Sem o módulo Ordens, não gera OS; sem o Financeiro, não cobra. O motivo vai para "Gerado na aprovação".
- O que travar (pedido do cliente pendente, material de campo, já faturado) não impede a aprovação: fica anotado e o botão manual resolve depois.
- Já existia OS ou cobrança: não duplica (as duas rotinas já eram idempotentes).
- Proposta de contrato (PMOC) não gera nada sozinha: segue pelo contrato, como antes.
- **Mudou:** antes aprovar não criava conta a receber (Opção A da P2). Agora cria, como pedido.
- Cada passo tem a sua chave em Configurações › Operação › Preferências › "Quando o orçamento é aprovado"
  (`aprovacao_gera_os` e `aprovacao_gera_cobranca`, SQL aditivo `prisma/sql/2027-05-30_aprovacao_gera_os_cobranca.sql`),
  ligadas de fábrica. Quem fatura pela OS ou em partes (Faturar com percentual) desliga "Gerar a cobrança sozinho": a
  OS continua nascendo e o Histórico anota "Desligado em Configurações. Use Faturar.".
  Prints: `prints/parte18d-antes-configuracoes-1366.png` e `prints/parte18d-configuracoes-1366.png`.

| Clique (Configurações) | O que acontece | Situação |
|---|---|---|
| Gerar a OS sozinho (liga/desliga) + Salvar preferências | Grava; a próxima aprovação segue a chave | Ligado |
| Gerar a cobrança sozinho (liga/desliga) + Salvar preferências | Grava; desligada, a aprovação só gera a OS e anota o motivo (conferido: ORC-2417 → OS-1274, sem cobrança) | Ligado |

## Pendências

1. ~~**Orçamento por cima da lista**~~ Feito (parte 18b).
2. ~~**Itens em Produtos, Serviços e Despesas**~~ Feito (parte 18c).
3. ~~**Expirado travado**~~ Feito (parte 18b).
4. ~~**Aprovado vira OS e conta a receber sozinho**~~ Feito (parte 18d).
5. ~~**Etiquetas e Contratante**~~ Feito (parte 18e), como Marcadores e Contratante. Falta só o chip "Etiquetas do cliente", que depende do cadastro de clientes (outra sessão).
