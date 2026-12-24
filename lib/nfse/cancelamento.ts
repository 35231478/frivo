/**
 * CANCELAR NFS-e AUTORIZADA (como no Conta Azul), pelo PlugNotas. Puro: a tela, o servidor e os testes usam as mesmas
 * regras.
 *
 *  - Motivo obrigatório: o código (1 erro na emissão, 2 serviço não prestado, 9 outros: os do Padrão Nacional; 1 e 2
 *    também são os do ABRASF) e o texto escrito por quem pede (15 a 255 caracteres).
 *  - Regra da cidade, do emissor (GET /nfse/cidades/{ibge}): `cancelamento` false = a prefeitura não cancela pelo
 *    emissor; `substituicao` true = ela aceita nota substituta (a nova cancela a antiga quando é autorizada).
 *  - Prazo: o emissor não informa. A empresa diz em Dados fiscais › Cancelamento (DIAS depois da autorização ou até o
 *    dia N do MES_SEGUINTE). Fora do prazo, ou na cidade sem cancelamento pelo emissor, a tela explica e aponta a
 *    prefeitura; feito lá, registra-se no Frivo ("Já cancelei na prefeitura").
 *  - "Cancelamento em análise": pedido sem resposta da prefeitura depois de ESPERA_EM_ANALISE_MS.
 *  - A pergunta do Conta Azul: "Só a nota" ou "A nota e a venda". A venda (a fatura e as contas dela) só cai depois que a
 *    prefeitura confirma; paga, conciliada ou com boleto ativo, não cai por aqui (lib/nfse/venda-da-nfse-server).
 *  - Só a nota: a pessoa pode marcar para tirar o nº da nota da fatura. Sem marcar, só a nota muda (os serviços dela
 *    ficam livres para uma nota nova).
 */
import { inicioDiaBR, partesBR } from "@/lib/fuso";

export const MOTIVOS_CANCELAMENTO = [
  { codigo: "1", rotulo: "Erro na emissão" },
  { codigo: "2", rotulo: "Serviço não prestado" },
  { codigo: "9", rotulo: "Outros" },
] as const;
export type CodigoCancelamento = (typeof MOTIVOS_CANCELAMENTO)[number]["codigo"];
export const ehCodigoCancelamento = (c: unknown): c is CodigoCancelamento => MOTIVOS_CANCELAMENTO.some((m) => m.codigo === c);
export const rotuloMotivo = (c: string | null | undefined) => MOTIVOS_CANCELAMENTO.find((m) => m.codigo === c)?.rotulo ?? "Outros";

export const MOTIVO_MIN = 15;
export const MOTIVO_MAX = 255;
/** O texto como vai ao emissor: uma linha, sem espaços repetidos */
export const textoMotivo = (t: unknown) => String(t ?? "").replace(/\s+/g, " ").trim();

export function validarMotivo(codigo: unknown, motivo: unknown): { ok: true; codigo: CodigoCancelamento; motivo: string } | { ok: false; erro: string } {
  if (!ehCodigoCancelamento(codigo)) return { ok: false, erro: "Escolha o motivo do cancelamento." };
  const texto = textoMotivo(motivo);
  if (texto.length < MOTIVO_MIN) return { ok: false, erro: `Descreva o motivo com pelo menos ${MOTIVO_MIN} caracteres.` };
  if (texto.length > MOTIVO_MAX) return { ok: false, erro: `Motivo: até ${MOTIVO_MAX} caracteres.` };
  return { ok: true, codigo, motivo: texto };
}

/* ───────── Prazo da prefeitura ───────── */
export const TIPOS_PRAZO = ["DIAS", "MES_SEGUINTE"] as const;
export type TipoPrazo = (typeof TIPOS_PRAZO)[number];
export interface RegraPrazo { tipo: TipoPrazo | null; valor: number | null }
export const PRAZO_DIAS_MAX = 365;

export function validarRegraPrazo(tipo: unknown, valor: unknown): { ok: true; regra: RegraPrazo } | { ok: false; erro: string } {
  if (tipo == null || tipo === "") return { ok: true, regra: { tipo: null, valor: null } };
  if (!(TIPOS_PRAZO as readonly unknown[]).includes(tipo)) return { ok: false, erro: "Escolha como a prefeitura conta o prazo." };
  const n = Number(valor);
  if (!Number.isInteger(n)) return { ok: false, erro: "Informe o prazo em número inteiro." };
  if (tipo === "DIAS" && (n < 0 || n > PRAZO_DIAS_MAX)) return { ok: false, erro: `Prazo em dias: de 0 a ${PRAZO_DIAS_MAX}.` };
  if (tipo === "MES_SEGUINTE" && (n < 1 || n > 31)) return { ok: false, erro: "Dia do mês seguinte: de 1 a 31." };
  return { ok: true, regra: { tipo: tipo as TipoPrazo, valor: n } };
}

