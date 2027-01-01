/**
 * Rotina diária de faturamento automático dos contratos: medição → aprovação (PR3-A) → NFS-e → boleto
 * com o e-mail ao cliente (PR3-B).
 * Uma EXECUÇÃO por contrato × competência (único no banco) guarda a etapa, a situação, o erro e as
 * tentativas; a rodada seguinte retoma de onde parou. Travas:
 * - execução única por competência (createMany skipDuplicates sobre o índice único);
 * - "posse" da execução (processando_ate): duas rodadas ao mesmo tempo não processam a mesma;
 * - a medição sai pelo núcleo único (contrato trancado + competência conferida lá dentro);
 * - a NFS-e sai pela emissão de sempre (medição trancada; nota viva não deixa sair outra);
 * - o boleto sai pelo núcleo da conta (conta trancada; conta com boleto ou que não pode receber fica de fora).
 */
import { EMPRESAS_JUNTAS, enquantoDerTempo, inicioDaRodada, juntos, separarPorEmpresa } from "@/lib/rotinas/tempo";
import { prisma } from "@/lib/prisma";
import { JA_SAIU } from "@/lib/email-devolvido";
import { soEmUso } from "@/lib/rotinas/servidor";
import { TEXTO_ITAU_DESLIGADO, boletoItauPodeTerSaido } from "@/lib/bancos/itau";
import { partesBR } from "@/lib/fuso";
import { enviarBoleto, enviarMedicao } from "@/lib/email";
import { cobrancaDoContrato, contaLancadaDoContrato, gerarMedicaoDeContratos } from "@/lib/faturamento/medicao-contrato-server";
import { contratosNaCompetencia } from "@/lib/contratos/troca-repeticao-server";
import { somarMeses } from "@/lib/financeiro/contrato-previsao";
import { MSG_ROTINA_MATERIAIS } from "@/lib/contratos/materiais-campo";
import { aprovarMedicao, marcarEnviada } from "@/lib/faturamento/aprovar-medicao-server";
import { ErroCobrancaMedicao } from "@/lib/financeiro-server";
import {
  aposFalha, competenciaAtrasada, competenciaDevida, DIAS_PARA_RECUPERAR, emailDesligado, etapaAposAprovacao, etapaAposBoleto, etapaAposNf, LEASE_MS, medicaoComNf,
  medicaoJaAprovada, mensagemDeErro, nfseQuandoPago, textoPendenciaNfse,
} from "@/lib/faturamento/rotina-contratos";
import { emitirNotas, ErroEmissao, previaEmissao } from "@/lib/nfse/emissao-server";
import { statusVivo } from "@/lib/nfse/nota";
import { BoletoEmEspera, BoletoRecusado, emitirBoletoDaConta, ErroBoleto, motivoSemBoleto } from "@/lib/financeiro/boleto-server";
import { MSG_VOLTOU_RASCUNHO } from "@/lib/faturamento/desfazer-passo";
import { cobrancasDaMedicao, liberarCobrancasDaMedicao } from "@/lib/financeiro/parcelas-server";
import { empresasComModulo, temModulo } from "@/lib/modulos/servidor";
import { numeroFatura } from "@/lib/faturamento/fatura";

const ABERTAS = ["PENDENTE", "AGUARDANDO", "PENDENCIA"] as const;
const execucaoCompleta = { contrato: { include: { cliente: true } }, medicao: { select: { id: true, numero: true, status: true, nfNumero: true, nfseRascunho: { select: { excluidaEm: true } } } } } as const;

type Execucao = NonNullable<Awaited<ReturnType<typeof carregar>>>;
const carregar = (id: string) => prisma.faturamentoContratoExecucao.findUnique({ where: { id }, include: execucaoCompleta });

async function gravar(id: string, data: Parameters<typeof prisma.faturamentoContratoExecucao.update>[0]["data"]) {
  await prisma.faturamentoContratoExecucao.update({ where: { id }, data });
}
const MSG_NOTA_EXCLUIDA = (numero: string) =>
  `A nota da fatura ${numeroFatura(numero)} foi excluída da lista. Emita a nota pela fatura ou o boleto pela conta a receber.`;
