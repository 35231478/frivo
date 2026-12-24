/**
 * PROJETOS / OBRAS (O-5, PR A) — o relatório geral da obra no servidor: os dados (a página do link e o PDF), o link
 * público por token (criado no primeiro envio; "Gerar novo link" troca e o anterior deixa de abrir), a opção das
 * medições e o envio por WhatsApp, e-mail ou link, registrado na trilha da obra. NUNCA custos nem margem. As regras
 * puras estão em lib/projetos/relatorio.ts.
 */
import { round2 as r2 } from "@/lib/arredondar";
import { documentoDoCliente, empresaDaObra, SELECT_EMPRESA_OBRA } from "@/lib/projetos/cabecalho-documento";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { emailConfigAtiva, enviarEmail } from "@/lib/email";
import { emailContatoPrincipal, whatsappContatoPrincipal } from "@/lib/cliente/cobranca-destino";
import { whatsappLink } from "@/lib/utils";
import { chaveDiaBR, chaveDiaCivil } from "@/lib/fuso";
import { recebidoPelaRenegociacao } from "@/lib/financeiro/recebido-renegociado-server";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { linkRelatorioCliente } from "@/lib/pmoc-documento";
import { prazoDaObra, textoPrazo, labelSituacao, hojeISO } from "@/lib/projetos/regras";
import { caminhoPublicoMedicao, LABEL_SITUACAO_MEDICAO, textoPeriodo, tituloMedicao, type SituacaoMedicao } from "@/lib/projetos/medicao";
import { textoEnvioDiario, type DiaCliente } from "@/lib/projetos/diario";
import { diarioDoCliente } from "@/lib/projetos/diario-server";
import { assinarOpcoesDiario } from "@/lib/projetos/opcoes-link";
import { carregarProjeto, ErroProjeto, MSG_PROJETO_INATIVO, MSG_PROJETO_NAO_ENCONTRADO, registrar, type QuemFez } from "@/lib/projetos/servidor";
import {
  caminhoPublicoRelatorio, dentroDoPeriodo, LABEL_CANAL_RELATORIO, LABEL_SITUACAO_ETAPA, mensagemRelatorio, situacaoEtapa, textoPeriodoRelatorio,
  textoStatusOs, TOKEN_RELATORIO_OBRA, type CanalEnvioRelatorio,
} from "@/lib/projetos/relatorio";

const novoToken = () => randomBytes(24).toString("base64url");

export type ReferenciaRelatorio = { token: string } | { empresaId: string; projetoId: string };
export interface Periodo { de: string | null; ate: string | null }

/**
 * O diário de obra no relatório ou no boletim (O-5, o diário no envio), escolhido em cada envio: as anotações do escritório, o
 * período (sem ele, a obra inteira até hoje; o boletim usa o da medição) e o endereço de cada foto (no link do cliente,
 * a rota pública com as opções assinadas; sem `srcFoto`, o endereço do escritório).
 */
export interface OpcaoDiario { anotacoes: boolean; de?: string | null; ate?: string | null; srcFoto?: (foto: { id: string; src: string }) => string }

/**
 * Os dados do relatório geral. Pelo token: só a obra ativa. `origem` monta os links completos (o PDF precisa); sem ela,
 * as OS e as medições saem sem link. `semFinanceiro`: sem as medições e o recebido mesmo com a opção da obra (o portal,
 * para o contato sem Ver financeiro ou sem Ver valores). Com `op.diario`, o diário de obra na versão do cliente.
 */
