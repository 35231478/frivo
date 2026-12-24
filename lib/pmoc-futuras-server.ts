/**
 * PMOC B-1 (B2) — as OS futuras do plano que ainda não começaram, lado do servidor:
 *  - `listarFuturas`: o impacto (quais e quantas), para a tela oferecer o cancelamento em lote;
 *  - `cancelarFuturas`: cancela em lote, com o motivo, no histórico de cada OS e no do plano (a trilha). Nunca a OS
 *    iniciada ou concluída; nunca a que já está numa medição (a mesma trava de inativar a OS à mão);
 *  - `retirarEquipamentoDasFuturas`: o equipamento inativado ou que mudou de cliente sai sozinho das OS futuras dos planos;
 *    a OS que fica sem equipamento é cancelada (quando quem age pode cancelar OS), e o plano registra o aviso.
 *  - D-18 `futurasParaRecolocar` / `recolocarEquipamentoNasFuturas`: o reativado volta às OS futuras (a pergunta do
 *    Reativar, com a quantidade, e a gravação; só o que falta para ele, nada mais do plano muda).
 * Tudo sob a mesma trava por plano do cronograma (`pg_advisory_xact_lock`): não corre junto com um "Reagendar".
 */
import { nomeOuFabricante } from "@/lib/equipamento-descricao";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { agendarLote, notificarOsCancelada } from "@/lib/push/eventos";
import { motivoBloqueioInativacao } from "@/lib/os-server";
import { plural } from "@/lib/texto/plural";
import { hojeISO } from "@/lib/pmoc";
import { carregarCronograma, executarCronograma } from "@/lib/pmoc-cronograma-server";
import { execucaoPendente, osTocadas, planejarCronograma, soCriar, soDoEquipamento } from "@/lib/pmoc-cronograma";
import { registrarHistorico } from "@/lib/pmoc-documento-server";
import { osFuturasNaoIniciadas, type OsFutura } from "@/lib/pmoc-futuras";

