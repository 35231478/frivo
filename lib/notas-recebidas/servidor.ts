/**
 * NOTAS RECEBIDAS — servidor: ligar a busca no PlugNotas, buscar as NFS-e recebidas (rotina diária e botão
 * "Atualizar lista") e carregar a tela. Empresa SEMPRE a da sessão (quem chama passa); nada de token, segredo
 * ou endereço do PlugNotas sai daqui.
 *
 * A busca: os períodos de até 31 dias desde a última busca que deu certo (a primeira traz o mês atual e o
 * anterior), página a página. Nota que já está aqui (pelo id do PlugNotas) só tem a situação fiscal conferida
 * (cancelada); nota nova tem o XML baixado e lido, e entra com a chave única por empresa: a mesma nota nunca
 * entra duas vezes, nem com duas buscas ao mesmo tempo. Certificado vencido = não chama o PlugNotas e grava o
 * motivo; erro do PlugNotas = grava a mensagem (já sem segredos) e a tela mostra.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { lerPaginacao, paginaValida, um, type ParamsUrl } from "@/lib/listagem";
import { literalNaBusca } from "@/lib/listas/filtros";
import { lerPeriodo, periodoTela, type Periodo } from "@/lib/periodo";
import { formatarData } from "@/lib/utils";
import { mesmaRaizCnpj } from "@/lib/compras/nfe";
import type { Ambiente } from "@/lib/nfse/regras";
import { ambienteDisponivel, baixarNfse, ErroPlugNotas, listarNfseRecebidas } from "@/lib/nfse/plugnotas";
import { ErroFiscal, ligarBuscaRecebidasNoEmitente } from "@/lib/nfse/emitente-server";
import {
  avisoCertificado, ehErroDeCertificado, ehSituacaoRecebida, ErroXmlRecebido, inicioDaBusca, janelasDeBusca,
  lerNfseNacional, lerResumoNfse, LABEL_SITUACAO_RECEBIDA, SITUACOES_RECEBIDA, type SituacaoRecebida,
} from "@/lib/notas-recebidas/regras";
import { temModulo } from "@/lib/modulos/servidor";
import { situacaoNaTela, valorAPagar } from "@/lib/notas-recebidas/conta";
import { contasParecidas, processarNova, type ContaParecida } from "@/lib/notas-recebidas/lancar-server";

export class ErroRecebidas extends Error {
  constructor(msg: string, public status = 400) { super(msg); }
}

/** Uma busca não baixa mais que isto de XML novos (o resto vem na próxima: as já trazidas não são baixadas de novo) */
export const LIMITE_NOVAS_POR_BUSCA = 300;
/** Páginas de 25 por período, no máximo (proteção contra resposta sem fim) */
const MAX_PAGINAS = 80;
/** O botão não dispara outra busca antes disto */
export const INTERVALO_MINIMO_MS = 60_000;

const SELECT_FISCAL = {
  emitenteCnpj: true, emitenteAmbiente: true, ambiente: true, certificadoId: true, certificadoValidoAte: true,
  recebidasAtiva: true, recebidasAtivadaEm: true, recebidasBuscaEm: true, recebidasErro: true, recebidasErroEm: true,
} as const;
type Fiscal = Prisma.EmpresaFiscalGetPayload<{ select: typeof SELECT_FISCAL }>;

const ambienteDe = (f: Fiscal): Ambiente => ((f.emitenteAmbiente ?? f.ambiente) === "PRODUCAO" ? "PRODUCAO" : "HOMOLOGACAO");

async function gravarErro(empresaId: string, mensagem: string) {
  await prisma.empresaFiscal.update({ where: { empresaId }, data: { recebidasErro: mensagem, recebidasErroEm: new Date() } });
}

/* ───────── Ligar a busca ───────── */

