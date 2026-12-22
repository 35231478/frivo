/**
 * COBRANÇA C2 — a régua de cobrança no banco: a configuração da empresa, os clientes fora da régua, a prévia do dia
 * (o que a rotina mandaria hoje) e a rotina diária que manda os lembretes por e-mail (lib/financeiro/regua-cobranca).
 * Sempre pela empresa (multiempresa); nada de boleto muda (o e-mail só leva o link do boleto que já existe).
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hojeDiaCivil, diasAteDiaCivil, partesBR } from "@/lib/fuso";
import { saldoDaConta } from "@/lib/financeiro/parcelas";
import { registrarEventoCR } from "@/lib/financeiro/conta-receber-server";
import { emailConfigAtiva, enviarLembreteRegua, getEmailsCobranca } from "@/lib/email";
import { empresasComModulo } from "@/lib/modulos/servidor";
import {
  chaveLembrete, decidirLembrete, detalheDoLembrete, faixaDeVencimentos, lerMaxEnvios, lerRegua, type CanalRegua,
} from "@/lib/financeiro/regua-cobranca";

export interface ConfigRegua { ativa: boolean; dias: number[]; maxEnvios: number }

export async function configRegua(empresaId: string): Promise<ConfigRegua> {
  const c = await prisma.configuracao.findUnique({
    where: { empresaId }, select: { reguaCobrancaAtiva: true, reguaCobrancaDias: true, reguaCobrancaMaxEnvios: true },
  });
  return { ativa: !!c?.reguaCobrancaAtiva, dias: lerRegua(c?.reguaCobrancaDias), maxEnvios: lerMaxEnvios(c?.reguaCobrancaMaxEnvios) };
}

export async function salvarConfigRegua(empresaId: string, c: ConfigRegua): Promise<ConfigRegua> {
  const data = { reguaCobrancaAtiva: c.ativa, reguaCobrancaDias: [...c.dias].sort((a, b) => a - b), reguaCobrancaMaxEnvios: c.maxEnvios };
  await prisma.configuracao.upsert({ where: { empresaId }, update: data, create: { empresaId, ...data } });
  return configRegua(empresaId);
}

export async function clientesForaDaRegua(empresaId: string) {
  return prisma.cliente.findMany({
    where: { empresaId, reguaCobrancaAtiva: false }, orderBy: { nome: "asc" },
    select: { id: true, nome: true, nomeFantasia: true },
  });
}

/** Tira o cliente da régua ou põe de volta. Cliente de outra empresa: nada muda (devolve false). */
export async function definirClienteNaRegua(empresaId: string, clienteId: string, ativa: boolean): Promise<boolean> {
  const r = await prisma.cliente.updateMany({ where: { id: clienteId, empresaId }, data: { reguaCobrancaAtiva: ativa } });
  return r.count > 0;
}

const CANAL: CanalRegua = "EMAIL";

/** As parcelas em aberto, com saldo, do cliente na régua, cujo vencimento pode ter etapa hoje */
async function candidatas(empresaId: string, cfg: ConfigRegua, agora: Date) {
  const f = faixaDeVencimentos(cfg.dias);
  const contas = await prisma.contaReceber.findMany({
    where: {
      empresaId, status: { in: ["A_RECEBER", "ATRASADO"] }, excluidaEm: null, perdaEm: null,
      dataVencimento: { gte: hojeDiaCivil(agora, f.de), lte: hojeDiaCivil(agora, f.ate) },
      cliente: { reguaCobrancaAtiva: true },
    },
    orderBy: [{ dataVencimento: "asc" }, { numero: "asc" }],
    select: {
      id: true, numero: true, descricao: true, valor: true, valorRecebido: true, status: true, dataVencimento: true,
      cliente: { select: { id: true, nome: true, nomeFantasia: true, email: true, emailsFaturamento: true, emailReceberLembretes: true } },
      lembretesCobranca: { where: { canal: CANAL }, select: { etapa: true, status: true } },
    },
  });
  return contas
    .filter((c) => saldoDaConta(c) > 0)
    .map((c) => {
      const atraso = -(diasAteDiaCivil(c.dataVencimento, agora) ?? 0);
      const enviadas = c.lembretesCobranca.filter((l) => l.status === "ENVIADO").map((l) => l.etapa);
      return { conta: c, atraso, decisao: decidirLembrete({ regua: cfg.dias, maxEnvios: cfg.maxEnvios, atraso, enviadas }) };
    });
}

export interface ItemPrevia {
  contaId: string; numero: string; descricao: string; cliente: string; vencimento: string; saldo: number; etapa: number;
  para: string[]; motivo: string | null;
}

