/**
 * Frente F, item 2: NFS-e em lote, o servidor. As regras estão em lib/nfse/lote.ts.
 *
 * Empresa SEMPRE a da sessão (quem chama passa): as notas, os contadores e o registro do envio são lidos com ela. O PDF e
 * o XML vêm do PlugNotas pelo nosso servidor (o mesmo `baixarNfse` do botão de cada nota), com o token, que nunca vai ao
 * navegador. O envio usa o e-mail da casa (lib/email.ts), com o modelo "Notas fiscais ao contador", editável por empresa,
 * e fica no registro de e-mails (email_log) com o período: é dele que sai o "último envio" do diálogo.
 */
import { prisma } from "@/lib/prisma";
import { baixarNfse, ErroPlugNotas } from "@/lib/nfse/plugnotas";
import type { Ambiente } from "@/lib/nfse/regras";
import { escaparHtml } from "@/lib/email-templates";
import { wherePeriodo } from "@/lib/nfse/central";
import { lerPeriodo, type Periodo } from "@/lib/periodo";
import type { ParamsUrl } from "@/lib/listagem";
import { montarZip, semRepetir, type ArquivoZip } from "@/lib/zip";
import { enviarEmail } from "@/lib/email";
import { listarContadores } from "@/lib/contador/acessos-server";
import { formatarMoeda } from "@/lib/utils";
import {
  AMBIENTE_DO_LOTE, ANEXO_LOTE_MAX, DOWNLOADS_SIMULTANEOS, MSG_ANEXO_GRANDE, MSG_LOTE_GRANDE, MSG_LOTE_VAZIO, NOTAS_LOTE_MAX,
  STATUS_DO_LOTE, arquivoDaNota, chaveDoPeriodo, conferirDestinatarios, legendaDoLote, nomeDoLote, resumoCsv, totaisDoLote,
  type FaltaDoLote, type NotaDoLote,
} from "@/lib/nfse/lote";

export class ErroLote extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = "ErroLote";
  }
}

/** O tipo do registro de e-mail do lote (email_log.referencia_tipo); a referência é a chave do período */
export const REFERENCIA_LOTE = "NFSE_LOTE";
export const TIPO_EMAIL_LOTE = "NOTAS_FISCAIS_CONTADOR";

/** O período do lote: o mesmo da tela (lerPeriodo, com "todo o período" permitido) */
export const periodoDoLote = (sp: ParamsUrl, agora = new Date()) => lerPeriodo(sp, agora, { permitirTodos: true });

/** As notas do lote, pela data da nota; uma a mais que o teto, para saber que passou */
async function notasDoPeriodo(empresaId: string, periodo: Periodo) {
  const linhas = await prisma.notaFiscal.findMany({
    where: { empresaId, ambiente: AMBIENTE_DO_LOTE, status: { in: [...STATUS_DO_LOTE] }, plugnotasId: { not: null }, ...wherePeriodo(periodo) },
    select: {
      id: true, numero: true, status: true, autorizadaEm: true, criadoEm: true, tomadorNome: true, tomadorCpfCnpj: true,
      valorServicos: true, issRetido: true, codigoVerificacao: true, plugnotasId: true, ambiente: true,
    },
    take: NOTAS_LOTE_MAX + 1,
  });
  return linhas
    .map((n) => ({ ...n, valorServicos: Number(n.valorServicos) }))
    .sort((a, b) => (a.autorizadaEm ?? a.criadoEm).getTime() - (b.autorizadaEm ?? b.criadoEm).getTime() || (a.numero ?? "").localeCompare(b.numero ?? ""));
}