/** Fim da linha: CONCLUIDA (etapa também) ou CANCELADA (com o motivo) */
const encerrar = (id: string, situacao: "CONCLUIDA" | "CANCELADA", erro: string | null = null) =>
  gravar(id, { situacao, erro, proximaTentativa: null, concluidaEm: new Date(), ...(situacao === "CONCLUIDA" ? { etapa: "CONCLUIDA" } : {}) });

/** Um passo da máquina. true = avançou e dá para seguir na mesma rodada */
async function avancar(ex: Execucao, semMensagem: boolean): Promise<boolean> {
  const ct = ex.contrato;
  const { refAno: ano, refMes: mes } = ex;

  if (ex.etapa === "MEDICAO") {
    const ja = await cobrancaDoContrato(prisma, ct.id, ano, mes);
    let medicaoId: string;
    if (ja) {
      // Alguém já cobrou à mão: a medição só deste contrato a rotina adota; a consolidada com outros contratos, não
      if (ja.contratoId !== ct.id) {
        await encerrar(ex.id, "CANCELADA", `Cobrado à mão na fatura ${numeroFatura(ja.numero)}, junto com outros contratos do cliente.`);
        return false;
      }
      medicaoId = ja.id;
    } else {
      if (ct.status !== "ATIVO" || !ct.faturamentoAutomatico) {
        await encerrar(ex.id, "CANCELADA", ct.status !== "ATIVO" ? "O contrato não está ativo. Reative o contrato para cobrar." : "O faturamento automático foi desligado no contrato.");
        return false;
      }
      // QA-32: a mensalidade já está numa conta lançada sem medição (recebida direto ou lançada à mão): não cobra de novo
      const conta = await contaLancadaDoContrato(prisma, ct.id, ano, mes);
      if (conta) { await encerrar(ex.id, "CANCELADA", `Já cobrado na conta ${conta.numero}.`); return false; }
      const [naCompetencia] = await contratosNaCompetencia(prisma, [ct], ano, mes);
      if (!naCompetencia) { await encerrar(ex.id, "CANCELADA", "O mês já está numa cobrança anterior do contrato."); return false; }
      const r = await gerarMedicaoDeContratos({ empresaId: ct.empresaId, cliente: ct.cliente, contratos: [naCompetencia], ano, mes, porContrato: true });
      if (r.status === "sem-itens") { await encerrar(ex.id, "CANCELADA", "O contrato está sem valor de cobrança."); return false; }
      if (r.status === "conta-lancada") { await encerrar(ex.id, "CANCELADA", `Já cobrado na conta ${r.conta.numero}.`); return false; }
      if (r.status === "mes-fechado") { await pendencia(ex, r.erro); return false; }
      if (r.status === "item-faturado") throw new Error("Uma OS do contrato entrou em outra fatura enquanto esta era montada.");
      if (r.status === "ja-cobrado" && r.medicao.contratoId !== ct.id) {
        await encerrar(ex.id, "CANCELADA", `Cobrado à mão na fatura ${numeroFatura(r.medicao.numero)}, junto com outros contratos do cliente.`);
        return false;
      }
      medicaoId = r.medicao.id;
    }
    await gravar(ex.id, { medicaoId, etapa: "APROVACAO", situacao: "PENDENTE", tentativas: 0, erro: null, proximaTentativa: null });
    return true;
  }

  if (ex.etapa === "APROVACAO") {
    const m = ex.medicao;
    if (!m || m.status === "CANCELADA") {
      await encerrar(ex.id, "CANCELADA", m ? `A fatura ${numeroFatura(m.numero)} foi cancelada.` : "A fatura foi excluída.");
      return false;
    }
    if (medicaoJaAprovada(m.status)) {
      const proxima = etapaAposAprovacao(ct);
      if (proxima === "CONCLUIDA") { await encerrar(ex.id, "CONCLUIDA"); return false; }
      await gravar(ex.id, { etapa: proxima, situacao: "PENDENTE", tentativas: 0, erro: null, proximaTentativa: null });
      return true;
    }
    // PJ4.2 (item 17): nada fatura sozinho — a medição em rascunho que leva material de campo espera alguém conferir
    // a prévia e enviar (ou aprovar); depois disso a rotina segue de onde parou
    // CE-07: alguém voltou a fatura a rascunho para corrigir: a rotina espera o novo envio, não manda sozinha
    if (m.status === "RASCUNHO" && ex.erro === MSG_VOLTOU_RASCUNHO && ex.situacao === "PENDENCIA") return false;
    if (m.status === "RASCUNHO" && (await prisma.medicaoItem.count({ where: { medicaoId: m.id, osItemId: { not: null } } })) > 0) {
      if (ex.situacao !== "PENDENCIA" || ex.erro !== MSG_ROTINA_MATERIAIS) await pendencia(ex, MSG_ROTINA_MATERIAIS);
      return false;
    }
    // Alguém conferiu e enviou à mão (a pendência acabou): segue esperando o cliente, sem reenviar
    if ((ex.erro === MSG_ROTINA_MATERIAIS || ex.erro === MSG_VOLTOU_RASCUNHO) && m.status === "AGUARDANDO_APROVACAO" && !ct.aprovacaoAutomatica) {
      await gravar(ex.id, { situacao: "AGUARDANDO", erro: null, tentativas: 0, proximaTentativa: null });
      return false;
    }
    if (ct.aprovacaoAutomatica) {
      // D4: o contrato aprova sozinho (sem esperar o cliente)
      if (m.status === "RASCUNHO") await marcarEnviada(m.id);
      // QA-49/50: sem a conta a receber, nada é aprovado: vira pendência com o motivo (não tenta de novo sozinha)
      const r = await aprovarMedicao(m.id).catch(async (e) => {
        if (!(e instanceof ErroCobrancaMedicao)) throw e;
        await pendencia(ex, e.message);
        return "pendencia" as const;
      });
      if (r === "pendencia") return false;
      if (!r) {
        const agora = await prisma.medicao.findUnique({ where: { id: m.id }, select: { status: true } });
        if (!agora || !medicaoJaAprovada(agora.status)) throw new Error(`A fatura ${numeroFatura(m.numero)} não pôde ser aprovada. Abra a fatura e confira a situação.`);
      }
      return true;
    }
    // Aprovação do cliente: envia (D6: por e-mail) e espera; cada rodada confere de novo. Envia de novo
    // quando a execução volta para a fila ("Tentar de novo" na pendência do e-mail, ou medição adotada já enviada à mão)
    if (m.status === "RASCUNHO" || (m.status === "AGUARDANDO_APROVACAO" && ex.situacao === "PENDENTE")) {
      // Domingo (lib/mensagens/horario): a fatura fica pronta e o e-mail ao cliente sai na rodada de segunda
      if (semMensagem) return false;
      await marcarEnviada(m.id);
      const email = await enviarMedicao(m.id).catch((e) => ({ ok: false, erro: (e as Error)?.message ?? "erro no envio" }));
      await gravar(ex.id, email.ok
        ? { situacao: "AGUARDANDO", erro: null, tentativas: 0, proximaTentativa: null }
        : { situacao: "PENDENCIA", erro: `Enviada para o cliente aprovar, mas o e-mail não saiu: ${email.erro ?? "motivo desconhecido"} Mande o link pela fatura.`, tentativas: 0, proximaTentativa: null });
      return false;
    }
    if (ex.situacao === "PENDENTE") await gravar(ex.id, { situacao: "AGUARDANDO", erro: null, tentativas: 0, proximaTentativa: null });
    return false;
  }

  if (ex.etapa === "NFSE") return etapaNfse(ex);
  if (ex.etapa === "BOLETO") return etapaBoleto(ex);
  return false;
}