/** Texto curto da regra (Dados fiscais e o quadro do cancelamento) */
export function textoRegraPrazo(r: RegraPrazo): string {
  if (r.tipo === "DIAS") return r.valor === 0 ? "No mesmo dia da emissão." : `Até ${r.valor} ${r.valor === 1 ? "dia" : "dias"} depois da emissão.`;
  if (r.tipo === "MES_SEGUINTE") return `Até o dia ${r.valor} do mês seguinte ao da emissão.`;
  return "Não informado: a prefeitura decide ao receber o pedido.";
}

/**
 * O último instante do prazo (23:59:59 de Brasília do último dia). null = sem regra informada. "Até o dia 31 do mês
 * seguinte" num mês de 30 dias = o último dia dele.
 */
export function fimDoPrazo(autorizadaEm: Date, r: RegraPrazo): Date | null {
  if (r.tipo == null || r.valor == null) return null;
  const { ano, mes, dia } = partesBR(autorizadaEm);
  if (r.tipo === "DIAS") return new Date(inicioDiaBR(ano, mes, dia + r.valor + 1).getTime() - 1000);
  const ultimoDia = new Date(Date.UTC(ano, mes + 2, 0)).getUTCDate();
  return new Date(inicioDiaBR(ano, mes + 1, Math.min(r.valor, ultimoDia) + 1).getTime() - 1000);
}

/* ───────── Regra da cidade (do emissor) ───────── */
export interface CidadeCancelamento {
  nome?: string; uf?: string;
  cancelamento?: boolean; substituicao?: boolean;
  padraoNacional?: { producao?: boolean; homologacao?: boolean; cancelamento?: boolean } | null;
}

/* ───────── O que dá para fazer com a nota ───────── */
export type ViaCancelamento = "EMISSOR" | "PREFEITURA";
export interface NotaParaCancelar {
  status: string;
  autorizadaEm: Date | null;
  cancelamentoStatus: string | null;
  medicaoId: string | null;
  plugnotasId: string | null;
}
export interface SituacaoCancelamento {
  /** A nota está autorizada e sem pedido em andamento */
  pode: boolean;
  /** EMISSOR = pede pelo Frivo; PREFEITURA = só no portal da prefeitura (fora do prazo ou cidade sem cancelamento) */
  via: ViaCancelamento;
  /** A cidade aceita nota substituta (e a nota tem fatura para emitir a nova) */
  substituir: boolean;
  prazoAte: Date | null;
  foraDoPrazo: boolean;
  /** Por que não pode, ou por que é pela prefeitura (uma frase) */
  motivo: string | null;
  regra: string;
  cidade: string | null;
}

const dataBr = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

export function situacaoDoCancelamento(
  n: NotaParaCancelar, cidade: CidadeCancelamento | null, regra: RegraPrazo, o: { padraoNacional?: boolean; agora?: Date } = {},
): SituacaoCancelamento {
  const agora = o.agora ?? new Date();
  const nomeCidade = cidade?.nome ? `${cidade.nome}${cidade.uf ? `/${cidade.uf}` : ""}` : null;
  const base = { regra: textoRegraPrazo(regra), cidade: nomeCidade };
  const prazoAte = n.autorizadaEm ? fimDoPrazo(n.autorizadaEm, regra) : null;
  const foraDoPrazo = !!prazoAte && agora.getTime() > prazoAte.getTime();
  const nao = (motivo: string): SituacaoCancelamento => ({ pode: false, via: "EMISSOR", substituir: false, prazoAte, foraDoPrazo, motivo, ...base });

  if (n.status === "CANCELADO") return nao("A nota já está cancelada.");
  if (n.status !== "CONCLUIDO") return nao("Só a nota autorizada pela prefeitura pode ser cancelada.");
  if (n.cancelamentoStatus === "PENDENTE" || n.cancelamentoStatus === "EM_ANALISE") return nao("O cancelamento já foi pedido. Aguarde a prefeitura.");
  if (n.cancelamentoStatus === "SUBSTITUINDO") return nao("A nota está sendo substituída. Emita a nota nova na fatura ou desista da substituição.");

  if (!n.plugnotasId) {
    return {
      pode: true, via: "PREFEITURA", substituir: false, prazoAte, foraDoPrazo, ...base,
      motivo: "A nota não saiu pelo emissor do Frivo: o cancelamento é feito no portal de NFS-e da prefeitura.",
    };
  }
  const semEmissor = o.padraoNacional ? cidade?.padraoNacional?.cancelamento === false : cidade?.cancelamento === false;
  if (semEmissor) {
    return {
      pode: true, via: "PREFEITURA", substituir: false, prazoAte, foraDoPrazo, ...base,
      motivo: `${nomeCidade ? `A prefeitura de ${nomeCidade}` : "Esta prefeitura"} não permite cancelar pelo emissor: o cancelamento é feito no portal de NFS-e dela.`,
    };
  }
  if (foraDoPrazo) {
    return {
      pode: true, via: "PREFEITURA", substituir: false, prazoAte, foraDoPrazo, ...base,
      motivo: `O prazo da prefeitura para cancelar terminou em ${dataBr(prazoAte!)}. Agora o cancelamento é pedido no portal de NFS-e dela (em geral, com análise do fiscal).`,
    };
  }
  return { pode: true, via: "EMISSOR", substituir: cidade?.substituicao === true && !!n.medicaoId, prazoAte, foraDoPrazo, motivo: null, ...base };
}

