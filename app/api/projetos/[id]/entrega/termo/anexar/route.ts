import { NextRequest, NextResponse } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { validarArquivoUpload } from "@/lib/anexos-server";
import { camposDoZod } from "@/lib/forms/erros";
import { MSG_ARQUIVO_OBRIGATORIO, MSG_TIPO_DOCUMENTO_ARQUIVO, TAMANHO_MAX_DOCUMENTO } from "@/lib/projetos/regras";
import { garantiaSchema, MSG_NOME_SIGNATARIO } from "@/lib/projetos/entrega";
import { anexarTermoAssinado, removerTermoAnexado } from "@/lib/projetos/entrega-server";
import { quemDa, tratar } from "@/lib/projetos/rotas";

/**
 * POST (multipart: nome, arquivo, garantiaMeses?) — o escritório anexa o termo assinado: vira documento "Termo de entrega"
 * da obra e a obra vai para Entregue (travada pelas pendências abertas). Pede Projetos › Editar.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const semModulo = await exigirModuloNaApi(guard.session.user!.empresaId, "projetos");
  if (semModulo) return semModulo;
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const texto = (k: string) => (typeof form.get(k) === "string" ? String(form.get(k)).trim() : "");
  const nome = texto("nome");
  const garantia = form.has("garantiaMeses") ? garantiaSchema.safeParse({ garantiaMeses: texto("garantiaMeses") }) : null;
  const arquivo = form.get("arquivo");
  const campos: Record<string, string> = garantia && !garantia.success ? camposDoZod(garantia.error.issues) : {};
  if (nome.length < 3) campos.nome = MSG_NOME_SIGNATARIO;
  if (!(arquivo instanceof File) || !arquivo.size) campos.arquivo = MSG_ARQUIVO_OBRIGATORIO;
  if (Object.keys(campos).length) return NextResponse.json({ erro: Object.values(campos)[0], campos }, { status: 400 });
  const v = await validarArquivoUpload(arquivo as File, { tamanhoMax: TAMANHO_MAX_DOCUMENTO, mensagemTipo: MSG_TIPO_DOCUMENTO_ARQUIVO });
  if (!v.ok) return NextResponse.json({ erro: v.erro, campos: { arquivo: v.erro } }, { status: 400 });
  const { id } = await params;
  return tratar(async () => NextResponse.json(await anexarTermoAssinado(guard.session.user!.empresaId, id,
    { nome: nome.slice(0, 120), ...(garantia?.success ? { garantiaMeses: garantia.data.garantiaMeses } : {}) }, v.arquivo, quemDa(guard.session))));
}

/** DELETE (CE-09): remove o termo anexado por engano; o termo volta a pendente. Pede Projetos › Editar */
export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const semModulo = await exigirModuloNaApi(guard.session.user!.empresaId, "projetos");
  if (semModulo) return semModulo;
  const { id } = await params;
  return tratar(async () => NextResponse.json(await removerTermoAnexado(guard.session.user!.empresaId, id, quemDa(guard.session))));
}
