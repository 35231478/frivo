/**
 * A coluna Localização da lista de colaboradores (como a Geolocalização do Field): o celular do colaborador de campo
 * está mandando a posição? Regra pura; a posição em si só aparece no Mapa.
 */
export type SituacaoLocalizacao = { estado: "ATIVA" | "INATIVA" | "DESLIGADA"; ultima: string | null };

/** Sem leitura nova há mais do que isto, a localização está inativa (a folga da noite e do intervalo cabe aqui) */
export const HORAS_LOCALIZACAO_ATIVA = 24;

/** `null` = não se aplica (não é de campo ou está inativo) */
export function situacaoDaLocalizacao(p: { campo: boolean; ativo: boolean; rastreio: boolean; ultima: Date | null }, agora: Date = new Date()): SituacaoLocalizacao | null {
  if (!p.campo || !p.ativo) return null;
  if (!p.rastreio) return { estado: "DESLIGADA", ultima: null };
  const ativa = !!p.ultima && agora.getTime() - p.ultima.getTime() <= HORAS_LOCALIZACAO_ATIVA * 3_600_000;
  return { estado: ativa ? "ATIVA" : "INATIVA", ultima: p.ultima?.toISOString() ?? null };
}
export const ROTULO_LOCALIZACAO: Record<SituacaoLocalizacao["estado"], string> = { ATIVA: "Ativa", INATIVA: "Inativa", DESLIGADA: "Desligada" };

export function detalheDaLocalizacao(s: SituacaoLocalizacao, dataHora: (iso: string) => string): string {
  if (s.estado === "DESLIGADA") return "O acompanhamento no mapa está desligado na empresa";
  return s.ultima ? `Última posição em ${dataHora(s.ultima)}` : "O celular nunca enviou a posição";
}
