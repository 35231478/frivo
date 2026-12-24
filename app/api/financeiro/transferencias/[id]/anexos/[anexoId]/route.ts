import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { CACHE_ARQUIVO_FIXO_SEGUNDOS, respostaDoArquivo } from "@/lib/arquivos/servidor";
import { SELECT_ARQUIVO_ANEXO_TRANSFERENCIA, transferenciaParaAnexos } from "@/lib/financeiro/anexos-transferencia-server";

type Params = { params: Promise<{ id: string; anexoId: string }> };

const NAO_ENCONTRADO = () => NextResponse.json({ erro: "Anexo não encontrado. Atualize a página." }, { status: 404 });

/** Baixa o anexo da transferência (?inline=1 abre no navegador, só imagem comum e PDF). De outra empresa: 404. */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id, anexoId } = await params;
  if (!(await transferenciaParaAnexos(empresaId, id))) return NAO_ENCONTRADO();
  const anexo = await prisma.transferenciaContaAnexo.findFirst({ where: { id: anexoId, transferenciaId: id, empresaId }, select: SELECT_ARQUIVO_ANEXO_TRANSFERENCIA });
  if (!anexo) return NAO_ENCONTRADO();
  return respostaDoArquivo(empresaId, anexo, req.nextUrl.searchParams.get("inline") === "1", { cacheSegundos: CACHE_ARQUIVO_FIXO_SEGUNDOS });
}

/** Tira o anexo da transferência (a linha sai; o arquivo no armazenamento fica, como nos anexos das contas). */
export async function DELETE(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id, anexoId } = await params;
  if (!(await transferenciaParaAnexos(empresaId, id))) return NAO_ENCONTRADO();
  const r = await prisma.transferenciaContaAnexo.deleteMany({ where: { id: anexoId, transferenciaId: id, empresaId } });
  if (!r.count) return NAO_ENCONTRADO();
  return NextResponse.json({ ok: true });
}
