import { z } from "zod";

/**
 * As escolhas do Painel financeiro que acompanham a CONTA da pessoa (não o navegador), como no Conta Azul: os valores
 * ocultos e o lado que ela quer ver. Guardado em PreferenciaUsuario na chave "painel". O navegador manda só o que
 * mudou; o servidor junta com o que já estava guardado.
 */
export const CHAVE_PREFERENCIA_PAINEL = "painel";

export const LADOS_PAINEL = ["ambos", "receber", "pagar"] as const;
export type LadoPainel = (typeof LADOS_PAINEL)[number];
export const ROTULO_LADO: Record<LadoPainel, string> = { ambos: "A receber e a pagar", receber: "A receber", pagar: "A pagar" };

export const preferenciaPainelSchema = z.object({
  ocultarValores: z.boolean().optional(),
  lado: z.enum(LADOS_PAINEL).optional(),
}).strict();
export type PreferenciaPainel = z.infer<typeof preferenciaPainelSchema>;

/** O que veio do banco, sem confiar: um valor torto vira "sem escolha" */
export function lerPreferenciaPainel(valor: unknown): PreferenciaPainel {
  const r = preferenciaPainelSchema.safeParse(valor);
  return r.success ? r.data : {};
}

/** O lado mostrado: sem acesso ao receber só existe o pagar, e a escolha guardada não esconde o que resta */
export const ladoVisivel = (escolha: LadoPainel | undefined, temReceber: boolean): LadoPainel => (temReceber ? escolha ?? "ambos" : "ambos");

/** Guarda a escolha na conta; sem rede, ela vale só até sair da tela */
export function guardarPreferenciaPainel(mudanca: PreferenciaPainel) {
  return fetch(`/api/preferencias/${CHAVE_PREFERENCIA_PAINEL}`, {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(mudanca), keepalive: true,
  }).then((r) => r.ok, () => false);
}