/** Esperando alguém de fora (a prefeitura, o pedido de compra, a NF feita à mão): sem tentativa, sem sino */
async function aguardar(ex: Execucao) {
  if (ex.situacao !== "AGUARDANDO" || ex.erro) await gravar(ex.id, { situacao: "AGUARDANDO", erro: null, tentativas: 0, proximaTentativa: null });
}
const pendencia = (ex: Execucao, erro: string) => gravar(ex.id, { situacao: "PENDENCIA", erro, tentativas: 0, proximaTentativa: null });
/** Medição cancelada no meio do caminho: encerra com o motivo. true = encerrou */
async function medicaoCancelada(ex: Execucao) {
  const m = ex.medicao;
  if (m && m.status !== "CANCELADA") return false;
  await encerrar(ex.id, "CANCELADA", m ? `A fatura ${numeroFatura(m.numero)} foi cancelada.` : "A fatura foi excluída.");
  return true;
}

/**
 * Etapa C — NFS-e (chave "Emitir a NFS-e sozinha"). Emite "pelo sistema" com a empresa do contrato,
 * pelo mesmo caminho da tela (pré-validação, ambiente da empresa: Homologação enquanto a Produção não
 * for liberada). Com pendência não emite: vira pendência com o texto e vai pro sino. Nota viva = não
 * emite outra; espera a prefeitura (o aviso do PlugNotas ou a reconciliação trazem a resposta).
 */
