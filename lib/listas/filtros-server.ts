/**
 * O filtro da lista de OS como as telas e as exportações usam, com o que precisa do banco para ser
 * montado: o "Prazo de atendimento" (`?atendimento=vencendo|estourado`), cujas OS são
 * classificadas pela regra única (lib/atendimento/prazo.ts) e entram no filtro como uma lista de ids.
 * Tudo o mais é `whereOrdens`, sem banco.
 */
import { ignorarAcento } from "@/lib/busca-sem-acento";
import { ALERTAS_ATENDIMENTO, type FiltroAtendimento } from "@/lib/atendimento/prazo";
import { comEscopo, filtroOrdens, type QuemVe } from "@/lib/escopo/proprios";
import { idsPorAtendimento } from "@/lib/atendimento/prazo-server";
import { FILTRO_CONFERIR_PEDIDO } from "@/lib/pedido-cliente/where";
import { osEmConferencia } from "@/lib/pedido-cliente/portal-server";
import { FILTRO_MATERIAIS_A_CONFERIR } from "@/lib/materiais/regras";
import { osPendentesConferencia } from "@/lib/materiais/conferencia-server";
import { FILTRO_A_FATURAR } from "@/lib/os/a-faturar";
import { idsAFaturar } from "@/lib/os/a-faturar-server";
import { AVISO_PEDIDO_PARADO } from "@/lib/listas/avisos-os";
import { idsPedidoAtrasado } from "@/lib/pedido-cliente/server";
import { FILTRO_AVISO_CHEGADA } from "@/lib/os/aviso-chegada";
import { osComAvisoChegada } from "@/lib/os/aviso-chegada-server";
import { donosDoTelefone } from "@/lib/clientes/busca-telefone-server";
import { whereOrdens } from "./filtros";

type SP = Parameters<typeof whereOrdens>[1];

/** As situações pedidas (uma ou várias, com vírgula: qualquer uma delas); desconhecida não conta */
export const filtroAtendimento = (valor: string | undefined | null): FiltroAtendimento[] =>
  ALERTAS_ATENDIMENTO.filter((a) => (valor ?? "").split(",").includes(a));

/** `quem`: COM-1 — com "Ver só os próprios" em OS, só as OS do escopo da pessoa (lista, contagem e exportação). */
export async function whereOrdensDaLista(empresaId: string, sp: SP, agora: Date = new Date(), quem?: QuemVe) {
  const filtros = filtroAtendimento(sp.atendimento);
  const ids = filtros.length ? (await Promise.all(filtros.map((f) => idsPorAtendimento(empresaId, f, agora)))).flat() : null;
  const where = await ignorarAcento("OrdemServico", empresaId, whereOrdens(empresaId, sp, agora, ids, await donosDoTelefone(empresaId, sp.busca)));
  // PC-2: "Pedido recebido — conferir" (o sino e o push levam para cá quando há mais de uma OS)
  const comPedido = sp.pedido === FILTRO_CONFERIR_PEDIDO ? { AND: [where, { id: { in: await osEmConferencia(empresaId) } }] } : where;
  // "OS a conferir": as OS da fila de conferência, a regra única (lib/materiais/conferencia-server)
  const comConferencia = sp.conferencia === FILTRO_MATERIAIS_A_CONFERIR
    ? { AND: [comPedido, { id: { in: (await osPendentesConferencia(empresaId, quem ?? {})) ?? [] } }] }
    : comPedido;
  // Ficha da OS, parte 5b: "OS a faturar" — a fila A faturar, a regra única (lib/os/a-faturar-server)
  const comFaturar = sp.faturar === FILTRO_A_FATURAR
    ? { AND: [comConferencia, { id: { in: await idsAFaturar(empresaId, quem ?? {}) } }] }
    : comConferencia;
  // Pendências: "Cliente não avisado da chegada", a mesma regra do número (lib/os/aviso-chegada-server)
  const comAviso = sp.aviso === FILTRO_AVISO_CHEGADA ? { AND: [comFaturar, { id: { in: await osComAvisoChegada(empresaId) } }] }
    : sp.aviso === AVISO_PEDIDO_PARADO ? { AND: [comFaturar, { id: { in: (await idsPedidoAtrasado(empresaId, agora)).ids } }] } : comFaturar;
  // COM-1: "Ver só os próprios" (sem a marca, o where fica igual)
  return comEscopo(comAviso, filtroOrdens(quem));
}
