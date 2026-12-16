# Contas a receber com o Conta Azul como referência

Fase 1, só documento: nenhum arquivo de produto muda. Decisão do Edione em 09/12/2026: todo o financeiro do
Frivo tem o Conta Azul como referência. Sem copiar marca nem textos de
ajuda, e com o padrão visual do Frivo subindo junto. Esta pasta cobre Contas
a receber inteira, com a Nova receita primeiro. Inadimplentes ficou para depois.

**Regra desta fase (09/12, 19:17):** seguir o Conta Azul de perto (mesma ordem, mesmos campos, mesmo caminho,
mesmas opções), porque a equipe já trabalha assim, com componentes, cores e identidade do Frivo. As melhorias
próprias do Frivo ficam para depois que o financeiro estiver 100% concluído.

| Arquivo | O que tem |
|---|---|
| `diagnostico.md` | Contas a receber de hoje contra o Conta Azul: menu, lista, filtros, Nova conta campo por campo, ações da linha e em lote, gaveta, relatórios, inadimplentes e padrão visual |
| `proposta.md` | Seis partes (Nova conta primeiro, com plano de categorias e rateio), o mapa do banco (SQL só aditivo) e a ordem dos PRs da fase 2 |
| `perguntas.md` | As oito perguntas com as respostas do Edione (09/12) |
| `rascunho/index.html` | Rascunho navegável da Nova conta (dados fictícios). `rascunho/prints.mjs` gera os prints |
| `prints/` | `antes-*`: o Frivo de hoje, na empresa de demonstração. `rascunho-*`: o rascunho |

**Regra dos prints do Conta Azul.** Servem só para olhar. Nunca entram no repositório nem em PR: têm dados
reais de outra empresa e a tela é de outro produto. Os documentos descrevem com palavras próprias o que o
Conta Azul faz, sem nomes de clientes nem valores.

Liga com: conta bancária padrão (#636), categorias e centros de custo, parcelas de contas a receber
(`docs/contas-receber-ajustes.md`), repetição do contas a pagar (`docs/contas-pagar-recorrentes*.md`), a
PROP-FN1 da varredura (formulários de receber e pagar com as mesmas opções) e `docs/design-system.md`.
