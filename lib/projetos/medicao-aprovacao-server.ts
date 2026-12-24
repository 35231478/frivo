/**
 * PROJETOS / OBRAS (O-4, PR B) — a medição vai ao cliente e volta aprovada (ou recusada):
 *  - ENVIAR: por WhatsApp (link wa.me), e-mail (o da empresa, ou o programa de quem envia) ou só o link — o rascunho
 *    vira "Enviada ao cliente";
 *  - o cliente APROVA pelo link (nome, documento opcional e a assinatura quando a obra pede) ou RECUSA com o motivo;
 *  - o escritório MARCA COMO APROVADA anexando o documento do cliente (vira documento da obra, em lib/arquivos) ou
 *    registra a RECUSA; recusada, a medição volta a rascunho com o motivo;
 *  - o BOLETIM (os dados do PDF e da página do link): nunca custos, só o que foi vendido e medido.
 * A medição aprovada vira conta a receber no PR C.
 */
import { round2 as r2 } from "@/lib/arredondar";
import { MSG_LINK_VENCIDO } from "@/lib/publico/validade";
import { medicaoObraVencidaNoLink } from "@/lib/publico/validade-server";
import { documentoDoCliente, empresaDaObra, SELECT_EMPRESA_OBRA } from "@/lib/projetos/cabecalho-documento";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { nomeDaEmpresa } from "@/lib/empresa/nome";
import { emailConfigAtiva, enviarEmail } from "@/lib/email";
import { emailContatoPrincipal, whatsappContatoPrincipal } from "@/lib/cliente/cobranca-destino";
import { whatsappLink } from "@/lib/utils";
import { linkRelatorioCliente } from "@/lib/pmoc-documento";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { reais } from "@/lib/projetos/planilha";
import { dataISO } from "@/lib/projetos/regras";
import {
  acumuladoAtual, caminhoPublicoMedicao, LABEL_SITUACAO_MEDICAO, mensagemMedicao, percentualDe, podeAprovarMedicao, podeEnviarMedicao, podeRecusarMedicao,
  saldoLinha, textoPeriodo, tituloMedicao, valorContratadoLinha, type CanalEnvioMedicao, type SituacaoMedicao,
} from "@/lib/projetos/medicao";
import { ErroProjeto, MSG_PROJETO_INATIVO, enviarDocumento, registrar, type QuemFez } from "@/lib/projetos/servidor";
import { MSG_MEDICAO_NAO_ENCONTRADA, atualizarRascunhos, atualizarRascunhosDaObra, fracaoExecutadaAte, travar } from "@/lib/projetos/medicao-server";
import { faturarMedicao } from "@/lib/projetos/medicao-financeiro-server";
import { temModulo } from "@/lib/modulos/servidor";
import { textoEnvioDiario, type DiaCliente } from "@/lib/projetos/diario";
import { diarioDoCliente } from "@/lib/projetos/diario-server";
import { assinarOpcoesDiario } from "@/lib/projetos/opcoes-link";

type Tx = Prisma.TransactionClient;

export const MSG_NADA_MEDIDO = "A medição não tem nada medido.";
export const MSG_NAO_ENVIA = "Esta medição não pode ser enviada.";
export const MSG_NAO_APROVA = "Esta medição não pode ser aprovada.";
export const MSG_NAO_RECUSA = "Só a medição enviada ao cliente pode ser recusada.";
export const MSG_LINK_INDISPONIVEL = "Esta medição não está disponível para aprovação.";
export const ACAO_ENVIO_MEDICAO: Record<CanalEnvioMedicao, string> = { WHATSAPP: "Enviou por WhatsApp", EMAIL: "Enviou por e-mail", LINK: "Copiou o link" };

