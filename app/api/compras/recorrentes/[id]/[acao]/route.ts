import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { REPETIDA } from "@/lib/ao-mesmo-tempo/repetida";
import { ErroRecorrencia, ativarRecorrencia, gerarAgora } from "@/lib/compras/recorrencia-server";

/**
 * Frente F, item 3: as ações no pedido recorrente (Compras › Gerenciar).
 *   POST .../pausar | .../retomar → liga ou desliga a regra (nada é apagado)
 *   POST .../gerar                → gera um pedido agora, sem mudar a próxima data
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string; acao: string }> }) {
  const { erro, resposta, session } = await exigirPermissao("compras", "gerenciar");
  if (erro) return resposta;
  const u = session.user;
  const semModulo = await exigirModuloNaApi(u.empresaId, "compras");
  if (semModulo) return semModulo;
  const { id, acao } = await params;
  try {
    if (acao === "pausar" || acao === "retomar") { await ativarRecorrencia(u.empresaId, id, acao === "retomar"); return NextResponse.json({ ok: true }); }
    if (acao === "gerar") {
      const corpo = await req.json().catch(() => null);
      return NextResponse.json(await gerarAgora(u.empresaId, u.id, id, corpo?.confirmarRepetida === true), { status: 201 });
    }
    return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  } catch (e) {
    if (e instanceof ErroRecorrencia) return NextResponse.json({ erro: e.message, ...(e.repetida && REPETIDA) }, { status: e.status });
    throw e;
  }
}
