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
import { ignorarAcento } from "@/lib/busca-sem-acento";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { filaDoDia } from "@/lib/rotinas/tempo";
import { lerPaginacao, paginaValida, um, type ParamsUrl } from "@/lib/listagem";
import { literalNaBusca } from "@/lib/listas/filtros";
import { lerPeriodo, periodoTela, type Periodo } from "@/lib/periodo";
import { formatarData } from "@/lib/utils";
import { mesmaRaizCnpj } from "@/lib/compras/nfe";
import type { Ambiente } from "@/lib/nfse/regras";
import { ambienteDisponivel, baixarNfeRecebida, baixarNfse, ErroPlugNotas, listarNfseRecebidas } from "@/lib/nfse/plugnotas";
import { ErroFiscal, ligarBuscaRecebidasNoEmitente } from "@/lib/nfse/emitente-server";
import {
  avisoCertificado, ehErroDeCertificado, ehSituacaoRecebida, ErroXmlRecebido, inicioDaBusca, janelasDeBusca,
  lerNfseNacional, lerResumoNfse, LABEL_SITUACAO_RECEBIDA, SITUACOES_RECEBIDA, TIPOS_NOTA_RECEBIDA,
  type SituacaoRecebida, type TipoNotaRecebida,
} from "@/lib/notas-recebidas/regras";
import { motivoNaoGerarCompra, motivoNaoManifestar, type Manifestacao, type SituacaoManifestacao } from "@/lib/notas-recebidas/nfe";
import { LABEL_STATUS_NOTA } from "@/lib/compras/rotulos";
import { temModulo } from "@/lib/modulos/servidor";
import { situacaoNaTela, valorAPagar } from "@/lib/notas-recebidas/conta";
import { contasParecidas, processarNova, type ContaParecida } from "@/lib/notas-recebidas/lancar-server";
import { buscarNfeDestinadas, completarPendentesNfe, type Contagem } from "@/lib/notas-recebidas/nfe-server";
import { acertoNaRotina, falhaNaRotina, soAtivas } from "@/lib/rotinas/servidor";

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
  recebidasNfeEm: true,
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
  let nfeLigada = true;
  try {
    // O cadastro completo do emitente com as opções da busca (um PATCH só com elas poderia apagar o que está lá).
    // PR3: com a NF-e junto; se o PlugNotas recusar a NF-e, liga só as NFS-e (a busca tenta a NF-e de novo depois)
    try {
      await ligarBuscaRecebidasNoEmitente(empresaId);
    } catch (e) {
      if (!(e instanceof ErroPlugNotas)) throw e;
      await ligarBuscaRecebidasNoEmitente(empresaId, { nfe: false });
      nfeLigada = false;
    }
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
    // O mesmo cadastro já liga a Distribuição DF-e (as NF-e recebidas, PR3)
    data: { recebidasAtiva: true, recebidasAtivadaEm: new Date(), recebidasNfeEm: nfeLigada ? new Date() : null, recebidasErro: null, recebidasErroEm: null },
  });
  return buscarRecebidas(empresaId);
}

/**
 * Desliga a busca: a rotina diária e o botão param de consultar, e nenhuma conta a pagar nasce sozinha. Só no Frivo: o
 * cadastro do emitente no PlugNotas fica como está, e as notas já recebidas continuam na lista.
 */