async function medicaoDaObra(db: Tx | typeof prisma, empresaId: string, projetoId: string, medicaoId: string) {
  const m = await db.projetoMedicao.findFirst({
    where: { id: medicaoId, projetoId, empresaId },
    select: { id: true, numero: true, situacao: true, valorBruto: true, valorLiquido: true, periodoInicio: true, periodoFim: true, tokenPublico: true, projeto: { select: { ativo: true, numero: true, titulo: true, clienteId: true, cliente: { select: { nome: true, nomeFantasia: true, email: true, celular: true } } } } },
  });
  if (!m) throw new ErroProjeto(null, MSG_MEDICAO_NAO_ENCONTRADA, 404);
  if (!m.projeto.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO);
  return m;
}
async function evento(db: Tx | typeof prisma, empresaId: string, medicaoId: string, quem: { usuarioId: string | null; usuarioNome: string }, acao: string, detalhes?: string | null) {
  await db.projetoMedicaoEvento.create({ data: { empresaId, medicaoId, usuarioId: quem.usuarioId, usuarioNome: quem.usuarioNome, acao, detalhes: detalhes || null } });
}

/* ───────── enviar ───────── */

/**
 * Envia a medição ao cliente: o link público do boletim por WhatsApp, e-mail ou copiado. O rascunho vira "Enviada ao
 * cliente" (com a data do primeiro envio); a enviada pode ir de novo. Medição sem nada medido não vai. Com o diário
 * (escolhido neste envio), o link leva as opções assinadas; o diário é sempre o do período da medição.
 */
export async function enviarMedicao(empresaId: string, projetoId: string, medicaoId: string, canal: CanalEnvioMedicao, origem: string, quem: QuemFez, agora = new Date(), opcoes: { diario?: boolean; anotacoes?: boolean } = {}) {
  // O rascunho vai com a retenção, a entrada e o acumulado de agora, os que a tela mostra
  await atualizarRascunhosDaObra(empresaId, projetoId);
  const m = await medicaoDaObra(prisma, empresaId, projetoId, medicaoId);
  if (!podeEnviarMedicao(m.situacao)) throw new ErroProjeto(null, MSG_NAO_ENVIA, 409);
  if (Number(m.valorBruto) <= 0) throw new ErroProjeto(null, MSG_NADA_MEDIDO);
  const empresa = await nomeDaEmpresa(empresaId);
  const obra = `${m.projeto.numero} ${m.projeto.titulo}`;
  const periodo = textoPeriodo(dataISO(m.periodoInicio)!, dataISO(m.periodoFim)!);
  const o = opcoes.diario ? assinarOpcoesDiario({ diario: true, anotacoes: !!opcoes.anotacoes }, m.tokenPublico) : null;
  const comDiario = o ? textoEnvioDiario(opcoes) : null;
  const publicUrl = `${origem}${caminhoPublicoMedicao(m.tokenPublico, o)}`;
  const mensagem = mensagemMedicao({ obra, numero: m.numero, periodo, valor: Number(m.valorLiquido), url: publicUrl, empresa });
  const [telefone, email] = await Promise.all([whatsappContatoPrincipal(m.projeto.clienteId, m.projeto.cliente.celular), emailContatoPrincipal(m.projeto.clienteId, m.projeto.cliente.email)]);
  let emailEnviado = false, erroEmail: string | null = null, detalhe: string | null = null;
  if (canal === "WHATSAPP") detalhe = telefone ?? "Sem WhatsApp no cadastro: o contato é escolhido na conversa.";
  if (canal === "EMAIL") {
    if (await emailConfigAtiva(empresaId)) {
      if (!email) throw new ErroProjeto(null, "O cliente não tem e-mail no cadastro. Cadastre o e-mail ou envie por WhatsApp.", 422);
      const r = await enviarEmail(empresaId, {
        tipo: "PROJETO_MEDICAO", para: email, referenciaId: m.id, referenciaTipo: "ProjetoMedicao",
        variaveis: { cliente_nome: nomeExibido(m.projeto.cliente), medicao: tituloMedicao(m.numero), obra, periodo, valor: reais(Number(m.valorLiquido)), link_documento: publicUrl },
      }).catch(() => ({ ok: false, erro: "Não foi possível enviar. Tente de novo." }));
      emailEnviado = r.ok;
      if (!r.ok) erroEmail = r.erro ?? "Não foi possível enviar o e-mail. Tente de novo.";
      detalhe = email;
    } else detalhe = email ? `pelo e-mail de quem enviou, para ${email}` : "pelo e-mail de quem enviou";
  }
  if (!erroEmail) {
    await prisma.$transaction(async (tx) => {
      if (m.situacao === "RASCUNHO") {
        await travar(tx, projetoId);
        const n = await tx.projetoMedicao.updateMany({ where: { id: m.id, situacao: "RASCUNHO" }, data: { situacao: "ENVIADA", enviadaEm: agora } });
        if (!n.count) throw new ErroProjeto(null, MSG_NAO_ENVIA, 409); // cancelada ou aprovada noutra aba neste instante
        await registrar(tx, empresaId, projetoId, quem, "MEDICAO", `${tituloMedicao(m.numero)} enviada ao cliente: ${reais(Number(m.valorLiquido))}${comDiario ? `, ${comDiario}` : ""}.`);
      }
      const detalhes = comDiario ? (detalhe ? `${detalhe} · ${comDiario}` : `${comDiario.charAt(0).toUpperCase()}${comDiario.slice(1)}`) : detalhe;
      await evento(tx, empresaId, m.id, quem, ACAO_ENVIO_MEDICAO[canal], detalhes);
    });
  }
  return {
    canal, publicUrl, emailEnviado, erroEmail, para: canal === "EMAIL" ? email : canal === "WHATSAPP" ? telefone : null,
    whatsappUrl: telefone ? whatsappLink(telefone, mensagem) : `https://wa.me/?text=${encodeURIComponent(mensagem)}`,
    mailtoUrl: `mailto:${encodeURIComponent(email ?? "")}?subject=${encodeURIComponent(`${tituloMedicao(m.numero)} da obra ${obra}`)}&body=${encodeURIComponent(mensagem)}`,
  };
}

