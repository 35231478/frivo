/**
 * OPERACIONAL › ATIVIDADES › OTIMIZADOR (op01): a rota do dia de cada colaborador, na ordem que anda menos.
 *
 * Pura (sem banco): recebe as visitas do dia (com a posição do local de atendimento) e devolve, para cada
 * colaborador, a ordem de hoje (pelo horário agendado), a ordem sugerida (o vizinho mais próximo a partir da primeira
 * visita do dia, da que está em andamento ou da última feita, melhorado pelo 2-opt) e os quilômetros de cada uma, em linha reta. Visita sem posição no cadastro
 * do local fica fora da conta e aparece à parte ("sem posição"), para o escritório completar o endereço.
 * A rota abre no Google Maps (o caminho de verdade, com as ruas), na ordem sugerida.
 */

export interface PontoRota {
  id: string; osId: string; identificador: string; cliente: string; localizacao: string | null;
  /** ISO do agendamento */
  agendada: string;
  lat: number | null; lng: number | null;
  /** Sem hora marcada: a hora de `agendada` não é compromisso com o cliente */ semHorario?: boolean;
  /** FEITA = concluída (só diz de onde a pessoa sai); AGORA = em andamento; sem fase = por fazer */ fase?: "FEITA" | "AGORA" | null;
  /** Quando foi concluída (ISO) */ feitaEm?: string | null;
}

export interface RotaColaborador {
  colaboradorId: string | null; colaborador: string;
  atual: PontoRota[]; sugerida: PontoRota[]; semPosicao: PontoRota[];
  /** As já concluídas no dia, com posição, na ordem em que foram feitas */ feitas: PontoRota[];
  kmAtual: number; kmSugerida: number;
  /** O link da rota sugerida no Google Maps (null com menos de duas visitas com posição) */
  mapa: string | null;
  /** Paradas que não cabem no link (o Google Maps aceita 11 pontos) */ foraDoMapa: number;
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

/** O Google Maps abre no máximo 9 paradas entre a origem e o destino */
export const PARADAS_NO_LINK = 11;

/** O link do Google Maps com a rota (origem, paradas e destino), na ordem dada */
export function linkMapa(todos: { lat: number; lng: number }[]): string | null {
  const pontos = todos.slice(0, PARADAS_NO_LINK);
  if (pontos.length < 2) return null;
  const p = (x: { lat: number; lng: number }) => `${x.lat},${x.lng}`;
  const meio = pontos.slice(1, -1).map(p).join("|");
  const q = new URLSearchParams({ api: "1", origin: p(pontos[0]), destination: p(pontos[pontos.length - 1]), travelmode: "driving" });
  if (meio) q.set("waypoints", meio);
  return `https://www.google.com/maps/dir/?${q.toString()}`;
}

/** Uma visita para a rota: de quem é e em que ponto está */
export type VisitaDaRota = PontoRota & { colaboradorId: string | null; colaborador: string | null };

const instanteDaFeita = (p: PontoRota) => p.feitaEm ?? p.agendada;

/** As rotas do dia, uma por colaborador (sem colaborador fica num grupo próprio, no fim) */
export function rotasDoDia(visitas: VisitaDaRota[]): RotaColaborador[] {
  const grupos = new Map<string, VisitaDaRota[]>();
  for (const v of visitas) {
    const k = v.colaboradorId ?? "";
    grupos.set(k, [...(grupos.get(k) ?? []), v]);
  }
  const rotas: RotaColaborador[] = [];
  for (const [k, vs] of grupos) {
    const feitas = vs.filter((v) => v.fase === "FEITA").sort((a, b) => instanteDaFeita(a).localeCompare(instanteDaFeita(b))).filter(temPosicao);
    const faltam = vs.filter((v) => v.fase !== "FEITA");
    if (!faltam.length) continue; // o dia dele já acabou: não há ordem a sugerir
    // A visita em andamento é onde a pessoa está: vem primeiro, mesmo marcada para mais tarde do que uma que atrasou
    const atual = [...faltam].sort((a, b) => Number(b.fase === "AGORA") - Number(a.fase === "AGORA") || a.agendada.localeCompare(b.agendada));
    const comPos = atual.filter(temPosicao);
    // De onde sai: a visita em andamento; sem ela, a última feita; no começo do dia, a primeira visita
    const saida = atual[0].fase === "AGORA" ? null : feitas[feitas.length - 1] ?? null;
    const sugerida = saida ? (ordenarRota<{ lat: number; lng: number }>([saida, ...comPos]).slice(1) as typeof comPos) : ordenarRota(comPos);
    const comSaida = (l: typeof comPos) => (saida ? [saida, ...l] : l);
    rotas.push({
      colaboradorId: k || null, colaborador: vs[0].colaborador ?? "Sem colaborador",
      atual, sugerida, feitas, semPosicao: atual.filter((p) => !temPosicao(p)),
      kmAtual: kmDaRota(comSaida(comPos)), kmSugerida: kmDaRota(comSaida(sugerida)), mapa: linkMapa(comSaida(sugerida)),
      foraDoMapa: Math.max(0, comSaida(sugerida).length - PARADAS_NO_LINK),
    });
  }
  return rotas.sort((a, b) => (a.colaboradorId ? 0 : 1) - (b.colaboradorId ? 0 : 1) || a.colaborador.localeCompare(b.colaborador, "pt-BR"));
}

/** As visitas com hora marcada que a ordem sugerida tira do lugar: o cliente precisa saber antes */
export function marcadasForaDaOrdem(r: Pick<RotaColaborador, "sugerida">): PontoRota[] {
  const marcadas = r.sugerida.filter((p) => !p.semHorario && p.fase !== "AGORA");
  return marcadas.filter((p, i) => marcadas.some((q, j) => (j < i ? q.agendada > p.agendada : j > i && q.agendada < p.agendada)));
}
