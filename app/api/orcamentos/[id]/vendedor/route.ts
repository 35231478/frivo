import { NextRequest, NextResponse } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { trocarVendedorSchema } from "@/lib/comissoes/regras";
import { trocarVendedor } from "@/lib/comissoes/servidor";
import { escopoBarra } from "@/lib/escopo/proprios-server";

/**
 * COM-1 — TROCAR o vendedor do orçamento: só com Orçamentos › "Trocar vendedor" (o administrador tem sempre),
 * com motivo (vai para a trilha). O vendedor segue para a OS gerada e para as faturas.
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("orcamentos", "trocarVendedor");
  if (guard.erro) return guard.resposta;
  // "Trocar vendedor" fica fora do módulo no catálogo (a OS também a usa); a PROPOSTA, não: desligado, ninguém mexe nela
  const semModulo = await exigirModuloNaApi(guard.session.user!.empresaId, "orcamentos");
  if (semModulo) return semModulo;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("orcamento", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const parsed = trocarVendedorSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.errors[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const u = guard.session.user!;
  const r = await trocarVendedor({ empresaId: u.empresaId, orcamentoId: id, vendedorId: parsed.data.vendedorId, motivo: parsed.data.motivo, quem: { id: u.id!, nome: u.name ?? "" } });
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ vendedor: r.vendedor });
}
