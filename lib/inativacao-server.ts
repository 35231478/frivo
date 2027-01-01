import type { Prisma } from "@prisma/client";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { prisma } from "@/lib/prisma";
import { A_PAGAR_EM_ABERTO, comPendencia, contaVencida, OBRA_EM_ANDAMENTO, OS_EM_ABERTO, type PendenciasDoLote } from "@/lib/clientes/pendencias";
import { formatarData, formatarMoeda } from "@/lib/utils";
import { orcamentoJaFaturado } from "@/lib/faturamento-os";
import { obrasQueCobram } from "@/lib/projetos/obra-que-cobra-server";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { rotuloSerieNf } from "@/lib/nfe/nota-nfe";
import { avisosInativarCliente, avisosInativarContato, avisosInativarEndereco, bloqueioInativarEndereco } from "@/lib/cadastros/regras-arquivar";
import { comMesAberto } from "@/lib/financeiro/mes-fechado-server";
import { temModulo } from "@/lib/modulos/servidor";
import { msgColaboradorComContratos, msgEquipeComContratos } from "@/lib/equipes/contratos-da-equipe";
import { whereContratosDaEquipe } from "@/lib/equipes/contratos-da-equipe-server";
import { whereVisitaDaEquipeInativa } from "@/lib/equipes/visitas-da-equipe-inativa";
import { STATUS_OS_EM_ABERTO } from "@/lib/os/sem-tecnico";

/**
 * Regras de inativação (soft-delete) de Orçamentos, Colaboradores, Equipes e Veículos.
 * Nada é apagado: o registro sai das listas padrão e pode ser reativado.
 *
 * Cada função devolve:
 * - `bloqueio`: motivo que IMPEDE a inativação (o servidor responde 409 com essa mensagem);
 * - `avisos`: impactos que não impedem, mas o usuário precisa saber antes de confirmar.
 * A mesma função alimenta o modal (GET …/impacto) e a rota que inativa (DELETE).
 */
export interface Impacto {
  bloqueio: string | null;
  avisos: string[];
  /** Colaborador que também é usuário do sistema: o modal oferece inativar o login junto */
  usuarioVinculado?: { id: string; nome: string; email: string } | null;
  /** Orçamento: a previsão antiga (conta PREVISTO da aprovação, antes da Opção A) que é cancelada junto */
  previstasACancelar?: string[];
  /** Equipe ou colaborador: os contratos ativos que atende. Seguram a inativação, e o modal pede quem assume */
  contratosDaEquipe?: string[];
  /** Colaborador: as visitas marcadas e sem início com ele (responsável ou equipe), que a janela oferece trocar */
  visitasAbertas?: number;
}

const plural = (n: number, s: string, p: string) => `${n} ${n === 1 ? s : p}`;
// VO-23: a palavra no singular ou no plural, sem o número (no lugar do "contrato(s)")
const forma = (n: number, s: string, p: string) => (n === 1 ? s : p);
const lista = (itens: string[], max = 3) => itens.slice(0, max).join(", ") + (itens.length > max ? ` e mais ${itens.length - max}` : "");

/* ───────── Orçamento (inativar = status CANCELADO) ───────── */
/**
 * Opção A (P2): cancelar fica LIVRE para o orçamento aprovado e ainda não faturado. Bloqueia só:
 * - convertido em contrato, ou cobrado por uma obra (o plano de recebimento ou as medições dela);
 * - já faturado (medição/fatura viva, direto ou pela OS gerada — a mesma regra das travas);
 * - conta a receber dele que já é cobrança de verdade (liberada, recebida, com boleto emitido ou
 *   ligada a uma medição).
 * A previsão antiga (conta PREVISTO que a aprovação criava antes da Opção A, sem medição e sem
 * boleto) não bloqueia: é cancelada junto, com motivo e evento (cancelarPrevistasDoOrcamento).
 * O bloqueio por OS em execução continua como era (não é do financeiro). A OS de garantia não segura o orçamento: ela
 * não cobra por ele (D-35). `ignorarOsId`: a OS que está virando garantia agora.
 * `semFinanceiro`: quem cancela a venda inteira (lib/nfe/venda-da-nota-server) confere a fatura e as contas à parte e as
 * cancela antes; aqui ficam só as outras travas.
 */
