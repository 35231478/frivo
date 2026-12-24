import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { filtroOrdens } from "@/lib/escopo/proprios";
import { chaveDiaBR, inicioHojeBR } from "@/lib/fuso";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { comparaNatural } from "@/lib/utils";
import { rotuloVeiculo } from "@/lib/veiculo-sugestao";

type Params = { params: Promise<{ id: string }> };
/** Quantas visitas passam de uma vez; havendo mais, a tela diz o total */
const LIMITE_VISITAS = 200;
const corpoSchema = z.object({
  para: z.string().min(1).max(40), ids: z.array(z.string().min(1).max(40)).min(1).max(LIMITE_VISITAS),
  /** O veículo que sai fica "Em manutenção" (só para quem gerencia veículos) */
  manutencao: z.boolean().optional(),
}).strict();

const NAO_ACHEI = "Veículo não encontrado. Atualize a página.";
/** Marcadas com o veículo, de hoje em diante e ainda sem início */
const marcadas = (empresaId: string, veiculoId: string): Prisma.AtividadeOsWhereInput =>
  ({ empresaId, veiculoId, status: "AGENDADA", dataAgendada: { gte: inicioHojeBR() } });

async function entrar(params: Params["params"]) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return { resposta: guard.resposta };
  const bloqueio = bloqueioPainelTecnico(guard.session);
  if (bloqueio) return { resposta: bloqueio };
  const u = guard.session.user!;
  const veiculo = await prisma.veiculo.findFirst({ where: { id: (await params).id, empresaId: u.empresaId }, select: { id: true, placa: true, status: true } });
  if (!veiculo) return { resposta: NextResponse.json({ erro: NAO_ACHEI }, { status: 404 }) };
  return { u, veiculo };
}

/** VEÍCULO QUEBROU: as visitas marcadas com ele, de hoje em diante, e os outros veículos ativos, do menos ocupado ao mais ocupado */
export async function GET(_: NextRequest, { params }: Params) {
  const e = await entrar(params);
  if (!e.u) return e.resposta;
  const { u, veiculo } = e, hoje = chaveDiaBR(new Date());
  const where = { ...marcadas(u.empresaId, veiculo.id), ordemServico: filtroOrdens(u) };
  const visitas = await prisma.atividadeOs.findMany({
    where, orderBy: { dataAgendada: "asc" }, take: LIMITE_VISITAS,
    select: { id: true, dataAgendada: true, semHorario: true, tecnico: { select: { nome: true } }, ordemServico: { select: { numero: true, cliente: { select: { nome: true, nomeFantasia: true } } } } },
  });
  if (!visitas.length) return NextResponse.json({ visitas: [], total: 0, veiculos: [] });
  // Mais visitas que o limite: a tela diz quantas são e passa as próximas
  const total = visitas.length < LIMITE_VISITAS ? visitas.length : await prisma.atividadeOs.count({ where });
  const [veiculos, ocupados] = await Promise.all([
    prisma.veiculo.findMany({ where: { empresaId: u.empresaId, status: "ATIVO", id: { not: veiculo.id } }, select: { id: true, placa: true, modelo: true, marca: true } }),
    prisma.atividadeOs.findMany({
      where: { empresaId: u.empresaId, veiculoId: { not: null }, NOT: { veiculoId: veiculo.id }, status: { notIn: ["CANCELADA", "CONCLUIDA"] }, dataAgendada: { gte: inicioHojeBR(), lte: visitas.at(-1)!.dataAgendada! } },
      select: { veiculoId: true, dataAgendada: true },
    }),
  ]);
  const conta = (id: string, soHoje: boolean) => ocupados.filter((o) => o.veiculoId === id && (!soHoje || chaveDiaBR(o.dataAgendada!) === hoje)).length;
  return NextResponse.json({
    total,
    visitas: visitas.map((v) => ({
      id: v.id, hoje: chaveDiaBR(v.dataAgendada!) === hoje, quando: v.dataAgendada!.toISOString(), semHorario: v.semHorario, os: rotuloDaOs(v.ordemServico.numero),
      cliente: v.ordemServico.cliente?.nomeFantasia || v.ordemServico.cliente?.nome || "Sem cliente", tecnico: v.tecnico?.nome ?? null,
    })),
    veiculos: veiculos.map((v) => ({ id: v.id, rotulo: rotuloVeiculo(v), hoje: conta(v.id, true), total: conta(v.id, false) }))
      .sort((a, b) => a.hoje - b.hoje || a.total - b.total || comparaNatural(a.rotulo, b.rotulo)),
  }, { headers: { "Cache-Control": "private, no-store" } });
}

/** Passa as visitas para outro veículo, numa vez só. O dia, a hora e o técnico não mudam; cada OS ganha a linha no Histórico */
export async function POST(req: NextRequest, { params }: Params) {
  const e = await entrar(params);
  if (!e.u) return e.resposta;
  const { u, veiculo } = e;
  const lido = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!lido.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos." }, { status: 400 });
  const { para, ids, manutencao } = lido.data;
  if (manutencao && !pode(u.permissoes, "veiculos", "gerenciar", u.role)) return NextResponse.json({ erro: "Sem permissão para mudar o status do veículo. Fale com o administrador." }, { status: 403 });
  const novo = await prisma.veiculo.findFirst({ where: { id: para, empresaId: u.empresaId, status: "ATIVO", NOT: { id: veiculo.id } }, select: { id: true, placa: true } });
  if (!novo) return NextResponse.json({ erro: "Veículo inválido. Escolha outro." }, { status: 400 });
  const trocadas = await prisma.$transaction(async (tx) => {
    const alvo = await tx.atividadeOs.findMany({
      where: { ...marcadas(u.empresaId, veiculo.id), id: { in: ids }, ordemServico: filtroOrdens(u) }, select: { id: true, titulo: true, ordemServicoId: true },
    });
    let n = 0;
    for (const v of alvo) {
      // Mudou enquanto a janela estava aberta (começou, trocaram o veículo): fica como está
      const { count } = await tx.atividadeOs.updateMany({ where: { ...marcadas(u.empresaId, veiculo.id), id: v.id }, data: { veiculoId: novo.id } });
      if (!count) continue;
      n++;
      await tx.osHistorico.create({ data: {
        ordemServicoId: v.ordemServicoId, usuarioId: u.id, acao: "Atividade editada", detalhes: `"${v.titulo}": veículo`,
        alteracoes: { atividadeId: v.id, mudancas: [{ campo: "Veículo", antes: veiculo.placa, depois: novo.placa }] },
      } });
    }
    if (manutencao) await tx.veiculo.updateMany({ where: { id: veiculo.id, empresaId: u.empresaId, status: "ATIVO" }, data: { status: "MANUTENCAO" } });
    return n;
  }, { timeout: 20_000 });
  return NextResponse.json({ trocadas, ficaram: ids.length - trocadas });
}
