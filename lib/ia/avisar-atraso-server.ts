/**
 * Frivo IA: AVISAR O CLIENTE DO ATRASO de hoje. NADA sai aqui: a ferramenta acha a visita, calcula a nova previsão com o
 * que a pessoa disse e monta o cartão com o destinatário e a mensagem inteira. Quem envia é o Confirmar
 * (app/api/ia/acoes/avisar-atraso), e só se a visita, o destinatário e a mensagem continuarem os do cartão.
 *
 * - Sem o dia dito, vale a visita de hoje. Duas que servem viram pergunta.
 * - A previsão é a hora dita, os minutos de atraso sobre a hora marcada ou os minutos a partir de agora. Nenhum dos três,
 *   ou dois que não batem: o chat pergunta. Nada é suposto.
 * - A agenda não muda: para mudar a hora da visita, o pedido é remarcar.
 */
import { createHash } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ehTecnico, t, textoCurto, type ContextoIA, type Ferramenta } from "@/lib/ia/base";
import type { Pendencia } from "@/lib/ia/achar-conta-server";
import { executores, linhaDaOs, nomesDe, quandoVisita, registroDaOs } from "@/lib/ia/achar-visita-server";
import { destinatarioDoAviso } from "@/lib/ia/aviso-cliente-server";
import { instanteDe, nivelBloqueia, passou, quando, selar, type ResultadoAcao } from "@/lib/ia/ferramentas-acoes";
import { acharVisitaDita } from "@/lib/ia/visita-dita-server";
import { conteudoDoAviso } from "@/lib/despacho/aviso-cliente-server";
import { ACAO_HISTORICO_AVISO_ATRASO, ACAO_HISTORICO_SEM_AVISO_ATRASO, TEMPLATE_VISITA_ATRASO } from "@/lib/despacho/regras";
import { textoDoEmail } from "@/lib/email";
import { chaveDiaBR, horaBR } from "@/lib/fuso";

const MIN = 60_000;
const DIA = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data no formato AAAA-MM-DD");
const HORA = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora no formato HH:MM");
const entradaAtraso = z.object({
  os: textoCurto(30).optional(), cliente: textoCurto(120).optional(), servico: textoCurto(120).optional(), visita: DIA.optional(), visitaHora: HORA.optional(), tecnico: textoCurto(120).optional(),
  chegada: HORA.optional(), atraso: z.number().int().min(1).max(720).optional(), daqui: z.number().int().min(1).max(720).optional(), motivo: textoCurto(120).optional(),
}).strict();
type Entrada = z.infer<typeof entradaAtraso>;

/** O que `avisarClienteRemarcacao` recebe para o atraso: o mesmo na prévia do cartão e no envio */
export const avisoDeAtraso = (osId: string, previsao: Date, motivo?: string) => ({
  osId, quando: previsao, modelo: TEMPLATE_VISITA_ATRASO, ...(motivo && { motivo }),
  historico: [ACAO_HISTORICO_AVISO_ATRASO, ACAO_HISTORICO_SEM_AVISO_ATRASO] as const, rotuloData: "previsão de chegada",
});

/** A mensagem como ela sai hoje, e a marca dela para o Confirmar comparar. null: o modelo de e-mail está desligado */
export async function mensagemDoAtraso(empresaId: string, osId: string, previsao: Date, motivo?: string) {
  const c = await conteudoDoAviso(empresaId, avisoDeAtraso(osId, previsao, motivo));
  const texto = c && await textoDoEmail(empresaId, c.email);
  return texto ? { ...texto, marca: createHash("sha256").update([texto.assunto, ...texto.paragrafos].join("\n")).digest("hex").slice(0, 16) } : null;
}

/** Cada linha do cartão leva até 300 letras: a mensagem longa da empresa continua na linha de baixo, inteira */
function linhasDaMensagem(paragrafos: string[]): string[] {
  const linhas: string[] = [];
  for (const p of paragrafos.join(" ").match(/.{1,270}(?:\s|$)|\S{1,270}/g) ?? []) linhas.push(p.trim());
  return linhas.map((x, n) => (n ? x : `Mensagem: ${x}`));
}

