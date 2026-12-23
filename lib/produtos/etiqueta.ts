/**
 * Frente F (item 4): a etiqueta de produto. O máximo por impressão (os ids vão na URL), os tamanhos, os modelos prontos e a
 * impressão guardada com nome.
 */
export const MAX_ETIQUETAS_PRODUTO = 300;
/** O máximo de etiquetas de um produto por impressão */
export const MAX_COPIAS_ETIQUETA = 50;

/** A folha adesiva A4: colunas, linhas, margens e vão entre colunas, em cm */
export interface FolhaEtiqueta { colunas: number; linhas: number; topo: number; lado: number; vao: number }
/** Largura × altura em cm. Com `folha`, a impressão sai na posição das etiquetas da folha A4 */
export const TAMANHOS_ETIQUETA_PRODUTO: Record<TamanhoEtiquetaProduto, { w: number; h: number; rotulo: string; folha?: FolhaEtiqueta }> = {
  "a4-14": { w: 9.91, h: 3.81, rotulo: "Folha A4 com 14 etiquetas (99,1 × 38,1 mm)", folha: { colunas: 2, linhas: 7, topo: 1.515, lado: 0.465, vao: 0.25 } },
  "a4-21": { w: 6.35, h: 3.81, rotulo: "Folha A4 com 21 etiquetas (63,5 × 38,1 mm)", folha: { colunas: 3, linhas: 7, topo: 1.515, lado: 0.725, vao: 0.25 } },
  "5x3": { w: 5, h: 3, rotulo: "Avulsa 50 × 30 mm" },
  "7x4": { w: 7, h: 4, rotulo: "Avulsa 70 × 40 mm" },
  "10x5": { w: 10, h: 5, rotulo: "Avulsa 100 × 50 mm" },
};
export const CHAVES_TAMANHO_ETIQUETA = ["a4-14", "a4-21", "5x3", "7x4", "10x5"] as const;
export type TamanhoEtiquetaProduto = (typeof CHAVES_TAMANHO_ETIQUETA)[number];
export const etiquetasPorFolha = (t: TamanhoEtiquetaProduto) => { const f = TAMANHOS_ETIQUETA_PRODUTO[t].folha; return f ? f.colunas * f.linhas : null; };

export const CAMPOS_ETIQUETA = ["preco", "codigo", "barras", "unidade", "local", "empresa"] as const;
export type CampoEtiqueta = (typeof CAMPOS_ETIQUETA)[number];
export type DadosEtiqueta = Record<CampoEtiqueta, boolean>;
export const ROTULO_CAMPO_ETIQUETA: Record<CampoEtiqueta, string> = {
  preco: "Preço de venda", codigo: "Código do produto", barras: "Código de barras (EAN-13)", unidade: "Unidade", local: "Local no estoque", empresa: "Nome da empresa",
};
const dados = (...com: CampoEtiqueta[]): DadosEtiqueta => Object.fromEntries(CAMPOS_ETIQUETA.map((c) => [c, com.includes(c)])) as DadosEtiqueta;
/** Os três formatos prontos */
export const MODELOS_ETIQUETA = [
  { id: "PRECO", rotulo: "Nome e preço", dados: dados("preco", "codigo") },
  { id: "BARRAS", rotulo: "Nome e código de barras", dados: dados("codigo", "barras") },
  { id: "COMPLETA", rotulo: "Preço e código de barras", dados: dados("preco", "codigo", "barras", "unidade") },
] as const;
/** O formato pronto com estes dados; null = dados escolhidos à mão */
export const modeloDosDados = (d: DadosEtiqueta) => MODELOS_ETIQUETA.find((m) => CAMPOS_ETIQUETA.every((c) => m.dados[c] === d[c]))?.id ?? null;

/** O que uma impressão guardada repete */
export interface ConfigEtiqueta { ids: string[]; tamanho: TamanhoEtiquetaProduto; dados: DadosEtiqueta; porProduto: boolean; copias: number; quantidades: Record<string, number> }

/** Quantas etiquetas saem de um produto: a mesma para todos (ao menos 1) ou a dele (zero tira da folha) */
export const quantasDoProduto = (c: Pick<ConfigEtiqueta, "porProduto" | "copias" | "quantidades">, id: string) => (c.porProduto
  ? Math.min(MAX_COPIAS_ETIQUETA, Math.max(0, Math.floor(c.quantidades[id] ?? 1) || 0))
  : Math.min(MAX_COPIAS_ETIQUETA, Math.max(1, Math.floor(c.copias) || 1)));

export const ROTA_ETIQUETAS = "/configuracoes/produtos/etiquetas";
/** A URL da impressão para estes produtos (no máximo MAX_ETIQUETAS_PRODUTO) */
export const hrefEtiquetasProduto = (ids: string[]) => `${ROTA_ETIQUETAS}?ids=${ids.slice(0, MAX_ETIQUETAS_PRODUTO).map(encodeURIComponent).join(",")}`;
export const hrefImpressaoGuardada = (id: string) => `${ROTA_ETIQUETAS}?impressao=${encodeURIComponent(id)}`;
