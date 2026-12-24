import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { lerAcompanhamento } from "@/lib/pmoc-acompanhamento-server";

/** Os números da aba Acompanhamento: as visitas do cronograma, as ocorrências e o cumprido até hoje. */
export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("pmoc", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const numeros = await lerAcompanhamento(id, guard.session.user!.empresaId);
  if (!numeros) return NextResponse.json({ erro: "PMOC não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json(numeros);
}
