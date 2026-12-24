# Despesas de ponta a ponta, como usuário

Cinco despesas lançadas pela tela, em 1440 e em 390, na base de demonstração (dados fictícios). Cada tela comparada com
os prints do Conta Azul. Sem SQL.

## O que foi feito e o que o banco gravou

| Despesa | Lançada | Gravado |
|---|---|---|
| À vista | R$ 1.000,00, vencimento hoje | Uma conta de R$ 1.000,00 |
| Parcelada em 3 | R$ 1.000,00, 1º vencimento 31/12/2026 | 333,34 + 333,33 + 333,33, em 31/12, 31/01 e 28/02 |
| Repete todo mês, dia 31 | R$ 500,00, 12 vezes | 12 contas: 31/12, 31/01, 28/02, 31/03, 30/04... O dia 31 volta depois do mês curto |
| Com rateio | R$ 333,33 em uma categoria e R$ 666,67 em outra | Uma conta de R$ 1.000,00, rateio fechando no centavo |
| Com retenção | A tela não tem o campo | Ver "Decisões" |

| Ação | Resultado |
|---|---|
| Pagar em parte | R$ 400,00: "Pago parcial", faltam R$ 600,00 |
| Estornar | Pede o motivo e a conta volta a R$ 1.000,00 em aberto |
| Conciliar | OFX importado, conta paga na data do banco |
| Estornar conciliada | Recusa e oferece "Desfazer conciliação e estornar" |
| Alterar vencimento | 1ª parcela de 31/12 para 15/01/2027; as outras não mudam |
| Cancelar | Pede o motivo. Na que se repete, pergunta se é só esta ou também as próximas |

## Corrigido

| Nº | Tela | Antes | Depois |
|---|---|---|---|
| E1 | Conciliação | Com contas de mesmo valor e data, sugeria qualquer uma: a linha "PIX ENVIADO GALPAO" trazia "Frete da peça" | Sugere a que tem o nome escrito na linha do banco: "Aluguel do galpão" |
| E2 | Nova despesa, Repetir | "Configurações de repetição" abaixo de Condição de pagamento | Ao lado da chave Repetir, como no Conta Azul |
| E3 | Personalizar repetição | "Repetição personalizada", com "Frequência" e "Término" | "Recorrência", com "Frequência da recorrência" e "Término da recorrência", e o campo Frequência com nome |
| E4 | Nova despesa | Observações e Anexo em um terceiro cartão | No cartão da Condição de pagamento, com o texto do Conta Azul |
| E5 | Informar pagamento | "O pagamento pode ser total ou parcial. O saldo restante fica em aberto." | "Você pode fazer o pagamento total ou parcial do saldo da parcela. O valor restante ficará em aberto." |
| E6 | Detalhes da despesa | Editar só dentro de "Outras ações" | Editar no rodapé, ao lado de Informar pagamento |
| E7 | Cancelar conta que se repete | "O mês seguinte nasce normalmente", com as 12 já lançadas. O botão era "Cancelar conta" | "As próximas continuam." O botão é "Cancelar lançamento", como no menu |
| E8 | Celular | Cancelar, Estornar, Recorrência, Rateio e as ações em lote abriam no meio da tela | Sobem do pé da tela, como manda o padrão de celular |
| E9 | Celular, Alterar vencimento | O botão não cabia e o rodapé quebrava em duas linhas | "Salvar (1)" ao lado do Voltar |
| E10 | Ações em lote | O aviso dizia "1 alterada." | "1 conta alterada." |

As mudanças E2 a E4, E8 a E10 (lote) valem também na Nova receita e em Contas a receber, que usam as mesmas peças.

## Decisões para o Edione

- **Retenção na despesa.** O Conta Azul não tem esse campo na Nova despesa, e o Frivo também não. Hoje se lança o valor
  líquido ao fornecedor e a guia do imposto como outra despesa. Ter o campo pede escolher quem gera a guia, com que
  vencimento e em que categoria (`docs/fiscal/iss-retencoes-conta-azul.md`).
- **Renegociar despesa.** O Conta Azul só renegocia conta a receber, e o Frivo segue igual. Na despesa, o caminho é
  Alterar vencimento e/ou previsão, Editar, ou cancelar e lançar de novo.
- **Cancelar parcela.** O cancelamento vale para a parcela escolhida. As outras se cancelam pelas ações em lote.

## Falta print do Conta Azul

Sem imagem para comparar: janela de estorno do pagamento, janela de excluir a despesa (avulsa, parcelada e a que se
repete), linha do que falta em Detalhes depois de um pagamento parcial, e o aviso ao mexer em pagamento conciliado.
