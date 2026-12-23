/**
 * EDITOR DA NOTA (Frente F, item 3b): o rascunho da emissão da NFS-e, sem banco (a tela e o servidor usam).
 * O rascunho guarda a descrição de cada nota pela chave do grupo e os e-mails que vão receber a nota. Só guarda: nada vai
 * à prefeitura até o "Emitir".
 */

/** Teto de cada descrição guardada (o mesmo do POST da emissão); a tela avisa antes, pelo MAX_DISCRIMINACAO */
export const MAX_TEXTO_RASCUNHO = 4000;
/** Mais grupos do que isso numa medição não existe na prática: o rascunho recusa */
export const MAX_GRUPOS_RASCUNHO = 50;

export interface Rascunho {
  discriminacoes: Record<string, string>;
  /** Os e-mails que vão receber a nota; vazio = os sugeridos do cliente */
  emails: string[];
  atualizadoEm: string;
  /** Quem salvou por último (nome); vazio quando a pessoa saiu da empresa */
  por: string | null;
}

/** Só as descrições em texto, das chaves que a medição tem hoje; tira o que é igual ao texto sugerido */
export function limparDiscriminacoes(
  valor: unknown, grupos: { chave: string; discriminacao: string }[],
): Record<string, string> {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return {};
  const v = valor as Record<string, unknown>;
  const saida: Record<string, string> = {};
  for (const g of grupos) {
    const t = v[g.chave];
    if (typeof t !== "string") continue;
    const texto = t.slice(0, MAX_TEXTO_RASCUNHO);
    if (texto !== g.discriminacao) saida[g.chave] = texto;
  }
  return saida;
}

/** "Rascunho salvo em 22/12 às 14:50 por Marina" */
export function fraseRascunho(r: Pick<Rascunho, "atualizadoEm" | "por">, agora = new Date()): string {
  const d = new Date(r.atualizadoEm);
  const doisDigitos = (n: number) => String(n).padStart(2, "0");
  const dia = `${doisDigitos(d.getDate())}/${doisDigitos(d.getMonth() + 1)}${d.getFullYear() !== agora.getFullYear() ? `/${d.getFullYear()}` : ""}`;
  return `Rascunho salvo em ${dia} às ${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}${r.por ? ` por ${r.por.split(" ")[0]}` : ""}`;
}
