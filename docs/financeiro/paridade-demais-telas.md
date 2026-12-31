# Paridade com o Conta Azul: as demais telas do financeiro

Extrato, Visão de competência, Contas financeiras, Categorias e Centros de custo, e Histórico. Contas a pagar e
Contas a receber têm as suas pastas (`docs/contas-pagar/`, `docs/contas-receber/`).

**A regra do Edione (10/12).** Copiar o desenho não basta: cada botão tem que funcionar de verdade. Em cada tela,
clicar em tudo, entrar e sair, e escrever o que cada clique faz no Conta Azul (CA), o que faz no Frivo e se está
ligado. Nenhum botão fica sem ação. O operacional e o financeiro são um sistema só, nativo e automático; o que só o
Frivo tem fica no lugar natural.

**Os prints do Conta Azul** servem só para olhar e nunca entram no repositório nem em PR (dados reais de outra
empresa, tela de outro produto). Aqui o Conta Azul é descrito com palavras próprias. Os prints do Frivo (`prints/`) são
da empresa de demonstração, com dados fictícios, em 1366 e 390, gerados por `node docs/financeiro/paridade-prints.mjs
<antes|depois> <telas>` contra o servidor local.

**Ordem** (pedido do Edione): Histórico e Contas financeiras primeiro, depois Categorias, e por fim Extrato e
Competência, quando o painel comum "Detalhe do lançamento" (`docs/financeiro/detalhe-do-lancamento.md`, da sessão do
Contas a receber) estiver no master. Esses dois **reusam** o painel; não nasce um segundo.

Legenda da coluna "Ligado": ✅ funciona hoje · 🔧 liga neste trabalho (o PR está na coluna) · ⏳ espera o painel comum
· ❓ pergunta para o Edione (no fim; respondidas em 11/12).

| Parte | Tela | PR | Situação |
|---|---|---|---|
| 5 | Histórico | PR 1 | Feito: a página nova |
| 3 | Contas financeiras | PR 2 | Feito: a página da conta (Editar) e o acerto do saldo |
| 4 | Categorias e Centros de custo | PR 3 | Feito: gaveta de editar e Centros de custo no Financeiro › Cadastros |
| 1 | Extrato | PR 4, 5 e 6 | Menu Ações, a regra da conciliada e o painel comum na receita (PR 5) e na despesa (PR 6) |
| 2 | Visão de competência | PR 5 e 6 | O clique da receita (PR 5) e o da despesa (PR 6) abrem o painel comum |

---

## Parte 1. Extrato de movimentações

**No CA.** Clicar numa linha paga ou recebida abre "Editar pagamento" ou "Editar recebimento", em painel de largura
total por cima da lista. Em cima, o resumo do lançamento: fornecedor ou cliente (link), código de referência,
competência, categoria (lápis), centro de custo (lápis), recorrente, vencimento, parcela, descrição (lápis) e o valor
total, com "Editar lançamento". Se a linha está conciliada, um aviso diz quando e com qual linha do extrato, com o botão
"Desfazer a conciliação"; aí só a descrição e o anexo se editam. Depois, as informações do pagamento (valor da
parcela, data, forma, conta, valor pago, juros, multa, desconto) e o Total pago; por fim Observações, Anexos e
Comprovante. Rodapé: Voltar e "Outras ações" (Emitir recibo).

