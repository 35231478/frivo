import { NextRequest, NextResponse } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { trocarVendedorSchema } from "@/lib/comissoes/regras";
import { trocarVendedorDoContrato } from "@/lib/comissoes/contrato-server";

/**
 * COM-1.2 — TROCAR o vendedor do contrato: a mesma permissão do orçamento (Orçamentos › "Trocar vendedor"; o
 * administrador tem sempre), com motivo (vai para o histórico do contrato). A comissão segue a troca.
 * PJ4.2 — e também Contratos › Visualizar: quem não vê contratos não troca o vendedor de um (só RESTRINGE).
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("orcamentos", "trocarVendedor");
  if (guard.erro) return guard.resposta;
  // Loja de Módulos: "Trocar vendedor" é permissão compartilhada (não é do módulo Orçamentos); o contrato é que precisa estar ligado
  const semModulo = await exigirModuloNaApi(guard.session.user!.empresaId, "contratos");
  if (semModulo) return semModulo;
  const u0 = guard.session.user!;
  if (!pode(u0.permissoes, "contratos", "visualizar", u0.role)) return NextResponse.json({ erro: "Sem permissão para ver contratos. Fale com o administrador." }, { status: 403 });
  const { id } = await params;
  const parsed = trocarVendedorSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.errors[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const u = guard.session.user!;
  const r = await trocarVendedorDoContrato({ empresaId: u.empresaId, contratoId: id, vendedorId: parsed.data.vendedorId, motivo: parsed.data.motivo, quem: { id: u.id!, nome: u.name ?? "" } });
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ vendedor: r.vendedor });
}
