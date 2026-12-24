import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { CACHE_ARQUIVO_FIXO_SEGUNDOS, respostaDoArquivo } from "@/lib/arquivos/servidor";
import { linhaDoAnexo, MSG_SO_RASCUNHO, orcamentoParaAnexos, SELECT_ARQUIVO_ANEXO_ORCAMENTO } from "@/lib/orcamentos/anexos-server";
import { limparLegenda, MSG_LEGENDA } from "@/lib/os/galeria";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { excluirAnexo } from "@/lib/anexos-excluidos-server";

type Params = { params: Promise<{ id: string; anexoId: string }> };

/** Baixa o anexo (?inline=1 abre no navegador — só imagem comum/PDF; o resto é sempre download). */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("orcamentos", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id, anexoId } = await params;
  const foraDoEscopo = await escopoBarra("orcamento", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const empresaId = guard.session.user!.empresaId;
  const anexo = await prisma.orcamentoAnexo.findFirst({
    where: { id: anexoId, orcamentoId: id, empresaId },
    select: SELECT_ARQUIVO_ANEXO_ORCAMENTO,
  });
  if (!anexo) return NextResponse.json({ erro: "Anexo não encontrado. Atualize a página." }, { status: 404 });
  // Fotos fora do banco (b): do banco ou do armazenamento (só chave da empresa); o arquivo de um anexo não muda, então
  // o navegador guarda o já visto (antes, cada abertura da proposta relia todas as fotos do banco)
  return respostaDoArquivo(empresaId, linhaDoAnexo(anexo), req.nextUrl.searchParams.get("inline") === "1", { cacheSegundos: CACHE_ARQUIVO_FIXO_SEGUNDOS, miniatura: req.nextUrl.searchParams.get("tam") === "mini" });
}

/** PATCH { legenda }: CE-22, a legenda da foto (só em rascunho); vazia, volta o nome do arquivo */
export async function PATCH(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("orcamentos", "editar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id, anexoId } = await params;
  const foraDoEscopo = await escopoBarra("orcamento", id);
  if (foraDoEscopo) return foraDoEscopo;
  const corpo = await req.json().catch(() => null);
  if (typeof corpo?.legenda !== "string") return NextResponse.json({ erro: "Informe a legenda." }, { status: 400 });
  if (corpo.legenda.trim() && !limparLegenda(corpo.legenda)) return NextResponse.json({ erro: MSG_LEGENDA }, { status: 400 });
  const orc = await orcamentoParaAnexos(empresaId, id);
  if (!orc) return NextResponse.json({ erro: "Orçamento não encontrado. Atualize a página." }, { status: 404 });
  if (orc.status !== "RASCUNHO") return NextResponse.json({ erro: MSG_SO_RASCUNHO }, { status: 409 });
  const r = await prisma.orcamentoAnexo.updateMany({ where: { id: anexoId, orcamentoId: id, empresaId }, data: { legenda: limparLegenda(corpo.legenda) } });
  if (!r.count) return NextResponse.json({ erro: "Anexo não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json({ ok: true });
}

/** Tira o anexo da proposta (só em rascunho). */
export async function DELETE(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("orcamentos", "editar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id, anexoId } = await params;
  const foraDoEscopo = await escopoBarra("orcamento", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const orc = await orcamentoParaAnexos(empresaId, id);
  if (!orc) return NextResponse.json({ erro: "Orçamento não encontrado. Atualize a página." }, { status: 404 });
  if (orc.status !== "RASCUNHO") return NextResponse.json({ erro: MSG_SO_RASCUNHO }, { status: 409 });
  const era = await prisma.orcamentoAnexo.findFirst({ where: { id: anexoId, orcamentoId: id, empresaId }, select: { nome: true } });
  if (!(await excluirAnexo({ origem: "ORCAMENTO", empresaId, donoId: id, anexoId, usuarioId: guard.session.user!.id }))) return NextResponse.json({ erro: "Anexo não encontrado. Atualize a página." }, { status: 404 });
  await registrarTrilha({ empresaId, usuarioId: guard.session.user!.id, grupo: "ORCAMENTO", acao: "Excluiu o anexo do orçamento", nome: era?.nome });
  return NextResponse.json({ ok: true });
}
