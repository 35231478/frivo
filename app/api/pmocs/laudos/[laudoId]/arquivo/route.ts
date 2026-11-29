import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { respostaDoArquivo } from "@/lib/arquivos/servidor";
import { validarArquivoUpload } from "@/lib/anexos-server";
import { MSG_ARQUIVO_OBRIGATORIO, MSG_LAUDO_NAO_ENCONTRADO, MSG_TIPO_ARQUIVO, TAMANHO_MAX_ARQUIVO_LAUDO, TIPOS_ARQUIVO_LAUDO } from "@/lib/pmoc-laudos";
import { arquivoDoLaudo, trocarArquivoDoLaudo } from "@/lib/pmoc-laudos-server";

type Params = { params: Promise<{ laudoId: string }> };

/** GET — PMOC PR C (C3): o arquivo do laudo (?inline=1 abre no navegador). Pede PMOC › Visualizar; só desta empresa. */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("pmoc", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { laudoId } = await params;
  const l = await arquivoDoLaudo(empresaId, laudoId);
  if (!l) return NextResponse.json({ erro: MSG_LAUDO_NAO_ENCONTRADO }, { status: 404 });
  return respostaDoArquivo(empresaId, l, req.nextUrl.searchParams.get("inline") === "1");
}

/**
 * PUT (multipart, campo "arquivo") — PMOC PR C (decisão 6): troca o arquivo do laudo (o arquivo continua obrigatório:
 * troca, nunca tira), com a trilha (o nome do antigo e do novo). O tipo é decidido pelo conteúdo. Pede PMOC › Editar.
 */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("pmoc", "editar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const { laudoId } = await params;
  const form = await req.formData().catch(() => null);
  const arquivo = form?.get("arquivo");
  if (!(arquivo instanceof File) || !arquivo.size) return NextResponse.json({ erro: MSG_ARQUIVO_OBRIGATORIO, campos: { arquivo: MSG_ARQUIVO_OBRIGATORIO } }, { status: 400 });
  const v = await validarArquivoUpload(arquivo, { tipos: TIPOS_ARQUIVO_LAUDO, tamanhoMax: TAMANHO_MAX_ARQUIVO_LAUDO, mensagemTipo: MSG_TIPO_ARQUIVO });
  if (!v.ok) return NextResponse.json({ erro: v.erro, campos: { arquivo: v.erro } }, { status: 400 });
  if (!(await trocarArquivoDoLaudo(u.empresaId, laudoId, v.arquivo, { usuarioId: u.id, usuarioNome: u.name ?? "Usuário" }))) return NextResponse.json({ erro: MSG_LAUDO_NAO_ENCONTRADO }, { status: 404 });
  return NextResponse.json({ ok: true });
}
