/**
 * Aplicar as LISTAS PRONTAS em todos os tipos de equipamento de uma vez (24/12): regras puras, as mesmas na prévia da
 * tela e no servidor que grava.
 *  - Cada tipo de OS recebe no máximo uma lista (ou nenhuma: segue no checklist de hoje). O nome do tipo de OS só
 *    SUGERE a lista; vale o que o escritório deixar escolhido na prévia.
 *  - O que a empresa já montou não muda: o tipo de OS que já está num modelo do tipo de equipamento (ativo ou inativo)
 *    fica como está, e nenhum modelo, item ou checklist geral é alterado.
 */
import { z } from "zod";
import { NOME_SERVICO_PRONTO, SERVICOS_PRONTOS, type ServicoPronto } from "@/lib/checklist/prontos";

export interface TipoOsDaPrevia { id: string; nome: string; modeloRelatorio?: string | null }
export interface TipoEquipamentoDaPrevia { id: string; nome: string; modelos: { nome: string; tiposOsIds: string[]; ativo: boolean }[] }
/** Tipo de OS → a lista pronta escolhida (ausente = segue no checklist de hoje) */
export type EscolhasProntas = Record<string, ServicoPronto>;

export const aplicarProntosSchema = z.object({
  escolhas: z.record(z.string().min(1), z.enum(SERVICOS_PRONTOS)).refine((e) => Object.keys(e).length > 0, "Escolha a lista de pelo menos um tipo de OS."),
  tiposEquipamentoIds: z.array(z.string().min(1)).min(1, "Marque pelo menos um tipo de equipamento.").max(500),
});

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const POR_NOME: readonly [RegExp, ServicoPronto][] = [
  [/\bdesinstala/, "DESINSTALACAO"], [/\binstalacao\b/, "INSTALACAO"], [/\b(corretiva|conserto|reparo|emergencia)/, "CORRETIVA"],
  [/\blimpeza quimica\b/, "LIMPEZA_QUIMICA"], [/\bvistoria/, "VISTORIA"],
];

/** A lista sugerida para o tipo de OS: pelo modelo do relatório, quando ele diz o serviço; senão, pelo nome */
export function listaSugerida(t: TipoOsDaPrevia): ServicoPronto | null {
  const doRelatorio = SERVICOS_PRONTOS.find((s) => s === t.modeloRelatorio);
  return doRelatorio ?? POR_NOME.find(([re]) => re.test(semAcento(t.nome)))?.[1] ?? null;
}

export interface PlanoDoTipo {
  tipoEquipamentoId: string; nome: string;
  novos: { servico: ServicoPronto; nome: string; tiposOsIds: string[] }[];
  /** Os modelos da empresa que já cuidam de um tipo de OS escolhido: ficam como estão */
  mantidos: { nome: string; ativo: boolean }[];
}

/** O que cada tipo de equipamento recebe e o que fica como está */
export function planejarProntos(tipos: readonly TipoEquipamentoDaPrevia[], escolhas: EscolhasProntas): PlanoDoTipo[] {
  const pedidos = Object.entries(escolhas);
  return tipos.map((t) => {
    const ocupados = new Set(t.modelos.flatMap((m) => m.tiposOsIds));
    return {
      tipoEquipamentoId: t.id, nome: t.nome,
      novos: SERVICOS_PRONTOS.flatMap((servico) => {
        const tiposOsIds = pedidos.filter(([id, s]) => s === servico && !ocupados.has(id)).map(([id]) => id);
        return tiposOsIds.length ? [{ servico, nome: NOME_SERVICO_PRONTO[servico], tiposOsIds }] : [];
      }),
      mantidos: t.modelos.filter((m) => m.tiposOsIds.some((id) => id in escolhas)).map(({ nome, ativo }) => ({ nome, ativo })),
    };
  });
}

export const totalDeModelos = (plano: readonly PlanoDoTipo[]) => plano.reduce((n, p) => n + p.novos.length, 0);
export const modelosNovos = (n: number) => (n === 1 ? "1 modelo" : `${n} modelos`);
