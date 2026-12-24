/**
 * Leva H — busca o HISTÓRICO AUTOMÁTICO do cliente no banco (as regras de montar/filtrar/agrupar estão em
 * ./historico). Tudo filtrado pela empresa E pelo cliente. Cada fonte traz no máximo `porFonte` registros (os mais
 * recentes); a linha do tempo final é cortada em `limite`. PJ4.2 (decisão 13): em páginas — `ate` traz o que é ANTES
 * daquela data (a página anterior já trouxe o instante inteiro), e a resposta diz se há mais antigos
 * (lib/clientes/historico: paginaDoHistorico).
 *
 * O financeiro (faturas, pagamentos, cobranças) só entra para quem vê o financeiro (`comFinanceiro`). OS (com os
 * aceites e os e-mails delas), orçamentos, contratos e documentação da equipe só para quem vê cada módulo
 * (`comOrdens`, `comOrcamentos`, `comContratos`, `comDocumentacao`; sem a opção, entram).
 * Com o "Ver só os próprios" da COM-1 (`escopo`), OS, orçamentos, aceites, e-mails das OS, pedidos do cliente e os
 * lembretes deles ficam só os da pessoa: nada que revele o trabalho (ou o volume) dos outros vendedores.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { comEscopo } from "@/lib/escopo/proprios";
import { formatarInstante, formatarMoeda, LABELS_STATUS_CONTRATO } from "@/lib/utils";
import { ROTULO_SITUACAO_PORTAL } from "@/lib/pedido-cliente/lembretes";
import { LIMITE_HISTORICO, paginaDoHistorico, ROTULO_NOTA, type EventoCliente } from "./historico";
import { emailsDoCliente } from "./historico-emails-server";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { resumoDoLancamento } from "@/lib/financeiro/parcelas";
import { SELECT_SERIE_RECEBER, serieDaConta } from "@/lib/financeiro/serie";

/** A conta como nas listas do financeiro: o número na série na frente ("3/12 - Locação"; contrato sem fim, "7 - ...") */
const resumoDaConta = (c: Parameters<typeof serieDaConta>[0] & { descricao: string }) => resumoDoLancamento({ descricao: c.descricao, ...serieDaConta(c) });
import { nomeDoSolicitante, tituloAberturaCliente } from "@/lib/os/quem-abriu";

export interface OpcoesHistorico {
  comFinanceiro: boolean; porFonte?: number; limite?: number;
  /** PJ4.2 (decisão 13): a página que continua antes desta data (a anterior trouxe o instante inteiro) */
  ate?: Date | null;
  comOrdens?: boolean; comOrcamentos?: boolean; comContratos?: boolean; comDocumentacao?: boolean; comPmoc?: boolean; comProjetos?: boolean;
  /** "Ver só os próprios" (lib/escopo/proprios: filtroOrdens / filtroOrcamentos); vazio = sem limite */
  escopo?: { ordens?: Prisma.OrdemServicoWhereInput; orcamentos?: Prisma.OrcamentoWhereInput };
  /**
   * Anotação do Edione (varredura operacional, PR 3): o filtro de período da aba Histórico (lib/fuso › periodoInstanteBR).
   * As OS entram pela DATA DE AGENDAMENTO (a da OS ou a de uma atividade não cancelada); o resto, pela data do próprio
   * evento. Sem período, tudo como antes.
   */
  periodo?: { gte?: Date; lt?: Date } | null;
}

/** A interseção de duas faixas de data (a da página e a do período): o maior início e o menor fim */
export function juntarFaixas(a: { gte?: Date; lt?: Date; equals?: Date } | null, b: { gte?: Date; lt?: Date } | null): Prisma.DateTimeFilter | null {
  if (!a) return b;
  if (!b) return a;
  const gte = a.gte && b.gte ? (a.gte > b.gte ? a.gte : b.gte) : a.gte ?? b.gte;
  const lt = a.lt && b.lt ? (a.lt < b.lt ? a.lt : b.lt) : a.lt ?? b.lt;
  return { ...a, ...(gte && { gte }), ...(lt && { lt }) };
}

/** "Agendada para 10/12/2026 às 08:00": a data da OS ou a primeira atividade não cancelada; sem data, nada */
const agendadaPara = (x: { dataInicio: Date | null; atividades: { dataAgendada: Date | null }[] }) => {
  const d = x.atividades[0]?.dataAgendada ?? x.dataInicio;
  return d ? `Agendada para ${formatarInstante(d, "dd/MM/yyyy 'às' HH:mm")}` : null;
};

