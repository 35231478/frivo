/**
 * Tela central "Notas fiscais de serviço" — regras puras (servidor e tela): o período (mês com
 * ‹ › ou intervalo), os filtros da URL, os grupos de situação dos cards, a data da nota e QUAIS
 * ações cada nota permite (nada de botão que não funciona).
 * Lê só o que a emissão já grava em `notas_fiscais` / `notas_fiscais_eventos` (sem coluna nova).
 */
import { lerPeriodo, type Periodo } from "@/lib/periodo";
import { aguardandoResposta, STATUS_FALHA, STATUS_VIVOS, whereFalhaResolvida, whereMedicaoSemNota, type StatusNota } from "@/lib/nfse/nota";
import { lerPaginacao, literalNaBusca, um, variantesDocumento, type ParamsUrl } from "@/lib/listagem";

/* ───────── Situação (grupos dos cards e do filtro) ───────── */
export const GRUPOS_SITUACAO = {
  transmissao: { rotulo: "Em transmissão", status: ["ENVIANDO", "PROCESSANDO"] },
  emitidas: { rotulo: "Emitidas", status: ["CONCLUIDO"] },
  falha: { rotulo: "Com falha", status: ["REJEITADO", "INTERROMPIDO"] },
  canceladas: { rotulo: "Canceladas", status: ["CANCELADO"] },
} as const satisfies Record<string, { rotulo: string; status: readonly StatusNota[] }>;
export type GrupoSituacao = keyof typeof GRUPOS_SITUACAO;
export const ehGrupo = (v: string): v is GrupoSituacao => Object.prototype.hasOwnProperty.call(GRUPOS_SITUACAO, v);

/**
 * "Em aberto": a fatura liberada para a nota e ainda sem NFS-e. Não é linha de `notas_fiscais`: entra na lista com o
 * status de tela EM_ABERTO, como a nota "pronta para envio" do Conta Azul.
 */
export const STATUS_EM_ABERTO = "EM_ABERTO";
export type SituacaoCentral = GrupoSituacao | "aberto";
export const ROTULO_SITUACAO: Record<SituacaoCentral, string> = {
  aberto: "Em aberto", transmissao: GRUPOS_SITUACAO.transmissao.rotulo, emitidas: GRUPOS_SITUACAO.emitidas.rotulo,
  falha: GRUPOS_SITUACAO.falha.rotulo, canceladas: GRUPOS_SITUACAO.canceladas.rotulo,
};
export const ehSituacao = (v: string): v is SituacaoCentral => v === "aberto" || ehGrupo(v);

/** Tipo de negociação: a venda avulsa (fatura sem contrato, ou a OS) ou a cobrança de um contrato */
export const NEGOCIACOES = { avulsa: "Venda avulsa", contrato: "Contrato" } as const;
export type Negociacao = keyof typeof NEGOCIACOES;
export const negociacaoDaNota = (n: { contratoId?: string | null }): Negociacao => (n.contratoId ? "contrato" : "avulsa");

export const AMBIENTES_FILTRO = ["HOMOLOGACAO", "PRODUCAO"] as const;

/* ───────── Período (padrão da casa: lib/periodo.ts) ───────── */
export { lerPeriodo, mesAtual, mesVizinho, rotuloMes, type Periodo } from "@/lib/periodo";