export async function impactoOrcamento(id: string, empresaId: string, op: { semFinanceiro?: boolean; ignorarOsId?: string } = {}): Promise<Impacto | null> {
  const o = await prisma.orcamento.findFirst({
    where: { id, empresaId },
    select: {
      status: true, assinadoEm: true,
      contratoGerado: { select: { numero: true, status: true } },
      ordensServico: { select: { ordemServico: { select: { id: true, numero: true, chamadoNumero: true, status: true, emGarantia: true } } } },
      contasReceber: {
        where: { status: { not: "CANCELADO" }, excluidaEm: null },
        select: { id: true, numero: true, status: true, valor: true, medicaoId: true, boletoStatus: true },
      },
      pedidosCompra: { where: { status: { notIn: ["CANCELADO"] as any } }, select: { numero: true } },
    },
  });
  if (!o) return null;
  const avisos: string[] = [];

  if (o.status === "CONVERTIDA" || o.contratoGerado) {
    const ct = o.contratoGerado?.numero;
    return {
      bloqueio: `Este orçamento já foi convertido no contrato ${ct ?? "gerado a partir dele"}. Cancelar o orçamento deixaria o contrato sem a proposta de origem. Para encerrar, altere o status do contrato em Contratos.`,
      avisos,
    };
  }
  const obra = (await obrasQueCobram(empresaId, [id])).get(id);
  if (obra) return { bloqueio: `Este orçamento é cobrado pela obra ${obra.numero}. Cancele a obra e as contas dela antes de cancelar o orçamento.`, avisos };
  const faturado = op.semFinanceiro ? null : await orcamentoJaFaturado(id);
  if (faturado) {
    const rotulo = `fatura ${faturado.numero.replace(/^MED-/, "")}`;
    return {
      bloqueio: `Este orçamento já foi faturado (${rotulo}). Cancele a fatura no Financeiro antes de cancelar o orçamento.`,
      avisos,
    };
  }
  const previstas = o.contasReceber.filter(previstaAntigaCancelavel);
  const cobrancas = o.contasReceber.filter((c) => !previstaAntigaCancelavel(c));
  if (cobrancas.length && !op.semFinanceiro) {
    return {
      bloqueio: `Este orçamento já tem cobrança no financeiro (${lista(cobrancas.map((c) => `conta a receber ${c.numero}`))}). Cancele ou estorne no Contas a Receber antes de cancelar o orçamento.`,
      avisos,
    };
  }
  // A nota da mercadoria continua valendo na SEFAZ: sai antes, cancelada ou devolvida. No cancelar da própria nota
  // (semFinanceiro) quem confere é ele
  const nota = op.semFinanceiro ? null : await notaDaVendaEmAberto(empresaId, id);
  if (nota) return { bloqueio: `${nota.rotulo} ${nota.emitida ? "está emitida: cancele ou devolva a nota" : "está em transmissão: espere a resposta da SEFAZ"} antes de cancelar.`, avisos };
  const osAtivas = o.ordensServico.map((v) => v.ordemServico).filter((os) => os.status !== "CANCELADA");
  const osQueSeguram = osAtivas.filter((os) => !os.emGarantia && os.id !== op.ignorarOsId);
  if (o.status === "APROVADO" && osQueSeguram.length) {
    return {
      bloqueio: `Este orçamento aprovado gerou ${forma(osQueSeguram.length, "a", "as")} ${lista(osQueSeguram.map((os) => rotuloDaOs(os.chamadoNumero ?? os.numero)))}. Desvincule o orçamento na aba Orçamentos da OS (ou cancele a OS) antes de cancelá-lo.`,
      avisos,
    };
  }

  if (o.status === "APROVADO") avisos.push(`O cliente já aprovou este orçamento${o.assinadoEm ? ` em ${formatarData(o.assinadoEm)}` : ""}. Ao cancelar, o link público passa a mostrar "cancelado".`);
  else if (o.status === "ENVIADO") avisos.push(`Ele já foi enviado ao cliente: o link público passa a mostrar "cancelado" e os lembretes automáticos param.`);
  if (previstas.length) avisos.push(`A previsão ${lista(previstas.map((c) => `${c.numero} (${formatarMoeda(Number(c.valor))})`))} no Contas a Receber é cancelada junto.`);
  if (osAtivas.length) avisos.push(`Está vinculado ${forma(osAtivas.length, "à", "às")} ${lista(osAtivas.map((os) => rotuloDaOs(os.chamadoNumero ?? os.numero)))}. O vínculo é mantido (aparece como cancelado na OS).`);
  if (o.pedidosCompra.length) avisos.push(`Tem ${plural(o.pedidosCompra.length, "pedido de compra", "pedidos de compra")} ${forma(o.pedidosCompra.length, "vinculado", "vinculados")} (${lista(o.pedidosCompra.map((p) => p.numero))}) — ${forma(o.pedidosCompra.length, "ele não é cancelado", "eles não são cancelados")} automaticamente.`);
  return { bloqueio: null, avisos, previstasACancelar: previstas.map((c) => c.id) };
}

