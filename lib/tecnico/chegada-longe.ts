/**
 * "Cheguei" LONGE do endereço da OS (leva campo 05/12, item 18) — puro. Ao registrar a chegada, o app compara a posição
 * do aparelho (só com a localização já permitida: não pede permissão nova) com as coordenadas do local da OS (as da
 * rota do cartão). Longe: avisa com a distância e pede confirmação — NÃO bloqueia. Confirmado, a distância vai junto
 * do toque e o servidor deixa no histórico da OS para o escritório. Reusa a distância de sempre (lib/geo).
 */
import { z } from "zod";
import { formatarDistancia, haversine } from "@/lib/geo";
import { destinoDaRota } from "@/lib/tecnico/cartao";

/** A partir de quanto além da precisão do GPS a chegada conta como longe (metros) */
export const LONGE_M = 500;
/** A precisão do GPS que entra na conta tem teto: um GPS muito ruim não esconde a distância */
const PRECISAO_MAX_M = 1000;

/** O que vai no toque "Cheguei" quando o técnico confirmou mesmo longe */
export const longeSchema = z.object({
  distanciaM: z.number().int().min(0).max(50_000_000),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  precisao: z.number().min(0).max(100_000).nullable(),
}).strict();
export type Longe = z.infer<typeof longeSchema>;

/** As coordenadas do local da OS guardadas na rota do cartão; endereço escrito (sem coordenadas) = null */
export function coordDaRota(rota: string | null | undefined): { lat: number; lng: number } | null {
  const d = destinoDaRota(rota);
  const m = d?.match(/^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]), lng = Number(m[2]);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

/** A distância (m) quando é longe; null = perto, ou sem como saber */
export function distanciaLonge(pos: { lat: number; lng: number; precisao: number | null } | null, os: { lat: number; lng: number } | null): number | null {
  if (!pos || !os) return null;
  const m = Math.round(haversine(pos.lat, pos.lng, os.lat, os.lng) * 1000);
  const folga = Math.min(Math.max(pos.precisao ?? 0, 0), PRECISAO_MAX_M);
  return m - folga > LONGE_M ? m : null;
}

export const TITULO_LONGE = "Longe do endereço da OS";
/** A pergunta do app */
export const textoLonge = (distanciaM: number) =>
  `A posição do aparelho está a ${formatarDistancia(distanciaM / 1000)} do endereço da OS. Registrar a chegada mesmo assim?`;

/** Como o escritório lê no histórico da OS */
export const ACAO_LONGE = "Chegada longe do endereço";
export const detalheLonge = (titulo: string, l: Longe) =>
  `"${titulo}": o técnico registrou a chegada a ${formatarDistancia(l.distanciaM / 1000)} do endereço da OS`
  + `${l.precisao != null ? ` (precisão do GPS ${Math.round(l.precisao)} m)` : ""} e confirmou no app. Posição ${l.lat.toFixed(6)}, ${l.lng.toFixed(6)}.`;