export async function ativarBusca(empresaId: string): Promise<ResultadoBusca> {
  const f = await prisma.empresaFiscal.findUnique({ where: { empresaId }, select: SELECT_FISCAL });
  if (!f?.emitenteCnpj) throw new ErroRecebidas("Cadastre a empresa como emitente em Dados fiscais antes de ligar a busca.", 409);
  const aviso = avisoCertificado({ temCertificado: !!f.certificadoId, validoAte: f.certificadoValidoAte, erroBusca: null });
  if (aviso?.bloqueia) throw new ErroRecebidas(`${aviso.titulo}. ${aviso.passo}`, 409);
  const ambiente = ambienteDe(f);
  if (!ambienteDisponivel(ambiente)) throw new ErroRecebidas("A busca no PlugNotas ainda não está liberada neste ambiente. Fale com o suporte do Frivo.", 503);
  try {
    // O cadastro completo do emitente com as opções da busca (um PATCH só com elas poderia apagar o que está lá)
    await ligarBuscaRecebidasNoEmitente(empresaId);
  } catch (e) {
    if (e instanceof ErroFiscal) throw new ErroRecebidas(e.message, e.status);
    if (e instanceof ErroPlugNotas) {
      await gravarErro(empresaId, e.message);
      throw new ErroRecebidas(e.message, e.status >= 500 ? 502 : 422);
    }
    throw e;
  }
  await prisma.empresaFiscal.update({
    where: { empresaId },
    data: { recebidasAtiva: true, recebidasAtivadaEm: new Date(), recebidasErro: null, recebidasErroEm: null },
  });
  return buscarRecebidas(empresaId);
}

/* ───────── Buscar ───────── */

export interface ResultadoBusca {
  ok: boolean;
  novas: number;
  /** PR2: das novas, as que já viraram conta a pagar sozinhas (as outras ficam "A informar") */
  importadas: number;
  atualizadas: number;
  /** Notas que vieram mas não entraram (XML ilegível ou de outro tomador) */
  ignoradas: number;
  /** Ficou nota para a próxima busca (limite desta) */
  incompleta: boolean;
  motivo?: "inativa" | "sem_emitente" | "certificado" | "ambiente" | "plugnotas" | "cedo";
  erro?: string;
}

const vazio = (r: Partial<ResultadoBusca>): ResultadoBusca => ({ ok: false, novas: 0, importadas: 0, atualizadas: 0, ignoradas: 0, incompleta: false, ...r });

/**
 * Busca as NFS-e recebidas da empresa no PlugNotas e grava as novas. `manual` = o botão (respeita o intervalo
 * mínimo entre buscas). Não lança erro do PlugNotas: devolve `ok: false` com a mensagem (e grava na empresa).
 */
