/**
 * NF-e de produto (PR3b): emissão em lote, só o sandbox do PlugNotas. Cada origem vira UMA nota com o que a emissão
 * avulsa sugere (natureza pelo cliente, série padrão, com o frete e o desconto da venda, o texto da natureza e das regras). Nada
 * de tributação vem da tela: é a mesma montagem e a mesma reserva de número da emissão de uma nota.
 *
 * - conferir: diz, por origem, se está pronta, o que falta (com atalho) ou se já tem nota; a do emitente vem uma vez.
 * - emitir: uma por vez, na ordem escolhida (os números saem em sequência); a que tem pendência ou já tem nota fica
 *   de fora, sem gastar número. A falha de uma não para as outras.
 */
import { emitirNfeProduto, ErroNfe, propostaNfe, type OrigemNfe } from "@/lib/nfe/emissao-nfe-server";
import type { Pendencia } from "@/lib/nfse/nota";

/** Até quantas origens por lote (cada uma é um envio ao PlugNotas, um depois do outro) */
export const MAXIMO_LOTE_NFE = 30;

export interface ConferenciaOrigem {
  origem: OrigemNfe;
  rotulo: string | null;
  link: string | null;
  destinatario: string | null;
  naturezaNome: string | null;
  valorTotal: number | null;
  itens: number;
  pendencias: Pendencia[];
  avisos: string[];
  notaExistente: { id: string; status: string; serie: number; numero: number } | null;
  pronta: boolean;
}

const chaveOrigem = (o: OrigemNfe) => `${o.tipo}:${o.id}`;

/** Sem repetidas, na ordem em que vieram */
export function origensUnicas(origens: OrigemNfe[]): OrigemNfe[] {
  const vistas = new Set<string>();
  return origens.filter((o) => (vistas.has(chaveOrigem(o)) ? false : (vistas.add(chaveOrigem(o)), true)));
}

async function conferirUma(empresaId: string, origem: OrigemNfe): Promise<{ c: ConferenciaOrigem; emitente: Pendencia[]; serie: { serie: number; proximoNumero: number } | null }> {
  try {
    const p = await propostaNfe(empresaId, { origem });
    const doEmitente = p.pendencias.filter((x) => x.area === "emitente");
    // a receita sem orçamento pede os produtos na tela: no lote, o atalho é emitir por ela
    const daOrigem = p.pendencias.filter((x) => x.area !== "emitente").map((x) => (x.chave === "sem-itens" && !p.origem.linhasDaOrigem
      ? { ...x, texto: "Receita sem orçamento: os produtos são escolhidos na emissão por ela.", link: p.origem.link, rotuloLink: "Abrir a receita" } : x));
    const naturezaNome = p.naturezas.find((n) => n.id === p.naturezaId)?.nome ?? null;
    const serie = p.series.find((s) => s.id === p.serieId) ?? null;
    const notaExistente = p.notaExistente ? { id: p.notaExistente.id, status: p.notaExistente.status, serie: p.notaExistente.serie, numero: p.notaExistente.numero } : null;
    return {
      c: {
        origem, rotulo: p.origem.rotulo, link: p.origem.link, destinatario: p.destinatario.nome, naturezaNome,
        valorTotal: p.itens.length ? p.valores.valorTotal : null, itens: p.itens.length, pendencias: daOrigem, avisos: p.avisos,
        notaExistente, pronta: !daOrigem.length && !doEmitente.length && !notaExistente,
      },
      emitente: doEmitente,
      serie: serie ? { serie: serie.serie, proximoNumero: serie.proximoNumero } : null,
    };
  } catch (e) {
    if (!(e instanceof ErroNfe)) throw e;
    return {
      c: { origem, rotulo: null, link: null, destinatario: null, naturezaNome: null, valorTotal: null, itens: 0,
        pendencias: [{ area: "nota", texto: e.message }], avisos: [], notaExistente: null, pronta: false },
      emitente: [], serie: null,
    };
  }
}

export async function conferirLoteNfe(empresaId: string, origens: OrigemNfe[]) {
  const lista = origensUnicas(origens);
  if (!lista.length) throw new ErroNfe("Selecione as receitas da nota.", 400);
  if (lista.length > MAXIMO_LOTE_NFE) throw new ErroNfe(`Até ${MAXIMO_LOTE_NFE} notas por lote.`, 400);
  const conferidas = [];
  // uma por vez: a montagem consulta o município e as regras; em paralelo, 30 de uma vez pesariam no banco
  for (const o of lista) conferidas.push(await conferirUma(empresaId, o));
  // as do emitente valem para todas: aparecem uma vez, em cima
  const emitente = [...new Map(conferidas.flatMap((x) => x.emitente).map((p) => [p.texto, p])).values()];
  const serie = conferidas.find((x) => x.serie)?.serie ?? null;
  return { origens: conferidas.map((x) => x.c), pendenciasEmitente: emitente, serie, prontas: conferidas.filter((x) => x.c.pronta).length };
}

export interface ResultadoLote {
  origem: OrigemNfe;
  nota: Awaited<ReturnType<typeof emitirNfeProduto>> | null;
  erro: string | null;
  pendencias: Pendencia[];
}

/** Emite, uma por vez, as origens escolhidas. Devolve o resultado de cada; a falha de uma não para as outras. */
export async function emitirLoteNfe(empresaId: string, usuarioId: string | null, origens: OrigemNfe[]): Promise<ResultadoLote[]> {
  const lista = origensUnicas(origens);
  if (!lista.length) throw new ErroNfe("Selecione as receitas da nota.", 400);
  if (lista.length > MAXIMO_LOTE_NFE) throw new ErroNfe(`Até ${MAXIMO_LOTE_NFE} notas por lote.`, 400);
  const resultados: ResultadoLote[] = [];
  for (const origem of lista) {
    try {
      resultados.push({ origem, nota: await emitirNfeProduto(empresaId, usuarioId, { origem }), erro: null, pendencias: [] });
    } catch (e) {
      if (!(e instanceof ErroNfe)) {
        console.error("[nfe lote] falha inesperada", e instanceof Error ? e.message : e);
        resultados.push({ origem, nota: null, erro: "Não foi possível emitir esta nota. Tente de novo.", pendencias: [] });
        continue;
      }
      resultados.push({ origem, nota: null, erro: e.message, pendencias: e.pendencias ?? [] });
    }
  }
  return resultados;
}