/** A NF-e de produto da venda que ainda vale: a caminho ou emitida, sem devolução do valor inteiro. null = nenhuma */
async function notaDaVendaEmAberto(empresaId: string, orcamentoId: string): Promise<{ rotulo: string; emitida: boolean } | null> {
  const notas = await prisma.notaFiscalProduto.findMany({
    where: { empresaId, entrada: false, status: { in: ["ENVIANDO", "PROCESSANDO", "CONCLUIDO"] }, OR: [{ orcamentoId }, { contaReceber: { orcamentoId } }] },
    orderBy: { numero: "asc" },
    select: { serie: true, numero: true, status: true, valorTotal: true, devolucoes: { where: { status: "CONCLUIDO" }, select: { valorTotal: true } } },
  });
  const n = notas.find((x) => x.status !== "CONCLUIDO" || Math.round((Number(x.valorTotal) - x.devolucoes.reduce((s, d) => s + Number(d.valorTotal), 0)) * 100) > 0);
  return n ? { rotulo: `A NF-e ${rotuloSerieNf(n.serie, n.numero)}`, emitida: n.status === "CONCLUIDO" } : null;
}

/** Previsão antiga do orçamento: ainda PREVISTO, sem medição e sem boleto emitido (nunca foi cobrança) */
function previstaAntigaCancelavel(c: { status: string; medicaoId: string | null; boletoStatus: string | null }) {
  return c.status === "PREVISTO" && !c.medicaoId && c.boletoStatus !== "EMITIDO";
}

/**
 * Cancela, junto com o orçamento, a previsão antiga dele (conta PREVISTO sem medição e sem boleto):
 * status CANCELADO com motivo e evento — nada é apagado. Confere de novo na própria escrita (só
 * cancela o que ainda é previsão pura). Devolve quantas cancelou.
 */
export function cancelarPrevistasDoOrcamento(
  db: Prisma.TransactionClient,
  orc: { id: string; codigo: string; empresaId: string },
  usuarioId?: string | null,
) {
  return comMesAberto(db, orc.empresaId, { receber: { orcamentoId: orc.id } }, () => cancelarPrevistasDoOrcamentoSemTrava(db, orc, usuarioId));
}