export async function carregarRelatorio(ref: ReferenciaRelatorio, origem: string | null, periodo: Periodo = { de: null, ate: null }, agora = new Date(), op: { semFinanceiro?: boolean; diario?: OpcaoDiario | null } = {}) {
  if ("token" in ref && !TOKEN_RELATORIO_OBRA.test(ref.token)) return null;
  const base = await prisma.projeto.findFirst({
    where: "token" in ref ? { relatorioToken: ref.token, ativo: true } : { id: ref.projetoId, empresaId: ref.empresaId },
    select: {
      id: true, empresaId: true, relatorioFinanceiro: true, relatorioToken: true,
      cliente: { select: { nome: true, nomeFantasia: true, cpfCnpj: true } },
      empresa: { select: SELECT_EMPRESA_OBRA },
    },
  });
  if (!base) return null;
  const p = (await carregarProjeto(base.empresaId, base.id))!;
  const hoje = hojeISO(agora);
  const pz = prazoDaObra(p, hoje);
  const vinculos = await prisma.projetoOs.findMany({
    where: { empresaId: base.empresaId, projetoId: base.id, ordemServicoId: { not: null } },
    select: {
      quantidadeExecutada: true, etapa: { select: { nome: true, unidadeQuantidade: true } },
      ordemServico: {
        select: {
          numero: true, status: true, dataConclusao: true, previsaoConclusao: true,
          atividades: { orderBy: { criadoEm: "asc" }, take: 1, select: { dataAgendada: true } },
          relatorios: { where: { escopo: "GERAL" }, orderBy: { criadoEm: "desc" }, take: 1, select: { tokenPublico: true } },
        },
      },
    },
  });
  const os = vinculos.map((v) => {
    const o = v.ordemServico!;
    const agendada = o.atividades[0]?.dataAgendada ?? o.previsaoConclusao;
    const data = o.status === "CONCLUIDA" && o.dataConclusao ? chaveDiaBR(o.dataConclusao) : agendada ? chaveDiaBR(agendada) : null;
    return {
      numero: o.numero, status: o.status, situacao: textoStatusOs(o.status), data, concluida: o.status === "CONCLUIDA",
      etapa: v.etapa?.nome ?? null, quantidade: v.quantidadeExecutada === null ? null : Number(v.quantidadeExecutada), unidade: v.etapa?.unidadeQuantidade ?? null,
      href: linkRelatorioCliente({ status: o.status, tokenGeral: o.relatorios[0]?.tokenPublico }, origem),
    };
  }).filter((o) => dentroDoPeriodo(o.data, periodo))
    .sort((a, b) => (a.data ?? "9999").localeCompare(b.data ?? "9999") || a.numero.localeCompare(b.numero, "pt-BR", { numeric: true }));

  // As medições e o recebido: só com a opção ligada na obra
  let financeiro: null | { medicoes: { titulo: string; periodo: string; valor: number; situacao: string; href: string | null }[]; medido: number; recebido: number } = null;
  if (base.relatorioFinanceiro && !op.semFinanceiro) {
    const daObra = { empresaId: base.empresaId, OR: [{ projetoId: base.id }, { lancamento: { projetoId: base.id } }] };
    const [medicoes, recebimentos, renegociadas] = await Promise.all([
      prisma.projetoMedicao.findMany({
        where: { empresaId: base.empresaId, projetoId: base.id, situacao: { notIn: ["RASCUNHO", "CANCELADA"] } }, orderBy: { numero: "asc" },
        select: { numero: true, periodoInicio: true, periodoFim: true, valorLiquido: true, valorBruto: true, situacao: true, tokenPublico: true },
      }),
      prisma.contaReceberRecebimento.findMany({
        where: { empresaId: base.empresaId, estornadoEm: null, contaReceber: daObra },
        select: { valor: true, data: true },
      }),
      prisma.contaReceber.findMany({ where: { ...daObra, status: "RENEGOCIADO", excluidaEm: null }, select: { id: true, status: true } }),
    ]);
    // Caçada 29ª volta: o recebido é o do período, como as medições, e segue a conta renegociada
    const entradas = [...recebimentos, ...[...(await recebidoPelaRenegociacao(prisma, base.empresaId, renegociadas)).values()].flatMap((x) => x.entradas)]
      .filter((r) => dentroDoPeriodo(chaveDiaCivil(r.data), periodo));
    const lista = medicoes.filter((m) => dentroDoPeriodo(m.periodoFim.toISOString().slice(0, 10), periodo));
    financeiro = {
      medicoes: lista.map((m) => ({
        titulo: tituloMedicao(m.numero), periodo: textoPeriodo(m.periodoInicio.toISOString().slice(0, 10), m.periodoFim.toISOString().slice(0, 10)),
        valor: Number(m.valorLiquido), situacao: LABEL_SITUACAO_MEDICAO[m.situacao as SituacaoMedicao] ?? m.situacao,
        href: origem ? `${origem.replace(/\/+$/, "")}${caminhoPublicoMedicao(m.tokenPublico)}` : null,
      })),
      medido: r2(lista.reduce((s, m) => s + Number(m.valorBruto), 0)),
      recebido: r2(entradas.reduce((s, r) => s + Number(r.valor), 0)),
    };
  }
  // O diário: o período pedido ou, sem ele, do início da obra até hoje
  let diario: DiaCliente[] | null = null;
  if (op.diario) {
    const de = op.diario.de || p.dataInicioReal || p.dataInicio || chaveDiaBR(p.criadoEm);
    const ate = op.diario.ate || hoje;
    diario = await diarioDoCliente(base.empresaId, base.id, de, ate, { anotacoes: op.diario.anotacoes }, op.diario.srcFoto ?? ((f) => f.src), agora);
  }
  const e = base.empresa;
  const concluidas = vinculos.filter((v) => v.ordemServico!.status === "CONCLUIDA").length;
  const canceladas = vinculos.filter((v) => v.ordemServico!.status === "CANCELADA").length;
  return {
    projetoId: base.id, empresaId: base.empresaId, token: base.relatorioToken, financeiroLigado: base.relatorioFinanceiro,
    empresa: empresaDaObra(e),
    obra: {
      numero: p.numero, titulo: p.titulo, cliente: base.cliente.nomeFantasia || base.cliente.nome, cpfCnpj: documentoDoCliente(base.cliente.cpfCnpj),
      local: [p.unidadeNome, p.unidadeEndereco].filter(Boolean).join(" · ") || null, responsavel: p.responsavelNome,
      situacao: labelSituacao(p.situacao), dataInicio: p.dataInicio, dataFim: p.dataFim, dataInicioReal: p.dataInicioReal, dataEntrega: p.dataEntrega,
    },
    resumo: {
      avanco: p.avanco, avancoEsperado: pz.avancoEsperado, prazo: textoPrazo(pz, p.dataFim), estadoPrazo: pz.estado,
      os: { total: vinculos.length - canceladas, concluidas },
    },
    etapas: p.etapas.map((et) => {
      const s = situacaoEtapa({ avanco: et.avanco, dataInicio: et.dataInicio, dataFim: et.dataFim }, hoje);
      return { nome: et.nome, dataInicio: et.dataInicio, dataFim: et.dataFim, avanco: et.avanco, situacao: s, situacaoRotulo: LABEL_SITUACAO_ETAPA[s] };
    }),
    os, financeiro, periodo, periodoTexto: textoPeriodoRelatorio(periodo), diario,
    emitidoEm: chaveDiaBR(agora),
    nomeArquivo: `${p.numero} - Relatório da obra.pdf`,
  };
}
export type RelatorioObra = NonNullable<Awaited<ReturnType<typeof carregarRelatorio>>>;

