/**
 * FICHA DA OS, parte 3 — o que cada seção recolhida diz fechada, e o cartão Valores. Regra pura (sem React).
 *
 * Fechada, a seção mostra uma linha curta ("4 itens · R$ 1.180,00", "2 a separar", "Pago") e acende quando
 * tem uma pendência da central apontando para ela. O cartão Valores junta os números que o cabeçalho antigo
 * mostrava nos cartões "Valor (orçado · medido)" e "Pagamento", mais o que a OS avulsa já executou e faturou.
 * Quem não vê o financeiro não vê o cartão nem o R$ nas linhas.
 */
import { ROTULO_PAGAMENTO, type Pendencia, type SituacaoPagamento } from "@/lib/os/central";
import { textoPrazo } from "@/lib/os/prazos";
import { formatarMoeda } from "@/lib/utils";
import { destinoDaPendencia, type SecaoOs } from "@/lib/os/abas";

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export interface EntradaSecoes {
  /** Quem olha vê o financeiro (o R$ nas linhas) */
  verValores: boolean;
  itens: number;
  orcamentosVinculados: number;
  orcado: number;
  materiais: { total: number; aSeparar: number; aDevolver: number; consumoPendente: number };
  temEstoque: boolean;
  temFinanceiro: boolean;
  pagamento: SituacaoPagamento;
  medicoes: number;
  fotos: number;
  documentos: number;
  prazoOs: Parameters<typeof textoPrazo>[0];
  historico: number;
  falta: Pick<Pendencia, "chave" | "aba">[];
}

export interface ResumoDaSecao {
  texto: string;
  /** Uma pendência da central aponta para esta seção */
  alerta: boolean;
}

export function resumoDasSecoes(e: EntradaSecoes): Record<SecaoOs, ResumoDaSecao> {
  const comPendencia = new Set<SecaoOs>();
  for (const p of e.falta) {
    const d = destinoDaPendencia(p);
    if (d.tipo === "secao") comPendencia.add(d.secao);
  }
  const juntar = (partes: (string | false | null | undefined)[], vazio: string) => partes.filter(Boolean).join(" · ") || vazio;

  const comercial = juntar([
    e.itens > 0 && plural(e.itens, "item", "itens"),
    e.itens > 0 && e.verValores && formatarMoeda(e.orcado),
    e.orcamentosVinculados > 0 && plural(e.orcamentosVinculados, "orçamento", "orçamentos"),
  ], "Nenhum item");

  const m = e.materiais;
  const materiais = m.total === 0 ? "Nenhum material a separar" : juntar([
    e.temEstoque && m.aSeparar > 0 && `${m.aSeparar} a separar`,
    m.consumoPendente > 0 && `${m.consumoPendente} sem consumo informado`,
    e.temEstoque && m.aDevolver > 0 && `${m.aDevolver} a devolver`,
  ], plural(m.total, "material, nada pendente", "materiais, nada pendente"));

  const financeiro = !e.temFinanceiro
    ? (e.medicoes > 0 ? `Financeiro desligado · ${plural(e.medicoes, "medição", "medições")}` : "Financeiro desligado")
    : juntar([e.verValores && ROTULO_PAGAMENTO[e.pagamento], e.medicoes > 0 && plural(e.medicoes, "medição", "medições")], "Nada lançado");

  const relatorios = juntar([e.fotos > 0 && plural(e.fotos, "foto", "fotos"), e.documentos > 0 && plural(e.documentos, "documento", "documentos")], "Nenhuma foto nem documento");

  const prazos = e.prazoOs.situacao === "SEM_PRAZO" ? "Sem prazo" : `Prazo da OS: ${textoPrazo(e.prazoOs).toLowerCase()}`;

  const historico = juntar(["Com o técnico, entre as equipes", e.historico > 0 && plural(e.historico, "registro", "registros")], "");

  const r = (texto: string, s: SecaoOs): ResumoDaSecao => ({ texto, alerta: comPendencia.has(s) });
  return {
    comercial: r(comercial, "comercial"),
    materiais: r(materiais, "materiais"),
    financeiro: r(financeiro, "financeiro"),
    relatorios: r(relatorios, "relatorios"),
    prazos: r(prazos, "prazos"),
    historico: r(historico, "historico"),
  };
}

export interface EntradaValores {
  contrato: boolean;
  orcado: number;
  medido: number;
  pagamento: SituacaoPagamento;
  /** OS avulsa: total executado (itens marcados e adicionais "Cobrar") e o já faturado; null na de contrato */
  faturamento: { total: number; faturado: number } | null;
}

export interface LinhaDeValor {
  chave: "orcado" | "executado" | "faturado" | "medido" | "pagamento";
  rotulo: string;
  texto: string;
  /** Onde o clique leva */
  secao: SecaoOs;
}

/** As linhas do cartão Valores, na ordem em que a OS anda: orçado, executado, faturado (ou medido), pagamento */
export function linhasDosValores(e: EntradaValores): LinhaDeValor[] {
  const linhas: LinhaDeValor[] = [{ chave: "orcado", rotulo: "Orçado", texto: formatarMoeda(e.orcado), secao: "comercial" }];
  if (e.faturamento) {
    linhas.push({ chave: "executado", rotulo: "Executado", texto: formatarMoeda(e.faturamento.total), secao: "comercial" });
    linhas.push({ chave: "faturado", rotulo: "Faturado", texto: formatarMoeda(e.faturamento.faturado), secao: "financeiro" });
  } else {
    linhas.push({ chave: "medido", rotulo: e.contrato ? "Medido" : "Faturado", texto: formatarMoeda(e.medido), secao: "financeiro" });
  }
  linhas.push({ chave: "pagamento", rotulo: "Pagamento", texto: ROTULO_PAGAMENTO[e.pagamento], secao: "financeiro" });
  return linhas;
}
