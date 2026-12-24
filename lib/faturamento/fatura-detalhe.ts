/**
 * Faturar o mês (PR2): o detalhe da fatura. Regras puras, sem Prisma, usadas pela página e pelos testes:
 *  - o PRÓXIMO PASSO (um botão só, o que a fatura pede agora);
 *  - a LINHA DO TEMPO (gerada, enviada, aprovada, nota, boleto, paga);
 *  - O QUE ESTÁ DENTRO (contratos, OS e orçamentos, cada um com o link para a ficha).
 * Desenho em docs/faturar-o-mes.md, parte 3.
 */
import { numeroFatura } from "@/lib/faturamento/fatura";
import { rotuloDaOs } from "@/lib/os/rotulo";

/** "Fatura 21": o nome da fatura para quem lê, venha ela do Faturar o mês, do contrato ou do Faturar da OS */
export const rotuloFatura = (numero: string) => `Fatura ${numeroFatura(numero)}`;

/** O "Emitir nota" do próximo passo abre a emissão no quadro da NFS-e (components/fiscal/nfse-notas) */
export const EVENTO_EMITIR_NOTA = "frivo:emitir-nfse";

export type ChavePasso = "ENVIAR" | "AGUARDA_CLIENTE" | "PEDIDO" | "NOTA" | "BOLETO" | "RECEBIMENTO";

export interface ProximoPasso {
  chave: ChavePasso;
  rotulo: string;
}

/**
 * O que a fatura pede agora. Sem o módulo fiscal (ou sem permissão), a nota é a registrada à mão; sem o banco
 * ligado, o boleto é o gerado fora. Nota a caminho da prefeitura: nada a fazer até a resposta (null).
 */
export function proximoPasso(f: {
  status: string;
  /** Emite NFS-e aqui: módulo fiscal ligado e permissão Financeiro › fiscal */
  emiteNota: boolean;
  /** A empresa ainda não configurou a emissão (Dados fiscais): a nota não é o próximo passo, o recebimento é */
  semEmissao?: boolean;
  /** Banco ligado e permissão de emitir boleto */
  emiteBoleto: boolean;
  /** Alguma nota desta fatura está ENVIANDO/PROCESSANDO */
  notaEmAndamento?: boolean;
  /** Todas as cobranças em aberto já têm boleto no banco (emitido por Contas a receber): cobrancasComBoleto */
  comBoleto?: boolean;
}): ProximoPasso | null {
  switch (f.status) {
    case "RASCUNHO": return { chave: "ENVIAR", rotulo: "Enviar para aprovação" };
    case "AGUARDANDO_APROVACAO": return { chave: "AGUARDA_CLIENTE", rotulo: "Reenviar o link" };
    case "AGUARDANDO_PC": return { chave: "PEDIDO", rotulo: "Informar pedido do cliente" };
    case "PC_RECEBIDO":
      if (f.notaEmAndamento) return null;
      if (f.emiteNota && f.semEmissao) return { chave: "RECEBIMENTO", rotulo: "Informar recebimento" };
      return { chave: "NOTA", rotulo: f.emiteNota ? "Emitir nota" : "Registrar nota emitida" };
    case "NF_EMITIDA":
      if (f.comBoleto) return { chave: "RECEBIMENTO", rotulo: "Informar recebimento" };
      return { chave: "BOLETO", rotulo: f.emiteBoleto ? "Gerar boleto" : "Registrar boleto gerado" };
    case "APROVADA":
    case "BOLETO_GERADO": return { chave: "RECEBIMENTO", rotulo: "Informar recebimento" };
    default: return null;
  }
}

/** As situações da conta que não esperam mais boleto (a parcelada cobra pelas parcelas) */
const SEM_COBRAR = ["RECEBIDO", "CANCELADO", "PARCELADO", "RENEGOCIADO", "PERDA"];
/**
 * O boleto da fatura já saiu? Emitido por Contas a receber, a fatura continua "NF emitida" (quem muda a situação é a
 * emissão pela fatura) e oferecia emitir e registrar outro. Vale só quando nenhuma cobrança em aberto está sem boleto:
 * com uma parcela faltando, o "Emitir boleto" continua, para ela.
 */
export function cobrancasComBoleto(contas: readonly { status: string; boletoStatus?: string | null }[]): boolean {
  const abertas = contas.filter((c) => !SEM_COBRAR.includes(c.status));
  return abertas.length > 0 && abertas.every((c) => c.boletoStatus === "EMITIDO");
}

/**
 * A venda só de produtos: a nota dela é a NF-e, tirada do orçamento. Devolve o orçamento quando a fatura inteira é dele;
 * com serviço, item avulso ou mais de uma venda, a fatura segue com a nota de serviço.
 */
export function vendaSoDeProdutos(itens: { tipo: string; valorTotal: unknown; orcamentoId?: string | null }[]): string | null {
  const id = itens[0]?.orcamentoId;
  const so = !!id && itens.every((i) => i.orcamentoId === id && (i.tipo !== "SERVICO" || !Number(i.valorTotal)));
  return so && itens.some((i) => i.tipo === "PRODUTO") ? id : null;
}