const ROTULO_ORCAMENTO: Record<string, string> = {
  ENVIADO: "enviado ao cliente", ENVIADO_EMAIL: "enviado por e-mail", ENVIADO_WHATSAPP: "enviado por WhatsApp",
  APROVADO: "aprovado", RECUSADO: "recusado",
};
const ROTULO_DOC_CLIENTE: Record<string, string> = { ACESSO: "Cliente abriu a documentação da equipe", DOWNLOAD: "Cliente baixou um documento da equipe", DOWNLOAD_ZIP: "Cliente baixou a documentação da equipe (zip)" };

/** A primeira página (o que a ficha mostra ao abrir) */
export async function carregarHistoricoCliente(empresaId: string, clienteId: string, o: OpcoesHistorico): Promise<EventoCliente[]> {
  return (await paginaHistoricoCliente(empresaId, clienteId, o)).eventos;
}

export async function paginaHistoricoCliente(empresaId: string, clienteId: string, o: OpcoesHistorico): Promise<{ eventos: EventoCliente[]; maisAntigos: boolean; proximo: Date | null }> {
  const take = o.porFonte ?? 100;
  // Antes da data pedida (sem ela: a página anterior já trouxe o grupo inteiro daquele instante)
  const ate = o.ate ?? null;
  const pagina = await buscarHistorico(empresaId, clienteId, o, ate ? { lt: ate } : null, take);
  // A fonte cheia pode ter deixado de fora registros do MESMO instante do corte (importação grava vários juntos): o
  // grupo daquele instante vem inteiro, de todas as fontes — senão a próxima página (antes do corte) os pularia
  const limiar = pagina.cortes.length ? new Date(Math.max(...pagina.cortes.map((d) => d.getTime()))) : null;
  const doCorte = limiar ? (await buscarHistorico(empresaId, clienteId, o, { equals: limiar }, EMPATE_MAX)).eventos : [];
  return paginaDoHistorico([...pagina.eventos, ...doCorte], pagina.cortes, o.limite ?? LIMITE_HISTORICO);
}

/** Quantos registros do mesmo instante uma fonte traz no grupo do corte */
const EMPATE_MAX = 1000;

