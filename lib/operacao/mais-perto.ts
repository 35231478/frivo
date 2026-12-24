/**
 * TÉCNICOS MAIS PERTO DA OS (auditoria de padrão Field, lote 7: docs/os-field/auditoria/lote7.md). Com o cliente ao
 * telefone, o despachante abre o Mapa a partir da OS e vê os técnicos do mais perto ao mais longe do local da OS, com
 * a distância de cada um. Regra pura: distância em linha reta (haversine) da última posição conhecida. Quem não tem
 * posição fica fora da ordem (vai para a lista "Sem localização", como já era).
 */
import { formatarDistancia, haversine } from "@/lib/geo";

/** O local da OS no Mapa: de onde contar a distância */
export interface PontoDaOs { osId: string; rotulo: string; lat: number; lng: number; /** O tipo da OS, para dizer quem faz */ tipoOs?: { id: string; nome: string } | null }

/** O link do Mapa a partir da OS */
export const linkTecnicosMaisPerto = (osId: string) => `/mapa?perto=${encodeURIComponent(osId)}`;

/** Km em linha reta da posição até o local da OS */
export function distanciaAteOs(ponto: Pick<PontoDaOs, "lat" | "lng">, posicao: { lat: number; lng: number }): number {
  return haversine(ponto.lat, ponto.lng, posicao.lat, posicao.lng);
}

/** Do mais perto ao mais longe; empate pelo nome. Não muda a lista recebida. */
export function ordenarPorDistancia<T extends { nome: string; posicao: { lat: number; lng: number } }>(lista: T[], ponto: Pick<PontoDaOs, "lat" | "lng">): T[] {
  const km = new Map(lista.map((t) => [t, distanciaAteOs(ponto, t.posicao)]));
  return [...lista].sort((a, b) => km.get(a)! - km.get(b)! || a.nome.localeCompare(b.nome, "pt-BR"));
}

/** "a 2,4 km da OS-1256" */
export function textoDistancia(ponto: PontoDaOs, posicao: { lat: number; lng: number }): string {
  return `a ${formatarDistancia(distanciaAteOs(ponto, posicao))} da ${ponto.rotulo}`;
}