async function prepararAtraso(i: Entrada, ctx: ContextoIA): Promise<ResultadoAcao | Pendencia> {
  const agora = ctx.agora ?? new Date(), hoje = chaveDiaBR(agora);
  if (!i.os && !i.cliente && !i.visitaHora && !i.tecnico) return { faltando: "de que visita é o atraso (o cliente ou o número da OS)" };
  const achada = await acharVisitaDita({ os: i.os, cliente: i.cliente, servico: i.servico, visita: i.visita ?? hoje, visitaHora: i.visitaHora, sai: i.tecnico }, ctx);
  if ("semVisita" in achada) return { erro: `A ${achada.semVisita.numero} não tem visita por fazer.` };
  if (!("visita" in achada)) return achada;
  const { os, visita } = achada, marcada = visita.dataAgendada;
  if (!marcada || chaveDiaBR(marcada) !== (i.visita ?? hoje)) return { erro: `A visita da ${os.numero} é ${marcada ? `em ${quandoVisita(visita)}` : "sem data"}. Para mudar o dia, o pedido é remarcar.` };

  // A nova previsão, com o que foi dito
  const semHora = visita.semHorario;
  if (i.atraso && semHora) return { faltando: "a nova hora de chegada (a visita não tem hora marcada)" };
  const contas = [
    i.chegada && instanteDe(chaveDiaBR(marcada), i.chegada), i.atraso && new Date(marcada.getTime() + i.atraso * MIN), i.daqui && new Date(Math.floor(agora.getTime() / MIN) * MIN + i.daqui * MIN),
  ].filter((x): x is Date => x instanceof Date);
  if (!contas.length) return { faltando: "a nova previsão de chegada (a hora ou os minutos de atraso)" };
  const previsao = contas[0];
  if (contas.some((x) => x.getTime() !== previsao.getTime())) return { faltando: `a nova previsão de chegada: as horas ditas não conferem (${[...new Set(contas.map(horaBR))].join(" ou ")})` };
  if (chaveDiaBR(previsao) !== chaveDiaBR(marcada)) return { erro: "A nova previsão cai em outro dia. Para mudar o dia, o pedido é remarcar." };
  if (!semHora && previsao <= marcada) return { erro: `A previsão de ${horaBR(previsao)} não é depois da hora marcada, ${horaBR(marcada)}.` };
  if (passou(previsao, ctx)) return { faltando: `a nova previsão de chegada: ${horaBR(previsao)} já passou` };

  const dest = await destinatarioDoAviso(os.id, ctx);
  if (!("para" in dest)) return { erro: `O aviso não sai: ${dest.motivo}.` };
  const mensagem = await mensagemDoAtraso(ctx.empresaId, os.id, previsao, i.motivo);
  if (!mensagem) return { erro: "O modelo de e-mail Atraso na visita está desligado em Configurações." };
  const antes = await prisma.osHistorico.findFirst({ where: { ordemServicoId: os.id, ordemServico: { empresaId: ctx.empresaId }, acao: ACAO_HISTORICO_AVISO_ATRASO }, orderBy: { criadoEm: "desc" }, select: { criadoEm: true } });
  return selar(ctx, "avisar_atraso", {
    ordemServicoId: os.id, atividadeId: visita.id, quando: quandoVisita(visita), previsao: previsao.toISOString(), para: dest.para, marca: mensagem.marca, ...(i.motivo && { motivo: i.motivo }),
  }, "Avisar o cliente do atraso", [
    linhaDaOs(os),
    `Visita: ${t(visita.titulo, 80)}, ${quandoVisita(visita)}`,
    `Quem executa: ${nomesDe(executores(visita))}`,
    `Previsão de chegada: ${quando(previsao)}`,
    `Para: ${dest.para}`,
    `Assunto: ${mensagem.assunto}`,
    ...linhasDaMensagem(mensagem.paragrafos),
  ], [
    ...achada.avisos,
    ...(antes && chaveDiaBR(antes.criadoEm) === hoje ? [`Cliente já avisado do atraso hoje, às ${horaBR(antes.criadoEm)}.`] : []),
    `A agenda não muda: a visita continua em ${quandoVisita(visita)}.`,
  ], registroDaOs(os));
}

const texto = (description: string) => ({ type: "string", description });
export const FERRAMENTAS_ATRASO: Ferramenta[] = [{
  nome: "preparar_aviso_atraso",
  descricao: "Prepara o e-mail que avisa o cliente do atraso na visita de hoje. Não muda a agenda: outra hora ou outro dia é preparar_agendamento. Serve só com o cliente.",
  entrada: entradaAtraso,
  schema: {
    type: "object",
    properties: {
      os: texto("Número, se dito"), cliente: texto("Se dito"), servico: texto("Se dito"), visita: texto("Dia, AAAA-MM-DD, só se dito"), visitaHora: texto("Hora marcada, se dita"), tecnico: texto("Quem vai, se dito"),
      chegada: texto("Nova hora, HH:MM"), atraso: { type: "integer", description: "Minutos depois da hora marcada" }, daqui: { type: "integer", description: "Minutos a partir de agora" }, motivo: texto("Só se pediu para contar ao cliente"),
    },
    required: [],
  },
  exige: [["ordens", "editar"]],
  executar: async (i, ctx) => (await nivelBloqueia(ctx, "avisar_atraso")) ?? (ehTecnico(ctx) ? { erro: "Este perfil não envia aviso ao cliente." } : prepararAtraso(i, ctx)),
}];
