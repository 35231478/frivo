/**
 * Frente F, item 2: NFS-e em lote, o servidor (o zip do período). As regras estão em lib/nfse/lote.ts.
 *
 * Empresa SEMPRE a da sessão (quem chama passa). O PDF e o XML vêm do PlugNotas pelo nosso servidor (o mesmo
 * `baixarNfse` do botão de cada nota), com o token, que nunca vai ao navegador.
 */
import { prisma } from "@/lib/prisma";
import { baixarNfse, ErroPlugNotas } from "@/lib/nfse/plugnotas";
import type { Ambiente } from "@/lib/nfse/regras";
import { ORIGEM_IMPORTADA, WHERE_COM_ARQUIVO, wherePeriodo } from "@/lib/nfse/central";
import { xmlGuardado } from "@/lib/nfse/importar-xml";
import { lerPeriodo, type Periodo } from "@/lib/periodo";
import type { ParamsUrl } from "@/lib/listagem";
import { montarZip, semRepetir, type ArquivoZip } from "@/lib/zip";
import {
  AMBIENTE_DO_LOTE, DOWNLOADS_SIMULTANEOS, MSG_LOTE_GRANDE, MSG_LOTE_VAZIO, NOTAS_LOTE_MAX, STATUS_DO_LOTE, arquivoDaNota,
  nomeDoLote, resumoCsv, totaisDoLote, type FaltaDoLote, type NotaDoLote,
} from "@/lib/nfse/lote";

export class ErroLote extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = "ErroLote";
  }
}

/** O período do lote: o mesmo da tela (lerPeriodo, com "todo o período" permitido) */
export const periodoDoLote = (sp: ParamsUrl, agora = new Date()) => lerPeriodo(sp, agora, { permitirTodos: true });

/** As notas que o zip leva: de produção, autorizadas ou canceladas, com o arquivo no emissor */
const whereDoLote = (empresaId: string, periodo: Periodo) => ({
  empresaId, ambiente: AMBIENTE_DO_LOTE, status: { in: [...STATUS_DO_LOTE] }, AND: [WHERE_COM_ARQUIVO], ...wherePeriodo(periodo),
});

/** O período tem alguma nota para o zip? Sem nenhuma, a tela desliga "Baixar as NFS-e do período" e diz o motivo. */
export const temNotaNoLote = async (empresaId: string, periodo: Periodo) =>
  (await prisma.notaFiscal.findFirst({ where: whereDoLote(empresaId, periodo), select: { id: true } })) !== null;

/** As notas do lote, pela data da nota; uma a mais que o teto, para saber que passou */
async function notasDoPeriodo(empresaId: string, periodo: Periodo) {
  const linhas = await prisma.notaFiscal.findMany({
    where: whereDoLote(empresaId, periodo),
    select: {
      id: true, numero: true, status: true, autorizadaEm: true, criadoEm: true, tomadorNome: true, tomadorCpfCnpj: true,
      valorServicos: true, issRetido: true, codigoVerificacao: true, plugnotasId: true, ambiente: true, origem: true, xmlUrl: true,
    },
    take: NOTAS_LOTE_MAX + 1,
  });
  return linhas
    .map((n) => ({ ...n, valorServicos: Number(n.valorServicos) }))
    .sort((a, b) => (a.autorizadaEm ?? a.criadoEm).getTime() - (b.autorizadaEm ?? b.criadoEm).getTime() || (a.numero ?? "").localeCompare(b.numero ?? ""));
}

/** Faz `fn` em cada item, no máximo `n` ao mesmo tempo, na ordem dos itens */
async function emParalelo<T, R>(itens: T[], n: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const saida = new Array<R>(itens.length);
  let proximo = 0;
  await Promise.all(Array.from({ length: Math.min(n, itens.length) }, async () => {
    while (proximo < itens.length) {
      const i = proximo++;
      saida[i] = await fn(itens[i]);
    }
  }));
  return saida;
}

/**
 * O zip do período: o PDF e o XML de cada nota e o resumo.csv. O arquivo que o PlugNotas não devolver vira uma linha no
 * resumo (o lote não cai por uma nota); se NENHUM arquivo vier, é erro (o PlugNotas está fora ou o token não vale).
 */
export async function montarLote(empresaId: string, sp: ParamsUrl, agora = new Date()) {
  const periodo = periodoDoLote(sp, agora);
  const notas = await notasDoPeriodo(empresaId, periodo);
  if (!notas.length) throw new ErroLote(MSG_LOTE_VAZIO, 404);
  if (notas.length > NOTAS_LOTE_MAX) throw new ErroLote(MSG_LOTE_GRANDE, 413);
  // A importada só tem o XML, guardado na própria nota
  const pedidos = notas.flatMap((n) => (n.origem === ORIGEM_IMPORTADA ? ["xml"] as const : ["pdf", "xml"] as const).map((tipo) => ({ n, tipo })));
  const faltas: FaltaDoLote[] = [];
  const baixados = await emParalelo(pedidos, DOWNLOADS_SIMULTANEOS, async ({ n, tipo }) => {
    try {
      const bytes = xmlGuardado(n.xmlUrl) ?? (await baixarNfse(n.ambiente as Ambiente, tipo, n.plugnotasId!)).bytes;
      return { nome: arquivoDaNota(n, tipo), bytes, data: n.autorizadaEm ?? n.criadoEm } satisfies ArquivoZip;
    } catch (e) {
      faltas.push({ notaId: n.id, tipo, motivo: e instanceof ErroPlugNotas ? e.message : "erro ao baixar do PlugNotas" });
      return null;
    }
  });
  const arquivos = baixados.filter((a): a is NonNullable<typeof a> => !!a);
  if (!arquivos.length) throw new ErroLote(`O PlugNotas não devolveu nenhum arquivo. ${faltas[0]?.motivo ?? ""}`.trim(), 502);
  const nomes = semRepetir(arquivos.map((a) => a.nome));
  const resumo: NotaDoLote[] = notas.map(({ plugnotasId: _p, ambiente: _a, origem: _o, xmlUrl: _x, ...n }) => n);
  const zip = montarZip([
    ...arquivos.map((a, i) => ({ ...a, nome: nomes[i] })),
    { nome: "resumo.csv", bytes: new TextEncoder().encode(resumoCsv(resumo, faltas)) },
  ], agora);
  return { zip, nome: nomeDoLote(periodo), periodo, totais: totaisDoLote(notas), faltas };
}
