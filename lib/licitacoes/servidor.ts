/**
 * Licitações (fase 1) — o quadro no servidor. Tudo filtrado pela empresa da sessão.
 *
 *  - O cartão nasce numa etapa aberta (Triagem, por padrão) e anda por "Mover" entre as abertas.
 *  - Encerrar grava o resultado (Ganha, Perdida, Desistida); Perdida pede o motivo. Reabrir volta a uma etapa aberta
 *    e limpa o resultado.
 *  - O responsável é uma pessoa ATIVA da própria empresa.
 *  - O PDF do edital vai para o armazenamento (como o do documento da empresa); se ele falhar, fica no banco e pendente.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { decodificarDataUrl, type ArquivoValidado } from "@/lib/anexos-server";
import { camposDoArquivo, criarComArquivo, guardar, type LinhaArquivo } from "@/lib/arquivos/servidor";
import {
  ehAberta, ehEncerrada, resumoEncerradas,
  type EncerrarInput, type LicitacaoInput, type ResumoEncerradas,
} from "@/lib/licitacoes/regras";
import { proximaDoCartao, type DataDoCartao } from "@/lib/licitacoes/datas";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";

export class ErroLicitacao extends Error {
  constructor(message: string, public status = 400, public campos?: Record<string, string>) { super(message); }
}

type Tx = Prisma.TransactionClient | typeof prisma;
const num = (d: Prisma.Decimal | null | undefined) => (d == null ? null : Number(d));

// ---------------------------------------------------------------------------------------------------------------
// Leitura

export interface LicitacaoLinha {
  id: string;
  numero: string;
  orgao: string;
  objeto: string;
  modalidade: string | null;
  regulamento: string | null;
  portal: string | null;
  linkEdital: string | null;
  valorEstimado: number | null;
  valorProposta: number | null;
  sessaoEm: string | null;
  etapa: string;
  responsavelId: string | null;
  responsavelNome: string | null;
  observacao: string | null;
  arquivo: { nome: string; tamanho: number } | null;
  posicao: number | null;
  valorVencedor: number | null;
  vencedor: string | null;
  motivo: string | null;
  resultadoObs: string | null;
  encerradaEm: string | null;
  criadoEm: string;
  /** PR C: a data que o cartão mostra (a não concluída mais cedo, ou a sessão) */
  proxima: DataDoCartao | null;
  /** O nosso menor lance (null sem lance nosso): o Encerrar como ganha da lista sugere este valor, não o da planilha */
  menorLance?: number | null;
}

const SELECT_LINHA = {
  id: true, numero: true, orgao: true, objeto: true, modalidade: true, regulamento: true, portal: true, linkEdital: true,
  valorEstimado: true, valorProposta: true, sessaoEm: true, etapa: true, responsavelId: true, observacao: true,
  arquivoNome: true, arquivoTamanho: true, posicao: true, valorVencedor: true, vencedor: true, motivo: true, resultadoObs: true,
  encerradaEm: true, criadoEm: true, responsavel: { select: { nome: true } },
} as const;

type Linha = Prisma.LicitacaoGetPayload<{ select: typeof SELECT_LINHA }>;
const paraLinha = (l: Linha): Omit<LicitacaoLinha, "proxima"> => ({
  id: l.id, numero: l.numero, orgao: l.orgao, objeto: l.objeto, modalidade: l.modalidade, regulamento: l.regulamento, portal: l.portal,
  linkEdital: l.linkEdital, valorEstimado: num(l.valorEstimado), valorProposta: num(l.valorProposta),
  sessaoEm: l.sessaoEm ? l.sessaoEm.toISOString() : null, etapa: l.etapa, responsavelId: l.responsavelId,
  responsavelNome: l.responsavel?.nome ?? null, observacao: l.observacao,
  arquivo: l.arquivoNome ? { nome: l.arquivoNome, tamanho: l.arquivoTamanho ?? 0 } : null,
  posicao: l.posicao, valorVencedor: num(l.valorVencedor), vencedor: l.vencedor, motivo: l.motivo, resultadoObs: l.resultadoObs,
  encerradaEm: l.encerradaEm ? l.encerradaEm.toISOString() : null, criadoEm: l.criadoEm.toISOString(),
});

