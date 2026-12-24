/**
 * O formulário de cada tipo de equipamento numa OS da obra (teste de pressão e vácuo, start-up). Regra PURA.
 * Um valor de escolha é "f:<id>" (formulário da empresa) ou "b:<modelo>" (modelo da biblioteca, copiado ao usar).
 */
import type { EquipamentoId } from "@/lib/formularios/biblioteca/tipos";

export type FinalidadeFormulario = "TESTE" | "STARTUP";
export const SERVICO_DA_FINALIDADE = { TESTE: "teste", STARTUP: "instalacao" } as const;

const normal = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** O equipamento da biblioteca pelo nome do tipo da empresa; sem nome conhecido, o split */
export function familiaDoTipo(nome: string): EquipamentoId {
  const n = normal(nome);
  if (/\bvr[fv]\b/.test(n)) return "vrf";
  if (/cass?ette?|\bk7\b/.test(n)) return "cassete";
  if (/piso|teto/.test(n)) return "piso-teto";
  if (/splitao|self|rooftop|roof top|dutado/.test(n)) return "splitao";
  if (/chiller/.test(n)) return "chiller";
  if (/camara|frigori/.test(n)) return "camara-fria";
  return "split";
}

export interface OpcaoFormulario { valor: string; nome: string }
export interface FormulariosDaObra {
  tipos: { id: string; nome: string; /** O valor já escolhido */ sugestao: string }[];
  opcoes: OpcaoFormulario[];
}
