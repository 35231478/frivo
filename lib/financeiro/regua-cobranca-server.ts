/**
 * COBRANÇA C2 — a régua de cobrança no banco: a configuração da empresa, os clientes fora da régua, a prévia do dia
 * (o que a rotina mandaria hoje) e a rotina diária que manda os lembretes por e-mail (lib/financeiro/regua-cobranca).
 * C3: o mesmo motor, por canal: e-mail e WhatsApp (lib/financeiro/regua-whatsapp-server). Cada canal tem a sua etapa,
 * o seu limite e o seu histórico; um não espera o outro.
 * Sempre pela empresa (multiempresa); nada de boleto muda (o e-mail só leva o link do boleto que já existe).
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ficouParaDepois, filaDoDia, temTempo } from "@/lib/rotinas/tempo";
import { chaveDiaCivil, hojeDiaCivil, diasAteDiaCivil, partesBR } from "@/lib/fuso";
import { saldoDaConta } from "@/lib/financeiro/parcelas";
import { MAX_DIAS_LEMBRETE } from "@/lib/financeiro/renegociacao";
import { bancosSemResposta, conferirAntesDeCobrar, type AntesDeCobrar } from "@/lib/financeiro/conferir-antes-de-cobrar-server";
import { registrarEventoCR } from "@/lib/financeiro/conta-receber-server";
import { emailConfigAtiva, enviarLembreteRegua, getEmailsCobranca } from "@/lib/email";
import { empresasComModulo } from "@/lib/modulos/servidor";
import {
  chaveLembrete, decidirSemDomingo, detalheDoLembrete, lembreteDoVencimento, faixaDeVencimentos, lerMaxEnvios, lerRegua, type CanalRegua, type ConfigReguaWhatsapp,
  MSG_REGUA,
} from "@/lib/financeiro/regua-cobranca";
import { canalWhatsapp, destinatariosWhatsapp, enviarLembreteWhatsapp, modeloDaEtapaNoCanal } from "@/lib/financeiro/regua-whatsapp-server";
import { emConciliacao, parcelaCobrada } from "@/lib/financeiro/em-conciliacao-server";
import { formatarTelefone } from "@/lib/whatsapp/telefone";
import { diaDaSemanaBR } from "@/lib/mensagens/horario";
import { acertoNaRotina, falhaNaRotina, soAtivas, soEmUso } from "@/lib/rotinas/servidor";

export interface ConfigRegua { ativa: boolean; dias: number[]; maxEnvios: number; whatsapp: ConfigReguaWhatsapp }

export async function configRegua(empresaId: string): Promise<ConfigRegua> {
  const c = await prisma.configuracao.findUnique({
    where: { empresaId },
    select: {
      reguaCobrancaAtiva: true, reguaCobrancaDias: true, reguaCobrancaMaxEnvios: true,
      reguaWhatsappAtivo: true, reguaWhatsappModeloAntesId: true, reguaWhatsappModeloAtrasoId: true,
    },
  });
  return {
    ativa: !!c?.reguaCobrancaAtiva, dias: lerRegua(c?.reguaCobrancaDias), maxEnvios: lerMaxEnvios(c?.reguaCobrancaMaxEnvios),
    whatsapp: { ativo: !!c?.reguaWhatsappAtivo, modeloAntesId: c?.reguaWhatsappModeloAntesId ?? null, modeloAtrasoId: c?.reguaWhatsappModeloAtrasoId ?? null },
  };
}

/** Salva a régua. Sem `whatsapp` (quem chama só mexe no e-mail), o WhatsApp da régua fica como está. */
export async function salvarConfigRegua(empresaId: string, c: Omit<ConfigRegua, "whatsapp"> & { whatsapp?: ConfigReguaWhatsapp }): Promise<ConfigRegua> {
  const data = {
    reguaCobrancaAtiva: c.ativa, reguaCobrancaDias: [...c.dias].sort((a, b) => a - b), reguaCobrancaMaxEnvios: c.maxEnvios,
    ...(c.whatsapp ? {
      reguaWhatsappAtivo: c.whatsapp.ativo, reguaWhatsappModeloAntesId: c.whatsapp.modeloAntesId, reguaWhatsappModeloAtrasoId: c.whatsapp.modeloAtrasoId,
    } : {}),
  };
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

/** As parcelas em aberto, com saldo, do cliente na régua, cujo vencimento pode ter etapa hoje (decididas por canal) */
async function candidatas(empresaId: string, cfg: ConfigRegua, agora: Date, canal: CanalRegua) {
  const f = faixaDeVencimentos(cfg.dias);
  const contas = await prisma.contaReceber.findMany({
    where: {
      empresaId, status: { in: ["A_RECEBER", "ATRASADO"] }, excluidaEm: null, perdaEm: null,
      // Caçada da cobrança K-3: o boleto que o banco deu por pago e a baixa não entrou ("Boleto com problema") não é
      // cobrado: o cliente pagou (sem boleto, o campo é nulo: o OR mantém essas)
      OR: [{ boletoStatus: null }, { boletoStatus: { not: "PAGO" } }],
      dataVencimento: { gte: hojeDiaCivil(agora, f.de), lte: hojeDiaCivil(agora, Math.max(f.ate, 1)) }, // o de amanhã entra: sábado cobre o domingo
      cliente: { reguaCobrancaAtiva: true },
    },
    orderBy: [{ dataVencimento: "asc" }, { numero: "asc" }],
    select: {
      id: true, numero: true, descricao: true, valor: true, valorRecebido: true, status: true, dataVencimento: true,
      cliente: { select: { id: true, nome: true, nomeFantasia: true, cpfCnpj: true, email: true, emailsFaturamento: true, emailReceberLembretes: true, whatsappFaturamento: true } },
      lembretesCobranca: { where: { canal }, select: { etapa: true, status: true, chave: true } },
      formaPagamento: true, boletoStatus: true, boletoBanco: true,
    },
  });
  const comSaldo = contas
    // O filtro já exige o cliente na régua; o flatMap só diz isso para o tipo
    .flatMap((c) => (c.cliente ? [{ ...c, cliente: c.cliente }] : []))
    .filter((c) => saldoDaConta(c) > 0);
  const seguras = await emConciliacao(empresaId, comSaldo.map((c) => parcelaCobrada(c, saldoDaConta(c))), agora);
  return comSaldo.map((c) => ({ ...c, emConciliacao: seguras.get(c.id) ?? null }))
    .map((c) => {
      const atraso = -(diasAteDiaCivil(c.dataVencimento, agora) ?? 0);
      // K-6: só contam as etapas do vencimento atual (a data mudou: a régua recomeça)
      const vencAtual = chaveDiaCivil(c.dataVencimento!);
      const enviadas = c.lembretesCobranca.filter((l) => l.status === "ENVIADO" && lembreteDoVencimento(l.chave, vencAtual)).map((l) => l.etapa);
      return { conta: c, atraso, decisao: decidirSemDomingo({ regua: cfg.dias, maxEnvios: cfg.maxEnvios, atraso, enviadas, diaSemana: diaDaSemanaBR(agora) }) };
    });
}

export interface ItemPrevia {
  contaId: string; numero: string; descricao: string; cliente: string; vencimento: string; saldo: number; etapa: number;
  canal: CanalRegua; para: string[]; motivo: string | null;
}

const MSG_SEM_WHATSAPP = "Sem WhatsApp de cobrança nem contato com o Financeiro por WhatsApp";
/**
 * Caçada FI-10: a tela promete "o que a rotina de hoje manda (ou mandou, se já rodou)", mas o que já saiu era tirado da
 * lista, e depois das 9h30 ela ficava vazia. O lembrete da etapa já enviado continua na lista, com este aviso
 */
export const MSG_JA_ENVIADO = "Já enviado";
/** A parcela com entrada de mesmo valor no extrato, ainda sem conciliar: o cliente pode ter pago (./em-conciliacao) */
export const msgEmConciliacao = (dia: string) => `Entrada de mesmo valor em ${dia.slice(8)}/${dia.slice(5, 7)} aguarda conciliação`;
/** O banco não respondeu: não dá para saber se o boleto foi pago, e o lembrete espera (dentro da janela da etapa) */
export const MSG_ESPERA_BANCO = "O banco não respondeu. O lembrete espera a conferência do boleto";
const jaEnviado = (d: object) => "motivo" in d && d.motivo === "JA_ENVIADA";
/** A etapa que a prévia mostra: a do lembrete de hoje ou a que já saiu hoje; null = não entra */
const etapaNaPrevia = (d: { etapa: number } | { motivo: string; etapa?: number }) =>
  ("motivo" in d && !jaEnviado(d)) || d.etapa === undefined ? null : d.etapa;

/** O que a rotina mandaria hoje (a tela mostra antes de ligar e enquanto ligada): o e-mail e, se ligado, o WhatsApp */
export async function previaDoDia(empresaId: string, agora = new Date()): Promise<ItemPrevia[]> {
  const cfg = await configRegua(empresaId), semResposta = await bancosSemResposta(empresaId);
  const esperaBanco = (c: { boletoStatus: string | null; boletoBanco: string | null }) => (c.boletoStatus === "EMITIDO" && semResposta(c.boletoBanco) ? MSG_ESPERA_BANCO : null);
  const itens: ItemPrevia[] = [];
  const base = (c: Awaited<ReturnType<typeof candidatas>>[number]["conta"], etapa: number, canal: CanalRegua) => ({
    contaId: c.id, numero: c.numero, descricao: c.descricao, cliente: c.cliente.nomeFantasia || c.cliente.nome,
    vencimento: c.dataVencimento!.toISOString().slice(0, 10), saldo: saldoDaConta(c), etapa, canal,
  });
  for (const { conta: c, decisao } of await candidatas(empresaId, cfg, agora, "EMAIL")) {
    const etapa = etapaNaPrevia(decisao);
    if (etapa === null) continue;
    const para = c.cliente.emailReceberLembretes ? await getEmailsCobranca(c.cliente) : [];
    itens.push({
      ...base(c, etapa, "EMAIL"), para,
      // A prévia mostra o que sairia; com o e-mail da régua desligado, diz por que não sai (o WhatsApp liga à parte)
      motivo: jaEnviado(decisao) ? MSG_JA_ENVIADO : c.emConciliacao ? msgEmConciliacao(c.emConciliacao)
        : !cfg.ativa ? MSG_REGUA.emailDesligado
        : !c.cliente.emailReceberLembretes ? "O cliente não recebe lembretes por e-mail" : para.length ? esperaBanco(c) : "Sem e-mail de cobrança no cliente",
    });
  }
  if (cfg.whatsapp.ativo) {
    const canal = await canalWhatsapp(empresaId, cfg.whatsapp);
    for (const { conta: c, decisao } of await candidatas(empresaId, cfg, agora, "WHATSAPP")) {
      const etapa = etapaNaPrevia(decisao);
      if (etapa === null) continue;
      const modelo = canal.ok ? modeloDaEtapaNoCanal(canal, cfg.whatsapp, etapa) : canal.motivo;
      const para = (await destinatariosWhatsapp(c.cliente)).map(formatarTelefone);
      itens.push({
        ...base(c, etapa, "WHATSAPP"), para,
        motivo: jaEnviado(decisao) ? MSG_JA_ENVIADO : c.emConciliacao ? msgEmConciliacao(c.emConciliacao) : typeof modelo === "string" ? modelo : para.length ? esperaBanco(c) : MSG_SEM_WHATSAPP,
      });
    }
  }
  return itens.sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.numero.localeCompare(b.numero) || a.canal.localeCompare(b.canal));
}

