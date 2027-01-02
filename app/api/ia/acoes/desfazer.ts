import { NextResponse, type NextRequest } from "next/server";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { ACAO_HISTORICO_AVISO_VISITA } from "@/lib/despacho/regras";
import { pode, type Acao } from "@/lib/permissoes";
import type { ConteudoProposta, TipoAcao } from "@/lib/ia/acoes-token";
import { ehTecnico, type ContextoIA } from "@/lib/ia/base";
import { quandoVisita } from "@/lib/ia/achar-visita-server";
import { notaNoHistorico } from "@/lib/ia/nota-historico-server";
import { LABELS_PRIORIDADE } from "@/lib/utils";
import { chaveDiaCivil } from "@/lib/fuso";
import { lerChave } from "@/lib/financeiro/conciliacao";
import { SEM_DESFAZER } from "@/lib/ia/desfazer";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { camposAntesDoAceite, estadoDoAceite, visitaJaComecou, voltarParaPendente, type CamposDoAceite } from "@/lib/solicitacoes-aceite-server";
import { DELETE as cancelarOs, PUT as salvarOs } from "@/app/api/ordens/[id]/route";
import { PUT as salvarAtividade } from "@/app/api/ordens/[id]/atividades/[atividadeId]/route";
import { DELETE as cancelarOrcamento } from "@/app/api/orcamentos/[id]/route";
import { DELETE as inativarCliente } from "@/app/api/clientes/[id]/route";
import { DELETE as inativarLocal } from "@/app/api/unidades/[id]/route";
import { DELETE as inativarEquipamento } from "@/app/api/equipamentos/[id]/route";
import { DELETE as excluirTransferencia } from "@/app/api/financeiro/transferencias/[id]/route";
import { POST as desfazerConciliacao } from "@/app/api/financeiro/conciliacao/[itemId]/desfazer/route";
import { POST as desfazerAcordo } from "@/app/api/contas-receber/[id]/renegociacao/desfazer/route";
import { POST as acaoFatura } from "@/app/api/medicoes/[id]/acao/route";
import { POST as cancelarCompra } from "@/app/api/pedidos-compra/[id]/cancelar/route";
import { POST as separarMaterial } from "@/app/api/ordens/[id]/separacao/route";
import { POST as excluirDespesa } from "@/app/api/despesas-campo/[id]/excluir/route";
import { POST as estornarPagamento } from "@/app/api/contas-pagar/[id]/pagamentos/estornar/route";
import { POST as estornarRecebimento } from "@/app/api/contas-receber/[id]/recebimentos/estornar/route";
import { POST as reabrirPagar } from "@/app/api/contas-pagar/[id]/reabrir/route";
import { POST as reabrirReceber } from "@/app/api/contas-receber/[id]/reabrir/route";
import { POST as lotePagar } from "@/app/api/contas-pagar/lote/route";
import { POST as loteReceber } from "@/app/api/contas-receber/lote/route";
import { DELETE as tirarAnexoPagar } from "@/app/api/contas-pagar/[id]/anexos/[anexoId]/route";
import { DELETE as tirarAnexoReceber } from "@/app/api/contas-receber/[id]/anexos/[anexoId]/route";

/**
 * Frivo IA: DESFAZER o que o cartão confirmou. Também é uma proposta selada (mesma empresa, mesma pessoa, 30 minutos,
 * uma vez só) e também pede um toque de confirmação, com a frase do que volta.
 *
 *  1. ANTES de gravar, `fotoDeAntes` guarda o que a ação vai trocar (o vencimento de cada conta, quem ia na visita).
 *  2. DEPOIS, `montarVolta` escreve os passos que voltam atrás, cada um pela rota da tela, e a MARCA de como ficou.
 *  3. No Desfazer, a marca é conferida: se alguém mexeu no registro no meio-tempo, nada é desfeito por cima.
 *
 * Sem volta exata (visita que não tinha técnico, conta que não tinha banco), não há botão: volta pela metade seria pior.
 */
type Lado = "pagar" | "receber";
type Passo =
  | { op: "estornar"; lado: Lado; pares: [conta: string, baixa: string][] }
  | { op: "lote"; lado: Lado; corpo: { acao: string; ids: string[] } & Record<string, unknown> }
  | { op: "reabrir"; lado: Lado; ids: string[] }
  | { op: "anexo"; lado: Lado; id: string; anexoId: string }
  | { op: "visita"; osId: string; id: string; corpo: Record<string, unknown> }
  | { op: "os"; id: string; corpo: Record<string, unknown> }
  | { op: "aceite"; osId: string; id: string; antes: CamposDoAceite }
  | { op: "cancelar_os" | "orcamento" | "cliente" | "local" | "equipamento" | "transferencia" | "acordo" | "fatura" | "despesa" | "compra"; id: string }
  | { op: "separacao"; osId: string; materiais: { id: string; quantidade: number }[] }
  | { op: "conciliacao"; pares: [item: string, modo: "MANTER" | "ESTORNAR" | "EXCLUIR"][] };

