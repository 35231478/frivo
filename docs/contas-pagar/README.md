# Contas a pagar com o Conta Azul como referência

Fase 1, só documento: nenhum arquivo de produto muda. Decisão do Edione em 09/12/2026: o financeiro do Frivo
segue de perto o Conta Azul (mesma ordem, mesmos campos, mesmo caminho e mesmas opções), porque ele e a equipe
já trabalham assim, com componentes, cores e identidade do Frivo. As melhorias próprias ficam para depois do
financeiro 100% concluído. O modelo é `docs/contas-receber/` (PR #654): o formulário da Nova despesa é o mesmo
componente da Nova receita, com as mesmas decisões.

| Arquivo | O que tem |
|---|---|
| `diagnostico.md` | Contas a pagar de hoje contra o Conta Azul: a conta de pagamento que falta, lista, Mais filtros, Nova despesa campo por campo, repetição, lote, linha, relatórios e padrão visual |
| `proposta.md` | Seis partes (conta de pagamento primeiro), o mapa do banco (SQL só aditivo) e a ordem dos PRs da fase 2, cada um depois do PR de mesmo número do receber |
| `perguntas.md` | Oito perguntas com sugestão, todas respondidas pelo Edione como a sugestão (09 e 10/12), a regra das perguntas novas (igual ao Conta Azul) e os prints do Conta Azul recebidos |
| `componente-comum.md` | O que a sessão de Contas a receber precisa construir para servir aos dois lados, e o que esta sessão entrega |
| `rascunho/index.html` | Rascunho navegável da lista e da Nova despesa (dados fictícios). `rascunho/prints.mjs` gera os prints |
| `p0-conta-de-pagamento.md` | Fase 2, PR P0: a conta de pagamento na despesa, no pagamento e no lote; o SQL e o preenchimento opcional. E o P0b: a conta obrigatória (pergunta 7) |
| `p1-nova-despesa.md` | Fase 2, PR P1: a Nova despesa no formulário comum, fornecedor opcional, competência, código, parcelado com "2/3" e as duplicatas da nota com número |
| `p2-categorias.md` | Fase 2, PR P2: as despesas automáticas (nota de compra, despesa de campo, veículo e comissão) com a categoria padrão |
| `p3-rateio.md` | Fase 2, PR P3: o rateio por categoria e centro de custo na despesa, nas tabelas do contas a pagar |
| `p4-repeticao.md` | Fase 2, PR P4: a repetição no módulo comum, sempre com fim, com o "5/12", o rateio e o código |
| `p5-anexo.md` | Fase 2, PR P5: a aba Anexo na Nova despesa, no Editar e no detalhe (conta_pagar_anexos) |
| `p6-lista.md` | Fase 2, PR P6: a lista no desenho do Conta Azul (Conta, faixa, colunas, Mais filtros, previsão de pagamento) |
| `p7-lote.md` | Fase 2, PR P7: as ações em lote do Conta Azul (em aberto, agendado, vencimento e/ou previsão, valor, conta) |
| `p8-relatorios.md` | Fase 2, PR P8: Relatórios ▾ (Relação de contas a pagar), Importar ▾ (nota de compra), Exportar com as colunas novas, Imprimir |
| `p9-editar.md` | Fase 2, PR P9: o colaborador no seletor de fornecedor, o Editar no formulário comum e o Valor a confirmar na repetição |
| `prints/` | `antes-*`: o Frivo de antes da fase 2, na empresa de demonstração. `rascunho-*`: o rascunho. `p0-*`: antes e depois do P0. `p1-*`: depois do P1. `p2-*`: depois do P2. `p3-*`: depois do P3. `p4-*`: depois do P4 |

**Regra dos prints do Conta Azul.** Servem só para olhar. Nunca entram no repositório nem em PR: têm dados
reais de outra empresa e a tela é de outro produto. Os documentos descrevem com palavras próprias o que o
Conta Azul faz, sem nomes nem valores. O que é do banco do Conta Azul (conta digital, pagar por ela) fica de
fora.

Liga com: `docs/contas-receber/`, `docs/contas-pagar-recorrentes*.md`, conta bancária padrão (#636),
`docs/notas-de-compra-2.md`, `docs/reembolso-pronto-para-pagar.md`, a PROP-FN1 da varredura (formulários de
receber e pagar com as mesmas opções) e `docs/design-system.md`.