/* ───────── aprovar e recusar ───────── */

/** O escritório marca como aprovada, anexando o documento do cliente (vira documento da obra) */
export async function aprovarNoEscritorio(empresaId: string, projetoId: string, medicaoId: string, d: { nome: string }, arquivo: { nome: string; tipo: string; tamanho: number; conteudo: string }, quem: QuemFez, agora = new Date()) {
  const m = await medicaoDaObra(prisma, empresaId, projetoId, medicaoId);
  if (!podeAprovarMedicao(m.situacao)) throw new ErroProjeto(null, MSG_NAO_APROVA, 409);
  if (Number(m.valorBruto) <= 0) throw new ErroProjeto(null, MSG_NADA_MEDIDO);
  const doc = await enviarDocumento(empresaId, projetoId, { tipo: "OUTRO", descricao: `Aprovação da ${tituloMedicao(m.numero).toLowerCase()}` }, arquivo, quem);
  const temFinanceiro = await temModulo(empresaId, "financeiro");
  return prisma.$transaction(async (tx) => {
    await travar(tx, projetoId);
    // Atômico: só aprova se ainda está como estava (dois cliques ou outra aba não aprovam duas vezes)
    if (m.situacao === "RASCUNHO") await atualizarRascunhos(tx, empresaId, projetoId);
    const n = await tx.projetoMedicao.updateMany({
      where: { id: m.id, situacao: m.situacao },
      data: { situacao: "APROVADA", aprovadaEm: agora, aprovacaoOrigem: "ESCRITORIO", aprovadoPorNome: d.nome, aprovacaoDocumentoId: doc.id },
    });
    if (!n.count) throw new ErroProjeto(null, MSG_NAO_APROVA, 409);
    await evento(tx, empresaId, m.id, quem, "Marcou como aprovada", `Aprovada por ${d.nome}, com o documento ${arquivo.nome}.`);
    await registrar(tx, empresaId, projetoId, quem, "MEDICAO", `${tituloMedicao(m.numero)} aprovada (documento do cliente: ${arquivo.nome}).`);
    // PR C: a aprovada vira conta a receber — com o módulo Financeiro ligado (escrita entrelaçada
    // Projetos → Financeiro: desligado, a aprovação vale e a medição fica APROVADA; religado, o
    // "Faturar" da medição gera as contas, sem retroativo automático)
    if (!temFinanceiro) return { ok: true, documentoId: doc.id, contas: [] as string[] };
    const f = await faturarMedicao(tx, empresaId, m.id, quem, agora);
    return { ok: true, documentoId: doc.id, contas: f.contas.map((c) => c.numero) };
  });
}