| Clique | CA | Frivo hoje | Ligado |
|---|---|---|---|
| Linha paga/recebida | Painel "Editar pagamento/recebimento" por cima da lista | Receita: o painel comum "Detalhes da receita" por cima do extrato (`?conta=ID`; Esc, X e Voltar voltam para o extrato). Despesa: o painel comum "Detalhes da despesa" (`?despesa=ID`) | ✅ receita (PR 5); ✅ despesa (PR 6) |
| Linha em aberto | Painel de detalhe do lançamento | Igual à linha paga | ✅ receita (PR 5); ✅ despesa (PR 6) |
| Linha de transferência | Painel da transferência | Gaveta da transferência | ✅ |
| Lápis de categoria, centro e descrição (no painel) | Edita só aquele campo, no lugar | Os lápis do painel comum | ✅ receita (PR 5); ✅ despesa (PR 6) |
| Aviso "Desfazer a conciliação" | Desfaz e libera a edição | No Editar da linha conciliada: o aviso e o botão "Desfazer a conciliação" (pede confirmação; depois o Editar volta a abrir o formulário inteiro) | ✅ PR 4 (no painel comum, quando ele entrar) |
| Emitir recibo (no painel) | Gera o recibo | O "Emitir recibo" do painel comum | ✅ receita (PR 5) |
| Ações › Editar lançamento | Abre o formulário; conciliado, só descrição e anexo | Abre o detalhe (receita ou despesa) com o Editar empilhado por cima; Voltar cai no detalhe (PR 6). **Conciliado:** tela cheia "Editar pagamento" ou "Editar recebimento", com o aviso, a baixa travada, o lápis da descrição e os anexos | ✅ PR 4 |
| Ações › Desfazer conciliação | Desfaz | Desfaz, com confirmação; o item só aparece na linha conciliada | ✅ |
| Ações › Ver comprovante | Abre o comprovante da baixa | Aparece quando o pagamento tem comprovante; abre o arquivo numa aba nova (só da empresa de quem pede). A receita não guarda comprovante na baixa, então o item não aparece nela | ✅ PR 4 |
| Ações › Ver detalhes do lançamento | Abre o painel de detalhe | Abre o painel comum da despesa (`?despesa=ID`) ou o da receita (`?conta=ID`) | ✅ PR 4; o painel comum: PR 5 (receita) e PR 6 (despesa) |
| Ações › Clonar lançamento | Abre a Nova com os dados copiados | Abre a Nova despesa/receita já preenchida (contato, descrição, valor, categoria, centro, rateio, conta, vencimento); só grava ao Salvar | ✅ PR 4 |
| Ações › Excluir lançamento | Exclui com confirmação | Exclui de vez, com motivo e com as parcelas, na receita e na despesa. A janela mostra o que impede: baixa, conciliação, boleto, nota, mês fechado ou origem (compra, folha, OS) | ✅ |
| Nova ▾, Relatórios ▾, Exportar, Imprimir, Importar ▾ | Cada um faz o seu | Nova ▾, Relatórios ▾, Exportar e Imprimir funcionam; Importar fica na conta (Contas financeiras › Importar) | ✅ |
| Período, Pesquisar, Conta, Mais filtros, Limpar filtros, cards | Filtram | Filtram | ✅ |
| Seleção e Ações em lote | Lote | Lote (Excluir) | ✅ |

**Feito no PR 4 (menu Ações da linha, sem esperar o painel).** O menu de receita e despesa tem os itens do CA, na
mesma ordem: Editar lançamento, Desfazer conciliação (só na conciliada), Ver comprovante (só no pagamento com
comprovante), Ver detalhes do lançamento, Clonar lançamento e Excluir lançamento. A regra da linha conciliada vale na
tela e no servidor (`lib/financeiro/lancamento-conciliado.ts`): enquanto a baixa está conciliada com o extrato do
banco, a despesa e a receita só trocam a descrição (os anexos ficam no detalhe da conta, que não mexe no valor). A
despesa já paga, que antes não se editava, também troca a descrição quando está conciliada, como no CA. Testes:
`tests/unit/extrato-acoes-linha.test.ts` e `tests/unit/extrato-acoes-linha-pg.test.ts` (PostgreSQL de verdade).

| Antes (1366) | Depois (1366) |
|---|---|
| ![](prints/antes-extrato-acoes-1366.png) | ![](prints/depois-extrato-acoes-1366.png) |

| Antes (390) | Depois (390) | Editar conciliado (1366) | Editar conciliado (390) |
|---|---|---|---|
| ![](prints/antes-extrato-acoes-390.png) | ![](prints/depois-extrato-acoes-390.png) | ![](prints/depois-extrato-conciliado-1366.png) | ![](prints/depois-extrato-conciliado-390.png) |

