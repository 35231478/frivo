/**
 * Contratos PR2b ("Enviar os detalhes por e-mail no dia X", como no CA): no dia do mês escolhido no contrato, a rotina
 * diária manda ao cliente, por e-mail, os detalhes da cobrança em aberto do contrato — a que vence primeiro (a atrasada
 * antes da que vai vencer). Reusa os e-mails que já existem: com boleto, o e-mail do boleto (linha digitável, PDF, Pix);
 * sem boleto, o lembrete de vencimento (valor, vencimento, descrição). As preferências do cliente valem como sempre.
 * Dia 29, 30 ou 31 em mês mais curto: sai no último dia do mês. Uma vez por dia (rodar de novo no mesmo dia não reenvia).
 * FX-24: a rotina que não rodou no dia manda no próximo dia em que rodar (até 3 dias depois), se o contrato e a cobrança já
 * estavam assim no dia; duas rodadas ao mesmo tempo não mandam duas vezes (trava por contrato durante o envio).
 * Só com os módulos Financeiro e Contratos ligados (a mesma regra da rotina de faturamento).
 */
import { falhaNaRotina } from "@/lib/rotinas/servidor";
import { ENVIOS_JUNTOS, enquantoDerTempo, juntos } from "@/lib/rotinas/tempo";
import { prisma } from "@/lib/prisma";
import { JA_SAIU } from "@/lib/email-devolvido";
import { emConciliacao, parcelaCobrada } from "@/lib/financeiro/em-conciliacao-server";
import { saldoDaConta } from "@/lib/financeiro/parcelas";
import { soEmUso } from "@/lib/rotinas/servidor";
import { inicioDiaBR, partesBR } from "@/lib/fuso";
import { enviarBoleto, enviarLembreteVencimento } from "@/lib/email";
import { empresasComModulo } from "@/lib/modulos/servidor";

const ABERTA = { in: ["A_RECEBER", "ATRASADO"] as ("A_RECEBER" | "ATRASADO")[] };

/** O dia do e-mail que cai HOJE: o próprio dia; no último dia do mês, também os dias que o mês não tem */
export function filtroDiaDoEmail(hoje: { ano: number; mes: number; dia: number }) {
  const ultimo = new Date(Date.UTC(hoje.ano, hoje.mes, 0)).getUTCDate();
  return hoje.dia >= ultimo ? { gte: hoje.dia } : hoje.dia;
}

/** FX-24: quantos dias para trás a rotina procura o e-mail que não saiu */
export const DIAS_ATRASO_DETALHES = 3;

export type ResumoDetalhes = { contratos: number; enviados: number; semCobranca: number; jaEnviados: number; falhas: number };

