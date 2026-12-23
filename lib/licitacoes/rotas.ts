/**
 * Licitações — o que as rotas têm em comum: erro de regra vira resposta com a mensagem (e os campos); o formulário
 * (multipart) vira os dados + o PDF do edital validado pelos BYTES.
 */
import { NextResponse } from "next/server";
import { validarArquivoUpload, type ArquivoValidado } from "@/lib/anexos-server";
import { MSG_TIPO_ARQUIVO_EDITAL, TAMANHO_MAX_ARQUIVO_EDITAL, TIPOS_ARQUIVO_EDITAL } from "@/lib/licitacoes/regras";
import { ErroLicitacao } from "@/lib/licitacoes/servidor";
import { pode, type Permissoes } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";

const SEM_CACHE = { "Cache-Control": "private, no-store" };

export async function responderLicitacao<T>(fazer: () => Promise<T>, status = 200): Promise<NextResponse> {
  try { return NextResponse.json(await fazer(), { status, headers: SEM_CACHE }); }
  catch (e) {
    if (e instanceof ErroLicitacao) return NextResponse.json({ erro: e.message, ...(e.campos ? { campos: e.campos } : {}) }, { status: e.status, headers: SEM_CACHE });
    throw e;
  }
}

/** Os campos de texto do formulário (multipart) como objeto */
export function textosDoForm(form: FormData): Record<string, string> {
  const o: Record<string, string> = {};
  form.forEach((v, k) => { if (typeof v === "string") o[k] = v; });
  return o;
}

/** O PDF do campo (opcional): null sem arquivo; erro de tipo/tamanho vira ErroLicitacao */
export async function editalDoForm(form: FormData, campo = "arquivo"): Promise<ArquivoValidado | null> {
  const f = form.get(campo);
  if (!(f instanceof File) || !f.size) return null;
  const v = await validarArquivoUpload(f, { tipos: TIPOS_ARQUIVO_EDITAL, tamanhoMax: TAMANHO_MAX_ARQUIVO_EDITAL, mensagemTipo: MSG_TIPO_ARQUIVO_EDITAL });
  if (!v.ok) throw new ErroLicitacao(v.erro, 400, { [campo]: v.erro });
  return v.arquivo;
}

/** Os documentos da empresa entram nas datas só com o módulo ligado e a permissão de vê-los (a ponte entre os dois) */
export async function veDocumentos(u: { empresaId: string; permissoes: unknown; role?: string | null }): Promise<boolean> {
  return pode(u.permissoes as Permissoes, "documentosEmpresa", "visualizar", u.role ?? undefined) && temModulo(u.empresaId, "documentosEmpresa");
}

/** O contrato da licitação ganha aparece e se vincula só com o módulo Contratos ligado e a permissão de ver contratos */
/** Vê as obras: Obras › Visualizar e o módulo ligado */
export async function veObras(u: { empresaId: string; permissoes: unknown; role?: string | null }): Promise<boolean> {
  return pode(u.permissoes as Permissoes, "projetos", "visualizar", u.role ?? undefined) && temModulo(u.empresaId, "projetos");
}

export async function veContratos(u: { empresaId: string; permissoes: unknown; role?: string | null }): Promise<boolean> {
  return pode(u.permissoes as Permissoes, "contratos", "visualizar", u.role ?? undefined) && temModulo(u.empresaId, "contratos");
}
