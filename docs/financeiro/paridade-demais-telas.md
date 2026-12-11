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
· ❓ pergunta para o Edione (no fim).

| Parte | Tela | PR | Situação |
|---|---|---|---|
| 5 | Histórico | PR 1 | Feito: a página nova |
| 3 | Contas financeiras | PR 2 | A página da conta (Editar) |
| 4 | Categorias e Centros de custo | PR 3 | Gaveta de editar e Centros de custo no Financeiro › Cadastros |
| 1 | Extrato | PR 4 | ⏳ painel comum |
| 2 | Visão de competência | PR 5 | ⏳ painel comum |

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
| Linha paga/recebida | Painel "Editar pagamento/recebimento" por cima da lista | Abre a despesa (página) ou a receita (gaveta do Contas a receber) | ⏳ PR 4: o painel comum |
| Linha em aberto | Painel de detalhe do lançamento | Igual à linha paga | ⏳ PR 4 |
| Linha de transferência | Painel da transferência | Gaveta da transferência | ✅ |
| Lápis de categoria, centro e descrição (no painel) | Edita só aquele campo, no lugar | Não existe (o Editar abre o formulário inteiro) | ⏳ PR 4, no painel comum |
| Aviso "Desfazer a conciliação" (no painel) | Desfaz e libera a edição | Só pelo menu da linha | ⏳ PR 4 |
| Outras ações › Emitir recibo (no painel) | Gera o recibo | O recibo existe no receber (impressão) | ⏳ PR 4 |
| Ações › Editar lançamento | Abre o formulário | Abre a despesa/receita | ✅ (vira o painel no PR 4) |
| Ações › Desfazer conciliação | Desfaz | Desfaz | ✅ |
| Ações › Ver comprovante | Abre o comprovante da baixa | Não existe no menu (o comprovante está no detalhe) | ⏳ PR 4 |
| Ações › Ver detalhes do lançamento | Abre o painel de detalhe | Não existe | ⏳ PR 4 |
| Ações › Clonar lançamento | Abre a Nova com os dados copiados | Não existe | ⏳ PR 4 (o "Duplicar" do formulário comum) |
| Ações › Excluir lançamento | Exclui com confirmação | Exclui/cancela com motivo | ✅ |
| Nova ▾, Relatórios ▾, Exportar, Imprimir, Importar ▾ | Cada um faz o seu | Nova ▾, Relatórios ▾, Exportar e Imprimir funcionam; Importar fica na conta (Contas financeiras › Importar) | ✅ |
| Período, Pesquisar, Conta, Mais filtros, Limpar filtros, cards | Filtram | Filtram | ✅ |
| Seleção e Ações em lote | Lote | Lote (Excluir) | ✅ |

## Parte 2. Visão de competência

**No CA.** Um lançamento por linha, na data de competência. Clicar num lançamento financeiro abre o **mesmo** painel
"Detalhes da despesa" ou "Detalhes da receita" do pagar e do receber (com "Informações detalhadas do pagamento",
"Histórico de solicitações de pagamento", Outras ações e Emitir recibo). Clicar numa venda abre a venda.

| Clique | CA | Frivo hoje | Ligado |
|---|---|---|---|
| Linha de lançamento financeiro | Painel "Detalhes da despesa/receita" | Abre a despesa (página) ou a receita (gaveta) | ⏳ PR 5: o painel comum |
| Linha de venda | Abre a venda | A linha que veio de OS, orçamento, medição ou contrato tem o link da origem no resumo | ✅ (o lugar natural do Frivo) |
| Ações › Editar lançamento / Excluir lançamento | Formulário / exclusão | Igual | ✅ |
| Nova ▾, Relatórios ▾, Exportar, Imprimir | Cada um faz o seu | Igual | ✅ |
| Seleção: Editar lançamento(s), Excluir lançamento(s) | Lote | Excluir em lote | ✅; editar em lote ❓ (pergunta 3) |

## Parte 3. Contas financeiras

**No CA.** A lista: Banco, Nome (com o selo da automação de extrato), Tipo, Conciliações ("N pendências", clicável),
Extrato bancário (Importar; "Automatizar" onde o banco permite), Editar e Excluir. "Editar" abre uma **página** da
conta com dois cartões: "Informações da conta" (tipo, apelido, banco, modalidade) com "Editar informações", e "Saldo
inicial" (o texto do que ele é, o valor e a data) com "Editar saldo inicial". No topo, Ações ▾ (Editar saldo da conta,
Excluir conta) e Voltar.

