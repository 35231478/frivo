import { NextRequest, NextResponse } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { pode, type Permissoes } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { escopoBarra, idsNoEscopo } from "@/lib/escopo/proprios-server";
import { temModulo } from "@/lib/modulos/servidor";
import { dispensaSchema, MSG_MOTIVO } from "@/lib/orcamentos/pendencia";
import { dispensarPendencia, ErroPendencia, notasDaOsParaOrcamento, pendenciaDaOs } from "@/lib/orcamentos/pendencia-server";

type Params = { params: Promise<{ id: string }> };

const NAO_ENCONTRADA = () => NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });

/**
 * R5: o "Orçamento a fazer" da OS (o cartão na OS). Quem vê a OS lê a pendência e os orçamentos que nasceram dela;
 * quem faz orçamento (Orçamentos › Criar) também pode agir. `?painel=1`: o que o técnico escreveu e as fotos, para o
 * lado do orçamento novo (só quem faz orçamento). OS de outra empresa: o mesmo 404 da que não existe.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const user = guard.session.user!;
  const empresaId = user.empresaId;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  if (!(await prisma.ordemServico.findFirst({ where: { id, empresaId }, select: { id: true } }))) return NAO_ENCONTRADA();

  const fazOrcamento = pode(user.permissoes as Permissoes, "orcamentos", "criar", user.role) && (await temModulo(empresaId, "orcamentos"));
  if (new URL(req.url).searchParams.get("painel") === "1") {
    if (!fazOrcamento) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
    return NextResponse.json(await notasDaOsParaOrcamento(empresaId, id));
  }
  // O orçamento que nasceu da OS (com o valor) só para quem vê Orçamentos, no escopo dele; os demais veem só a pendência
  const p = await pendenciaDaOs(empresaId, id);
  const visiveis = pode(user.permissoes as Permissoes, "orcamentos", "visualizar", user.role)
    ? new Set(await idsNoEscopo(user, "orcamentos", p.orcamentos.map((o) => o.id))) : new Set<string>();
  return NextResponse.json({ ...p, orcamentos: p.orcamentos.filter((o) => visiveis.has(o.id)), podeAgir: fazOrcamento });
}

/** Dispensar com motivo (Orçamentos › Criar). Não mexe na OS nem no faturamento. */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("orcamentos", "criar");
  if (guard.erro) return guard.resposta;
  const user = guard.session.user!;
  const empresaId = user.empresaId;
  const semModulo = await exigirModuloNaApi(empresaId, "orcamentos");
  if (semModulo) return semModulo;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  if (!(await prisma.ordemServico.findFirst({ where: { id, empresaId }, select: { id: true } }))) return NAO_ENCONTRADA();

  const corpo = await req.json().catch(() => null);
  const dados = dispensaSchema.safeParse(corpo);
  if (!dados.success) {
    const motivo = dados.error.issues.find((i) => i.path[0] === "motivo");
    return NextResponse.json({ erro: motivo ? motivo.message || MSG_MOTIVO : "Pedido inválido. Atualize a página e tente de novo." }, { status: 400 });
  }
  try {
    await dispensarPendencia(empresaId, id, user.id!, dados.data.motivo);
  } catch (e) {
    if (e instanceof ErroPendencia) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
  return NextResponse.json(await pendenciaDaOs(empresaId, id));
}
