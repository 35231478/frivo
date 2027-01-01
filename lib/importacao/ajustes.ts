/**
 * AJUSTES DA PRÉVIA: o que a pessoa corrige na própria tela, sem voltar à planilha. O arquivo não muda: os ajustes vão
 * junto dele, na prévia e na confirmação, e o servidor os aplica à tabela ANTES da análise (a mesma regra de sempre,
 * tudo ou nada). Puro, sem banco.
 *  - fixos: a coluna que a planilha não tem recebe o mesmo valor em todas as linhas (ex.: o tipo dos contratos);
 *  - linhas: os valores corrigidos de uma linha, ou null = a linha retirada.
 */
import type { Celula, Tabela } from "@/lib/folha/planilha";
import { consertarTabela } from "@/lib/importacao/acento";
import { acharCabecalho, chaveNome, ehTotal, ErroImportacao, mapearCabecalho, MAX_LINHAS_IMPORTACAO, type ColunaImportacao, type LigacaoColunas, type Ligacoes } from "@/lib/importacao/motor";
import { nomeDaColuna } from "@/lib/importacao/nome-coluna";

export interface Ajustes {
  /** coluna do modelo → valor de todas as linhas */
  fixos?: Record<string, string>;
  /** número da linha na planilha → coluna do modelo → valor corrigido; null = linha retirada */
  linhas?: Record<string, Record<string, string> | null>;
}

const MSG = "Correção da planilha inválida. Envie o arquivo de novo.";
const MAX_VALOR = 2000;
/** O cabeçalho da coluna que só existe na tela (a planilha não a tem) */
const SUFIXO = " (preenchida na tela)";

/** Lê os ajustes que vieram da tela (JSON): só colunas deste modelo, linha com número e texto curto. Fora disso, recusa. */
export function lerAjustes(bruto: unknown, colunas: readonly ColunaImportacao[]): Ajustes | undefined {
  if (bruto == null || bruto === "") return undefined;
  let v: unknown;
  try { v = typeof bruto === "string" ? JSON.parse(bruto) : bruto; } catch { throw new ErroImportacao(MSG); }
  const objeto = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
  if (!objeto(v)) throw new ErroImportacao(MSG);
  const chaves = new Set(colunas.map((c) => c.chave));
  const valores = (x: unknown): Record<string, string> => {
    if (!objeto(x)) throw new ErroImportacao(MSG);
    return Object.fromEntries(Object.entries(x).map(([k, t]) => {
      if (!chaves.has(k) || typeof t !== "string" || t.length > MAX_VALOR) throw new ErroImportacao(MSG);
      return [k, t];
    }));
  };
  const saida: Ajustes = {};
  if (v.fixos !== undefined) saida.fixos = valores(v.fixos);
  if (v.linhas !== undefined) {
    if (!objeto(v.linhas)) throw new ErroImportacao(MSG);
    const ls = Object.entries(v.linhas);
    if (ls.length > MAX_LINHAS_IMPORTACAO) throw new ErroImportacao(MSG);
    saida.linhas = Object.fromEntries(ls.map(([n, x]) => {
      if (!/^\d{1,7}$/.test(n)) throw new ErroImportacao(MSG);
      return [n, x === null ? null : valores(x)];
    }));
  }
  return saida;
}

