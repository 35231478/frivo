/**
 * Largura máxima do conteúdo, decidida SÓ aqui, pelo módulo da rota e não tela por tela
 * (components/layout/largura-conteudo.tsx, no <main> do layout comum; o CSS está em app/globals.css):
 *  - FINANCEIRO, como no Conta Azul: o conteúdo não passa de 1606px (o `ds-container` do CA), centralizado;
 *  - OPERACIONAL: listas e tabelas usam a largura toda, como no Field; formulários, detalhes, o Painel e as
 *    configurações ficam com os mesmos 1606px do financeiro (22/12: o sistema inteiro com uma largura só).
 * Nenhuma tela põe `max-w-*` próprio na raiz por cima disto (o teste largura-raiz-telas reprova). As exceções, com o
 * motivo escrito na própria linha (`largura-propria: ...`): impressão (a largura da folha), diálogos, a conversa da
 * Frivo IA, as páginas públicas e o texto corrido. Gavetas, painéis por cima da lista e modais têm largura própria, e o
 * conteúdo deles ocupa a largura da gaveta.
 * Alargar não é esticar campo: como no Conta Azul, cada campo tem a largura do seu conteúdo (data, valor e código
 * curtos; descrição larga), alinhado à esquerda, em grade.
 */
export type LarguraConteudo = "financeiro" | "limitada" | "total";

export const LARGURA_MAXIMA: Record<Exclude<LarguraConteudo, "total">, number> = { financeiro: 1606, limitada: 1606 };

/** Telas de um segmento só que não são lista: o Painel, o perfil, as configurações e as de aviso */
const UM_SEGMENTO_LIMITADO = new Set(["dashboard", "perfil", "configuracoes", "instalar", "sem-permissao"]);

/**
 * Sub-rotas fixas que são lista ou tabela (largura toda). Qualquer outra rota com mais de um segmento é formulário
 * (novo, editar) ou detalhe de um registro (o id): 1606px. O teste confere que toda sub-rota fixa do app está aqui ou
 * em SUBROTAS_LIMITADAS, para uma tela nova não cair no lado errado sem ninguém decidir.
 */
export const SUBROTAS_LISTA = new Set([
  "admin/assinaturas", "admin/empresas", "admin/empresas/encerramentos", "admin/empresas/guarda", "admin/rotinas",
  "compras/pedidos", "compras/recorrentes",
  "contratos/reajustes", "contratos/relatorio",
  "desempenho/fechamento", "desempenho/premiacoes", "desempenho/revisao",
  "equipamentos/conferir", "equipamentos/manuais",
  "estoque/movimentacoes",
  "equipes/app-colaborador", "equipes/app-colaborador/metricas", "equipes/montador",
  "estoque/contagens", "estoque/devolucao", "estoque/notas", "estoque/produtos", "estoque/separacao", "estoque/veiculos", "pmoc/aprovar",
  "estoque/categorias-produto", "estoque/marcas", "estoque/unidades", "estoque/locais", "estoque/tabelas-preco",
  // Frente E, item 12: os relatórios do estoque (tabelas largas, como as listas)
  "estoque/relatorios/giro-abc", "estoque/relatorios/movimentacoes",
  "orcamentos/imprimir",
  "ordens/conferir-materiais", "ordens/cumprimento", "ordens/etapas",
  "qrcodes/imprimir",
  "retornos/confirmar",
  "veiculos/checklist", "veiculos/qrcode", "veiculos/viagens",
]);

/** Sub-rotas fixas que são formulário ou configuração (1606px), além das que acabam em novo, nova ou editar */
export const SUBROTAS_LIMITADAS = new Set(["desempenho/configuracao", "equipamentos/novo/foto", "ordens/ja-feita"]);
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

/**
 * A régua: as telas do financeiro e do comercial têm as medidas do Conta Azul (altura da linha, do campo e do botão, letra
 * e espaços), num lugar só: `data-regua` no conteúdo e as folhas de app/regua (medidas em
 * docs/financeiro/regua-conta-azul.md). O operacional (OS, Equipamentos, Veículos, Colaboradores, Contratos) segue o
 * Field e fica fora.
 */
const COM_REGUA = new Set(["financeiro", "orcamentos", "compras", "estoque", "servicos", "clientes"]);
export function temReguaContaAzul(segmentos: readonly string[]): boolean {
  const s = segmentos.filter((x) => x && !x.startsWith("(") && !x.startsWith("__"));
  return COM_REGUA.has(s[0]);
}