/** Busca as fontes do histórico no recorte de datas pedido (`faixa`, no campo que ordena cada fonte) */
async function buscarHistorico(empresaId: string, clienteId: string, o: OpcoesHistorico, faixaPagina: Prisma.DateTimeFilter | null, take: number): Promise<{ eventos: EventoCliente[]; cortes: Date[] }> {
  // Com o período, cada fonte fica dentro dele (as OS, pela data de agendamento: `noPeriodoOs`)
  const faixa = juntarFaixas(faixaPagina as { gte?: Date; lt?: Date; equals?: Date } | null, o.periodo ?? null);
  const ateEm = (campo: string) => (faixa ? { [campo]: faixa } : {});
  const noPeriodoOs: Prisma.OrdemServicoWhereInput = o.periodo
    ? { OR: [{ dataInicio: o.periodo }, { atividades: { some: { status: { not: "CANCELADA" }, dataAgendada: o.periodo } } }] }
    : {};
  const doCliente = { empresaId, clienteId };
  const desc = [{ criadoEm: "desc" as const }, { id: "desc" as const }];
  const comOs = o.comOrdens !== false, comOrc = o.comOrcamentos !== false, comCt = o.comContratos !== false, comDoc = o.comDocumentacao !== false;
  const eo = o.escopo?.ordens ?? {};
  const eorc = o.escopo?.orcamentos ?? {};
  const limitado = Object.keys(eo).length > 0 || Object.keys(eorc).length > 0;
  // Com o escopo, o pedido do cliente só aparece se cobre alguma OS ou orçamento da pessoa; os lembretes, idem
  const pedidoNoEscopo: Prisma.PedidoClienteWhereInput = limitado ? { OR: [{ ordens: { some: eo } }, { orcamentos: { some: eorc } }] } : {};
  const [osDaPessoa, orcDaPessoa] = limitado
    ? await Promise.all([
        prisma.ordemServico.findMany({ where: comEscopo<Prisma.OrdemServicoWhereInput>(doCliente, eo), select: { id: true } }),
        prisma.orcamento.findMany({ where: comEscopo<Prisma.OrcamentoWhereInput>(doCliente, eorc), select: { id: true } }),
      ])
    : [[], []];
  const lembreteNoEscopo: Prisma.PedidoClienteLembreteWhereInput = limitado
    ? { OR: [{ ordemServicoId: { in: osDaPessoa.map((x) => x.id) } }, { orcamentoId: { in: orcDaPessoa.map((x) => x.id) } }] }
    : {};

  const [oss, aceites, orcs, eventosOrc, pedidos, lembretes, contratos, statusContrato, envios, notas, medicoes, recebimentos, cobrancas, whatsappFalhou, relatoriosWhatsapp] = await Promise.all([
    !comOs ? [] : prisma.ordemServico.findMany({
      where: comEscopo<Prisma.OrdemServicoWhereInput>({ ...doCliente, ...(faixaPagina && { criadoEm: faixaPagina }), ...noPeriodoOs }, eo), orderBy: desc, take,
      select: {
        id: true, numero: true, criadoEm: true, dataConclusao: true, origem: true,
        canalAbertura: true, solicitanteNome: true, contatoOrigem: { select: { nome: true } },
        descricao: true, dataInicio: true, criadoPor: { select: { nome: true } },
        atividades: { where: { status: { not: "CANCELADA" }, dataAgendada: { not: null } }, orderBy: { dataAgendada: "asc" }, take: 1, select: { dataAgendada: true } },
      },
    }),
    !comOs ? [] : prisma.osAceite.findMany({ where: { empresaId, ordemServico: comEscopo<Prisma.OrdemServicoWhereInput>({ clienteId }, eo), confirmadoEm: { not: null, ...faixa } }, orderBy: [{ confirmadoEm: "desc" }, { id: "desc" }], take, select: { id: true, confirmadoEm: true, avaliacao: true, ordemServico: { select: { id: true, numero: true } } } }),
    !comOrc ? [] : prisma.orcamento.findMany({ where: comEscopo<Prisma.OrcamentoWhereInput>({ ...doCliente, ...ateEm("criadoEm") }, eorc), orderBy: desc, take, select: { id: true, codigo: true, nome: true, criadoEm: true, criadoPor: { select: { nome: true } } } }),
    !comOrc ? [] : prisma.orcamentoEvento.findMany({
      where: { empresaId, ...ateEm("criadoEm"), orcamento: comEscopo<Prisma.OrcamentoWhereInput>({ clienteId }, eorc), tipo: { in: ["ENVIADO", "ENVIADO_EMAIL", "ENVIADO_WHATSAPP", "APROVADO", "RECUSADO", "VISUALIZADO"] } },
      orderBy: desc, take: take * 2, select: { id: true, tipo: true, detalhe: true, criadoEm: true, usuario: { select: { nome: true } }, orcamento: { select: { id: true, codigo: true } } },
    }),
    prisma.pedidoCliente.findMany({ where: comEscopo<Prisma.PedidoClienteWhereInput>({ ...doCliente, ...ateEm("criadoEm") }, pedidoNoEscopo), orderBy: desc, take, select: { id: true, numero: true, criadoEm: true, origem: true, situacao: true, conferidoEm: true, motivoRecusa: true } }),
    prisma.pedidoClienteLembrete.findMany({ where: comEscopo<Prisma.PedidoClienteLembreteWhereInput>({ ...doCliente, ...ateEm("enviadoEm") }, lembreteNoEscopo), orderBy: [{ enviadoEm: "desc" }, { id: "desc" }], take, select: { id: true, para: true, enviadoEm: true, etapa: true } }),
    !comCt ? [] : prisma.contrato.findMany({ where: { ...doCliente, ...ateEm("criadoEm") }, orderBy: desc, take, select: { id: true, numero: true, criadoEm: true } }),
    !comCt ? [] : prisma.contratoHistoricoStatus.findMany({ where: { empresaId, contrato: { clienteId }, ...ateEm("createdAt") }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take, select: { id: true, statusAnterior: true, statusNovo: true, motivo: true, createdAt: true, usuario: { select: { nome: true } }, contrato: { select: { id: true, numero: true } } } }),
    !comDoc ? [] : prisma.documentacaoEnvioEvento.findMany({
      where: { envio: { empresaId, clienteId }, ...ateEm("criadoEm"), OR: [{ tipo: "EMAIL_ENVIADO" }, { tipo: { in: ["ACESSO", "DOWNLOAD", "DOWNLOAD_ZIP"] }, usuarioId: null }] },
      orderBy: desc, take, select: { id: true, tipo: true, criadoEm: true, envioId: true },
    }),
    prisma.interacaoCliente.findMany({ where: { ...doCliente, ...ateEm("criadoEm") }, orderBy: desc, take, select: { id: true, tipo: true, descricao: true, criadoEm: true, usuario: { select: { nome: true } } } }),
    o.comFinanceiro ? prisma.medicao.findMany({ where: { ...doCliente, ...ateEm("criadoEm") }, orderBy: desc, take, select: { id: true, numero: true, criadoEm: true, atualizadoEm: true, dataEnvio: true, dataPagamento: true, valorLiquido: true, status: true } }) : [],
    o.comFinanceiro ? prisma.contaReceberRecebimento.findMany({ where: { empresaId, contaReceber: { clienteId }, ...ateEm("data") }, orderBy: [{ data: "desc" }, { id: "desc" }], take, select: { id: true, valor: true, data: true, estornadoEm: true, contaReceber: { select: { descricao: true, ...SELECT_SERIE_RECEBER } } } }) : [],
    o.comFinanceiro ? prisma.contaReceberEvento.findMany({ where: { empresaId, contaReceber: { clienteId }, tipo: "COBRANCA_ENVIADA", ...ateEm("criadoEm") }, orderBy: desc, take, select: { id: true, criadoEm: true, detalhe: true, contaReceber: { select: { descricao: true, ...SELECT_SERIE_RECEBER } } } }) : [],
    // A cobrança por WhatsApp que falhou (a que saiu já é uma cobrança enviada; a falha do e-mail está no registro dele)
    o.comFinanceiro ? prisma.cobrancaLembrete.findMany({ where: { empresaId, contaReceber: { clienteId }, canal: "WHATSAPP", status: "ERRO", ...ateEm("criadoEm") }, orderBy: desc, take, select: { id: true, criadoEm: true, para: true, erro: true } }) : [],
    !comOs ? [] : prisma.relatorioEnvio.findMany({ where: { empresaId, canal: "WHATSAPP", ordemServico: comEscopo<Prisma.OrdemServicoWhereInput>({ clienteId }, eo), ...ateEm("criadoEm") }, orderBy: desc, take, select: { id: true, criadoEm: true, destinatarioNome: true, destino: true, enviadoPor: { select: { nome: true } }, ordemServico: { select: { id: true, numero: true } } } }),
  ]);

  // Todos os e-mails do sistema para este cliente, com a falha (o que tem linha própria não repete)
  const emails = await emailsDoCliente({
    empresaId, clienteId, faixa, take, comOrdens: comOs, comOrcamentos: comOrc, comContratos: comCt, comFinanceiro: o.comFinanceiro, comDocumentacao: comDoc,
    comPmoc: o.comPmoc !== false, comProjetos: o.comProjetos !== false, ordens: eo, orcamentos: eorc, pedidos: pedidoNoEscopo, limitado,
  });

  const ev: EventoCliente[] = [];
  for (const x of oss) {
    const href = `/ordens/${x.id}`;
    const os = rotuloDaOs(x.numero); // QA-17: "OS-1288", nunca "OS OS-1288"
    // A data de agendamento junto da descrição (é por ela que o filtro de período acha a OS)
    const detalhe = [agendadaPara(x), x.descricao].filter(Boolean).join(" · ") || null;
    // QA-24/QA-31: pelo QR ou pelo portal (o título já diz o canal) e o nome de quem pediu, quando se sabe;
    // nunca o gestor gravado como criadoPor (lib/os/quem-abriu)
    const doCliente = tituloAberturaCliente(os, x);
    ev.push(doCliente
      ? { id: `os-criada-${x.id}`, tipo: "portal", titulo: doCliente, detalhe, quando: x.criadoEm, href, autor: nomeDoSolicitante(x) ?? undefined }
      : x.origem === "WHATSAPP"
      ? { id: `os-criada-${x.id}`, tipo: "os", titulo: `${os} aberta pelo WhatsApp`, detalhe, quando: x.criadoEm, href, autor: x.criadoPor?.nome }
      : { id: `os-criada-${x.id}`, tipo: "os", titulo: `${os} criada`, detalhe, quando: x.criadoEm, href, autor: x.criadoPor?.nome });
    if (x.dataConclusao) ev.push({ id: `os-concluida-${x.id}`, tipo: "os", titulo: `${os} concluída`, quando: x.dataConclusao, href });
  }
  for (const a of aceites) {
    ev.push({ id: `os-aceite-${a.id}`, tipo: "portal", titulo: `Cliente confirmou o serviço da ${rotuloDaOs(a.ordemServico.numero)}`, detalhe: a.avaliacao ? `Avaliação: ${a.avaliacao} de 5` : null, quando: a.confirmadoEm!, href: `/ordens/${a.ordemServico.id}` });
  }
  for (const x of orcs) ev.push({ id: `orc-criado-${x.id}`, tipo: "orcamento", titulo: `Orçamento ${x.codigo} criado`, detalhe: x.nome, quando: x.criadoEm, href: `/orcamentos/${x.id}`, autor: x.criadoPor?.nome });
  for (const e of eventosOrc) {
    const href = `/orcamentos/${e.orcamento.id}`;
    if (e.tipo === "VISUALIZADO") ev.push({ id: `orc-ev-${e.id}`, tipo: "portal", titulo: `Cliente abriu o orçamento ${e.orcamento.codigo}`, quando: e.criadoEm, href });
    else ev.push({ id: `orc-ev-${e.id}`, tipo: "orcamento", titulo: `Orçamento ${e.orcamento.codigo} ${ROTULO_ORCAMENTO[e.tipo]}`, detalhe: e.detalhe, quando: e.criadoEm, href, autor: e.usuario?.nome });
  }
  for (const p of pedidos) {
    ev.push(p.origem === "PORTAL"
      ? { id: `pedido-${p.id}`, tipo: "portal", titulo: `Cliente enviou o pedido ${p.numero} pelo portal`, quando: p.criadoEm }
      : { id: `pedido-${p.id}`, tipo: "pedido", titulo: `Pedido do cliente ${p.numero} registrado`, quando: p.criadoEm });
    const conferido = p.situacao === "RECUSADO" ? `Pedido ${p.numero} recusado na conferência`
      : p.situacao === "RESOLVIDO" ? `Pedido ${p.numero}: ${ROTULO_SITUACAO_PORTAL.RESOLVIDO.toLowerCase()}`
      : p.situacao === "RETIRADO" ? `Pedido ${p.numero} retirado pelo cliente` : `Pedido ${p.numero} conferido`;
    if (p.conferidoEm) ev.push({ id: `pedido-conf-${p.id}`, tipo: "pedido", titulo: conferido, detalhe: p.situacao === "RECUSADO" ? p.motivoRecusa : null, quando: p.conferidoEm });
  }
  for (const l of lembretes) ev.push({ id: `lembrete-${l.id}`, tipo: "comunicacao", titulo: "Lembrete do pedido de compra enviado", detalhe: l.para, quando: l.enviadoEm });
  for (const c of contratos) ev.push({ id: `contrato-${c.id}`, tipo: "contrato", titulo: `Contrato ${c.numero} cadastrado`, quando: c.criadoEm, href: `/contratos/${c.id}` });
  // COM-1.2: a troca de vendedor do contrato fica no mesmo histórico (status igual antes e depois) — não é mudança de status
  for (const h of statusContrato.filter((x) => x.statusAnterior !== x.statusNovo)) ev.push({ id: `contrato-st-${h.id}`, tipo: "contrato", titulo: `Contrato ${h.contrato.numero}: ${(LABELS_STATUS_CONTRATO[h.statusNovo] ?? h.statusNovo).toLowerCase()}`, detalhe: h.motivo?.trim() || null, quando: h.createdAt, href: `/contratos/${h.contrato.id}`, autor: h.usuario?.nome });
  for (const d of envios) {
    ev.push(d.tipo === "EMAIL_ENVIADO"
      ? { id: `doc-${d.id}`, tipo: "comunicacao", titulo: "Documentação da equipe enviada por e-mail", quando: d.criadoEm }
      : { id: `doc-${d.id}`, tipo: "portal", titulo: ROTULO_DOC_CLIENTE[d.tipo] ?? "Cliente acessou a documentação da equipe", quando: d.criadoEm });
  }
  for (const n of notas) ev.push({ id: `nota-${n.id}`, tipo: "nota", titulo: ROTULO_NOTA[n.tipo] ?? "Nota", detalhe: n.descricao, quando: n.criadoEm, autor: n.usuario?.nome });
  for (const m of medicoes) {
    const href = `/financeiro/faturas/${m.id}`;
    const valor = formatarMoeda(Number(m.valorLiquido));
    // Fatura cancelada não aparece como "criada": fica o cancelamento (a última mudança dela)
    ev.push(m.status === "CANCELADA"
      ? { id: `fatura-${m.id}`, tipo: "financeiro", titulo: `Fatura ${m.numero} cancelada`, detalhe: valor, quando: m.atualizadoEm, href }
      : { id: `fatura-${m.id}`, tipo: "financeiro", titulo: `Fatura ${m.numero} criada`, detalhe: valor, quando: m.criadoEm, href });
    if (m.dataEnvio) ev.push({ id: `fatura-env-${m.id}`, tipo: "comunicacao", titulo: `Fatura ${m.numero} enviada ao cliente`, detalhe: emails.faturaPara.get(m.id) ?? null, quando: m.dataEnvio, href });
    if (m.dataPagamento) ev.push({ id: `fatura-pag-${m.id}`, tipo: "financeiro", titulo: `Fatura ${m.numero} paga`, detalhe: valor, quando: m.dataPagamento, href });
  }
  for (const r of recebimentos) {
    ev.push({ id: `receb-${r.id}`, tipo: "financeiro", titulo: `Pagamento recebido · ${formatarMoeda(Number(r.valor))}`, detalhe: resumoDaConta(r.contaReceber), quando: r.data });
    if (r.estornadoEm) ev.push({ id: `receb-est-${r.id}`, tipo: "financeiro", titulo: `Pagamento estornado · ${formatarMoeda(Number(r.valor))}`, detalhe: resumoDaConta(r.contaReceber), quando: r.estornadoEm });
  }
  for (const c of cobrancas) ev.push({ id: `cobranca-${c.id}`, tipo: "comunicacao", titulo: "Cobrança enviada", detalhe: [resumoDaConta(c.contaReceber), c.detalhe].filter(Boolean).join(" · "), quando: c.criadoEm });
  for (const w of whatsappFalhou) ev.push({ id: `cobranca-wa-${w.id}`, tipo: "comunicacao", titulo: "Cobrança por WhatsApp não entregue", detalhe: [w.para, w.erro ? `Motivo: ${w.erro.slice(0, 160)}` : null].filter(Boolean).join(" · ") || null, quando: w.criadoEm });
  // O WhatsApp abre com a mensagem pronta e quem clicou envia: o sistema não sabe se saiu
  for (const r of relatoriosWhatsapp) ev.push({ id: `relatorio-wa-${r.id}`, tipo: "comunicacao", titulo: `Relatório da ${rotuloDaOs(r.ordemServico.numero)} aberto no WhatsApp`, detalhe: [r.destinatarioNome, r.destino].filter(Boolean).join(" · "), quando: r.criadoEm, href: `/ordens/${r.ordemServico.id}`, autor: r.enviadoPor?.nome });
  ev.push(...emails.eventos);

  // As fontes que vieram CHEIAS podem ter mais antigos: a página só vai até o mais recente dos cortes delas
  const cortes = [
    cheia(oss, take, (x) => x.criadoEm), cheia(aceites, take, (x) => x.confirmadoEm), cheia(orcs, take, (x) => x.criadoEm),
    cheia(eventosOrc, take * 2, (x) => x.criadoEm), cheia(pedidos, take, (x) => x.criadoEm), cheia(lembretes, take, (x) => x.enviadoEm),
    cheia(contratos, take, (x) => x.criadoEm), cheia(statusContrato, take, (x) => x.createdAt), cheia(envios, take, (x) => x.criadoEm),
    cheia(notas, take, (x) => x.criadoEm), cheia(medicoes, take, (x) => x.criadoEm), cheia(recebimentos, take, (x) => x.data),
    cheia(cobrancas, take, (x) => x.criadoEm), emails.corte, cheia(whatsappFalhou, take, (x) => x.criadoEm), cheia(relatoriosWhatsapp, take, (x) => x.criadoEm),
  ].filter((d): d is Date => !!d);
  return { eventos: ev, cortes };
}

/** A data do mais antigo de uma fonte que veio cheia (pode haver mais antigos); senão, nada */
function cheia<T>(lista: readonly T[], take: number, data: (x: T) => Date | null | undefined): Date | null {
  return lista.length >= take && lista.length ? data(lista[lista.length - 1]) ?? null : null;
}