/** Folga entre o envio e a aprovação que o Faturar o mês grava no mesmo instante (marcarEnviada + aprovarMedicao) */
const APROVACAO_NA_HORA_MS = 60_000;

/**
 * Ajustes do Faturar o mês (ponto 1): a fatura de cliente que NÃO exige aprovação não passou por envio nem por
 * aprovação; o Frivo só grava as duas datas juntas para seguir o ciclo. Sem coluna nova: vale quando o cliente não é
 * "Com aprovação", ninguém assinou pelo link e a aprovação veio no mesmo minuto do envio (um envio e uma aprovação de
 * verdade, à mão, ficam na linha do tempo). A avulsa (Faturar da OS/orçamento) tem rótulo próprio ("A emitir").
 */
export function faturaSemAprovacao(f: {
  status: string; avulsa?: boolean | null; tipoFaturamento?: string | null;
  dataEnvio?: Data; dataAprovacao?: Data; assinadoPor?: string | null;
}): boolean {
  if (f.avulsa || f.tipoFaturamento === "COM_APROVACAO" || f.assinadoPor || !f.dataAprovacao) return false;
  if (f.status === "RASCUNHO" || f.status === "AGUARDANDO_APROVACAO") return false;
  if (!f.dataEnvio) return true;
  return new Date(f.dataAprovacao).getTime() - new Date(f.dataEnvio).getTime() < APROVACAO_NA_HORA_MS;
}

export interface PassoDoTempo {
  chave: "GERADA" | "ENVIADA" | "APROVADA" | "NOTA" | "BOLETO" | "PAGA" | "CANCELADA";
  rotulo: string;
  /** Quando aconteceu (ISO); null = ainda não, ou aconteceu sem data guardada (veja `feito`) */
  data: string | null;
  feito: boolean;
}

type Data = Date | string | null | undefined;
const iso = (d: Data) => (d ? new Date(d).toISOString() : null);
const menor = (ds: Data[]) => ds.map(iso).filter(Boolean).sort()[0] ?? null;
const maior = (ds: Data[]) => ds.map(iso).filter(Boolean).sort().at(-1) ?? null;

/** Quanto da fatura já entrou e quanto falta (as cobranças dela: a conta única ou as parcelas) */
export function recebidoDaFatura(liquido: number, contas: { status: string; valor: unknown; valorRecebido?: unknown }[]): { recebido: number; falta: number } {
  const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);
  // Baixa antiga não gravava o valor recebido: a conta recebida vale pelo valor dela. Juros não contam (não abatem a fatura)
  const entrou = contas.reduce((t, c) => t + (c.status === "RECEBIDO" ? cent(c.valor) : Math.min(cent(c.valor), cent(c.valorRecebido))), 0);
  const recebido = Math.min(cent(liquido), entrou);
  return { recebido: recebido / 100, falta: (cent(liquido) - recebido) / 100 };
}

/**
 * A linha do tempo da fatura, na ordem do ciclo. A nota vale autorizada (a do PlugNotas) ou registrada à mão; o boleto,
 * emitido no banco ou registrado à mão; paga, a data do pagamento da fatura ou do último recebimento das contas.
 * Cancelada: os passos feitos ficam e a cancelada fecha a linha. Sem aprovação (faturaSemAprovacao): sem os passos
 * de envio e de aprovação, que não aconteceram.
 */
export function linhaDoTempo(f: {
  status: string;
  criadoEm: Data; dataEnvio?: Data; dataAprovacao?: Data; dataPagamento?: Data; atualizadoEm?: Data;
  nfNumero?: string | null; boletoUrl?: string | null; boletoCodigoBarras?: string | null;
  notas?: { status: string; autorizadaEm?: Data }[];
  /** A NF-e da venda de produtos, com o dia dela */
  nfe?: { emitidaEm: Data }[];
  contas?: { status: string; boletoStatus?: string | null; boletoEmitidoEm?: Data; dataRecebimento?: Data }[];
  semAprovacao?: boolean;
}): PassoDoTempo[] {
  const notas = (f.notas ?? []).filter((n) => n.status === "CONCLUIDO");
  const contas = (f.contas ?? []).filter((c) => c.status !== "CANCELADO");
  const boletos = contas.filter((c) => c.boletoStatus === "EMITIDO" || c.boletoStatus === "PAGO" || c.boletoEmitidoEm);
  const pagas = contas.length > 0 && contas.every((c) => c.status === "RECEBIDO");

  const nota = menor([...notas.map((n) => n.autorizadaEm), ...(f.nfe ?? []).map((n) => n.emitidaEm)]);
  const boleto = menor(boletos.map((c) => c.boletoEmitidoEm));
  const paga = iso(f.dataPagamento) ?? (pagas ? maior(contas.map((c) => c.dataRecebimento)) : null);

  const passos: PassoDoTempo[] = [
    { chave: "GERADA", rotulo: "Gerada", data: iso(f.criadoEm), feito: true },
    ...(f.semAprovacao ? [] : [
      { chave: "ENVIADA" as const, rotulo: "Enviada", data: iso(f.dataEnvio), feito: !!f.dataEnvio },
      { chave: "APROVADA" as const, rotulo: "Aprovada", data: iso(f.dataAprovacao), feito: !!f.dataAprovacao },
    ]),
    { chave: "NOTA", rotulo: "Nota", data: nota, feito: notas.length > 0 || !!f.nfNumero },
    { chave: "BOLETO", rotulo: "Boleto", data: boleto, feito: boletos.length > 0 || !!f.boletoUrl || !!f.boletoCodigoBarras },
    { chave: "PAGA", rotulo: "Paga", data: paga, feito: f.status === "PAGO" || pagas },
  ];
  if (f.status === "CANCELADA") {
    return [...passos.filter((p) => p.feito), { chave: "CANCELADA", rotulo: "Cancelada", data: iso(f.atualizadoEm), feito: true }];
  }
  return passos;
}

