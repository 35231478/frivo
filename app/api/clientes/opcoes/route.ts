import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { NextResponse } from "next/server";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { todasAsOpcoesDeClientes } from "@/lib/clientes/opcoes-server";

/**
 * As opções do filtro Cliente das listas (id e nome, mais nada): quem vê a lista de OS, os Orçamentos ou os Contratos,
 * que já recebiam estes mesmos nomes dentro da página, ou o cadastro de clientes.
 */
export async function GET() {
  const guard = await exigirAlgumaPermissao([["ordens", "visualizar"], ["orcamentos", "visualizar"], ["contratos", "visualizar"], ["clientes", "visualizar"]]);
  if (guard.erro) return guard.resposta;
  // A lista da empresa inteira é do escritório; no app, o colaborador chega ao cliente e ao equipamento pela OS dele
  const painel = bloqueioPainelTecnico(guard.session);
  if (painel) return painel;
  return NextResponse.json(await todasAsOpcoesDeClientes(guard.session.user.empresaId), { headers: { "Cache-Control": "private, no-store" } });
}