/* ───────── Situação do pedido (lista e gaveta) ───────── */
export const STATUS_CANCELAMENTO = ["PENDENTE", "EM_ANALISE", "REJEITADO", "CONCLUIDO", "SUBSTITUINDO"] as const;
export type StatusCancelamento = (typeof STATUS_CANCELAMENTO)[number];
export const ROTULO_CANCELAMENTO: Record<StatusCancelamento, string> = {
  PENDENTE: "Cancelamento pedido",
  EM_ANALISE: "Cancelamento em análise",
  REJEITADO: "Cancelamento recusado",
  CONCLUIDO: "Cancelada",
  SUBSTITUINDO: "Substituição em andamento",
};
/** O que aparece abaixo da situação da nota autorizada (a cancelada já mostra "Cancelada") */
export function rotuloDoPedido(status: string, cancelamentoStatus: string | null): string | null {
  if (status !== "CONCLUIDO" || !cancelamentoStatus || cancelamentoStatus === "CONCLUIDO") return null;
  return ROTULO_CANCELAMENTO[cancelamentoStatus as StatusCancelamento] ?? null;
}
export const pedidoEmAndamento = (s: string | null | undefined) => s === "PENDENTE" || s === "EM_ANALISE";

/** Sem resposta da prefeitura depois disto: "Cancelamento em análise" (a consulta continua sozinha) */
export const ESPERA_EM_ANALISE_MS = 10 * 60_000;
/** Intervalo mínimo entre duas consultas do mesmo pedido */
export const INTERVALO_CONSULTA_CANCELAMENTO_MS = 60_000;

/* ───────── Efeitos ───────── */
export const EFEITOS_CANCELAMENTO = ["FATURA", "CONTA_RECEBER"] as const;
export type EfeitoCancelamento = (typeof EFEITOS_CANCELAMENTO)[number];
export const lerEfeitos = (v: unknown): EfeitoCancelamento[] =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is EfeitoCancelamento => (EFEITOS_CANCELAMENTO as readonly unknown[]).includes(x)))] : [];

/** "A nota e a venda": gravado na nota no lugar dos efeitos. Só o servidor grava, depois de conferir a venda e o perfil */
export const EFEITO_VENDA = "VENDA";
/** Os orçamentos que saem com a venda, um por item: "ORC:<id>" */
export const PREFIXO_ORCAMENTO = "ORC:";
/** O evento da nota que diz o que houve com a venda: CANCELADA | MANTIDA (com o motivo) */
export const EVENTO_VENDA = "VENDA";
export interface VendaParaCancelar {
  /** O que é cancelado com a nota */
  itens: string[];
  /** O que continua, para faturar de novo: a OS, o contrato, o orçamento com OS */
  ficam: string[];
  bloqueio: string | null;
}

export interface ContextoEfeitos {
  medicao: { numero: string; rotulo: string } | null;
  contaReceber: { numero: string; status: string; valorRecebido: number; boletoStatus: string | null } | null;
}
export interface OpcaoEfeito { id: EfeitoCancelamento; rotulo: string; texto: string; disponivel: boolean; motivo: string | null }

