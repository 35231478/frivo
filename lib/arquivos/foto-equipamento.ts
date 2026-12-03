/**
 * FOTO DO EQUIPAMENTO — o LEITOR (servidor). Um lugar só para ler uma foto de `equipamentos.fotos` nos DOIS formatos
 * (lib/arquivos/foto-equipamento-ref): a data URL antiga, no banco, e a referência nova `arquivo:<chave>`, fora dele.
 *
 * Quem usa: as rotas que servem a foto (escritório, portal) e quem precisa da imagem em si (PDF, IA…). Toda rota
 * confere a permissão ANTES e passa a empresa da sessão; o leitor ainda confere que a chave é dessa empresa (chave de
 * outra empresa nunca é lida) e que os bytes são de uma imagem (um HTML/SVG gravado no passado nunca é servido).
 *
 *   const foto = escolherFoto(equipamento.fotos, { f: url.searchParams.get("f"), i: url.searchParams.get("i") });
 *   return respostaFotoEquipamento(empresaId, foto);
 */
import { NextResponse } from "next/server";
import { identificarTipo, TIPOS_IMAGEM } from "@/lib/anexos";
import { decodificarDataUrl } from "@/lib/anexos-server";
import { armazenamento } from "@/lib/arquivos/armazenamento";
import { chaveDaEmpresa, dataUrlDe } from "@/lib/arquivos/chave";
import { chaveDaFoto, formatoDaFoto, idDaFotoArquivo } from "@/lib/arquivos/foto-equipamento-ref";

export type LeituraFoto =
  | { ok: true; bytes: Uint8Array; tipo: string }
  /** sem-foto: vazio, formato desconhecido, não é imagem ou chave de outra empresa (→ 404); indisponivel: o
   *  armazenamento está desligado ou falhou agora (→ 503; a foto continua lá) */
  | { ok: false; motivo: "sem-foto" | "indisponivel" };

const ehImagem = (tipo: string | null): tipo is string => !!tipo && (TIPOS_IMAGEM as readonly string[]).includes(tipo);

/** Lê uma foto do equipamento, nos dois formatos, só se for desta empresa e só se for imagem de verdade */
export async function lerFotoEquipamento(empresaId: string, valor: string | null | undefined): Promise<LeituraFoto> {
  const formato = formatoDaFoto(valor);
  if (formato === "data-url") {
    const bytes = decodificarDataUrl(valor!);
    const tipo = bytes ? identificarTipo(bytes) : null;
    return bytes && ehImagem(tipo) ? { ok: true, bytes, tipo } : { ok: false, motivo: "sem-foto" };
  }
  if (formato !== "arquivo") return { ok: false, motivo: "sem-foto" };
  const chave = chaveDaFoto(valor)!;
  if (!chaveDaEmpresa(chave, empresaId)) return { ok: false, motivo: "sem-foto" };
  const a = await armazenamento();
  if (!a) return { ok: false, motivo: "indisponivel" };
  let bytes: Uint8Array | null;
  try { bytes = await a.ler(chave); } catch { return { ok: false, motivo: "indisponivel" }; }
  if (!bytes) return { ok: false, motivo: "sem-foto" };
  const tipo = identificarTipo(bytes);
  return ehImagem(tipo) ? { ok: true, bytes, tipo } : { ok: false, motivo: "sem-foto" };
}

/** A foto como data URL (PDF, documento, IA…): nos dois formatos. null = sem foto ou indisponível agora */
export async function fotoEquipamentoComoDataUrl(empresaId: string, valor: string | null | undefined): Promise<string | null> {
  const r = await lerFotoEquipamento(empresaId, valor);
  return r.ok ? dataUrlDe(r.tipo, r.bytes) : null;
}

/**
 * Qual foto da lista a rota serve:
 *  - `f` (o id da foto "arquivo:", que vai no endereço montado por `srcDaFoto`): a foto com esse id, onde estiver na
 *    lista — reordenar ou tirar outra foto não troca a imagem; id que não está mais na lista = sem foto;
 *  - senão `i` (posição, 0 = a capa, de 0 a 4), como a rota sempre aceitou.
 */
export function escolherFoto(fotos: readonly string[] | null | undefined, q: { f?: string | null; i?: string | number | null }): string | null {
  const lista = fotos ?? [];
  if (q.f) return /^[0-9a-f]{32}$/.test(q.f) ? lista.find((v) => idDaFotoArquivo(v) === q.f) ?? null : null;
  const i = Math.max(0, Math.min(4, Number(q.i ?? 0) || 0));
  return lista[i] ?? null;
}

/** As fotos "arquivo:" não mudam nunca (cada uma tem chave nova): o navegador guarda por bastante tempo */
const CACHE_FOTO_ARQUIVO = "private, max-age=2592000, immutable";
const CACHE_FOTO_BANCO = "private, max-age=86400";

/**
 * A resposta da rota que JÁ conferiu a permissão: a imagem com o tipo decidido pelos bytes, `nosniff` e CSP sandbox
 * (os mesmos cabeçalhos de sempre). Sem foto → 404; armazenamento fora do ar → 503 (tente de novo).
 */
export async function respostaFotoEquipamento(empresaId: string, valor: string | null | undefined): Promise<Response> {
  const r = await lerFotoEquipamento(empresaId, valor);
  if (!r.ok) {
    return r.motivo === "indisponivel"
      ? NextResponse.json({ erro: "Foto indisponível no momento. Tente de novo em instantes." }, { status: 503, headers: { "Cache-Control": "no-store" } })
      : NextResponse.json({ erro: "Sem foto" }, { status: 404 });
  }
  return new Response(Buffer.from(r.bytes), {
    headers: {
      "Content-Type": r.tipo,
      "Content-Length": String(r.bytes.length),
      "Content-Disposition": "inline",
      "Cache-Control": formatoDaFoto(valor) === "arquivo" ? CACHE_FOTO_ARQUIVO : CACHE_FOTO_BANCO,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
