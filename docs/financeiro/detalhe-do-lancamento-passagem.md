# Passagem de bastão: Detalhe do lançamento (11/12)

O pedido completo está em `docs/financeiro/detalhe-do-lancamento.md`. As seções "Como ficou (PR A — receber)", "Decisões",
"O que cada clique faz" e "Diferenças com o Conta Azul (varredura)" estão nesse mesmo arquivo.

## O que já está feito

### Na master

As partes 1 a 10 da proposta de Contas a receber estão todas publicadas:
- PRs 3 a 7;
- PR 8, #713;
- PR 9, #718;
- PR 10 (peças comuns), #727.

### Na branch `claude/detalhe-lancamento-receber` (PR rascunho), o PR A: o detalhe do receber

- **Painel de largura total** por cima da lista, com a lista intacta por baixo. O código está em `components/financeiro/detalhe/` e as regras puras em `lib/financeiro/detalhe-lancamento.ts`. A gaveta antiga (`conta-receber-detalhes.tsx`) saiu.
- **Entrada e saída:**
  - O endereço ganha `?conta=ID` pelo `history.pushState`, sem ir ao servidor.
  - Voltar, X, Esc e o voltar do navegador fecham o painel.
  - A lista volta como estava: período, filtros, busca, página, rolagem e seleção.
- **Conteúdo:**
  - Blocos e rótulos do Conta Azul, para a conta e para a parcela ("Informações sobre a competência").
  - "Ações ▾" na linha de cada recebimento, ligadas aos fluxos que já existem.
  - O quadro "Valor em aberto × Valor recebido".
  - Rodapé com Voltar | Editar ou "Outras ações ▾" | a ação principal (Informar recebimento ou Emitir recibo).
  - Lápis em Categoria, Centro de custo e Descrição.
  - "Inserir observação" e "Inserir anexos".
- **Dica no resumo da linha da lista**: documento, categoria e cliente. Ela usa o `Dica` comum, que ganhou o modo de passar o mouse.
- **OS, orçamento, medição e contrato**: o "Abrir" de `ContasReceberVinculadas` abre o mesmo painel ali mesmo.
- **Checagens feitas antes do commit:**
  - `tsc` limpo.
  - Os testes do detalhe e das telas do receber que mudaram passaram: 8 arquivos, 120 testes.