/** A tabela com os ajustes, numa cópia: a linha retirada fica em branco, e as outras guardam o número que têm na planilha */
export function aplicarAjustes(tabela: Tabela, colunas: ColunaImportacao[], ligacoes: Ligacoes | undefined, ajustes: Ajustes | undefined): { tabela: Tabela; ligacoes: Ligacoes | undefined } {
  const fixos = Object.entries(ajustes?.fixos ?? {}).filter(([, v]) => v.trim());
  const linhas = Object.entries(ajustes?.linhas ?? {});
  if (!fixos.length && !linhas.length) return { tabela, ligacoes };
  // O cabeçalho e as colunas como a análise vai ler (com o acento consertado); os valores entram na tabela original
  const lida = consertarTabela(tabela);
  const iCab = acharCabecalho(lida, colunas, ligacoes);
  if (iCab < 0) return { tabela, ligacoes };
  const { mapa } = mapearCabecalho(lida[iCab], colunas, ligacoes);
  const nova: Celula[][] = tabela.map((l) => [...l]);
  const novas: Ligacoes = {};
  let largura = nova.reduce((n, l) => Math.max(n, l.length), 0);
  const posicao = (chave: string) => {
    let i = mapa.get(chave);
    if (i === undefined) {
      i = largura++;
      const nome = (colunas.find((c) => c.chave === chave)?.titulo ?? chave) + SUFIXO;
      while (nova[iCab].length < i) nova[iCab].push(null);
      nova[iCab][i] = nome; novas[chave] = nome; mapa.set(chave, i);
    }
    return i;
  };
  const gravar = (l: Celula[], i: number, v: string) => { while (l.length < i) l.push(null); l[i] = v.trim() === "" ? null : v; };
  const vazia = (c: Celula) => c == null || String(c).trim() === "";
  // O rodapé "Total geral", sozinho na linha, não recebe o valor: com outra coluna preenchida, ele viraria cadastro
  const linhasDeDado = nova.slice(iCab + 1).filter((l) => { const n = l.filter((c) => !vazia(c)).length; return n > 1 || (n === 1 && !ehTotal(l)); });
  for (const [chave, v] of fixos) {
    const i = posicao(chave);
    for (const l of linhasDeDado) if (vazia(l[i] ?? null)) gravar(l, i, v);
  }
  for (const [n, valores] of linhas) {
    const k = Number(n) - 1;
    if (k <= iCab || k >= nova.length) continue;
    if (valores === null) { nova[k] = []; continue; }
    for (const [chave, v] of Object.entries(valores)) gravar(nova[k], posicao(chave), v);
  }
  return { tabela: nova, ligacoes: Object.keys(novas).length ? { ...ligacoes, ...novas } : ligacoes };
}

/** A ligação sem as colunas que só existem na tela: quem liga escolhe entre as da planilha */
export function ligacaoDaPlanilha(l: LigacaoColunas): LigacaoColunas {
  return {
    ...l, cabecalho: l.cabecalho.filter((h) => !h.endsWith(SUFIXO)),
    ligadas: Object.fromEntries(Object.entries(l.ligadas).map(([k, h]) => [k, h?.endsWith(SUFIXO) ? null : h])),
  };
}

/** As colunas que identificam o cadastro: o que se corrige na linha que repete outra */
const CHAVES = new Set(["nome", "cnpj_cpf", "cpf", "codigo", "sku", "produto", "numero", "numero_serie", "patrimonio", "placa"]);
/** As colunas do modelo que os motivos de uma linha citam: são os campos que a tela abre para corrigir */
export function colunasDoMotivo<C extends Pick<ColunaImportacao, "chave" | "titulo">>(motivos: readonly string[], colunas: readonly C[]): C[] {
  const comNome = colunas.some((c) => c.chave === "nome");
  const repete = motivos.some((m) => /^Repete a linha \d+/.test(m));
  return colunas.filter((c) => c.chave !== "id_sistema" && motivos.some((m) => {
    // No cadastro com nome, o "numero" é o do endereço
    if (repete && CHAVES.has(c.chave) && !(c.chave === "numero" && comNome)) return true;
    const inicio = /^([a-z0-9_]+)(?=[:\s])/.exec(m)?.[1];
    if (inicio === c.titulo || new RegExp(`\\bcoluna ${c.titulo}\\b`).test(m)) return true;
    const nome = chaveNome(nomeDaColuna(c.titulo));
    return (c.titulo.includes("_") && m.includes(c.titulo)) || (nome.includes(" ") && chaveNome(m).includes(nome));
  }));
}

/** Junta a correção de uma ou mais linhas às que já existiam (null = retirar) */
export function comLinhas(a: Ajustes, novas: Record<string, Record<string, string> | null>): Ajustes {
  const linhas = { ...a.linhas };
  for (const [n, v] of Object.entries(novas)) linhas[n] = v === null ? null : { ...(linhas[n] ?? {}), ...v };
  return { ...a, linhas };
}
/** Quantas linhas a tela corrigiu e quantas retirou */
export function contagemAjustes(a: Ajustes) {
  const ls = Object.values(a.linhas ?? {});
  return { corrigidas: ls.filter((l) => l !== null).length, retiradas: ls.filter((l) => l === null).length };
}