async function cancelarPrevistasDoOrcamentoSemTrava(
  db: Prisma.TransactionClient,
  orc: { id: string; codigo: string; empresaId: string },
  usuarioId?: string | null,
) {
  const alvos = await db.contaReceber.findMany({
    where: { orcamentoId: orc.id, empresaId: orc.empresaId, status: "PREVISTO", medicaoId: null, excluidaEm: null, OR: [{ boletoStatus: null }, { boletoStatus: { not: "EMITIDO" } }] },
    select: { id: true },
  });
  const motivo = `Orçamento ${orc.codigo} cancelado`;
  let n = 0;
  for (const c of alvos) {
    const r = await db.contaReceber.updateMany({
      where: { id: c.id, status: "PREVISTO", medicaoId: null },
      data: { status: "CANCELADO", canceladaEm: new Date(), motivoCancelamento: motivo },
    });
    if (!r.count) continue;
    n++;
    await db.contaReceberEvento.create({
      data: { empresaId: orc.empresaId, contaReceberId: c.id, tipo: "CANCELADA", detalhe: `${motivo}: a previsão sai do Contas a Receber.`, usuarioId: usuarioId ?? null },
    });
  }
  return n;
}

/** Obra em que ainda se trabalha (nem cancelada, nem entregue, nem encerrada) */
const OBRA_ABERTA = { ativo: true, situacao: { notIn: ["ENTREGUE", "ENCERRADO", "CANCELADO"] } };

const contratosDeQuem = async (empresaId: string, quem: string): Promise<string[]> =>
  ((await temModulo(empresaId, "contratos")) ? (await prisma.contrato.findMany({ where: whereContratosDaEquipe(empresaId, quem), select: { id: true }, orderBy: { id: "asc" } })).map((c) => c.id) : []);
const avisoDaReserva = (numeros: string[]) => `É a reserva ${forma(numeros.length, "do contrato", "dos contratos")} ${lista(numeros)}: escolha outra no contrato.`;

