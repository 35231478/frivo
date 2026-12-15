/**
 * PMOC — o plano ligado a um contrato herda o RESPONSÁVEL TÉCNICO e a ART do contrato (regra pura: tela e servidor).
 * Vale no "Novo plano de manutenção" da aba do contrato, ao trocar o contrato no plano e no POST do plano. O que o
 * contrato não tem fica como estava (não apaga o que a pessoa já preencheu); o que ele tem entra e continua editável.
 */
export interface RtEArt {
  responsavelTecnicoId: string | null; rtNome: string | null; rtCrea: string | null; artId: string | null; artNumero: string | null;
}

/** Os campos do formulário do plano (texto vazio = sem) */
export interface CamposRtEArt { responsavelTecnicoId: string; rtNome: string; rtCrea: string; artId: string; artNumero: string }

/**
 * Os campos do plano com o RT e a ART do contrato por cima. `herdou` diz o que veio ("RT", "ART"), para o aviso.
 * RT: vale quando o contrato tem o nome dele (o registro vem junto; sem registro no cadastro, fica o que estava).
 * ART: vale quando o contrato tem a do cadastro ou ao menos o número.
 */
export function comRtEArtDoContrato<T extends CamposRtEArt>(f: T, c: RtEArt): { campos: T; herdou: ("RT" | "ART")[] } {
  const herdou: ("RT" | "ART")[] = [];
  let campos = f;
  if (c.rtNome?.trim()) {
    campos = { ...campos, responsavelTecnicoId: c.responsavelTecnicoId ?? "", rtNome: c.rtNome, rtCrea: c.rtCrea?.trim() ? c.rtCrea : campos.rtCrea };
    herdou.push("RT");
  }
  if (c.artId || c.artNumero?.trim()) {
    campos = { ...campos, artId: c.artId ?? "", artNumero: c.artNumero ?? "" };
    herdou.push("ART");
  }
  return { campos, herdou };
}

/** "O RT e a ART vieram do contrato CT-1. Dá para trocar." (vazio quando nada veio) */
export function avisoDaHeranca(herdou: ("RT" | "ART")[], contrato?: string | null): string {
  if (!herdou.length) return "";
  const o = herdou.length === 2 ? "O RT e a ART vieram" : herdou[0] === "RT" ? "O RT veio" : "A ART veio";
  return `${o} do contrato${contrato ? ` ${contrato}` : ""}. Dá para trocar.`;
}
