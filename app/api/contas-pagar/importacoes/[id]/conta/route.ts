import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { ErroFila } from "@/lib/importacoes/servidor";
import { anexarNaConta, contasParaDocumento } from "@/lib/importacoes/anexar-server";

type Params = { params: Promise<{ id: string }> };
const schema = z.object({ contaId: z.string().min(1).max(50) }).strict();

const falha = (e: unknown) => {
  if (e instanceof ErroFila) return NextResponse.json({ erro: e.message }, { status: e.status });
  throw e;
};

/** GET ?q= — as contas a pagar em que o documento pode ser anexado: as parecidas primeiro; com texto, a pesquisa */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  try {
    return NextResponse.json({ contas: await contasParaDocumento(u.empresaId, (await params).id, req.nextUrl.searchParams.get("q") ?? "", semFolhaPara(u)) });
  } catch (e) { return falha(e); }
}

/** POST { contaId } — o arquivo vira anexo da conta e o documento sai da fila. Financeiro › fluxo de caixa */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const p = schema.safeParse(await req.json().catch(() => null));
  if (!p.success) return erroDeValidacao(p.error);
  try {
    return NextResponse.json(await anexarNaConta(u.empresaId, u.id ?? null, (await params).id, p.data.contaId, semFolhaPara(u)));
  } catch (e) { return falha(e); }
}