/* ───────── Filtros da URL ───────── */
export type OrdemNotas = "data" | "valor";
export interface FiltrosCentral {
  periodo: Periodo;
  q: string;
  situacao: SituacaoCentral | null;
  ambiente: (typeof AMBIENTES_FILTRO)[number] | null;
  clienteId: string;
  servicoId: string;
  /** O número da venda: a fatura ou a OS */
  venda: string;
  /** O número da NFS-e */
  numero: string;
  /** O número do RPS */
  rps: string;
  negociacao: Negociacao | null;
  /** A coluna que ordena (Data ou Valor, como no Conta Azul) e o sentido: por padrão a data, da mais nova para a mais antiga */
  ordem: OrdemNotas;
  dir: "asc" | "desc";
  pagina: number;
  porPagina: number;
}
const texto = (v: ParamsUrl[string], max = 60) => um(v).trim().slice(0, max);
export function lerFiltros(sp: ParamsUrl, agora = new Date()): FiltrosCentral {
  const situacao = um(sp.situacao);
  const ambiente = um(sp.ambiente);
  return {
    periodo: lerPeriodo(sp, agora, { permitirTodos: true }),
    q: um(sp.q).trim().slice(0, 100),
    situacao: ehSituacao(situacao) ? situacao : null,
    ambiente: (AMBIENTES_FILTRO as readonly string[]).includes(ambiente) ? (ambiente as FiltrosCentral["ambiente"]) : null,
    clienteId: texto(sp.clienteId, 40), servicoId: texto(sp.servicoId, 40),
    venda: texto(sp.venda), numero: texto(sp.numero), rps: texto(sp.rps),
    negociacao: um(sp.negociacao) === "avulsa" || um(sp.negociacao) === "contrato" ? (um(sp.negociacao) as Negociacao) : null,
    ordem: um(sp.ordem) === "valor" ? "valor" : "data",
    dir: um(sp.dir) === "asc" ? "asc" : "desc",
    ...lerPaginacao(sp),
  };
}

/**
 * A data da nota na tela e no período: a da AUTORIZAÇÃO quando autorizada (é a data fiscal);
 * senão, a do envio. O filtro de período segue a mesma regra.
 */
export const dataDaNota = (n: { autorizadaEm: Date | string | null; criadoEm: Date | string }) => n.autorizadaEm ?? n.criadoEm;

/** Condição do período sobre a data da nota (autorizada: autorizadaEm; senão: criadoEm) */
export function wherePeriodo(p: Pick<Periodo, "gte" | "lt">) {
  const faixa = { ...(p.gte ? { gte: p.gte } : {}), ...(p.lt ? { lt: p.lt } : {}) };
  if (!p.gte && !p.lt) return {};
  return { OR: [{ autorizadaEm: faixa }, { autorizadaEm: null, criadoEm: faixa }] };
}

const contem = (q: string) => ({ contains: literalNaBusca(q), mode: "insensitive" as const });
/** A busca: número da nota, tomador (nome ou CPF/CNPJ) ou a origem (nº da OS / da medição) */
export function whereBusca(q: string) {
  if (!q) return {};
  const digitos = q.replace(/\D/g, "");
  const ou: object[] = [
    { numero: contem(q) },
    { tomadorNome: contem(q) },
    { medicao: { numero: contem(q) } },
    { ordemServico: { numero: contem(q) } },
  ];
  if (digitos.length >= 3) ou.push({ tomadorCpfCnpj: { contains: digitos } });
  return { OR: ou };
}

type FiltrosDaLista = Omit<FiltrosCentral, "ordem" | "dir" | "pagina" | "porPagina">;

/** Os filtros do "Mais filtros" sobre a nota: cliente, serviço, números e tipo de negociação */
function whereMaisFiltros(f: FiltrosDaLista): object[] {
  const e: object[] = [];
  if (f.clienteId) e.push({ clienteId: f.clienteId });
  if (f.servicoId) e.push({ itens: { some: { OR: [{ servicoId: f.servicoId }, { medicaoItem: { servicoId: f.servicoId } }] } } });
  if (f.venda) e.push({ OR: [{ medicao: { numero: contem(f.venda) } }, { ordemServico: { numero: contem(f.venda) } }] });
  if (f.numero) e.push({ numero: contem(f.numero) });
  if (f.rps) e.push({ rpsNumero: contem(f.rps) });
  if (f.negociacao === "contrato") e.push({ medicao: { contratoId: { not: null } } });
  if (f.negociacao === "avulsa") e.push({ OR: [{ medicaoId: null }, { medicao: { contratoId: null } }] });
  return e;
}

/**
 * A fatura liberada para a nota (aprovada, com o pedido do cliente quando ele exige) e ainda sem NFS-e nem NF registrada.
 * A que teve a nota recusada está em "Com falha", não aqui: antes contava nos dois quadros e aparecia em duas linhas.
 */
export const whereFaturaEmAberto = (empresaId: string) => ({
  empresaId, status: "PC_RECEBIDO" as const, ...whereMedicaoSemNota(),
  notasFiscais: { none: { status: { in: [...STATUS_VIVOS, ...STATUS_FALHA] } } },
});

