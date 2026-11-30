# Projetos / obras — O-6, PR C: os alertas da obra num lugar só

A O-6 tem três PRs: **PR A** os aditivos (#345) · **PR B** a medição antiga aponta para as medições da obra (#346) ·
**PR C (este)** os alertas da obra num lugar só.

🟢 **Sem banco:** nenhum SQL. **Sem tela nova.**

Prints com dados fictícios em `docs/prints/projetos-o6-alertas/`, a 390 px e a 1366 px.

## Os alertas

Um lugar só, `lib/projetos/alertas-server.ts › alertasDasObras`, junta as fontes que já existem, em lote, só das obras
ativas da empresa:

| Alerta | Regra | Abre a aba |
|---|---|---|
| **Atrasada · N dias** | Em andamento (aprovada, em execução ou pausada) com o prazo final antes de hoje (a mesma regra das Pendências) | Resumo |
| **Medição a emitir** | A regra das Pendências da O-4 (`pendenciasDasMedicoes`) | Medições |
| **Aguardando aprovação · N dias** | A medição enviada há mais que os dias da obra (O-4) | Medições |
| **Material faltando · N itens** | A falta da aba Materiais para as etapas que começam **até daqui a 7 dias** (o mesmo cálculo da aba, com o horizonte de uma semana) | Materiais |
| **Custo acima do orçado · N capítulos** | `obrasComCustoAcima` da O-3, **só para quem tem Projetos › Ver custo e margem** | Planilha de custo |
| **Pendência vencida · N pendências** | Pendência de entrega aberta com o prazo antes de hoje | Entrega |
| **Garantia a vencer · até dd/mm/aaaa** | A garantia da obra (entrega + meses) vence nos próximos **30 dias** | Entrega |

A ordem é a da tabela, e cada alerta é um link para a aba que resolve. O vermelho é o que já passou (atrasada, custo
acima, pendência vencida); o amarelo, o que pede atenção.

## A lista de projetos

- Os alertas aparecem **embaixo do título** (tabela, a 1200–1366 px, sem coluna nova) e **no cartão** (390 px).
- O filtro **Com alerta** (`?alerta=1`) mostra só as obras com algum alerta, e soma com os outros filtros.

## A tela inicial do escritório

O bloco **Obras em andamento** (catálogo do dashboard, módulo Projetos, Projetos › Visualizar):
- **só existe quando a empresa tem obra** (nem aparece no "Personalizar" sem obra);
- em andamento, com alerta (leva a `/projetos?alerta=1`) e atrasadas (leva a `/projetos?atrasadas=1`);
- as cinco primeiras obras com alerta (as atrasadas antes), com os alertas de cada uma.

## Testes

| Teste | O que cobre |
|---|---|
| `projetos-alertas-pg` | PostgreSQL real: atrasada (dias), pendência vencida (a resolvida e a no prazo ficam fora), garantia dentro e fora dos 30 dias, material para a etapa da semana (a de daqui a 20 dias fica fora), a junção com a medição e o custo, o custo só com a permissão, a obra inativa e a outra empresa fora; o resumo da tela inicial e a empresa sem obra. |
| `projetos-alertas-ui` | DOM real: o bloco (os números levam à lista filtrada, cada alerta à aba certa, some sem obra) e a ordem dos alertas. |
| `dashboard` (antigo, sem mudança) | Toda lista do dashboard é curta (o resumo das obras só busca os nomes das obras com alerta). |

**Mutação à mão:** 6 mutantes (garantia sem o limite de 30 dias, pendência resolvida contando, custo sem a permissão,
obra inativa atrasada, material da obra inteira, sem a ordem), todos mortos.
