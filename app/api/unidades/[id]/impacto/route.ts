import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { impactoEndereco } from "@/lib/inativacao-server";
import { previaDoConjunto } from "@/lib/clientes/inativar-conjunto-server";
import { pode } from "@/lib/permissoes";

/**
 * Pré-checagem do modal de inativar endereço: o principal e os equipamentos ativos bloqueiam; contratos,
 * PMOC e OS em aberto daquele local só avisam.
 * `conjunto`: com equipamentos ativos, o que pode sair junto com o local (…/conjunto), ou o que impede. A mesma permissão de inativar (Clientes › Editar).
 */
export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("clientes", "editar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const { id } = await params;
  const impacto = await impactoEndereco(id, u.empresaId);
  if (!impacto) return NextResponse.json({ erro: "Endereço não encontrado. Atualize a página." }, { status: 404 });
  const conjunto = impacto.principal ? null : await previaDoConjunto(u.empresaId, id);
  // Quem não pode inativar o equipamento ou o plano vê o motivo, não um botão que seria recusado
  if (conjunto && !pode(u.permissoes, "equipamentos", "excluir", u.role)) conjunto.motivos.push("Sem permissão para inativar equipamentos. Fale com o administrador.");
  if (conjunto?.planos.length && !pode(u.permissoes, "pmoc", "excluir", u.role)) conjunto.motivos.push("Sem permissão para inativar planos. Fale com o administrador.");
  return NextResponse.json({ bloqueio: impacto.bloqueio, avisos: impacto.avisos, ...(conjunto && { conjunto }) });
}