export type ResumoRegua = {
  empresas: number; enviados: number; semDestinatario: number; falhas: number; outroEmailHoje: number;
  /** Pagas no banco e ainda sem baixa na hora do lembrete: a baixa entrou e nada saiu */
  pagasNoBanco: number;
  /** C3: os lembretes por WhatsApp (as empresas com o WhatsApp da régua pronto para mandar) */
  whatsapp: { empresas: number; enviados: number; semDestinatario: number; falhas: number };
};

/** O vencimento da parcela na chave do lembrete (K-6) */
const venc = (c: { dataVencimento: Date | null }) => chaveDiaCivil(c.dataVencimento!);
/**
 * Depois deste tempo, o lembrete que ficou em ENVIANDO é tido como interrompido e pode sair de novo. Vale a janela
 * maior das duas frentes (K-10: 1 h; Rotinas: 30 min): menos risco de o mesmo lembrete sair duas vezes
 */
export const ENVIANDO_PRESO_MS = 60 * 60 * 1000;

/** Fica no lembrete que saiu do sistema sem a resposta do provedor (a rotina ou a conexão caiu no meio) */
export const MSG_SEM_CONFIRMACAO = "Entrega não confirmada: o envio foi interrompido.";

/** As contas com lembrete programado cujo dia pode ser hoje (do vencimento de hoje em diante) */
const ondeProgramado = (agora: Date) => ({
  lembreteDiasAntes: { not: null }, status: { in: ["A_RECEBER", "ATRASADO"] }, excluidaEm: null, perdaEm: null,
  AND: [{ OR: [{ boletoStatus: null }, { boletoStatus: { not: "PAGO" } }] }],
  dataVencimento: { gte: hojeDiaCivil(agora, 0), lte: hojeDiaCivil(agora, MAX_DIAS_LEMBRETE) },
  cliente: { reguaCobrancaAtiva: true },
}) satisfies Prisma.ContaReceberWhereInput;