/* ───────── Colaborador / técnico (inativar = ativo=false + status INATIVO) ───────── */
export async function impactoColaborador(id: string, empresaId: string): Promise<Impacto | null> {
  const t = await prisma.tecnico.findFirst({
    where: { id, empresaId },
    select: {
      email: true,
      equipesLideradas: { where: { status: "ATIVA" }, select: { nome: true } },
      equipesMembro: { where: { status: "ATIVA" }, select: { nome: true } },
      veiculosResponsavel: { where: { status: { not: "INATIVO" } }, select: { placa: true } },
      contratosRecorrencia: { where: { status: "ATIVO" }, select: { numero: true } },
      contratosResponsavel: { where: { status: "ATIVO" }, select: { numero: true } },
      contratosReserva: { where: { status: "ATIVO" }, select: { numero: true } },
      clientesResponsavel: { where: { ativo: true }, select: { id: true } },
      atividadesOs: {
        where: { status: { notIn: ["CONCLUIDA", "CANCELADA"] as any }, ordemServico: { status: { notIn: ["CONCLUIDA", "CANCELADA"] } } },
        select: { ordemServico: { select: { numero: true, chamadoNumero: true } } },
      },
    },
  });
  if (!t) return null;
  const avisos: string[] = [];
  const os = [...new Set(t.atividadesOs.map((a) => a.ordemServico.chamadoNumero ?? a.ordemServico.numero))];
  if (os.length) avisos.push(`Tem ${plural(t.atividadesOs.length, "atividade em aberto", "atividades em aberto")} em ${plural(os.length, "OS", "OS")} (${lista(os)}). Elas continuam atribuídas a ele: reatribua a outro técnico nas OS.`);
  const comoMembro = await prisma.atividadeTecnico.count({
    where: { tecnicoId: id, atividade: { status: { notIn: ["CONCLUIDA", "CANCELADA"] as any }, ordemServico: { status: { notIn: ["CONCLUIDA", "CANCELADA"] } } } },
  });
  if (comoMembro) avisos.push(`Também está na equipe de ${plural(comoMembro, "atividade em aberto", "atividades em aberto")} (não como responsável). Ele continua listado nelas até a troca.`);
  if (t.contratosRecorrencia.length) avisos.push(`É o técnico das OS recorrentes ${forma(t.contratosRecorrencia.length, "do contrato", "dos contratos")} ${lista(t.contratosRecorrencia.map((c) => c.numero))}: as próximas OS geradas sairão sem técnico até a troca no contrato.`);
  if (t.contratosReserva.length) avisos.push(avisoDaReserva(t.contratosReserva.map((c) => c.numero)));
  if (t.contratosResponsavel.length) avisos.push(`É responsável ${forma(t.contratosResponsavel.length, "pelo contrato", "pelos contratos")} ${lista(t.contratosResponsavel.map((c) => c.numero))}.`);
  if (t.equipesLideradas.length) avisos.push(`Lidera ${forma(t.equipesLideradas.length, "a equipe", "as equipes")} ${lista(t.equipesLideradas.map((e) => e.nome))} — defina outro líder.`);
  if (t.equipesMembro.length) avisos.push(`Continua listado como membro de ${lista(t.equipesMembro.map((e) => e.nome))}.`);
  if (t.veiculosResponsavel.length) avisos.push(`É responsável ${forma(t.veiculosResponsavel.length, "pelo veículo", "pelos veículos")} ${lista(t.veiculosResponsavel.map((v) => v.placa))}.`);
  const visitasAbertas = await prisma.atividadeOs.count({
    where: { empresaId, status: "AGENDADA", dataAgendada: { not: null }, ordemServico: { status: { in: [...STATUS_OS_EM_ABERTO] } }, OR: [{ tecnicoId: id }, { tecnicosEquipe: { some: { tecnicoId: id } } }] },
  });
  const [planos, obras, contas] = await Promise.all([
    prisma.pmoc.findMany({ where: { empresaId, ativo: true, OR: [{ responsavelTecnicoId: id }, { tecnicoPadraoId: id }] }, select: { nome: true }, orderBy: { nome: "asc" } }),
    prisma.projeto.findMany({ where: { empresaId, ...OBRA_ABERTA, etapas: { some: { tecnicoId: id } } }, select: { numero: true }, orderBy: { numero: "asc" } }),
    prisma.contaPagar.count({ where: { empresaId, tecnicoId: id, status: { in: ["PENDENTE", "PAGO_PARCIAL", "VENCIDO"] } } }),
  ]);
  if (planos.length) avisos.push(`É responsável técnico ou técnico padrão ${forma(planos.length, "do plano", "dos planos")} ${lista(planos.map((p) => p.nome))}.`);
  if (obras.length) avisos.push(`Executa etapas ${forma(obras.length, "da obra", "das obras")} ${lista(obras.map((o) => o.numero))}: escolha outra pessoa antes de gerar novas OS.`);
  if (contas) avisos.push(`Tem ${plural(contas, "conta a pagar em aberto", "contas a pagar em aberto")}: continuam valendo.`);
  if (t.clientesResponsavel.length) avisos.push(`É o técnico responsável de ${plural(t.clientesResponsavel.length, "cliente", "clientes")}.`);
  // Também é usuário do sistema? Inativar só o colaborador não bloqueia o login: o modal oferece
  // inativar o usuário junto, pela MESMA regra de Configurações › Usuários (definirAtivoCadastro)
  const usuario = t.email
    // O dono do Frivo (SUPER_ADMIN) nunca é oferecido para inativar junto com um colaborador de mesmo e-mail
    ? await prisma.usuario.findFirst({ where: { empresaId, ativo: true, role: { not: "SUPER_ADMIN" }, email: { equals: t.email, mode: "insensitive" } }, select: { id: true, nome: true, email: true } })
    : null;
  // O mesmo aviso no Inativar, no Demitir e na troca de status: não fala na ação, só no que acontece com o login
  if (usuario) avisos.push(`Também é usuário do sistema (${usuario.email}). O login continua ativo até ser inativado.`);
  // Quem atende as preventivas de contrato ativo: os contratos vão para outro antes (sem o módulo Contratos, não seguram)
  const contratos = await contratosDeQuem(empresaId, `t:${id}`);
  return { bloqueio: contratos.length ? msgColaboradorComContratos(contratos.length) : null, avisos, usuarioVinculado: usuario, visitasAbertas, ...(contratos.length && { contratosDaEquipe: contratos }) };
}

