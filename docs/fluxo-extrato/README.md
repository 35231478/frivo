# Fluxo de caixa, extrato, competência e contas financeiras com o Conta Azul como referência

Fase 1, só documento: nenhum arquivo de produto muda. Mesma decisão do Edione que vale para
Contas a receber (`docs/contas-receber/`) e Contas a pagar (`docs/contas-pagar/`): o financeiro do Frivo
segue o Conta Azul de perto (mesma ordem, mesmos campos, mesmo caminho, mesmas opções), com componentes,
cores e identidade do Frivo. As melhorias próprias do Frivo ficam para depois que o financeiro estiver 100%.

Esta pasta cobre o Fluxo de caixa (diário e mensal), o Extrato de movimentações, a Visão de competência,
a Transferência entre contas, as Contas financeiras e a Conciliação bancária.

| Arquivo | O que tem |
|---|---|
| `diagnostico.md` | O Frivo de hoje contra o Conta Azul, tela por tela e campo por campo: menu, fluxo diário e mensal, extrato, contas financeiras, competência, transferência, cálculo de saldo e padrão visual |
| `proposta.md` | Oito partes em ordem (saldo de verdade primeiro), o mapa do banco, o checklist de multiempresa e a ordem dos PRs da fase 2 |
| `perguntas.md` | Oito perguntas para o Edione, cada uma com a sugestão, e os prints do Conta Azul que ainda ajudariam |
| `rascunho/index.html` | Rascunho navegável (dados fictícios). `rascunho/prints.mjs` gera os prints |
| `prints/` | `antes-*`: o Frivo de hoje, na empresa de demonstração. `rascunho-*`: o rascunho. `depois-f*`: cada parte pronta |
| `sql/medir.sql` | Consultas só de leitura para medir o tamanho dos casos antes da fase 2 |
| `sql/F10-*.sql` | Rascunho do SQL aditivo da conciliação. Não rodar: entra de verdade só no PR dela. Os do F3 e do F9 já foram para `prisma/sql` |

**Regra dos prints do Conta Azul.** Servem só para olhar. Nunca entram no repositório nem em PR: têm dados
reais de outra empresa e a tela é de outro produto. Os documentos descrevem com palavras próprias o que o
Conta Azul faz, sem nomes de clientes nem valores.

**Em aberto.** As perguntas de `perguntas.md`. Os prints do Conta Azul que ainda faltam só acertam detalhes de
cada parte; nenhum segura o começo da fase 2.

Liga com: Contas a receber (PR #654) e Contas a pagar (PR #661), principalmente a conta bancária no
pagamento (P0 do contas a pagar), conta bancária padrão (#636), categorias e centros de custo e
`docs/design-system.md`.