## Parte 2. Visão de competência

**No CA.** Um lançamento por linha, na data de competência. Clicar num lançamento financeiro abre o **mesmo** painel
"Detalhes da despesa" ou "Detalhes da receita" do pagar e do receber (com "Informações detalhadas do pagamento",
"Histórico de solicitações de pagamento", Outras ações e Emitir recibo). Clicar numa venda abre a venda.

| Clique | CA | Frivo hoje | Ligado |
|---|---|---|---|
| Linha de lançamento financeiro | Painel "Detalhes da despesa/receita" | Receita: o painel comum por cima da Competência (`?conta=ID`). Despesa: o painel comum da despesa (`?despesa=ID`) | ✅ receita (PR 5); ✅ despesa (PR 6) |
| Linha de venda | Abre a venda | A linha que veio de OS, orçamento, medição ou contrato tem o link da origem no resumo | ✅ (o lugar natural do Frivo) |
| Ações › Editar lançamento / Excluir lançamento | Formulário / exclusão | Igual; a linha "3x" sai inteira, com as parcelas | ✅ |
| Nova ▾, Relatórios ▾, Exportar, Imprimir | Cada um faz o seu | Igual | ✅ |
| Seleção: Editar lançamento(s), Excluir lançamento(s) | Lote | Excluir em lote | ✅; editar em lote fica para depois do financeiro 100% (decisão 3) |

**Feito no PR 5 (o painel comum).** O clique numa receita do Extrato e da Competência (linha, cartão no celular,
Ações › Ver detalhes e Editar lançamento) abre o painel "Detalhes da receita" do #731 por cima da lista, com o
endereço `?conta=ID` como no Contas a receber: Esc, X, Voltar do painel e o Voltar do navegador fecham e deixam o
extrato onde estava; Ctrl/⌘ + clique ainda abre em outra aba. É o mesmo componente (`DetalheContaReceber`), sem
cópia. A despesa continua indo para a página dela até o painel do pagar (PR C do detalhe) entrar; aí é trocar o
`receitaDaLinha` pelas duas listas. Antes, o clique saía do extrato para o Contas a receber.

| Extrato (1366) | Extrato (390) | Competência (1366) | Competência (390) |
|---|---|---|---|
| ![](prints/depois-extrato-painel-1366.png) | ![](prints/depois-extrato-painel-390.png) | ![](prints/depois-competencia-painel-1366.png) | ![](prints/depois-competencia-painel-390.png) |