const contar = (n: number, um: string, varios: string) => (n === 1 ? `1 ${um}` : `${n} ${varios}`);

/**
 * Ajustes do Faturar o mês (ponto 3): o subtítulo do detalhe diz a competência e de onde a fatura veio
 * ("Competência 12/2026 · 1 contrato, 2 OS") em vez da descrição gravada ("Fatura 12/2026"), que repetia o título.
 * Sem competência nem origem (a fatura lançada à mão), fica a descrição, se ela não for só o nome da fatura.
 */
export function subtituloDaFatura(f: { mes?: number | null; ano?: number | null; descricao?: string | null }, dentro: ItemDentro[]): string | undefined {
  const n = (t: ItemDentro["tipo"]) => dentro.filter((i) => i.tipo === t).length;
  const origem = [
    n("CONTRATO") && contar(n("CONTRATO"), "contrato", "contratos"),
    n("OS") && `${n("OS")} OS`,
    n("ORCAMENTO") && contar(n("ORCAMENTO"), "orçamento", "orçamentos"),
  ].filter(Boolean).join(", ");
  const competencia = f.mes && f.ano ? `Competência ${String(f.mes).padStart(2, "0")}/${f.ano}` : "";
  const texto = [competencia, origem].filter(Boolean).join(" · ");
  if (texto) return texto;
  const d = f.descricao?.trim();
  return d && !/^fatura\b/i.test(d) ? d : undefined;
}

export interface ItemDentro {
  tipo: "CONTRATO" | "OS" | "ORCAMENTO";
  id: string;
  rotulo: string;
  href: string;
}

/**
 * O que a fatura cobra, sem repetir: os contratos (o da fatura e os das contas a receber), as OS (dos itens e dos
 * relatórios de medição completa) e os orçamentos dos itens. Em ordem: contratos, OS, orçamentos; dentro, pelo número.
 */
export function conteudoDaFatura(f: {
  contrato?: { id: string; numero: string } | null;
  contas?: { contrato?: { id: string; numero: string } | null }[];
  itens?: { ordemServico?: { id: string; numero: string } | null; orcamento?: { id: string; codigo: string } | null }[];
  relatorios?: { ordemServico?: { id: string; numero: string } | null }[];
}): ItemDentro[] {
  const vistos = new Map<string, ItemDentro>();
  const por = (i: ItemDentro) => { if (!vistos.has(`${i.tipo}:${i.id}`)) vistos.set(`${i.tipo}:${i.id}`, i); };
  const contrato = (c?: { id: string; numero: string } | null) => c && por({ tipo: "CONTRATO", id: c.id, rotulo: `Contrato ${c.numero}`, href: `/contratos/${c.id}` });
  const os = (o?: { id: string; numero: string } | null) => o && por({ tipo: "OS", id: o.id, rotulo: rotuloDaOs(o.numero), href: `/ordens/${o.id}` });
  contrato(f.contrato);
  for (const c of f.contas ?? []) contrato(c.contrato);
  for (const i of f.itens ?? []) os(i.ordemServico);
  for (const r of f.relatorios ?? []) os(r.ordemServico);
  for (const i of f.itens ?? []) if (i.orcamento) por({ tipo: "ORCAMENTO", id: i.orcamento.id, rotulo: `Orçamento ${i.orcamento.codigo}`, href: `/orcamentos/${i.orcamento.id}` });
  const ordem = { CONTRATO: 0, OS: 1, ORCAMENTO: 2 } as const;
  return [...vistos.values()].sort((a, b) => ordem[a.tipo] - ordem[b.tipo] || a.rotulo.localeCompare(b.rotulo, "pt-BR", { numeric: true }));
}

/** Destino do endereço antigo /financeiro/medicoes: sem filtro, a aba Faturas de Contas a receber; com filtro, a lista de faturas com o mesmo filtro. */
export function destinoMedicoesAntigo(sp: Record<string, string | string[] | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) for (const x of Array.isArray(v) ? v : [v]) if (x) q.append(k, x);
  const s = q.toString();
  return s ? `/financeiro/faturas?${s}` : "/financeiro/contas-receber?fatura=1";
}
