import { NextRequest, NextResponse } from "next/server";
import { podeVerCusto } from "@/lib/orcamentos/estoque-margem-server";
import { modeloParaOFormulario } from "@/lib/orcamentos/modelos-server";
import { exigirPermissao } from "@/lib/permissoes-server";

/** O modelo pronto para o orçamento novo, com os preços de hoje. Só leitura: nada é gravado até Criar orçamento */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("orcamentos", "criar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const m = await modeloParaOFormulario(u.empresaId, (await params).id, { verCusto: podeVerCusto(u), clienteId: req.nextUrl.searchParams.get("clienteId") });
  return m ? NextResponse.json(m) : NextResponse.json({ erro: "Modelo não encontrado. Atualize a página." }, { status: 404 });
}