/** O escritório registra a recusa do cliente: a medição volta a rascunho com o motivo */
export async function recusarNoEscritorio(empresaId: string, projetoId: string, medicaoId: string, motivo: string, quem: QuemFez, agora = new Date()) {
  const m = await medicaoDaObra(prisma, empresaId, projetoId, medicaoId);
  if (!podeRecusarMedicao(m.situacao)) throw new ErroProjeto(null, MSG_NAO_RECUSA, 409);
  return prisma.$transaction(async (tx) => {
    await travar(tx, projetoId);
    const n = await tx.projetoMedicao.updateMany({ where: { id: m.id, situacao: "ENVIADA" }, data: { situacao: "RASCUNHO", recusadaEm: agora, recusaMotivo: motivo } });
    if (!n.count) throw new ErroProjeto(null, MSG_NAO_RECUSA, 409);
    await atualizarRascunhos(tx, empresaId, projetoId);
    await evento(tx, empresaId, m.id, quem, "Registrou a recusa do cliente", `Motivo: ${motivo}`);
    await registrar(tx, empresaId, projetoId, quem, "MEDICAO", `${tituloMedicao(m.numero)} recusada pelo cliente: volta a rascunho. Motivo: ${motivo}`);
    return { ok: true };
  });
}

/** A medição do link (pelo token): só a enviada aceita aprovação ou recusa */
async function medicaoDoLink(token: string) {
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(token)) return null;
  return prisma.projetoMedicao.findUnique({
    where: { tokenPublico: token },
    select: { id: true, empresaId: true, projetoId: true, numero: true, situacao: true, projeto: { select: { ativo: true, medicaoAssinatura: true } } },
  });
}

/** O cliente aprova pelo link: nome, documento opcional e a assinatura (quando a obra pede) */
export async function aprovarPeloLink(token: string, d: { nome: string; documento: string | null; assinaturaUrl: string | null; ip?: string | null }, agora = new Date()) {
  const m = await medicaoDoLink(token);
  if (!m || !m.projeto.ativo) throw new ErroProjeto(null, MSG_LINK_INDISPONIVEL, 404);
  if (await medicaoObraVencidaNoLink(token)) throw new ErroProjeto(null, MSG_LINK_VENCIDO, 410);
  if (m.situacao !== "ENVIADA") throw new ErroProjeto(null, MSG_LINK_INDISPONIVEL, 409);
  if (m.projeto.medicaoAssinatura && !d.assinaturaUrl) throw new ErroProjeto("assinaturaUrl", "Assine no quadro.");
  // a empresa vem do próprio registro (rota pública)
  const temFinanceiro = await temModulo(m.empresaId, "financeiro");
  return prisma.$transaction(async (tx) => {
    await travar(tx, m.projetoId);
    const n = await tx.projetoMedicao.updateMany({
      where: { id: m.id, situacao: "ENVIADA" },
      data: { situacao: "APROVADA", aprovadaEm: agora, aprovacaoOrigem: "LINK", aprovadoPorNome: d.nome, aprovadoPorDocumento: d.documento, assinaturaUrl: d.assinaturaUrl },
    });
    if (!n.count) throw new ErroProjeto(null, MSG_LINK_INDISPONIVEL, 409);
    const quem = { usuarioId: null, usuarioNome: d.nome };
    await evento(tx, m.empresaId, m.id, quem, "Aprovou pelo link", [d.documento ? `Documento ${d.documento}` : null, d.assinaturaUrl ? "Com assinatura" : "Sem assinatura", d.ip ? `IP ${d.ip}` : null].filter(Boolean).join(". ") + ".");
    await tx.projetoHistorico.create({ data: { empresaId: m.empresaId, projetoId: m.projetoId, usuarioId: null, usuarioNome: d.nome, acao: "MEDICAO", detalhes: `${tituloMedicao(m.numero)} aprovada pelo cliente no link (${d.nome}).` } });
    // PR C: a aprovada vira conta a receber — só com o Financeiro ligado (ver aprovarNoEscritorio)
    if (temFinanceiro) await faturarMedicao(tx, m.empresaId, m.id, quem, agora);
    return { ok: true };
  });
}