export async function desativarBusca(empresaId: string) {
  await prisma.empresaFiscal.updateMany({ where: { empresaId }, data: { recebidasAtiva: false, recebidasErro: null, recebidasErroEm: null } });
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
  let erroNfe: string | null = null;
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

    // PR3: as NF-e destinadas. Quem ligou a busca antes do PR3 tem a DF-e ligada no PlugNotas aqui, uma vez
    let nfeEm = f.recebidasNfeEm;
    if (!nfeEm) {
      try {
        await ligarBuscaRecebidasNoEmitente(empresaId);
        nfeEm = agora;
        await prisma.empresaFiscal.update({ where: { empresaId }, data: { recebidasNfeEm: nfeEm } });
      } catch (e) {
        // Os dados fiscais incompletos ou o PlugNotas recusando a NF-e não param as NFS-e: fica o aviso
        if (!(e instanceof ErroFiscal) && !(e instanceof ErroPlugNotas)) throw e;
        erroNfe = `As NF-e não foram buscadas: ${e.message}`;
      }
    }
    if (nfeEm) {
      const c: Contagem = { novas: 0, atualizadas: 0, ignoradas: 0, incompleta: false };
      // A primeira busca das NF-e traz o mês atual e o anterior, como a das NFS-e
      const deNfe = f.recebidasBuscaEm && f.recebidasBuscaEm.getTime() > nfeEm.getTime() ? f.recebidasBuscaEm : null;
      try {
        await buscarNfeDestinadas(empresaId, cnpj, ambiente, janelasDeBusca(inicioDaBusca(deNfe, agora), agora), c, LIMITE_NOVAS_POR_BUSCA - novas);
        await completarPendentesNfe(empresaId, cnpj, c, agora);
      } finally {
        novas += c.novas; atualizadas += c.atualizadas; ignoradas += c.ignoradas; incompleta ||= c.incompleta;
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
  // As duas avisam juntas: a nota que não baixou (caçada R-3) e as NF-e que não foram buscadas
  const avisoBusca = [avisoFalhas, erroNfe].filter(Boolean).join(" ") || null;
  await prisma.empresaFiscal.update({
    where: { empresaId },
    data: { ...(incompleta ? {} : { recebidasBuscaEm: agora }), recebidasErro: avisoBusca, recebidasErroEm: avisoBusca ? agora : null },
  });
  return { ok: true, novas, importadas, atualizadas, ignoradas, incompleta, ...(erroNfe ? { erro: erroNfe } : {}) };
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

/** A conta ou a compra que ainda valem (a conta cancelada não vale: caçada FC-2/FC-3) */
const temLigacao = (n: { contaPagar: { status: string } | null; notaCompra: unknown }) =>
  (!!n.contaPagar && n.contaPagar.status !== "CANCELADO") || !!n.notaCompra;

/** A rotina diária: todas as empresas com a busca ligada, uma de cada vez (erro de uma não para as outras) */
export async function buscarRecebidasDeTodas(agora: Date = new Date()) {
  // Caçada FC-1: empresa desativada ou com o módulo Fiscal (NFS-e) desligado não busca mais (antes seguia chamando o
  // PlugNotas com o certificado e gerando conta a pagar sozinha; com o módulo desligado, nem dava para desligar a busca)
  const empresas = await prisma.empresaFiscal.findMany({ where: { recebidasAtiva: true, empresa: { ativo: true } }, select: { empresaId: true } });
  let novas = 0, comErro = 0;
  // Rotinas: empresa inativa fica de fora; a falha fica registrada (aviso ao administrador, além do erro em Notas recebidas)
  for (const empresaId of await filaDoDia(await soAtivas(empresas.map((e) => e.empresaId)))) {
    try {
      if (!(await temModulo(empresaId, "fiscal"))) continue;
      const r = await buscarRecebidas(empresaId, { agora });
      novas += r.novas;
      if (!r.ok) { comErro++; await falhaNaRotina(empresaId, new Error(r.erro ?? "Não foi possível consultar as notas recebidas. Tente de novo em instantes.")); }
      else await acertoNaRotina(empresaId);
    } catch (e) {
      comErro++;
      await falhaNaRotina(empresaId, e);
    }
  }
  return { empresas: empresas.length, novas, comErro };
}

/* ───────── A tela ───────── */

export interface FiltrosRecebidas {
  /** A aba: NFS-e (serviços) ou NF-e (produtos) */
  tipo: TipoNotaRecebida;
  periodo: Periodo;
  q: string;
  situacao: SituacaoRecebida | null;
  pagina: number;
  porPagina: number;
}

export function lerFiltrosRecebidas(sp: ParamsUrl, agora = new Date()): FiltrosRecebidas {
  const situacao = um(sp.situacao);
  return {
    tipo: um(sp.tipo).toLowerCase() === "nfe" ? "NFE" : "NFSE",
    periodo: lerPeriodo(sp, agora, { permitirTodos: true }),
    q: um(sp.q).trim().slice(0, 100),
    situacao: ehSituacaoRecebida(situacao) ? situacao : null,
    ...lerPaginacao(sp),
  };
}

export function whereRecebidas(empresaId: string, f: Pick<FiltrosRecebidas, "periodo" | "q">, tipo: TipoNotaRecebida | null): Prisma.NotaRecebidaWhereInput {
  const faixa = { ...(f.periodo.gte ? { gte: f.periodo.gte } : {}), ...(f.periodo.lt ? { lt: f.periodo.lt } : {}) };
  const digitos = f.q.replace(/\D/g, "");
  const texto = literalNaBusca(f.q); // "%" e "_" como texto (o Prisma não escapa o LIKE)
  return {
    empresaId,
    ...(tipo ? { tipo } : {}),
    ...(Object.keys(faixa).length ? { dataEmissao: faixa } : {}),
    ...(f.q ? {
      OR: [
        { emitenteNome: { contains: texto, mode: "insensitive" } },
        { numero: { contains: texto, mode: "insensitive" } },
        ...(digitos.length >= 3 ? [{ emitenteCnpj: { contains: digitos } }, { chave: { contains: digitos } }] : []),
      ],
    } : {}),
  };
}

/**
 * Caçada FC-3: a nota sem ligação viva (a conta foi cancelada pelo Excluir, a nota de compra em rascunho foi apagada)
 * aparece "A informar" na linha (situacaoNaTela); o filtro e os números do topo seguem a mesma regra. Antes o filtro
 * lia só a coluna: a nota que precisava de ação sumia de "A informar" e aparecia em "Importada".
 */
export const SEM_LIGACAO: Prisma.NotaRecebidaWhereInput = { notaCompraId: null, OR: [{ contaPagarId: null }, { contaPagar: { status: "CANCELADO" } }] };
export const naSituacao = (s: SituacaoRecebida): Prisma.NotaRecebidaWhereInput =>
  s === "A_INFORMAR" ? { OR: [{ situacao: "A_INFORMAR" }, SEM_LIGACAO] } : { situacao: s, NOT: SEM_LIGACAO };

/** O estado da busca automática (ligada, última busca, erro, certificado): o painel no alto da lista */
export async function buscaDasRecebidas(empresaId: string, agora = new Date()) {
  const fiscal = await prisma.empresaFiscal.findUnique({ where: { empresaId }, select: SELECT_FISCAL });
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
  return { busca, nfeLigada: !!fiscal?.recebidasNfeEm };
}

/** As notas válidas que ainda não estão em Contas a pagar nem em Notas de compra (o alerta da Frivo IA): o filtro "A informar" */
export const whereNotasSemDespesa = (empresaId: string): Prisma.NotaRecebidaWhereInput =>
  ({ AND: [{ empresaId, situacaoFiscal: { not: "CANCELADA" } }, naSituacao("A_INFORMAR")] });

/** As linhas da tela, com a conta, a compra, a manifestação e as contas parecidas de cada nota */
export async function linhasRecebidas(empresaId: string, consulta: Pick<Prisma.NotaRecebidaFindManyArgs, "where" | "skip" | "take">, agora = new Date()) {
  const linhas = await prisma.notaRecebida.findMany({
    ...consulta, where: { AND: [{ empresaId }, consulta.where ?? {}] }, orderBy: [{ dataEmissao: "desc" }, { id: "desc" }],
    select: {
      id: true, dataEmissao: true, emitenteNome: true, emitenteCnpj: true, serie: true, numero: true, valor: true,
      valorLiquido: true, situacao: true, situacaoFiscal: true, descricao: true, plugnotasId: true, xmlCompleto: true,
      fornecedorId: true, contaPagar: { select: { id: true, numero: true, status: true } },
      notaCompra: { select: { id: true, numero: true, status: true } },
      tipo: true, manifestacao: true, manifestacaoSituacao: true, manifestacaoResposta: true,
    },
  });
  // PR2: as contas que parecem ser das notas ainda sem conta (o aviso e o Vincular sugerido), numa consulta só.
  // PR4: a NF-e também (sem compra), para o Vincular sugerido e a pergunta antes do Gerar compra.
  const parecidas = await contasParecidas(prisma, empresaId, linhas.filter((n) => !temLigacao(n) && n.situacaoFiscal !== "CANCELADA").map((n) => ({
    id: n.id, fornecedorId: n.fornecedorId, emitenteCnpj: n.emitenteCnpj, valor: Number(n.valor),
    valorLiquido: n.valorLiquido == null ? null : Number(n.valorLiquido), dataEmissao: n.dataEmissao,
  })));
  return linhas.map((n) => {
    // A NF-e "importada" é a que virou nota de compra (PR4); sem a compra (descartada) volta a "A informar"
    const situacao = situacaoNaTela(n.situacao, temLigacao(n)) as SituacaoRecebida;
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
      tipo: n.tipo as TipoNotaRecebida,
      temXml: n.xmlCompleto,
      // NF-e: o DANFE sai do PlugNotas pela chave, depois que o XML completo chegou
      temPdf: n.tipo === "NFE" ? n.xmlCompleto : !!n.plugnotasId,
      manifestacao: n.tipo === "NFE" ? {
        atual: (n.manifestacao as Manifestacao | null) ?? null,
        situacao: (n.manifestacaoSituacao as SituacaoManifestacao | null) ?? null,
        resposta: n.manifestacaoResposta,
        /** null = pode manifestar; senão, o motivo (o item do menu fica desabilitado com ele) */
        bloqueio: motivoNaoManifestar({
          tipo: n.tipo, cancelada: n.situacaoFiscal === "CANCELADA", dataEmissao: n.dataEmissao,
          manifestacao: n.manifestacao, manifestacaoSituacao: n.manifestacaoSituacao,
        }, agora),
      } : null,
      conta: n.contaPagar ? { id: n.contaPagar.id, numero: n.contaPagar.numero, cancelada: n.contaPagar.status === "CANCELADO" } : null,
      /** PR4: a nota de compra que a NF-e gerou (ou que já existia pela chave) */
      compra: n.notaCompra ? { id: n.notaCompra.id, situacao: LABEL_STATUS_NOTA[n.notaCompra.status] } : null,
      /** NF-e: null = pode gerar a nota de compra; senão, o motivo */
      bloqueioCompra: n.tipo === "NFE" ? motivoNaoGerarCompra({
        cancelada: n.situacaoFiscal === "CANCELADA", temXml: n.xmlCompleto, temCompra: !!n.notaCompra, temConta: !!n.contaPagar && n.contaPagar.status !== "CANCELADO",
      }) : null,
      parecidas: (parecidas.get(n.id) ?? []) as ContaParecida[],
    };
  });
}

export async function carregarRecebidas(empresaId: string, sp: ParamsUrl, agora = new Date()) {
  const filtros = lerFiltrosRecebidas(sp, agora);
  const [base, dasAbas] = await Promise.all([filtros.tipo, null].map((tipo) => ignorarAcento("NotaRecebida", empresaId, whereRecebidas(empresaId, filtros, tipo))));
  const where = filtros.situacao ? { AND: [base, naSituacao(filtros.situacao)] } : base;
  const [{ busca, nfeLigada }, grupos, total, porTipo] = await Promise.all([
    buscaDasRecebidas(empresaId, agora),
    Promise.all(SITUACOES_RECEBIDA.map(async (situacao) => {
      const g = await prisma.notaRecebida.aggregate({ where: { AND: [base, naSituacao(situacao)] }, _count: { _all: true }, _sum: { valor: true } });
      return { situacao, ...g };
    })),
    prisma.notaRecebida.count({ where }),
    // O número de cada aba (o mesmo período e a mesma pesquisa)
    prisma.notaRecebida.groupBy({ by: ["tipo"], where: dasAbas, _count: { _all: true } }),
  ]);
  const pagina = paginaValida(filtros.pagina, filtros.porPagina, total);
  const notas = await linhasRecebidas(empresaId, { where, skip: (pagina - 1) * filtros.porPagina, take: filtros.porPagina }, agora);
  const resumo = Object.fromEntries(SITUACOES_RECEBIDA.map((s) => {
    const g = grupos.find((x) => x.situacao === s);
    return [s, { q: g?._count._all ?? 0, v: Number(g?._sum.valor ?? 0) }];
  })) as Record<SituacaoRecebida, { q: number; v: number }>;
  return {
    busca,
    filtros: { tipo: filtros.tipo, q: filtros.q, situacao: filtros.situacao ?? "", periodo: periodoTela(filtros.periodo) },
    porTipo: Object.fromEntries(TIPOS_NOTA_RECEBIDA.map((t) => [t, porTipo.find((g) => g.tipo === t)?._count._all ?? 0])) as Record<TipoNotaRecebida, number>,
    nfeLigada,
    pagina,
    porPagina: filtros.porPagina,
    total,
    resumo,
    notas,
  };
}
export type DadosRecebidas = Awaited<ReturnType<typeof carregarRecebidas>>;
export type NotaRecebidaLinha = Awaited<ReturnType<typeof linhasRecebidas>>[number];

/** O arquivo de uma nota (só da empresa): o XML guardado, ou o PDF baixado do PlugNotas pelo nosso servidor */
export async function arquivoDaRecebida(empresaId: string, id: string, tipo: "xml" | "pdf") {
  const n = await prisma.notaRecebida.findFirst({
    where: { id, empresaId },
    select: { xml: true, plugnotasId: true, ambiente: true, emitenteNome: true, serie: true, numero: true, tipo: true, chave: true, xmlCompleto: true },
  });
  if (!n) throw new ErroRecebidas("Nota não encontrada. Atualize a página.", 404);
  const nome = `${n.tipo === "NFE" ? "nfe" : "nfse"}-${(n.serie ? `${n.serie}-` : "")}${n.numero}`.replace(/[^\w.-]+/g, "_");
  if (tipo === "xml") {
    if (!n.xml) throw new ErroRecebidas("Esta nota não tem o XML guardado.", 404);
    return { bytes: new TextEncoder().encode(n.xml), contentType: "application/xml", nome: `${nome}.xml` };
  }
  const nfe = n.tipo === "NFE";
  if (nfe ? !n.xmlCompleto : !n.plugnotasId) throw new ErroRecebidas("O PDF desta nota não está disponível. Peça ao fornecedor.", 404);
  try {
    const amb = n.ambiente === "PRODUCAO" ? "PRODUCAO" : "HOMOLOGACAO";
    // NF-e: o DANFE pela chave; NFS-e: o DANFSE pelo id do PlugNotas
    const { bytes } = nfe ? await baixarNfeRecebida(amb, "pdf", n.chave) : await baixarNfse(amb, "pdf", n.plugnotasId!);
    return { bytes, contentType: "application/pdf", nome: `${nome}.pdf` };
  } catch (e) {
    if (e instanceof ErroPlugNotas) throw new ErroRecebidas(`O PDF não está disponível agora: ${e.message}`, 502);
    throw e;
  }
}