const CR_FECHADA = ["RECEBIDO", "CANCELADO", "PARCELADO", "PERDA", "RENEGOCIADO"];
const BOLETO_ATIVO = ["PENDENTE", "EMITIDO", "VENCIDO"];

/** Por que a conta a receber não pode ser cancelada junto (null = pode) */
export function bloqueioDaConta(c: ContextoEfeitos["contaReceber"]): string | null {
  if (!c) return "A nota não tem conta a receber.";
  if (c.status === "CANCELADO") return "A conta a receber já está cancelada.";
  if (c.valorRecebido > 0 || CR_FECHADA.includes(c.status)) return "A conta a receber já foi recebida (ou fechada): devolva ou renegocie pela própria conta.";
  if (c.boletoStatus && BOLETO_ATIVO.includes(c.boletoStatus)) return "A conta tem boleto ativo: cancele o boleto na conta a receber antes.";
  return null;
}

export function opcoesDeEfeito(ctx: ContextoEfeitos): OpcaoEfeito[] {
  const bloqueioConta = bloqueioDaConta(ctx.contaReceber);
  return [
    {
      id: "FATURA", rotulo: ctx.medicao ? `Tirar o número da nota da ${ctx.medicao.rotulo.replace(/^\S/, (l) => l.toLowerCase())}` : "Tirar o número da nota da fatura",
      texto: "A fatura volta a esperar a nota, para emitir outra.",
      disponivel: !!ctx.medicao, motivo: ctx.medicao ? null : "A nota não tem fatura.",
    },
    {
      id: "CONTA_RECEBER", rotulo: ctx.contaReceber ? `Cancelar a conta a receber ${ctx.contaReceber.numero}` : "Cancelar a conta a receber",
      texto: "Para quando o serviço não será cobrado.",
      disponivel: !bloqueioConta, motivo: bloqueioConta,
    },
  ];
}

/* ───────── Textos (fora do JSX) ───────── */
export const MSG_CANCELAR = {
  titulo: "Cancelar nota fiscal",
  menu: "Cancelar nota",
  ver: "Ver cancelamento",
  motivo: "Motivo do cancelamento",
  descricao: "Descreva o motivo",
  regra: "Regra da prefeitura",
  oQueCancelar: "O que cancelar",
  soNota: "Só a nota",
  notaEVenda: "A nota e a venda",
  mudarValor: "A nota nova sai com o valor da fatura. Para mudar o valor, cancele a nota e a venda, corrija a cobrança e fature de novo.",
  vendaDepois: "A venda só é cancelada depois que a prefeitura confirmar.",
  vendaFica: "Continua, para faturar de novo:",
  notaEVendaCanceladas: "Nota e venda canceladas.",
  vendaMantida: "A nota foi cancelada, mas a venda não.",
  efeitos: "Quando a prefeitura cancelar",
  semEfeitos: "Só a nota muda. Os serviços ficam livres para uma nota nova.",
  confirmarTitulo: "Confirmar o cancelamento",
  pedir: "Pedir o cancelamento",
  substituir: "Substituir por uma nota nova",
  cancelar: "Cancelar a nota",
  textoSubstituir: "A prefeitura aceita nota substituta: emita a nova na fatura; quando ela for autorizada, esta é cancelada. A conta a receber continua.",
  prefeituraTitulo: "Cancelamento pela prefeitura",
  jaCancelei: "Já cancelei na prefeitura",
  protocoloPrefeitura: "Protocolo da prefeitura (opcional)",
  registrar: "Registrar o cancelamento",
  pedido: "Cancelamento pedido. A prefeitura responde em instantes ou em alguns minutos.",
  cancelada: "Nota cancelada.",
  recusado: "A prefeitura recusou o cancelamento.",
  emAnalise: "A prefeitura ainda não respondeu: o cancelamento está em análise. O Frivo consulta sozinho.",
  registrado: "Cancelamento registrado.",
  substituindo: "Emita a nota nova na fatura. Ela substitui esta quando for autorizada.",
  desistir: "Desistir da substituição",
  desistiu: "Substituição desfeita: a nota segue autorizada.",
  semPermissao: "Sem permissão para cancelar NFS-e (Financeiro › Cancelar NFS-e). Fale com o administrador.",
  historicoPedido: "Cancelamento pedido",
  historicoConcluido: "Cancelamento homologado pela prefeitura",
  historicoRecusado: "Cancelamento recusado",
  historicoAnalise: "A prefeitura ainda não respondeu: cancelamento em análise",
  historicoPrefeitura: "Cancelada no portal da prefeitura (registrado no Frivo)",
} as const;
