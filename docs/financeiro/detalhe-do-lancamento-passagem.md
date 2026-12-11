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
2b. **PR B2: Editar lançamento empilhado** (`&painel=editar`: acrescentar `"editar"` em `PAINEIS`, em
   `lib/financeiro/detalhe-lancamento.ts`, e trocar o modal `EditarCobranca` por um painel), com o formulário comum
   (`form-lancamento.tsx`).
   - Falta: Saldo em aberto, Condição de pagamento com "Recebido", Previsão de recebimento com Juros/Multa/Desconto/Tarifa/Valor a receber, e Salvar ▾.
   - O que veio de venda ou origem fica travado.
   - "Editar recebimento" na conta recebida ficou fora (o caminho do Frivo é estornar e informar de novo).
3. **PR C: o mesmo detalhe no Contas a pagar.**
   - Mesmo componente, com Fornecedor, "Detalhes da despesa", "Valor pago", Desconto R$ sem Tarifas e o relógio de agendado.
   - Ações da parcela em aberto: Informar pagamento, Marcar/Desmarcar agendado, Editar.
   - Rodapé: Voltar | Outras ações ▾ | Informar pagamento.
   - A página `/financeiro/contas-pagar/[id]` passa a abrir a lista com o painel aberto.
   - O pagar já tem histórico de eventos na master (`conta_pagar_eventos`, da Parte 5 da paridade); o Histórico do
     painel usa ele.
   - Não entra "Vincular a um boleto DDA".
4. **Varredura ao vivo.** Clicar em tudo do receber e do pagar e completar a tabela de diferenças.

## Diferenças com o Conta Azul já achadas e ainda não corrigidas

| Diferença | Onde corrige |
|---|---|
| Nível empilhado Detalhe → Editar, com voltar de um nível (o do Informar já está no PR B) | PR B2 |
| Painel "Editar lançamento" do Conta Azul (Saldo em aberto, Condição de pagamento, Previsão com Juros/Multa/Desconto/Tarifa, Salvar ▾) | PR B2 |
| Contas a pagar inteiro: detalhe em página separada, sem painel, sem Ações na linha | PR C |
| Lista, filtros, colunas, Nova, lote, relatórios, importar e imprimir: iguais pelos PRs 5 a 9, mas sem conferência ao vivo | varredura |

Aceitas (ficam), com o motivo:
- "Tipo de receita = Venda": vale a origem da conta.
- "Enviar cobrança" na conta paga: a cobrança do Frivo é aviso de pendência.
- "Editar recebimento": no Frivo é estornar e informar de novo.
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
