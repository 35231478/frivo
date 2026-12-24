/**
 * NF-e de produto (PR2): série e numeração da NF-e — a parte PURA. Sem Prisma: usada pelo registro de cadastros
 * (lib/cadastros/registro.ts), pelas regras do servidor e, no PR3, pela emissão.
 *
 * A numeração da NF-e é por empresa, por AMBIENTE e por série (o número de teste nunca gasta o de produção). Nesta
 * fase só a homologação (o sandbox da PlugNotas) está liberada: qualquer outro ambiente é recusado no servidor.
 */

export const AMBIENTES_NFE = ["HOMOLOGACAO", "PRODUCAO"] as const;
export type AmbienteNfe = (typeof AMBIENTES_NFE)[number];

/** O único ambiente em que a NF-e pode ser emitida agora. Produção só depois da homologação aprovada. */
export const AMBIENTE_NFE_LIBERADO: AmbienteNfe = "HOMOLOGACAO";

export const ROTULO_AMBIENTE_NFE: Record<AmbienteNfe, string> = {
  HOMOLOGACAO: "Homologação (teste)",
  PRODUCAO: "Produção",
};

export const MOTIVO_PRODUCAO_BLOQUEADA = "A NF-e de produto ainda está em teste: só a homologação está liberada.";

/** O ambiente pode emitir (e ter série)? Só a homologação, por enquanto. */
export function ambienteNfeLiberado(ambiente: string | null | undefined): ambiente is "HOMOLOGACAO" {
  return ambiente === AMBIENTE_NFE_LIBERADO;
}

/** Série: 0 a 889. De 890 a 999 a SEFAZ reserva (nota avulsa e contingência). */
export const SERIE_MINIMA = 0;
export const SERIE_MAXIMA = 889;
export const MENSAGEM_SERIE = "A série vai de 0 a 889. De 890 a 999 a SEFAZ reserva.";

/** Número da NF-e: 1 a 999.999.999 (9 dígitos no XML). */
export const NUMERO_NFE_MAXIMO = 999_999_999;
export const MENSAGEM_NUMERO = "O próximo número vai de 1 a 999.999.999.";

/** A série que cada empresa recebe na primeira vez que abre a tela. */
export const SERIE_PADRAO = { nome: "Série 1", serie: 1, proximoNumero: 1, padrao: true, ambiente: AMBIENTE_NFE_LIBERADO } as const;

/** Número como aparece para as pessoas: 000.001.234 (o DANFE mostra assim). */
export function formatarNumeroNfe(n: number): string {
  return String(Math.trunc(n)).padStart(9, "0").replace(/(\d{3})(\d{3})(\d{3})/, "$1.$2.$3");
}

/** Série com 3 dígitos, como no DANFE: 001. */
export const formatarSerieNfe = (s: number) => String(Math.trunc(s)).padStart(3, "0");

/** O que a série permite: uma série inativa ou de ambiente bloqueado não numera nota. */
export function serieNumera(s: { ativo: boolean; ambiente: string }): { ok: true } | { ok: false; motivo: string } {
  if (!ambienteNfeLiberado(s.ambiente)) return { ok: false, motivo: MOTIVO_PRODUCAO_BLOQUEADA };
  if (!s.ativo) return { ok: false, motivo: "Esta série está inativa. Ative ou escolha outra." };
  return { ok: true };
}

/** A série que a emissão usa: a escolhida (se ativa) ou a padrão ativa do ambiente liberado. */
export function serieDaEmissao<S extends { id: string; ativo: boolean; ambiente: string; padrao: boolean }>(
  series: S[], escolhidaId?: string | null,
): { ok: true; serie: S } | { ok: false; motivo: string } {
  if (escolhidaId) {
    const s = series.find((x) => x.id === escolhidaId);
    if (!s) return { ok: false, motivo: "Série não encontrada. Atualize a página." };
    const r = serieNumera(s);
    return r.ok ? { ok: true, serie: s } : r;
  }
  const s = series.find((x) => x.padrao && x.ativo && ambienteNfeLiberado(x.ambiente));
  return s ? { ok: true, serie: s } : { ok: false, motivo: "Nenhuma série padrão ativa. Marque uma em Série e numeração." };
}
