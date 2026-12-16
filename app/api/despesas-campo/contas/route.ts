import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { soEscritorio } from "@/lib/execucao/despesas";
import { contasParaDespesa } from "@/lib/financeiro/despesa-campo-conta-server";

/**
 * GET — as contas financeiras ativas da empresa (caixa, contas bancárias e cartões de crédito), para o "Quem pagou:
 * Empresa" do "Adicionar despesa" da OS. Quem lança a despesa pela OS (Ordens › editar) escolhe a conta ou o cartão
 * que pagou; ela vem marcada na aprovação em Despesas de campo. Só nome e tipo: nada de saldo.
 */
export async function GET() {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const fora = soEscritorio(guard.session);
  if (fora) return fora;
  return NextResponse.json({ contas: await contasParaDespesa(guard.session.user.empresaId) }, { headers: { "Cache-Control": "private, no-store" } });
}
