/**
 * Frente F (item 5): INVENTÁRIO POR PLANILHA — regras puras (sem banco).
 *
 * O caminho: quem aprova contagem escolhe o local (almoxarifado ou um veículo) e a categoria (opcional), baixa a
 * planilha dos produtos desse inventário (código, produto, unidade e a coluna "quantidade_contada" vazia: às cegas,
 * sem o saldo), preenche e envia. A prévia mostra o que casou, o que ficou sem quantidade e os erros por linha; ao
 * confirmar, vira uma contagem (CNT) de origem PLANILHA que vai direto para a conferência — a mesma da contagem pelo
 * celular: só as diferenças, com valor, aprovar tudo ou item a item, cancelar. Nada muda no estoque antes da
 * aprovação.
 */
import { codigoDoProduto, type CodigoVisto } from "@/lib/produtos/codigo";
import { numeroDigitado } from "@/lib/forms/erros";
import type { Celula, Tabela } from "@/lib/folha/planilha";
import { chaveNome, normalizar } from "@/lib/importacao/motor";
import { arred, CASAS } from "@/lib/estoque/regras";

/** No máximo tantas linhas por planilha (uma contagem de almoxarifado grande cabe com folga) */
export const MAX_LINHAS_INVENTARIO = 5000;

export const COLUNAS_INVENTARIO = ["codigo", "produto", "unidade", "quantidade_contada"] as const;
/** Outros nomes aceitos no cabeçalho (planilha de outro sistema ou digitada à mão) */
const APELIDOS: Record<(typeof COLUNAS_INVENTARIO)[number], string[]> = {
  codigo: ["codigo", "cod", "codigo_produto", "sku"],
  produto: ["produto", "nome", "nome_produto", "descricao", "item"],
  unidade: ["unidade", "un", "u_m", "um"],
  quantidade_contada: ["quantidade_contada", "contado", "contagem", "quantidade", "qtd", "qtde", "saldo_contado", "estoque_contado"],
};

export interface ProdutoDoInventario { id: string; codigo: number | null; sku?: string | null; nome: string; unidade: string }

export interface LinhaInventario {
  /** A linha na planilha (a do cabeçalho é a 1) */
  linha: number;
  produtoId?: string;
  nome: string;
  codigo?: CodigoVisto;
  unidade?: string;
  quantidade?: number;
  erro?: string;
}

export interface LeituraInventario {
  /** Linhas que casaram com um produto e têm quantidade */
  contadas: LinhaInventario[];
  /** Linhas com erro (não entram) */
  erros: LinhaInventario[];
  /** Produtos do inventário que ficaram sem quantidade na planilha (ficam "não contados") */
  semQuantidade: number;
}

/** Erro da planilha inteira (cabeçalho, vazia, grande demais) */
export class ErroInventarioPlanilha extends Error {}

const texto = (c: Celula) => (c == null ? "" : String(c).trim());

/** "2,5", "1.234,5", "3" ou o número da célula; vazio = undefined; inválido = NaN */
export function lerQuantidade(c: Celula): number | undefined {
  if (c == null) return undefined;
  if (typeof c === "number") return c;
  if (!c.trim()) return undefined;
  return numeroDigitado(c) ?? NaN;
}

/** O código do produto escrito na planilha ("12", 12, "0012"); outro texto = null */
function lerCodigo(c: Celula): number | null {
  const t = texto(c);
  if (!/^\d{1,9}$/.test(t)) return null;
  return Number(t);
}

/** Onde está cada coluna no cabeçalho (sem acento, minúsculas, "_" no lugar de espaço) */
export function colunasDoCabecalho(cab: Celula[]) {
  const nomes = cab.map((c) => normalizar(texto(c)));
  const achar = (k: (typeof COLUNAS_INVENTARIO)[number]) => APELIDOS[k].map((a) => nomes.indexOf(a)).find((i) => i >= 0) ?? -1;
  const pos = { codigo: achar("codigo"), produto: achar("produto"), unidade: achar("unidade"), quantidade: achar("quantidade_contada") };
  if (pos.quantidade < 0) throw new ErroInventarioPlanilha("A planilha precisa da coluna quantidade_contada. Baixe a planilha do inventário e preencha essa coluna.");
  if (pos.codigo < 0 && pos.produto < 0) throw new ErroInventarioPlanilha("A planilha precisa da coluna codigo ou da coluna produto, para saber de qual produto é cada linha.");
  return pos;
}

/**
 * Lê a planilha preenchida contra os produtos DESTE inventário (local e categoria escolhidos). Casa pelo código e, sem
 * código, pelo nome (sem acento e sem diferença de maiúsculas). Erro por linha: produto que não está no inventário,
 * nome repetido em dois produtos, quantidade inválida, negativa ou com mais de 3 casas, produto repetido na planilha.
 * Linha sem quantidade não é erro: o produto fica "não contado" (como na contagem pelo celular).
 */