export interface Volta {
  passos: Passo[];
  /** Como o registro ficou depois da ação (resumo do estado) */
  marca: string;
  /** A frase do que foi feito, para depois do Desfazer */
  feito: string;
  href?: string;
}
interface Ajuda { pedido: (caminho: string, metodo: string, dados: unknown) => NextRequest; erroDa: (r: Response) => Promise<string>; nota: string }

const MOTIVO = "Desfeito pelo chat do Frivo IA";
export const MSG_MUDOU_DEPOIS = "O registro mudou depois da confirmação. Confira na tela antes de desfazer.";
const ladoDe = (tipo: string): Lado => (tipo.endsWith("_receber") || tipo === "criar_cobranca" ? "receber" : "pagar");
const plural = (n: number, um: string, varios: string) => (n === 1 ? um : varios);

/* ───────── o estado do registro ───────── */

const contasDe = (lado: Lado, ids: string[], empresaId: string) => (lado === "pagar"
  ? prisma.contaPagar.findMany({
    where: { empresaId, id: { in: ids } }, orderBy: { id: "asc" },
    select: { id: true, numero: true, status: true, dataVencimento: true, contaBancariaId: true, saldoRestante: true, pagamentos: { where: { estornadoEm: null }, select: { id: true }, orderBy: { id: "asc" } } },
  }).then((l) => l.map(({ pagamentos, saldoRestante, ...c }) => ({ ...c, valor: String(saldoRestante), baixas: pagamentos.map((p) => p.id) })))
  : prisma.contaReceber.findMany({
    where: { empresaId, id: { in: ids }, excluidaEm: null }, orderBy: { id: "asc" },
    select: { id: true, numero: true, status: true, dataVencimento: true, contaBancariaId: true, valor: true, valorRecebido: true, recebimentos: { where: { estornadoEm: null }, select: { id: true }, orderBy: { id: "asc" } } },
  }).then((l) => l.map(({ recebimentos, valor, valorRecebido, ...c }) => ({ ...c, valor: `${valor}/${valorRecebido}`, baixas: recebimentos.map((p) => p.id) }))));

const visitaDe = (id: string, empresaId: string) => prisma.atividadeOs.findFirst({
  where: { id, empresaId },
  select: {
    id: true, status: true, dataAgendada: true, semHorario: true, iniciadaEm: true, tecnicoId: true, equipeId: true, ordemServico: { select: { status: true, numero: true } },
    tecnico: { select: { nome: true } }, tecnicosEquipe: { select: { tecnicoId: true }, orderBy: { tecnicoId: "asc" } }, equipes: { select: { equipeId: true }, orderBy: { equipeId: "asc" } },
  },
});
const osDe = (id: string, empresaId: string) => prisma.ordemServico.findFirst({
  where: { id, empresaId },
  select: { numero: true, status: true, prioridade: true, prazoExecucao: true, atividades: { select: { id: true, status: true, dataAgendada: true, tecnicoId: true, iniciadaEm: true }, orderBy: { id: "asc" } } },
});
const anexosDe = async (lado: Lado, contaId: string, empresaId: string) => (lado === "pagar"
  ? await prisma.contaPagarAnexo.findMany({ where: { empresaId, contaPagarId: contaId }, select: { id: true } })
  : await prisma.contaReceberAnexo.findMany({ where: { empresaId, contaReceberId: contaId }, select: { id: true } })).map((a) => a.id);

