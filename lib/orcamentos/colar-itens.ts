/**
 * Colar itens de uma planilha no orçamento. A leitura das colunas, dos números e dos títulos é a mesma da planilha da obra
 * (lib/projetos/planilha): aqui ficam o texto copiado, as colunas a mais do orçamento (ambiente e tipo) e a ligação de cada
 * linha com o cadastro. Regra pura: nada entra no orçamento antes de a pessoa conferir.
 */
import { round2 } from "@/lib/arredondar";
import { interpretarLinhas, lerNumero, sugerirLigacao, type CelulaImportada, type ErroImportacao, type Ligacao } from "@/lib/projetos/planilha";
import { MAX_NOME_GRUPO } from "@/lib/orcamentos/grupos";

export const MAX_LINHAS_COLADAS = 500;

/** O que cada coluna colada pode ser; "" = não entra */
export const COLUNAS_COLAR = [
  { id: "descricao", rotulo: "Descrição" }, { id: "quantidade", rotulo: "Quantidade" }, { id: "valorUnitario", rotulo: "Valor unitário" },
  { id: "total", rotulo: "Total (conferência)" }, { id: "codigo", rotulo: "Código" }, { id: "capitulo", rotulo: "Pavimento" }, { id: "ambiente", rotulo: "Ambiente" },
  { id: "observacao", rotulo: "Observação" }, { id: "tipo", rotulo: "Serviço ou produto" },
] as const;
export type ColunaColar = (typeof COLUNAS_COLAR)[number]["id"];
export type Colunas = (ColunaColar | "")[];

const semAcento = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Colunas por TAB e linhas por quebra. A célula com quebra ou aspas vem entre aspas, com as de dentro dobradas */
export function lerTextoColado(texto: string): string[][] {
  const linhas: string[][] = [];
  let linha: string[] = [], celula = "", aspas = false;
  const t = texto.replace(/\r\n?/g, "\n");
  const fechar = () => { linha.push(celula.replace(/\s+/g, " ").trim()); celula = ""; };
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (aspas) {
      if (c !== '"') celula += c; else if (t[i + 1] === '"') { celula += '"'; i++; } else aspas = false;
    } else if (c === '"' && !celula && fechaAspas(t, i)) aspas = true;
    else if (c === "\t") fechar();
    else if (c === "\n") { fechar(); linhas.push(linha); linha = []; }
    else celula += c;
  }
  fechar(); linhas.push(linha);
  const uteis = linhas.filter((l) => l.some(Boolean));
  const largura = Math.max(0, ...uteis.map((l) => l.length));
  return uteis.map((l) => [...l, ...Array<string>(largura - l.length).fill("")]);
}
/** Aspas de polegada no começo da célula (`"1/4`) não abrem célula: só vale a que fecha antes de um TAB, uma quebra ou o fim */
function fechaAspas(t: string, i: number): boolean {
  for (let k = i + 1; k < t.length; k++) if (t[k] === '"') { if (t[k + 1] === '"') { k++; continue; } return k + 1 >= t.length || t[k + 1] === "\t" || t[k + 1] === "\n"; }
  return false;
}

const APELIDOS: Partial<Record<ColunaColar, string[]>> = {
  capitulo: ["pavimento", "andar", "piso"], ambiente: ["ambiente", "sala", "local", "comodo"], observacao: ["observacao", "obs", "obs."], tipo: ["tipo", "servico ou produto", "servico/produto"],
};

