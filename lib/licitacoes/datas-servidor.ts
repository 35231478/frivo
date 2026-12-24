/**
 * Licitações, fase 1 (PR C) — as datas críticas no servidor. Tudo filtrado pela empresa da sessão.
 *
 *  - A data é de um cartão desta empresa; criar, alterar, concluir e excluir conferem o cartão e a data.
 *  - "Próximas datas" junta as datas não concluídas, a sessão dos cartões abertos e (com o módulo Documentos da empresa
 *    ligado e a permissão de vê-lo) os documentos que vencem antes da sessão. Cartão Perdida ou Desistida não entra;
 *    Ganha entra (os prazos do contrato continuam com aviso).
 *  - O sino conta as datas que passaram sem concluir e as que chegam em até 3 dias (a sessão também).
 */
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, chaveDiaCivil, inicioHojeBR } from "@/lib/fuso";
import { ErroLicitacao } from "@/lib/licitacoes/servidor";
import { ehAberta, ETAPAS_ABERTAS } from "@/lib/licitacoes/regras";
import {
  AVISO_DATAS_DIAS, nomeDaData, quandoDe, situacaoData, venceAntesDaSessao, type DataInput,
} from "@/lib/licitacoes/datas";

/** Cartão que perdeu ou desistiu: as datas dele não avisam mais */
const SEM_AVISO = ["PERDIDA", "DESISTIDA"];

export interface DataLinha {
  id: string;
  licitacaoId: string;
  tipo: string;
  descricao: string | null;
  quando: string;
  temHora: boolean;
  responsavelId: string | null;
  responsavelNome: string | null;
  concluidaEm: string | null;
}

/** Um item das listas de datas: uma data do cartão, a sessão ou um documento que vence antes dela */
export interface ItemData {
  chave: string;
  origem: "DATA" | "SESSAO" | "DOCUMENTO";
  tipo: string;
  nome: string;
  quando: string;
  temHora: boolean;
  licitacaoId: string;
  numero: string;
  orgao: string;
  responsavelNome: string | null;
  dataId: string | null;
}

/** Um documento da empresa que vence antes da sessão do cartão */
export interface DocumentoAntes { id: string; nome: string; validoAte: string }

const SELECT_DATA = {
  id: true, licitacaoId: true, tipo: true, descricao: true, quando: true, temHora: true, responsavelId: true, concluidaEm: true,
  responsavel: { select: { nome: true } },
} as const;
type LinhaBanco = { id: string; licitacaoId: string; tipo: string; descricao: string | null; quando: Date; temHora: boolean; responsavelId: string | null; concluidaEm: Date | null; responsavel: { nome: string } | null };
const paraLinha = (d: LinhaBanco): DataLinha => ({
  id: d.id, licitacaoId: d.licitacaoId, tipo: d.tipo, descricao: d.descricao, quando: d.quando.toISOString(), temHora: d.temHora,
  responsavelId: d.responsavelId, responsavelNome: d.responsavel?.nome ?? null, concluidaEm: d.concluidaEm ? d.concluidaEm.toISOString() : null,
});

/** O documento que vale para a data: dia civil → fim do dia em Brasília */
const quandoDoDocumento = (validoAte: Date) => quandoDe(chaveDiaCivil(validoAte))!.quando;

async function cartaoDaEmpresa(empresaId: string, licitacaoId: string) {
  const l = await prisma.licitacao.findFirst({ where: { id: licitacaoId, empresaId }, select: { id: true, numero: true, orgao: true, etapa: true, sessaoEm: true } });
  if (!l) throw new ErroLicitacao("Licitação não encontrada. Atualize a página.", 404);
  return l;
}

async function conferirResponsavel(empresaId: string, responsavelId: string | null) {
  if (responsavelId && !(await prisma.usuario.findFirst({ where: { id: responsavelId, empresaId, ativo: true }, select: { id: true } }))) {
    throw new ErroLicitacao("Responsável não encontrado. Atualize a página.", 404, { responsavelId: "Escolha uma pessoa da empresa." });
  }
}

/** Os documentos atuais (não substituídos) com validade, da empresa */
async function documentosComValidade(empresaId: string) {
  return prisma.documentoEmpresa.findMany({
    where: { empresaId, substituidoPorId: null, validoAte: { not: null } },
    select: { id: true, nome: true, validoAte: true }, orderBy: { validoAte: "asc" },
  });
}

