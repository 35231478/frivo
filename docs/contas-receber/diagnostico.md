# Contas a receber: diagnóstico

Fase 1, só documento. Contas a receber do Frivo, tela por tela e ação por ação, contra o que o Conta Azul
faz. Regra desta fase (Edione, 09/12): seguir o Conta Azul de perto, com a mesma ordem, os mesmos campos, o
mesmo caminho e as mesmas opções, mas com a identidade do Frivo. As melhorias próprias ficam para depois do
financeiro concluído. A coluna "Falta" diz o que o Frivo precisa para ficar igual; o como está em
`proposta.md`.

Prints com a empresa de demonstração (dados fictícios, `scripts/vendas/seed-demo.ts`), banco local, master
`ef8d0d60`. Nenhum print do Conta Azul entra aqui.

Legenda da última coluna: **Tela** = só tela; **Banco** = precisa de coluna ou tabela nova (sempre aditiva);
**Já tem** = o Frivo já resolve; **Fora** = não entra (motivo ao lado); **Outra** = é de outra sessão do
financeiro.

## 1. O menu Financeiro

O Conta Azul organiza o financeiro por tarefa do dia: extrato da conta, contas a pagar, contas a receber, uma
tela só de inadimplentes, visão por competência, fluxo de caixa e histórico. O Frivo organiza por grupo
(`components/layout/sidebar.tsx`).

![Menu Financeiro](prints/antes-menu-financeiro-1366.png)

| O que o Conta Azul tem no menu | Frivo hoje | |
|---|---|---|
| Contas a receber | Recebimentos › Contas a receber | Já tem |
| Inadimplentes (tela própria) | Não existe. Há o filtro "Só inadimplentes" em Clientes e os cards "Vencidos" | Fica para depois (resposta 8) |
| Visão de competência | Não existe: não há data de competência | Banco (Parte 1) + Outra |
| Extrato da conta e extrato de movimentações | Não existe. Contas bancárias é só o cadastro | Outra (tesouraria) |
| Contas a pagar, DDA | Pagamentos › Contas a pagar | Outra |
| Fluxo de caixa | Fluxo de caixa | Outra |
| Histórico | Só por conta, na gaveta | Fora: o histórico da conta já responde "quem fez o quê" |
| (não tem) | Medições e Faturamento de contratos, dentro de Recebimentos | O Frivo a mais: a receita nasce do serviço |

## 2. A lista

| 1366, 12 meses | 390, 12 meses |
|---|---|
| ![Lista, 12 meses](prints/antes-lista-12-meses-1366.png) | <img width="240" src="prints/antes-lista-12-meses-390.png"> |

| 1366, mês | 390 |
|---|---|
| ![Lista](prints/antes-lista-1366.png) | <img width="240" src="prints/antes-lista-390.png"> |

A estrutura já segue a mesma ideia (período com setas, busca no período, Mais filtros, cards que filtram, lote).
O que falta é profundidade nas colunas e acabamento.

| O que o Conta Azul faz | Frivo hoje | Falta | |
|---|---|---|---|
| Período com setas e atalhos | `BarraPeriodo`: setas, mês, 12 meses, intervalo, todo o período, pelo vencimento | Nada | Já tem |
| Busca no período | Busca por cliente, descrição e número | Entrar o código de referência (Parte 1) | Tela |
| Filtro de conta bancária na barra, ao lado da busca | Está em Mais filtros, com o nome "Banco": é **texto livre** e procura no campo antigo `banco`, não na conta bancária do cadastro (`conta_bancaria_id`). A conta escolhida no #636 não é achada por ele | Seletor de conta bancária na barra (uma conta, várias ou todas) | Tela |
| Cards Vencidos, Vencem hoje, A vencer, Recebidos, Total do período, que filtram | Os mesmos 5, clicáveis | Acabamento (seção 9) | Já tem |
| Coluna Vencimento | Vencimento | Nada | Já tem |
| Coluna Recebimento (data em que entrou) | Não existe. A data existe (`data_recebimento`) e só aparece na gaveta | Coluna Recebimento | Tela |
| Previsão de recebimento (quando o cliente avisou que paga) | Não existe | Entra (resposta 2) | Banco |
| Resumo do lançamento: "2/3 - descrição" em cima, etiqueta da categoria (ou "2 categorias") e cliente embaixo | Colunas separadas: Nº, Cliente, Descrição (com o link da origem). Categoria existe, oculta. O número da parcela some no corte da descrição | A coluna "Resumo do lançamento", com a parcela no começo | Tela |
| Total e A receber | Valor e Em aberto | Nada | Já tem |
| Situação | Situação, com a mesma paleta de status do sistema | Nada | Já tem |
| Seleção em lote | Caixa por linha e no cabeçalho | Nada | Já tem |
| Escolher colunas | Botão "Colunas" | Nada | Já tem |
| Totais | Painel "Totais do período" no rodapé, e o das marcadas | Vocabulário (seção 9) | Já tem |