**Feito no PR 6 (a despesa no painel comum).** Com o painel do pagar no master (PR C do detalhe, #742), a despesa do
Extrato e da Competência abre o painel "Detalhes da despesa" (`DetalheContaPagar`, o mesmo componente da lista do
pagar, sem cópia) por cima da lista, em vez de ir para a página dela.

- **Endereço:** a despesa vai em `?despesa=ID` (`PARAM_DESPESA`, em `lib/financeiro/detalhe-lancamento.ts`) e a receita
  continua em `?conta=ID`. Nas telas que juntam as duas listas, o id sozinho não diz de qual lista é. O nível de cima
  (`&painel=pagar|editar`) é o mesmo. As regras do voltar são as do painel: Esc, X, Voltar e o voltar do navegador
  fecham um nível e deixam a lista onde estava; Ctrl/⌘ + clique ainda abre a página em outra aba.
- **Ações › Editar lançamento** (receita e despesa, linha não conciliada): abre o detalhe e, por cima, o Editar
  empilhado (PR B2 no receber, PR E no pagar). Voltar cai no detalhe. Se a conta não se edita (a despesa já paga, por
  exemplo), o Editar diz o motivo e o Voltar mostra o detalhe, com o que dá para fazer nela (estornar). A conciliada
  segue abrindo a janela de só descrição e anexos (PR 4).
- **Ver detalhes do lançamento** e o clique na linha ou no cartão do celular: o painel da despesa.
- **Permissão:** a despesa só abre para quem vê o Contas a pagar, como antes.

| Onde | Clique | O que acontece |
|---|---|---|
| Extrato / Competência | Linha ou cartão da despesa | Abre "Detalhes da despesa" por cima (`?despesa=ID`) |
| Extrato | Ações › Ver detalhes do lançamento (despesa) | O mesmo |
| Extrato / Competência | Ações › Editar lançamento (receita ou despesa) | Detalhe + Editar empilhado (`&painel=editar`); Voltar cai no detalhe |
| Painel da despesa | Informar pagamento, Editar, Estornar, Cancelar, lápis | Os do painel do pagar (PR C, D e E); ao gravar, o extrato recarrega |
| Painel da despesa | Esc, X, Voltar, voltar do navegador | Fecha um nível; o extrato fica onde estava |
| Linha da despesa | Ctrl/⌘ + clique | Abre a página da despesa em outra aba |

Prints (1366 e 390, demonstração): `depois-extrato-despesa-{1366,390}.png`, `depois-extrato-despesa-editar-{1366,390}.png`
e `depois-competencia-despesa-{1366,390}.png`. Antes: a despesa saía para a página (`antes-extrato-despesa-*`).

**Achado na varredura (não é deste PR):** ao abrir a Competência e o Extrato no servidor local, o React avisa um erro de
hidratação no cartão do celular (`ResumoLancamento`); acontece igual no master, sem estas mudanças.

## Parte 3. Contas financeiras (PR 2, feito)

**No CA.** A lista: Banco, Nome (com o selo da automação de extrato), Tipo, Conciliações ("N pendências", clicável),
Extrato bancário (Importar; "Automatizar" onde o banco permite), Editar e Excluir. "Editar" abre uma **página** da
conta com dois cartões: "Informações da conta" (tipo, apelido, banco, modalidade) com "Editar informações", e "Saldo
inicial" (o texto do que ele é, o valor e a data) com "Editar saldo inicial". No topo, Ações ▾ (Editar saldo da conta,
Excluir conta) e Voltar.

**No Frivo.** O "Editar" da lista agora abre a página da conta (`/financeiro/contas-financeiras/{id}/editar`), com os
dois cartões, Ações ▾ e Voltar. Os botões dos cartões abrem o cadastro em passos que já existia, cada um no seu passo
(o de dados ou o de saldo); se faltar dado obrigatório no cadastro (agência, conta), ele abre no passo dos dados
primeiro, como na Nova conta. No cartão do saldo, o Frivo mostra também o **saldo de hoje** e o atalho "Ver
movimentações e conciliação" (o detalhe da conta, o lugar natural do extrato). A página pede a mesma permissão da
lista (Fluxo de caixa ou Configurações › gerenciar) e só abre conta da empresa de quem chama.

"Editar saldo da conta" segue a sugestão da pergunta 1: a pessoa informa o saldo de hoje no banco, o Frivo mostra o
saldo inicial novo (o atual mais a diferença) e, ao salvar, grava só o saldo inicial. Nenhum lançamento de ajuste
nasce. Sem data de saldo inicial, o botão leva a "Informar saldo inicial". Sem SQL.