/** Os documentos que vencem antes da sessão de cada cartão aberto (sessão de hoje em diante), até `ate` */
async function itensDeDocumentos(empresaId: string, hoje: Date, ate: Date | null): Promise<ItemData[]> {
  const [abertas, docs] = await Promise.all([
    prisma.licitacao.findMany({
      where: { empresaId, etapa: { in: [...ETAPAS_ABERTAS] }, sessaoEm: { gte: hoje } },
      select: { id: true, numero: true, orgao: true, sessaoEm: true, responsavel: { select: { nome: true } } },
      orderBy: { sessaoEm: "asc" },
    }),
    documentosComValidade(empresaId),
  ]);
  const itens: ItemData[] = [];
  for (const l of abertas) {
    for (const d of docs) {
      const quando = quandoDoDocumento(d.validoAte!);
      if (!venceAntesDaSessao(d.validoAte!, l.sessaoEm!) || (ate && quando > ate)) continue;
      itens.push({
        chave: `documento:${l.id}:${d.id}`, origem: "DOCUMENTO", tipo: "DOCUMENTO", nome: `${d.nome} vence antes da sessão`,
        quando: quando.toISOString(), temHora: false, licitacaoId: l.id, numero: l.numero, orgao: l.orgao, responsavelNome: l.responsavel?.nome ?? null, dataId: null,
      });
    }
  }
  return itens;
}

// ---------------------------------------------------------------------------------------------------------------
// Leitura

/**
 * As datas do cartão (as abertas primeiro, pela data; depois as concluídas) e, com `documentos`, os documentos que
 * vencem antes da sessão (só se a sessão ainda não passou).
 */
export async function datasDaLicitacao(empresaId: string, licitacaoId: string, op: { documentos?: boolean; agora?: Date } = {}) {
  const agora = op.agora ?? new Date();
  const l = await cartaoDaEmpresa(empresaId, licitacaoId);
  const linhas = await prisma.licitacaoData.findMany({ where: { empresaId, licitacaoId }, select: SELECT_DATA, orderBy: [{ quando: "asc" }, { criadoEm: "asc" }] });
  const datas = linhas.map(paraLinha).sort((a, b) => Number(!!a.concluidaEm) - Number(!!b.concluidaEm));
  let documentos: DocumentoAntes[] = [];
  if (op.documentos && l.sessaoEm && ehAberta(l.etapa) && chaveDiaBR(l.sessaoEm) >= chaveDiaBR(agora)) {
    documentos = (await documentosComValidade(empresaId))
      .filter((d) => venceAntesDaSessao(d.validoAte!, l.sessaoEm!))
      .map((d) => ({ id: d.id, nome: d.nome, validoAte: chaveDiaCivil(d.validoAte!) }));
  }
  return {
    licitacao: { id: l.id, numero: l.numero, orgao: l.orgao, etapa: l.etapa, sessaoEm: l.sessaoEm ? l.sessaoEm.toISOString() : null },
    datas, documentos,
  };
}

/**
 * As próximas datas da empresa: as não concluídas até `ate` (as que passaram também), as sessões dos cartões abertos
 * de hoje até `ate` e, com `documentos`, os documentos que vencem antes da sessão (vencidos ou vencendo até `ate`).
 * `ate` null: sem limite. Da mais cedo para a mais tarde.
 */
export async function proximasDatas(empresaId: string, op: { ate: Date | null; documentos?: boolean; agora?: Date }): Promise<ItemData[]> {
  const agora = op.agora ?? new Date();
  const hoje = inicioHojeBR(agora);
  const ate = op.ate ?? undefined;
  const [datas, sessoes] = await Promise.all([
    prisma.licitacaoData.findMany({
      where: { empresaId, concluidaEm: null, licitacao: { etapa: { notIn: SEM_AVISO } }, ...(ate ? { quando: { lte: ate } } : {}) },
      select: { ...SELECT_DATA, licitacao: { select: { numero: true, orgao: true } } },
    }),
    prisma.licitacao.findMany({
      where: { empresaId, etapa: { in: [...ETAPAS_ABERTAS] }, sessaoEm: { gte: hoje, ...(ate ? { lte: ate } : {}) } },
      select: { id: true, numero: true, orgao: true, sessaoEm: true, responsavel: { select: { nome: true } } },
    }),
  ]);
  const itens: ItemData[] = [
    ...datas.map((d) => ({
      chave: `data:${d.id}`, origem: "DATA" as const, tipo: d.tipo, nome: nomeDaData(d.tipo, d.descricao), quando: d.quando.toISOString(), temHora: d.temHora,
      licitacaoId: d.licitacaoId, numero: d.licitacao.numero, orgao: d.licitacao.orgao, responsavelNome: d.responsavel?.nome ?? null, dataId: d.id,
    })),
    ...sessoes.map((s) => ({
      chave: `sessao:${s.id}`, origem: "SESSAO" as const, tipo: "SESSAO", nome: "Sessão", quando: s.sessaoEm!.toISOString(), temHora: true,
      licitacaoId: s.id, numero: s.numero, orgao: s.orgao, responsavelNome: s.responsavel?.nome ?? null, dataId: null,
    })),
  ];
  if (op.documentos) itens.push(...await itensDeDocumentos(empresaId, hoje, ate ?? null));
  return itens.sort((a, b) => Date.parse(a.quando) - Date.parse(b.quando) || a.numero.localeCompare(b.numero, "pt-BR"));
}

// ---------------------------------------------------------------------------------------------------------------
// Gravação

