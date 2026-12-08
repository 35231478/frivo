/**
 * Documentos da empresa — o que as rotas têm em comum: erro de regra vira resposta com a mensagem (e os campos); o
 * formulário (multipart) vira os dados + o arquivo validado pelos BYTES (PDF, JPG ou PNG).
 */
import { NextResponse } from "next/server";
import { validarArquivoUpload, type ArquivoValidado } from "@/lib/anexos-server";
import { MSG_TIPO_ARQUIVO_DOCUMENTO, TAMANHO_MAX_ARQUIVO_DOCUMENTO, TIPOS_ARQUIVO_DOCUMENTO } from "@/lib/documentos-empresa/regras";
import { ErroDocumento } from "@/lib/documentos-empresa/servidor";

const SEM_CACHE = { "Cache-Control": "private, no-store" };

export async function responderDocumento<T>(fazer: () => Promise<T>, status = 200): Promise<NextResponse> {
  try { return NextResponse.json(await fazer(), { status, headers: SEM_CACHE }); }
  catch (e) {
    if (e instanceof ErroDocumento) return NextResponse.json({ erro: e.message, ...(e.campos ? { campos: e.campos } : {}) }, { status: e.status, headers: SEM_CACHE });
    throw e;
  }
}

/** Os campos de texto do formulário (multipart) como objeto */
export function textosDoForm(form: FormData): Record<string, string> {
  const o: Record<string, string> = {};
  form.forEach((v, k) => { if (typeof v === "string") o[k] = v; });
  return o;
}

/** O arquivo do campo (opcional): null sem arquivo; erro de tipo/tamanho vira ErroDocumento */
export async function arquivoDoForm(form: FormData, campo = "arquivo"): Promise<ArquivoValidado | null> {
  const f = form.get(campo);
  if (!(f instanceof File) || !f.size) return null;
  const v = await validarArquivoUpload(f, { tipos: TIPOS_ARQUIVO_DOCUMENTO, tamanhoMax: TAMANHO_MAX_ARQUIVO_DOCUMENTO, mensagemTipo: MSG_TIPO_ARQUIVO_DOCUMENTO });
  if (!v.ok) throw new ErroDocumento(v.erro, 400, { [campo]: v.erro });
  return v.arquivo;
}