/**
 * As faturas em aberto que entram na lista com os mesmos filtros das notas; null = nenhuma entra. O ambiente não vale
 * para elas (a nota ainda não existe): com ele escolhido, só aparecem na situação "Em aberto". Com número de NFS-e ou de
 * RPS no filtro, também saem. O período é o da criação da fatura, como no quadro "Em aberto".
 */
export function whereAbertas(empresaId: string, f: FiltrosDaLista) {
  if (f.situacao ? f.situacao !== "aberto" : !!f.ambiente) return null;
  if (f.numero || f.rps) return null;
  const criadoEm = { ...(f.periodo.gte ? { gte: f.periodo.gte } : {}), ...(f.periodo.lt ? { lt: f.periodo.lt } : {}) };
  const e: object[] = [];
  if (Object.keys(criadoEm).length) e.push({ criadoEm });
  if (f.q) {
    e.push({ OR: [
      { numero: contem(f.q) }, { cliente: { nome: contem(f.q) } }, { cliente: { nomeFantasia: contem(f.q) } },
      { itens: { some: { ordemServico: { numero: contem(f.q) } } } },
      ...[literalNaBusca(f.q), ...variantesDocumento(f.q)].map((d) => ({ cliente: { cpfCnpj: { contains: d } } })),
    ] });
  }
  if (f.clienteId) e.push({ clienteId: f.clienteId });
  if (f.servicoId) e.push({ itens: { some: { servicoId: f.servicoId } } });
  if (f.venda) e.push({ OR: [{ numero: contem(f.venda) }, { itens: { some: { ordemServico: { numero: contem(f.venda) } } } }] });
  if (f.negociacao) e.push({ contratoId: f.negociacao === "contrato" ? { not: null } : null });
  return { ...whereFaturaEmAberto(empresaId), AND: e };
}

/**
 * O `where` completo da lista (empresa SEMPRE a da sessão: quem chama passa). Sem situação escolhida vêm todas as notas
 * do período, a cancelada inclusive, com o selo dela: como na nota de produto e no Conta Azul.
 */
export function whereNotas(empresaId: string, f: FiltrosDaLista) {
  return {
    empresaId,
    AND: [
      wherePeriodo(f.periodo),
      whereBusca(f.q),
      f.situacao && f.situacao !== "aberto" ? { status: { in: [...GRUPOS_SITUACAO[f.situacao].status] } } : {},
      f.ambiente ? { ambiente: f.ambiente } : {},
      ...whereMaisFiltros(f),
      // A nota com falha já reemitida (ou de fatura cancelada) não pede mais nada: fica no histórico da fatura
      ...(f.situacao === "falha" || !f.situacao ? [{ NOT: whereFalhaResolvida() }] : []),
    ],
  };
}

/* ───────── Ações por nota ───────── */
export interface NotaAcoes {
  status: string;
  medicaoId: string | null;
  ordemServicoId: string | null;
  /** O contrato da fatura de onde a nota saiu */
  contratoId?: string | null;
  temPdf: boolean;
  temXml: boolean;
  temRascunho?: boolean;
}
export interface Acoes {
  origem: string | null;
  /** "Visualizar contrato": a nota da cobrança de um contrato */
  contrato: string | null;
  pdf: boolean;
  xml: boolean;
  reconsultar: boolean;
  /**
   * Cancelar (lib/nfse/cancelamento): a nota autorizada sem pedido em andamento abre o "Cancelar nota fiscal"; com o
   * pedido em andamento, a mesma janela mostra a situação. A permissão própria (Cancelar NFS-e) a tela confere
   */
  cancelar: boolean;
  /** Rejeitada/interrompida: abre a emissão da medição (onde a tela mostra o que corrigir) */
  reemitir: string | null;
  /**
   * Rejeitada/interrompida: "Excluir nota com falha", como no Conta Azul. A nota não existe na prefeitura (não foi
   * autorizada), então sai da lista; os serviços dela já estão livres para uma nota nova (lib/nfse/excluir-nota-server)
   */
  excluir: boolean;
  /** Em aberto (pronta para envio): "Visualizar NFS-e" mostra como a nota vai sair, sem enviar nada */
  visualizarAberta: boolean;
  /** Em aberto (pronta para envio): "Excluir nota" tira da lista; a fatura e a conta a receber continuam */
  excluirAberta: boolean;
  /** Em aberto: abre a emissão da fatura */
  emitir: string | null;
  /** Em aberto com rascunho salvo: "Descartar rascunho" */
  descartarRascunho: boolean;
}