async function etapaNfse(ex: Execucao): Promise<boolean> {
  if (await medicaoCancelada(ex)) return false;
  const m = ex.medicao!;
  const ct = ex.contrato;
  const notas = await prisma.notaFiscal.findMany({ where: { medicaoId: m.id }, select: { status: true, motivo: true }, orderBy: { criadoEm: "desc" } });
  // Contratos PR2b: com a NFS-e só quando pago, "paga" não quer dizer "com NF" — a NF é a autorizada ou a registrada à mão
  const quandoPago = nfseQuandoPago(ct);
  const temNf = quandoPago ? !!m.nfNumero?.trim() || notas.some((n) => n.status === "CONCLUIDO") : medicaoComNf(m.status);
  if (temNf) {
    const proxima = etapaAposNf(ct);
    if (proxima === "CONCLUIDA") { await encerrar(ex.id, "CONCLUIDA"); return false; }
    await gravar(ex.id, { etapa: proxima, situacao: "PENDENTE", tentativas: 0, erro: null, proximaTentativa: null });
    return true;
  }
  // "Excluir nota" da linha pronta (24/12): a pessoa tirou a nota; a rotina não emite de novo por conta própria
  if (m.nfseRascunho?.excluidaEm) { await pendencia(ex, MSG_NOTA_EXCLUIDA(m.numero)); return false; }
  // Aprovada, mas o cliente exige o pedido de compra antes da NF: espera o PC
  if (m.status === "AGUARDANDO_PC") { await aguardar(ex); return false; }
  // NFS-e só quando pago: a cobrança já pode ser recebida (liberada sem a NF); a nota espera o pagamento (sem sino)
  if (quandoPago && m.status !== "PAGO") {
    await liberarCobrancasDaMedicao(m.id);
    await aguardar(ex);
    return false;
  }

  if (notas.some((n) => statusVivo(n.status) && n.status !== "CONCLUIDO")) { await aguardar(ex); return false; }
  // Loja de Módulos: NFS-e desligada não emite nota nova (a que já está na prefeitura, acima, a rotina espera).
  // A cobrança segue quando alguém registra a NF à mão na medição — ou religa o módulo e usa "Tentar de novo".
  if (!(await temModulo(ct.empresaId, "fiscal"))) {
    await pendencia(ex, `O módulo NFS-e está desligado: a nota da fatura ${numeroFatura(m.numero)} não sai pelo Frivo. Registre a NF à mão na fatura (ou religue o módulo e use "Tentar de novo").`);
    return false;
  }
  const recusada = notas.find((n) => n.status === "REJEITADO" || n.status === "INTERROMPIDO");
  // Não aceita: não insiste sozinha (sairia recusada de novo); emite outra no "Tentar de novo", depois de corrigir
  if (recusada && ex.situacao !== "PENDENTE") {
    await pendencia(ex, `A prefeitura não aceitou a NFS-e: ${recusada.motivo?.trim().replace(/[.\s]+$/, "") || "sem motivo informado"}. Corrija e use "Tentar de novo".`);
    return false;
  }
  const previa = await previaEmissao(ct.empresaId, m.id);
  if (previa.pendencias.length) { await pendencia(ex, textoPendenciaNfse(previa.pendencias)); return false; }
  if (!previa.grupos.length) {
    // Outra emissão entrou entre a leitura das notas (acima) e a prévia: os itens já estão na nota dela. Espera
    const emAndamento = await prisma.notaFiscal.count({ where: { medicaoId: m.id, status: { in: ["ENVIANDO", "PROCESSANDO"] } } });
    if (emAndamento) { await aguardar(ex); return false; }
    await pendencia(ex, `Nada a emitir na NFS-e da fatura ${numeroFatura(m.numero)}: confira os serviços (e o valor) dos itens.`);
    return false;
  }
  try {
    await emitirNotas({ id: null, empresaId: ct.empresaId }, m.id, { origem: "MEDICAO" });
  } catch (e) {
    if (!(e instanceof ErroEmissao)) throw e;
    if (e.pendencias?.length) { await pendencia(ex, textoPendenciaNfse(e.pendencias)); return false; }
    // Outra emissão desta medição começou agora (a tela, outra rodada): não emite outra, espera
    if (e.status === 409) { await aguardar(ex); return false; }
    throw e;
  }
  await gravar(ex.id, { situacao: "AGUARDANDO", erro: null, tentativas: 0, proximaTentativa: null });
  return true; // confere já: recusa imediata vira pendência
}