/* ───────── Equipe (inativar = status INATIVA) ───────── */
export async function impactoEquipe(id: string, empresaId: string): Promise<Impacto | null> {
  const e = await prisma.equipe.findFirst({
    where: { id, empresaId },
    select: {
      membros: { select: { id: true } },
      veiculos: { where: { status: { not: "INATIVO" } }, select: { placa: true } },
      pmocsPadrao: { where: { ativo: true }, select: { nome: true } },
      contratosReserva: { where: { status: "ATIVO" }, select: { numero: true } },
    },
  });
  if (!e) return null;
  // Os contratos ativos vão para outra equipe antes (sem o módulo Contratos, ninguém os vê: não seguram)
  const contratos = await contratosDeQuem(empresaId, id);
  const avisos: string[] = [];
  // O responsável pela OS é sempre o técnico; a atividade guarda também a equipe escolhida, que segue nela
  const abertas = e.membros.length
    ? await prisma.ordemServico.count({
        where: {
          empresaId, status: { notIn: ["CONCLUIDA", "CANCELADA"] },
          atividades: { some: {
            OR: [{ tecnicoId: { in: e.membros.map((m) => m.id) } }, { tecnicosEquipe: { some: { tecnicoId: { in: e.membros.map((m) => m.id) } } } }],
            status: { notIn: ["CONCLUIDA", "CANCELADA"] as any },
          } },
        },
      })
    : 0;
  if (abertas) avisos.push(`Os membros desta equipe têm ${plural(abertas, "OS em aberto", "OS em aberto")}. Elas continuam com os mesmos técnicos.`);
  // As atrasadas que não foram com os contratos ficam na equipe: alguém assume pelas Pendências
  const atrasadas = await prisma.atividadeOs.count({ where: whereVisitaDaEquipeInativa(empresaId, new Date(), id) });
  if (atrasadas) avisos.push(`${plural(atrasadas, "visita atrasada continua", "visitas atrasadas continuam")} nesta equipe e ${forma(atrasadas, "aparece", "aparecem")} em Pendências até alguém assumir.`);
  const obras = await prisma.projeto.findMany({ where: { empresaId, ...OBRA_ABERTA, etapas: { some: { equipeId: id } } }, select: { numero: true }, orderBy: { numero: "asc" } });
  if (obras.length) avisos.push(`Executa etapas ${forma(obras.length, "da obra", "das obras")} ${lista(obras.map((o) => o.numero))}: escolha outra equipe antes de gerar novas OS.`);
  if (e.contratosReserva.length) avisos.push(avisoDaReserva(e.contratosReserva.map((c) => c.numero)));
  if (e.pmocsPadrao.length) avisos.push(`É a equipe padrão ${forma(e.pmocsPadrao.length, "do plano", "dos planos")} ${lista(e.pmocsPadrao.map((p) => p.nome))}.`);
  if (e.membros.length) avisos.push(`${plural(e.membros.length, "membro continua ativo como colaborador", "membros continuam ativos como colaboradores")}; só o agrupamento é inativado.`);
  if (e.veiculos.length) avisos.push(`${forma(e.veiculos.length, "O veículo", "Os veículos")} ${lista(e.veiculos.map((v) => v.placa))} ${forma(e.veiculos.length, "continua vinculado", "continuam vinculados")} a esta equipe. Se preciso, troque a equipe no cadastro do veículo.`);
  return { bloqueio: contratos.length ? msgEquipeComContratos(contratos.length) : null, avisos, ...(contratos.length && { contratosDaEquipe: contratos }) };
}

