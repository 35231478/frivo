import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { recusaFolha, recusaFolhaDoLancamento } from "@/lib/financeiro/sigilo-folha-server";
import { comRecusaDaConta } from "@/lib/financeiro/resposta-conta";
import { lerMotivoExclusao } from "@/lib/financeiro/excluir-lancamento";
import { excluirContaPagar, previaExcluirPagar } from "@/lib/financeiro/excluir-lancamento-server";

type Params = { params: Promise<{ id: string }> };
/** `?lancamento=1`: o lançamento parcelado inteiro da conta; sem ele, só a conta (que precisa estar cancelada) */
const inteiro = (req: NextRequest) => req.nextUrl.searchParams.get("lancamento") === "1";

/** O que vai sair e o que impede, para a janela */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const folha = await (inteiro(req) ? recusaFolhaDoLancamento : recusaFolha)(guard.session.user!, id);
  if (folha) return folha;
  return comRecusaDaConta(async () => NextResponse.json(await previaExcluirPagar(guard.session.user!.empresaId, id, inteiro(req))));
}

/** Exclui (a mesma permissão de cancelar). O DELETE da conta é o Cancelar */
export async function DELETE(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const { id } = await params;
  const folha = await (inteiro(req) ? recusaFolhaDoLancamento : recusaFolha)(u, id);
  if (folha) return folha;
  const lido = lerMotivoExclusao(await req.json().catch(() => null));
  if (lido.erro !== undefined) return NextResponse.json({ erro: lido.erro, campo: "motivo" }, { status: 400 });
  return comRecusaDaConta(async () => NextResponse.json({ ok: true, ...(await excluirContaPagar({ empresaId: u.empresaId, id, inteiro: inteiro(req), motivo: lido.motivo, usuarioId: u.id ?? null })) }));
}
