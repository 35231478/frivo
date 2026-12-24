/**
 * Os e-mails do sistema na linha do tempo do cliente (./historico-server): tudo o que saiu para ele, de qualquer módulo,
 * para quem foi e se falhou. Cada módulo só para quem o vê; com o "Ver só os próprios", só o que é da pessoa.
 *
 * O que já tem linha própria não aparece duas vezes: orçamento enviado, cobrança, fatura enviada, lembrete do pedido de
 * compra e documentação da equipe entram aqui só quando falharam ou quando a linha própria não existe.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { comEscopo } from "@/lib/escopo/proprios";
import type { EventoCliente } from "./historico";

/** O registro do e-mail e o evento do módulo são gravados no mesmo envio, com segundos de diferença */
const MESMO_ENVIO_MS = 2 * 60_000;
/** Os registros mais recentes de cada tipo a procurar (o cliente com mais do que isso ainda tem os antigos nas telas deles) */
const TETO_REGISTROS = 5000;

export interface OpcoesEmails {
  empresaId: string; clienteId: string; faixa: Prisma.DateTimeFilter | null; take: number;
  comOrdens: boolean; comOrcamentos: boolean; comContratos: boolean; comFinanceiro: boolean; comDocumentacao: boolean; comPmoc: boolean; comProjetos: boolean;
  ordens: Prisma.OrdemServicoWhereInput; orcamentos: Prisma.OrcamentoWhereInput; pedidos: Prisma.PedidoClienteWhereInput; limitado: boolean;
}

const HREF: Record<string, (id: string) => string> = {
  OrdemServico: (id) => `/ordens/${id}`, OS: (id) => `/ordens/${id}`, Orcamento: (id) => `/orcamentos/${id}`, Medicao: (id) => `/financeiro/faturas/${id}`,
  Contrato: (id) => `/contratos/${id}`, Pmoc: (id) => `/pmoc/${id}`, Projeto: (id) => `/projetos/${id}`,
};