| Clique | CA | Frivo antes | Ligado |
|---|---|---|---|
| Nova conta financeira | Cadastro em passos | Cadastro em passos (gaveta) | ✅ |
| Pesquisar pelo nome | Filtra | Filtra | ✅ |
| Linha / nome da conta | — | Abre o detalhe da conta (Conciliações pendentes e Movimentações) | ✅ (o lugar natural: o extrato da conta) |
| "N pendências" | Abre a conciliação da conta | Selo sem clique | 🔧 PR 2: abre as Conciliações pendentes |
| Importar | Importa o extrato | Abre a conta com a janela de importar | ✅ |
| Editar | Página da conta (2 cartões) | Gaveta com o cadastro em passos | 🔧 PR 2: a página |
| Página › Editar informações | Edita tipo, apelido, banco, modalidade | — | 🔧 PR 2: a gaveta de hoje, no passo dos dados |
| Página › Editar saldo inicial | Edita valor e data | — | 🔧 PR 2: a gaveta de hoje, no passo do saldo |
| Página › Ações › Editar saldo da conta | Acerta o saldo de hoje | Não existe | 🔧 PR 2 (pergunta 1) |
| Página › Ações › Excluir conta | Exclui | Excluir da lista (com movimento, oferece Inativar) | 🔧 PR 2: o mesmo, na página |
| Página › Voltar | Volta à lista | — | 🔧 PR 2 |
| Excluir (lista) | Exclui com confirmação | Igual; com movimento, Inativar | ✅ |
| Automatizar / selo "Automação ativa: Open Finance" | Liga o extrato automático | Não existe (o Frivo importa OFX) | ❓ pergunta 2 |
| Saldo atual, "(Em branco)", "Saldo de todas as contas" | — (o CA não mostra na lista) | Mostra | ✅ (só o Frivo; fica) |

## Parte 4. Categorias financeiras e Centros de custo

**No CA.** Abas "Categorias de receita" e "Categorias de despesa"; grupos numerados que abrem e fecham. Cada linha
tem ⊕ (nova subcategoria), lápis (editar numa **gaveta lateral**: Descrição e "Aparecer dentro da categoria";
Cancelar e Editar) e lixeira (só nas subcategorias). No topo, Cadastrar ▾ e Configurar categorias padrão; Pesquisar.
Centros de custo seguem o mesmo padrão, em Financeiro › Cadastros.

| Clique | CA | Frivo antes | Ligado |
|---|---|---|---|
| Cadastrar ▾ | Categoria de receita/despesa | Categoria e grupo de receita/despesa e "Completar com o plano padrão" | ✅ |
| Configurar categorias padrão | Janela das categorias padrão | Igual | ✅ |
| Pesquisar | Filtra | Filtra (e "Mostrar inativas") | ✅ |
| Abas Receita / Despesa | Trocam | Trocam (e "A classificar", só do Frivo) | ✅ |
| Seta do grupo | Abre e fecha | Abre e fecha | ✅ |
| ⊕ no grupo | Nova categoria dentro dele | Igual | ✅ |
| ⊕ na subcategoria | Nova subcategoria dentro dela (3º nível) | Não existe: o plano do Frivo tem dois níveis | ❓ pergunta 4 |
| Lápis | Gaveta lateral | Janela no meio da tela | 🔧 PR 3: gaveta lateral |
| Lixeira (subcategoria) | Exclui | Exclui; com uso, inativa | ✅ |
| Centros de custo no menu Financeiro › Cadastros | Existe | Só em Configurações | 🔧 PR 3: a mesma tela, no menu do financeiro |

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

## Perguntas para o Edione

Cada uma com a sugestão; até a resposta, vale a sugestão.

1. **"Editar saldo da conta"** (Contas financeiras › Ações). O Frivo não cria lançamento de ajuste sozinho. Sugestão:
   a pessoa informa o saldo de hoje do banco e o Frivo acerta o **saldo inicial** pela diferença, mostrando antes o
   saldo inicial novo para confirmar. Nenhum lançamento falso nasce.
2. **Extrato automático (Open Finance)**. O Frivo importa OFX; o automático depende de um contrato com um agregador.
   Sugestão: fica fora agora, sem botão "Automatizar" que não faz nada.
3. **Editar lançamentos em lote na Competência**. Sugestão: as ações em lote do Contas a pagar/receber já cobrem;
   na Competência fica só Excluir.
4. **Terceiro nível de categoria** (⊕ na subcategoria). Sugestão: o plano fica em dois níveis (grupo e categoria),
   como os relatórios do Frivo já somam; sem ⊕ na categoria.