const ehChaveRepetida = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

/** Reserva a etapa (uma vez só, mesmo com duas rotinas ao mesmo tempo); a que falhou antes pode tentar de novo */
async function reservar(empresaId: string, contaReceberId: string, canal: CanalRegua, etapa: number, venc: string): Promise<boolean> {
  const chave = chaveLembrete(contaReceberId, canal, etapa, venc);
  const ja = await prisma.cobrancaLembrete.findUnique({ where: { chave }, select: { status: true, para: true, atualizadoEm: true } });
  // A rotina caiu DEPOIS de entregar ao provedor (o destinatário já estava gravado): o cliente pode ter recebido, e a mesma
  // parcela não sai duas vezes. Fica como enviado, sem confirmação. Caiu antes disso: segue e tenta de novo, abaixo
  if (ja?.status === "ENVIANDO" && ja.para) {
    if (ja.atualizadoEm.getTime() < Date.now() - ENVIANDO_PRESO_MS) await concluir(empresaId, contaReceberId, canal, etapa, venc, { ok: true, para: ja.para, semConfirmacao: true });
    return false;
  }
  if (ja) {
    // Caçada da cobrança K-10 e Rotinas: o ENVIANDO antigo é de uma rotina que caiu no meio (prazo da função estourado,
    // deploy): sem isto, aquela etapa nunca mais saía
    const r = await prisma.cobrancaLembrete.updateMany({
      where: { chave, OR: [{ status: { in: ["ERRO", "SEM_DESTINATARIO"] } }, { status: "ENVIANDO", atualizadoEm: { lt: new Date(Date.now() - ENVIANDO_PRESO_MS) } }] },
      data: { status: "ENVIANDO", erro: null, para: null },
    });
    return r.count > 0;
  }
  try {
    await prisma.cobrancaLembrete.create({ data: { empresaId, contaReceberId, canal, etapa, chave, status: "ENVIANDO" } });
    return true;
  } catch (e) {
    if (ehChaveRepetida(e)) return false; // outra rotina reservou ao mesmo tempo
    throw e;
  }
}