type Tx = Prisma.TransactionClient;
const travar = (tx: Tx, pmocId: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`pmoc-cronograma:${pmocId}`}))`;

export interface Ator { empresaId: string; usuarioId: string; podeCancelarOs: boolean }

/** As OS futuras não iniciadas do plano, com o local (null = plano não existe nesta empresa) */
export async function listarFuturas(pmocId: string, empresaId: string, apos?: string | null, agora: Date = new Date()): Promise<(OsFutura & { local: string | null })[] | null> {
  const c = await carregarCronograma(prisma, pmocId, empresaId);
  if (!c) return null;
  const lista = osFuturasNaoIniciadas(c.estado.execucoes, hojeISO(agora), apos);
  const locais = new Map((await prisma.ordemServico.findMany({ where: { id: { in: lista.map((o) => o.id) } }, select: { id: true, unidade: { select: { nome: true } } } }))
    .map((o) => [o.id, o.unidade?.nome ?? null]));
  return lista.map((o) => ({ ...o, local: locais.get(o.id) ?? null }));
}

export interface ResultadoCancelamento { canceladas: string[]; travadas: { numero: string; motivo: string }[] }

/** Cancela em lote as OS futuras não iniciadas do plano (todas, ou só as depois de `apos`) */
export async function cancelarFuturas(pmocId: string, ator: Ator, d: { motivo: string; apos?: string | null }, agora: Date = new Date()): Promise<ResultadoCancelamento | null> {
  const avisos: (() => Promise<unknown>)[] = [];
  const feito = await prisma.$transaction(async (tx) => {
    await travar(tx, pmocId);
    const c = await carregarCronograma(tx, pmocId, ator.empresaId);
    if (!c) return null;
    const r: ResultadoCancelamento = { canceladas: [], travadas: [] };
    for (const os of osFuturasNaoIniciadas(c.estado.execucoes, hojeISO(agora), d.apos)) {
      const bloqueio = await motivoBloqueioInativacao(os.id);
      if (bloqueio) { r.travadas.push({ numero: os.numero, motivo: bloqueio }); continue; }
      // Confere de novo, dentro da trava: ninguém começou a OS entre a tela e o clique
      const n = await tx.ordemServico.updateMany({ where: { id: os.id, status: { in: ["ABERTA", "AGENDADA"] } }, data: { status: "CANCELADA" } });
      if (!n.count) continue;
      await tx.osHistorico.create({ data: { ordemServicoId: os.id, usuarioId: ator.usuarioId, acao: "OS inativada (cancelada)", detalhes: `AGENDADA → CANCELADA — Motivo: ${d.motivo} (cancelamento em lote do ${c.nome}).` } });
      avisos.push(() => notificarOsCancelada(ator.empresaId, os.id, d.motivo));
      r.canceladas.push(os.numero);
    }
    if (r.canceladas.length) {
      await registrarHistorico(tx, {
        pmocId, usuarioId: ator.usuarioId, acao: plural(r.canceladas.length, "OS futura cancelada", "OS futuras canceladas"),
        detalhes: `Motivo: ${d.motivo}. ${r.canceladas.join(", ")}.${r.travadas.length ? ` Ficaram: ${r.travadas.map((t) => t.numero).join(", ")} (${r.travadas[0].motivo}).` : ""}`,
      });
    }
    return r;
  }, { timeout: 120_000, maxWait: 20_000 });
  await agendarLote(avisos);
  return feito;
}

export interface RetiradaPlano { pmocId: string; nome: string; retiradas: number; canceladas: number; mantidas: number }

/** Quantas OS futuras não iniciadas de cada plano têm o equipamento (o aviso antes de inativar) */
export async function futurasComEquipamento(equipamentoId: string, empresaId: string, agora: Date = new Date()): Promise<{ nome: string; n: number }[]> {
  const planos = await prisma.pmocEquipamento.findMany({ where: { equipamentoId, pmoc: { empresaId, ativo: true } }, select: { pmocId: true } });
  const r: { nome: string; n: number }[] = [];
  for (const { pmocId } of planos) {
    const c = await carregarCronograma(prisma, pmocId, empresaId);
    if (!c) continue;
    const n = new Set(c.estado.execucoes.filter((x) => x.equipamentoId === equipamentoId && execucaoPendente(x, hojeISO(agora))).map((x) => x.os!.id)).size;
    if (n) r.push({ nome: c.nome, n });
  }
  return r;
}

/**
 * O equipamento inativado (ou levado para a unidade de outro cliente) sai das OS futuras não iniciadas de todos os planos
 * em que está (`soDoPlano`: só deste, quando ele é tirado de um plano). A OS que fica vazia é cancelada se quem age pode cancelar OS e nada trava; senão fica, e o plano avisa.
 */
export async function retirarEquipamentoDasFuturas(equipamentoId: string, ator: Ator, porque: string, agora: Date = new Date(), soDoPlano?: string): Promise<RetiradaPlano[]> {
  const planos = await prisma.pmocEquipamento.findMany({ where: { equipamentoId, ...(soDoPlano ? { pmocId: soDoPlano } : {}), pmoc: { empresaId: ator.empresaId } }, select: { pmocId: true } });
  const eq = await prisma.equipamento.findFirst({ where: { id: equipamentoId, empresaId: ator.empresaId }, select: { nome: true, marca: true, modelo: true } });
  const rotulo = eq ? nomeOuFabricante(eq) : "equipamento";
  const resultado: RetiradaPlano[] = [];
  const avisos: (() => Promise<unknown>)[] = [];
  for (const { pmocId } of planos) {
    const r = await prisma.$transaction(async (tx) => {
      await travar(tx, pmocId);
      const c = await carregarCronograma(tx, pmocId, ator.empresaId);
      if (!c) return null;
      const hoje = hojeISO(agora);
      const pendentes = c.estado.execucoes.filter((x) => x.equipamentoId === equipamentoId && execucaoPendente(x, hoje));
      const out: RetiradaPlano = { pmocId, nome: c.nome, retiradas: 0, canceladas: 0, mantidas: 0 };
      for (const x of pendentes) {
        const os = x.os!;
        const sobram = os.equipamentoIds.filter((e) => e !== equipamentoId);
        if (!sobram.length) {
          // Ficaria vazia: cancela (a OS guarda o conteúdo; reabrir devolve tudo), se pode e nada trava
          const bloqueio = ator.podeCancelarOs ? await motivoBloqueioInativacao(os.id) : "sem permissão para cancelar OS";
          if (bloqueio) { out.mantidas++; continue; }
          await tx.ordemServico.update({ where: { id: os.id }, data: { status: "CANCELADA" } });
          await tx.pmocExecucao.delete({ where: { id: x.id } });
          await tx.osHistorico.create({ data: { ordemServicoId: os.id, usuarioId: ator.usuarioId, acao: "OS inativada (cancelada)", detalhes: `AGENDADA → CANCELADA — Motivo: ${rotulo} ${porque} (único equipamento da OS; ${c.nome}).` } });
          avisos.push(() => notificarOsCancelada(ator.empresaId, os.id));
          out.canceladas++;
          continue;
        }
        await tx.atividadeEquipamento.deleteMany({ where: { atividadeId: os.atividadeId!, equipamentoId, feito: false } });
        await tx.pmocExecucao.delete({ where: { id: x.id } });
        await tx.osHistorico.create({ data: { ordemServicoId: os.id, usuarioId: ator.usuarioId, acao: "Equipamento retirado pelo cronograma do PMOC", detalhes: `${c.nome}: ${rotulo} ${porque}.` } });
        out.retiradas++;
      }
      if (out.retiradas || out.canceladas || out.mantidas) {
        await registrarHistorico(tx, {
          pmocId, usuarioId: ator.usuarioId, acao: `Equipamento ${porque}: saiu das OS futuras`,
          detalhes: `${rotulo}: retirado de ${out.retiradas} OS${out.canceladas ? `; ${plural(out.canceladas, "OS cancelada", "OS canceladas")} por ficar sem equipamento` : ""}${out.mantidas ? `; ${out.mantidas === 1 ? "1 OS ficou sem equipamento e não foi cancelada" : `${out.mantidas} OS ficaram sem equipamento e não foram canceladas`} (cancele pela OS)` : ""}.`,
        });
      }
      return out;
    }, { timeout: 120_000, maxWait: 20_000 });
    if (r && (r.retiradas || r.canceladas || r.mantidas)) resultado.push(r);
  }
  await agendarLote(avisos);
  return resultado;
}

/** O aviso para quem age (toast, impacto): "Saiu de 3 OS futuras do PMOC X" */
export function textoRetirada(r: RetiradaPlano[]): string | null {
  if (!r.length) return null;
  return r.map((p) => `Saiu de ${plural(p.retiradas + p.canceladas, "OS futura", "OS futuras")} do ${p.nome}${p.canceladas ? ` (${plural(p.canceladas, "cancelada", "canceladas")} por ficar sem equipamento)` : ""}${p.mantidas ? `; ${plural(p.mantidas, "ficou", "ficaram")} sem equipamento: cancele pela OS` : ""}.`).join(" ");
}

export interface RecolocacaoPlano { pmocId: string; nome: string; n: number }

/** Os planos ativos do equipamento cujo cliente é o do equipamento (o que mudou de cliente não volta) */
async function planosDoEquipamento(equipamentoId: string, empresaId: string): Promise<string[] | null> {
  const eq = await prisma.equipamento.findFirst({ where: { id: equipamentoId, empresaId }, select: { unidade: { select: { clienteId: true } } } });
  if (!eq) return null;
  const planos = await prisma.pmocEquipamento.findMany({
    where: { equipamentoId, pmoc: { empresaId, ativo: true, clienteId: eq.unidade?.clienteId ?? "" } }, select: { pmocId: true },
  });
  return planos.map((p) => p.pmocId);
}

/** D-18, a pergunta do Reativar: em quantas OS futuras de cada plano o equipamento voltaria (como se já estivesse ativo) */
export async function futurasParaRecolocar(equipamentoId: string, empresaId: string, agora: Date = new Date()): Promise<RecolocacaoPlano[]> {
  const r: RecolocacaoPlano[] = [];
  for (const pmocId of (await planosDoEquipamento(equipamentoId, empresaId)) ?? []) {
    const c = await carregarCronograma(prisma, pmocId, empresaId);
    if (!c) continue;
    const estado = { ...c.estado, equipamentos: c.estado.equipamentos.map((e) => (e.id === equipamentoId ? { ...e, ativo: true } : e)) };
    const n = osTocadas(soDoEquipamento(soCriar(planejarCronograma(estado, agora)), equipamentoId));
    if (n) r.push({ pmocId, nome: c.nome, n });
  }
  return r;
}

/** D-18, a gravação: o equipamento (já reativado) entra nas OS futuras abertas do plano, ou ganha a OS que falta */
export async function recolocarEquipamentoNasFuturas(equipamentoId: string, ator: Ator, agora: Date = new Date(), porque = "reativado: voltou às OS futuras"): Promise<RecolocacaoPlano[]> {
  const r: RecolocacaoPlano[] = [];
  for (const pmocId of (await planosDoEquipamento(equipamentoId, ator.empresaId)) ?? []) {
    const feito = await executarCronograma(pmocId, ator, "criar", agora, equipamentoId);
    const n = feito ? feito.criadas.length + feito.incluidos : 0;
    if (n) {
      const nome = (await prisma.pmoc.findUnique({ where: { id: pmocId }, select: { nome: true } }))?.nome ?? "plano";
      await registrarHistorico(prisma, { pmocId, usuarioId: ator.usuarioId, acao: `Equipamento ${porque}`, detalhes: `${plural(n, "OS futura", "OS futuras")}${feito!.criadas.length ? ` (${plural(feito!.criadas.length, "OS nova", "OS novas")})` : ""}.` });
      r.push({ pmocId, nome, n });
    }
  }
  return r;
}

/** "Voltou para 9 OS futuras do PMOC X." */
export function textoRecolocacao(r: RecolocacaoPlano[]): string | null {
  if (!r.length) return null;
  return r.map((p) => `Voltou para ${plural(p.n, "OS futura", "OS futuras")} do ${p.nome}.`).join(" ");
}