/** A próxima data de cada cartão: as datas não concluídas (PR C) e a sessão */
async function comProxima(empresaId: string, linhas: Linha[], agora = new Date()): Promise<LicitacaoLinha[]> {
  const ids = linhas.map((l) => l.id);
  const [datas, lances] = linhas.length ? await Promise.all([
    prisma.licitacaoData.findMany({
      where: { empresaId, licitacaoId: { in: ids }, concluidaEm: null },
      select: { licitacaoId: true, tipo: true, descricao: true, quando: true, temHora: true },
    }),
    prisma.licitacaoLance.groupBy({ by: ["licitacaoId"], where: { empresaId, licitacaoId: { in: ids }, nosso: true, valor: { gt: 0 } }, _min: { valor: true } }),
  ]) : [[], []];
  const menorLance = new Map(lances.map((x) => [x.licitacaoId, num(x._min.valor)]));
  return linhas.map((l) => {
    const daqui = datas.filter((d) => d.licitacaoId === l.id).map((d) => ({ ...d, concluida: false }));
    // encerrada: sem a sessão; Ganha mantém as datas (os prazos do contrato), Perdida e Desistida não mostram nenhuma
    const aberta = ehAberta(l.etapa);
    return { ...paraLinha(l), menorLance: menorLance.get(l.id) ?? null, proxima: proximaDoCartao(aberta && l.sessaoEm ? l.sessaoEm.toISOString() : null, aberta || l.etapa === "GANHA" ? daqui : [], agora) };
  });
}

/**
 * As abertas (o quadro), da sessão mais próxima para a mais distante (sem sessão por último); com `encerradas`, as
 * encerradas (da mais recente) e o resumo delas.
 */
export async function listarLicitacoes(empresaId: string, op: { encerradas?: boolean } = {}): Promise<{ licitacoes: LicitacaoLinha[]; resumo?: ResumoEncerradas }> {
  if (op.encerradas) {
    const linhas = await prisma.licitacao.findMany({
      where: { empresaId, etapa: { in: ["GANHA", "PERDIDA", "DESISTIDA"] } }, select: SELECT_LINHA,
      orderBy: [{ encerradaEm: { sort: "desc", nulls: "last" } }, { criadoEm: "desc" }],
    });
    const licitacoes = await comProxima(empresaId, linhas);
    return { licitacoes, resumo: resumoEncerradas(licitacoes) };
  }
  const linhas = await prisma.licitacao.findMany({
    where: { empresaId, etapa: { notIn: ["GANHA", "PERDIDA", "DESISTIDA"] } }, select: SELECT_LINHA,
    orderBy: [{ sessaoEm: { sort: "asc", nulls: "last" } }, { criadoEm: "desc" }],
  });
  return { licitacoes: await comProxima(empresaId, linhas) };
}

/** Um cartão (a ficha), com a próxima data; null fora da empresa */
export async function buscarLicitacao(empresaId: string, id: string): Promise<LicitacaoLinha | null> {
  const l = await prisma.licitacao.findFirst({ where: { id, empresaId }, select: SELECT_LINHA });
  return l ? (await comProxima(empresaId, [l]))[0] : null;
}

/** As pessoas que podem ser responsáveis: ativas, da empresa */
export async function pessoasDaEmpresa(empresaId: string): Promise<{ id: string; nome: string }[]> {
  return prisma.usuario.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true }, orderBy: { nome: "asc" } });
}

// ---------------------------------------------------------------------------------------------------------------
// Gravação

async function conferirResponsavel(tx: Tx, empresaId: string, responsavelId: string | null) {
  if (responsavelId && !(await tx.usuario.findFirst({ where: { id: responsavelId, empresaId, ativo: true }, select: { id: true } }))) {
    throw new ErroLicitacao("Responsável não encontrado. Atualize a página.", 404, { responsavelId: "Escolha uma pessoa da empresa." });
  }
}

async function camposArquivo(empresaId: string, arquivo: ArquivoValidado | null | undefined) {
  if (!arquivo) return { g: null, campos: {} };
  const g = await guardar(empresaId, "licitacao-edital", decodificarDataUrl(arquivo.conteudo) ?? new Uint8Array(), arquivo.tipo);
  return { g: g.ok ? g : null, campos: { arquivoNome: arquivo.nome.slice(0, 200), arquivoTipo: arquivo.tipo, arquivoTamanho: arquivo.tamanho, ...camposDoArquivo(g, arquivo.conteudo) } };
}

const SEM_ARQUIVO = { arquivoNome: null, arquivoTipo: null, arquivoTamanho: null, conteudo: "", chaveArquivo: null, sha256: null, arquivoPendente: false };

const dadosCartao = (d: LicitacaoInput) => ({
  numero: d.numero, orgao: d.orgao, objeto: d.objeto, modalidade: d.modalidade, regulamento: d.regulamento, portal: d.portal,
  linkEdital: d.linkEdital, valorEstimado: d.valorEstimado, valorProposta: d.valorProposta, sessaoEm: d.sessaoEm,
  responsavelId: d.responsavelId, observacao: d.observacao,
});

async function daEmpresa(empresaId: string, id: string) {
  const l = await prisma.licitacao.findFirst({ where: { id, empresaId }, select: { id: true, etapa: true } });
  if (!l) throw new ErroLicitacao("Licitação não encontrada. Atualize a página.", 404);
  return l;
}

export async function criarLicitacao(empresaId: string, usuarioId: string | null, d: LicitacaoInput, arquivo?: ArquivoValidado | null): Promise<{ id: string }> {
  await conferirResponsavel(prisma, empresaId, d.responsavelId);
  const { g, campos } = await camposArquivo(empresaId, arquivo);
  return criarComArquivo([g], () => prisma.licitacao.create({
    data: { empresaId, criadoPorId: usuarioId, etapa: d.etapa, ...dadosCartao(d), ...campos }, select: { id: true },
  }));
}