/** O que cada passo olha para saber se alguém mexeu */
async function estadoDoPasso(p: Passo, empresaId: string): Promise<unknown> {
  switch (p.op) {
    case "estornar": return contasDe(p.lado, p.pares.map(([c]) => c), empresaId);
    case "lote": return contasDe(p.lado, p.corpo.ids, empresaId);
    case "reabrir": return contasDe(p.lado, p.ids, empresaId);
    case "anexo": return (await anexosDe(p.lado, p.id, empresaId)).includes(p.anexoId);
    case "visita": return visitaDe(p.id, empresaId);
    case "aceite": return estadoDoAceite(empresaId, p.osId);
    case "os": case "cancelar_os": return osDe(p.id, empresaId);
    case "orcamento": return prisma.orcamento.findFirst({ where: { id: p.id, empresaId }, select: { status: true, totalGeral: true } });
    case "cliente": return prisma.cliente.findFirst({ where: { id: p.id, empresaId }, select: { ativo: true, _count: { select: { unidades: true, ordensServico: true, orcamentos: true, contratos: true, contasReceber: true } } } });
    case "local": return prisma.unidade.findFirst({ where: { id: p.id, empresaId }, select: { ativo: true, _count: { select: { equipamentos: true, ordensServico: true, orcamentos: true } } } });
    case "equipamento": return { ficha: await prisma.equipamento.findFirst({ where: { id: p.id, empresaId }, select: { ativo: true } }), visitas: await prisma.atividadeEquipamento.count({ where: { equipamentoId: p.id } }) };
    case "transferencia": return prisma.transferenciaConta.findFirst({ where: { id: p.id, empresaId }, select: { valor: true, data: true } });
    case "acordo": return contasDe("receber", [p.id], empresaId);
    case "fatura": return prisma.medicao.findFirst({ where: { id: p.id, empresaId }, select: { status: true, valorLiquido: true } });
    case "despesa": return prisma.despesaCampo.findFirst({ where: { id: p.id, empresaId }, select: { status: true, valor: true } });
    // Editado, enviado ao fornecedor ou recebido: o pedido já andou
    case "compra": return prisma.pedidoCompraInterno.findFirst({ where: { id: p.id, empresaId }, select: { status: true, atualizadoEm: true } });
    case "separacao": return prisma.osMaterial.findMany({ where: { id: { in: p.materiais.map((m) => m.id) }, ordemServico: { id: p.osId, empresaId } }, select: { id: true, quantidade: true, quantidadeSeparada: true, estadoSeparacao: true }, orderBy: { id: "asc" } });
    case "conciliacao": return prisma.extratoItem.findMany({ where: { empresaId, id: { in: p.pares.map(([i]) => i) } }, select: { id: true, situacao: true }, orderBy: { id: "asc" } });
  }
}
async function marcar(passos: Passo[], empresaId: string) {
  const estados = [];
  for (const p of passos) estados.push(await estadoDoPasso(p, empresaId));
  return createHash("sha256").update(JSON.stringify(estados)).digest("base64url").slice(0, 22);
}

/* ───────── antes de gravar ───────── */

interface Antes {
  contas?: Awaited<ReturnType<typeof contasDe>>;
  visita?: Awaited<ReturnType<typeof visitaDe>>;
  os?: Awaited<ReturnType<typeof osDe>>;
  anexos?: string[];
  aceite?: CamposDoAceite | null;
}

export async function fotoDeAntes(c: ConteudoProposta, ctx: ContextoIA): Promise<Antes> {
  if (SEM_DESFAZER[c.tipo]) return {};
  const d = c.dados as Record<string, any>;
  const { empresaId } = ctx;
  if (/^(baixar|vencimento|trocar_conta)_/.test(c.tipo)) return { contas: await contasDe(ladoDe(c.tipo), d.lote ? d.lote.ids : [String(d.contaId)], empresaId) };
  if (c.tipo === "agendar_visita" || c.tipo === "trocar_tecnico" || c.tipo === "cancelar_visita") return { visita: await visitaDe(String(d.atividadeId), empresaId) };
  if (c.tipo === "aceitar_chamado") return { aceite: await camposAntesDoAceite(empresaId, String(d.ordemServicoId)) };
  if (c.tipo === "ajustar_os") return { os: await osDe(String(d.ordemServicoId), empresaId) };
  if (c.tipo === "anexar_pagar" || c.tipo === "anexar_receber") return { anexos: await anexosDe(ladoDe(c.tipo), String(d.contaId), empresaId) };
  return {};
}

/* ───────── depois de gravar: os passos da volta ───────── */

type Plano = { passos: Passo[]; texto: string; feito: string; precisa?: [string, Acao]; precisaTambem?: [string, Acao] } | null;