/** O que a rotina mandaria hoje (a tela mostra antes de ligar e enquanto ligada) */
export async function previaDoDia(empresaId: string, agora = new Date()): Promise<ItemPrevia[]> {
  const cfg = await configRegua(empresaId);
  const itens: ItemPrevia[] = [];
  for (const { conta: c, decisao } of await candidatas(empresaId, cfg, agora)) {
    if (!("etapa" in decisao) || "motivo" in decisao) continue;
    const para = c.cliente.emailReceberLembretes ? await getEmailsCobranca(c.cliente) : [];
    itens.push({
      contaId: c.id, numero: c.numero, descricao: c.descricao, cliente: c.cliente.nomeFantasia || c.cliente.nome,
      vencimento: c.dataVencimento!.toISOString().slice(0, 10), saldo: saldoDaConta(c), etapa: decisao.etapa, para,
      motivo: !c.cliente.emailReceberLembretes ? "O cliente não recebe lembretes por e-mail" : para.length ? null : "Sem e-mail de cobrança no cliente",
    });
  }
  return itens;
}

export type ResumoRegua = { empresas: number; enviados: number; semDestinatario: number; falhas: number; outroEmailHoje: number };

const ehChaveRepetida = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

/** Reserva a etapa (uma vez só, mesmo com duas rotinas ao mesmo tempo); a que falhou antes pode tentar de novo */
async function reservar(empresaId: string, contaReceberId: string, etapa: number): Promise<boolean> {
  const chave = chaveLembrete(contaReceberId, CANAL, etapa);
  const ja = await prisma.cobrancaLembrete.findUnique({ where: { chave }, select: { status: true } });
  if (ja) {
    const r = await prisma.cobrancaLembrete.updateMany({ where: { chave, status: { in: ["ERRO", "SEM_DESTINATARIO"] } }, data: { status: "ENVIANDO", erro: null } });
    return r.count > 0;
  }
  try {
    await prisma.cobrancaLembrete.create({ data: { empresaId, contaReceberId, canal: CANAL, etapa, chave, status: "ENVIANDO" } });
    return true;
  } catch (e) {
    if (ehChaveRepetida(e)) return false; // outra rotina reservou ao mesmo tempo
    throw e;
  }
}

/**
 * A rotina diária: em cada empresa com a régua ligada, o módulo Financeiro e o e-mail transacional ativo, manda o
 * lembrete da etapa de hoje de cada parcela. Idempotente (a chave do lembrete). Se a parcela já recebeu outro e-mail
 * hoje (o boleto, os detalhes do contrato), o lembrete fica para amanhã (dentro da janela da etapa).
 */
export async function processarReguaCobranca(o: { agora?: Date; empresaId?: string } = {}): Promise<ResumoRegua> {
  const agora = o.agora ?? new Date();
  const p = partesBR(agora);
  const inicioDoDia = new Date(Date.UTC(p.ano, p.mes, p.dia, 3)); // meia-noite em Brasília
  const ligadas = await prisma.configuracao.findMany({
    where: { reguaCobrancaAtiva: true, ...(o.empresaId ? { empresaId: o.empresaId } : {}) }, select: { empresaId: true },
  });
  const comFinanceiro = await empresasComModulo(ligadas.map((c) => c.empresaId), "financeiro");
  const resumo: ResumoRegua = { empresas: 0, enviados: 0, semDestinatario: 0, falhas: 0, outroEmailHoje: 0 };

  for (const empresaId of comFinanceiro) {
    if (!(await emailConfigAtiva(empresaId))) continue;
    resumo.empresas++;
    const cfg = await configRegua(empresaId);
    for (const { conta, decisao } of await candidatas(empresaId, cfg, agora)) {
      if ("motivo" in decisao) continue;
      try {
        const outro = await prisma.emailLog.count({ where: { empresaId, referenciaId: conta.id, status: "ENVIADO", enviadoEm: { gte: inicioDoDia } } });
        if (outro) { resumo.outroEmailHoje++; continue; }
        if (!(await reservar(empresaId, conta.id, decisao.etapa))) continue;
        const chave = chaveLembrete(conta.id, CANAL, decisao.etapa);
        const r = await enviarLembreteRegua(conta.id, decisao.etapa);
        if (r.ok) {
          const para = [r.para, ...(r.cc ?? [])].filter(Boolean).join(", ");
          await prisma.cobrancaLembrete.update({ where: { chave }, data: { status: "ENVIADO", para } });
          await registrarEventoCR({ empresaId, contaReceberId: conta.id, tipo: "COBRANCA_ENVIADA", detalhe: detalheDoLembrete(decisao.etapa, CANAL, para), usuarioId: null });
          resumo.enviados++;
        } else {
          const sem = "semDestinatario" in r && r.semDestinatario;
          await prisma.cobrancaLembrete.update({ where: { chave }, data: { status: sem ? "SEM_DESTINATARIO" : "ERRO", erro: r.erro ?? null } });
          if (sem) resumo.semDestinatario++; else resumo.falhas++;
        }
      } catch (e) {
        console.error("[regua-cobranca]", empresaId, conta.id, e);
        resumo.falhas++;
      }
    }
  }
  return resumo;
}
