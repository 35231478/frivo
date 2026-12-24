import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { documentoSchema, errosDoZod } from "@/lib/documentos-empresa/regras";
import { criarDocumento, listarDocumentos, pessoasDaEmpresa } from "@/lib/documentos-empresa/servidor";
import { arquivoDoForm, responderDocumento, textosDoForm } from "@/lib/documentos-empresa/rotas";

/**
 * GET /api/documentos-empresa — Licitações, fase 1: os documentos atuais da empresa, a configuração (dias do aviso e
 * sites de emissão) e as pessoas que podem ser responsáveis. `?anteriores=1` traz também os já renovados.
 * Pede Documentos da empresa › Visualizar (e o módulo ligado).
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("documentosEmpresa", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  return responderDocumento(async () => {
    const [lista, pessoas] = await Promise.all([
      listarDocumentos(empresaId, { anteriores: req.nextUrl.searchParams.get("anteriores") === "1" }),
      pessoasDaEmpresa(empresaId),
    ]);
    return { ...lista, pessoas };
  });
}

/** POST (multipart) — cadastra o documento (e, opcional, o arquivo). Com `renovaId`, renova o anterior. Pede Criar. */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("documentosEmpresa", "criar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const parsed = documentoSchema.safeParse(textosDoForm(form));
  if (!parsed.success) return NextResponse.json(errosDoZod(parsed.error.issues), { status: 400 });
  return responderDocumento(async () => criarDocumento(u.empresaId, u.id, parsed.data, await arquivoDoForm(form)), 201);
}