/** Quem executava a visita, no formato da tela (null: não tinha ninguém, e a tela não aceita visita sem técnico) */
function composicao(v: NonNullable<Antes["visita"]>) {
  const ids = [...new Set([v.tecnicoId, ...v.tecnicosEquipe.map((x) => x.tecnicoId)].filter((x): x is string => !!x))];
  if (!ids.length) return null;
  return { tecnicoIds: ids, responsavelId: v.tecnicoId ?? ids[0], equipeId: v.equipeId, equipeIds: v.equipes.map((x) => x.equipeId) };
}
const mesmaGente = (a: NonNullable<Antes["visita"]>, b: NonNullable<Antes["visita"]>) => JSON.stringify(composicao(a)) === JSON.stringify(composicao(b));
/** Agrupa as contas pelo valor antigo: um lote para cada vencimento ou conta bancária que havia */
function grupos<T extends { id: string }>(l: T[], chave: (x: T) => string | null): [string, string[]][] | null {
  const m = new Map<string, string[]>();
  for (const x of l) {
    const k = chave(x);
    if (!k) return null;
    m.set(k, [...(m.get(k) ?? []), x.id]);
  }
  return [...m];
}

async function planejar(c: ConteudoProposta, antes: Antes, registro: string, ids: string[], ctx: ContextoIA, avisado = false): Promise<Plano> {
  const d = c.dados as Record<string, any>;
  const { empresaId } = ctx;
  const lado = ladoDe(c.tipo);

  switch (c.tipo) {
    case "criar_os": case "os_do_orcamento": {
      const os = await osDe(registro, empresaId);
      // O e-mail que já saiu não volta: a pessoa sabe antes de desfazer
      const avisado = os && c.tipo === "criar_os" && await prisma.osHistorico.count({ where: { ordemServicoId: registro, ordemServico: { empresaId }, acao: ACAO_HISTORICO_AVISO_VISITA } });
      return os && { passos: [{ op: "cancelar_os", id: registro }], texto: `A ${os.numero} fica cancelada.${avisado ? " O e-mail enviado ao cliente não volta." : ""}`, feito: `${os.numero} cancelada.`, precisa: ["ordens", "excluir"] };
    }
    case "agendar_visita": case "trocar_tecnico": {
      const v = antes.visita, agora = await visitaDe(String(d.atividadeId), empresaId);
      if (!v || !agora || (v.semHorario && v.dataAgendada)) return null;
      const trocouGente = !mesmaGente(v, agora), gente = composicao(v);
      if (trocouGente && !gente) return null;
      // A visita saiu de uma equipe inativa: a tela não a aceita de volta
      if (trocouGente && await prisma.equipe.count({ where: { empresaId, status: "INATIVA", id: { in: [...gente!.equipeIds, ...(gente!.equipeId ? [gente!.equipeId] : [])] } } })) return null;
      const mudouDia = v.dataAgendada?.getTime() !== agora.dataAgendada?.getTime();
      const corpo = { ...(mudouDia && { dataAgendada: v.dataAgendada?.toISOString() ?? null }), ...(trocouGente && gente) };
      if (!Object.keys(corpo).length) return null;
      const quem = trocouGente && `com ${v.tecnico?.nome ?? "a equipe de antes"}`, dia = mudouDia && (v.dataAgendada ? `para ${quandoVisita(v)}` : "a ficar sem data");
      const como = [dia, quem].filter(Boolean).join(", ");
      return { passos: [{ op: "visita", osId: String(d.ordemServicoId), id: v.id, corpo }], texto: `A visita da ${v.ordemServico.numero} volta ${como}.${avisado ? " O e-mail enviado ao cliente não volta." : ""}`, feito: `A visita da ${v.ordemServico.numero} voltou ${como}.` };
    }
    case "cancelar_visita": {
      const v = antes.visita, agora = await visitaDe(String(d.atividadeId), empresaId);
      // Sem esta visita a OS pode ter passado para Concluída (e o relatório saído): aí se resolve na tela da OS
      if (!v || agora?.status !== "CANCELADA" || agora.ordemServico.status === "CONCLUIDA") return null;
      return { passos: [{ op: "visita", osId: String(d.ordemServicoId), id: v.id, corpo: { status: "AGENDADA" } }], texto: `A visita volta para a agenda, ${quandoVisita(v)}.`, feito: `Visita da ${v.ordemServico.numero} de volta na agenda, ${quandoVisita(v)}.` };
    }
    case "nova_visita": {
      const v = await visitaDe(registro, empresaId);
      return v && { passos: [{ op: "visita", osId: String(d.ordemServicoId), id: v.id, corpo: { status: "CANCELADA" } }], texto: `A visita de ${quandoVisita(v)} fica cancelada.`, feito: `Visita da ${v.ordemServico.numero} de ${quandoVisita(v)} cancelada.` };
    }
    case "aceitar_chamado": {
      const osId = String(d.ordemServicoId), v = await visitaDe(registro, empresaId);
      if (!antes.aceite || !v) return null;
      return {
        passos: [{ op: "aceite", osId, id: v.id, antes: antes.aceite }],
        texto: `A solicitação ${d.numero} volta para pendente e a visita de ${quandoVisita(v)} fica cancelada. Só enquanto a visita não começou.${avisado ? " O e-mail enviado ao cliente não volta." : ""}`,
        feito: `Solicitação ${d.numero} de volta para pendente. Visita de ${quandoVisita(v)} cancelada.`,
      };
    }
    case "ajustar_os": {
      const id = String(d.ordemServicoId), o = antes.os, agora = await osDe(id, empresaId);
      if (!o || !agora) return null;
      const dia = (x: Date | null) => (x ? chaveDiaCivil(x) : null);
      const prazo = dia(o.prazoExecucao) !== dia(agora.prazoExecucao), prioridade = o.prioridade !== agora.prioridade;
      const partes = [prioridade && `prioridade ${LABELS_PRIORIDADE[o.prioridade] ?? o.prioridade}`, prazo && `prazo ${o.prazoExecucao ? dia(o.prazoExecucao)!.split("-").reverse().join("/") : "não informado"}`].filter(Boolean);
      if (!partes.length) return null;
      return { passos: [{ op: "os", id, corpo: { ...(prioridade && { prioridade: o.prioridade }), ...(prazo && { prazoExecucao: dia(o.prazoExecucao) }) } }], texto: `A ${o.numero} volta para ${partes.join(" e ")}.`, feito: `A ${o.numero} voltou para ${partes.join(" e ")}.` };
    }
    case "criar_despesa": case "criar_cobranca": {
      const contas = await contasDe(lado, ids, empresaId);
      if (!contas.length) return null;
      const pagas = contas.flatMap((x) => x.baixas.map((b): [string, string] => [x.id, b]));
      const quais = contas.length === 1 ? `A ${contas[0].numero} fica cancelada` : `As ${contas.length} contas ficam canceladas`;
      return {
        passos: [...(pagas.length ? [{ op: "estornar" as const, lado, pares: pagas }] : []), { op: "lote", lado, corpo: { acao: "cancelar", ids: contas.map((x) => x.id), motivo: MOTIVO } }],
        texto: `${quais}${pagas.length ? ", com o pagamento estornado" : ""}.`, feito: contas.length === 1 ? `${contas[0].numero} cancelada.` : `${contas.length} contas canceladas.`,
      };
    }
    case "baixar_pagar": case "baixar_receber": {
      const agora = await contasDe(lado, antes.contas?.map((x) => x.id) ?? [], empresaId);
      const novas = agora.flatMap((x) => x.baixas.filter((b) => !antes.contas!.find((y) => y.id === x.id)!.baixas.includes(b)).map((b): [string, string] => [x.id, b]));
      if (!novas.length) return null;
      const n = new Set(novas.map(([x]) => x)).size, um = agora.find((x) => x.id === novas[0][0])!.numero, oQue = lado === "pagar" ? "pagamento" : "recebimento";
      return {
        passos: [{ op: "estornar", lado, pares: novas }], texto: `O ${oQue} é estornado e ${n === 1 ? `a ${um} volta` : `as ${n} contas voltam`} para em aberto.`,
        feito: `${n === 1 ? `${oQue === "pagamento" ? "Pagamento" : "Recebimento"} da ${um} estornado` : `${n} ${oQue}s estornados`}.`,
      };
    }
    case "vencimento_pagar": case "vencimento_receber": case "trocar_conta_pagar": case "trocar_conta_receber": {
      const contas = (antes.contas ?? []).filter((x) => ids.includes(x.id)), venc = c.tipo.startsWith("vencimento");
      const g = grupos(contas, (x) => (venc ? (x.dataVencimento ? chaveDiaCivil(x.dataVencimento) : null) : x.contaBancariaId));
      if (!g?.length) return null;
      const n = contas.length, um = contas[0].numero, dia = venc && g.length === 1 ? g[0][0].split("-").reverse().join("/") : null;
      const para = venc ? `ao vencimento ${dia ?? "de antes"}` : "à conta bancária de antes";
      return {
        passos: g.map(([v, l]) => ({ op: "lote", lado, corpo: venc ? { acao: "vencimento", ids: l, vencimento: { modo: "data", data: v } } : { acao: "conta", ids: l, contaBancariaId: v } })),
        texto: `${n === 1 ? `A ${um} volta` : `As ${n} contas voltam`} ${para}.`,
        feito: `${n === 1 ? um : `${n} contas`} de volta ${para}.`,
      };
    }
    case "excluir_pagar": case "excluir_receber": {
      const contas = await contasDe(lado, ids, empresaId);
      if (!contas.length) return null;
      const n = contas.length;
      return { passos: [{ op: "reabrir", lado, ids: contas.map((x) => x.id) }], texto: n === 1 ? `A ${contas[0].numero} volta para em aberto.` : `As ${n} contas voltam para em aberto.`, feito: `${n === 1 ? `${contas[0].numero} reaberta` : `${n} contas reabertas`}.` };
    }
    case "anexar_pagar": case "anexar_receber": {
      const id = String(d.contaId), novo = (await anexosDe(lado, id, empresaId)).find((a) => !antes.anexos?.includes(a));
      return novo ? { passos: [{ op: "anexo", lado, id, anexoId: novo }], texto: `O comprovante sai da ${d.numero}.`, feito: `Comprovante tirado da ${d.numero}.` } : null;
    }
    case "novo_orcamento": return { passos: [{ op: "orcamento", id: registro }], texto: "O orçamento fica cancelado.", feito: "Orçamento cancelado.", precisa: ["orcamentos", "excluir"] };
    case "novo_cliente": return { passos: [{ op: "cliente", id: registro }], texto: "O cliente fica inativo no cadastro.", feito: "Cliente inativado.", precisa: ["clientes", "excluir"] };
    case "novo_local": return { passos: [{ op: "local", id: registro }], texto: "O local fica inativo no cadastro.", feito: "Local inativado." };
    case "novo_equipamento": return { passos: [{ op: "equipamento", id: registro }], texto: "O equipamento fica inativo no cadastro.", feito: "Equipamento inativado.", precisa: ["equipamentos", "excluir"] };
    case "novo_conjunto": {
      // Só o que o cartão criou, do equipamento para o cliente. O local do cliente novo fica inativo com ele
      const de = (k: string) => ids.filter((x) => x.startsWith(`${k}:`)).map((x) => x.slice(k.length + 1));
      const [cliente] = de("cliente"), [local] = de("local"), equipamentos = de("equipamento");
      const dono = cliente ? { op: "cliente" as const, id: cliente } : local ? { op: "local" as const, id: local } : null;
      const quais = [cliente ? "cliente" : local ? "local" : "", equipamentos.length ? plural(equipamentos.length, "equipamento", `${equipamentos.length} equipamentos`) : ""].filter(Boolean);
      const varios = quais.length > 1 || equipamentos.length > 1;
      return {
        passos: [...equipamentos.map((id) => ({ op: "equipamento" as const, id })), ...(dono ? [dono] : [])],
        texto: varios ? `Ficam inativos no cadastro: ${quais.join(" e ")}.` : `O ${quais[0]} fica inativo no cadastro.`,
        feito: varios ? `Inativados: ${quais.join(" e ")}.` : `${quais[0][0].toUpperCase()}${quais[0].slice(1)} inativado.`,
        precisa: cliente ? ["clientes", "excluir"] : ["clientes", "editar"],
        ...(equipamentos.length && { precisaTambem: ["equipamentos", "excluir"] as [string, Acao] }),
      };
    }
    case "separar_material": return {
      passos: [{ op: "separacao", osId: String(d.ordemServicoId), materiais: (d.linhas as { id: string; antes: number }[]).map((l) => ({ id: l.id, quantidade: l.antes })) }],
      texto: `Volta ao estoque, da ${d.numero}: ${d.resumo}.`, feito: `Separação desfeita na ${d.numero}: ${d.resumo}.`,
    };
    case "transferir": return { passos: [{ op: "transferencia", id: registro }], texto: "A transferência é excluída e sai do saldo das duas contas.", feito: "Transferência excluída." };
    case "renegociar": return { passos: [{ op: "acordo", id: registro }], texto: "O acordo é cancelado e as contas de antes voltam a receber.", feito: "Acordo desfeito. As contas de antes voltaram." };
    case "faturar_os": return { passos: [{ op: "fatura", id: registro }], texto: "A fatura e a conta a receber dela ficam canceladas.", feito: "Fatura cancelada." };
    case "despesa_os": return { passos: [{ op: "despesa", id: registro }], texto: "A despesa sai da OS.", feito: "Despesa excluída da OS.", precisa: ["financeiro", "fluxoCaixa"] };
    case "pedir_compra": return { passos: [{ op: "compra", id: registro }], texto: "O pedido de compra fica cancelado.", feito: "Pedido de compra cancelado." };
    case "conciliar": case "lancar_extrato": {
      const pares = (c.tipo === "conciliar" ? (d.pares as { itemId: string; chave: string }[]).filter((p) => ids.includes(p.itemId)) : [{ itemId: String(d.itemId), chave: "" }])
        .map((p): [string, "MANTER" | "ESTORNAR" | "EXCLUIR"] => [p.itemId, c.tipo === "lancar_extrato" ? "EXCLUIR" : lerChave(p.chave)?.origem.endsWith("_ABERTA") ? "ESTORNAR" : "MANTER"]);
      if (!pares.length) return null;
      const n = pares.length, baixou = pares.some(([, m]) => m === "ESTORNAR");
      if (c.tipo === "lancar_extrato") return { passos: [{ op: "conciliacao", pares }], texto: "A despesa é excluída e o lançamento do banco volta para as pendentes.", feito: "Despesa excluída. O lançamento do banco voltou para as pendentes." };
      return {
        passos: [{ op: "conciliacao", pares }],
        texto: `${plural(n, "O lançamento do banco volta", `Os ${n} lançamentos do banco voltam`)} para as pendentes${baixou ? ", com a baixa estornada" : ""}.`,
        feito: `${plural(n, "Conciliação desfeita", `${n} conciliações desfeitas`)}.`,
      };
    }
    default: return null;
  }
}

