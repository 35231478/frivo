import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { competenciaValida } from "@/lib/folha/calculo";
import { lancamentoSchema } from "@/lib/folha/lancamentos";
import { competenciaAtual, criarLancamento, listarLancamentos } from "@/lib/folha/lancamentos-server";
import { autorDa, tratar } from "@/lib/folha/lancamentos-rotas";

/**
 * Lançamentos do mês do colaborador (hora extra, bônus, desconto) — Financeiro › Custo de pessoal.
 *  GET  ?colaboradorId=…&competencia=AAAA-MM (sem competência: o mês atual) → os lançamentos e se o mês está aberto
 *  POST { colaboradorId, tipo, data, porHoras, valor | horas + valorHora, observacao } → lança no mês pedido em `competencia` (sem ela, o atual)
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "folha");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const sp = req.nextUrl.searchParams;
  const colaboradorId = sp.get("colaboradorId") ?? "";
  const competencia = sp.get("competencia") || competenciaAtual();
  if (!colaboradorId) return NextResponse.json({ erro: "Colaborador não informado" }, { status: 400 });
  if (!competenciaValida(competencia)) return NextResponse.json({ erro: "Competência inválida. Confira o mês e o ano." }, { status: 400 });
  return tratar(async () => NextResponse.json(await listarLancamentos(empresaId, colaboradorId, competencia)));
}

const criarSchema = z.object({
  colaboradorId: z.string().min(1, "Colaborador não informado"),
  competencia: z.string().refine(competenciaValida, "Competência inválida. Confira o mês e o ano.").optional(),
}).passthrough();

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "folha");
  if (guard.erro) return guard.resposta;
  const user = guard.session.user!;
  const corpo = await req.json().catch(() => null);
  const quem = criarSchema.safeParse(corpo);
  if (!quem.success) return erroDeValidacao(quem.error);
  const { colaboradorId, competencia, ...resto } = quem.data;
  const parsed = lancamentoSchema.safeParse(resto);
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  return tratar(async () => NextResponse.json(await criarLancamento(user.empresaId, colaboradorId, parsed.data, autorDa(user), competencia), { status: 201 }));
}
