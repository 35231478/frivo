/**
 * T1 (3) — a LOCALIZAÇÃO no topo do app, regra pura. Com o rastreamento ligado, o topo mostra só um ÍCONE (o detalhe
 * fica em Perfil › Localização); a FAIXA de aviso só volta quando há problema: permissão negada ou o aparelho sem
 * posição (GPS desligado). Rastreamento desligado: nada aparece (nada é lido).
 */
import type { EstadoRastreio } from "@/lib/tecnico/offline/rastreio";

export type FaixaLocalizacao = "bloqueada" | "sem-gps";

/** Os rótulos da faixa (uma linha: rótulo curto e o botão — docs/padrao-visual-app-tecnico.md, regra 7) */
export const ROTULO_FAIXA_LOCALIZACAO: Record<FaixaLocalizacao, string> = {
  bloqueada: "Localização bloqueada",
  "sem-gps": "GPS sem posição",
};
/** O nome do ícone do topo (leitor de tela e toque longo) */
export const ROTULO_ICONE_LOCALIZACAO = "Localização compartilhada com a empresa";
export const ROTULO_ICONE_LOCALIZACAO_BLOQUEADA = "Localização bloqueada: nada é enviado";

export const ROTULO_ICONE_LOCALIZACAO_FORA = "Fora do expediente: a localização não é lida";

export function localizacaoNoTopo(r: Pick<EstadoRastreio, "desligado" | "leitura"> | null | undefined): { icone: boolean; faixa: FaixaLocalizacao | null } {
  if (!r || r.desligado) return { icone: false, faixa: null };
  const faixa = r.leitura === "sem-permissao" ? "bloqueada" : r.leitura === "sem-gps" ? "sem-gps" : null;
  return { icone: true, faixa };
}