/** A volta da ação que acabou de ser gravada (null: não tem, ou o perfil não pode fazê-la na tela) */
export async function montarVolta(c: ConteudoProposta, antes: Antes, r: { registro: string; ids?: string[]; href?: string; avisado?: boolean }, ctx: ContextoIA): Promise<{ volta: Volta; texto: string } | null> {
  if (SEM_DESFAZER[c.tipo]) return null;
  const p = await planejar(c, antes, r.registro, r.ids ?? [r.registro], ctx, r.avisado);
  if (!p || (p.precisa && !pode(ctx.permissoes, p.precisa[0], p.precisa[1], ctx.role))) return null;
  if (c.tipo === "despesa_os" && ehTecnico(ctx)) return null;
  if (p.precisaTambem && !pode(ctx.permissoes, p.precisaTambem[0], p.precisaTambem[1], ctx.role)) return null;
  return { volta: { passos: p.passos, marca: await marcar(p.passos, ctx.empresaId), feito: p.feito, ...(r.href && { href: r.href }) }, texto: p.texto };
}

/* ───────── o Desfazer ───────── */

const comId = (id: string) => ({ params: Promise.resolve({ id }) });

/** Cada chamada do passo, na ordem. Uma a uma: a que falhar para o resto */
function chamadas(p: Passo, ctx: ContextoIA, a: Ajuda): (() => Promise<Response>)[] {
  switch (p.op) {
    case "aceite": return [async () => await escopoBarra("ordem", p.osId)
      ?? (await voltarParaPendente({ empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, osId: p.osId, visitaId: p.id, antes: p.antes }) ? NextResponse.json({ ok: true }) : NextResponse.json({ erro: MSG_MUDOU_DEPOIS }, { status: 409 }))];
    case "estornar": return p.pares.map(([conta, baixa]) => () => (p.lado === "pagar"
      ? estornarPagamento(a.pedido(`/api/contas-pagar/${conta}/pagamentos/estornar`, "POST", { pagamentoId: baixa, motivo: MOTIVO }), comId(conta))
      : estornarRecebimento(a.pedido(`/api/contas-receber/${conta}/recebimentos/estornar`, "POST", { recebimentoId: baixa, motivo: MOTIVO }), comId(conta))));
    case "lote": return [() => (p.lado === "pagar" ? lotePagar : loteReceber)(a.pedido(`/api/contas-${p.lado}/lote`, "POST", p.corpo))];
    case "reabrir": return p.ids.map((id) => () => (p.lado === "pagar" ? reabrirPagar : reabrirReceber)(a.pedido(`/api/contas-${p.lado}/${id}/reabrir`, "POST", {}), comId(id)));
    case "anexo": return [() => (p.lado === "pagar" ? tirarAnexoPagar : tirarAnexoReceber)(a.pedido(`/api/contas-${p.lado}/${p.id}/anexos/${p.anexoId}`, "DELETE", {}), { params: Promise.resolve({ id: p.id, anexoId: p.anexoId }) })];
    case "visita": return [() => salvarAtividade(a.pedido(`/api/ordens/${p.osId}/atividades/${p.id}`, "PUT", p.corpo), { params: Promise.resolve({ id: p.osId, atividadeId: p.id }) })];
    case "os": return [() => salvarOs(a.pedido(`/api/ordens/${p.id}`, "PUT", p.corpo), comId(p.id))];
    case "cancelar_os": return [() => cancelarOs(a.pedido(`/api/ordens/${p.id}`, "DELETE", { motivo: MOTIVO }), comId(p.id))];
    case "orcamento": return [() => cancelarOrcamento(a.pedido(`/api/orcamentos/${p.id}`, "DELETE", {}), comId(p.id))];
    case "cliente": return [() => inativarCliente(a.pedido(`/api/clientes/${p.id}`, "DELETE", {}), comId(p.id))];
    case "local": return [() => inativarLocal(a.pedido(`/api/unidades/${p.id}`, "DELETE", {}), comId(p.id))];
    case "equipamento": return [() => inativarEquipamento(a.pedido(`/api/equipamentos/${p.id}`, "DELETE", {}), comId(p.id))];
    case "transferencia": return [() => excluirTransferencia(a.pedido(`/api/financeiro/transferencias/${p.id}`, "DELETE", {}), comId(p.id))];
    case "acordo": return [() => desfazerAcordo(a.pedido(`/api/contas-receber/${p.id}/renegociacao/desfazer`, "POST", { motivo: MOTIVO }), comId(p.id))];
    case "fatura": return [() => acaoFatura(a.pedido(`/api/medicoes/${p.id}/acao`, "POST", { acao: "CANCELAR" }), comId(p.id))];
    case "despesa": return [() => excluirDespesa(a.pedido(`/api/despesas-campo/${p.id}/excluir`, "POST", { motivo: MOTIVO }), comId(p.id))];
    case "compra": return [() => cancelarCompra(a.pedido(`/api/pedidos-compra/${p.id}/cancelar`, "POST", { motivo: MOTIVO }), comId(p.id))];
    case "separacao": return [() => separarMaterial(a.pedido(`/api/ordens/${p.osId}/separacao`, "POST", { materiais: p.materiais }), comId(p.osId))];
    case "conciliacao": return p.pares.map(([itemId, modo]) => () => desfazerConciliacao(a.pedido(`/api/financeiro/conciliacao/${itemId}/desfazer`, "POST", { modo, ...(modo !== "MANTER" && { motivo: MOTIVO }) }), { params: Promise.resolve({ itemId }) }));
  }
}