/** A nota emitida fora do Frivo, que entrou pelo XML (lib/nfse/importar-server): o PDF e o emissor não valem para ela */
export const ORIGEM_IMPORTADA = "IMPORTADA";
/** Tem arquivo para baixar: saiu pelo emissor, ou foi importada (o XML está guardado nela) */
export const WHERE_COM_ARQUIVO = { OR: [{ plugnotasId: { not: null } }, { origem: ORIGEM_IMPORTADA }] };

export const hrefMedicao = (id: string) => `/financeiro/faturas/${id}`;
/** A emissão da NFS-e, na fatura */
export const hrefEmissao = (medicaoId: string) => `${hrefMedicao(medicaoId)}?nfse=emitir#nfse`;
/** A nota em tela própria */
export const hrefNota = (id: string) => `/financeiro/notas-fiscais/${id}`;
export const hrefContrato = (id: string) => `/contratos/${id}`;
export const hrefOs = (id: string) => `/ordens/${id}`;
/** A origem: a OS quando a nota partiu dela; senão a medição */
export function hrefOrigem(n: Pick<NotaAcoes, "medicaoId" | "ordemServicoId"> & { origem?: string }) {
  if (n.ordemServicoId && n.origem !== "MEDICAO") return hrefOs(n.ordemServicoId);
  if (n.medicaoId) return hrefMedicao(n.medicaoId);
  return n.ordemServicoId ? hrefOs(n.ordemServicoId) : null;
}

export function acoesDaNota(n: NotaAcoes & { origem?: string }): Acoes {
  const autorizada = n.status === "CONCLUIDO";
  // A cancelada foi autorizada antes: o PDF e o XML continuam valendo como documento
  const comArquivo = autorizada || n.status === "CANCELADO";
  const aberta = n.status === STATUS_EM_ABERTO;
  const falhou = n.status === "REJEITADO" || n.status === "INTERROMPIDO";
  return {
    origem: hrefOrigem(n),
    contrato: n.contratoId ? hrefContrato(n.contratoId) : null,
    pdf: comArquivo && n.temPdf,
    xml: comArquivo && n.temXml,
    reconsultar: aguardandoResposta(n.status),
    cancelar: autorizada,
    reemitir: falhou && n.medicaoId ? hrefEmissao(n.medicaoId) : null,
    // A importada sem fatura sai da lista (a prefeitura não muda); com fatura, o caminho é cancelar
    excluir: falhou || (autorizada && n.origem === ORIGEM_IMPORTADA && !n.medicaoId),
    visualizarAberta: aberta && !!n.medicaoId,
    excluirAberta: aberta && !!n.medicaoId,
    emitir: aberta && n.medicaoId ? hrefEmissao(n.medicaoId) : null,
    descartarRascunho: aberta && !!n.temRascunho,
  };
}

/**
 * O perfil somente leitura (Contador): o PDF e o XML continuam; somem o que grava (Reconsultar, Corrigir e reemitir,
 * Cancelar, Excluir) e a origem (a OS e a medição, que esse perfil não abre)
 */
export function acoesDeLeitura(a: Acoes): Acoes {
  return { ...a, origem: null, contrato: null, reconsultar: false, cancelar: false, reemitir: null, excluir: false, emitir: null, descartarRascunho: false, excluirAberta: false };
}

/** Por que o PDF/XML não está disponível (dica do botão desabilitado) */
export function motivoSemArquivo(status: string, tipo: "pdf" | "xml", origem?: string) {
  if (origem === ORIGEM_IMPORTADA && tipo === "pdf") return "Nota importada: o PDF fica no portal da prefeitura.";
  if (status !== "CONCLUIDO" && status !== "CANCELADO") return "Disponível após a autorização da nota.";
  return tipo === "pdf" ? "O PlugNotas ainda não disponibilizou o PDF desta nota." : "O PlugNotas ainda não disponibilizou o XML desta nota.";
}

