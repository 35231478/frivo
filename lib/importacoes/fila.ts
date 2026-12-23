/**
 * IMPORTAÇÕES (21/12, paridade com o Conta Azul) — as regras puras da fila única dos documentos de despesa e de receita.
 *
 * Cada arquivo que chega (enviado na tela, pelo e-mail de entrada ou pelo WhatsApp) fica Pendente até os lançamentos
 * dele virarem conta (Lançado) ou serem descartados (lib/importacoes/lancamentos.ts). A tela agrupa por quando chegou ("Hoje", "Esta semana", "Semana passada",
 * "Mais antigos"), como a fila do Conta Azul. A categoria, o fornecedor e o centro de custo sugeridos vêm das regras de
 * automação da conciliação, que casam pelo nome ou pelo CNPJ de quem está no documento (fornecedor ou cliente).
 */
import type { FormaPagamento } from "@prisma/client";
import { chaveDiaCivil } from "@/lib/fuso";
import { descricaoDaLeitura, type LeituraDocumento } from "@/lib/financeiro/documento-despesa";
import type { Duplicidade } from "@/lib/financeiro/documento-despesa-server";
import { descricaoDaLeituraReceita, type LeituraReceita } from "@/lib/financeiro/documento-receita";
import type { ContaJaLancada } from "@/lib/financeiro/documento-receita-server";
import { contraparteLida, type LadoLancamento, type LeiturasDoLancamento } from "@/lib/importacoes/lancamentos";
import { mimeBase } from "@/lib/whatsapp/midia";

export const SITUACOES_FILA = ["PENDENTE", "LANCADO", "DESCARTADO"] as const;
export type SituacaoFila = (typeof SITUACOES_FILA)[number];
export const ORIGENS_FILA = ["UPLOAD", "EMAIL", "WHATSAPP"] as const;
export type OrigemFila = (typeof ORIGENS_FILA)[number];

export const LABEL_SITUACAO_FILA: Record<SituacaoFila, string> = { PENDENTE: "Pendente", LANCADO: "Lançado", DESCARTADO: "Descartado" };
export const LABEL_ORIGEM_FILA: Record<OrigemFila, string> = { UPLOAD: "Enviado na tela", EMAIL: "Recebido por e-mail", WHATSAPP: "Recebido pelo WhatsApp" };

/** As abas da tela e a situação de cada uma */
export const ABAS_FILA = [
  { id: "pendentes", rotulo: "Pendentes", situacao: "PENDENTE" },
  { id: "lancados", rotulo: "Lançados", situacao: "LANCADO" },
  { id: "descartados", rotulo: "Descartados", situacao: "DESCARTADO" },
] as const;
export type AbaFila = (typeof ABAS_FILA)[number]["id"];
export const abaValida = (v: string | null | undefined): AbaFila => (ABAS_FILA.find((a) => a.id === v)?.id ?? "pendentes");
export const situacaoDaAba = (a: AbaFila): SituacaoFila => ABAS_FILA.find((x) => x.id === a)!.situacao;

/** Quantos arquivos por envio, o maior arquivo e quantos documentos por lançamento em lote */
export const MAX_ARQUIVOS_POR_ENVIO = 10;
export const TAMANHO_MAX_DOCUMENTO = 10 * 1024 * 1024;
export const MAX_LOTE = 50;

/** Entrada pelo WhatsApp: os tipos de mensagem e os arquivos que podem ir para a fila (foto, PDF e XML da NF-e) */
export const TIPOS_WHATSAPP_PARA_FILA = ["imagem", "documento"] as const;
export const MIMES_PARA_FILA = ["application/pdf", "image/jpeg", "image/png", "image/webp", "application/xml", "text/xml"];

/** A mensagem do Atendimento pode ir para a fila? Só a recebida, já baixada, de foto ou documento aceito */
export function mensagemVaiParaFila(m: { direcao: string; tipo: string; midia: { situacao: string | null; mime: string | null } | null }): boolean {
  return m.direcao === "ENTRADA" && (TIPOS_WHATSAPP_PARA_FILA as readonly string[]).includes(m.tipo) && m.midia?.situacao === "OK"
    && MIMES_PARA_FILA.includes(mimeBase(m.midia.mime));
}

/* ───────── Os grupos da lista ───────── */

export const GRUPOS_FILA = ["Hoje", "Esta semana", "Semana passada", "Mais antigos"] as const;
export type GrupoFila = (typeof GRUPOS_FILA)[number];

/** A segunda-feira (dia civil de Brasília, "AAAA-MM-DD") da semana do dia */
function segundaDaSemana(dia: string): string {
  const d = new Date(`${dia}T12:00:00Z`);
  const recuo = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - recuo);
  return d.toISOString().slice(0, 10);
}
const menosDias = (dia: string, n: number) => {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};