/** O e-mail deste boleto já saiu? (o registro de envio da conta depois da emissão) */
async function emailDoBoletoSaiu(c: { id: string; empresaId: string; boletoEmitidoEm: Date | null }) {
  return !!(await prisma.emailLog.findFirst({
    where: { empresaId: c.empresaId, referenciaId: c.id, referenciaTipo: "ContaReceber", ...JA_SAIU, ...(c.boletoEmitidoEm ? { enviadoEm: { gte: c.boletoEmitidoEm } } : {}) },
    select: { id: true },
  }));
}

/**
 * Etapa D — boleto (chave "Emitir e enviar o boleto sozinho"). Depois da NF (a da rotina, a da tela
 * ou a registrada à mão): emite o boleto Inter de cada cobrança da medição que pode receber boleto
 * (A receber/atrasada, sem boleto) e manda ao cliente por e-mail (D6). Já tem boleto = não emite outro.
 */
async function etapaBoleto(ex: Execucao): Promise<boolean> {
  // O Itaú não respondeu e o boleto pode ter saído: só o "Tentar de novo" de uma pessoa emite outro
  if (ex.situacao === "PENDENCIA" && boletoItauPodeTerSaido(ex.erro)) return false;
  if (await medicaoCancelada(ex)) return false;
  const m = ex.medicao!;
  const ct = ex.contrato;
  if (nfseQuandoPago(ct)) {
    // Contratos PR2b: a NFS-e espera o pagamento, então a cobrança é liberada sem ela (o pedido de compra, se exigido, antes)
    if (m.status === "AGUARDANDO_PC") { await aguardar(ex); return false; }
    await liberarCobrancasDaMedicao(m.id);
  } else if (!medicaoComNf(m.status)) { await aguardar(ex); return false; } // a conta só libera com a NF

  const cobrancas = await prisma.contaReceber.findMany({
    where: { ...cobrancasDaMedicao(m.id), empresaId: ct.empresaId, excluidaEm: null, status: { in: ["A_RECEBER", "ATRASADO"] } },
    select: { id: true, numero: true, status: true, boletoId: true, boletoStatus: true },
    orderBy: [{ parcelaNumero: "asc" }, { criadoEm: "asc" }],
  });
  const naoSaiu: string[] = [];
  // Só com as chaves da correção do Inter: o que o banco recusou por dado errado e se alguma ainda espera o banco
  const recusados: string[] = [];
  let esperando = false;
  const emitidas = new Set<string>();
  for (const c of cobrancas.filter((c) => !motivoSemBoleto(c))) {
    try {
      const r = await emitirBoletoDaConta(ct.empresaId, c.id, { usuarioId: null, insistir: ex.situacao === "PENDENTE" });
      emitidas.add(c.id);
      if (!r.email.ok && !emailDesligado(r.email.erro)) naoSaiu.push(`${c.numero}: ${r.email.erro ?? "motivo desconhecido"}`);
    } catch (e) {
      if (!(e instanceof ErroBoleto)) throw e;
      if (e instanceof BoletoEmEspera) { esperando = true; continue; }
      if (boletoItauPodeTerSaido(e.message)) { await pendencia(ex, `O boleto não saiu (${c.numero}: ${e.message}) Depois, use "Tentar de novo".`); return false; }
      if (e instanceof BoletoRecusado) { recusados.push(`${c.numero}: ${e.message}`); continue; }
      if (e.message === TEXTO_ITAU_DESLIGADO) { await pendencia(ex, "O Itaú não está configurado/ativo: o boleto não sai. Configure em Configurações › Integrações bancárias e use \"Tentar de novo\"."); return false; }
      if (e.message.startsWith("Integração com o Banco Inter")) { await pendencia(ex, "O Banco Inter não está configurado/ativo: o boleto não sai. Configure em Configurações › Integrações bancárias e use \"Tentar de novo\"."); return false; }
      if (e.message.startsWith("Já existe um boleto")) continue; // a tela emitiu no meio: não emite outro
      throw e;
    }
  }
  // Boletos que já existiam (de uma rodada anterior): o e-mail deles saiu?
  const comBoleto = await prisma.contaReceber.findMany({
    where: { id: { in: cobrancas.map((c) => c.id).filter((id) => !emitidas.has(id)) }, boletoStatus: "EMITIDO" },
    select: { id: true, numero: true, empresaId: true, boletoEmitidoEm: true },
  });
  if (ex.situacao === "PENDENTE") {
    // "Tentar de novo" depois de um e-mail que não saiu: manda de novo o que ficou sem e-mail
    for (const c of comBoleto) {
      if (await emailDoBoletoSaiu(c)) continue;
      const r = await enviarBoleto(c.id).catch((e) => ({ ok: false, erro: (e as Error)?.message ?? "erro no envio" }));
      if (!r.ok && !emailDesligado(r.erro)) naoSaiu.push(`${c.numero}: ${r.erro ?? "motivo desconhecido"}`);
    }
  } else if (ex.situacao === "PENDENCIA" && !emitidas.size) {
    // A rodada do dia não reenvia sozinha: a pendência fica até o e-mail sair (à mão ou no "Tentar de novo")
    for (const c of comBoleto) if (!(await emailDoBoletoSaiu(c))) return false;
  }
  if (recusados.length) {
    await pendencia(ex, `O boleto não saiu (${recusados.join("; ")}) Corrija e use "Tentar de novo".`);
    return false;
  }
  if (naoSaiu.length) {
    await pendencia(ex, `Boleto emitido, mas o e-mail não saiu (${naoSaiu.join("; ")}). Envie pela conta a receber ou use "Tentar de novo".`);
    return false;
  }
  // A rotina dos boletos (de 15 em 15 minutos) segue o pedido e avança a execução quando ele sair
  if (esperando) { await aguardar(ex); return false; }
  if (etapaAposBoleto(ct) === "NFSE") {
    await gravar(ex.id, { etapa: "NFSE", situacao: "PENDENTE", tentativas: 0, erro: null, proximaTentativa: null });
    return true;
  }
  await encerrar(ex.id, "CONCLUIDA");
  return false;
}