export async function buscarRecebidas(empresaId: string, o: { agora?: Date; manual?: boolean } = {}): Promise<ResultadoBusca> {
  const agora = o.agora ?? new Date();
  const f = await prisma.empresaFiscal.findUnique({ where: { empresaId }, select: SELECT_FISCAL });
  if (!f?.recebidasAtiva) return vazio({ motivo: "inativa", erro: "A busca de notas recebidas não está ligada." });
  if (!f.emitenteCnpj) return vazio({ motivo: "sem_emitente", erro: "Cadastre a empresa como emitente em Dados fiscais." });
  if (o.manual && f.recebidasBuscaEm && agora.getTime() - f.recebidasBuscaEm.getTime() < INTERVALO_MINIMO_MS) {
    return vazio({ ok: true, motivo: "cedo" });
  }
  const aviso = avisoCertificado({ temCertificado: !!f.certificadoId, validoAte: f.certificadoValidoAte, erroBusca: null, agora });
  if (aviso?.bloqueia) {
    // Vencido ou sem certificado: nem chama o PlugNotas (ele também para a busca sozinho)
    const erro = aviso.tipo === "vencido" && f.certificadoValidoAte
      ? `Certificado A1 vencido em ${formatarData(f.certificadoValidoAte)}.`
      : "Nenhum certificado A1 enviado.";
    await gravarErro(empresaId, erro);
    return vazio({ motivo: "certificado", erro });
  }
  const ambiente = ambienteDe(f);
  if (!ambienteDisponivel(ambiente)) return vazio({ motivo: "ambiente", erro: "A busca no PlugNotas ainda não está liberada neste ambiente." });

  const cnpj = f.emitenteCnpj;
  let novas = 0, importadas = 0, atualizadas = 0, ignoradas = 0, incompleta = false, falhas = 0;
  let ultimoErro: ErroPlugNotas | null = null;
  // PR2: a nota nova vira conta a pagar sozinha (sem o Financeiro, fica "A informar")
  const temFinanceiro = await temModulo(empresaId, "financeiro");
  try {
    for (const janela of janelasDeBusca(inicioDaBusca(f.recebidasBuscaEm, agora), agora)) {
      let hash: string | null = null;
      for (let pagina = 0; pagina < MAX_PAGINAS; pagina++) {
        const { notas, proxima } = await listarNfseRecebidas(ambiente, cnpj, { ...janela, hashProximaPagina: hash });
        const resumos = notas.map(lerResumoNfse).filter((r): r is NonNullable<typeof r> => !!r);
        const jaAqui = new Map(
          (await prisma.notaRecebida.findMany({
            where: { empresaId, plugnotasId: { in: resumos.map((r) => r.id) } },
            select: { id: true, plugnotasId: true, situacaoFiscal: true },
          })).map((n) => [n.plugnotasId!, n]),
        );
        for (const r of resumos) {
          const existente = jaAqui.get(r.id);
          if (existente) {
            if (r.cancelada && existente.situacaoFiscal !== "CANCELADA") {
              await prisma.notaRecebida.update({ where: { id: existente.id }, data: { situacaoFiscal: "CANCELADA" } });
              atualizadas++;
            }
            continue;
          }
          if (novas >= LIMITE_NOVAS_POR_BUSCA) { incompleta = true; continue; }
          let entrou: Awaited<ReturnType<typeof gravarNova>>;
          try {
            entrou = await gravarNova(empresaId, cnpj, ambiente, r.id, r.cancelada);
          } catch (e) {
            // O XML DESTA nota não veio: as outras seguem, e a data da busca não avança (a próxima tenta esta de novo).
            // Antes o erro saía do laço: a busca parava na mesma nota toda vez e nenhuma depois dela entrava.
            if (!(e instanceof ErroPlugNotas)) throw e;
            falhas++; ultimoErro = e; incompleta = true;
            continue;
          }
          if (entrou.estado === "nova") {
            novas++;
            if (await processarNova(empresaId, entrou.id, { temFinanceiro, ativadaEm: f.recebidasAtivadaEm }) === "importada") importadas++;
          } else if (entrou.estado === "atualizada") atualizadas++;
          else ignoradas++;
        }
        if (!proxima) break;
        hash = proxima;
      }
    }
  } catch (e) {
    if (e instanceof ErroPlugNotas) {
      await gravarErro(empresaId, e.message);
      return vazio({ novas, importadas, atualizadas, ignoradas, motivo: ehErroDeCertificado(e.message) ? "certificado" : "plugnotas", erro: e.message });
    }
    throw e;
  }
  // Nenhuma nota baixou e todas falharam: é a busca (token, certificado, PlugNotas fora), não uma nota. Como antes
  if (ultimoErro && !novas && !atualizadas) {
    await gravarErro(empresaId, ultimoErro.message);
    return vazio({ novas, atualizadas, ignoradas, motivo: ehErroDeCertificado(ultimoErro.message) ? "certificado" : "plugnotas", erro: ultimoErro.message });
  }
  // Com nota deixada para depois, a próxima busca refaz o mesmo período (as que já entraram não são baixadas de novo)
  const avisoFalhas = ultimoErro ? `${falhas === 1 ? "1 nota não baixou" : `${falhas} notas não baixaram`} (${ultimoErro.message.replace(/\.+$/, "")}). A próxima busca tenta de novo.` : null;
  await prisma.empresaFiscal.update({
    where: { empresaId },
    data: { ...(incompleta ? {} : { recebidasBuscaEm: agora }), recebidasErro: avisoFalhas, recebidasErroEm: avisoFalhas ? agora : null },
  });
  return { ok: true, novas, importadas, atualizadas, ignoradas, incompleta };
}

