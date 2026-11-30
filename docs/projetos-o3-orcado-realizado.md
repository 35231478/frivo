# Projetos / obras — O-3, PR C: orçado × realizado, avisos e Pendências

O PR B trouxe o custo real (`docs/projetos-o3-custo-real.md`). Este PR compara com o orçado e avisa o que falta lançar:
- **orçado × realizado × comprometido**, por grupo e por capítulo;
- a **margem real até agora** e a **projetada**;
- três **avisos** (nunca bloqueiam), na obra e no Painel de Pendências.

🟢 **Sem banco:** nenhum SQL.

Tudo atrás de **Projetos › Ver custo e margem**, na tela e no servidor:
- a página só calcula e manda os números para quem vê o custo;
- as Pendências só contam para quem vê o custo (o técnico nunca).

Prints com dados fictícios em `docs/prints/projetos-o3-orcado-realizado/`, a 390 px e a 1366 px.

## Orçado × realizado × comprometido

| | De onde vem |
|---|---|
| Orçado | A planilha de custo: o subtotal de cada capítulo, no grupo dele (a mão de obra com os dias do prazo, como a O-2) |
| Realizado | O custo real do PR B, distribuído nos capítulos (abaixo) |
| Comprometido | O que falta chegar dos pedidos de compra abertos da obra: o pedido − o que a nota vinculada já trouxe, pelo valor estimado do item (sem ele, o último custo de compra) |
| Projetado | Por capítulo, o maior entre o orçado e o realizado + comprometido |

**Como o realizado vai para os capítulos:**
- **Material com produto:** vai para o(s) capítulo(s) que preveem o produto, na proporção do previsto.
- **Produto usado fora da planilha:** vai para a linha **Não previsto**.
- **O resto, pelo grupo, na proporção do orçado dos capítulos do grupo:** nota sem produto, compra em campo, mão de obra,
  despesas indiretas e contas a pagar.
- **Sem capítulo do grupo:** vai para **Fora da planilha · Grupo**.
- **Arredondamento:** tudo em centavos exatos; o que sobra vai para a última fatia. O total do realizado é sempre o custo
  real inteiro.

**As margens:**
- **Prevista:** (receita − orçado) ÷ receita.
- **Real até agora:** (receita até agora − realizado) ÷ receita até agora.
  - **A receita até agora:** o **medido**, na obra que mede (Por medição ou Misto); nas outras, a receita × o avanço
    físico.
  - Sem receita até agora, não há margem real.
- **Projetada:** (receita − projetado) ÷ receita.
- **A receita:** a do resultado previsto (valor fechado; sem ele, planilha do contrato; sem ela, etapas com valor).

**Onde aparece:**
- **Resumo, cartão "Orçado × realizado":**
  - as três margens e a tabela por grupo (só os grupos com valor);
  - "Por capítulo" abre a aba de custo;
  - no celular, cartões.
  - **Caminho curto:** sem custo real nem comprometido, não aparece.
- **Aba Planilha de custo:** a mesma comparação por capítulo, acima da grade.
- **Destaque:** o realizado acima do orçado e a margem negativa ficam em vermelho.

## Avisos (não bloqueiam)

| Aviso | Regra | Onde |
|---|---|---|
| OS de obra concluída sem material lançado | OS concluída de uma etapa que prevê material na planilha de custo, sem separação consumida, sem uso em campo (a linha removida não conta) e sem saída no estoque | Resumo da obra (com link para cada OS); Pendências › Operação |
| Nota de compra sem obra | Nota lançada nos últimos 30 dias, sem nenhum item ligado a obra, com algum item que **não entrou no estoque** (o que entra conta pelo consumo). Fora a nota do pedido de uma OS ou orçamento. Só quando a empresa tem obra andando com planilha de custo | Resumo da obra; Pendências › Estoque. "Notas de compra" ganhou o filtro `?semObra=1` (o selo "Sem obra, últimos 30 dias" tira o filtro) |
| Custo acima do orçado | Capítulo com orçado e o realizado acima dele | Resumo da obra (capítulo, realizado, orçado e o excesso); Pendências › Financeiro |

Nas Pendências os três ficam **fora do número do sino**, como as outras linhas da obra:
- uma obra (ou uma nota) abre direto;
- várias abrem a lista.

## Testes

- **`projetos-orcado-realizado`** (puro, contas à mão):
  - a distribuição por produto e por grupo, o Não previsto, o Fora da planilha;
  - o comprometido, o projetado, o que estourou;
  - os grupos, as três margens;
  - o rateio em centavos, a receita até agora.
- **`projetos-orcado-realizado-pg`** (PostgreSQL real):
  - as contas à mão de uma obra inteira;
  - a obra que mede;
  - o comprometido que cai quando a nota chega;
  - multiempresa;
  - os três avisos com os casos que não avisam;
  - o filtro da lista de notas;
  - a contagem do painel;
  - o escopo: Ver custo e margem, nunca o técnico.
- **`projetos-orcado-realizado-ui`** (DOM real):
  - o Resumo (grupos, margens, vermelho, avisos);
  - a aba de custo por capítulo e os cartões;
  - nada sem a permissão, e o caminho curto.
- **Testes antigos que mudaram de propósito:** `pendencias-regras` e `sino-lidos` (as três linhas novas, fora do número).
- **Mutação à mão:** 10 mutantes nas regras, todos mortos.
  - O do comprometido sem descontar o recebido sobreviveu primeiro: ganhou um teste.

## Decisões de produto (para o dono confirmar)

1. **Projetado por capítulo = o maior entre o orçado e o realizado + comprometido.** O capítulo abaixo do orçado ainda
   deve gastar o orçado; o que estourou leva o estouro para o fim.
2. **Receita até agora:** o medido na obra que mede; nas outras, a receita × o avanço físico.
3. **O realizado sem produto vai para os capítulos do grupo na proporção do orçado.** Sem capítulo do grupo, aparece
   como "Fora da planilha".
4. **Comprometido = só os pedidos de compra abertos da obra.** A conta a pagar ligada à obra já é realizado.
5. **Nota de compra sem obra** só avisa o que **não entra no estoque** (o que entra conta pelo consumo), dos últimos
   30 dias, e só quando há obra andando com planilha de custo.
6. **Os avisos são do painel,** fora do número do sino, para quem vê o custo da obra.
