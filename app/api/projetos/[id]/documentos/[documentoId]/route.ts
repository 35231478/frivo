import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { CACHE_ARQUIVO_FIXO_SEGUNDOS, respostaDoArquivo } from "@/lib/arquivos/servidor";
import { validarArquivoUpload } from "@/lib/anexos-server";
import { MSG_ARQUIVO_OBRIGATORIO, MSG_TIPO_DOCUMENTO_ARQUIVO, TAMANHO_MAX_DOCUMENTO } from "@/lib/projetos/regras";
import { arquivoDoDocumento, definirVisibilidadeDocumento, excluirDocumento, MSG_DOCUMENTO_NAO_ENCONTRADO, substituirDocumento } from "@/lib/projetos/servidor";
import { quemDa, tratar } from "@/lib/projetos/rotas";

type Params = { params: Promise<{ id: string; documentoId: string }> };

/**
 * GET — o arquivo (?inline=1 abre no navegador); também o de uma versão substituída. Pede Projetos › Visualizar.
 * Substituir cria outro id (o PUT abaixo), então o arquivo de um id nunca muda e o navegador guarda (antes: no-store).
 */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id, documentoId } = await params;
  const a = await arquivoDoDocumento(empresaId, id, documentoId);
  if (!a) return NextResponse.json({ erro: MSG_DOCUMENTO_NAO_ENCONTRADO }, { status: 404 });
  return respostaDoArquivo(empresaId, a, req.nextUrl.searchParams.get("inline") === "1", { cacheSegundos: CACHE_ARQUIVO_FIXO_SEGUNDOS });
}

/** PUT (multipart, campo "arquivo") — substitui o arquivo: o anterior fica guardado, com a trilha. Pede Projetos › Editar. */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const form = await req.formData().catch(() => null);
  const arquivo = form?.get("arquivo");
  if (!(arquivo instanceof File) || !arquivo.size) return NextResponse.json({ erro: MSG_ARQUIVO_OBRIGATORIO, campos: { arquivo: MSG_ARQUIVO_OBRIGATORIO } }, { status: 400 });
  const v = await validarArquivoUpload(arquivo, { tamanhoMax: TAMANHO_MAX_DOCUMENTO, mensagemTipo: MSG_TIPO_DOCUMENTO_ARQUIVO });
  if (!v.ok) return NextResponse.json({ erro: v.erro, campos: { arquivo: v.erro } }, { status: 400 });
  const { id, documentoId } = await params;
  return tratar(async () => NextResponse.json(await substituirDocumento(guard.session.user!.empresaId, id, documentoId, v.arquivo, quemDa(guard.session))));
}

/** DELETE — exclui o documento (sai da lista; a trilha registra). Pede Projetos › Editar. */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const { id, documentoId } = await params;
  return tratar(async () => {
    await excluirDocumento(guard.session.user!.empresaId, id, documentoId, quemDa(guard.session));
    return NextResponse.json({ ok: true });
  });
}

/** PATCH { visivelCliente } — o documento visível (ou não) ao contato do cliente no portal, com a trilha. Projetos › Editar. */
export async function PATCH(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const corpo = await req.json().catch(() => ({}));
  if (typeof corpo?.visivelCliente !== "boolean") return NextResponse.json({ erro: "Valor inválido. Confira o campo.", campos: { visivelCliente: "Valor inválido. Confira o campo." } }, { status: 400 });
  const { id, documentoId } = await params;
  return tratar(async () => NextResponse.json(await definirVisibilidadeDocumento(guard.session.user!.empresaId, id, documentoId, corpo.visivelCliente, quemDa(guard.session))));
}