type Gravada = { estado: "nova"; id: string } | { estado: "atualizada" | "ignorada" };

/** Baixa o XML de uma nota nova, lê e grava. "ignorada" = XML ilegível ou a nota não é desta empresa */
async function gravarNova(empresaId: string, cnpj: string, ambiente: Ambiente, plugnotasId: string, cancelada: boolean): Promise<Gravada> {
  const { bytes } = await baixarNfse(ambiente, "xml", plugnotasId);
  const xml = new TextDecoder("utf-8").decode(bytes);
  let nota;
  try {
    nota = lerNfseNacional(xml);
  } catch (e) {
    if (e instanceof ErroXmlRecebido) return { estado: "ignorada" };
    throw e;
  }
  // A empresa precisa ser a tomadora (o PlugNotas filtra; aqui é a segunda trava)
  if (!nota.tomadorDocumento || !mesmaRaizCnpj(nota.tomadorDocumento, cnpj)) return { estado: "ignorada" };
  const dados = {
    tipo: "NFSE", plugnotasId, ambiente: nota.ambiente ?? ambiente,
    emitenteCnpj: nota.emitente.documento.slice(0, 14), emitenteNome: nota.emitente.nome.slice(0, 200),
    numero: nota.numero, serie: nota.serie, dataEmissao: nota.dataEmissao,
    competencia: nota.competencia ? new Date(`${nota.competencia}T12:00:00Z`) : null,
    valor: nota.valor, valorLiquido: nota.valorLiquido, descricao: nota.descricao?.slice(0, 2000) ?? null,
    situacaoFiscal: cancelada ? "CANCELADA" : "AUTORIZADA", xml, xmlCompleto: true,
  };
  // Já estava (a nota entrou com outro id, ou outra busca ao mesmo tempo): só completa o id e a situação
  const completar = async () => {
    await prisma.notaRecebida.updateMany({
      where: { empresaId, chave: nota.chave },
      data: { plugnotasId, ...(cancelada ? { situacaoFiscal: "CANCELADA" } : {}) },
    });
    return { estado: "atualizada" as const };
  };
  if (await prisma.notaRecebida.findFirst({ where: { empresaId, chave: nota.chave }, select: { id: true } })) return completar();
  try {
    const criada = await prisma.notaRecebida.create({ data: { empresaId, chave: nota.chave, ...dados }, select: { id: true } });
    return { estado: "nova", id: criada.id };
  } catch (e) {
    if ((e as { code?: string })?.code === "P2002") return completar();
    throw e;
  }
}

/** A rotina diária: todas as empresas com a busca ligada, uma de cada vez (erro de uma não para as outras) */
export async function buscarRecebidasDeTodas(agora: Date = new Date()) {
  const empresas = await prisma.empresaFiscal.findMany({ where: { recebidasAtiva: true }, select: { empresaId: true } });
  let novas = 0, comErro = 0;
  for (const { empresaId } of empresas) {
    try {
      const r = await buscarRecebidas(empresaId, { agora });
      novas += r.novas;
      if (!r.ok) comErro++;
    } catch {
      comErro++;
    }
  }
  return { empresas: empresas.length, novas, comErro };
}

/* ───────── A tela ───────── */

export interface FiltrosRecebidas {
  periodo: Periodo;
  q: string;
  situacao: SituacaoRecebida | null;
  pagina: number;
  porPagina: number;
}

