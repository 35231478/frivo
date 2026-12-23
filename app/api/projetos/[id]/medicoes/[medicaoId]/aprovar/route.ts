import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { validarArquivoUpload } from "@/lib/anexos-server";
import { MSG_ARQUIVO_OBRIGATORIO, MSG_TIPO_DOCUMENTO_ARQUIVO, TAMANHO_MAX_DOCUMENTO } from "@/lib/projetos/regras";
import { aprovacaoEscritorioSchema } from "@/lib/projetos/medicao";
import { camposDoZod } from "@/lib/forms/erros";
import { aprovarNoEscritorio } from "@/lib/projetos/medicao-aprovacao-server";
import { tratarMedicao } from "@/lib/projetos/rotas-medicao";
import { quemDa } from "@/lib/projetos/rotas";

type Params = { params: Promise<{ id: string; medicaoId: string }> };

/** POST (multipart: nome, arquivo) — marca como aprovada com o documento do cliente (vira documento da obra). Projetos › Medições. */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "medicoes");
  if (guard.erro) return guard.resposta;
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const parsed = aprovacaoEscritorioSchema.safeParse({ nome: typeof form.get("nome") === "string" ? String(form.get("nome")) : undefined });
  const arquivo = form.get("arquivo");
  const semArquivo = !(arquivo instanceof File) || !arquivo.size;
  const campos: Record<string, string> = parsed.success ? {} : camposDoZod(parsed.error.issues);
  if (semArquivo) campos.arquivo = MSG_ARQUIVO_OBRIGATORIO;
  if (Object.keys(campos).length) return NextResponse.json({ erro: Object.values(campos)[0], campos }, { status: 400 });
  const v = await validarArquivoUpload(arquivo as File, { tamanhoMax: TAMANHO_MAX_DOCUMENTO, mensagemTipo: MSG_TIPO_DOCUMENTO_ARQUIVO });
  if (!v.ok) return NextResponse.json({ erro: v.erro, campos: { arquivo: v.erro } }, { status: 400 });
  const { id, medicaoId } = await params;
  return tratarMedicao(async () => NextResponse.json(await aprovarNoEscritorio(guard.session.user!.empresaId, id, medicaoId, { nome: parsed.data!.nome }, v.arquivo, quemDa(guard.session))));
}