## 3. Mais filtros

| 1366 | 390 |
|---|---|
| ![Mais filtros](prints/antes-mais-filtros-1366.png) | <img width="240" src="prints/antes-mais-filtros-390.png"> |

| O que o Conta Azul filtra | Frivo hoje | |
|---|---|---|
| Cliente | Cliente | Já tem |
| Categoria | Categoria | Já tem |
| Centro de custo | Não existe | Tela |
| Data do lançamento (quando foi criada) | Não existe. O período é só pelo vencimento | Tela: o período ganha "por vencimento, por recebimento, por competência, por criação" |
| Forma de recebimento | Forma de pagamento | Já tem |
| Origem (venda, contrato, lançamento manual) | Não existe como filtro, embora a origem esteja gravada e apareça na gaveta | Tela |
| Previsão | Não existe | Banco (resposta 2) |
| (não tem) | Valor de/até, Status, Aviso ao cliente, Mostrar cancelados | O Frivo a mais |
| Conta | "Banco", texto livre | Tela: seletor do cadastro, e sai de Mais filtros para a barra |

## 4. Nova conta a receber

| Vazia | À vista | Parcelado |
|---|---|---|
| ![](prints/antes-vazia-1366.png) | ![](prints/antes-a-vista-1366.png) | ![](prints/antes-parcelado-1366.png) |
| <img width="200" src="prints/antes-vazia-390.png"> | <img width="200" src="prints/antes-a-vista-390.png"> | <img width="200" src="prints/antes-parcelado-390.png"> |

Peças: `app/(dashboard)/financeiro/contas-receber/nova/page.tsx`, `components/financeiro/cobranca-form.tsx`,
`components/financeiro/editor-parcelas.tsx`, `lib/financeiro/parcelas.ts`, `app/api/contas-receber/route.ts`.

### 4.1 Tipos de receita

O Conta Azul abre o botão de nova receita com uma escolha: venda de serviço, venda de produto ou receita
diversa. As duas primeiras levam para a venda com nota; a terceira é o formulário simples.

| Tipo | Frivo hoje | |
|---|---|---|
| Receita avulsa, sem nota | "Nova conta" leva direto ao formulário | Já tem (esta tela) |
| Serviço com nota | Nasce da OS ou do orçamento (botão Faturar, fatura avulsa com NFS-e) ou da medição de contrato | Já tem, em outro caminho |
| Produto com nota | O Frivo não emite NF-e de produto | Fora |

### 4.2 Campo por campo

O Conta Azul divide o formulário em dois blocos: primeiro o que descreve a receita, depois quando e onde o
dinheiro entra.