export function lerFiltrosRecebidas(sp: ParamsUrl, agora = new Date()): FiltrosRecebidas {
  const situacao = um(sp.situacao);
  return {
    periodo: lerPeriodo(sp, agora, { permitirTodos: true }),
    q: um(sp.q).trim().slice(0, 100),
    situacao: ehSituacaoRecebida(situacao) ? situacao : null,
    ...lerPaginacao(sp),
  };
}

function whereRecebidas(empresaId: string, f: Pick<FiltrosRecebidas, "periodo" | "q">): Prisma.NotaRecebidaWhereInput {
  const faixa = { ...(f.periodo.gte ? { gte: f.periodo.gte } : {}), ...(f.periodo.lt ? { lt: f.periodo.lt } : {}) };
  const digitos = f.q.replace(/\D/g, "");
  const texto = literalNaBusca(f.q); // "%" e "_" como texto (o Prisma não escapa o LIKE)
  return {
    empresaId,
    tipo: "NFSE",
    ...(Object.keys(faixa).length ? { dataEmissao: faixa } : {}),
    ...(f.q ? {
      OR: [
        { emitenteNome: { contains: texto, mode: "insensitive" } },
        { numero: { contains: texto, mode: "insensitive" } },
        ...(digitos.length >= 3 ? [{ emitenteCnpj: { contains: digitos } }] : []),
      ],
    } : {}),
  };
}

export async function carregarRecebidas(empresaId: string, sp: ParamsUrl, agora = new Date()) {
  const filtros = lerFiltrosRecebidas(sp, agora);
  const base = whereRecebidas(empresaId, filtros);
  const where = { ...base, ...(filtros.situacao ? { situacao: filtros.situacao } : {}) };
  const [fiscal, grupos, total] = await Promise.all([
    prisma.empresaFiscal.findUnique({ where: { empresaId }, select: SELECT_FISCAL }),
    prisma.notaRecebida.groupBy({ by: ["situacao"], where: base, _count: { _all: true }, _sum: { valor: true } }),
    prisma.notaRecebida.count({ where }),
  ]);
  const pagina = paginaValida(filtros.pagina, filtros.porPagina, total);
  const linhas = await prisma.notaRecebida.findMany({
    where, orderBy: [{ dataEmissao: "desc" }, { id: "desc" }], skip: (pagina - 1) * filtros.porPagina, take: filtros.porPagina,
    select: {
      id: true, dataEmissao: true, emitenteNome: true, emitenteCnpj: true, serie: true, numero: true, valor: true,
      valorLiquido: true, situacao: true, situacaoFiscal: true, descricao: true, plugnotasId: true, xmlCompleto: true,
      fornecedorId: true, contaPagar: { select: { id: true, numero: true, status: true } },
    },
  });
  // PR2: as contas que parecem ser das notas ainda sem conta (o aviso e o Vincular sugerido), numa consulta só
  const parecidas = await contasParecidas(prisma, empresaId, linhas.filter((n) => !n.contaPagar && n.situacaoFiscal !== "CANCELADA").map((n) => ({
    id: n.id, fornecedorId: n.fornecedorId, emitenteCnpj: n.emitenteCnpj, valor: Number(n.valor),
    valorLiquido: n.valorLiquido == null ? null : Number(n.valorLiquido), dataEmissao: n.dataEmissao,
  })));
  const resumo = Object.fromEntries(SITUACOES_RECEBIDA.map((s) => {
    const g = grupos.find((x) => x.situacao === s);
    return [s, { q: g?._count._all ?? 0, v: Number(g?._sum.valor ?? 0) }];
  })) as Record<SituacaoRecebida, { q: number; v: number }>;
  const busca = fiscal
    ? {
      temEmitente: !!fiscal.emitenteCnpj,
      ativa: fiscal.recebidasAtiva,
      ativadaEm: fiscal.recebidasAtivadaEm?.toISOString() ?? null,
      buscaEm: fiscal.recebidasBuscaEm?.toISOString() ?? null,
      erro: fiscal.recebidasErro,
      erroEm: fiscal.recebidasErroEm?.toISOString() ?? null,
      aviso: avisoCertificado({ temCertificado: !!fiscal.certificadoId, validoAte: fiscal.certificadoValidoAte, erroBusca: fiscal.recebidasErro, agora }),
    }
    : { temEmitente: false, ativa: false, ativadaEm: null, buscaEm: null, erro: null, erroEm: null, aviso: null };
  return {
    busca,
    filtros: { q: filtros.q, situacao: filtros.situacao ?? "", periodo: periodoTela(filtros.periodo) },
    pagina,
    porPagina: filtros.porPagina,
    total,
    resumo,
    notas: linhas.map((n) => {
      const situacao = situacaoNaTela(n.situacao, !!n.contaPagar) as SituacaoRecebida;
      const valor = Number(n.valor);
      const aPagar = valorAPagar(valor, n.valorLiquido == null ? null : Number(n.valorLiquido));
      return {
        id: n.id,
        dataEmissao: n.dataEmissao.toISOString(),
        emitenteNome: n.emitenteNome,
        emitenteCnpj: n.emitenteCnpj,
        serie: n.serie,
        numero: n.numero,
        valor,
        /** O que a conta paga (o líquido) quando é diferente do valor da nota; null = igual */
        valorLiquido: aPagar !== valor ? aPagar : null,
        situacao,
        situacaoLabel: LABEL_SITUACAO_RECEBIDA[situacao] ?? situacao,
        cancelada: n.situacaoFiscal === "CANCELADA",
        descricao: n.descricao,
        temXml: n.xmlCompleto,
        temPdf: !!n.plugnotasId,
        conta: n.contaPagar ? { id: n.contaPagar.id, numero: n.contaPagar.numero, cancelada: n.contaPagar.status === "CANCELADO" } : null,
        parecidas: (parecidas.get(n.id) ?? []) as ContaParecida[],
      };
    }),
  };
}
export type DadosRecebidas = Awaited<ReturnType<typeof carregarRecebidas>>;
export type NotaRecebidaLinha = DadosRecebidas["notas"][number];

