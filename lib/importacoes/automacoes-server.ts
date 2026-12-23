import { NextResponse } from "next/server";
import { pode, type Permissoes } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";

/** A regra de receita cria conta a receber: quem não pode lançar receita não cria nem muda a regra que lança por ela */
export function recusaRegraDeReceita(u: { permissoes?: unknown; role?: string | null }, tipo: string | null | undefined): NextResponse | null {
  if (tipo !== "RECEITA" || pode(u.permissoes as Permissoes, "financeiro", "contasReceber", u.role ?? undefined)) return null;
  return NextResponse.json({ erro: "Para regras de receita, é preciso a permissão de Contas a receber." }, { status: 403 });
}

export const tipoDaRegra = async (empresaId: string, id: string) =>
  (await prisma.conciliacaoAutomacao.findFirst({ where: { id, empresaId, escopo: "DOCUMENTO" }, select: { tipo: true } }))?.tipo ?? null;
