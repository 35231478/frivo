import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { lerItem, lerValor } from "@/lib/conferencia-mudanca/regras";
import { informarAnterior } from "@/lib/conferencia-mudanca/servidor";

/**
 * Conferência da mudança: guarda o total do sistema anterior de um item. Corpo: { item, valor: número ou null (apaga) }.
 * Quem configura a empresa (a mesma permissão da Implantação); os de dinheiro pedem também "Financeiro › Visualizar".
 * Empresa sempre da sessão. Só grava o total digitado: nenhum cadastro ou lançamento é tocado.
 */
export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const corpo = await req.json().catch(() => null);
  const alvo = lerItem(corpo?.item);
  if (!alvo) return NextResponse.json({ erro: "Item não encontrado. Atualize a página." }, { status: 400 });
  if (alvo.dinheiro && !pode(u.permissoes, "financeiro", "visualizar", u.role))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const valor = corpo.valor === null ? null : lerValor(corpo.valor, alvo.tipo);
  if (corpo.valor !== null && valor === null) return NextResponse.json({ erro: "Informe um número válido." }, { status: 400 });
  if (!(await informarAnterior(u.empresaId, u.id, alvo.item, valor, alvo.contaId)))
    return NextResponse.json({ erro: "Conta não encontrada. Atualize a página." }, { status: 404 });
  return NextResponse.json({ ok: true, item: alvo.item, valor });
}
