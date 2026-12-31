import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { recusaFolha, recusaFolhaDaRepeticao, recusaFolhaDoLancamento } from "@/lib/financeiro/sigilo-folha-server";
import { comRecusaDaConta } from "@/lib/financeiro/resposta-conta";
import { lerAlcanceExclusao, lerMotivoExclusao } from "@/lib/financeiro/excluir-lancamento";
import { excluirComAlcance, excluirContaPagar, previaExcluirPagar } from "@/lib/financeiro/excluir-lancamento-server";

type Params = { params: Promise<{ id: string }> };
/** `?lancamento=1`: o lançamento inteiro da conta (com as parcelas, se houver); sem ele, só a conta (que precisa estar cancelada) */
const inteiro = (req: NextRequest) => req.nextUrl.searchParams.get("lancamento") === "1";

/** O que vai sair e o que impede, para a janela */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const folha = await (inteiro(req) ? recusaFolhaDoLancamento : recusaFolha)(guard.session.user!, id);
  if (folha) return folha;
  return comRecusaDaConta(async () => {
    const previa = await previaExcluirPagar(guard.session.user!.empresaId, id, inteiro(req));
    if (previa.repeticao && (await recusaFolhaDaRepeticao(guard.session.user!, { contaId: id }))) previa.repeticao = null;
    return NextResponse.json(previa);
  });
}

/**
 * Exclui (a mesma permissão de cancelar). O DELETE da conta é o Cancelar. `alcance` ("proximas" ou "todas"), na conta que
 * se repete: as outras ocorrências saem junto e a regra é encerrada; a que tem baixa ou conciliação fica (`ficaram`)
 */
export async function DELETE(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const { id } = await params;
  const folha = await (inteiro(req) ? recusaFolhaDoLancamento : recusaFolha)(u, id);
  if (folha) return folha;
  const corpo = await req.json().catch(() => null), lido = lerMotivoExclusao(corpo), { alcance, erro } = lerAlcanceExclusao(corpo);
  if (lido.erro !== undefined) return NextResponse.json({ erro: lido.erro, campo: "motivo" }, { status: 400 });
  if (erro !== undefined) return NextResponse.json({ erro, campo: "alcance" }, { status: 400 });
  const daRepeticao = alcance === "esta" ? null : await recusaFolhaDaRepeticao(u, { contaId: id });
  if (daRepeticao) return daRepeticao;
  const p = { empresaId: u.empresaId, id, motivo: lido.motivo, usuarioId: u.id ?? null };
  return comRecusaDaConta(async () => NextResponse.json({ ok: true, ...(alcance === "esta" ? await excluirContaPagar({ ...p, inteiro: inteiro(req) }) : await excluirComAlcance({ ...p, lado: "pagar", alcance })) }));
}