/* ───────── Veículo (inativar = status INATIVO) ───────── */
export async function impactoVeiculo(id: string, empresaId: string): Promise<Impacto | null> {
  const v = await prisma.veiculo.findFirst({
    where: { id, empresaId },
    select: {
      responsavel: { select: { nome: true } },
      equipe: { select: { nome: true } },
      colaboradoresPadrao: { where: { ativo: true }, select: { nome: true } },
      documentos: { where: { contaPagarId: { not: null } }, select: { contaPagarId: true } },
      manutencoes: { where: { contaPagarId: { not: null } }, select: { contaPagarId: true } },
      _count: { select: { checklists: true, manutencoes: true } },
    },
  });
  if (!v) return null;
  const avisos: string[] = [];
  if (v._count.checklists || v._count.manutencoes)
    avisos.push(`O histórico (${plural(v._count.checklists, "checklist", "checklists")}, ${plural(v._count.manutencoes, "manutenção", "manutenções")}) é preservado.`);
  const marcadas = await prisma.ordemServico.count({ where: { empresaId, status: { notIn: ["CONCLUIDA", "CANCELADA"] }, atividades: { some: { veiculoId: id, status: "AGENDADA" } } } });
  if (marcadas) avisos.push(`${plural(marcadas, "OS marcada continua", "OS marcadas continuam")} com este veículo: troque o veículo na OS.`);
  // Veículo vendido ou devolvido: o seguro, o IPVA e a oficina que ainda vão vencer não saem sozinhos do Financeiro
  const contas = [...v.documentos, ...v.manutencoes].map((x) => x.contaPagarId).filter((x): x is string => !!x);
  const abertas = contas.length
    ? await prisma.contaPagar.findMany({ where: { empresaId, id: { in: contas }, status: { in: ["PENDENTE", "VENCIDO", "PAGO_PARCIAL"] } }, orderBy: { numero: "asc" }, select: { numero: true } })
    : [];
  if (abertas.length)
    avisos.push(`${plural(abertas.length, "conta a pagar deste veículo continua", "contas a pagar deste veículo continuam")} em aberto no Financeiro: ${lista(abertas.map((c) => c.numero))}.`);
  if (v.responsavel) avisos.push(`O responsável (${v.responsavel.nome}) continua vinculado.`);
  if (v.equipe) avisos.push(`Continua vinculado à equipe ${v.equipe.nome}.`);
  if (v.colaboradoresPadrao.length)
    avisos.push(`É o veículo padrão de ${lista(v.colaboradoresPadrao.map((c) => c.nome))}: inativo, deixa de ser puxado nas novas OS (o vínculo fica guardado).`);
  return { bloqueio: null, avisos };
}

/** Registra o motivo da inativação no campo de observações (interno) do cadastro. */
export function anotarInativacao(observacoes: string | null, usuario: string, motivo: string, acao = "Inativado"): string {
  const linha = `[${acao} em ${formatarData(new Date(), "dd/MM/yyyy HH:mm")} por ${usuario}]${motivo ? ` Motivo: ${motivo}` : ""}`;
  return observacoes?.trim() ? `${observacoes.trim()}\n${linha}` : linha;
}

export function lerMotivo(body: unknown): string {
  const m = (body as any)?.motivo;
  return typeof m === "string" ? m.trim().slice(0, 500) : "";
}

/* ───────── Cliente (inativar = ativo false; nunca bloqueia, só avisa) ───────── */
export async function impactoCliente(id: string, empresaId: string): Promise<Impacto | null> {
  const c = await prisma.cliente.findFirst({
    where: { id, empresaId },
    select: {
      contratos: { where: { status: { in: ["ATIVO", "SUSPENSO"] } }, select: { numero: true, status: true }, orderBy: { numero: "asc" } },
      ordensServico: { where: OS_EM_ABERTO, select: { numero: true, chamadoNumero: true }, orderBy: { criadoEm: "desc" } },
      projetos: { where: OBRA_EM_ANDAMENTO, select: { numero: true }, orderBy: { numero: "asc" } },
      fornecedor: { select: { _count: { select: { contasPagar: { where: A_PAGAR_EM_ABERTO } } } } },
      portalAtivo: true,
      _count: { select: {
        orcamentos: { where: { status: { in: ["RASCUNHO", "ENVIADO", "APROVADO"] } } },
        contasReceber: { where: { status: { in: ["PREVISTO", "A_RECEBER", "ATRASADO"] } } },
        pmocs: { where: { ativo: true } },
        contatosCliente: { where: { ativo: true, senha: { not: null }, acessoBloqueadoEm: null } },
      } },
    },
  });
  if (!c) return null;
  const contasVencidas = c._count.contasReceber ? await prisma.contaReceber.count({ where: { empresaId, clienteId: id, ...contaVencida() } }) : 0;
  return {
    bloqueio: null,
    avisos: avisosInativarCliente({
      contratosAtivos: c.contratos.filter((x) => x.status === "ATIVO").map((x) => x.numero),
      contratosSuspensos: c.contratos.filter((x) => x.status === "SUSPENSO").map((x) => x.numero),
      osAbertas: c.ordensServico.map((o) => o.chamadoNumero ?? o.numero),
      obras: c.projetos.map((p) => p.numero),
      orcamentosAbertos: c._count.orcamentos,
      contasAbertas: c._count.contasReceber, contasVencidas,
      contasAPagar: c.fornecedor?._count.contasPagar ?? 0,
      pmocsAtivos: c._count.pmocs,
      acessosPortal: c.portalAtivo ? c._count.contatosCliente : 0,
    }),
  };
}

