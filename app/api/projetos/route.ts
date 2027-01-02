import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { projetoNovoSchema } from "@/lib/projetos/regras";
import { criarProjeto, ErroProjeto } from "@/lib/projetos/servidor";
import { MSG_SEM_PERMISSAO_TROCA, podeTrocarCobranca, trocarCobrancaPeloPlano } from "@/lib/projetos/troca-da-cobranca-server";
import { recusaComo } from "@/lib/financeiro/mes-fechado-server";
import { quemDa, SEM_CACHE, tratar } from "@/lib/projetos/rotas";
import { obrasParaLigar } from "@/lib/projetos/materiais-server";
import { prisma } from "@/lib/prisma";
import { escopoBarra } from "@/lib/escopo/proprios-server";

/**
 * GET ?incluir=<id> — as obras ativas da empresa para um campo Obra (a conta a pagar), com a obra já escolhida mesmo
 * encerrada. Pede Projetos › Visualizar.
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("projetos", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const lista = await obrasParaLigar(empresaId);
  const incluir = new URL(req.url).searchParams.get("incluir");
  if (incluir && !lista.some((o) => o.id === incluir)) {
    const p = await prisma.projeto.findFirst({ where: { id: incluir, empresaId }, select: { id: true, numero: true, titulo: true } });
    if (p) lista.push({ id: p.id, rotulo: `${p.numero} — ${p.titulo}` });
  }
  return NextResponse.json(lista, { headers: SEM_CACHE });
}

/**
 * POST — cria o projeto (nasce Em orçamento, com o número OBR-N). Pede Projetos › Criar. Com `orcamentoId`, a obra
 * nasce Aprovada do orçamento aprovado (PRJ-09, lib/projetos/servidor › validarOrcamentoDaObra).
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("projetos", "criar");
  if (guard.erro) return guard.resposta;
  const parsed = projetoNovoSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  // PRJ-09: "Ver só os próprios" vale também aqui (o orçamento de outro vendedor responde 404)
  if (parsed.data.orcamentoId) {
    const foraDoEscopo = await escopoBarra("orcamento", parsed.data.orcamentoId);
    if (foraDoEscopo) return foraDoEscopo;
  }
  const empresaId = guard.session.user!.empresaId, quem = quemDa(guard.session);
  const { orcamentoId, trocarFaturaId } = parsed.data;
  if (trocarFaturaId && !(orcamentoId && podeTrocarCobranca(guard.session.user!))) return NextResponse.json({ erro: MSG_SEM_PERMISSAO_TROCA }, { status: 403 });
  return tratar(() => recusaComo((m) => new ErroProjeto(null, m, 409), async () => NextResponse.json(await criarProjeto(empresaId, parsed.data, quem, trocarFaturaId && orcamentoId
    ? (tx, obra) => trocarCobrancaPeloPlano(tx, { empresaId, orcamentoId, medicaoId: trocarFaturaId, obra }, quem) : undefined), { status: 201 })));
}