/** O lote responde 200 com o que ficou de fora: isso também é falha aqui */
async function recusaDoLote(r: Response): Promise<string | null> {
  const j = await r.clone().json().catch(() => null) as { ignoradas?: { numero: string; motivo: string }[] } | null;
  return j?.ignoradas?.length ? j.ignoradas.slice(0, 2).map((x) => `${x.numero}: ${x.motivo}`).join(" ") : null;
}

export async function executarVolta(tipo: TipoAcao, v: Volta, ctx: ContextoIA, a: Ajuda) {
  // O motivo certo antes do geral: quem aceitou precisa saber que a visita já começou
  for (const p of v.passos) {
    const comecou = p.op === "aceite" && await visitaJaComecou(ctx.empresaId, p.osId, p.id);
    if (comecou) return { ok: false as const, erro: `${comecou} A solicitação não volta para pendente.`, status: 409 };
  }
  if (await marcar(v.passos, ctx.empresaId) !== v.marca) return { ok: false as const, erro: MSG_MUDOU_DEPOIS, status: 409 };
  const filas = v.passos.flatMap((p) => chamadas(p, ctx, a).map((chamar) => ({ p, chamar })));
  let feitas = 0;
  for (const { p, chamar } of filas) {
    const r = await chamar();
    const erro = !r.ok ? await a.erroDa(r) : p.op === "lote" ? await recusaDoLote(r) : null;
    if (!erro) { feitas++; continue; }
    if (!feitas) return { ok: false as const, erro, status: r.ok ? 409 : r.status };
    // Parou no meio: diz o que ficou por fazer, sem fingir que voltou tudo
    return { ok: true as const, feito: { texto: `Desfeito em parte. Confira na tela: ${erro}`, ...(v.href && { href: v.href }) }, registro: tipo };
  }
  const daOs = v.passos.find((p) => p.op === "visita" || p.op === "os" || p.op === "aceite" || p.op === "separacao");
  if (daOs) {
    await notaNoHistorico("osId" in daOs ? daOs.osId : (daOs as { id: string }).id, ctx, `Desfeito: ${v.feito} ${a.nota}`);
  }
  return { ok: true as const, feito: { texto: v.feito, ...(v.href && { href: v.href }) }, registro: tipo };
}