/** Cor do badge por status (tons do sistema de design: components/ui/status-pill) */
export const TOM_STATUS_NOTA: Record<string, "ok" | "atencao" | "atrasado" | "previsto"> = {
  ENVIANDO: "atencao", PROCESSANDO: "atencao", CONCLUIDO: "ok", REJEITADO: "atrasado", INTERROMPIDO: "atrasado", CANCELADO: "previsto",
  [STATUS_EM_ABERTO]: "previsto",
};

/** Os status em que a nota pode ser excluída: não foi autorizada pela prefeitura (a falha da central) */
export const STATUS_NOTA_EXCLUIVEL = ["REJEITADO", "INTERROMPIDO"] as const;

/** A nota com falha: não foi autorizada (rejeitada pela prefeitura ou com o envio interrompido) */
export const notaComFalha = (status: string) => (STATUS_NOTA_EXCLUIVEL as readonly string[]).includes(status);

/** A linha que "Emitir notas fiscais" manda: a em aberto e a com falha, pela fatura delas */
export const podeEmitirNaSelecao = (n: { status: string; medicaoId: string | null }) =>
  !!n.medicaoId && (n.status === STATUS_EM_ABERTO || notaComFalha(n.status));

/** "Emitir notas fiscais" da seleção: as faturas das linhas em aberto e com falha, uma vez cada. As outras ficam de fora. */
export function faturasParaEmitir(notas: readonly { status: string; medicaoId: string | null }[]): string[] {
  return [...new Set(notas.filter(podeEmitirNaSelecao).map((n) => n.medicaoId!))];
}
export const MSG_EMITIR_SELECAO = {
  semNota: "Selecione as notas em aberto ou com falha.",
  semEmissao: "As notas selecionadas já foram enviadas ou canceladas.",
} as const;

/** "Descartar rascunho" da linha em aberto: apaga só o texto e os e-mails guardados; a fatura continua por emitir */
export const MSG_DESCARTAR_RASCUNHO = {
  item: "Descartar rascunho",
  titulo: "Descartar o rascunho da nota",
  pergunta: "A descrição e os e-mails guardados saem. A fatura continua em aberto. Descartar?",
  confirmar: "Descartar",
  feito: "Rascunho descartado.",
} as const;

/** "Excluir nota" da linha pronta para envio, como no Conta Azul: sai só a nota; a fatura e a conta a receber continuam */
export const MSG_EXCLUIR_PRONTA = {
  item: "Excluir nota",
  titulo: "Excluir a nota não enviada",
  pergunta: "A nota sai da lista. A fatura e a conta a receber continuam. Para emitir depois, abra a fatura. Excluir?",
  confirmar: "Excluir",
  feito: "Nota excluída. A conta a receber continua.",
  naoPronta: "Só a nota que ainda não foi enviada pode ser excluída aqui. Atualize a página.",
  naFatura: "Nota excluída da lista de notas a emitir. Para emitir, use Emitir NFS-e.",
  semMedicoes: "Excluir a nota requer a permissão Financeiro › Faturas.",
} as const;

/** Os textos do "Excluir nota" da nota importada pelo XML */
export const MSG_EXCLUIR_IMPORTADA = {
  titulo: "Excluir nota importada",
  pergunta: "A nota sai da lista do Frivo. Na prefeitura, ela continua valendo. Excluir?",
  feito: "Nota importada excluída.",
  comFatura: "A nota importada está vinculada a uma fatura. Use Cancelar nota.",
} as const;

/** Os textos do "Excluir nota com falha" (fora do JSX: a régua de despoluição pede textos longos em constantes) */
export const MSG_EXCLUIR_NOTA = {
  item: "Excluir nota",
  titulo: "Excluir nota com falha",
  pergunta: "A nota não foi autorizada pela prefeitura e sai da lista. Os serviços dela continuam livres para emitir uma nota nova. Excluir?",
  confirmar: "Excluir",
  feito: "Nota com falha excluída.",
  soComFalha: "Só a nota com falha (rejeitada ou interrompida) pode ser excluída.",
  historico: "NFS-e com falha excluída",
} as const;