/** Em qual grupo o documento aparece, pelo dia em que chegou (Brasília); a semana começa na segunda */
export function grupoDaData(chegou: Date, agora: Date = new Date()): GrupoFila {
  const dia = chaveDiaCivil(chegou);
  const hoje = chaveDiaCivil(agora);
  if (dia >= hoje) return "Hoje";
  const semana = segundaDaSemana(hoje);
  if (dia >= semana) return "Esta semana";
  if (dia >= menosDias(semana, 7)) return "Semana passada";
  return "Mais antigos";
}

/** Os itens agrupados, na ordem dos grupos (os vazios não aparecem); dentro do grupo, a ordem de quem chamou */
export function agruparPorData<T extends { criadoEm: string | Date }>(itens: readonly T[], agora: Date = new Date()): { grupo: GrupoFila; itens: T[] }[] {
  const por = new Map<GrupoFila, T[]>();
  for (const i of itens) {
    const g = grupoDaData(new Date(i.criadoEm), agora);
    por.set(g, [...(por.get(g) ?? []), i]);
  }
  return GRUPOS_FILA.filter((g) => por.has(g)).map((g) => ({ grupo: g, itens: por.get(g)! }));
}

/* ───────── As regras de automação ───────── */

/** A regra de automação da conciliação, como a fila usa: a de despesa tem fornecedor; a de receita, cliente */
export interface RegraFila {
  id: string;
  tipo: string;
  texto: string;
  ativo: boolean;
  categoriaId: string | null;
  contraparteId: string | null;
  centroCustoId: string | null;
  descricao: string | null;
}