async function obra(empresaId: string, projetoId: string) {
  const p = await prisma.projeto.findFirst({
    where: { id: projetoId, empresaId },
    select: { id: true, ativo: true, numero: true, titulo: true, clienteId: true, relatorioToken: true, relatorioFinanceiro: true, cliente: { select: { nome: true, nomeFantasia: true, email: true, celular: true } } },
  });
  if (!p) throw new ErroProjeto(null, MSG_PROJETO_NAO_ENCONTRADO, 404);
  return p;
}

/** O link do relatório (criado na primeira vez). Só a obra ativa tem link */
async function garantirToken(p: { id: string; ativo: boolean; relatorioToken: string | null }): Promise<string> {
  if (!p.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO);
  if (p.relatorioToken) return p.relatorioToken;
  const token = novoToken();
  const n = await prisma.projeto.updateMany({ where: { id: p.id, relatorioToken: null }, data: { relatorioToken: token } });
  if (n.count) return token;
  return (await prisma.projeto.findUniqueOrThrow({ where: { id: p.id }, select: { relatorioToken: true } })).relatorioToken!;
}

/** A configuração do relatório da obra (a tela): mostra as medições? já tem link? */
export async function situacaoDoRelatorio(empresaId: string, projetoId: string) {
  const p = await obra(empresaId, projetoId);
  return { financeiro: p.relatorioFinanceiro, temLink: !!p.relatorioToken };
}

/** A configuração do relatório da obra: mostrar as medições e o recebido; gerar novo link (o anterior deixa de abrir) */
export async function configurarRelatorio(empresaId: string, projetoId: string, d: { financeiro?: boolean; novoLink?: true }, quem: QuemFez) {
  const p = await obra(empresaId, projetoId);
  if (!p.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO);
  await prisma.$transaction(async (tx) => {
    if (d.financeiro !== undefined && d.financeiro !== p.relatorioFinanceiro) {
      await tx.projeto.update({ where: { id: p.id }, data: { relatorioFinanceiro: d.financeiro } });
      await registrar(tx, empresaId, projetoId, quem, "RELATORIO", d.financeiro ? "Relatório da obra passou a mostrar as medições e o recebido." : "Relatório da obra deixou de mostrar as medições e o recebido.");
    }
    if (d.novoLink && p.relatorioToken) {
      await tx.projeto.update({ where: { id: p.id }, data: { relatorioToken: novoToken() } });
      await registrar(tx, empresaId, projetoId, quem, "RELATORIO", "Gerou novo link do relatório da obra: o anterior deixou de abrir.");
    }
  });
  const atual = await obra(empresaId, projetoId);
  return { financeiro: atual.relatorioFinanceiro, temLink: !!atual.relatorioToken };
}