/**
 * A nota da medição mudou (autorizada ou não aceita — pelo aviso do PlugNotas, pela reconciliação ou
 * pela tela): a execução do contrato segue na hora, sem esperar a rodada do dia seguinte.
 */
export async function avancarPelaMedicao(medicaoId: string, agora = new Date()) {
  const ex = await prisma.faturamentoContratoExecucao.findFirst({
    where: { medicaoId, etapa: { in: ["NFSE", "BOLETO"] }, situacao: { in: [...ABERTAS] } },
    select: { id: true, empresaId: true },
  });
  if (!ex) return null;
  // Loja de Módulos: com Financeiro ou Contratos desligado, a execução aberta PAUSA (fica como está; a nota
  // continua registrada) e segue na rodada depois de religar — o aviso da nota nunca vira boleto escondido.
  if (!(await rotinaLigada(ex.empresaId))) return null;
  return processarExecucao(ex.id, agora);
}

/** A rotina de faturamento de contratos só anda com a empresa em uso e os dois módulos ligados (a mesma regra da rodada do dia) */
async function rotinaLigada(empresaId: string) {
  return (await soEmUso([empresaId])).length > 0 && (await temModulo(empresaId, "financeiro")) && (await temModulo(empresaId, "contratos"));
}

/**
 * Processa UMA execução até onde der hoje. Pega a posse antes (outra rodada simultânea pula) e
 * solta no fim. Erro → conta a tentativa (D7: na 3ª, FALHA e sino).
 */
