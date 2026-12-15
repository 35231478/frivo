/**
 * Contratos PR2b ("Enviar os detalhes por e-mail no dia X", como no CA): no dia do mês escolhido no contrato, a rotina
 * diária manda ao cliente, por e-mail, os detalhes da cobrança em aberto do contrato — a que vence primeiro (a atrasada
 * antes da que vai vencer). Reusa os e-mails que já existem: com boleto, o e-mail do boleto (linha digitável, PDF, Pix);
 * sem boleto, o lembrete de vencimento (valor, vencimento, descrição). As preferências do cliente valem como sempre.
 * Dia 29, 30 ou 31 em mês mais curto: sai no último dia do mês. Uma vez por dia (rodar de novo no mesmo dia não reenvia).
 * Só com os módulos Financeiro e Contratos ligados (a mesma regra da rotina de faturamento).
 */
import { prisma } from "@/lib/prisma";
import { partesBR } from "@/lib/fuso";
import { enviarBoleto, enviarLembreteVencimento } from "@/lib/email";
import { empresasComModulo } from "@/lib/modulos/servidor";

const ABERTA = { in: ["A_RECEBER", "ATRASADO"] as ("A_RECEBER" | "ATRASADO")[] };

/** O dia do e-mail que cai HOJE: o próprio dia; no último dia do mês, também os dias que o mês não tem */
export function filtroDiaDoEmail(hoje: { ano: number; mes: number; dia: number }) {
  const ultimo = new Date(Date.UTC(hoje.ano, hoje.mes, 0)).getUTCDate();
  return hoje.dia >= ultimo ? { gte: hoje.dia } : hoje.dia;
}

export type ResumoDetalhes = { contratos: number; enviados: number; semCobranca: number; jaEnviados: number; falhas: number };

export async function enviarDetalhesDoDia(o: { agora?: Date; empresaId?: string } = {}): Promise<ResumoDetalhes> {
  const agora = o.agora ?? new Date();
  const p = partesBR(agora);
  const hoje = { ano: p.ano, mes: p.mes + 1, dia: p.dia };
  // Começo do dia em Brasília (UTC-3), para "já mandou hoje"
  const inicioDoDia = new Date(Date.UTC(p.ano, p.mes, p.dia, 3));

  const todos = await prisma.contrato.findMany({
    where: { ...(o.empresaId ? { empresaId: o.empresaId } : {}), status: "ATIVO", emailDetalhesDia: filtroDiaDoEmail(hoje) },
    select: { id: true, empresaId: true },
  });
  const ligadas = new Set(await empresasComModulo(await empresasComModulo([...new Set(todos.map((c) => c.empresaId))], "financeiro"), "contratos"));
  const contratos = todos.filter((c) => ligadas.has(c.empresaId));
  const resumo: ResumoDetalhes = { contratos: contratos.length, enviados: 0, semCobranca: 0, jaEnviados: 0, falhas: 0 };

  for (const ct of contratos) {
    // A cobrança em aberto do contrato (a parcela, não o lançamento parcelado) que vence primeiro
    const conta = await prisma.contaReceber.findFirst({
      where: { empresaId: ct.empresaId, excluidaEm: null, status: ABERTA, OR: [{ contratoId: ct.id }, { lancamento: { contratoId: ct.id } }] },
      orderBy: [{ dataVencimento: "asc" }, { parcelaNumero: "asc" }, { criadoEm: "asc" }],
      select: { id: true, boletoStatus: true },
    });
    if (!conta) { resumo.semCobranca++; continue; }
    const ja = await prisma.emailLog.findFirst({
      where: { empresaId: ct.empresaId, referenciaId: conta.id, referenciaTipo: "ContaReceber", status: "ENVIADO", enviadoEm: { gte: inicioDoDia } },
      select: { id: true },
    });
    if (ja) { resumo.jaEnviados++; continue; }
    const r = await (conta.boletoStatus === "EMITIDO" ? enviarBoleto(conta.id) : enviarLembreteVencimento(conta.id))
      .catch((e) => ({ ok: false, erro: (e as Error)?.message }));
    if (r.ok) resumo.enviados++;
    else { resumo.falhas++; console.warn("[contratos] e-mail com os detalhes da cobrança não saiu", ct.id, r.erro); }
  }
  return resumo;
}
