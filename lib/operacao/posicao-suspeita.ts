/**
 * POSIÇÃO NA CIDADE ERRADA: o local cadastrado numa cidade com o ponto longe dos demais locais da mesma cidade (a busca
 * antiga aceitava a rua de mesmo nome em outra). Sem consulta ao serviço de mapas: compara com os vizinhos do cadastro.
 */
import { haversine } from "@/lib/geo";

export interface LocalComPosicao { id: string; cidade: string | null; estado: string | null; lat: number; lng: number }

/** Mais longe do que isso do centro dos locais da cidade não é a mesma cidade */
export const LONGE_DA_CIDADE_KM = 40;
/** Com menos locais que isso na cidade, não há com o que comparar */
export const VIZINHOS_MINIMOS = 3;

const mediana = (n: number[]) => { const o = [...n].sort((a, b) => a - b), m = o.length >> 1; return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2; };
const chave = (l: LocalComPosicao) => `${(l.cidade ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase()}/${(l.estado ?? "").trim().toUpperCase()}`;

/** id do local → a quantos km ele está dos demais da cidade do cadastro */
export function posicoesSuspeitas(locais: LocalComPosicao[]): Map<string, number> {
  const cidades = new Map<string, LocalComPosicao[]>();
  for (const l of locais) if (l.cidade?.trim()) cidades.set(chave(l), [...(cidades.get(chave(l)) ?? []), l]);
  const r = new Map<string, number>();
  for (const grupo of cidades.values()) {
    for (const l of grupo) {
      const outros = grupo.filter((o) => o.id !== l.id);
      if (outros.length < VIZINHOS_MINIMOS) break;
      const km = haversine(mediana(outros.map((o) => o.lat)), mediana(outros.map((o) => o.lng)), l.lat, l.lng);
      if (km > LONGE_DA_CIDADE_KM) r.set(l.id, km);
    }
  }
  return r;
}