export async function processarExecucao(id: string, agora = new Date(), semMensagem = false): Promise<"ocupada" | "ok" | "falhou"> {
  const posse = await prisma.faturamentoContratoExecucao.updateMany({
    where: { id, situacao: { in: [...ABERTAS] }, OR: [{ processandoAte: null }, { processandoAte: { lt: agora } }] },
    data: { processandoAte: new Date(agora.getTime() + LEASE_MS) },
  });
  if (!posse.count) return "ocupada";
  let resultado: "ok" | "falhou" = "ok";
  try {
    for (let i = 0; i < 6; i++) {
      const ex = await carregar(id);
      if (!ex || !(ABERTAS as readonly string[]).includes(ex.situacao)) break;
      try {
        if (!(await avancar(ex, semMensagem))) break;
      } catch (e) {
        resultado = "falhou";
        await gravar(id, { ...aposFalha(ex.tentativas, agora), erro: mensagemDeErro(e) });
        break;
      }
    }
  } finally {
    await prisma.faturamentoContratoExecucao.updateMany({ where: { id }, data: { processandoAte: null } });
  }
  return resultado;
}

export type ResumoRotina = { contratos: number; novas: number; processadas: number; falhas: number; ocupadas: number };

/**
 * A rodada do dia (cron): 1) abre a execução da competência devida de cada contrato com faturamento
 * automático; 2) processa toda execução aberta cuja hora de tentar chegou.
 */
