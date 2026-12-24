import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { clientesForaDaRegua, definirClienteNaRegua } from "@/lib/financeiro/regua-cobranca-server";

/**
 * Cobrança C2 — tirar um cliente da régua de cobrança ou pôr de volta (Configurações › gerenciar). Só cliente da empresa
 * da sessão; devolve a lista atualizada dos clientes fora da régua.
 */
const schema = z.object({ clienteId: z.string().min(1).max(40), ativa: z.boolean() });

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  // Caçada PC-4: com o módulo desligado a tela some; a API também não grava (403 com o módulo)
  const desligado = await exigirModuloNaApi(guard.session.user!.empresaId, "financeiro");
  if (desligado) return desligado;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: "Escolha o cliente." }, { status: 400 });
  const empresaId = guard.session.user!.empresaId;
  if (!(await definirClienteNaRegua(empresaId, parsed.data.clienteId, parsed.data.ativa))) {
    return NextResponse.json({ erro: "Cliente não encontrado. Atualize a página." }, { status: 404 });
  }
  return NextResponse.json({ clientesFora: await clientesForaDaRegua(empresaId) });
}
