/**
 * COBRANÇA C3 — a régua de cobrança por WhatsApp no banco (as regras estão em lib/financeiro/regua-cobranca):
 *  - os modelos que a régua pode usar (os ativos do número conectado, de Configurações › WhatsApp);
 *  - o canal da empresa: módulo Atendimento pelo WhatsApp, número conectado e ativo, token que decifra;
 *  - para quem vai: o WhatsApp de cobrança do cliente ou, sem ele, os contatos com o Financeiro por WhatsApp (ou ambos)
 *    na aba Comunicação. Nunca o celular do cadastro sozinho (quem não escolheu o WhatsApp não recebe automático);
 *  - o envio: pelo caminho único do Atendimento (lib/whatsapp/enviar-server), como mensagem do sistema, na conversa
 *    daquele número (nasce ENCERRADA, como o teste da conexão: se o cliente responder, ela reabre e cai na caixa).
 * Sempre pela empresa (multiempresa). Nada de boleto muda.
 */
import { CanalComunicacao, TipoComunicacao } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { CONTATO_DO_CLIENTE_INTEIRO } from "@/lib/portal/avisos-local";
import { temModulo } from "@/lib/modulos/servidor";
import { descricaoParaCobranca, saldoDaConta } from "@/lib/financeiro/parcelas";
import { serieDaConta } from "@/lib/financeiro/serie";
import { formatarData, formatarMoeda } from "@/lib/utils";
import { contaDaEmpresa, credenciaisDa } from "@/lib/whatsapp/conta-server";
import { enviarNaConversa } from "@/lib/whatsapp/enviar-server";
import { preencher, variaveisDoCorpo } from "@/lib/whatsapp/modelos";
import { formatarTelefone, telefoneParaWhatsapp } from "@/lib/whatsapp/telefone";
import {
  MSG_REGUA_WHATSAPP, modeloWhatsappDaEtapa, valoresWhatsapp, type ConfigReguaWhatsapp,
} from "@/lib/financeiro/regua-cobranca";
import { chaveDiaBR, chaveDiaCivil } from "@/lib/fuso";
import { feriadosDaEmpresa } from "@/lib/atendimento/prazo-server";
import { cobradaPorBoleto, textoSemJuros } from "@/lib/financeiro/dia-util-cobranca";
import { MSG_SEM_CLIENTE } from "@/lib/financeiro/sem-cliente";

export interface ModeloRegua { id: string; nome: string; idioma: string; corpo: string; variaveis: number }

/** O que a tela da régua precisa saber do WhatsApp da empresa */
export interface SituacaoWhatsapp { modulo: boolean; conectado: boolean; modelos: ModeloRegua[] }

/** Os modelos ATIVOS do número conectado (os que a régua pode usar) */
async function modelosAtivos(empresaId: string, contaId: string): Promise<ModeloRegua[]> {
  const lista = await prisma.whatsappModelo.findMany({
    where: { empresaId, contaId, ativo: true }, orderBy: [{ nome: "asc" }, { idioma: "asc" }],
    select: { id: true, nome: true, idioma: true, corpo: true },
  });
  return lista.map((m) => ({ ...m, variaveis: variaveisDoCorpo(m.corpo).length }));
}

export async function situacaoWhatsapp(empresaId: string): Promise<SituacaoWhatsapp> {
  const modulo = await temModulo(empresaId, "whatsapp");
  if (!modulo) return { modulo, conectado: false, modelos: [] };
  const conta = await contaDaEmpresa(empresaId);
  if (!conta) return { modulo, conectado: false, modelos: [] };
  return { modulo, conectado: conta.ativo, modelos: await modelosAtivos(empresaId, conta.id) };
}

/** O canal pronto para mandar (o número e os modelos escolhidos), ou o motivo de não mandar */
export type CanalWhatsapp =
  | { ok: true; modelos: Map<string, ModeloRegua> }
  | { ok: false; motivo: string };

export async function canalWhatsapp(empresaId: string, w: ConfigReguaWhatsapp): Promise<CanalWhatsapp> {
  if (!w.ativo) return { ok: false, motivo: "WhatsApp da régua desligado" };
  if (!(await temModulo(empresaId, "whatsapp"))) return { ok: false, motivo: MSG_REGUA_WHATSAPP.semModulo };
  const conta = await contaDaEmpresa(empresaId);
  if (!conta || !conta.ativo) return { ok: false, motivo: MSG_REGUA_WHATSAPP.semNumero };
  if (!credenciaisDa(conta)) return { ok: false, motivo: "O token do WhatsApp não pôde ser lido: salve o token de novo em Configurações › WhatsApp." };
  const ativos = await modelosAtivos(empresaId, conta.id);
  const modelos = new Map(ativos.filter((m) => m.id === w.modeloAntesId || m.id === w.modeloAtrasoId).map((m) => [m.id, m]));
  return { ok: true, modelos };
}

/** O modelo da etapa, se escolhido e ainda ativo no número; senão, por que a etapa não sai por WhatsApp */
export function modeloDaEtapaNoCanal(canal: Extract<CanalWhatsapp, { ok: true }>, w: ConfigReguaWhatsapp, etapa: number): ModeloRegua | string {
  const id = modeloWhatsappDaEtapa(etapa, w);
  if (!id) return etapa <= 0 ? MSG_REGUA_WHATSAPP.semModeloAntes : MSG_REGUA_WHATSAPP.semModeloAtraso;
  return canal.modelos.get(id) ?? MSG_REGUA_WHATSAPP.modeloInvalido;
}