/** O arquivo de uma nota (só da empresa): o XML guardado, ou o PDF baixado do PlugNotas pelo nosso servidor */
export async function arquivoDaRecebida(empresaId: string, id: string, tipo: "xml" | "pdf") {
  const n = await prisma.notaRecebida.findFirst({
    where: { id, empresaId },
    select: { xml: true, plugnotasId: true, ambiente: true, emitenteNome: true, serie: true, numero: true, tipo: true },
  });
  if (!n) throw new ErroRecebidas("Nota não encontrada.", 404);
  const nome = `${n.tipo === "NFE" ? "nfe" : "nfse"}-${(n.serie ? `${n.serie}-` : "")}${n.numero}`.replace(/[^\w.-]+/g, "_");
  if (tipo === "xml") {
    if (!n.xml) throw new ErroRecebidas("Esta nota não tem o XML guardado.", 404);
    return { bytes: new TextEncoder().encode(n.xml), contentType: "application/xml", nome: `${nome}.xml` };
  }
  if (!n.plugnotasId) throw new ErroRecebidas("O PDF desta nota não está disponível.", 404);
  try {
    const { bytes } = await baixarNfse(n.ambiente === "PRODUCAO" ? "PRODUCAO" : "HOMOLOGACAO", "pdf", n.plugnotasId);
    return { bytes, contentType: "application/pdf", nome: `${nome}.pdf` };
  } catch (e) {
    if (e instanceof ErroPlugNotas) throw new ErroRecebidas(`O PDF não está disponível agora: ${e.message}`, 502);
    throw e;
  }
}