| Clique | CA | Frivo antes | Frivo agora | Ligado |
|---|---|---|---|---|
| Nova conta financeira | Cadastro em passos | Cadastro em passos (gaveta) | Igual | ✅ |
| Pesquisar pelo nome | Filtra | Filtra | Igual | ✅ |
| Linha / nome da conta | — | Abre o detalhe da conta (Conciliações pendentes e Movimentações) | Igual; quem não vê o detalhe vai à página da conta | ✅ (o lugar natural: o extrato da conta) |
| "N pendências" | Abre a conciliação da conta | Selo sem clique | Abre a aba Conciliações pendentes da conta | ✅ |
| Importar | Importa o extrato | Abre a conta com a janela de importar | Igual | ✅ |
| Editar | Página da conta (2 cartões) | Gaveta com o cadastro em passos | A página da conta | ✅ |
| Página › Editar informações | Edita tipo, apelido, banco, modalidade | — | O cadastro em passos, no passo dos dados | ✅ |
| Página › Editar saldo inicial | Edita valor e data | — | O cadastro em passos, no passo do saldo | ✅ |
| Página › Ações › Editar saldo da conta | Acerta o saldo de hoje | Não existe | Saldo de hoje → acerta o saldo inicial pela diferença | ✅ (pergunta 1) |
| Página › Ações › Excluir conta | Exclui | — | Pergunta e exclui; com movimento, oferece Inativar | ✅ |
| Página › Ações › Reativar conta | — | — | Na conta inativa, no lugar de Excluir | ✅ (só o Frivo) |
| Página › Ver movimentações e conciliação | — | — | Abre o detalhe da conta | ✅ (só o Frivo) |
| Página › Voltar | Volta à lista | — | Volta à lista | ✅ |
| Excluir (lista) | Exclui com confirmação | Igual; com movimento, Inativar | Igual (o mesmo código da página) | ✅ |
| Automatizar / selo "Automação ativa: Open Finance" | Liga o extrato automático | Não existe (o Frivo importa OFX) | Igual | Fora por decisão (2) |
| Saldo atual, "(Em branco)", "Saldo de todas as contas" | — (o CA não mostra na lista) | Mostra | Igual | ✅ (só o Frivo; fica) |

Cliques conferidos no navegador (empresa de demonstração): Editar saldo da conta grava e o saldo de hoje passa a
bater; Editar informações e Editar saldo inicial abrem o passo certo; Voltar volta; Excluir conta com movimento
oferece Inativar e a conta fica inativa; Reativar conta reativa.

Prints: antes `prints/antes-contas-{1366,390}.png` e `prints/antes-contas-editar-{1366,390}.png` (a gaveta); depois
`prints/depois-contas-{1366,390}.png`, `prints/depois-conta-pagina-{1366,390}.png`,
`prints/depois-conta-acoes-1366.png` e `prints/depois-conta-saldo-{1366,390}.png`. Testes:
`tests/unit/conta-financeira-editar.test.ts`.

## Parte 4. Categorias financeiras e Centros de custo (PR 3, feito)

**No CA.** Abas "Categorias de receita" e "Categorias de despesa"; grupos numerados que abrem e fecham. Cada linha
tem ⊕ (nova subcategoria), lápis (editar numa **gaveta lateral**: Descrição e "Aparecer dentro da categoria";
Cancelar e Editar) e lixeira (só nas subcategorias). No topo, Cadastrar ▾ e Configurar categorias padrão; Pesquisar.
Centros de custo seguem o mesmo padrão, em Financeiro › Cadastros.

**No Frivo.** O lápis (e o ⊕, e o Cadastrar ▾) abre agora uma gaveta lateral, como no CA, com Cancelar e Salvar (ou
Cadastrar) no rodapé; a gaveta guarda o rascunho (pergunta antes de fechar com mudança) e Enter grava. Os campos
seguem os nomes do Frivo ("Nome da categoria", "Grupo"), que são os mesmos da lista e dos relatórios. Centros de custo
ganharam a página em Financeiro › Cadastros, entre Categorias financeiras e Fornecedores: a mesma tela do cadastro
padronizado que já existia em Configurações (lápis abre a gaveta, inativar/reativar, busca, ações em massa). Ver é de
quem está no financeiro; gravar continua com Configurações › gerenciar, e os botões somem para quem não pode.
Configurações › Centros de custo continua (o mesmo cadastro). Sem SQL.

