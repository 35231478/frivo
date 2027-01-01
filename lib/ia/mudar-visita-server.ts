/**
 * Frivo IA: REMARCAR e TROCAR O TÉCNICO de uma visita, num cartão só. NADA é gravado aqui: a ferramenta acha a visita,
 * confere as regras da tela e monta o cartão; quem grava é o Confirmar (app/api/ia/acoes/mudar-visita), pela rota da tela.
 *
 * - A visita é achada pelo número da OS ou pelo cliente, com o dia, a hora, o serviço e quem iria, se ditos. Duas que
 *   servem viram pergunta; o que foi dito e não confere vira aviso ou pergunta, nunca escolha.
 * - Só o dia dito: a hora continua a da visita (a regra da lista de Atividades), e o cartão diz isso.
 * - Com mais de uma pessoa na visita, sai só quem foi dito; os outros e as equipes continuam.
 * - O aviso ao cliente é uma caixa desmarcada no cartão, com o destinatário à vista.
 */
import { ehTecnico, t, type ContextoIA } from "@/lib/ia/base";
import { citados, type Pendencia } from "@/lib/ia/achar-conta-server";
import { escolherVisita, executores, linhaDaOs, nomesDe, quandoVisita, registroDaOs, type VisitaAchada } from "@/lib/ia/achar-visita-server";
import { acharTecnicos } from "@/lib/ia/abrir-os-server";
import { agendaDoDia, instanteDe, passou, quando, selar, type ResultadoAcao } from "@/lib/ia/ferramentas-acoes";
import { acharVisitaDita, equipesDaVisita } from "@/lib/ia/visita-dita-server";
import type { EntradaMudanca } from "@/lib/ia/mudar-visita-entrada";
import { destinatarioDoAviso, MSG_AVISO_PEDIDO } from "@/lib/ia/aviso-cliente-server";
import { ErroTecnicos, resolverTecnicos, type DefinicaoTecnicos, type VinculosAtuais } from "@/lib/atividade-tecnicos";
import { chaveDiaBR, horaBR } from "@/lib/fuso";

type Resultado = ResultadoAcao | Pendencia;
type Pessoa = { id: string; nome: string };

/* ───────── quem entra e quem sai ───────── */

/** A regra da tela para quem executa (ativo, com competência no tipo da OS): o que a rota recusaria não vira cartão */
export async function recusaDosTecnicos(ctx: ContextoIA, def: DefinicaoTecnicos, tipoOsId: string | null, vinculosAtuais?: VinculosAtuais): Promise<string | null> {
  try {
    await resolverTecnicos(ctx.empresaId, def, tipoOsId, { exigir: true, vinculosAtuais });
    return null;
  } catch (e) {
    if (e instanceof ErroTecnicos) return e.message;
    throw e;
  }
}

interface Troca { novo: Pessoa; ficam: Pessoa[]; corpo: Record<string, unknown>; linhas: string[]; avisos: string[] }
/** null: quem foi dito já está na visita */
async function trocar(visita: VisitaAchada, dito: string, sai: string | undefined, ctx: ContextoIA): Promise<Troca | null | Pendencia> {
  const tc = await acharTecnicos([dito], ctx);
  if (!("tecnicos" in tc)) return tc;
  const novo = tc.tecnicos[0], atuais = executores(visita);
  if (atuais.some((x) => x.id === novo.id)) return null;
  let quemSai = atuais.length === 1 ? atuais[0] : null;
  if (atuais.length > 1) {
    const ditos = sai ? citados(sai, atuais, (x) => [x.nome]) : [];
    if (ditos.length !== 1) return { faltando: `quem sai da visita (${atuais.map((x) => x.nome).join(" ou ")})` };
    quemSai = ditos[0];
  }
  const equipes = equipesDaVisita(visita), ficam = atuais.filter((x) => x.id !== quemSai?.id);
  // Uma pessoa só: a composição vira o novo. Mais de uma: os outros e as equipes continuam
  const def: DefinicaoTecnicos = ficam.length
    ? {
      tecnicoIds: atuais.map((x) => (x.id === quemSai!.id ? novo.id : x.id)), responsavelId: visita.tecnico && visita.tecnico.id !== quemSai!.id ? visita.tecnico.id : novo.id,
      equipeId: visita.equipeId, equipeIds: equipes.map((x) => x.id),
    }
    : { tecnicoIds: [novo.id], responsavelId: novo.id };
  const recusa = await recusaDosTecnicos(ctx, def, visita.tipoOsId, { tecnicoIds: atuais.map((x) => x.id), equipeId: visita.equipeId, equipeIds: equipes.map((x) => x.id) });
  if (recusa) return { erro: recusa };
  return {
    novo, ficam, corpo: ficam.length ? { ...def } : { tecnicoId: novo.id },
    linhas: ficam.length
      ? [`Entra: ${novo.nome}`, `Sai: ${quemSai!.nome}`, `Continua: ${ficam.map((x) => x.nome).join(", ")}`]
      : [`Quem executa: ${novo.nome} (antes: ${quemSai?.nome ?? "sem técnico"})`],
    avisos: [
      ...(!ficam.length && equipes.length ? [`A equipe ${equipes.map((x) => x.nome).join(", ")} sai da visita.`] : []),
      ...(visita.veiculo ? [`O veículo da visita continua o ${visita.veiculo.placa}.`] : []),
    ],
  };
}

