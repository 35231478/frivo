import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { CACHE_ARQUIVO_FIXO_SEGUNDOS, respostaDoArquivo } from "@/lib/arquivos/servidor";
import { registrarEventoCR } from "@/lib/financeiro/conta-receber-server";
import { SELECT_ARQUIVO_ANEXO_RECEBER, contaParaAnexos } from "@/lib/financeiro/anexos-receber-server";
import { excluirAnexo } from "@/lib/anexos-excluidos-server";

type Params = { params: Promise<{ id: string; anexoId: string }> };

const NAO_ENCONTRADO = () => NextResponse.json({ erro: "Anexo não encontrado. Atualize a página." }, { status: 404 });

/**
 * Baixa o anexo (?inline=1 abre no navegador — só imagem comum e PDF; o resto é sempre download). A conta e o anexo
 * são da empresa da sessão; de outra empresa (ou de outra conta): 404.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id, anexoId } = await params;
  if (!(await contaParaAnexos(empresaId, id))) return NAO_ENCONTRADO();
  const anexo = await prisma.contaReceberAnexo.findFirst({ where: { id: anexoId, contaReceberId: id, empresaId }, select: SELECT_ARQUIVO_ANEXO_RECEBER });
  if (!anexo) return NAO_ENCONTRADO();
  // Do banco (data URL) ou do armazenamento (pela chave, só da empresa); o tipo servido vem dos bytes, não do gravado.
  // O arquivo de um anexo não muda: o navegador guarda o já visto
  return respostaDoArquivo(empresaId, anexo, req.nextUrl.searchParams.get("inline") === "1", { cacheSegundos: CACHE_ARQUIVO_FIXO_SEGUNDOS });
}

/** Tira o anexo da conta (registra na linha do tempo quem tirou e qual arquivo). */
export async function DELETE(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const { id, anexoId } = await params;
  if (!(await contaParaAnexos(empresaId, id))) return NAO_ENCONTRADO();
  const anexo = await prisma.contaReceberAnexo.findFirst({ where: { id: anexoId, contaReceberId: id, empresaId }, select: { id: true, nome: true } });
  if (!anexo) return NAO_ENCONTRADO();

  // ARQUIVOS FORA DO BANCO (Fase 1): apaga a linha, NÃO o arquivo no armazenamento, como os anexos da OS e da proposta —
  // o que já foi referenciado nunca se apaga nesta fase (a limpeza é a Fase 3, docs/arquivos-fora-do-banco.md).
  // Dois cliques: só um apaga e grava o evento
  if (await excluirAnexo({ origem: "CONTA_RECEBER", empresaId, donoId: id, anexoId, usuarioId: session.user!.id })) await registrarEventoCR({ empresaId, contaReceberId: id, tipo: "ANEXO_REMOVIDO", detalhe: anexo.nome, usuarioId: session.user!.id });
  return NextResponse.json({ ok: true });
}
