/**
 * RT e ART nos RELATÓRIOS DA OS — a regra única (relatório geral, por atividade, da OS e o PDF da atividade).
 *
 * A OS gerada pelo cronograma do PMOC não tem contrato: antes, o relatório dela saía com a assinatura
 * "Responsável técnico" em branco e sem ART. Agora a OS que veio de um plano mostra o RT e a ART DO PLANO
 * (é a ART que cobre aquela manutenção); a OS de contrato continua com o RT e a ART do contrato.
 *
 * E o título: o relatório geral só se chama "PMOC" quando a OS veio de um plano PMOC. As outras são
 * "Relatório de manutenção" (antes, TODO relatório geral saía como PMOC, até na empresa sem PMOC).
 */

/** O plano de que a OS veio (pela execução do cronograma) */
export type PmocDaOs = { nome: string; rtNome: string | null; rtCrea: string | null; artNumero: string | null };
type ContratoRt = { artNumero?: string | null; responsavelTecnico?: { nome: string; crea?: string | null } | null };

export type RtRelatorio = {
  nome: string | null;
  /** Registro como deve ser lido: "CREA SP-123" (o prefixo não se repete quando a pessoa já o digitou) */
  registro: string | null;
  art: string | null;
  origem: "PMOC" | "CONTRATO";
};

/** Para o include do Prisma na OS: a 1ª execução de PMOC dá o plano */
export const SELECT_PMOC_DA_OS = {
  pmocExecucoes: {
    take: 1,
    orderBy: { criadoEm: "asc" as const },
    select: { pmoc: { select: { nome: true, rtNome: true, rtCrea: true, artNumero: true } } },
  },
};

export function pmocDaOs(os: { pmocExecucoes?: { pmoc: PmocDaOs }[] | null }): PmocDaOs | null {
  return os.pmocExecucoes?.[0]?.pmoc ?? null;
}

const limpo = (v: string | null | undefined) => (v ?? "").trim() || null;

/** "SP-506" → "CREA SP-506"; "CREA-GO 123", "CFT 123" e "CRT-04 123" ficam como estão */
export function registroRt(crea: string | null | undefined): string | null {
  const c = limpo(crea);
  if (!c) return null;
  return /^(CREA|CFT|CRT)\b/i.test(c) ? c : `CREA ${c}`;
}

/** O RT e a ART que o relatório da OS mostra; null quando não há nenhum dos dois */
export function rtDoRelatorio(os: { contrato?: ContratoRt | null; pmoc?: PmocDaOs | null }): RtRelatorio | null {
  const p = os.pmoc;
  if (p && (limpo(p.rtNome) || limpo(p.artNumero))) {
    return { nome: limpo(p.rtNome), registro: registroRt(p.rtCrea), art: limpo(p.artNumero), origem: "PMOC" };
  }
  const c = os.contrato;
  if (c && (c.responsavelTecnico || limpo(c.artNumero))) {
    return { nome: limpo(c.responsavelTecnico?.nome), registro: registroRt(c.responsavelTecnico?.crea), art: limpo(c.artNumero), origem: "CONTRATO" };
  }
  return null;
}

/** O tipo do relatório GERAL da OS */
export function tipoRelatorioGeral(veioDePmoc: boolean): "PMOC" | "MANUTENCAO" {
  return veioDePmoc ? "PMOC" : "MANUTENCAO";
}
