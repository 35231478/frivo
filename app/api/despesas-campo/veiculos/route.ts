import { NextRequest, NextResponse } from "next/server";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { soEscritorio } from "@/lib/execucao/despesas";
import { veiculosDaDespesa } from "@/lib/execucao/veiculo-despesa-server";

/**
 * GET ?tecnicoId= : os veículos em uso da empresa e o de cada dia do colaborador, para o "Adicionar despesa" da OS e o
 * "Corrigir despesa" do Financeiro. Sem o módulo Veículos, `veiculos` vem null e o campo não aparece.
 */
export async function GET(req: NextRequest) {
  const guard = await exigirAlgumaPermissao([["ordens", "editar"], ["financeiro", "fluxoCaixa"]]);
  if (guard.erro) return guard.resposta;
  const fora = soEscritorio(guard.session);
  if (fora) return fora;
  const veiculos = await veiculosDaDespesa(guard.session.user.empresaId, req.nextUrl.searchParams.get("tecnicoId") ?? "");
  return NextResponse.json({ veiculos }, { headers: { "Cache-Control": "private, no-store" } });
}
