import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { CACHE_ARQUIVO_FIXO_SEGUNDOS, respostaDoArquivo } from "@/lib/arquivos/servidor";
import { SELECT_ARQUIVO_ANEXO_PAGAR, contaPagarParaAnexos } from "@/lib/financeiro/anexos-pagar-server";
import { registrarEventoCP } from "@/lib/financeiro/conta-pagar-evento-server";
import { contasDeFolha, recusaFolha } from "@/lib/financeiro/sigilo-folha-server";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { excluirAnexo } from "@/lib/anexos-excluidos-server";

type Params = { params: Promise<{ id: string; anexoId: string }> };

const NAO_ENCONTRADO = () => NextResponse.json({ erro: "Anexo não encontrado. Atualize a página." }, { status: 404 });

/**
 * Baixa o anexo da despesa (?inline=1 abre no navegador — só imagem comum e PDF; o resto é sempre download). A conta e
 * o anexo são da empresa da sessão; de outra empresa (ou de outra conta): 404.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id, anexoId } = await params;
  const folha = await recusaFolha(guard.session.user!, id);
  if (folha) return folha;
  if (!(await contaPagarParaAnexos(empresaId, id))) return NAO_ENCONTRADO();
  const anexo = await prisma.contaPagarAnexo.findFirst({ where: { id: anexoId, contaPagarId: id, empresaId }, select: SELECT_ARQUIVO_ANEXO_PAGAR });
  if (!anexo) return NAO_ENCONTRADO();
  return respostaDoArquivo(empresaId, anexo, req.nextUrl.searchParams.get("inline") === "1", { cacheSegundos: CACHE_ARQUIVO_FIXO_SEGUNDOS });
}

/** Tira o anexo da despesa (a linha sai; o arquivo no armazenamento fica, como nos anexos da OS e da receita). */
export async function DELETE(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id, anexoId } = await params;
  const folha = await recusaFolha(guard.session.user!, id);
  if (folha) return folha;
  if (!(await contaPagarParaAnexos(empresaId, id))) return NAO_ENCONTRADO();
  const era = await prisma.contaPagarAnexo.findFirst({ where: { id: anexoId, contaPagarId: id, empresaId }, select: { nome: true } });
  if (!(await excluirAnexo({ origem: "CONTA_PAGAR", empresaId, donoId: id, anexoId, usuarioId: guard.session.user!.id }))) return NAO_ENCONTRADO();
  await registrarEventoCP({ empresaId, contaPagarId: id, tipo: "ANEXO_REMOVIDO", detalhe: era?.nome, usuarioId: guard.session.user!.id });
  await registrarTrilha({ empresaId, usuarioId: guard.session.user!.id, grupo: (await contasDeFolha(empresaId, [id])).size ? "FOLHA" : "DESPESA", acao: "Excluiu o anexo da despesa", nome: era?.nome });
  return NextResponse.json({ ok: true });
}
