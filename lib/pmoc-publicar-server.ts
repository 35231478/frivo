/**
 * PMOC do zero (servidor): publicar os planos do contrato sem abrir um por um. As travas são as de sempre (RT, registro,
 * ART, equipamento e um plano vigente por equipamento): o plano que não passa fica em rascunho, com o motivo.
 */
import type { AvisoSemUso } from "@/lib/arts/sem-uso";
import { avisosAoPublicar } from "@/lib/arts/sem-uso-server";
import type { Session } from "next-auth";
import { prisma } from "@/lib/prisma";
import { cobertoPeloPlano, contarCobertos, dataISO, pendenciasPublicacao } from "@/lib/pmoc";
import { conflitosVigentes, mensagemConflito, outrosPlanosNoLocal } from "@/lib/pmoc-vigente-server";
import { registrarHistorico } from "@/lib/pmoc-documento-server";
import { validarExecutorDoPlano } from "@/lib/pmoc-executor-server";
import { ErroPmoc } from "@/lib/pmoc-server";
import { atorDoCronograma, gerarAoSalvar } from "@/lib/pmoc-cronograma-rotas";
import { artQueCobre, artsDosContratos, artsDosRenovados, rtEArtDoContrato } from "@/lib/pmoc-rt-art-do-contrato-server";
import { definirArtDoContrato, ondeArtDoCliente } from "@/lib/arts/art-server";
import type { ContratoComLocaisFora } from "@/lib/contratos/locais";
import { localForaDoPlano } from "@/lib/contratos/locais-fora-server";

export class ErroPublicar extends Error {
  constructor(message: string, public status = 400, public campo?: string) { super(message); }
}

/**
 * A ART e o RT informados UMA vez para o contrato: vão para o contrato (quando a pessoa pode editá-lo) e para os planos
 * em rascunho que ainda estão sem. Sem nada informado, os rascunhos herdam o que o contrato passou a ter depois que eles
 * foram criados. O plano renovado só herda a ART que alcança a nova vigência: a outra precisa vir em `artId` (a pessoa
 * confirmou). O que o plano já tem não é trocado. "Quem executa" (opcional) vai só para o plano sem técnico nem equipe.
 */
export async function completarRascunhos(empresaId: string, contratoId: string, d: { artId?: string | null; responsavelTecnicoId?: string | null; tecnicoPadraoId?: string | null; equipePadraoId?: string | null }, op: { podeEditarContrato: boolean }): Promise<{ atualizados: number }> {
  const contrato = await prisma.contrato.findFirst({ where: { id: contratoId, empresaId }, select: { clienteId: true, responsavelTecnicoId: true } });
  if (!contrato) throw new ErroPublicar("Contrato não encontrado. Atualize a página.", 404);
  const [art, rt] = await Promise.all([
    d.artId ? prisma.art.findFirst({ where: { id: d.artId, empresaId, ...ondeArtDoCliente(contrato.clienteId) }, select: { id: true, numero: true } }) : null,
    d.responsavelTecnicoId ? prisma.tecnico.findFirst({ where: { id: d.responsavelTecnicoId, empresaId }, select: { id: true, nome: true, crea: true } }) : null,
  ]);
  if (d.artId && !art) throw new ErroPublicar("ART não encontrada neste cliente. Atualize a página.", 404, "artId");
  if (d.responsavelTecnicoId && !rt) throw new ErroPublicar("Responsável técnico não encontrado. Atualize a página.", 404, "responsavelTecnicoId");
  const quem = { tecnicoPadraoId: d.tecnicoPadraoId || null, equipePadraoId: d.equipePadraoId || null };
  const semQuem = quem.tecnicoPadraoId || quem.equipePadraoId ? (await prisma.pmoc.findMany({
    where: { empresaId, contratoId, clienteId: contrato.clienteId, ativo: true, status: "RASCUNHO", tecnicoPadraoId: null, equipePadraoId: null }, select: { id: true },
  })).map((p) => p.id) : [];
  try { for (const id of semQuem) await validarExecutorDoPlano(empresaId, id, quem); } catch (e) {
    if (e instanceof ErroPmoc) throw new ErroPublicar(e.message, e.status, e.campo);
    throw e;
  }

  return prisma.$transaction(async (tx) => {
    const [doContrato, renovados] = await Promise.all([rtEArtDoContrato(empresaId, contratoId), artsDosRenovados(empresaId, contratoId)]);
    const semHeranca = art ? [] : [...renovados].filter(([, r]) => !r.alcanca).map(([id]) => id);
    if (op.podeEditarContrato) {
      if (art && !doContrato?.artId) await definirArtDoContrato(tx, empresaId, contratoId, contrato.clienteId, art.id);
      if (rt && !contrato.responsavelTecnicoId) await tx.contrato.updateMany({ where: { id: contratoId, empresaId }, data: { responsavelTecnicoId: rt.id } });
    }
    const dadosArt = art ? { artId: art.id, artNumero: art.numero } : doContrato?.artNumero ? { artId: doContrato.artId, artNumero: doContrato.artNumero } : null;
    const dadosRt = rt ? { responsavelTecnicoId: rt.id, rtNome: rt.nome, rtCrea: rt.crea }
      : doContrato?.rtNome ? { responsavelTecnicoId: doContrato.responsavelTecnicoId, rtNome: doContrato.rtNome, rtCrea: doContrato.rtCrea } : null;
    const rascunhos = { empresaId, contratoId, clienteId: contrato.clienteId, ativo: true, status: "RASCUNHO" as const };
    let atualizados = 0;
    if (dadosArt) atualizados += (await tx.pmoc.updateMany({ where: { ...rascunhos, ...(semHeranca.length && { id: { notIn: semHeranca } }), OR: [{ artNumero: null }, { artNumero: "" }] }, data: dadosArt })).count;
    if (dadosRt) atualizados += (await tx.pmoc.updateMany({ where: { ...rascunhos, OR: [{ rtNome: null }, { rtNome: "" }] }, data: dadosRt })).count;
    if (semQuem.length) atualizados += (await tx.pmoc.updateMany({ where: { ...rascunhos, id: { in: semQuem }, tecnicoPadraoId: null, equipePadraoId: null }, data: quem })).count;
    return { atualizados };
  });
}