- **Ainda não feito no PR A:**
  - A suíte inteira não rodou até o fim. O agente foi parado durante a rodada.
  - A branch ainda não tem a master com o PR 10 (#727).
  - Faltam os prints.

## O que falta

1. **Terminar o PR A**:
   - Trazer a master. Pode haver conflito em `contas-receber-view.tsx` e `conta-receber-acoes.tsx`, porque o PR 10 tirou as classes `whitespace-nowrap text-left` do `ItemMenu`.
   - Rodar a suíte inteira com `--maxWorkers=2`. Ela passa de 50 minutos; rode em duas partes se bater o limite.
   - Revisar o código.
   - Tirar os prints `docs/financeiro/prints/detalhe-receber-{antes-gaveta,depois-conta,depois-acoes,depois-parcela,depois-outras-acoes,depois-recebida,depois-dica}-{1366,390}.png`.
     - Banco `frivo_prints`, login `marina@polarclima.exemplo` / `demo-prints-polar`. Os scripts de print das partes anteriores estão em `scratchpad/pr8` e `scratchpad/pr9`.
     - O "antes" sai da master.
   - Tirar o PR do rascunho.
2. **PR B: Informar recebimento e Editar como painéis empilhados.**
   - Níveis no endereço (Detalhe → Informar ou Editar). Cancelar, Voltar e Esc voltam um nível só.
   - **Informar recebimento** como o Conta Azul:
     - Valor da parcela travado, Data*, Forma, Conta*, Valor recebido*, Juros*, Multa*, Desconto*, Tarifa*.
     - "Total Recebido" grande à direita.
     - Observações e Anexos.
     - Rodapé: Cancelar | Outras ações (Confirmar e emitir recibo) | Confirmar recebimento.
   - **Banco:** o recebimento hoje só tem `jurosMulta` e `desconto`. Proposta: SQL aditivo, num arquivo separado em `prisma/sql`, com `multa` e `tarifa` em `ContaReceberRecebimento`. O `jurosMulta` continua sendo a soma dos dois, para não quebrar relatórios.
   - Separar Multas e Tarifas no quadro do detalhe, que hoje mostra 0,00.
   - **Editar lançamento** com o formulário comum (`form-lancamento.tsx`). Hoje o Editar da receita é um modal (`EditarCobranca`).
     - Falta: Saldo em aberto, Condição de pagamento com "Recebido", Previsão de recebimento com Juros/Multa/Desconto/Tarifa/Valor a receber, e Salvar ▾.
     - O que veio de venda ou origem fica travado.
   - "Editar recebimento" na conta recebida.
3. **PR C: o mesmo detalhe no Contas a pagar.**
   - Mesmo componente, com Fornecedor, "Detalhes da despesa", "Valor pago", Desconto R$ sem Tarifas e o relógio de agendado.
   - Ações da parcela em aberto: Informar pagamento, Marcar/Desmarcar agendado, Editar.
   - Rodapé: Voltar | Outras ações ▾ | Informar pagamento.
   - A página `/financeiro/contas-pagar/[id]` passa a abrir a lista com o painel aberto.
   - O pagar não tem histórico de eventos; o Histórico fica sem dados lá.
   - Não entra "Vincular a um boleto DDA".
4. **Varredura ao vivo.** Clicar em tudo do receber e do pagar e completar a tabela de diferenças.

## Diferenças com o Conta Azul já achadas e ainda não corrigidas

| Diferença | Onde corrige |
|---|---|
| Multas e Tarifas separadas de Juros e Desconto (no quadro e no recebimento) | PR B (SQL aditivo) |
| Níveis empilhados Detalhe → Informar/Editar, com voltar de um nível | PR B |
| Painel "Informar recebimento" do Conta Azul (campos obrigatórios, Total Recebido, Confirmar e emitir recibo) | PR B |
| Painel "Editar lançamento" do Conta Azul (Saldo em aberto, Condição de pagamento, Previsão com Juros/Multa/Desconto/Tarifa, Salvar ▾) | PR B |
| "Editar recebimento" na conta recebida | PR B |
| Contas a pagar inteiro: detalhe em página separada, sem painel, sem Ações na linha | PR C |
| Lista, filtros, colunas, Nova, lote, relatórios, importar e imprimir: iguais pelos PRs 5 a 9, mas sem conferência ao vivo | varredura |

Aceitas (ficam), com o motivo:
- "Tipo de receita = Venda": vale a origem da conta.
- "Enviar cobrança" na conta paga: a cobrança do Frivo é aviso de pendência.
- "Editar lançamento" da parcela: o lançamento parcelado não se edita no Frivo; vira "Editar parcela".
- "Desfazer conciliação": no Frivo é "Estornar recebimento".
- Período lembrado só no mesmo dia: regra da casa.
- DDA: o Frivo não tem.

## Decisões tomadas

As decisões completas estão no doc principal, em "Decisões". Em resumo:
- **Tipo de receita** vem da origem: Ordem de serviço, Fatura, Medição, Orçamento, Contrato, Obra, Renegociação ou Lançamento manual.
- **Lápis:**
  - Manda `PUT` só com o campo, então valem as mesmas travas do servidor.
  - Com rateio, a categoria mostra "N informadas" e o lápis abre o Editar.
  - Na parcela, o lápis muda só a parcela.
- **O que só o Frivo tem** fica depois dos blocos do Conta Azul, em seções que abrem e fecham: Parcelas, Renegociação, Faturas, Itens, Boleto e notas fiscais, e Histórico por último. A origem vira link ao lado do número.
- **Abrir pela OS:** o "Abrir" na OS e nas outras origens abre o painel ali mesmo, para o voltar não levar à lista.
- **Prints do Conta Azul:** só para consulta, na pasta privada `scratchpad/ca-privado/detalhe` (15 imagens), nunca no repositório. O pedido foi gravado com os números reais de documento trocados por "N" e "…".
- **Regra citada pelo pedido:** o arquivo `claude/regra-cada-clique-funciona.md` não existe no repositório. A regra seguida é a do texto do pedido: cada botão tem ação, e a tabela "o que cada clique faz" fica no doc.