/* ───────── o cartão ───────── */

export async function prepararMudanca(i: EntradaMudanca, ctx: ContextoIA): Promise<Resultado> {
  const achada = await acharVisitaDita(i, ctx);
  if ("semVisita" in achada) {
    // Sem visita por fazer, "agenda a OS-108 pra Ana na quinta às 14h" é a visita que falta marcar
    if (i.data || i.hora) return (await import("@/lib/ia/ferramentas-os")).prepararVisita({ os: achada.semVisita.numero, tecnico: i.tecnico, data: i.data, hora: i.hora }, ctx);
    return escolherVisita(achada.semVisita) as Pendencia;
  }
  if (!("visita" in achada)) return achada;
  const { os, visita } = achada, antes = visita.dataAgendada, mudaQuando = !!(i.data || i.hora);
  if (!mudaQuando && !i.tecnico) return { faltando: "o novo dia, a nova hora ou o técnico da visita" };

  let novo: Date | null = null;
  const avisos = [...achada.avisos];
  if (mudaQuando) {
    if (!i.data && !antes) return { faltando: "o dia da visita" };
    if (!i.hora && (!antes || visita.semHorario)) return { faltando: "o horário da visita" };
    novo = instanteDe(i.data ?? chaveDiaBR(antes!), i.hora ?? horaBR(antes!));
    if (!novo) return { erro: "Data inválida." };
    if (!visita.semHorario && antes?.getTime() === novo.getTime()) {
      if (!i.tecnico) return { erro: `A visita da ${os.numero} já está marcada para ${quando(novo)}.` };
      // "Agenda a 109 pro Bruno dia 22 às 9h", e ela já está nessa hora: muda só quem vai, e o cartão repete o dia
    } else if (passou(novo, ctx)) return { erro: "A data e a hora já passaram." };
    else if (!i.hora) avisos.push(`Hora não informada: continua às ${horaBR(novo)}.`);
  }
  const troca = i.tecnico ? await trocar(visita, i.tecnico, i.sai, ctx) : null;
  if (troca && !("novo" in troca)) return troca;
  const atuais = executores(visita);
  const mesmaHora = !!novo && !visita.semHorario && antes?.getTime() === novo.getTime();
  if ((!novo || mesmaHora) && !troca) return { erro: `${atuais.length > 1 || !i.tecnico ? "Esse técnico" : atuais[0].nome} já está na visita de ${quandoVisita(visita)}.` };
  if (!troca && !atuais.length) return { faltando: "quem executa (o nome do técnico): a visita não tem técnico" };

  const fica = novo ?? antes;
  // Quem entra, ou, quando muda o dia ou a hora, todos os que vão
  const conferir = [...(troca ? [troca.novo] : []), ...(novo ? troca?.ficam ?? atuais : [])];
  if (fica) for (const x of conferir.slice(0, 3)) avisos.push(...await agendaDoDia(x, fica, ctx, visita.id));
  if (troca) avisos.push(...troca.avisos);

  // O e-mail do cliente não aparece para o perfil de técnico
  const aviso = fica && !passou(fica, ctx) && !ehTecnico(ctx) ? await destinatarioDoAviso(os.id, ctx) : null;
  if (i.avisarCliente && aviso) avisos.push("para" in aviso ? MSG_AVISO_PEDIDO : `Aviso ao cliente pedido, mas não sai: ${aviso.motivo}.`);
  else if (i.avisarCliente) avisos.push(ehTecnico(ctx) ? "Este perfil não envia aviso ao cliente." : "Aviso ao cliente pedido, mas não sai: a visita não tem data por vir.");
  const r = selar(ctx, novo ? "agendar_visita" : "trocar_tecnico", {
    ordemServicoId: os.id, atividadeId: visita.id, quando: quandoVisita(visita), quem: atuais.map((x) => x.id).sort().join(), ...(troca && { nome: troca.novo.nome }),
    corpo: { ...troca?.corpo, ...(novo && { dataAgendada: novo.toISOString() }) }, ...(aviso && "para" in aviso && { avisar: aviso.para }),
  }, novo ? "Agendar visita" : "Trocar técnico da visita", [
    linhaDaOs(os),
    `Visita: ${t(visita.titulo, 80)}${novo ? "" : `, ${quandoVisita(visita)}`}`,
    ...(troca ? troca.linhas : [`Quem executa: ${nomesDe(atuais)}`]),
    ...(novo ? [`Quando: ${quando(novo)}${mesmaHora ? "" : ` (antes: ${quandoVisita(visita)})`}`] : []),
  ], avisos.slice(0, 4), registroDaOs(os));
  if (!("proposta" in r) || !aviso) return r;
  return { proposta: { ...r.proposta, caixa: "para" in aviso ? { rotulo: "Avisar o cliente por e-mail", detalhe: aviso.para } : { rotulo: "Avisar o cliente por e-mail", motivo: `${aviso.motivo.charAt(0).toUpperCase()}${aviso.motivo.slice(1)}.` } } };
}