/** Marca que a mensagem vai ser entregue ao provedor agora (dali em diante, ela pode ter saído) */
const saindo = (contaReceberId: string, canal: CanalRegua, etapa: number, venc: string) => (para: string) =>
  prisma.cobrancaLembrete.update({ where: { chave: chaveLembrete(contaReceberId, canal, etapa, venc) }, data: { para } });

/** Deu erro no meio do envio: o lembrete reservado vira ERRO (tenta de novo amanhã, dentro da janela), não fica preso */
async function liberar(contaReceberId: string, canal: CanalRegua, etapa: number, venc: string, e: unknown) {
  await prisma.cobrancaLembrete.updateMany({
    where: { chave: chaveLembrete(contaReceberId, canal, etapa, venc), status: "ENVIANDO", para: null },
    data: { status: "ERRO", erro: e instanceof Error ? e.message.slice(0, 500) : "Erro inesperado no envio." },
  }).catch(() => {});
}

/** O lembrete reservado deu certo ou não: grava o resultado e, se saiu, a linha no histórico da parcela */
async function concluir(empresaId: string, contaReceberId: string, canal: CanalRegua, etapa: number, venc: string, r: { ok: true; para: string; semConfirmacao?: boolean } | { ok: false; erro?: string; semDestinatario?: boolean }) {
  const chave = chaveLembrete(contaReceberId, canal, etapa, venc);
  if (r.ok) {
    await prisma.cobrancaLembrete.update({ where: { chave }, data: { status: "ENVIADO", para: r.para, erro: r.semConfirmacao ? MSG_SEM_CONFIRMACAO : null } });
    await registrarEventoCR({ empresaId, contaReceberId, tipo: "COBRANCA_ENVIADA", detalhe: `${detalheDoLembrete(etapa, canal, r.para)}${r.semConfirmacao ? ". Entrega não confirmada" : ""}`, usuarioId: null });
    return "enviado" as const;
  }
  await prisma.cobrancaLembrete.update({ where: { chave }, data: { status: r.semDestinatario ? "SEM_DESTINATARIO" : "ERRO", erro: r.erro ?? null, para: null } });
  return r.semDestinatario ? ("semDestinatario" as const) : ("falha" as const);
}

