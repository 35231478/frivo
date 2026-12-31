/**
 * QUEM PODE IR (o dia que deu errado): para cada visita, os técnicos na ordem de quem está livre e perto. Regra pura.
 *
 *  - Só entra na sugestão quem tem a competência do tipo de OS e trabalha no dia (férias, afastado e folga ficam de fora).
 *  - Livre: nenhuma outra visita cruza o horário. A visita em curso que já passou do previsto ocupa até agora.
 *  - Perto: a distância em linha reta de onde ele vai estar (a visita anterior do dia; sem ela, a última posição, só
 *    hoje; sem as duas, a visita seguinte) até o local da visita. Sem endereço no mapa, a distância não aparece.
 *  - Já na visita: quem já executa a visita com quem sai não cobre a falta (a dupla viraria uma pessoa só); vem depois dos livres.
 *  - Distribuir: as visitas são dadas na ordem da hora, e a que acabou de ser dada já ocupa o técnico.
 */
import { formatarDistancia, haversine } from "@/lib/geo";
import { DURACAO_PADRAO_MIN, minutosDeDeslocamento, temCoordenada } from "@/lib/calendario/sugestao-horario";

export interface Local { lat: number | null; lng: number | null }
/** Uma visita que o técnico já tem no dia; `inicioMin` null = sem hora marcada (não ocupa hora) */
export interface VisitaDoTecnico { id: string; inicioMin: number | null; fimMin: number | null; local: Local | null; rotulo: string; /** Em andamento e além do previsto: sem hora certa para acabar */ alem?: boolean }
export interface Candidato {
  id: string; nome: string;
  /** Os tipos de OS que ele atende */
  tipos: readonly string[];
  /** "férias", "afastado", "não trabalha no dia"; null = trabalha */
  ausente: string | null;
  visitas: readonly VisitaDoTecnico[];
  /** A última posição, só para hoje e só para quem pode ver o Mapa */
  posicao: Local | null;
}
export interface VisitaACobrir { id: string; inicioMin: number | null; duracaoMin: number | null; tipoOsId: string | null; local: Local | null }
export interface QuemPode {
  id: string; nome: string; livre: boolean;
  /** A distância em km; null = sem como saber */
  km: number | null;
  /** Quantas visitas ele já tem no dia */
  noDia: number;
  /** "Livre, a 2,3 km" · "Ocupado: OS-0147 às 09:00" · "Livre, deslocamento apertado, a 18 km" */
  texto: string;
}

const duracao = (m: number | null) => (m && m > 0 ? m : DURACAO_PADRAO_MIN);
const horaDe = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const ponto = (l: Local | null | undefined) => (temCoordenada(l) ? l : null);

type ComHora = VisitaDoTecnico & { inicioMin: number; fimMin: number };
const comHora = (c: Candidato) => c.visitas.filter((v): v is ComHora => v.inicioMin !== null && v.fimMin !== null).sort((a, b) => a.inicioMin - b.inicioMin);

/** Por que a pessoa não entra na sugestão; null = pode ir */
export function motivoDeNaoIr(c: Candidato, tipoOsId: string | null): string | null {
  if (c.ausente) return c.ausente;
  return tipoOsId && !c.tipos.includes(tipoOsId) ? "sem competência neste tipo de OS" : null;
}

function avaliar(v: VisitaACobrir, c: Candidato): QuemPode & { apertado: boolean; naVisita: boolean } {
  const naVisita = c.visitas.some((o) => o.id === v.id);
  const outras = comHora(c).filter((o) => o.id !== v.id);
  const ini = v.inicioMin, fim = ini === null ? null : ini + duracao(v.duracaoMin);
  const choque = ini === null ? undefined : outras.find((o) => o.inicioMin < fim! && ini < o.fimMin);
  const anterior = ini === null ? undefined : [...outras].reverse().find((o) => o.fimMin <= ini);
  const seguinte = ini === null ? undefined : outras.find((o) => o.inicioMin >= fim!);
  const destino = ponto(v.local);
  const origem = ponto(anterior?.local) ?? ponto(c.posicao) ?? ponto(seguinte?.local) ?? ponto(outras[0]?.local);
  const km = destino && origem ? haversine(origem.lat, origem.lng, destino.lat, destino.lng) : null;
  const apertado = !choque && ini !== null
    && ((!!anterior && anterior.fimMin + minutosDeDeslocamento(ponto(anterior.local), destino) > ini)
      || (!!seguinte && fim! + minutosDeDeslocamento(destino, ponto(seguinte.local)) > seguinte.inicioMin));
  const presa = !choque && ini !== null && outras.some((o) => o.alem);
  const partes = [naVisita && !choque ? "Já na visita" : choque?.alem ? `Ocupado: ${choque.rotulo} em andamento` : presa ? "Livre depois da visita em andamento" : choque ? `Ocupado: ${choque.rotulo} às ${horaDe(choque.inicioMin)}` : apertado ? "Livre, deslocamento apertado" : "Livre", ...(km === null ? [] : [`a ${formatarDistancia(km)}`])];
  return { id: c.id, nome: c.nome, livre: !choque, apertado: apertado || presa, naVisita, km, noDia: c.visitas.filter((o) => o.id !== v.id).length, texto: partes.join(", ") };
}

/** Os técnicos que podem ir, do mais indicado ao menos: livre com folga, livre apertado ou preso em visita que passou do previsto, ocupado; depois a distância e a carga do dia */
export function quemPode(v: VisitaACobrir, candidatos: readonly Candidato[]): QuemPode[] {
  const ordem = (x: { livre: boolean; apertado: boolean; naVisita: boolean }) => (!x.livre ? 3 : x.naVisita ? 2 : x.apertado ? 1 : 0);
  return candidatos.filter((c) => !motivoDeNaoIr(c, v.tipoOsId)).map((c) => avaliar(v, c))
    .sort((a, b) => ordem(a) - ordem(b) || (a.km ?? Infinity) - (b.km ?? Infinity) || a.noDia - b.noDia || a.nome.localeCompare(b.nome, "pt-BR"))
    .map(({ apertado: _, naVisita: _n, ...q }) => q);
}

/** Um técnico livre para cada visita, na ordem da hora; quem recebeu uma já conta como ocupado na próxima. null = ninguém livre */
export function distribuir(visitas: readonly VisitaACobrir[], candidatos: readonly Candidato[]): Map<string, string | null> {
  const dia = new Map(candidatos.map((c) => [c.id, c]));
  const saida = new Map<string, string | null>();
  for (const v of [...visitas].sort((a, b) => (a.inicioMin ?? 24 * 60) - (b.inicioMin ?? 24 * 60))) {
    const escolhido = quemPode(v, [...dia.values()]).find((q) => q.livre) ?? null;
    saida.set(v.id, escolhido?.id ?? null);
    if (!escolhido) continue;
    const c = dia.get(escolhido.id)!;
    dia.set(c.id, { ...c, visitas: [...c.visitas, { id: v.id, inicioMin: v.inicioMin, fimMin: v.inicioMin === null ? null : v.inicioMin + duracao(v.duracaoMin), local: v.local, rotulo: "outra desta lista" }] });
  }
  return saida;
}
