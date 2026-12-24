/**
 * PMOC — AMBIENTES CLIMATIZADOS (servidor): lê e grava os ambientes do plano. As regras (comparação, capacidade,
 * totais e sugestões) estão em lib/pmoc-ambientes; aqui ficam o banco, a empresa de quem pede, a conferência de
 * repetido (sem diferença de maiúsculas e acento) e a linha no histórico do plano.
 */
import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { registrarHistorico } from "@/lib/pmoc-documento-server";
import { cobertoPeloPlano } from "@/lib/pmoc";
import { chaveAmbiente, ordenarAmbientes, sugestoesDeAmbientes, type AmbienteDados, type AmbienteInput } from "@/lib/pmoc-ambientes";

export class ErroAmbiente extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
export interface AtorAmbiente { empresaId: string; usuarioId: string | null }

/** Para as rotas: o erro de regra vira a resposta com a mensagem; o resto sobe */
export async function responderAmbiente<T>(fazer: () => Promise<T>, status = 200): Promise<NextResponse> {
  try { return NextResponse.json(await fazer(), { status }); }
  catch (e) {
    if (e instanceof ErroAmbiente) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}

const SELECT_AMBIENTE = {
  id: true, nome: true, setor: true, areaM2: true, areaEstimada: true, ocupantesFixos: true, ocupantesFlutuantes: true, atividade: true, cargaTermicaBtuh: true,
} satisfies Prisma.PmocAmbienteSelect;
type Linha = Prisma.PmocAmbienteGetPayload<{ select: typeof SELECT_AMBIENTE }>;

export const serializarAmbiente = (a: Linha): AmbienteDados => ({ ...a, areaM2: a.areaM2 === null ? null : Number(a.areaM2) });

const MSG_REPETIDO = "Este ambiente já está no plano. Escolha outro.";
const rotulo = (a: { setor: string; nome: string }) => (a.setor ? `${a.setor} · ${a.nome}` : a.nome);

/** O plano desta empresa (404) que aceita mudança (inativo: 409) — a mesma regra dos equipamentos do plano */
async function planoEditavel(pmocId: string, empresaId: string) {
  const p = await prisma.pmoc.findFirst({ where: { id: pmocId, empresaId }, select: { id: true, ativo: true, clienteId: true } });
  if (!p) throw new ErroAmbiente("PMOC não encontrado. Atualize a página.", 404);
  if (!p.ativo) throw new ErroAmbiente("PMOC inativo: reative antes de editar.", 409);
  return p;
}

async function ambienteDoPlano(pmocId: string, id: string, empresaId: string) {
  const a = await prisma.pmocAmbiente.findFirst({ where: { id, pmocId, empresaId }, select: SELECT_AMBIENTE });
  if (!a) throw new ErroAmbiente("Ambiente não encontrado. Atualize a página.", 404);
  return a;
}

/** Outro ambiente do plano com o mesmo setor e nome (sem diferença de maiúsculas, acento e espaços) */
async function conferirRepetido(pmocId: string, d: { setor: string; nome: string }, exceto?: string) {
  const outros = await prisma.pmocAmbiente.findMany({ where: { pmocId, ...(exceto ? { id: { not: exceto } } : {}) }, select: { setor: true, nome: true } });
  if (outros.some((o) => chaveAmbiente(o) === chaveAmbiente(d))) throw new ErroAmbiente(MSG_REPETIDO, 409);
}
const repetidoNoBanco = (e: unknown) => (e as { code?: string })?.code === "P2002";

/* ───────── leitura ───────── */

/** Os ambientes do plano, em ordem de setor e nome (null = plano não existe nesta empresa) */
export async function ambientesDoPlano(pmocId: string, empresaId: string): Promise<AmbienteDados[] | null> {
  const p = await prisma.pmoc.findFirst({ where: { id: pmocId, empresaId }, select: { id: true } });
  if (!p) return null;
  const linhas = await prisma.pmocAmbiente.findMany({ where: { pmocId: p.id, empresaId }, select: SELECT_AMBIENTE });
  return ordenarAmbientes(linhas.map(serializarAmbiente));
}

/* ───────── escrita ───────── */

export async function criarAmbiente(pmocId: string, ator: AtorAmbiente, d: AmbienteInput): Promise<AmbienteDados> {
  const p = await planoEditavel(pmocId, ator.empresaId);
  await conferirRepetido(p.id, d);
  try {
    return await prisma.$transaction(async (tx) => {
      const a = await tx.pmocAmbiente.create({ data: { ...d, empresaId: ator.empresaId, pmocId: p.id }, select: SELECT_AMBIENTE });
      await registrarHistorico(tx, { pmocId: p.id, usuarioId: ator.usuarioId, acao: "Ambiente incluído", detalhes: rotulo(a) });
      return serializarAmbiente(a);
    });
  } catch (e) { if (repetidoNoBanco(e)) throw new ErroAmbiente(MSG_REPETIDO, 409); throw e; }
}

/**
 * Inclui de uma vez os ambientes que os equipamentos do plano sugerem (pares setor + localização ainda sem ambiente),
 * sem área. Nunca repete: o que já existe fica como está. Devolve a lista inteira e quantos entraram.
 */
export async function incluirSugeridos(pmocId: string, ator: AtorAmbiente): Promise<{ ambientes: AmbienteDados[]; incluidos: number }> {
  const p = await planoEditavel(pmocId, ator.empresaId);
  const [atuais, vinculos] = await Promise.all([
    prisma.pmocAmbiente.findMany({ where: { pmocId: p.id }, select: { setor: true, nome: true } }),
    prisma.pmocEquipamento.findMany({
      where: { pmocId: p.id, equipamento: { empresaId: ator.empresaId } },
      select: { equipamento: { select: { ativo: true, setor: true, localizacao: true, unidade: { select: { clienteId: true } } } } },
    }),
  ]);
  // Só os equipamentos que o plano cobre (ativos e do mesmo cliente), como no documento
  const novos = sugestoesDeAmbientes(atuais, vinculos.map((v) => v.equipamento).filter((e) => cobertoPeloPlano(e, p.clienteId)));
  let incluidos = 0;
  if (novos.length) {
    incluidos = await prisma.$transaction(async (tx) => {
      const r = await tx.pmocAmbiente.createMany({ data: novos.map((a) => ({ ...a, empresaId: ator.empresaId, pmocId: p.id })), skipDuplicates: true });
      if (r.count) await registrarHistorico(tx, { pmocId: p.id, usuarioId: ator.usuarioId, acao: "Ambientes incluídos pelos equipamentos", detalhes: novos.map(rotulo).join("; ").slice(0, 1000) });
      return r.count;
    });
  }
  return { ambientes: (await ambientesDoPlano(p.id, ator.empresaId)) ?? [], incluidos };
}

export async function atualizarAmbiente(pmocId: string, id: string, ator: AtorAmbiente, d: AmbienteInput): Promise<AmbienteDados> {
  const p = await planoEditavel(pmocId, ator.empresaId);
  const atual = await ambienteDoPlano(p.id, id, ator.empresaId);
  await conferirRepetido(p.id, d, atual.id);
  try {
    return await prisma.$transaction(async (tx) => {
      const a = await tx.pmocAmbiente.update({ where: { id: atual.id }, data: d, select: SELECT_AMBIENTE });
      await registrarHistorico(tx, { pmocId: p.id, usuarioId: ator.usuarioId, acao: "Ambiente alterado", detalhes: rotulo(a) });
      return serializarAmbiente(a);
    });
  } catch (e) { if (repetidoNoBanco(e)) throw new ErroAmbiente(MSG_REPETIDO, 409); throw e; }
}

export async function excluirAmbiente(pmocId: string, id: string, ator: AtorAmbiente): Promise<{ ok: true }> {
  const p = await planoEditavel(pmocId, ator.empresaId);
  const atual = await ambienteDoPlano(p.id, id, ator.empresaId);
  await prisma.$transaction(async (tx) => {
    await tx.pmocAmbiente.delete({ where: { id: atual.id } });
    await registrarHistorico(tx, { pmocId: p.id, usuarioId: ator.usuarioId, acao: "Ambiente excluído", detalhes: rotulo(atual) });
  });
  return { ok: true };
}
