import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prorrogacaoSchema } from "@/lib/pmoc-renovacao";
import { ErroProrrogar, previaDaProrrogacao, prorrogarPmoc } from "@/lib/pmoc-prorrogacao-server";

type Params = { params: Promise<{ id: string }> };
const recusa = (e: unknown) => {
  if (e instanceof ErroProrrogar) return NextResponse.json({ erro: e.message }, { status: e.status });
  throw e;
};

/** O que muda ao prorrogar até `?ate=AAAA-MM-DD`: as visitas que entram e o que acaba antes. Só lê */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("pmoc", "editar");
  if (guard.erro) return guard.resposta;
  const lido = prorrogacaoSchema.safeParse({ dataExpiracao: req.nextUrl.searchParams.get("ate") });
  if (!lido.success) return NextResponse.json({ erro: lido.error.issues[0].message }, { status: 400 });
  return previaDaProrrogacao((await params).id, guard.session.user!.empresaId, lido.data.dataExpiracao).then((r) => NextResponse.json(r), recusa);
}

/** Prorroga o plano publicado: só a expiração muda, e o cronograma gera as visitas dos meses que entraram. Pede PMOC › Editar */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("pmoc", "editar");
  if (guard.erro) return guard.resposta;
  const lido = prorrogacaoSchema.safeParse(await req.json().catch(() => ({})));
  if (!lido.success) return NextResponse.json({ erro: lido.error.issues[0].message }, { status: 400 });
  return prorrogarPmoc(guard.session, (await params).id, lido.data.dataExpiracao).then((r) => NextResponse.json(r), recusa);
}