/**
 * A rotina diária: em cada empresa com a régua ligada e o módulo Financeiro, manda o lembrete da etapa de hoje de cada
 * parcela, por canal. E-mail: com o e-mail transacional ativo; se a parcela já recebeu outro e-mail hoje (o boleto, os
 * detalhes do contrato), o lembrete fica para amanhã (dentro da janela da etapa). WhatsApp (C3): com o WhatsApp da
 * régua ligado, o módulo, o número conectado e o modelo da etapa escolhido. Idempotente (a chave do lembrete).
 */
export async function processarReguaCobranca(o: { agora?: Date; empresaId?: string } = {}): Promise<ResumoRegua> {
  const agora = o.agora ?? new Date();
  const p = partesBR(agora);
  const inicioDoDia = new Date(Date.UTC(p.ano, p.mes, p.dia, 3)); // meia-noite em Brasília
  const ligadas = await prisma.configuracao.findMany({
    // E-mail e WhatsApp ligam cada um sozinho (como no Conta Azul): a empresa entra se um dos dois estiver ligado
    where: { OR: [{ reguaCobrancaAtiva: true }, { reguaWhatsappAtivo: true }], ...(o.empresaId ? { empresaId: o.empresaId } : {}) }, select: { empresaId: true },
  });
  // O lembrete programado numa conta (renegociação) sai mesmo com a régua da empresa desligada
  const programadas = await prisma.contaReceber.findMany({
    where: { ...ondeProgramado(agora), ...(o.empresaId ? { empresaId: o.empresaId } : {}) }, distinct: ["empresaId"], select: { empresaId: true },
  });
  const comRegua = new Set(ligadas.map((c) => c.empresaId));
  const comFinanceiro = await empresasComModulo(await soEmUso([...comRegua, ...programadas.map((c) => c.empresaId)], agora), "financeiro");
  const ultimoErro = new Map<string, string>();
  const conferidas = new Map<string, AntesDeCobrar>();
  const resumo: ResumoRegua = { empresas: 0, enviados: 0, semDestinatario: 0, falhas: 0, outroEmailHoje: 0, pagasNoBanco: 0, whatsapp: { empresas: 0, enviados: 0, semDestinatario: 0, falhas: 0 } };

  // Rotinas: empresa inativa fica de fora; a falha de uma empresa (config, consulta, WhatsApp) não para as outras
  for (const empresaId of await filaDoDia(await soAtivas(comFinanceiro))) {
    const antes = { falhas: resumo.falhas + resumo.whatsapp.falhas, enviados: resumo.enviados + resumo.whatsapp.enviados };
    try {
      if (comRegua.has(empresaId)) await reguaDaEmpresa(empresaId);
      await programadosDaEmpresa(empresaId);
    } catch (e) {
      console.error("[regua-cobranca] empresa", empresaId, e);
      await falhaNaRotina(empresaId, e);
      continue;
    }
    if (!temTempo()) continue; // o tempo da parte acabou nesta empresa: ela volta na parte seguinte
    // Todas as tentativas de hoje falharam: aviso ao administrador; alguma saiu, ou nada a mandar: sem aviso
    const falhas = resumo.falhas + resumo.whatsapp.falhas - antes.falhas;
    const enviados = resumo.enviados + resumo.whatsapp.enviados - antes.enviados;
    if (falhas > 0 && enviados === 0) await falhaNaRotina(empresaId, new Error(ultimoErro.get(empresaId) ?? `${falhas} lembretes não saíram.`));
    else await acertoNaRotina(empresaId);
  }
  return resumo;

  /**
   * Pergunta ao banco uma vez por conta, mesmo com e-mail e WhatsApp. Paga: não cobra. Sem resposta: o lembrete fica como
   * falha e tenta de novo no dia seguinte, dentro da janela da etapa.
   */
  async function podeCobrar(empresaId: string, conta: { id: string; dataVencimento: Date | null }, canal: CanalRegua, etapa: number): Promise<boolean> {
    let r = conferidas.get(conta.id);
    if (!r) { r = await conferirAntesDeCobrar(empresaId, conta.id); conferidas.set(conta.id, r); if (r === "PAGA") resumo.pagasNoBanco++; }
    if (r === "SEM_RESPOSTA" && (await reservar(empresaId, conta.id, canal, etapa, venc(conta)))) {
      await concluir(empresaId, conta.id, canal, etapa, venc(conta), { ok: false, erro: `${MSG_ESPERA_BANCO}.` });
      (canal === "EMAIL" ? resumo : resumo.whatsapp).falhas++;
      ultimoErro.set(empresaId, `${MSG_ESPERA_BANCO}.`);
    }
    return r === "COBRAR";
  }

  /** Um lembrete por e-mail, reservado antes (uma vez só) e registrado no histórico da conta */
  async function mandarEmail(empresaId: string, conta: { id: string; dataVencimento: Date | null }, etapa: number, diasAntes = 0) {
    if (!temTempo()) return ficouParaDepois();
    try {
      // Antes do vencimento, o e-mail que a parcela recebeu desde o dia da etapa vale como o lembrete dela: não sai outro
      // no dia seguinte. Do vencimento em diante, só o de hoje segura (o de ontem não era a cobrança do atraso)
      const passados = etapa < 0 ? Math.max(0, -(diasAteDiaCivil(conta.dataVencimento, agora) ?? 0) - etapa) : 0;
      const desde = new Date(inicioDoDia.getTime() - (passados + (etapa < 0 ? diasAntes : 0)) * 86_400_000);
      const outro = await prisma.emailLog.count({ where: { empresaId, referenciaId: conta.id, status: "ENVIADO", enviadoEm: { gte: desde } } });
      if (outro) { resumo.outroEmailHoje++; return; }
      if (!(await podeCobrar(empresaId, conta, "EMAIL", etapa))) return;
      if (!(await reservar(empresaId, conta.id, "EMAIL", etapa, venc(conta)))) return;
      const r = await enviarLembreteRegua(conta.id, etapa, {
        chaveUnica: chaveLembrete(conta.id, "EMAIL", etapa, venc(conta)), antesDeEnviar: saindo(conta.id, "EMAIL", etapa, venc(conta)),
      });
      const fim = await concluir(empresaId, conta.id, "EMAIL", etapa, venc(conta), r.ok
        ? { ok: true, para: [r.para, ...(r.cc ?? [])].filter(Boolean).join(", ") }
        : { ok: false, erro: r.erro, semDestinatario: "semDestinatario" in r && !!r.semDestinatario });
      if (fim === "enviado") resumo.enviados++; else if (fim === "semDestinatario") resumo.semDestinatario++; else { resumo.falhas++; if (!r.ok && r.erro) ultimoErro.set(empresaId, r.erro); }
    } catch (e) {
      console.error("[regua-cobranca]", empresaId, conta.id, e);
      ultimoErro.set(empresaId, e instanceof Error ? e.message : String(e));
      await liberar(conta.id, "EMAIL", etapa, venc(conta), e);
      resumo.falhas++;
    }
  }

  /**
   * O lembrete combinado na renegociação (lembreteDiasAntes da conta), por e-mail e só até o vencimento. A chave é a
   * mesma da régua: a etapa igual não sai duas vezes. O cliente fora da régua não recebe.
   */
  async function programadosDaEmpresa(empresaId: string) {
    const contas = await prisma.contaReceber.findMany({
      where: { ...ondeProgramado(agora), empresaId }, orderBy: [{ dataVencimento: "asc" }, { numero: "asc" }],
      select: {
        id: true, valor: true, valorRecebido: true, status: true, dataVencimento: true, lembreteDiasAntes: true, cliente: { select: { id: true, nome: true, nomeFantasia: true, cpfCnpj: true } },
        lembretesCobranca: { where: { canal: "EMAIL", status: "ENVIADO" }, select: { etapa: true, chave: true } },
      },
    });
    const hoje = contas.flatMap((c) => {
      if (!(saldoDaConta(c) > 0)) return [];
      const vencAtual = chaveDiaCivil(c.dataVencimento!);
      const enviadas = c.lembretesCobranca.filter((l) => lembreteDoVencimento(l.chave, vencAtual)).map((l) => l.etapa);
      // -0 não é um dia da régua: a etapa do dia do vencimento é 0
      const etapa = c.lembreteDiasAntes ? -c.lembreteDiasAntes : 0;
      const d = decidirSemDomingo({ regua: [etapa], maxEnvios: enviadas.length + 1, atraso: -(diasAteDiaCivil(c.dataVencimento, agora) ?? 0) || 0, enviadas, diaSemana: diaDaSemanaBR(agora) });
      return "motivo" in d ? [] : [{ conta: c, etapa: d.etapa }];
    });
    if (!hoje.length || !(await emailConfigAtiva(empresaId))) return;
    const seguras = await emConciliacao(empresaId, hoje.flatMap(({ conta: c }) => (c.cliente ? [parcelaCobrada({ ...c, cliente: c.cliente }, saldoDaConta(c))] : [])), agora);
    for (const { conta, etapa } of hoje) {
      // A régua já lembrou ontem ou anteontem: o lembrete combinado seria o mesmo aviso de novo
      if (!seguras.has(conta.id)) await mandarEmail(empresaId, conta, etapa, 2);
    }
  }

  async function reguaDaEmpresa(empresaId: string) {
    const cfg = await configRegua(empresaId);

    if (cfg.ativa && (await emailConfigAtiva(empresaId))) {
      resumo.empresas++;
      for (const { conta, decisao } of await candidatas(empresaId, cfg, agora, "EMAIL")) {
        if ("motivo" in decisao || conta.emConciliacao) continue;
        await mandarEmail(empresaId, conta, decisao.etapa);
      }
    }

    const canal = await canalWhatsapp(empresaId, cfg.whatsapp);
    if (!canal.ok) return;
    resumo.whatsapp.empresas++;
    for (const { conta, decisao } of await candidatas(empresaId, cfg, agora, "WHATSAPP")) {
      if ("motivo" in decisao || conta.emConciliacao) continue;
      const modelo = modeloDaEtapaNoCanal(canal, cfg.whatsapp, decisao.etapa);
      if (!temTempo()) { ficouParaDepois(); continue; }
      if (typeof modelo === "string") continue; // a etapa sem modelo não sai por WhatsApp (a prévia mostra por quê)
      try {
        if (!(await podeCobrar(empresaId, conta, "WHATSAPP", decisao.etapa))) continue;
        if (!(await reservar(empresaId, conta.id, "WHATSAPP", decisao.etapa, venc(conta)))) continue;
        const fim = await concluir(empresaId, conta.id, "WHATSAPP", decisao.etapa, venc(conta), await enviarLembreteWhatsapp(empresaId, conta.id, modelo, agora, saindo(conta.id, "WHATSAPP", decisao.etapa, venc(conta))));
        if (fim === "enviado") resumo.whatsapp.enviados++; else if (fim === "semDestinatario") resumo.whatsapp.semDestinatario++; else resumo.whatsapp.falhas++;
      } catch (e) {
        console.error("[regua-cobranca:whatsapp]", empresaId, conta.id, e);
        ultimoErro.set(empresaId, e instanceof Error ? e.message : String(e));
        await liberar(conta.id, "WHATSAPP", decisao.etapa, venc(conta), e);
        resumo.whatsapp.falhas++;
      }
    }
  }
}
