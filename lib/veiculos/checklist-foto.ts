/**
 * A foto do checklist de veículo, conferida pelo conteúdo antes de gravar (o que a tela e o aparelho declaram não vale).
 * Escritório: arquivo que não é foto devolve a mensagem. App: o checklist entra e o item fica "Sem foto", porque recusar
 * o envio inteiro faria o aparelho descartar as respostas feitas sem sinal.
 */
import { validarFoto } from "@/lib/anexos-server";

/** `atual`: a foto já gravada, que volta igual na edição e não é conferida de novo (foto antiga não trava a correção) */
export function fotoDoEscritorio(foto: string | null | undefined, atual?: string | null): { ok: true; foto: string | null } | { ok: false; erro: string } {
  if (!foto) return { ok: true, foto: null };
  if (foto === atual) return { ok: true, foto };
  const r = validarFoto(foto);
  return r.ok ? { ok: true, foto: r.arquivo.conteudo } : r;
}

export function fotoDoApp(foto: string | null | undefined): string | null {
  if (!foto) return null;
  const r = validarFoto(foto);
  return r.ok ? r.arquivo.conteudo : null;
}
