/**
 * VO-41 (varredura de 22/12): duas pessoas no mesmo equipamento. A tela de edição manda o cadastro inteiro (local,
 * garantia, fotos); quem salvava por último com a tela já aberta desfazia a troca de local (ou a foto) da outra, sem
 * aviso. A tela manda a versão que abriu (`atualizadoEm`) e a rota recusa a que ficou para trás.
 */
export const MSG_EQUIPAMENTO_ALTERADO = "Este equipamento foi alterado por outra pessoa depois que esta tela abriu. Recarregue a página e refaça a mudança.";

/** A versão que a tela abriu ficou para trás? Sem versão (outra tela, integração), não confere. */
export function versaoVencida(versao: unknown, atualizadoEm: Date): boolean {
  if (typeof versao !== "string" || !versao) return false;
  const t = Date.parse(versao);
  if (Number.isNaN(t)) return false;
  return t !== atualizadoEm.getTime();
}

/** A versão que a tela guarda ao abrir (Date do servidor ou texto ISO) */
export function versaoDe(atualizadoEm: unknown): string | undefined {
  if (!atualizadoEm) return undefined;
  const d = atualizadoEm instanceof Date ? atualizadoEm : new Date(String(atualizadoEm));
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}