export async function emailsDoCliente(o: OpcoesEmails): Promise<{ eventos: EventoCliente[]; corte: Date | null; faturaPara: Map<string, string> }> {
  const doCliente = { empresaId: o.empresaId, clienteId: o.clienteId };
  const recentes = { orderBy: { criadoEm: "desc" as const }, take: TETO_REGISTROS, select: { id: true as const } };
  const nada: { id: string }[] = [];
  const [ordens, orcamentos, contratos, pmocs, projetos, medicoesObra, aditivos, contas, faturas, notas, contatos, recusados, documentacao] = await Promise.all([
    o.comOrdens ? prisma.ordemServico.findMany({ where: comEscopo<Prisma.OrdemServicoWhereInput>(doCliente, o.ordens), ...recentes }) : nada,
    o.comOrcamentos ? prisma.orcamento.findMany({ where: comEscopo<Prisma.OrcamentoWhereInput>(doCliente, o.orcamentos), ...recentes }) : nada,
    o.comContratos ? prisma.contrato.findMany({ where: doCliente, ...recentes }) : nada,
    o.comPmoc ? prisma.pmoc.findMany({ where: doCliente, ...recentes }) : nada,
    o.comProjetos ? prisma.projeto.findMany({ where: doCliente, ...recentes }) : nada,
    o.comProjetos ? prisma.projetoMedicao.findMany({ where: { empresaId: o.empresaId, projeto: { clienteId: o.clienteId } }, ...recentes }) : nada,
    o.comProjetos ? prisma.projetoAditivo.findMany({ where: { empresaId: o.empresaId, projeto: { clienteId: o.clienteId } }, ...recentes }) : nada,
    o.comFinanceiro ? prisma.contaReceber.findMany({ where: doCliente, ...recentes }) : nada,
    o.comFinanceiro ? prisma.medicao.findMany({ where: doCliente, ...recentes }) : nada,
    o.comFinanceiro ? prisma.notaFiscal.findMany({ where: doCliente, ...recentes }) : nada,
    prisma.contatoCliente.findMany({ where: doCliente, ...recentes }),
    prisma.pedidoCliente.findMany({ where: comEscopo<Prisma.PedidoClienteWhereInput>(doCliente, o.pedidos), ...recentes }),
    o.comDocumentacao ? prisma.documentacaoEnvio.findMany({ where: doCliente, ...recentes }) : nada,
  ]);
  const de = (tipos: string[], ids: { id: string }[], soErro = false): Prisma.EmailLogWhereInput[] =>
    ids.length ? [{ referenciaTipo: { in: tipos }, referenciaId: { in: ids.map((x) => x.id) }, ...(soErro && { status: "ERRO" as const }) }] : [];
  const OR = [
    ...de(["OrdemServico", "OS"], ordens), ...de(["Orcamento"], orcamentos), ...de(["Contrato"], contratos), ...de(["Pmoc"], pmocs),
    ...de(["Projeto"], projetos), ...de(["ProjetoMedicao"], medicoesObra), ...de(["ProjetoAditivo"], aditivos),
    ...de(["ContaReceber"], contas), ...de(["Medicao"], faturas), ...de(["NotaFiscal"], notas), ...de(["CONTATO_CLIENTE"], contatos),
    ...de(["PEDIDO_CLIENTE_RECUSADO"], recusados), ...de(["DOCUMENTACAO_ENVIO"], documentacao, true),
    ...(o.limitado ? [] : de(["PEDIDO_CLIENTE_LEMBRETE"], [{ id: o.clienteId }], true)),
  ];
  if (!OR.length) return { eventos: [], corte: null, faturaPara: new Map() };
  const emails = await prisma.emailLog.findMany({
    where: { empresaId: o.empresaId, OR, ...(o.faixa && { enviadoEm: o.faixa }) }, orderBy: [{ enviadoEm: "desc" }, { id: "desc" }], take: o.take,
    select: { id: true, assunto: true, para: true, status: true, erro: true, enviadoEm: true, referenciaId: true, referenciaTipo: true },
  });

  // As linhas próprias dos módulos: o mesmo envio não aparece duas vezes
  const saiu = emails.filter((e) => e.status !== "ERRO");
  const idsDe = (tipo: string) => [...new Set(saiu.filter((e) => e.referenciaTipo === tipo).map((e) => e.referenciaId!))];
  const [doOrcamento, daConta, daFatura] = await Promise.all([
    prisma.orcamentoEvento.findMany({ where: { empresaId: o.empresaId, orcamentoId: { in: idsDe("Orcamento") }, tipo: "ENVIADO_EMAIL" }, select: { orcamentoId: true, criadoEm: true } }),
    prisma.contaReceberEvento.findMany({ where: { empresaId: o.empresaId, contaReceberId: { in: idsDe("ContaReceber") }, tipo: "COBRANCA_ENVIADA" }, select: { contaReceberId: true, criadoEm: true } }),
    prisma.medicao.findMany({ where: { empresaId: o.empresaId, id: { in: idsDe("Medicao") }, dataEnvio: { not: null } }, select: { id: true, dataEnvio: true } }),
  ]);
  const proprias = new Map<string, number[]>();
  const anotar = (chave: string, d: Date) => proprias.set(chave, [...(proprias.get(chave) ?? []), d.getTime()]);
  for (const x of doOrcamento) anotar(`Orcamento:${x.orcamentoId}`, x.criadoEm);
  for (const x of daConta) anotar(`ContaReceber:${x.contaReceberId}`, x.criadoEm);
  for (const x of daFatura) anotar(`Medicao:${x.id}`, x.dataEnvio!);

  const faturaPara = new Map<string, string>();
  const eventos: EventoCliente[] = [];
  for (const e of emails) {
    const falhou = e.status === "ERRO";
    if (!falhou && proprias.get(`${e.referenciaTipo}:${e.referenciaId}`)?.some((t) => Math.abs(t - e.enviadoEm.getTime()) <= MESMO_ENVIO_MS)) {
      if (e.referenciaTipo === "Medicao") faturaPara.set(e.referenciaId!, e.para);
      continue;
    }
    eventos.push({
      id: `email-${e.id}`, tipo: "comunicacao", titulo: falhou ? `E-mail não entregue: ${e.assunto}` : `E-mail enviado: ${e.assunto}`,
      detalhe: [e.para, falhou && e.erro ? `Motivo: ${e.erro.slice(0, 160)}` : null].filter(Boolean).join(" · "),
      quando: e.enviadoEm, href: HREF[e.referenciaTipo ?? ""]?.(e.referenciaId!) ?? null,
    });
  }
  return { eventos, corte: emails.length >= o.take ? emails[emails.length - 1].enviadoEm : null, faturaPara };
}
