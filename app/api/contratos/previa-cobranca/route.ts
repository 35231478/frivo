import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { previaCobrancaContrato } from "@/lib/financeiro/retencoes-server";

/**
 * Prévia da mensalidade do contrato com o serviço padrão: bruto − retenções = cobrado, e o que falta
 * no serviço para a NFS-e. GET ?servicoId=&valor=[&clienteId=&unidadeIds=a,b]. A empresa vem da sessão. Com o cliente
 * (e os locais) do contrato, vale a regra da cidade do local de prestação (ISS por município).
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("contratos", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const sp = req.nextUrl.searchParams;
  const servicoId = sp.get("servicoId")?.trim();
  if (!servicoId) return NextResponse.json({ erro: "Escolha o serviço." }, { status: 400 });
  const valor = Number(sp.get("valor") ?? 0);
  const clienteId = sp.get("clienteId")?.trim() || null;
  const unidadeIds = (sp.get("unidadeIds") ?? "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 200);
  const previa = await previaCobrancaContrato(empresaId, servicoId, Number.isFinite(valor) ? valor : 0, { clienteId, unidadeIds });
  if (!previa) return NextResponse.json({ erro: "Serviço não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json(previa);
}
