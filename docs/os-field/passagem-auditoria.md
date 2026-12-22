# Passagem: auditoria de padrão Field Control (22/12/2026)

Para a sessão que continuar a auditoria. O pedido, as exceções e as diferenças estão em `auditoria-padrao-field.md`
(tabela por item, com gravidade, se é proposital e a situação). Os prints do Field **nunca** entram no repositório
nem em PR. A Agenda não muda. Financeiro, contratos, estoque e compras seguem o Conta Azul.

## PRs desta auditoria

| PR | Branch | O que faz | Publicar |
|---|---|---|---|
| 35231478/frivo#1261 | `claude/dreamy-goodall-mf3rfg-auditoria` | Documento da auditoria; rodapé do Field nas listas do operacional; linha da OS só com o Editar | Primeiro |
| 35231478/frivo#1262 | `claude/dreamy-goodall-mf3rfg-aud-equip` | Equipamentos: linha com Editar e QR | Qualquer ordem |
| 35231478/frivo#1267 | `claude/dreamy-goodall-mf3rfg-aud-veic` | Veículos por cima da lista; Veículos e Colaboradores com a linha só com o Editar | Qualquer ordem |
| (lote 2) | `claude/dreamy-goodall-mf3rfg-aud-lote2` | Listas do operacional abrem com 25; lote 2 do documento; esta passagem | **Depois do #1261** (o branch contém o #1261, porque usa o rodapé dele) |

Nenhum tem SQL. O CI fica com o intermediário (ele atualiza as branches em lotes): não rodar de novo nem esperar merge.
Regra do Edione: no máximo 2 PRs abertos por vez e vários módulos no mesmo PR.

## O que falta (em ordem)

1. **B7, cadastros do operacional no padrão das listas.** Produtos, Serviços, Tipos de OS e Tipos de equipamento usam
   o `components/cadastros/cadastro-padrao.tsx`, comum a 20 cadastros (inclusive os do financeiro). Faça uma opção do
   componente (por exemplo `estilo="field"` na definição) que troque o topo por `CabecalhoLista` + `BotaoFiltros` +
   `MaisAcoes` (Baixar e Importar planilha no menu), mande os filtros (Categoria, Disponível para) para a gaveta, troque
   Ativos/Inativos/Todos por contadores e use o rodapé do Field com 25. Ligue só nos do operacional.
2. Conferir, contra os prints do Field: Atividades (colunas e filtros), o orçamento aberto aba por aba, Desempenho e
   Frivo IA, e os filtros e as colunas de cada lista.
3. Perguntas ao Edione: A9 e B6 (Campos personalizados no equipamento e no cliente; pedem tabela nova), A10 (painéis
   abaixo da lista de orçamentos) e B8 (cadastro de tipos de despesa, hoje lista fixa em `lib/tecnico/despesas.ts`).
4. Para a sessão Portal (clientes): rodapé do Field (`estilo="field"` e `padrao={TAMANHO_OPERACIONAL}` no
   `<Paginacao>`, e `lerPaginacao(sp, TAMANHO_OPERACIONAL)` na página), linha só com o Editar e as abas Modelos e
   Campos customizados (B6).

## Como foi feito (para repetir)

- Rodapé: `Paginacao` em `components/listagem/listagem-ui.tsx` com `estilo="field"` e `padrao`; `PaginacaoUrl` repassa.
  Tamanho padrão por lista: `lerPaginacao(sp, TAMANHO_OPERACIONAL)` (`lib/listagem.ts`).
- Painel por cima da lista: o mesmo de Colaboradores (`layout.tsx` com `camada`, `@camada/(.)[id]/editar` com
  `SobreLista`, `@camada/[id]/editar` com a lista por baixo, e `PainelSobreLista` na página). Veículos ficou assim no #1267.
- Prints: Postgres local `frivo_qa`, `next dev -p 3217`, login marina@polarclima.exemplo / demo-prints-polar. Em dev o
  painel leva até 30 s para abrir na primeira vez (compilação): espere antes de concluir que não abriu.
