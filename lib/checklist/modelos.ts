/**
 * D10 — CHECKLIST POR TIPO DE OS: regras PURAS (servidor, escritório e testes).
 *
 * O checklist de um tipo de equipamento tem o modelo GERAL (os itens sem modelo, os de sempre) e, se a empresa quiser,
 * modelos extras (ex.: "Corretiva (curto)") que valem só para os tipos de OS escolhidos ("Vale para os tipos de OS…").
 *  - Ao abrir o equipamento, vale o modelo ATIVO do tipo da OS; não havendo, o geral. Quem não configura nada segue
 *    exatamente como antes (só existe o geral).
 *  - Um tipo de OS fica em no máximo UM modelo ativo por tipo de equipamento (senão, qual valeria?).
 *  - A OS em andamento não troca de checklist no meio: o modelo é CONGELADO quando a atividade começa (o servidor guarda;
 *    ver modelos-server.ts). Atividade que começou antes de um modelo existir fica no que valia: o geral.
 */
import { z } from "zod";

export interface ModeloChecklist { id: string; tiposOsIds: string[]; ativo: boolean; criadoEm?: Date }

export const NOME_GERAL = "Geral";
export const TEXTO_GERAL = "Vale para todos os tipos de OS sem modelo próprio";

/**
 * O modelo que vale para o tipo de OS (null = o geral). `ate`: só modelos criados até esse instante — a atividade que
 * já começou nunca pega um modelo que nasceu depois do início dela.
 */
export function modeloParaTipoOs(modelos: readonly ModeloChecklist[], tipoOsId: string | null | undefined, ate?: Date | null): string | null {
  if (!tipoOsId) return null;
  const m = modelos.find((x) => x.ativo && x.tiposOsIds.includes(tipoOsId) && (!ate || !x.criadoEm || x.criadoEm <= ate));
  return m?.id ?? null;
}

/** Os tipos de OS que já estão em OUTRO modelo ativo do mesmo tipo de equipamento (não pode repetir) */
export function tiposEmOutroModelo(modelos: readonly (ModeloChecklist & { nome?: string })[], tiposOsIds: readonly string[], ignorarId?: string): { tipoOsId: string; modelo: string }[] {
  const em: { tipoOsId: string; modelo: string }[] = [];
  for (const m of modelos) {
    if (!m.ativo || m.id === ignorarId) continue;
    for (const t of tiposOsIds) if (m.tiposOsIds.includes(t)) em.push({ tipoOsId: t, modelo: m.nome ?? m.id });
  }
  return em;
}

export const modeloSchema = z.object({
  nome: z.string().trim().min(2, "Dê um nome ao modelo (ex.: Corretiva curto).").max(60, "Nome do modelo: até 60 caracteres."),
  tiposOsIds: z.array(z.string().min(1)).min(1, "Escolha para quais tipos de OS o modelo vale.").max(100),
});
export type ModeloEntrada = z.infer<typeof modeloSchema>;

/** "Vale para: Corretiva, Emergencial" (os tipos de OS na ordem do cadastro; os que sumiram ficam de fora) */
export function textoValePara(tiposOsIds: readonly string[], tiposOs: readonly { id: string; nome: string }[]): string {
  const nomes = tiposOs.filter((t) => tiposOsIds.includes(t.id)).map((t) => t.nome);
  return nomes.length ? `Vale para: ${nomes.join(", ")}` : "Vale para: nenhum tipo de OS";
}
