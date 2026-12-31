/**
 * ARTs — o que as rotas têm em comum: erro de regra vira resposta com a mensagem (e os campos); o formulário
 * (multipart) vira os dados + o arquivo validado pelos BYTES (PDF, JPG ou PNG).
 */
import { NextResponse, type NextRequest } from "next/server";
import { validarArquivoUpload, type ArquivoValidado } from "@/lib/anexos-server";
import { conferirBloqueio, ipDaRequisicao, registrarTentativa } from "@/lib/acesso/limite";
import { MSG_TIPO_ARQUIVO_ART, TAMANHO_MAX_ARQUIVO_ART, TIPOS_ARQUIVO_ART } from "@/lib/arts/art";
import { ErroArt } from "@/lib/arts/art-server";

const SEM_CACHE = { "Cache-Control": "private, no-store" };

export async function responderArt<T>(fazer: () => Promise<T>, status = 200): Promise<NextResponse> {
  try { return NextResponse.json(await fazer(), { status, headers: SEM_CACHE }); }
  catch (e) {
    if (e instanceof ErroArt) return NextResponse.json({ erro: e.message, ...(e.campos ? { campos: e.campos } : {}), ...(e.artAtual ? { artAtual: e.artAtual } : {}) }, { status: e.status, headers: SEM_CACHE });
    throw e;
  }
}

/** Os campos de texto do formulário (multipart) como objeto */
export function textosDoForm(form: FormData): Record<string, string> {
  const o: Record<string, string> = {};
  form.forEach((v, k) => { if (typeof v === "string") o[k] = v; });
  return o;
}

/** A ART de onde o contrato sai, quando a pessoa escolheu Mover */
export const moverDeDoForm = (form: FormData): string | null => { const v = form.get("moverDe"); return typeof v === "string" && v.trim() ? v.trim() : null; };

/** O arquivo do campo (opcional): null sem arquivo; erro de tipo/tamanho vira ErroArt */
export async function arquivoDoForm(form: FormData, campo = "arquivo"): Promise<ArquivoValidado | null> {
  const f = form.get(campo);
  if (!(f instanceof File) || !f.size) return null;
  const v = await validarArquivoUpload(f, { tipos: TIPOS_ARQUIVO_ART, tamanhoMax: TAMANHO_MAX_ARQUIVO_ART, mensagemTipo: MSG_TIPO_ARQUIVO_ART });
  if (!v.ok) throw new ErroArt(v.erro, 400, { [campo]: v.erro });
  return v.arquivo;
}

/** Token que não serve: 404 (não existe) e 410 (venceu/usado). Só estes contam no limite por IP. */
export async function responderPublicoArt<T>(req: NextRequest, fazer: () => Promise<T>, status = 200): Promise<NextResponse> {
  const alvos = { ip: ipDaRequisicao(req.headers) };
  const bloqueio = await conferirBloqueio("ART_PUBLICA", alvos);
  if (bloqueio.bloqueado) return NextResponse.json({ erro: `Muitas tentativas. Tente de novo em ${bloqueio.minutos} min.` }, { status: 429, headers: SEM_CACHE });
  try { return NextResponse.json(await fazer(), { status, headers: SEM_CACHE }); }
  catch (e) {
    if (e instanceof ErroArt) {
      if (e.status === 404 || e.status === 410) await registrarTentativa("ART_PUBLICA", alvos);
      return NextResponse.json({ erro: e.message, ...(e.campos ? { campos: e.campos } : {}) }, { status: e.status, headers: SEM_CACHE });
    }
    throw e;
  }
}
