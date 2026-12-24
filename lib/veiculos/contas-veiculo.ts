/**
 * As contas a pagar do veículo (documentos e manutenções): os textos do aviso de categoria, na ficha, e da prévia de
 * inativar em lote. Regra pura: a tela e os testes.
 */
import { formatarMoeda } from "@/lib/utils";

/** A categoria padrão "Despesa de veículo" da empresa: null = configurada; `configura`: a pessoa pode abrir a configuração */
export type SemCategoriaPadrao = { configura: boolean } | null;

const NA_TELA = 5;
export const listaDeContas = (numeros: readonly string[]) =>
  numeros.slice(0, NA_TELA).join(", ") + (numeros.length > NA_TELA ? ` e mais ${numeros.length - NA_TELA}` : "");

/** O aviso da aba. `gera`: há valor que vira conta; `numeros`: as contas que já existem sem categoria */
export function textoSemCategoria(aba: "documentos" | "manutencoes", p: { falta: boolean; gera: boolean; numeros: readonly string[] }): { titulo: string; frase: string | null } | null {
  const frase = p.numeros.length ? `${p.numeros.length === 1 ? "Conta a pagar" : "Contas a pagar"} sem categoria: ${listaDeContas(p.numeros)}.` : null;
  if (p.falta && (p.gera || frase))
    return { titulo: "Categoria padrão de despesa de veículo não configurada.", frase: frase ?? (aba === "documentos" ? "A conta a pagar do documento fica sem categoria." : "Sem a categoria do fornecedor, a conta a pagar fica sem categoria.") };
  // Configurada depois: a padrão só vale para as contas novas
  return frase ? { titulo: frase, frase: "A categoria padrão vale só para contas novas. Informe a categoria em cada conta." } : null;
}

export interface ContasDoLote { veiculos: number; contas: number; /** Só para quem vê o Financeiro */ valor: number | null; placas: string[] }

/** "3 contas a pagar em aberto em 2 veículos: R$ 5.000,00." */
export function fraseContasDoLote(p: ContasDoLote): string {
  if (!p.contas) return "Nenhuma conta a pagar em aberto nos veículos selecionados.";
  const total = p.valor == null ? "" : `, total de ${formatarMoeda(p.valor)}`;
  return `${p.contas} ${p.contas === 1 ? "conta" : "contas"} a pagar em aberto em ${p.veiculos} ${p.veiculos === 1 ? "veículo" : "veículos"}${total}.`;
}
