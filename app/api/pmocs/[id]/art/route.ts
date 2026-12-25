import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { respostaDoArquivo } from "@/lib/arquivos/servidor";
import { respostaAnexo } from "@/lib/anexos-server";
import { arquivoDaArtDoPlano } from "@/lib/arts/art-server";

/** Baixa o arquivo da ART (?inline=1 abre no navegador). Com a ART do cadastro, é o arquivo dela; senão o anexo antigo do plano. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("pmoc", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const empresaId = guard.session.user!.empresaId;
  const p = await prisma.pmoc.findFirst({ where: { id, empresaId }, select: { artId: true, clienteId: true, contratoId: true, unidadeId: true, artArquivo: true, artArquivoNome: true } });
  const doCadastro = p?.artId ? await arquivoDaArtDoPlano(empresaId, p.artId, p) : null;
  if (doCadastro) return respostaDoArquivo(empresaId, doCadastro, req.nextUrl.searchParams.get("inline") === "1");
  const m = p?.artArquivo ? /^data:([^;,]+);base64,([\s\S]*)$/.exec(p.artArquivo) : null;
  if (!m) return NextResponse.json({ erro: "Este PMOC não tem arquivo de ART." }, { status: 404 });
  // SEG-34: o anexo antigo sai com os cabeçalhos dos demais anexos (tipo pelos bytes, nosniff, sandbox). Antes saía com o
  // tipo gravado no data URL e sem nosniff: um "text/html" gravado ali abria como página do sistema no ?inline=1
  return respostaAnexo({ nome: p!.artArquivoNome ?? "ART", conteudo: p!.artArquivo! }, req.nextUrl.searchParams.get("inline") === "1");
}
