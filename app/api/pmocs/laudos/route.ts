import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { validarArquivoUpload } from "@/lib/anexos-server";
import { errosDoLaudo, laudoSchema, PARAMETROS_RE9, MSG_ARQUIVO_OBRIGATORIO, MSG_LOCAL_NAO_ENCONTRADO, MSG_TIPO_ARQUIVO, TAMANHO_MAX_ARQUIVO_LAUDO, TIPOS_ARQUIVO_LAUDO } from "@/lib/pmoc-laudos";
import { laudosDoLocal, localDaEmpresa, registrarLaudo } from "@/lib/pmoc-laudos-server";

const SEM_CACHE = { "Cache-Control": "private, no-store" };

/**
 * GET /api/pmocs/laudos?unidade=<id> — PMOC PR C (C3): os laudos da qualidade do ar de um local, com a situação de cada
 * um (vigente, vencendo, vencido) e o atual marcado. Pede PMOC › Visualizar; o local tem de ser desta empresa.
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("pmoc", "visualizar");
  if (guard.erro) return guard.resposta;
  const unidadeId = req.nextUrl.searchParams.get("unidade") ?? "";
  const r = unidadeId ? await laudosDoLocal(guard.session.user!.empresaId, unidadeId) : null;
  if (!r) return NextResponse.json({ erro: MSG_LOCAL_NAO_ENCONTRADO }, { status: 404 });
  return NextResponse.json(r, { headers: SEM_CACHE });
}

/** POST (multipart) — registra o laudo do local: os campos e o arquivo (PDF, JPG ou PNG). Pede PMOC › Criar. */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("pmoc", "criar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const unidadeId = String(form.get("unidadeId") ?? "");
  if (!unidadeId || !(await localDaEmpresa(empresaId, unidadeId))) return NextResponse.json({ erro: MSG_LOCAL_NAO_ENCONTRADO }, { status: 404 });
  const texto = (k: string) => (typeof form.get(k) === "string" ? String(form.get(k)) : undefined);
  const parsed = laudoSchema().safeParse({ dataColeta: texto("dataColeta"), laboratorio: texto("laboratorio"), validade: texto("validade"), resultado: texto("resultado"), observacao: texto("observacao"),
    // D-25: os valores medidos vêm como "parametro_<chave>" (vazio = não informado)
    parametros: Object.fromEntries(PARAMETROS_RE9.map((p) => [p.chave, texto(`parametro_${p.chave}`)])) });
  const arquivo = form.get("arquivo");
  if (!parsed.success) {
    const e = errosDoLaudo(parsed.error.issues);
    if (!(arquivo instanceof File)) e.campos.arquivo = MSG_ARQUIVO_OBRIGATORIO;
    return NextResponse.json(e, { status: 400 });
  }
  if (!(arquivo instanceof File) || !arquivo.size) return NextResponse.json({ erro: MSG_ARQUIVO_OBRIGATORIO, campos: { arquivo: MSG_ARQUIVO_OBRIGATORIO } }, { status: 400 });
  // O tipo é decidido pelo conteúdo (não pelo que o navegador declara)
  const v = await validarArquivoUpload(arquivo, { tipos: TIPOS_ARQUIVO_LAUDO, tamanhoMax: TAMANHO_MAX_ARQUIVO_LAUDO, mensagemTipo: MSG_TIPO_ARQUIVO });
  if (!v.ok) return NextResponse.json({ erro: v.erro, campos: { arquivo: v.erro } }, { status: 400 });
  const laudo = await registrarLaudo({ empresaId, usuarioId: guard.session.user!.id, usuarioNome: guard.session.user!.name ?? "Usuário", unidadeId, dados: parsed.data, arquivo: v.arquivo });
  return NextResponse.json({ id: laudo.id }, { status: 201 });
}
