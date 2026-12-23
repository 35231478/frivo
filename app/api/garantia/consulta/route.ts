import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { garantiaDosEquipamentos, servicoAnterior } from "@/lib/garantia/servidor";
import { pode } from "@/lib/permissoes";

/**
 * GET ?equipamentoIds=a,b&unidadeId=x (Nova OS, lote 8): o último serviço concluído no mesmo equipamento (ou, sem
 * equipamento, no local), com a garantia de hoje, o técnico e as peças; e a garantia do fabricante dos equipamentos.
 * Tudo dentro da empresa da sessão (equipamento ou local de outra empresa não acha nada). podeCortesia: quem tem
 * "Dar garantia fora do prazo" vê a opção de abrir por cortesia quando o prazo venceu.
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("ordens", "criar");
  if (guard.erro) return guard.resposta;
  const { empresaId, permissoes, role } = guard.session.user;
  const sp = req.nextUrl.searchParams;
  const equipamentoIds = (sp.get("equipamentoIds") ?? "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 100);
  const unidadeId = sp.get("unidadeId")?.trim() || null;
  const [servico, equipamentos] = await Promise.all([
    servicoAnterior(empresaId, { equipamentoIds, unidadeId }),
    garantiaDosEquipamentos(empresaId, equipamentoIds),
  ]);
  return NextResponse.json({ servico, equipamentos, podeCortesia: pode(permissoes, "ordens", "garantiaCortesia", role) });
}