/** O cabeçalho (quando a primeira linha é um) e a ligação sugerida; sem cabeçalho, pelo que há em cada coluna */
export function sugerirColunas(linhas: readonly string[][]): { colunas: Colunas; comCabecalho: boolean } {
  const largura = linhas[0]?.length ?? 0;
  const colunas: Colunas = Array<ColunaColar | "">(largura).fill("");
  const primeira = linhas[0] ?? [];
  const extras = primeira.map((h) => (Object.entries(APELIDOS).find(([, nomes]) => nomes!.includes(semAcento(h)))?.[0] ?? "") as ColunaColar | "");
  const l = sugerirLigacao(primeira.map((h, i) => (extras[i] ? "" : h)));
  // "Suporte para unidade" começa como um nome de coluna, mas é item: cabeçalho não tem número
  if (l.descricao !== undefined && !primeira.some((c) => lerNumero(c) !== null)) {
    extras.forEach((e, i) => { colunas[i] = e; });
    for (const [campo, i] of Object.entries(l)) if (campo !== "unidade" && !(campo === "capitulo" && colunas.includes("capitulo"))) colunas[i!] = campo as ColunaColar;
    return { colunas, comCabecalho: true };
  }
  const coluna = (i: number) => linhas.map((x) => x[i]).filter(Boolean);
  const letras = (i: number) => coluna(i).reduce((s, c) => s + (lerNumero(c) === null ? c.length : 0), 0) / Math.max(1, coluna(i).length);
  const numerica = (i: number) => coluna(i).length > 0 && coluna(i).filter((c) => lerNumero(c) !== null).length >= coluna(i).length * 0.8;
  const indices = primeira.map((_, i) => i);
  const textos = indices.filter((i) => !numerica(i) && coluna(i).length);
  const descricao = textos.sort((a, b) => letras(b) - letras(a))[0] ?? 0;
  if (largura) colunas[descricao] = "descricao";
  // Os números depois da descrição: quantidade, valor unitário e total, nessa ordem
  (["quantidade", "valorUnitario", "total"] as const).forEach((c, k) => { const i = indices.filter((x) => x > descricao && numerica(x))[k]; if (i !== undefined) colunas[i] = c; });
  return { colunas, comCabecalho: false };
}

export interface DoCadastro { id: string; codigo?: string | number | null; codigoOrigem?: string | null; nome: string; grupo?: "SERVICO" | "PRODUTO" }
export interface ItemColado {
  linha: number; descricao: string; quantidade: number;
  /** null = a planilha não trouxe o preço */
  valorUnitario: number | null;
  /** Só quando o unitário tem mais de dois decimais: o total da planilha é o que vale */
  valorTotal: number | null;
  observacao: string | null; pavimento: string | null; ambiente: string | null; tipo: "SERVICO" | "PRODUTO"; cadastroId: string | null;
}
export interface Colagem { itens: ItemColado[]; erros: ErroImportacao[]; grupos: number; total: number }

const nomeDoGrupo = (v: string | null | undefined) => v?.replace(/\s+/g, " ").trim().slice(0, MAX_NOME_GRUPO).trim() || null;
const doTipo = (v: string): "SERVICO" | "PRODUTO" | null => { const t = semAcento(v); return /^(s$|serv|mao de obra)/.test(t) ? "SERVICO" : /^(p$|prod|mat|peca|equip)/.test(t) ? "PRODUTO" : null; };

/**
 * `tipoPadrao`: o tipo do item sem cadastro quando a planilha não diz. O cadastro casa pelo código e, sem ele, pelo nome
 * igual; dois cadastros possíveis = nenhum (a pessoa escolhe depois).
 */