/**
 * Para quem vai o lembrete por WhatsApp (no formato do WhatsApp, sem repetir): o WhatsApp de cobrança do cliente; sem
 * ele, os contatos ativos com o Financeiro por WhatsApp ou ambos na aba Comunicação (fora o contato só de um local). Sem nenhum: ninguém.
 */
export async function destinatariosWhatsapp(cliente: { id: string; whatsappFaturamento?: string | null }): Promise<string[]> {
  const dedicado = telefoneParaWhatsapp(cliente.whatsappFaturamento);
  if (dedicado) return [dedicado];
  const prefs = await prisma.comunicacaoPreferencia.findMany({
    where: { clienteId: cliente.id, tipo: TipoComunicacao.FINANCEIRO, canal: { in: [CanalComunicacao.WHATSAPP, CanalComunicacao.AMBOS] }, contato: { ativo: true, ...CONTATO_DO_CLIENTE_INTEIRO } },
    orderBy: { contato: { principal: "desc" } },
    select: { contato: { select: { whatsapp: true } } },
  });
  return [...new Set(prefs.map((p) => telefoneParaWhatsapp(p.contato.whatsapp)).filter((t): t is string => !!t))];
}

export type ResultadoWhatsapp = { ok: true; para: string; semConfirmacao?: boolean } | { ok: false; erro: string; semDestinatario?: boolean };

/**
 * Manda o lembrete da etapa por WhatsApp a cada número de cobrança do cliente, com o modelo da etapa. Basta um número
 * receber para contar como enviado (o histórico da parcela mostra para quais foi).
 */
export async function enviarLembreteWhatsapp(empresaId: string, contaReceberId: string, modelo: ModeloRegua, agora: Date = new Date(), antesDeEnviar?: (para: string) => Promise<unknown>): Promise<ResultadoWhatsapp> {
  const c = await prisma.contaReceber.findFirst({
    where: { id: contaReceberId, empresaId },
    include: {
      cliente: { select: { id: true, nome: true, nomeFantasia: true, whatsappFaturamento: true } },
      recorrencia: { select: { ocorrencias: true } }, contrato: { select: { dataInicio: true, dataFim: true, periodicidade: true, intervaloMeses: true } },
    },
  });
  if (!c) return { ok: false, erro: "Conta não encontrada. Atualize a página." };
  const cliente = c.cliente;
  if (!cliente) return { ok: false, erro: MSG_SEM_CLIENTE, semDestinatario: true };
  const numeros = await destinatariosWhatsapp(cliente);
  if (!numeros.length) return { ok: false, erro: "O cliente não tem WhatsApp de cobrança nem contato com o Financeiro por WhatsApp.", semDestinatario: true };
  const conta = await contaDaEmpresa(empresaId);
  if (!conta || !conta.ativo) return { ok: false, erro: MSG_REGUA_WHATSAPP.semNumero };

  const semJuros = c.dataVencimento ? textoSemJuros(chaveDiaCivil(c.dataVencimento), chaveDiaBR(agora), cobradaPorBoleto(c), await feriadosDaEmpresa(prisma, empresaId)) : null;
  const valores = valoresWhatsapp({
    cliente: cliente.nomeFantasia || cliente.nome, valor: formatarMoeda(saldoDaConta(c)),
    vencimento: c.dataVencimento ? [formatarData(c.dataVencimento), semJuros].filter(Boolean).join(", ") : "-", descricao: descricaoParaCobranca({ descricao: c.descricao, ...serieDaConta(c) }),
  }, modelo.variaveis);
  const conteudo = { tipo: "modelo" as const, nome: modelo.nome, idioma: modelo.idioma, variaveis: valores, textoExibido: preencher(modelo.corpo, valores) };

  const foram: string[] = [], semResposta: string[] = [];
  let erro = "";
  for (const telefone of numeros) {
    const conversa = await prisma.whatsappConversa.upsert({
      where: { contaId_telefone: { contaId: conta.id, telefone } },
      create: {
        empresaId, contaId: conta.id, telefone, clienteId: cliente.id, situacao: "ENCERRADA", encerradaEm: agora,
        motivoEncerramento: "Lembrete da régua de cobrança",
      },
      update: {},
      select: { id: true },
    });
    await antesDeEnviar?.(numeros.map(formatarTelefone).join(", "));
    const r = await enviarNaConversa({ empresaId, conversaId: conversa.id, autorId: null, conteudo, agora });
    if (r.ok) foram.push(formatarTelefone(telefone));
    else if (r.incerto) semResposta.push(formatarTelefone(telefone));
    else erro ||= r.erro;
  }
  // A Meta não respondeu: pode ter saído. Conta como enviado, sem confirmação (o cliente não recebe a mesma parcela duas vezes)
  if (!foram.length && semResposta.length) return { ok: true, para: semResposta.join(", "), semConfirmacao: true };
  return foram.length ? { ok: true, para: foram.join(", ") } : { ok: false, erro: erro || "Não foi possível enviar. Tente de novo." };
}
