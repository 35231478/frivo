import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { respostaDoArquivo } from "@/lib/arquivos/servidor";
import { arquivoDaArtDoPlano } from "@/lib/arts/art-server";

/** Baixa o arquivo da ART (?inline=1 abre no navegador). Com a ART do cadastro, é o arquivo dela; senão o anexo antigo do plano. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("pmoc", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const empresaId = guard.session.user!.empresaId;
  const p = await prisma.pmoc.findFirst({ where: { id, empresaId }, select: { artId: true, contratoId: true, artArquivo: true, artArquivoNome: true } });
  const doCadastro = p?.artId ? await arquivoDaArtDoPlano(empresaId, p.artId, p.contratoId) : null;
  if (doCadastro) return respostaDoArquivo(empresaId, doCadastro, req.nextUrl.searchParams.get("inline") === "1");
  const m = p?.artArquivo ? /^data:([^;,]+);base64,([\s\S]*)$/.exec(p.artArquivo) : null;
  if (!m) return NextResponse.json({ erro: "Este PMOC não tem arquivo de ART." }, { status: 404 });
  const nome = encodeURIComponent(p!.artArquivoNome ?? "ART");
  const disp = req.nextUrl.searchParams.get("inline") === "1" ? "inline" : "attachment";
  return new NextResponse(Buffer.from(m[2], "base64"), {
    headers: { "Content-Type": m[1], "Content-Disposition": `${disp}; filename*=UTF-8''${nome}`, "Cache-Control": "private, no-store" },
  });
}