/** O cliente recusa pelo link, com o motivo: volta a rascunho */
export async function recusarPeloLink(token: string, d: { nome: string | null; motivo: string; ip?: string | null }, agora = new Date()) {
  const m = await medicaoDoLink(token);
  if (!m || !m.projeto.ativo) throw new ErroProjeto(null, MSG_LINK_INDISPONIVEL, 404);
  if (await medicaoObraVencidaNoLink(token)) throw new ErroProjeto(null, MSG_LINK_VENCIDO, 410);
  return prisma.$transaction(async (tx) => {
    await travar(tx, m.projetoId);
    const n = await tx.projetoMedicao.updateMany({ where: { id: m.id, situacao: "ENVIADA" }, data: { situacao: "RASCUNHO", recusadaEm: agora, recusaMotivo: d.motivo } });
    if (!n.count) throw new ErroProjeto(null, MSG_LINK_INDISPONIVEL, 409);
    await atualizarRascunhos(tx, m.empresaId, m.projetoId);
    const quem = { usuarioId: null, usuarioNome: d.nome ?? "Cliente" };
    await evento(tx, m.empresaId, m.id, quem, "Recusou pelo link", `Motivo: ${d.motivo}${d.ip ? ` IP ${d.ip}.` : ""}`);
    await tx.projetoHistorico.create({ data: { empresaId: m.empresaId, projetoId: m.projetoId, usuarioId: null, usuarioNome: quem.usuarioNome, acao: "MEDICAO", detalhes: `${tituloMedicao(m.numero)} recusada pelo cliente no link: volta a rascunho. Motivo: ${d.motivo}` } });
    return { ok: true };
  });
}

/* ───────── o boletim ───────── */

export type ReferenciaMedicao = { token: string } | { empresaId: string; projetoId: string; medicaoId: string };

/**
 * Os dados do boletim (o PDF e a página do link): a empresa, a obra, a medição por capítulo (contratado, anterior,
 * período, acumulado e saldo, em R$, e a quantidade do período), os valores, as OS concluídas no período (com o link
 * para o relatório de cada uma, quando há) e o avanço de cada etapa no fim do período. Nunca custos.
 * `origem` monta os links completos (o PDF precisa); sem ela, as OS saem sem link.
 * Com `op.diario`, o diário de obra do PERÍODO DA MEDIÇÃO na versão do cliente (pelo link: só da obra ativa e da
 * medição que já foi ao cliente, como a foto pública).
 */
