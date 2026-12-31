import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { descricaoLc116 } from "@/lib/nfse/lc116";
import { ERRO_FORA_DA_TABELA, ERRO_FORMATO_NBS, formatarNbs, normalizarNbs } from "@/lib/nfse/nbs";
import { descricaoDaNbs, envioNbsLigado, nbsNaTabela } from "@/lib/nfse/nbs-server";
import { normalizarLc116 } from "@/lib/nfse/servico";

/**
 * NBS padrão por item da lista de serviços (LC 116), da empresa da sessão. Financeiro › Fiscal (NFS-e), como o resto dos
 * Dados fiscais. GET lista os itens em uso nos serviços ativos (com ou sem NBS) e os que já têm padrão; PUT grava o código
 * escolhido, com quem confirmou; DELETE tira o padrão. Nada é gravado sem alguém escolher.
 */
export async function GET() {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const [padroes, emUso, proprios] = await Promise.all([
    prisma.nbsItem.findMany({ where: { empresaId } }),
    prisma.servico.groupBy({ by: ["codigoLc116"], where: { empresaId, ativo: true, codigoLc116: { not: null } }, _count: { _all: true } }),
    prisma.servico.groupBy({ by: ["codigoLc116"], where: { empresaId, ativo: true, codigoLc116: { not: null }, codigoNbs: { not: null } }, _count: { _all: true } }),
  ]);
  const ids = [...new Set(padroes.map((p) => p.confirmadoPorId).filter((x): x is string => !!x))];
  const pessoas = ids.length ? await prisma.usuario.findMany({ where: { id: { in: ids }, empresaId }, select: { id: true, nome: true } }) : [];
  const nome = new Map(pessoas.map((p) => [p.id, p.nome]));
  const porItem = new Map(padroes.map((p) => [p.codigoLc116, p]));
  // O código do serviço é gravado normalizado; o que veio de importação antiga é lido com a mesma regra
  const conta = (linhas: typeof emUso) => {
    const m = new Map<string, number>();
    for (const l of linhas) { const c = normalizarLc116(l.codigoLc116).codigo; if (c) m.set(c, (m.get(c) ?? 0) + l._count._all); }
    return m;
  };
  const usados = conta(emUso), comNbs = conta(proprios);
  return NextResponse.json({
    envioLigado: envioNbsLigado(),
    itens: [...new Set([...usados.keys(), ...porItem.keys()])].sort().map((item) => {
      const p = porItem.get(item);
      return {
        item, descricao: descricaoLc116(item) ?? null, servicos: usados.get(item) ?? 0, proprios: comNbs.get(item) ?? 0,
        codigo: p?.codigoNbs ?? null, descricaoNbs: descricaoDaNbs(p?.codigoNbs),
        confirmadoPor: p?.confirmadoPorId ? nome.get(p.confirmadoPorId) ?? null : null, confirmadoEm: p?.confirmadoEm ?? null,
      };
    }),
  });
}

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  const { empresaId, id: usuarioId } = guard.session.user!;
  const corpo = await req.json().catch(() => null) as { item?: unknown; codigo?: unknown } | null;
  const lc = normalizarLc116(corpo?.item);
  if (!lc.codigo) return NextResponse.json({ erro: lc.erro ?? "Informe o item da lista de serviços." }, { status: 400 });
  if (typeof corpo?.codigo !== "string" || !corpo.codigo.trim()) return NextResponse.json({ erro: "Escolha a NBS do item." }, { status: 400 });
  const codigo = normalizarNbs(corpo.codigo);
  if (!codigo) return NextResponse.json({ erro: ERRO_FORMATO_NBS }, { status: 400 });
  if (!nbsNaTabela(codigo)) return NextResponse.json({ erro: ERRO_FORA_DA_TABELA }, { status: 400 });
  const chave = { empresaId_codigoLc116: { empresaId, codigoLc116: lc.codigo } };
  const era = await prisma.nbsItem.findUnique({ where: chave, select: { codigoNbs: true } });
  const quem = { codigoNbs: codigo, confirmadoPorId: usuarioId, confirmadoEm: new Date() };
  await prisma.nbsItem.upsert({ where: chave, update: quem, create: { empresaId, codigoLc116: lc.codigo, ...quem } });
  if (era?.codigoNbs !== codigo) {
    await registrarTrilha({
      empresaId, usuarioId, grupo: "NOTA", acao: era ? "Alterou a NBS do item" : "Definiu a NBS do item", nome: lc.codigo,
      mudancas: [`NBS: ${era ? `${formatarNbs(era.codigoNbs)} → ` : ""}${formatarNbs(codigo)}`],
    });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  const { empresaId, id: usuarioId } = guard.session.user!;
  const item = normalizarLc116(req.nextUrl.searchParams.get("item")).codigo;
  const era = item ? await prisma.nbsItem.findUnique({ where: { empresaId_codigoLc116: { empresaId, codigoLc116: item } }, select: { id: true, codigoNbs: true } }) : null;
  if (!era) return NextResponse.json({ erro: "Item sem NBS definida. Atualize a página." }, { status: 404 });
  await prisma.nbsItem.deleteMany({ where: { id: era.id, empresaId } });
  await registrarTrilha({ empresaId, usuarioId, grupo: "NOTA", acao: "Excluiu a NBS do item", nome: item, mudancas: [`NBS: ${formatarNbs(era.codigoNbs)}`] });
  return NextResponse.json({ ok: true });
}