| Clique | CA | Frivo antes | Frivo agora | Ligado |
|---|---|---|---|---|
| Cadastrar ▾ | Categoria de receita/despesa | Categoria e grupo de receita/despesa e "Completar com o plano padrão" | Igual, na gaveta | ✅ |
| Configurar categorias padrão | Janela das categorias padrão | Igual | Igual | ✅ |
| Pesquisar | Filtra | Filtra (e "Mostrar inativas") | Igual | ✅ |
| Abas Receita / Despesa | Trocam | Trocam (e "A classificar", só do Frivo) | Igual | ✅ |
| Seta do grupo | Abre e fecha | Abre e fecha | Igual | ✅ |
| ⊕ no grupo | Nova categoria dentro dele | Igual (janela) | Igual, na gaveta | ✅ |
| ⊕ na subcategoria | Nova subcategoria dentro dela (3º nível) | Não existe: o plano do Frivo tem dois níveis | Igual | Fora por decisão (4) |
| Lápis | Gaveta lateral | Janela no meio da tela | Gaveta lateral | ✅ |
| Gaveta › Cancelar / Salvar | Fecha / grava | (janela) | Fecha / grava; Enter grava; com mudança, pergunta antes de fechar | ✅ |
| Lixeira (subcategoria) | Exclui | Exclui; com uso, inativa | Igual | ✅ |
| Centros de custo no menu Financeiro › Cadastros | Existe | Só em Configurações | Financeiro › Cadastros › Centros de custo | ✅ |
| Centros › Novo / lápis / inativar | Gaveta / gaveta / exclui | (Configurações) | Gaveta / gaveta / inativa (com o impacto antes) | ✅ |

Cliques conferidos no navegador (empresa de demonstração): o lápis abre a gaveta, Salvar grava e fecha, Enter grava,
Cancelar fecha, o ⊕ abre a gaveta com "Cadastrar"; em Centros de custo, "Novo centro de custo" abre a gaveta.

Prints: antes `prints/antes-categorias-{1366,390}.png`, `prints/antes-categoria-editar-{1366,390}.png` (a janela) e
`prints/antes-centros-{1366,390}.png` (Configurações); depois `prints/depois-categorias-{1366,390}.png`,
`prints/depois-categoria-editar-{1366,390}.png` (a gaveta) e `prints/depois-centros-{1366,390}.png`. Testes:
`tests/unit/categorias-centros-paridade.test.ts` e o menu em `tests/unit/fluxo-extrato-f12-menu-ui.test.ts`.

## Parte 5. Histórico (PR 1, feito)