/** Minúsculas, sem acento e com um espaço só: "Frigelár  LTDA" e "frigelar ltda" casam */
export const normalizar = (s: string | null | undefined) =>
  (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/**
 * A regra que casa com o lançamento: do mesmo lado, ligada, e o texto dela está no nome lido (o fornecedor na despesa, o
 * cliente na receita; sem acento nem maiúsculas) ou é o CNPJ/CPF dele. Mais de uma: a de texto mais longo.
 */
export function regraQueCasa(regras: readonly RegraFila[], quem: { nome: string | null; documento: string | null } | null, lado: LadoLancamento = "DESPESA"): RegraFila | null {
  if (!quem) return null;
  const nome = normalizar(quem.nome);
  const doc = (quem.documento ?? "").replace(/\D/g, "");
  let melhor: RegraFila | null = null;
  for (const r of regras) {
    if (r.tipo !== lado || !r.ativo) continue;
    const texto = normalizar(r.texto);
    if (!texto) continue;
    const digitos = texto.replace(/\D/g, "");
    const casa = (nome && nome.includes(texto)) || (doc.length >= 11 && digitos.length >= 11 && digitos === doc && /^[\d./\- ]+$/.test(texto));
    if (casa && (!melhor || normalizar(melhor.texto).length < texto.length)) melhor = r;
  }
  return melhor;
}

/* ───────── Lançar ───────── */

/** O que vai para a conta (a pessoa pode trocar na tela antes de lançar) */
export interface DadosLancamento {
  descricao: string;
  valor: number | null;
  vencimento: string | null;
  categoriaId: string | null;
  /** Só na receita: a conta a receber sempre tem cliente do cadastro */
  clienteId?: string | null;
}

/** "Mais campos": só vão quando a pessoa troca; ausente = o padrão (emissão, centro da regra e conta padrão da empresa) */
export interface MaisCamposLancamento {
  /** "AAAA-MM-DD" */
  competencia?: string | null;
  centroCustoId?: string | null;
  contaBancariaId?: string | null;
  formaPagamento?: FormaPagamento | null;
}

/** Os tipos de documento do filtro da fila, na ordem da lista; o que não foi lido entra em "Não lidos" */
export const TIPOS_FILTRO_FILA = [
  { id: "NFE", rotulo: "NF-e" }, { id: "NFSE", rotulo: "NFS-e" }, { id: "BOLETO", rotulo: "Boleto" }, { id: "RECIBO", rotulo: "Recibo" },
  { id: "OUTRO", rotulo: "Outros" }, { id: "NAO_LIDO", rotulo: "Não lidos" },
] as const;
export const tipoParaFiltro = (tipo: string | null | undefined) => (!tipo ? "NAO_LIDO" : TIPOS_FILTRO_FILA.some((t) => t.id === tipo) ? tipo : "OUTRO");

/** Os campos que a receita abre já preenchidos: a leitura e, por cima, a regra (a descrição e o cliente dela, se tiver) */
export function dadosIniciaisReceita(l: LeituraReceita | null, o: { cliente?: { id: string; nome: string } | null; regra?: RegraFila | null; categoriaHistorico?: string | null } = {}): DadosLancamento {
  return {
    descricao: (o.regra?.descricao?.trim() || (l ? descricaoDaLeituraReceita(l, o.cliente?.nome) : "")).slice(0, 500),
    valor: l?.valor ?? null,
    vencimento: l?.vencimento ?? null,
    categoriaId: o.regra?.categoriaId ?? o.categoriaHistorico ?? null,
    clienteId: o.cliente?.id ?? o.regra?.contraparteId ?? null,
  };
}

/** Os campos que a tela abre já preenchidos: a leitura e, por cima, a regra (a descrição dela, se tiver) */
export function dadosIniciais(l: LeituraDocumento | null, o: { nomeFornecedor?: string | null; regra?: RegraFila | null; categoriaHistorico?: string | null } = {}): DadosLancamento {
  return {
    descricao: (o.regra?.descricao?.trim() || (l ? descricaoDaLeitura(l, o.nomeFornecedor) : "")).slice(0, 500),
    valor: l?.valor ?? null,
    vencimento: l?.vencimento ?? null,
    categoriaId: o.regra?.categoriaId ?? o.categoriaHistorico ?? null,
  };
}

/** Por que o documento não vira conta agora (null = pode). A situação primeiro; depois o que falta preencher. */
export function motivoNaoLancar(d: {
  situacao: string; valor: number | null | undefined; vencimento: string | null | undefined; descricao?: string | null; lado?: LadoLancamento; clienteId?: string | null;
}): string | null {
  if (d.situacao === "LANCADO") return `Este documento já virou conta a ${d.lado === "RECEITA" ? "receber" : "pagar"}.`;
  if (d.situacao === "DESCARTADO") return "Este documento foi descartado. Restaure antes de lançar.";
  if (d.valor == null || !(d.valor > 0)) return "Falta o valor.";
  if (!d.vencimento || !/^\d{4}-\d{2}-\d{2}$/.test(d.vencimento)) return "Falta o vencimento.";
  if (d.lado === "RECEITA" && !d.clienteId) return "Falta o cliente.";
  if (d.descricao != null && !d.descricao.trim()) return "Falta a descrição.";
  return null;
}

/** O aviso da conta (ou da NF-e em Notas de compra) que parece ser o mesmo documento */
export function textoDuplicada(x: Pick<Duplicidade, "tipo" | "numero" | "valor" | "vencimento" | "motivo">): string {
  const quem = x.tipo === "nota" ? `A NF-e ${x.numero} de Notas de compra` : `A conta ${x.numero}`;
  const porque = x.motivo === "chave" ? "tem a mesma chave da NF-e" : x.motivo === "boleto" ? "tem o mesmo boleto" : "tem o mesmo fornecedor e o mesmo valor";
  return `${quem} ${porque}.`;
}

/** O aviso da conta a receber que parece ser o mesmo documento */
export const textoReceitaDuplicada = (x: Pick<ContaJaLancada, "numero" | "motivo">): string =>
  `A conta a receber ${x.numero} ${x.motivo === "nota" ? "já é desta nota" : "tem o mesmo cliente e o mesmo número de documento"}.`;

/**
 * O título na lista: com um lançamento, quem está no documento (o fornecedor ou o cliente); com vários, ou sem
 * leitura, o nome do arquivo.
 */
export function tituloDoDocumento(nomeArquivo: string, itens: readonly { lado: LadoLancamento; leituras: LeiturasDoLancamento | null }[]): string {
  return (itens.length === 1 ? contraparteLida(itens[0].leituras, itens[0].lado).nome : null) || nomeArquivo;
}

/** "2 contas a pagar criadas e 1 conta a receber criada." (o aviso depois de criar em lote; sem nenhuma, "Nenhuma conta criada.") */
export function textoCriadas(resultados: readonly { ok: boolean; lado?: LadoLancamento; erro?: string }[]): string {
  const parte = (n: number, lado: string) => (n ? `${n} ${n === 1 ? `conta a ${lado} criada` : `contas a ${lado} criadas`}` : "");
  const certos = resultados.filter((r) => r.ok);
  const receitas = certos.filter((r) => r.lado === "RECEITA").length;
  const errados = resultados.filter((r) => !r.ok);
  const criadas = [parte(certos.length - receitas, "pagar"), parte(receitas, "receber")].filter(Boolean).join(" e ") || "Nenhuma conta criada";
  const motivos = [...new Set(errados.map((r) => r.erro).filter(Boolean))].join(" ");
  return `${criadas}.${errados.length ? ` ${errados.length} ${errados.length === 1 ? "ficou" : "ficaram"} na fila: ${motivos}` : ""}`;
}
