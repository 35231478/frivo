/**
 * OPERACIONAL › ATIVIDADES › OTIMIZADOR (op01): a rota do dia de cada colaborador, na ordem que anda menos.
 *
 * Pura (sem banco): recebe as visitas do dia (com a posição do local de atendimento) e devolve, para cada
 * colaborador, a ordem de hoje (pelo horário agendado), a ordem sugerida (o vizinho mais próximo a partir da primeira
 * visita do dia, melhorado pelo 2-opt) e os quilômetros de cada uma, em linha reta. Visita sem posição no cadastro
 * do local fica fora da conta e aparece à parte ("sem posição"), para o escritório completar o endereço.
 * A rota abre no Google Maps (o caminho de verdade, com as ruas), na ordem sugerida.
 */

export interface PontoRota {
  id: string; osId: string; identificador: string; cliente: string; localizacao: string | null;
  /** ISO do agendamento */
  agendada: string;
  lat: number | null; lng: number | null;
}

export interface RotaColaborador {
  colaboradorId: string | null; colaborador: string;
  atual: PontoRota[]; sugerida: PontoRota[]; semPosicao: PontoRota[];
  kmAtual: number; kmSugerida: number;
  /** O link da rota sugerida no Google Maps (null com menos de duas visitas com posição) */
  mapa: string | null;
}

const RAIO_TERRA_KM = 6371;
const rad = (g: number) => (g * Math.PI) / 180;

/** Distância em linha reta entre dois pontos (haversine), em km */
export function distanciaKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * RAIO_TERRA_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

const temPosicao = <T extends PontoRota>(p: T): p is T & { lat: number; lng: number } =>
  p.lat != null && p.lng != null && Number.isFinite(p.lat) && Number.isFinite(p.lng);

export function kmDaRota(pontos: { lat: number; lng: number }[]): number {
  let km = 0;
  for (let i = 1; i < pontos.length; i++) km += distanciaKm(pontos[i - 1], pontos[i]);
  return Math.round(km * 10) / 10;
}

/**
 * A ordem que anda menos, saindo do primeiro ponto (a primeira visita do dia fica onde está: é onde o colaborador
 * começa). Vizinho mais próximo e, depois, 2-opt enquanto melhorar (as rotas do dia são curtas: poucas visitas).
 */
export function ordenarRota<T extends { lat: number; lng: number }>(pontos: T[]): T[] {
  if (pontos.length <= 2) return [...pontos];
  const [inicio, ...resto] = pontos;
  const rota: T[] = [inicio];
  const falta = [...resto];
  while (falta.length) {
    const ultimo = rota[rota.length - 1];
    let melhor = 0;
    for (let i = 1; i < falta.length; i++) if (distanciaKm(ultimo, falta[i]) < distanciaKm(ultimo, falta[melhor])) melhor = i;
    rota.push(falta.splice(melhor, 1)[0]);
  }
  // 2-opt (caminho aberto, o começo fixo): inverte um trecho quando isso encurta
  let melhorou = true;
  while (melhorou) {
    melhorou = false;
    for (let i = 1; i < rota.length - 1; i++) {
      for (let k = i + 1; k < rota.length; k++) {
        const antes = distanciaKm(rota[i - 1], rota[i]) + (k + 1 < rota.length ? distanciaKm(rota[k], rota[k + 1]) : 0);
        const depois = distanciaKm(rota[i - 1], rota[k]) + (k + 1 < rota.length ? distanciaKm(rota[i], rota[k + 1]) : 0);
        if (depois + 1e-9 < antes) { rota.splice(i, k - i + 1, ...rota.slice(i, k + 1).reverse()); melhorou = true; }
      }
    }
  }
  return rota;
}

/** O link do Google Maps com a rota (origem, paradas e destino), na ordem dada */
export function linkMapa(pontos: { lat: number; lng: number }[]): string | null {
  if (pontos.length < 2) return null;
  const p = (x: { lat: number; lng: number }) => `${x.lat},${x.lng}`;
  const meio = pontos.slice(1, -1).map(p).join("|");
  const q = new URLSearchParams({ api: "1", origin: p(pontos[0]), destination: p(pontos[pontos.length - 1]), travelmode: "driving" });
  if (meio) q.set("waypoints", meio);
  return `https://www.google.com/maps/dir/?${q.toString()}`;
}

/** As rotas do dia, uma por colaborador (sem colaborador fica num grupo próprio, no fim) */
export function rotasDoDia(visitas: (PontoRota & { colaboradorId: string | null; colaborador: string | null })[]): RotaColaborador[] {
  const grupos = new Map<string, typeof visitas>();
  for (const v of visitas) {
    const k = v.colaboradorId ?? "";
    grupos.set(k, [...(grupos.get(k) ?? []), v]);
  }
  const rotas: RotaColaborador[] = [];
  for (const [k, vs] of grupos) {
    const atual = [...vs].sort((a, b) => a.agendada.localeCompare(b.agendada));
    const comPos = atual.filter(temPosicao);
    const sugerida = ordenarRota(comPos);
    rotas.push({
      colaboradorId: k || null, colaborador: vs[0].colaborador ?? "Sem colaborador",
      atual, sugerida, semPosicao: atual.filter((p) => !temPosicao(p)),
      kmAtual: kmDaRota(comPos), kmSugerida: kmDaRota(sugerida), mapa: linkMapa(sugerida),
    });
  }
  return rotas.sort((a, b) => (a.colaboradorId ? 0 : 1) - (b.colaboradorId ? 0 : 1) || a.colaborador.localeCompare(b.colaborador, "pt-BR"));
}