export async function carregarBoletim(ref: ReferenciaMedicao, origem: string | null, agora = new Date(), op: { diario?: { anotacoes: boolean; srcFoto?: (foto: { id: string; src: string }) => string } | null } = {}) {
  const where = "token" in ref ? { tokenPublico: ref.token } : { id: ref.medicaoId, projetoId: ref.projetoId, empresaId: ref.empresaId };
  if ("token" in ref && !/^[A-Za-z0-9_-]{20,80}$/.test(ref.token)) return null;
  const m = await prisma.projetoMedicao.findFirst({
    where,
    select: {
      id: true, empresaId: true, projetoId: true, numero: true, situacao: true, base: true, periodoInicio: true, periodoFim: true, observacao: true, tokenPublico: true,
      valorBruto: true, descontoEntrada: true, retencaoPercentual: true, retencaoValor: true, valorLiquido: true,
      aprovadaEm: true, aprovacaoOrigem: true, aprovadoPorNome: true, aprovadoPorDocumento: true, assinaturaUrl: true, recusaMotivo: true,
      itens: { orderBy: { ordem: "asc" }, select: { capitulo: true, codigo: true, descricao: true, unidade: true, quantidadeContratada: true, valorUnitario: true, quantidadeAnterior: true, quantidadePeriodo: true, valorPeriodo: true } },
      projeto: {
        select: {
          ativo: true, numero: true, titulo: true, medicaoAssinatura: true,
          cliente: { select: { nome: true, nomeFantasia: true, cpfCnpj: true } },
          unidade: { select: { nome: true, logradouro: true, numero: true, bairro: true, cidade: true, estado: true } },
          empresa: { select: SELECT_EMPRESA_OBRA },
          etapas: { orderBy: [{ ordem: "asc" }, { criadoEm: "asc" }], select: { id: true, nome: true } },
        },
      },
    },
  });
  if (!m) return null;
  // O link da medição de obra inativa não abre (como o aditivo, o termo e o relatório da obra)
  if ("token" in ref && !m.projeto.ativo) return null;
  const inicio = dataISO(m.periodoInicio)!, fim = dataISO(m.periodoFim)!;
  // As OS concluídas no período, com o relatório (versão do cliente) de cada uma
  const ordens = await prisma.projetoOs.findMany({
    where: { projetoId: m.projetoId, ordemServico: { status: "CONCLUIDA", dataConclusao: { not: null } } },
    select: { etapa: { select: { nome: true } }, quantidadeExecutada: true, ordemServico: { select: { id: true, numero: true, status: true, dataConclusao: true, relatorios: { where: { escopo: "GERAL" }, orderBy: { criadoEm: "desc" }, take: 1, select: { tokenPublico: true } } } } },
  });
  const os = ordens
    .filter((o) => { const d = chaveDiaBR(o.ordemServico!.dataConclusao!); return d >= inicio && d <= fim; })
    .map((o) => ({
      numero: o.ordemServico!.numero, data: chaveDiaBR(o.ordemServico!.dataConclusao!), etapa: o.etapa?.nome ?? null,
      quantidade: o.quantidadeExecutada === null ? null : Number(o.quantidadeExecutada),
      href: linkRelatorioCliente({ status: o.ordemServico!.status, tokenGeral: o.ordemServico!.relatorios[0]?.tokenPublico }, origem),
    }))
    .sort((a, b) => a.data.localeCompare(b.data) || a.numero.localeCompare(b.numero, "pt-BR", { numeric: true }));
  // O avanço de cada etapa no fim do período
  const fracao = await fracaoExecutadaAte(prisma, m.projetoId, fim);
  const etapas = m.projeto.etapas.map((e) => ({ nome: e.nome, avanco: Math.round((fracao.get(e.id) ?? 0) * 10000) / 100 }));

  // A tabela por capítulo, em R$
  const capitulos: { nome: string; linhas: LinhaBoletim[]; total: TotaisBoletim }[] = [];
  for (const l of m.itens) {
    const linha = { quantidadeContratada: Number(l.quantidadeContratada), valorUnitario: Number(l.valorUnitario), quantidadeAnterior: Number(l.quantidadeAnterior), quantidadePeriodo: Number(l.quantidadePeriodo) };
    const contratado = valorContratadoLinha(linha), anterior = r2(linha.valorUnitario * linha.quantidadeAnterior), acumulado = r2(linha.valorUnitario * acumuladoAtual(linha));
    const b: LinhaBoletim = {
      codigo: l.codigo, descricao: l.descricao, unidade: l.unidade, quantidadePeriodo: linha.quantidadePeriodo, quantidadeAcumulada: acumuladoAtual(linha), saldoQuantidade: saldoLinha(linha),
      contratado, anterior, periodo: Number(l.valorPeriodo), acumulado, saldo: r2(contratado - acumulado), percentualAcumulado: percentualDe(acumuladoAtual(linha), linha.quantidadeContratada),
    };
    const nome = l.capitulo ?? (m.base === "ETAPAS" ? "Etapas" : "Itens");
    let c = capitulos.find((x) => x.nome === nome);
    if (!c) { c = { nome, linhas: [], total: vazio() }; capitulos.push(c); }
    c.linhas.push(b);
    somar(c.total, b);
  }
  const total = vazio();
  for (const c of capitulos) somar(total, c.total);
  let diario: DiaCliente[] | null = null;
  if (op.diario && (!("token" in ref) || (m.projeto.ativo && m.situacao !== "RASCUNHO"))) {
    diario = await diarioDoCliente(m.empresaId, m.projetoId, inicio, fim, { anotacoes: op.diario.anotacoes }, op.diario.srcFoto ?? ((f) => f.src), agora);
  }
  const e = m.projeto.empresa, u = m.projeto.unidade;
  return {
    id: m.id, empresaId: m.empresaId, projetoId: m.projetoId, situacao: m.situacao as SituacaoMedicao, situacaoRotulo: LABEL_SITUACAO_MEDICAO[m.situacao as SituacaoMedicao] ?? m.situacao, ativo: m.projeto.ativo,
    pedeAssinatura: m.projeto.medicaoAssinatura, tokenPublico: m.tokenPublico,
    empresa: empresaDaObra(e),
    obra: {
      numero: m.projeto.numero, titulo: m.projeto.titulo, cliente: m.projeto.cliente.nomeFantasia || m.projeto.cliente.nome, cpfCnpj: documentoDoCliente(m.projeto.cliente.cpfCnpj),
      local: u ? [u.nome, [[u.logradouro, u.numero].filter(Boolean).join(", "), u.bairro, [u.cidade, u.estado].filter(Boolean).join("/")].filter(Boolean).join(" — ")].filter(Boolean).join(" · ") : null,
    },
    medicao: { numero: m.numero, titulo: tituloMedicao(m.numero), periodo: textoPeriodo(inicio, fim), inicio, fim, base: m.base, observacao: m.observacao },
    capitulos, total,
    valores: { valorBruto: Number(m.valorBruto), descontoEntrada: Number(m.descontoEntrada), retencaoPercentual: m.retencaoPercentual === null ? null : Number(m.retencaoPercentual), retencaoValor: Number(m.retencaoValor), valorLiquido: Number(m.valorLiquido) },
    os, etapas, diario,
    aprovacao: m.aprovadaEm ? { em: m.aprovadaEm.toISOString(), origem: m.aprovacaoOrigem, nome: m.aprovadoPorNome, documento: m.aprovadoPorDocumento, assinaturaUrl: m.assinaturaUrl } : null,
    recusaMotivo: m.recusaMotivo,
    emitidoEm: chaveDiaBR(agora),
    nomeArquivo: `${m.projeto.numero} - ${tituloMedicao(m.numero)}.pdf`,
  };
}
export type Boletim = NonNullable<Awaited<ReturnType<typeof carregarBoletim>>>;
export interface TotaisBoletim { contratado: number; anterior: number; periodo: number; acumulado: number; saldo: number }
export interface LinhaBoletim extends TotaisBoletim {
  codigo: string | null; descricao: string; unidade: string | null; quantidadePeriodo: number; quantidadeAcumulada: number; saldoQuantidade: number; percentualAcumulado: number;
}
const vazio = (): TotaisBoletim => ({ contratado: 0, anterior: 0, periodo: 0, acumulado: 0, saldo: 0 });
function somar(t: TotaisBoletim, b: TotaisBoletim) {
  t.contratado = r2(t.contratado + b.contratado); t.anterior = r2(t.anterior + b.anterior); t.periodo = r2(t.periodo + b.periodo);
  t.acumulado = r2(t.acumulado + b.acumulado); t.saldo = r2(t.saldo + b.saldo);
}