| O que o Conta Azul pede | Frivo hoje | Falta | |
|---|---|---|---|
| Tela cheia, dois blocos | Coluna estreita (`max-w-3xl`), sem blocos | Os dois blocos e a largura da página | Tela |
| Cliente | Cliente, obrigatório, com busca | Nada | Já tem |
| Data de competência, obrigatória, padrão hoje | Não existe. `ref_ano`/`ref_mes` existem, mas só para a previsão de contrato | Campo obrigatório | Banco |
| Descrição | "Descrição / referência" | Rótulo "Descrição" (a referência ganha campo) | Tela |
| Valor com R$ e máscara | Campo numérico cru, mostra "1850" com as setinhas do navegador | Um campo de dinheiro da casa, o único dali em diante | Tela |
| Categoria, obrigatória, só de receita | Opcional. A lista mistura receita e despesa ("Combustível" numa receita), sem grupos | Obrigatória aqui; plano separado de receita e despesa, com grupos numerados (resposta 5) | Banco |
| Centro de custo | Opcional, no fim | Sobe para junto da categoria | Tela |
| Código de referência (o número que o cliente usa) | Não existe | Campo opcional | Banco |
| Rateio entre categorias e centros de custo | Não existe | Entra (resposta 6) | Banco |
| Consultar cliente no Serasa | Não existe | | Fora: depende de contrato com o Serasa |
| Parcelamento num seletor (à vista, 1x, 2x, 3x…) | Botões À vista / Parcelado, depois um seletor de 2 a 24 (o servidor aceita 48) | Um seletor só, À vista, 1x … 48x | Tela |
| Vencimento, padrão igual à competência | Opcional | Obrigatório, com padrão | Tela |
| 1º vencimento e intervalo em dias | 1º vencimento dentro do editor; parcelas sempre no mesmo dia do mês | Mensal (padrão) ou a cada N dias (resposta 3) | Tela |
| Forma de pagamento | Forma de pagamento | Nada | Já tem |
| Conta de recebimento já com a padrão | "Conta bancária" com a padrão (#636), no fim | Sobe para junto do vencimento | Tela |
| Informar NSU? | Não existe | O campo, só para guardar e mostrar (o Frivo não concilia cartão) | Banco |
| Observações e anexo | Observação. Sem anexo | Abas Observações e Anexo | Banco (anexo) |
| Repetir lançamento: atalhos com as repetições usadas por último e um "Personalizar" (a cada N meses, termina após N vezes); dia fixo de cobrança | Não existe na receita. Existe em contas a pagar, completo: atalhos fixos, Personalizar, dia, prévia, geração com trava, horizonte no cron | A mesma peça na receita | Banco |
| Salvar, e no menu do botão "salvar e repetir com os mesmos dados" e "salvar e abrir outra em branco" | "Cancelar" e "Criar conta a receber" no fim da página | Rodapé fixo; Salvar ▾ com as duas variações | Tela |

### 4.3 Número da parcela e venda recorrente ("1/12")

A pendência não está escrita no repositório, nos PRs nem nas issues. O documento a trata como o pedido
descreve: cada conta gerada mostra o número dela no conjunto.

| Onde | Hoje | Falta |
|---|---|---|
| Parcela, no banco | `parcela_numero` e `parcela_total` existem; número "CR-950/2" | Nada |
| Parcela, no texto | Três formatos: descrição "… — parcela 2/3", rótulo "Parcela 2/3", editor e gaveta "2/3" | Um formato, o "2/3" do Conta Azul, numa função só |
| Repetição | Não existe na receita; na despesa a ocorrência leva só a competência no nome | "3/12" na conta |

### 4.4 Outros achados da tela

1. O seletor "3× de R$ 616,66" mostra o valor da última parcela; a primeira é R$ 616,68.
2. Receber tem parcelar e conta bancária; pagar tem repetir. Já estava na varredura (PROP-FN1).
3. O modal Editar tem só os campos de hoje: competência, código e anexo precisam entrar nele também.
4. No celular, os botões ficam no fim da página, longe do polegar.

## 5. Ações da linha

![Menu da linha](prints/antes-menu-linha-1366.png)

O menu ⋮ tem até 14 itens: Ver detalhes, Editar, Informar recebimento, Parcelar, Renegociar, Desfazer
renegociação, Estornar recebimento, Emitir boleto, Baixar boleto, WhatsApp, e-mail, Emitir recibo, Cancelar,
Excluir (`components/financeiro/conta-receber-acoes.tsx`).

| O que o Conta Azul faz na linha | Frivo hoje | Falta | |
|---|---|---|---|
| Receber (total ou parcial) | Informar recebimento | Nada | Já tem |
| Editar | Editar (modal), com marcar perda | Campos novos (Parte 1) | Tela |
| Menu da linha do Conta Azul | Menu de 14 itens | Seguir o menu de lá quando vier o print (`perguntas.md`) | Tela |
| Renegociar | Renegociar e Desfazer renegociação | Nada | Já tem |
| Cobrança (boleto, envio) | Boleto Inter com Pix, PDF, WhatsApp, e-mail | Nada | Já tem, a mais |
| Recibo | Emitir recibo (PDF) | Nada | Já tem |
| Excluir | Cancelar e Excluir | Nada | Já tem |

O que falta é ordem, não ação:

- 14 itens numa lista só, sem grupos claros; "Enviar cobrança por WhatsApp" quebra em duas linhas centralizadas.
- Itens desabilitados com ⓘ (Emitir recibo antes de receber) ocupam lugar sem servir.
- O nome muda de um lugar para outro: "Informar recebimento" na linha, "Dar como recebido" no lote.

## 6. Ações em lote

![Lote](prints/antes-lote-1366.png)

| O que o Conta Azul faz em lote | Frivo hoje | |
|---|---|---|
| Definir como recebido | "Dar como recebido", com data, forma e conta | Já tem (renomear) |
| Definir como em aberto (desfazer o recebimento) | Só na linha (Estornar recebimento) | Tela |
| Renegociar | Botão na barra, só com contas do mesmo cliente | Já tem (acabamento abaixo) |
| Alterar vencimento | "Editar vencimento", por data ou ±dias | Já tem |
| Alterar previsão | Não existe | Banco (resposta 2) |
| Alterar valor | Não existe | Tela |
| Alterar conta bancária | Não existe | Tela |
| Baixar as cobranças (boletos) | Só na linha | Tela |
| Cancelar | "Cancelar cobranças", com motivo | Já tem (renomear) |

Acabamento da barra: o botão Renegociar aparece sempre, desabilitado, com o aviso laranja "Escolha contas do
mesmo cliente", mesmo quando ninguém quer renegociar. O aviso só deveria aparecer ao tentar.

## 7. Gaveta da conta

| 1366 | 390 |
|---|---|
| ![Gaveta](prints/antes-gaveta-1366.png) | <img width="240" src="prints/antes-gaveta-390.png"> |

A gaveta já mostra mais que o Conta Azul: origem com link, faturas da venda, parcelas do conjunto,
renegociação, recebimentos, itens, documentos e histórico. Falta:

| Falta | |
|---|---|
| Ações: a gaveta só lê. Para receber, editar ou emitir boleto é preciso fechar e abrir o ⋮ da linha | Segue o que o Conta Azul abre ao clicar na receita (print pendente); se for melhoria do Frivo, fica para depois |
| Competência, código de referência, anexos, previsão | Banco (Partes 1 e 2) |
| O valor de uma conta em aberto aparece em verde, a cor de "recebido" | Tela |
| "1/3" na tabela das parcelas e "parcela 1/3" na descrição | Tela (formato único) |

## 8. Relatórios e inadimplentes

O Conta Azul tem, em contas a receber, um menu de relatórios: análise de inadimplentes, relação de contas a
receber e a pagar para imprimir ou baixar, e os relatórios financeiros gerais. E uma tela própria de
inadimplentes no menu.

| O que o Conta Azul tem | Frivo hoje | |
|---|---|---|
| Relação de contas a receber (PDF ou planilha) | Exportar CSV da lista | Tela: relação imprimível e planilha, com os filtros da tela |
| Análise de inadimplentes | Não existe | Fica para depois (resposta 8) |
| Tela de inadimplentes: quem deve, quanto, há quanto tempo | Card "Vencidos" e filtro em Clientes | Fica para depois (resposta 8) |
| Relatórios financeiros (DRE, resultado) | Painel financeiro e fluxo de caixa | Outra |

## 9. Padrão visual e vocabulário

O Edione reclama de telas com cara de amador e de IA. Na lista, o que dá essa cara:

| Achado | Onde |
|---|---|
| Ícone decorativo ao lado do título da página | Cabeçalho |
| Cada card com um ícone de cor diferente (vermelho, laranja, azul, verde, preto) e mais um ⓘ | Cards |
| Valor em verde para conta a vencer: verde é a cor de recebido | Cartão do celular, gaveta |
| No celular, a primeira tela inteira é título, botões, filtros e cards; nenhuma conta aparece | 390 |
| Menu da linha longo, sem grupos, texto quebrado no centro | ⋮ |
| Aviso laranja permanente na barra do lote | Lote |
| Nome da mesma coisa muda: "contas" nos cards, "cobranças" no painel de totais, na paginação e no lote; "Informar recebimento" e "Dar como recebido"; "Editar vencimento" | Lista toda |
| Filtro "Banco" de texto livre num sistema que tem o cadastro de contas bancárias | Mais filtros |

## 10. O que o Frivo já tem a mais

Origem com link (contrato, medição, OS, orçamento), boleto Inter com Pix e envio por WhatsApp, perda,
renegociação com desfazer, estorno, recibo, histórico por conta, aviso ao cliente e o painel de totais das
marcadas. A proposta não tira nada disso.