export function lerInventario(tabela: Tabela, produtos: ProdutoDoInventario[]): LeituraInventario {
  const linhas = tabela.filter((l, i) => i === 0 || l.some((c) => texto(c) !== ""));
  if (linhas.length < 2) throw new ErroInventarioPlanilha("A planilha está vazia: preencha a coluna quantidade_contada e envie de novo.");
  if (linhas.length - 1 > MAX_LINHAS_INVENTARIO) throw new ErroInventarioPlanilha(`No máximo ${MAX_LINHAS_INVENTARIO} linhas por planilha.`);
  const pos = colunasDoCabecalho(linhas[0]);

  // O código à vista (SKU ou número) é único na empresa; o número do produto com SKU vale para a planilha baixada antes
  const porVisto = new Map<string, ProdutoDoInventario>();
  const porCodigo = new Map<number, ProdutoDoInventario>();
  const porNome = new Map<string, ProdutoDoInventario[]>();
  for (const p of produtos) {
    if (p.codigo != null) porCodigo.set(p.codigo, p);
    const visto = codigoDoProduto(p);
    if (visto != null) porVisto.set(chaveNome(String(visto)), p);
    const k = chaveNome(p.nome);
    porNome.set(k, [...(porNome.get(k) ?? []), p]);
  }

  const contadas: LinhaInventario[] = [];
  const erros: LinhaInventario[] = [];
  const vistos = new Map<string, number>();
  // A linha da planilha: a posição na tabela original (linhas em branco no meio contam)
  tabela.forEach((l, i) => {
    if (i === 0 || !l.some((c) => texto(c) !== "")) return;
    const linha = i + 1;
    const nomeEscrito = pos.produto >= 0 ? texto(l[pos.produto]) : "";
    const codEscrito = pos.codigo >= 0 ? texto(l[pos.codigo]) : "";
    const qtd = lerQuantidade(l[pos.quantidade]);
    const base: LinhaInventario = { linha, nome: nomeEscrito || (codEscrito ? `código ${codEscrito}` : "") };
    const falha = (erro: string) => { erros.push({ ...base, erro }); };

    // Achar o produto
    let p: ProdutoDoInventario | undefined;
    if (codEscrito) {
      const cod = lerCodigo(codEscrito);
      p = porVisto.get(chaveNome(codEscrito)) ?? (cod == null ? undefined : porCodigo.get(cod));
      if (!p) return falha(`O produto de código ${codEscrito} não está neste inventário (local e categoria escolhidos) ou não controla estoque.`);
    } else if (nomeEscrito) {
      const achados = porNome.get(chaveNome(nomeEscrito)) ?? [];
      if (achados.length > 1) return falha(`Há ${achados.length} produtos com o nome “${nomeEscrito}”. Preencha a coluna codigo.`);
      p = achados[0];
      if (!p) return falha(`“${nomeEscrito}” não está neste inventário (local e categoria escolhidos) ou não controla estoque.`);
    } else return falha("Informe o codigo ou o nome do produto.");

    const linhaP = { ...base, produtoId: p.id, nome: p.nome, codigo: codigoDoProduto(p), unidade: p.unidade };
    if (qtd === undefined) return; // sem quantidade: fica não contado
    if (Number.isNaN(qtd)) return void erros.push({ ...linhaP, erro: "quantidade_contada inválida: use um número (ex.: 3 ou 2,5)." });
    if (qtd < 0) return void erros.push({ ...linhaP, erro: "quantidade_contada não pode ser negativa." });
    if (qtd >= 1_000_000_000) return void erros.push({ ...linhaP, erro: "quantidade_contada grande demais." });
    if (Math.abs(arred(qtd) - qtd) > 1e-9) return void erros.push({ ...linhaP, erro: `quantidade_contada: no máximo ${CASAS} casas decimais.` });
    const antes = vistos.get(p.id);
    if (antes) return void erros.push({ ...linhaP, erro: `Produto repetido: já está na linha ${antes}. Deixe uma linha por produto.` });
    vistos.set(p.id, linha);
    contadas.push({ ...linhaP, quantidade: arred(qtd) });
  });

  return { contadas, erros, semQuantidade: produtos.filter((p) => !vistos.has(p.id)).length };
}

/** As linhas da planilha a baixar: o cabeçalho e um produto por linha, com a quantidade vazia (às cegas: sem saldo). */
export function linhasDaPlanilhaInventario(produtos: ProdutoDoInventario[]): (string | number)[][] {
  return [[...COLUNAS_INVENTARIO], ...produtos.map((p) => [codigoDoProduto(p) ?? "", p.nome, p.unidade, ""])];
}

/** A aba de instruções da planilha */
export const INSTRUCOES_INVENTARIO: string[][] = [
  ["Coluna", "O que preencher"],
  ["codigo", "O código do produto (SKU ou, sem ele, o número). Não altere: é por ele que a linha casa com o produto."],
  ["produto", "O nome do produto (só para conferir; sem código, a linha casa pelo nome)."],
  ["unidade", "A unidade em que contar (só para conferir)."],
  ["quantidade_contada", "Quanto há no local, na unidade do produto (ex.: 3 ou 2,5). Vazio = não contado. 0 = não há nenhum."],
  ["", ""],
  ["Depois", "Envie a planilha em Estoque › Inventários › Novo inventário via planilha. O saldo só muda quando o inventário for concluído."],
];