export async function enviarDetalhesDoDia(o: { agora?: Date; empresaId?: string } = {}): Promise<ResumoDetalhes> {
  const agora = o.agora ?? new Date();
  const p = partesBR(agora);
  // Hoje e os dias anteriores que podem ter ficado sem rotina: o começo de cada dia em Brasília
  const todos: { id: string; empresaId: string; inicio: Date; ateODia: Date | null }[] = [];
  for (let atras = 0; atras <= DIAS_ATRASO_DETALHES; atras++) {
    const inicio = inicioDiaBR(p.ano, p.mes, p.dia - atras), d = partesBR(inicio);
    const ateODia = atras ? inicioDiaBR(p.ano, p.mes, p.dia - atras + 1) : null;
    const doDia = await prisma.contrato.findMany({
      where: {
        ...(o.empresaId ? { empresaId: o.empresaId } : {}), status: "ATIVO", emailDetalhesDia: filtroDiaDoEmail({ ano: d.ano, mes: d.mes + 1, dia: d.dia }),
        ...(ateODia ? { atualizadoEm: { lt: ateODia } } : {}),
      },
      select: { id: true, empresaId: true },
    });
    for (const c of doDia) if (!todos.some((t) => t.id === c.id)) todos.push({ ...c, inicio, ateODia });
  }
  const ligadas = new Set(await empresasComModulo(await empresasComModulo(await soEmUso(todos.map((c) => c.empresaId)), "financeiro"), "contratos"));
  const contratos = todos.filter((c) => ligadas.has(c.empresaId));
  const resumo: ResumoDetalhes = { contratos: contratos.length, enviados: 0, semCobranca: 0, jaEnviados: 0, falhas: 0 };

  // Dois ao todo, e não por empresa: cada um segura uma conexão do banco até o e-mail sair
  await juntos(enquantoDerTempo(contratos), ENVIOS_JUNTOS, async (ct) => {
    // A trava dura até o e-mail ficar registrado: a rodada que chega junto não manda outro
    const r = await prisma.$transaction(async (tx) => {
      const [{ livre }] = await tx.$queryRaw<{ livre: boolean }[]>`SELECT pg_try_advisory_xact_lock(hashtext(${`detalhes-contrato:${ct.id}`})) AS livre`;
      return livre ? enviarDoContrato(ct, agora) : "jaEnviados" as const;
    }, { timeout: 60_000, maxWait: 10_000 }).catch((e) => { console.error("[contratos] detalhes da cobrança", ct.id, e); return "falhas" as const; });
    resumo[r]++;
    if (r === "falhas") await falhaNaRotina(ct.empresaId, new Error("O e-mail com os detalhes da cobrança não saiu."));
  });
  return resumo;
}

async function enviarDoContrato(ct: { id: string; empresaId: string; inicio: Date; ateODia: Date | null }, agora: Date): Promise<Exclude<keyof ResumoDetalhes, "contratos">> {
  // A cobrança em aberto do contrato (a parcela, não o lançamento parcelado) que vence primeiro
  const conta = await prisma.contaReceber.findFirst({
    where: { empresaId: ct.empresaId, excluidaEm: null, status: ABERTA, OR: [{ contratoId: ct.id }, { lancamento: { contratoId: ct.id } }] },
    orderBy: [{ dataVencimento: "asc" }, { parcelaNumero: "asc" }, { criadoEm: "asc" }],
    select: { id: true, boletoStatus: true, atualizadoEm: true, status: true, valor: true, valorRecebido: true, dataVencimento: true, cliente: { select: { id: true, nome: true, nomeFantasia: true, cpfCnpj: true } } },
  });
  // Em atraso, só a cobrança que já estava assim no dia: a liberada depois não teria saído nele
  if (!conta || (ct.ateODia && conta.atualizadoEm >= ct.ateODia)) return "semCobranca";
  // O depósito de mesmo valor já está no extrato, sem conciliar: o cliente pode ter pago
  if (conta.cliente && conta.dataVencimento && (await emConciliacao(ct.empresaId, [parcelaCobrada({ ...conta, cliente: conta.cliente }, saldoDaConta(conta))], agora)).size) return "semCobranca";
  // Sem boleto, os detalhes são o mesmo lembrete da régua: o que saiu ontem ou anteontem já disse
  const desde = conta.boletoStatus === "EMITIDO" ? ct.inicio : new Date(ct.inicio.getTime() - 2 * 86_400_000);
  const ja = await prisma.emailLog.findFirst({
    where: { empresaId: ct.empresaId, referenciaId: conta.id, referenciaTipo: "ContaReceber", ...JA_SAIU, enviadoEm: { gte: desde } },
    select: { id: true },
  });
  if (ja) return "jaEnviados";
  const r = await (conta.boletoStatus === "EMITIDO" ? enviarBoleto(conta.id) : enviarLembreteVencimento(conta.id))
    .catch((e) => ({ ok: false, erro: (e as Error)?.message }));
  if (r.ok) return "enviados";
  console.warn("[contratos] e-mail com os detalhes da cobrança não saiu", ct.id, r.erro);
  return "falhas";
}