export async function rodarFaturamentoContratos(o: { agora?: Date; empresaId?: string; semMensagem?: boolean } = {}): Promise<ResumoRotina> {
  const agora = o.agora ?? new Date();
  const p = partesBR(agora);
  const hoje = { ano: p.ano, mes: p.mes + 1, dia: p.dia };
  const filtroEmpresa = o.empresaId ? { empresaId: o.empresaId } : {};

  const todos = await prisma.contrato.findMany({
    where: { ...filtroEmpresa, status: "ATIVO", faturamentoAutomatico: true },
    select: {
      id: true, empresaId: true, dataInicio: true, dataFim: true, periodicidade: true, intervaloMeses: true, diaFaturamento: true, diaFixoMes: true, diaVencimento: true, atualizadoEm: true,
      cliente: { select: { diaFaturamento: true } },
    },
  });
  // Empresa que desligou o Financeiro fica de fora da rodada (Loja de Módulos): a rotina PAUSA —
  // não gera competência nem cobrança enquanto o módulo estiver off. Religando, ela volta a rodar
  // a partir dali, sem despejar de uma vez o que deixou de acontecer: `competenciaDevida` olha o
  // mês corrente, então não há retroativo acumulado esperando para explodir no primeiro dia.
  const comFinanceiro = new Set(await empresasComModulo(await soEmUso(todos.map((c) => c.empresaId), agora), "financeiro"));
  // Loja de Módulos: o faturamento é DO CONTRATO — com Contratos desligado a empresa também fica de fora (sem retroativo)
  const comContratos = new Set(await empresasComModulo([...comFinanceiro], "contratos"));
  const contratos = todos.filter((c) => comFinanceiro.has(c.empresaId) && comContratos.has(c.empresaId));
  // Trocou a repetição no meio da vigência: o mês já coberto não sai de novo, e o que ficou no vão sai como antes
  const doMes = await contratosNaCompetencia(prisma, contratos, hoje.ano, hoje.mes);
  const devidas = doMes
    .map((c) => ({ c, comp: competenciaDevida(c, hoje, c.cliente.diaFaturamento) }))
    .filter((x): x is { c: typeof x.c; comp: { ano: number; mes: number } } => !!x.comp);
  // FX-23: o que venceu nos últimos dias do mês passado e a rotina não viu. A parcela tem de continuar prevista (sem fatura)
  const passado = somarMeses(hoje.ano, hoje.mes, -1);
  const atrasadas = (hoje.dia > DIAS_PARA_RECUPERAR ? [] : await contratosNaCompetencia(prisma, contratos, passado.ano, passado.mes))
    .map((c) => ({ c, comp: competenciaAtrasada(c, hoje, c.cliente.diaFaturamento) }))
    .filter((x): x is { c: typeof x.c; comp: { ano: number; mes: number } } => !!x.comp);
  if (atrasadas.length) {
    const { ano, mes } = atrasadas[0].comp;
    const previstas = new Set((await prisma.contaReceber.findMany({
      where: { contratoId: { in: atrasadas.map((x) => x.c.id) }, refAno: ano, refMes: mes, status: "PREVISTO", medicaoId: null, excluidaEm: null },
      select: { contratoId: true },
    })).map((p) => p.contratoId));
    devidas.push(...atrasadas.filter((x) => previstas.has(x.c.id)));
  }
  const criadas = devidas.length
    ? await prisma.faturamentoContratoExecucao.createMany({
        data: devidas.map(({ c, comp }) => ({ empresaId: c.empresaId, contratoId: c.id, refAno: comp.ano, refMes: comp.mes })),
        skipDuplicates: true,
      })
    : { count: 0 };

  const todasAbertas = await prisma.faturamentoContratoExecucao.findMany({
    where: { ...filtroEmpresa, situacao: { in: [...ABERTAS] }, OR: [{ proximaTentativa: null }, { proximaTentativa: { lte: agora } }] },
    select: { id: true, empresaId: true, criadoEm: true, atualizadoEm: true },
    orderBy: { criadoEm: "asc" },
  });
  // A execução que já estava aberta ao desligar (aprovar, emitir nota, boleto, e-mail) também PAUSA:
  // fica onde está e segue do ponto em que parou quando os dois módulos voltarem.
  const empresasAbertas = [...new Set(todasAbertas.map((e) => e.empresaId))];
  const abertasLigadas = new Set(await empresasComModulo(await empresasComModulo(await soEmUso(empresasAbertas, agora), "financeiro"), "contratos"));
  // A que esta rodada já tratou numa parte anterior (e segue aberta, à espera do cliente) não entra de novo
  const desde = inicioDaRodada();
  const jaTratada = (e: (typeof todasAbertas)[number]) => !!desde && e.atualizadoEm >= desde && e.atualizadoEm > e.criadoEm;
  const abertas = todasAbertas.filter((e) => abertasLigadas.has(e.empresaId) && !jaTratada(e));
  const resumo: ResumoRotina = { contratos: contratos.length, novas: criadas.count, processadas: 0, falhas: 0, ocupadas: 0 };
  // Várias empresas juntas; dentro da empresa, um contrato de cada vez (o número da fatura segue a ordem)
  await juntos(separarPorEmpresa(abertas), EMPRESAS_JUNTAS, (dela) => juntos(enquantoDerTempo(dela), 1, async (e) => {
    const r = await processarExecucao(e.id, agora, o.semMensagem).catch((err) => { console.error("[faturamento-contratos]", e.id, (err as Error)?.message); return "falhou" as const; });
    if (r === "ocupada") resumo.ocupadas++;
    else { resumo.processadas++; if (r === "falhou") resumo.falhas++; }
  }));
  return resumo;
}

/** "Tentar de novo": zera as tentativas e processa agora. null = não é desta empresa ou não está num estado que retenta */
export async function retentarExecucao(empresaId: string, id: string, agora = new Date()) {
  if (!(await rotinaLigada(empresaId))) return null;
  const r = await prisma.faturamentoContratoExecucao.updateMany({
    where: { id, empresaId, situacao: { in: ["FALHA", "PENDENCIA", "PENDENTE", "AGUARDANDO"] } },
    data: { situacao: "PENDENTE", tentativas: 0, erro: null, proximaTentativa: null },
  });
  if (!r.count) return null;
  await processarExecucao(id, agora);
  return prisma.faturamentoContratoExecucao.findUnique({ where: { id }, select: { id: true, etapa: true, situacao: true, erro: true, tentativas: true, medicaoId: true } });
}