/** Inativar em lote: quantos dos escolhidos têm contrato em vigor, OS em aberto ou conta vencida, com alguns nomes */
export async function pendenciasDoLote(empresaId: string, ids: readonly string[]): Promise<PendenciasDoLote> {
  const dos = { empresaId, clienteId: { in: [...ids] } };
  const [com, contratos, os, vencidas] = await Promise.all([
    prisma.cliente.findMany({ where: { AND: [{ empresaId, id: { in: [...ids] } }, comPendencia()] }, select: { nome: true, nomeFantasia: true } }),
    prisma.contrato.count({ where: { ...dos, status: { in: ["ATIVO", "SUSPENSO"] } } }),
    prisma.ordemServico.count({ where: { ...dos, ...OS_EM_ABERTO } }),
    prisma.contaReceber.count({ where: { ...dos, ...contaVencida() } }),
  ]);
  return { total: ids.length, comPendencia: com.length, contratos, os, vencidas, nomes: com.map(nomeExibido).sort((a, b) => a.localeCompare(b, "pt-BR")).slice(0, 5) };
}

/* ───────── Endereço do cliente (unidade): bloqueia principal e equipamentos; avisa o resto ───────── */
export async function impactoEndereco(id: string, empresaId: string): Promise<(Impacto & { principal: boolean }) | null> {
  const u = await prisma.unidade.findFirst({
    where: { id, empresaId },
    select: {
      principal: true,
      _count: { select: { equipamentos: { where: { ativo: true } } } },
      contratos: { where: { contrato: { status: "ATIVO" } }, select: { contrato: { select: { numero: true } } }, orderBy: { contrato: { numero: "asc" } } },
      pmocs: { where: { ativo: true }, select: { nome: true }, orderBy: { nome: "asc" } },
      ordensServico: { where: { status: { notIn: ["CONCLUIDA", "CANCELADA"] } }, select: { numero: true, chamadoNumero: true }, orderBy: { criadoEm: "desc" } },
    },
  });
  if (!u) return null;
  return {
    principal: u.principal,
    bloqueio: bloqueioInativarEndereco({ principal: u.principal, equipamentosAtivos: u._count.equipamentos }),
    avisos: avisosInativarEndereco({
      contratosAtivos: u.contratos.map((c) => c.contrato.numero),
      // Com equipamento ativo, o plano em rascunho sai junto (…/conjunto) e o publicado impede: o aviso não se aplica
      pmocsAtivos: u._count.equipamentos && !u.principal ? [] : u.pmocs.map((p) => p.nome),
      osAbertas: u.ordensServico.map((o) => o.chamadoNumero ?? o.numero),
    }),
  };
}

/* ───────── Contato do cliente: nunca bloqueia; avisa o acesso ao portal e o principal ───────── */
export async function impactoContato(id: string, clienteId: string, empresaId: string): Promise<Impacto | null> {
  const c = await prisma.contatoCliente.findFirst({ where: { id, clienteId, empresaId }, select: { principal: true, senha: true } });
  if (!c) return null;
  return { bloqueio: null, avisos: avisosInativarContato({ principal: c.principal, temAcessoPortal: !!c.senha }) };
}