**No CA.** Financeiro › Histórico, com Período (mês) e "Pesquisar no período selecionado". Colunas: Data e hora (ordena),
Usuário (quem fez; o próprio sistema nas ações automáticas), Ação ("Adicionou o pagamento …", "Editou a baixa do
recebimento …", "Baixou o recebimento …") e Valor. Somente leitura.

**No Frivo.** A página não existia. Agora existe em Financeiro › Histórico, depois do Fluxo de caixa (a ordem do CA),
com a permissão do Extrato (Fluxo de caixa: mostra receitas e despesas juntas). Isolada por empresa.

**Sem duplicar dado.** Não há tabela de histórico: cada linha sai de um registro que já existe
(`lib/financeiro/historico-server.ts`):

| Linha | De onde sai |
|---|---|
| Adicionou a receita | a própria receita (quem: o evento "Criada" dela) |
| Editou, cancelou, excluiu a receita; boleto; cobrança; perda; renegociação; anexo | os eventos da receita (os de baixa e estorno ficam de fora: já têm linha pelo recebimento) |
| Informou / estornou o recebimento | os recebimentos (o valor que entrou: baixa + juros − desconto) |
| Adicionou a despesa | a própria despesa |
| Editou / excluiu a despesa | a linha do tempo da despesa |
| Informou / estornou o pagamento | os pagamentos |
| Conciliou / desfez a conciliação | as conciliações |
| Adicionou / excluiu a transferência | as transferências |

Do lado da despesa faltava o "quem" e a edição, que o receber já tinha. O SQL `prisma/sql/2027-05-26_historico_financeiro.sql`
(só aditivo) cria `contas_pagar.criado_por_id`, `pagamentos_conta_pagar.usuario_id` e a tabela `conta_pagar_eventos`,
com o mesmo desenho de `conta_receber_eventos` (EDITADA e CANCELADA). As rotas da despesa gravam quem: Nova despesa
(também a repetição), Editar (o que mudou; sem mudança, nada), Excluir (o motivo), Informar pagamento, lote (baixa,
vencimento, valor, conta, cancelar) e a conciliação. O que já existia fica vazio e aparece como "Frivo".

| Clique | CA | Frivo | Ligado |
|---|---|---|---|
| Período ‹ › e o mês | Troca o mês | Troca o mês (e os atalhos e o período personalizado de todas as listas) | ✅ |
| Pesquisar no período selecionado | Filtra | Filtra no usuário, na ação e no detalhe, sem acento | ✅ |
| Cabeçalho "Data e hora" | Ordena | Ordena (a mais recente primeiro) | ✅ |
| Linha | Nada (somente leitura) | Abre o lançamento (receita ou despesa), para quem pode abrir; transferência não abre | ✅ (só o Frivo) |
| Detalhe embaixo da ação | Não tem | O que mudou, o motivo do estorno/exclusão, a linha do banco | ✅ (só o Frivo) |
| Paginação | Rola | Páginas | ✅ |

Prints: `prints/depois-historico-{1366,390}.png`, `prints/depois-historico-busca-1366.png` (antes, a página não
existia). Testes: `tests/unit/financeiro-historico.test.ts` (regras), `tests/unit/historico-financeiro-pg.test.ts`
(rotas de verdade num PostgreSQL), `tests/unit/sql-historico-financeiro.test.ts` (o SQL, três vezes, contra o Prisma).

---

## Parte 6. Nova receita/despesa e Editar: "Descartar edições?" (print do CA de 11/12)

No CA, o Esc no formulário do lançamento pergunta "Descartar edições?". O Parcelamento (À vista, 1x, 2x… até 48x)
o Frivo já tinha, no mesmo lugar (Condição de pagamento).

| O que se faz | Conta Azul | Frivo antes | Frivo agora |
|---|---|---|---|
| Esc com algo digitado | "Descartar edições?" | Nada | "Descartar edições?", com Continuar editando e Descartar |
| Esc sem nada digitado | Sai | Nada | Sai (o mesmo do Voltar) |
| Esc com um menu, lista, calendário ou janela aberta | Fecha só ela | Fecha só ela | Fecha só ela (não sai da tela) |
| Voltar, ‹ do título, voltar do navegador ou link do menu, com algo digitado | Pergunta | "Sair sem salvar?" | "Descartar edições?" (o mesmo aviso, com o texto do CA) |
| Descartar | Sai sem gravar | — | Sai para a tela de onde veio, sem gravar |
| Continuar editando | Fica | — | Fica, com o que foi digitado |

Vale na Nova receita, na Nova despesa e no Editar despesa (as páginas). As outras telas do Frivo continuam com
"Sair sem salvar?". O Editar empilhado no detalhe (`?painel=editar`) não muda aqui: o Esc e o Voltar fecham o
painel como antes.

Conferido no servidor local (1366): Esc com a descrição digitada mostrou a pergunta; Continuar editando ficou com
o texto; Voltar › Descartar foi para Contas a pagar; Esc sem nada digitado saiu; Esc com o menu do Salvar aberto só
fechou o menu. Nenhum erro no console.

Prints: `prints/antes-despesa-descartar-1366.png` e `prints/depois-despesa-descartar-1366.png`. Testes:
`tests/unit/lancamento-descartar-ui.test.ts`.

---

## Parte 7. A mesma ação nas cinco telas (30/12)

Conferido no código e no navegador, nas telas Contas a receber, Contas a pagar, Extrato, Competência e Conciliação. A
regra é uma só: a ação faz a mesma coisa, com as mesmas travas e o mesmo registro no histórico, de onde quer que se abra.

| Ação | Como é em todas | O que divergia |
|---|---|---|
| Editar | O detalhe com o Editar por cima. **Conciliada:** só a descrição e os anexos, com o aviso e o "Desfazer a conciliação" | Só o Extrato abria assim. As outras abriam o formulário inteiro e a recusa vinha ao salvar |
| Excluir | Sai das listas e dos totais, com motivo. O parcelado sai inteiro. A janela mostra o que impede | Contas a pagar só cancelava, na linha e no lote. "Desfazer e excluir" da Conciliação só cancelava a despesa |
| Excluir com nota de produto | A NF-e emitida impede, como a NFS-e | O lote do receber e a Conciliação só olhavam a NFS-e |
| Estornar | Na linha e no detalhe, com motivo. No lote, só confirma | O lote do Extrato exigia motivo |
| Duplicar | "Clonar lançamento" na linha e no detalhe, na receita e na despesa | O detalhe da receita não tinha |
| Anexar | O histórico guarda quem anexou e quem removeu | A despesa não guardava |
| Recorrência | Editar e Cancelar perguntam o alcance: só esta, ou esta e as próximas. Excluir pergunta também: esses dois ou todas (D-70) | O Excluir tirava só a ocorrência aberta, sem perguntar |

A Competência tem só Editar e Excluir no menu da linha, como no Conta Azul. As outras ações ficam no detalhe.

"Cancelar" continua em Contas a receber e a pagar: é do Frivo, deixa a conta na lista com a situação Cancelado e pode
ser reaberta. O Excluir de Contas a pagar substitui a resposta 8 de `docs/contas-pagar/perguntas.md`.

**D-70. Excluir uma ocorrência de lançamento recorrente (decidida em 30/12).** O Excluir pergunta o alcance, na receita e
na despesa, nas cinco telas:

| Alcance | O que sai | A repetição |
|---|---|---|
| Só esta | A ocorrência aberta | Continua. O mês excluído não nasce de novo |
| Esta e as próximas em aberto | Ela e as seguintes, inclusive as canceladas | Na despesa, é encerrada |
| Todas as ocorrências | As anteriores também | Na despesa, é encerrada |

- Os dois primeiros têm o texto do Cancelar e do Editar de cada lista. "Todas" existe só no Excluir.
- A que tem baixa, conciliação, nota, boleto em aberto ou mês fechado fica. A janela mostra o motivo antes de confirmar.
- A escolhida precisa poder sair, como no Cancelar. Com baixa, o Excluir recusa e pede o estorno.
- A receita que se repete nasce inteira: nenhuma rotina cria as próximas. Na despesa antiga, sem término, a rotina diária cria.
- Na Conciliação, "Desfazer e excluir" faz a mesma pergunta depois do clique.
- Em lote, na lista e na Competência, saem só as marcadas.
- Repetição com ocorrência de folha: sem a permissão Folha, a janela não pergunta e exclui só a aberta.

## Perguntas para o Edione (respondidas em 11/12)

O Edione respondeu: valem as quatro sugestões, porque batem com as regras dele ("igual ao Conta Azul"; editar em lote
fica para depois do financeiro 100%).

1. **"Editar saldo da conta"** (Contas financeiras › Ações). O Frivo não cria lançamento de ajuste sozinho. Sugestão:
   a pessoa informa o saldo de hoje do banco e o Frivo acerta o **saldo inicial** pela diferença, mostrando antes o
   saldo inicial novo para confirmar. Nenhum lançamento falso nasce.
2. **Extrato automático (Open Finance)**. O Frivo importa OFX; o automático depende de um contrato com um agregador.
   Sugestão: fica fora agora, sem botão "Automatizar" que não faz nada.
3. **Editar lançamentos em lote na Competência**. Sugestão: as ações em lote do Contas a pagar/receber já cobrem;
   na Competência fica só Excluir.
4. **Terceiro nível de categoria** (⊕ na subcategoria). Sugestão: o plano fica em dois níveis (grupo e categoria),
   como os relatórios do Frivo já somam; sem ⊕ na categoria.

**Decisões (11/12).** 1: o saldo inicial é acertado pela diferença, sem lançamento de ajuste (feito no PR 2). 2: sem
extrato automático e sem o botão "Automatizar" até haver o contrato. 3: na Competência o lote é só Excluir; editar em
lote volta depois do financeiro 100%. 4: o plano de categorias fica em dois níveis.
