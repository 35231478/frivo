import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { temModulo } from "@/lib/modulos/servidor";
import { aplicarResponsavelComoPadrao } from "@/lib/veiculos/responsavel-padrao-server";

/**
 * QA-57: "Usar o responsável como veículo padrão" (Configurações › Checklists de veículo). Muda o veículo padrão no
 * cadastro dos colaboradores: a mesma permissão de editar o colaborador (Equipes › gerenciar), com a Frota ligada.
 */
export async function POST() {
  const guard = await exigirPermissao("equipes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId as string;
  if (!(await temModulo(empresaId, "veiculos"))) return NextResponse.json({ erro: "A Frota está desligada nesta empresa." }, { status: 403 });
  return NextResponse.json(await aplicarResponsavelComoPadrao(empresaId, guard.session.user!.id));
}