/** O diálogo: o período, quantas notas, o valor, os contadores da empresa (sugeridos) e o último envio deste período */
export async function previaDoLote(empresaId: string, sp: ParamsUrl, agora = new Date()) {
  const periodo = periodoDoLote(sp, agora);
  const [notas, contadores, ultimo] = await Promise.all([
    notasDoPeriodo(empresaId, periodo),
    listarContadores(empresaId),
    prisma.emailLog.findFirst({
      where: { empresaId, referenciaTipo: REFERENCIA_LOTE, referenciaId: chaveDoPeriodo(periodo), status: "ENVIADO" },
      orderBy: { enviadoEm: "desc" }, select: { para: true, enviadoEm: true },
    }),
  ]);
  const totais = totaisDoLote(notas);
  return {
    periodo: { rotulo: periodo.rotulo, chave: chaveDoPeriodo(periodo) },
    nomeArquivo: nomeDoLote(periodo),
    totais, legenda: legendaDoLote(totais),
    excede: notas.length > NOTAS_LOTE_MAX,
    contadores: contadores.filter((c) => c.email).map((c) => ({ nome: c.nome, email: c.email })),
    ultimoEnvio: ultimo ? { para: ultimo.para, em: ultimo.enviadoEm.toISOString() } : null,
  };
}
export type PreviaLote = Awaited<ReturnType<typeof previaDoLote>>;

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
  const pedidos = notas.flatMap((n) => (["pdf", "xml"] as const).map((tipo) => ({ n, tipo })));
  const faltas: FaltaDoLote[] = [];
  const baixados = await emParalelo(pedidos, DOWNLOADS_SIMULTANEOS, async ({ n, tipo }) => {
    try {
      const a = await baixarNfse(n.ambiente as Ambiente, tipo, n.plugnotasId!);
      return { nome: arquivoDaNota(n, tipo), bytes: a.bytes, data: n.autorizadaEm ?? n.criadoEm } satisfies ArquivoZip;
    } catch (e) {
      faltas.push({ notaId: n.id, tipo, motivo: e instanceof ErroPlugNotas ? e.message : "erro ao baixar do PlugNotas" });
      return null;
    }
  });
  const arquivos = baixados.filter((a): a is NonNullable<typeof a> => !!a);
  if (!arquivos.length) throw new ErroLote(`O PlugNotas não devolveu nenhum arquivo. ${faltas[0]?.motivo ?? ""}`.trim(), 502);
  const nomes = semRepetir(arquivos.map((a) => a.nome));
  const resumo: NotaDoLote[] = notas.map(({ plugnotasId: _p, ambiente: _a, ...n }) => n);
  const zip = montarZip([
    ...arquivos.map((a, i) => ({ ...a, nome: nomes[i] })),
    { nome: "resumo.csv", bytes: new TextEncoder().encode(resumoCsv(resumo, faltas)) },
  ], agora);
  return { zip, nome: nomeDoLote(periodo), periodo, totais: totaisDoLote(notas), faltas, chave: chaveDoPeriodo(periodo) };
}

/** A observação de quem envia, num parágrafo (vazia: nada) */
export function mensagemDoEnvio(m: string | null | undefined): string {
  const t = (m ?? "").trim().slice(0, 1000);
  return t ? `<p>${escaparHtml(t).replace(/\r?\n/g, "<br>")}</p>` : "";
}

/**
 * Envia o zip do período por e-mail (ao contador ou a quem a pessoa digitar). O zip é montado na hora, com as notas de
 * agora; acima do teto de anexo, recusa (o zip ainda pode ser baixado).
 */
export async function enviarLote(empresaId: string, p: { sp: ParamsUrl; para: string[]; mensagem?: string | null; responderPara?: string | null }, agora = new Date()) {
  const problema = conferirDestinatarios(p.para);
  if (problema) throw new ErroLote(problema, 400);
  const lote = await montarLote(empresaId, p.sp, agora);
  if (lote.zip.byteLength > ANEXO_LOTE_MAX) throw new ErroLote(MSG_ANEXO_GRANDE, 413);
  const r = await enviarEmail(empresaId, {
    tipo: TIPO_EMAIL_LOTE,
    para: p.para,
    variaveis: {
      periodo: lote.periodo.tipo === "mes" ? lote.periodo.rotulo.toLowerCase() : lote.periodo.rotulo,
      quantidade_notas: legendaDoLote(lote.totais),
      valor: formatarMoeda(lote.totais.valorAutorizado),
      // A observação de quem envia: texto, escapado aqui (a variável entra como HTML montado pelo sistema)
      mensagem_envio: mensagemDoEnvio(p.mensagem),
    },
    referenciaId: lote.chave,
    referenciaTipo: REFERENCIA_LOTE,
    responderPara: p.responderPara,
    anexos: [{ nome: lote.nome, conteudo: lote.zip }],
  });
  if (!r.ok) throw new ErroLote(r.erro ?? "Não foi possível enviar o e-mail.", 502);
  return { para: p.para, totais: lote.totais, faltas: lote.faltas.length, nome: lote.nome };
}
