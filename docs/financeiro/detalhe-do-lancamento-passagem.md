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
- **Fechado em 11/12 (segunda sessão):**
  - A master (PR 10, #727) entrou. O conflito em `conta-receber-acoes.tsx` ficou com a estrutura do PR A e a mudança
    do PR 10 (o `ItemMenu` já traz `whitespace-nowrap text-left`; a largura do menu passou a mínima, `min-w-*`). O
    painel também deixou de repetir essas classes.
  - Suíte inteira (`npx vitest run --maxWorkers=3`): 968 arquivos passaram e 580 foram pulados (os que pedem banco de
    teste), 12.955 testes, 16 minutos. `tsc` limpo.
  - Prints tirados (ver "Prints" no doc principal), com o script `docs/financeiro/detalhe-prints.mjs`, que agora fica
    no repositório. Banco local: `npx prisma db push` e `scripts/vendas/seed-demo.ts`; servidor com `next dev`.

## O que falta

1. ~~Terminar o PR A~~: feito em 11/12 (acima).
2. ~~**PR B: Informar recebimento empilhado**~~: feito em 11/12 na branch `claude/stoic-feynman-mz9gi3` (base: o
   PR A). Níveis no endereço (`&painel=receber`), o painel "Informar recebimento" do Conta Azul, o SQL
   `prisma/sql/2027-05-27_recebimento_multa_tarifa.sql` (multa e tarifa em `ContaReceberRecebimento`; `jurosMulta`
   continua a soma de juros e multa) e Multas/Tarifas no quadro. Ver "Como ficou (PR B)" no doc principal.
   - **Rodar o SQL em produção antes do merge.**
   - O `next dev` precisa ser reiniciado depois do `prisma generate` (o cliente antigo fica na memória e o detalhe
     responde "Não foi possível carregar").
2b. ~~**PR B2: Editar lançamento empilhado**~~: feito em 11/12 na branch `claude/detalhe-lancamento-editar` (base:
   o PR B). Ver "Como ficou (PR B2)" no doc principal. Ficaram de fora, com o motivo: o "Recebido" ao salvar (virou
   "Salvar e informar recebimento") e os encargos previstos.
3. ~~**PR C: o mesmo detalhe no Contas a pagar**~~: feito em 11/12 na branch `claude/detalhe-lancamento-pagar` (base:
   o PR B2). Ver "Como ficou (PR C)" no doc principal: o painel "Detalhes da despesa" com os blocos comuns, o Informar
   pagamento empilhado (`&painel=pagar`, Juros e Multa), a API `GET /api/contas-pagar/[id]/detalhe` e a página
   `[id]` redirecionando para a lista. Sem SQL.
   - Ficaram para PRs pequenos depois: desconto no pagamento (com juros separado de multa), que pede uma coluna
     aditiva em `PagamentoContaPagar`, e o Editar do pagar empilhado (hoje abre a página de edição).
   - ~~Desconto no pagamento~~: feito em 11/12 no **PR D** (branch `claude/pagar-desconto-multa`, base: o PR C). Ver
     "Como ficou (PR D)" no doc principal. **Tem SQL**: rodar `prisma/sql/2027-05-28_pagamento_multa_desconto.sql`
     em produção antes do merge (só aditivo: `multa` e `desconto` em `pagamentos_conta_pagar`, padrão 0). O
     desconto é o espelho do D11: sai do total da conta, e `valor` continua sendo o que saiu do banco.
   - ~~Editar do pagar empilhado~~: feito em 11/12 no **PR E** (branch `claude/pagar-editar-empilhado`, base: o PR D).
     Ver "Como ficou (PR E)" no doc principal: o mesmo formulário da página (`EditarDespesa`, com `noPainel`) por cima
     do detalhe (`&painel=editar`), "Mais ▾ › Salvar e informar pagamento", "Adicionar boleto" no mesmo painel e a
     rota `GET /api/contas-pagar/[id]/editar`. Sem SQL.
4. **Varredura ao vivo.** Clicar em tudo do receber e do pagar e completar a tabela de diferenças.

## Diferenças com o Conta Azul já achadas e ainda não corrigidas

| Diferença | Onde corrige |
|---|---|
| ~~Contas a pagar inteiro: detalhe em página separada, sem painel, sem Ações na linha~~ | PR C (feito) |
| ~~Pagar: desconto no pagamento, e juros separado de multa no quadro~~ | PR D (feito, com SQL aditivo) |
| ~~Pagar: Editar lançamento empilhado~~ | PR E (feito) |
| Lista, filtros, colunas, Nova, lote, relatórios, importar e imprimir: iguais pelos PRs 5 a 9, mas sem conferência ao vivo | varredura |

Aceitas (ficam), com o motivo:
- "Tipo de receita = Venda": vale a origem da conta.
- "Enviar cobrança" na conta paga: a cobrança do Frivo é aviso de pendência.
- "Editar recebimento": no Frivo é estornar e informar de novo.
- Editar: "Recebido" (e "Pago", no pagar) ao salvar virou "Salvar e informar recebimento" ("... pagamento"); encargos previstos (juros, multa, desconto e tarifa na Previsão) não existem no Frivo.
- "Editar lançamento" da parcela: o lançamento parcelado não se edita no Frivo; vira "Editar parcela".
- "Desfazer conciliação": no Frivo é "Estornar recebimento".
- Período lembrado só no mesmo dia: regra da casa.
- DDA: o Frivo não tem.
- "Visualizar lançamento" no pagar: as parcelas do pagar não têm lançamento pai; a seção Parcelas lista as irmãs.
- "Confirmar e emitir recibo" no Informar pagamento: existe desde a prova de 22/12. O recibo do pagar é o que o fornecedor assina ("Recebi de [empresa]"), em `app/(impressao)/financeiro/contas-pagar/[id]/recibo`; também em Ações › Emitir recibo na conta paga.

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