/**
 * Envia o relatório geral ao cliente pelo link público (WhatsApp, e-mail ou copiado), com o período escolhido, e
 * registra na trilha da obra. O e-mail sai pelo servidor quando a empresa configurou o envio; sem isso, abre o e-mail de
 * quem envia. Com o diário (escolhido neste envio), o link leva as opções assinadas: o cliente não liga as anotações
 * nem alarga o período mexendo no endereço.
 */
export async function enviarRelatorio(empresaId: string, projetoId: string, canal: CanalEnvioRelatorio, periodo: Periodo, origem: string, quem: QuemFez, opcoes: { diario?: boolean; anotacoes?: boolean } = {}) {
  const p = await obra(empresaId, projetoId);
  const token = await garantirToken(p);
  const empresa = await prisma.empresa.findUniqueOrThrow({ where: { id: empresaId }, select: { nome: true, nomeFantasia: true } });
  const nomeEmpresa = empresa.nomeFantasia || empresa.nome;
  const nomeObra = `${p.numero} ${p.titulo}`;
  const textoPeriodo = textoPeriodoRelatorio(periodo);
  const o = opcoes.diario ? assinarOpcoesDiario({ diario: true, anotacoes: !!opcoes.anotacoes, de: periodo.de, ate: periodo.ate }, token) : null;
  const publicUrl = `${origem.replace(/\/+$/, "")}${caminhoPublicoRelatorio(token, periodo, o)}`;
  const mensagem = mensagemRelatorio({ obra: nomeObra, periodo: textoPeriodo, url: publicUrl, empresa: nomeEmpresa });
  const [telefone, email] = await Promise.all([whatsappContatoPrincipal(p.clienteId, p.cliente.celular), emailContatoPrincipal(p.clienteId, p.cliente.email)]);
  let emailEnviado = false, erroEmail: string | null = null, para: string | null = null;
  if (canal === "WHATSAPP") para = telefone;
  if (canal === "EMAIL") {
    para = email;
    if (await emailConfigAtiva(empresaId)) {
      if (!email) throw new ErroProjeto(null, "O cliente não tem e-mail no cadastro. Cadastre o e-mail ou envie por WhatsApp.", 422);
      const r = await enviarEmail(empresaId, {
        tipo: "PROJETO_RELATORIO", para: email, referenciaId: p.id, referenciaTipo: "Projeto",
        variaveis: { cliente_nome: nomeExibido(p.cliente), obra: nomeObra, periodo: textoPeriodo, link_documento: publicUrl },
      }).catch(() => ({ ok: false, erro: "Não foi possível enviar. Tente de novo." }));
      emailEnviado = r.ok;
      if (!r.ok) erroEmail = r.erro ?? "Não foi possível enviar o e-mail. Tente de novo.";
    }
  }
  if (!erroEmail) {
    const destino = canal === "WHATSAPP" ? (telefone ? ` para ${telefone}` : "") : canal === "EMAIL" ? (email ? ` para ${email}` : "") : "";
    const comDiario = o ? textoEnvioDiario(opcoes) : null;
    await registrar(prisma, empresaId, projetoId, quem, "RELATORIO", `Enviou o relatório da obra ${LABEL_CANAL_RELATORIO[canal]}${destino} (${textoPeriodo.charAt(0).toLowerCase()}${textoPeriodo.slice(1)})${comDiario ? `, ${comDiario}` : ""}.`);
  }
  return {
    canal, publicUrl, emailEnviado, erroEmail, para,
    whatsappUrl: telefone ? whatsappLink(telefone, mensagem) : `https://wa.me/?text=${encodeURIComponent(mensagem)}`,
    mailtoUrl: `mailto:${encodeURIComponent(email ?? "")}?subject=${encodeURIComponent(`Relatório da obra ${nomeObra}`)}&body=${encodeURIComponent(mensagem)}`,
  };
}