/** Altera os dados do cartão (a etapa não: ela anda por mover/encerrar/reabrir). `removerArquivo` tira o PDF. */
export async function editarLicitacao(empresaId: string, id: string, d: LicitacaoInput, arquivo?: ArquivoValidado | null, removerArquivo = false): Promise<void> {
  await daEmpresa(empresaId, id);
  await conferirResponsavel(prisma, empresaId, d.responsavelId);
  const { g, campos } = await camposArquivo(empresaId, arquivo);
  await criarComArquivo([g], () => prisma.licitacao.update({
    where: { id }, data: { ...dadosCartao(d), ...(removerArquivo && !arquivo ? SEM_ARQUIVO : {}), ...campos },
  }));
}

export async function excluirLicitacao(empresaId: string, id: string, usuarioId?: string | null): Promise<void> {
  await daEmpresa(empresaId, id);
  // Como em Reabrir: excluir a ganha com pedidos apagava junto o consumo e o saldo da ata
  if (await prisma.licitacaoPedido.count({ where: { empresaId, licitacaoId: id } })) {
    throw new ErroLicitacao("A ata já tem pedidos. Exclua os pedidos para excluir a licitação.", 409);
  }
  const era = await prisma.licitacao.findFirst({ where: { id, empresaId } });
  await prisma.licitacao.deleteMany({ where: { id, empresaId } });
  await registrarTrilha({ empresaId, usuarioId, grupo: "LICITACAO", acao: "Excluiu a licitação", nome: era?.numero, mudancas: era ? [`Órgão: ${era.orgao}`, `Objeto: ${era.objeto}`] : [] });
}

/** Leva o cartão aberto para outra etapa aberta */
export async function moverLicitacao(empresaId: string, id: string, etapa: string): Promise<void> {
  const l = await daEmpresa(empresaId, id);
  if (!ehAberta(l.etapa)) throw new ErroLicitacao("Licitação encerrada. Reabra para mover.", 409);
  if (!ehAberta(etapa)) throw new ErroLicitacao("Etapa inválida. Atualize a página e tente de novo.", 400, { etapa: "Escolha a etapa." });
  await prisma.licitacao.updateMany({ where: { id, empresaId }, data: { etapa } });
}

/** Encerra com o resultado (Ganha, Perdida ou Desistida) */
export async function encerrarLicitacao(empresaId: string, id: string, d: EncerrarInput): Promise<void> {
  const l = await daEmpresa(empresaId, id);
  if (!ehAberta(l.etapa)) throw new ErroLicitacao("Licitação já encerrada.", 409);
  await prisma.licitacao.updateMany({
    where: { id, empresaId },
    data: {
      etapa: d.resultado, posicao: d.posicao, valorVencedor: d.valorVencedor, vencedor: d.vencedor,
      motivo: d.resultado === "GANHA" ? null : d.motivo, resultadoObs: d.resultadoObs, encerradaEm: new Date(),
      ...(d.valorProposta != null ? { valorProposta: d.valorProposta } : {}),
    },
  });
}

/** Volta a encerrada para uma etapa aberta e limpa o resultado */
export async function reabrirLicitacao(empresaId: string, id: string, etapa: string): Promise<void> {
  const l = await daEmpresa(empresaId, id);
  if (!ehEncerrada(l.etapa)) throw new ErroLicitacao("Licitação não está encerrada.", 409);
  if (!ehAberta(etapa)) throw new ErroLicitacao("Etapa inválida. Atualize a página e tente de novo.", 400, { etapa: "Escolha a etapa." });
  // A ata já tem pedidos: reabrir deixaria o consumo sem licitação ganha
  if (await prisma.licitacaoPedido.count({ where: { empresaId, licitacaoId: id } })) {
    throw new ErroLicitacao("A ata já tem pedidos. Exclua os pedidos para reabrir.", 409);
  }
  await prisma.licitacao.updateMany({
    where: { id, empresaId },
    data: { etapa, posicao: null, valorVencedor: null, vencedor: null, motivo: null, resultadoObs: null, encerradaEm: null },
  });
}

/** O PDF do edital (só desta empresa) */
export async function arquivoDaLicitacao(empresaId: string, id: string): Promise<(LinhaArquivo & { nome: string; tamanho: number }) | null> {
  const l = await prisma.licitacao.findFirst({ where: { id, empresaId }, select: { conteudo: true, chaveArquivo: true, arquivoTipo: true, arquivoNome: true, arquivoTamanho: true } });
  if (!l?.arquivoNome) return null;
  return { conteudo: l.conteudo, chaveArquivo: l.chaveArquivo, tipo: l.arquivoTipo, nome: l.arquivoNome, tamanho: l.arquivoTamanho ?? 0 };
}
