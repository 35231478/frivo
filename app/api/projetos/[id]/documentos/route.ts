import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { validarArquivoUpload } from "@/lib/anexos-server";
import { documentoSchema, MSG_ARQUIVO_OBRIGATORIO, MSG_TIPO_DOCUMENTO_ARQUIVO, TAMANHO_MAX_DOCUMENTO } from "@/lib/projetos/regras";
import { camposDoZod } from "@/lib/forms/erros";
import { enviarDocumento, versoesAnteriores } from "@/lib/projetos/servidor";
import { quemDa, SEM_CACHE, tratar } from "@/lib/projetos/rotas";

type Params = { params: Promise<{ id: string }> };

/** GET — as versões anteriores (substituídas) de cada documento atual. Pede Projetos › Visualizar. */
export async function GET(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  return NextResponse.json({ versoes: await versoesAnteriores(guard.session.user!.empresaId, id) }, { headers: SEM_CACHE });
}

/** POST (multipart: tipo, descricao, arquivo) — envia um documento da obra. O tipo do arquivo vem do conteúdo. Pede Projetos › Editar. */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const texto = (k: string) => (typeof form.get(k) === "string" ? String(form.get(k)) : undefined);
  const parsed = documentoSchema.safeParse({ tipo: texto("tipo"), descricao: texto("descricao") });
  const arquivo = form.get("arquivo");
  const semArquivo = !(arquivo instanceof File) || !arquivo.size;
  if (!parsed.success) {
    const campos = camposDoZod(parsed.error.issues);
    if (semArquivo) campos.arquivo = MSG_ARQUIVO_OBRIGATORIO;
    return NextResponse.json({ erro: Object.values(campos)[0], campos }, { status: 400 });
  }
  if (semArquivo) return NextResponse.json({ erro: MSG_ARQUIVO_OBRIGATORIO, campos: { arquivo: MSG_ARQUIVO_OBRIGATORIO } }, { status: 400 });
  const v = await validarArquivoUpload(arquivo as File, { tamanhoMax: TAMANHO_MAX_DOCUMENTO, mensagemTipo: MSG_TIPO_DOCUMENTO_ARQUIVO });
  if (!v.ok) return NextResponse.json({ erro: v.erro, campos: { arquivo: v.erro } }, { status: 400 });
  const { id } = await params;
  return tratar(async () => NextResponse.json(await enviarDocumento(guard.session.user!.empresaId, id, { tipo: parsed.data.tipo, descricao: parsed.data.descricao?.trim() || null }, v.arquivo, quemDa(guard.session)), { status: 201 }));
}