export function interpretarColagem(linhas: readonly string[][], colunas: Colunas, op: { comCabecalho: boolean; tipoPadrao: "SERVICO" | "PRODUTO"; cadastro: readonly DoCadastro[] }): Colagem {
  const indice = (c: ColunaColar) => { const i = colunas.indexOf(c); return i < 0 ? undefined : i; };
  if (indice("descricao") === undefined) return { itens: [], erros: [], grupos: 0, total: 0 };
  const ligacao: Ligacao = {};
  for (const c of ["capitulo", "codigo", "descricao", "quantidade", "valorUnitario", "total"] as const) { const i = indice(c); if (i !== undefined) ligacao[c] = i; }
  const inicio = op.comCabecalho ? 1 : 0;
  const celula = (linha: number, c: ColunaColar) => { const i = indice(c); return i === undefined ? "" : linhas[linha - 1][i] ?? ""; };
  // A quantidade que falta vale 1, e o unitário que falta sai do total. Só com nomes, cada linha é um item, não um título
  const largura = linhas[0]?.length ?? 0, soNomes = !["quantidade", "valorUnitario", "total"].some((c) => colunas.includes(c as ColunaColar));
  const [colQtd, colUnit] = [ligacao.quantidade ?? largura, ligacao.valorUnitario ?? largura + 1];
  const completas = linhas.map((l, k): CelulaImportada[] => {
    const [q, v, t] = (["quantidade", "valorUnitario", "total"] as const).map((c) => celula(k + 1, c));
    if (!q && !v && !t && !soNomes) return l;
    const x: CelulaImportada[] = [...l], total = lerNumero(t), qtd = q ? lerNumero(q) : 1;
    if (!q) x[colQtd] = 1;
    if (!v && total !== null && qtd) x[colUnit] = total / qtd;
    return x;
  });
  const r = interpretarLinhas(completas.slice(inicio), { ...ligacao, quantidade: colQtd, valorUnitario: colUnit }, inicio + 1);

  const porCodigo = new Map<string, DoCadastro[]>(), porNome = new Map<string, DoCadastro[]>();
  const juntar = (m: Map<string, DoCadastro[]>, k: string, c: DoCadastro) => { if (k) m.set(k, [...(m.get(k) ?? []), c]); };
  for (const c of op.cadastro) { juntar(porNome, semAcento(c.nome), c); for (const k of new Set([semAcento(c.codigo), semAcento(c.codigoOrigem)])) juntar(porCodigo, k, c); }
  const casar = (codigo: string | null, nome: string, tipo: ItemColado["tipo"] | null) => {
    for (const achados of [porCodigo.get(semAcento(codigo)), porNome.get(semAcento(nome))]) {
      const vale = (achados ?? []).filter((c) => !tipo || c.grupo === tipo);
      // O número da linha da planilha (1, 2, 3) costuma vir como código: só vale com o nome junto
      if (vale.length === 1 && (achados !== porCodigo.get(semAcento(codigo)) || !/^\d{1,3}(\.\d+)*$/.test(codigo ?? "") || semAcento(vale[0].nome) === semAcento(nome))) return vale[0];
    }
    return null;
  };

  // "1.1 Recepção" embaixo de "1 Térreo" é o ambiente; o título sem número é sempre um pavimento
  let pavimento: string | null = null, ambiente: string | null = null;
  const itens: ItemColado[] = [];
  for (const l of r.linhas) {
    if (l.tipo === "CAPITULO") {
      const nivel = /^\s*\d+\.\d+/.test(l.codigo ?? l.descricao) && pavimento;
      const nome = nomeDoGrupo(l.descricao.replace(/^\s*\d+(\.\d+)*\s*[-.)]?\s+(?=\D)/, ""));
      if (nivel) ambiente = nome; else { pavimento = nome; ambiente = null; }
      continue;
    }
    const tipoDito = doTipo(celula(l.linha, "tipo"));
    const c = casar(l.codigo, l.descricao, tipoDito);
    const quantidade = round2(l.quantidade), semPreco = !celula(l.linha, "valorUnitario") && !celula(l.linha, "total");
    const valorUnitario = semPreco ? null : round2(l.valorUnitario);
    const total = semPreco ? null : lerNumero(celula(l.linha, "total")) ?? round2(l.quantidade * l.valorUnitario);
    const pav = ligacao.capitulo !== undefined ? nomeDoGrupo(celula(l.linha, "capitulo")) : pavimento;
    itens.push({
      linha: l.linha, descricao: l.descricao.slice(0, 500), quantidade, valorUnitario,
      valorTotal: valorUnitario !== null && total !== null && round2(valorUnitario * quantidade) !== round2(total) ? round2(total) : null,
      observacao: celula(l.linha, "observacao").slice(0, 500) || null, pavimento: pav,
      ambiente: pav ? (indice("ambiente") !== undefined ? nomeDoGrupo(celula(l.linha, "ambiente")) : ambiente) : null,
      tipo: c?.grupo ?? tipoDito ?? op.tipoPadrao, cadastroId: c?.id ?? null,
    });
  }
  return {
    itens, erros: r.erros, grupos: new Set(itens.map((i) => semAcento(i.pavimento)).filter(Boolean)).size,
    total: round2(itens.reduce((s, i) => s + (i.valorTotal ?? round2(i.quantidade * (i.valorUnitario ?? 0))), 0)),
  };
}