export async function criarData(empresaId: string, usuarioId: string | null, licitacaoId: string, d: DataInput): Promise<{ id: string }> {
  await cartaoDaEmpresa(empresaId, licitacaoId);
  await conferirResponsavel(empresaId, d.responsavelId);
  return prisma.licitacaoData.create({
    data: { empresaId, licitacaoId, criadoPorId: usuarioId, tipo: d.tipo, descricao: d.descricao, quando: d.quando, temHora: d.temHora, responsavelId: d.responsavelId },
    select: { id: true },
  });
}

async function dataDoCartao(empresaId: string, licitacaoId: string, id: string) {
  const d = await prisma.licitacaoData.findFirst({ where: { id, licitacaoId, empresaId }, select: { id: true } });
  if (!d) throw new ErroLicitacao("Data não encontrada. Atualize a página.", 404);
}

export async function editarData(empresaId: string, licitacaoId: string, id: string, d: DataInput): Promise<void> {
  await dataDoCartao(empresaId, licitacaoId, id);
  await conferirResponsavel(empresaId, d.responsavelId);
  await prisma.licitacaoData.updateMany({
    where: { id, licitacaoId, empresaId },
    data: { tipo: d.tipo, descricao: d.descricao, quando: d.quando, temHora: d.temHora, responsavelId: d.responsavelId },
  });
}

/** Marca como concluída (ou desfaz) */
export async function concluirData(empresaId: string, licitacaoId: string, id: string, concluida: boolean): Promise<void> {
  await dataDoCartao(empresaId, licitacaoId, id);
  await prisma.licitacaoData.updateMany({ where: { id, licitacaoId, empresaId }, data: { concluidaEm: concluida ? new Date() : null } });
}

export async function excluirData(empresaId: string, licitacaoId: string, id: string): Promise<void> {
  await dataDoCartao(empresaId, licitacaoId, id);
  await prisma.licitacaoData.deleteMany({ where: { id, licitacaoId, empresaId } });
}

// ---------------------------------------------------------------------------------------------------------------
// Avisos (o sino e as Pendências)

/** A data mais urgente do aviso: o cartão (o toque abre as datas dele) e o nome */
export interface AvisoDaData { licitacaoId: string; numero: string; nome: string }
export interface ContagemDatas {
  licitacaoDatasAtrasadas: number; licitacaoDataAtrasadaId: string | null; licitacaoDataAtrasada: AvisoDaData | null;
  licitacaoDatasProximas: number; licitacaoDataProximaId: string | null; licitacaoDataProxima: AvisoDaData | null;
}
export const SEM_DATAS: ContagemDatas = {
  licitacaoDatasAtrasadas: 0, licitacaoDataAtrasadaId: null, licitacaoDataAtrasada: null,
  licitacaoDatasProximas: 0, licitacaoDataProximaId: null, licitacaoDataProxima: null,
};

/**
 * Atrasadas: as datas não concluídas que passaram. Próximas: as que chegam em até 3 dias (hoje incluído) e a sessão
 * dos cartões abertos no mesmo prazo. O id é o do cartão da mais urgente (a que passou primeiro; a que chega antes).
 */
export async function contarAvisosDatas(empresaId: string, agora = new Date()): Promise<ContagemDatas> {
  const limite = inicioHojeBR(agora, AVISO_DATAS_DIAS + 1);
  const itens = await proximasDatas(empresaId, { ate: limite, agora });
  const r: ContagemDatas = { ...SEM_DATAS };
  for (const i of itens) {
    const s = situacaoData(i.quando, i.temHora, { agora });
    const aviso = { licitacaoId: i.licitacaoId, numero: i.numero, nome: i.nome };
    if (s.passou) {
      // a sessão que passou hoje não é atraso: o cartão já mostra "Passou"
      if (i.origem !== "DATA") continue;
      if (!r.licitacaoDatasAtrasadas++) { r.licitacaoDataAtrasadaId = i.licitacaoId; r.licitacaoDataAtrasada = aviso; }
    } else if (s.dias <= AVISO_DATAS_DIAS) {
      if (!r.licitacaoDatasProximas++) { r.licitacaoDataProximaId = i.licitacaoId; r.licitacaoDataProxima = aviso; }
    }
  }
  return r;
}

export interface ContagemDocumentosAntes { licitacoesDocumentoAntes: number; licitacaoDocumentoAntes: AvisoDaData | null }

/** Os cartões abertos com algum documento que vence antes da sessão (o da sessão mais próxima no detalhe) */
export async function contarDocumentosAntesDaSessao(empresaId: string, agora = new Date()): Promise<ContagemDocumentosAntes> {
  const itens = await itensDeDocumentos(empresaId, inicioHojeBR(agora), null);
  const porCartao = new Map<string, { numero: string; documento: string }>();
  for (const i of itens) if (!porCartao.has(i.licitacaoId)) porCartao.set(i.licitacaoId, { numero: i.numero, documento: i.nome.replace(/ vence antes da sessão$/, "") });
  const [primeiro] = porCartao.entries();
  return {
    licitacoesDocumentoAntes: porCartao.size,
    licitacaoDocumentoAntes: primeiro ? { licitacaoId: primeiro[0], numero: primeiro[1].numero, nome: primeiro[1].documento } : null,
  };
}