/** O rascunho sem ART recebe a ART aberta do contrato, quando ela alcança a vigência do plano. O que ele já tem não é trocado */
export async function completarArtPeloContrato(empresaId: string, id: string): Promise<void> {
  const p = await prisma.pmoc.findFirst({ where: { id, empresaId, status: "RASCUNHO", ativo: true, OR: [{ artNumero: null }, { artNumero: "" }] }, select: { contratoId: true, dataInicio: true } });
  if (!p?.contratoId) return;
  const art = artQueCobre((await artsDosContratos(empresaId, [p.contratoId])).get(p.contratoId), dataISO(p.dataInicio)!);
  if (art) await prisma.pmoc.updateMany({ where: { id, empresaId, status: "RASCUNHO" }, data: { artId: art.id, artNumero: art.numero } });
}

/** Publica um rascunho como está gravado e gera as OS do cronograma. Já publicado: responde igual, sem repetir nada */
export async function publicarPlano(session: Session, id: string): Promise<{ osGeradas: number; jaPublicado: boolean; avisos: string[]; artsSemUso: AvisoSemUso[]; locaisFora: ContratoComLocaisFora[] }> {
  const empresaId = session.user!.empresaId, usuarioId = session.user!.id;
  const p = await prisma.pmoc.findFirst({
    where: { id, empresaId },
    select: { ativo: true, status: true, clienteId: true, unidadeId: true, contratoId: true, rtNome: true, rtCrea: true, artNumero: true, dataInicio: true, dataExpiracao: true,
      equipamentos: { select: { equipamentoId: true, equipamento: { select: { ativo: true, unidade: { select: { clienteId: true } } } } } } },
  });
  if (!p) throw new ErroPublicar("PMOC não encontrado. Atualize a página.", 404);
  if (!p.ativo) throw new ErroPublicar("PMOC inativo: reative antes de publicar.", 409);
  if (p.status === "PUBLICADO") return { osGeradas: 0, jaPublicado: true, avisos: [], artsSemUso: [], locaisFora: [] };
  const faltam = pendenciasPublicacao(p, contarCobertos(p.equipamentos.map((v) => v.equipamento), p.clienteId));
  if (faltam.length) throw new ErroPublicar(`Falta: ${faltam.join(", ")}.`, 422);
  const vigencia = { dataInicio: p.dataInicio, dataExpiracao: p.dataExpiracao };
  const conflitos = await conflitosVigentes(empresaId, id, p.equipamentos.filter((v) => cobertoPeloPlano(v.equipamento, p.clienteId)).map((v) => v.equipamentoId), vigencia);
  if (conflitos.length) throw new ErroPublicar(mensagemConflito(conflitos), 409);
  // Quem chega primeiro publica: o segundo clique não repete o histórico
  const mudou = (await prisma.pmoc.updateMany({ where: { id, empresaId, status: "RASCUNHO" }, data: { status: "PUBLICADO" } })).count === 1;
  if (mudou) await registrarHistorico(prisma, { pmocId: id, usuarioId, acao: "Plano publicado" });
  const gerado = await gerarAoSalvar(id, atorDoCronograma(session));
  const avisos = await outrosPlanosNoLocal(empresaId, id, p.unidadeId, vigencia);
  if (avisos.length && mudou) await registrarHistorico(prisma, { pmocId: id, usuarioId, acao: "Publicado com outro plano vigente no mesmo local", detalhes: avisos.join(" ") });
  // Local fora do contrato: publica do mesmo jeito, avisa e oferece incluir
  const [artsSemUso, locaisFora] = await Promise.all([avisosAoPublicar(empresaId, id), localForaDoPlano(empresaId, p)]);
  return { osGeradas: gerado?.criadas.length ?? 0, jaPublicado: !mudou, avisos, artsSemUso, locaisFora };
}
