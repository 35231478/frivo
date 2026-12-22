/**
 * Largura máxima do conteúdo (16/12), decidida num lugar só, pelo módulo da rota e não tela por tela
 * (components/layout/largura-conteudo.tsx, no <main> do layout comum):
 *  - FINANCEIRO, como no Conta Azul: o conteúdo não passa de 1606px (o `ds-container` do CA), centralizado;
 *  - OPERACIONAL, como no Field: listas e tabelas usam a largura toda; formulários, detalhes, o Painel e as
 *    configurações ficam com no máximo 1440px, centralizados.
 * Cabeçalho, barra do topo e menu lateral ficam fora (de ponta a ponta). Gavetas, painéis por cima da lista e modais
 * são fixos e têm largura própria: não mudam.
 */
export type LarguraConteudo = "financeiro" | "limitada" | "total";

export const LARGURA_MAXIMA: Record<Exclude<LarguraConteudo, "total">, number> = { financeiro: 1606, limitada: 1440 };

/** Telas de um segmento só que não são lista: o Painel, o perfil, as configurações e as de aviso */
const UM_SEGMENTO_LIMITADO = new Set(["dashboard", "perfil", "configuracoes", "instalar", "sem-permissao"]);

/**
 * Sub-rotas fixas que são lista ou tabela (largura toda). Qualquer outra rota com mais de um segmento é formulário
 * (novo, editar) ou detalhe de um registro (o id): 1440px. O teste confere que toda sub-rota fixa do app está aqui ou
 * em SUBROTAS_LIMITADAS, para uma tela nova não cair no lado errado sem ninguém decidir.
 */
export const SUBROTAS_LISTA = new Set([
  "admin/empresas",
  "compras/pedidos",
  "contratos/reajustes", "contratos/relatorio",
  "desempenho/fechamento", "desempenho/premiacoes", "desempenho/revisao",
  "equipamentos/conferir",
  "equipes/app-colaborador", "equipes/app-colaborador/metricas", "equipes/montador",
  "estoque/contagens", "estoque/devolucao", "estoque/notas", "estoque/separacao",
  // Frente E, item 12: os relatórios do estoque (tabelas largas, como as listas)
  "estoque/relatorios/giro-abc", "estoque/relatorios/movimentacoes",
  "ordens/conferir-materiais", "ordens/cumprimento", "ordens/etapas",
  "qrcodes/imprimir",
  "retornos/confirmar",
  "veiculos/checklist",
]);

/** Sub-rotas fixas que são formulário ou configuração (1440px), além das que acabam em novo, nova ou editar */
export const SUBROTAS_LIMITADAS = new Set(["desempenho/configuracao", "equipamentos/novo/foto"]);
export const FORMULARIO = new Set(["novo", "nova", "editar"]);

/** `segmentos`: os da rota aberta no conteúdo, sem o grupo `(dashboard)` (ex.: ["orcamentos", "novo"]) */
export function larguraDoConteudo(segmentos: readonly string[]): LarguraConteudo {
  const s = segmentos.filter((x) => x && !x.startsWith("(") && !x.startsWith("__"));
  if (!s.length) return "limitada";
  if (s[0] === "financeiro") return "financeiro";
  if (s.length === 1) return UM_SEGMENTO_LIMITADO.has(s[0]) ? "limitada" : "total";
  if (s[0] === "configuracoes") return "limitada";
  // O resto é formulário (novo, editar, SUBROTAS_LIMITADAS) ou o detalhe de um registro (um id no caminho)
  return SUBROTAS_LISTA.has(s.join("/")) ? "total" : "limitada";
}

/** Os segmentos de um endereço (/orcamentos/novo?x=1 → ["orcamentos", "novo"]) */
export const segmentosDoEndereco = (caminho: string) => caminho.split(/[?#]/)[0].split("/").filter(Boolean);
