/**
 * Loja de Módulos — o portal do cliente e os módulos da empresa. O portal tem a sessão DELE (lib/auth-portal), então
 * `exigirModuloNaPagina` e `useModulos` (do painel) não servem aqui: a empresa vem da sessão do contato, que a leu do
 * próprio cadastro do cliente. Uma leitura só (o cache de `modulosDesligados`) responde tudo que o portal pergunta.
 *
 *  - "portal" desligado: o portal inteiro mostra a mensagem (layout) e as APIs dele respondem 403 com o módulo;
 *  - os outros desligados: a seção daquele módulo some (Faturas, Equipamentos, PMOC, Contratos, etiqueta QR,
 *    orçamentos no pedido de compra). Desligar não apaga: religando, tudo volta.
 */
import { mapaDeModulos } from "@/lib/modulos/servidor";
import { exigirModuloNaApi } from "@/lib/permissoes-server";

export const MODULOS_NO_PORTAL = ["portal", "financeiro", "contratos", "pmoc", "equipamentos", "qrcodes", "orcamentos"] as const;
export type ModulosDoPortal = Record<(typeof MODULOS_NO_PORTAL)[number], boolean>;

export async function modulosDoPortal(empresaId: string): Promise<ModulosDoPortal> {
  return (await mapaDeModulos(empresaId, [...MODULOS_NO_PORTAL])) as ModulosDoPortal;
}

/**
 * A guarda das rotas de /api/portal: 403 com o módulo quando o portal (ou o módulo da seção, em `outros`) está
 * desligado na empresa do contato. null = pode seguir.
 */
export async function exigirPortalNaApi(empresaId: string, ...outros: string[]): Promise<Response | null> {
  for (const modulo of ["portal", ...outros]) {
    const barra = await exigirModuloNaApi(empresaId, modulo);
    if (barra) return barra;
  }
  return null;
}

/** As permissões do contato que dependem de um módulo da empresa (as outras são do núcleo: chamados, OS, documentos) */
const PERMISSAO_DO_MODULO: Record<string, keyof ModulosDoPortal> = {
  verFinanceiro: "financeiro", verBoletos: "financeiro", aprovarMedicoes: "financeiro", verEquipamentos: "equipamentos",
};

/**
 * As permissões EFETIVAS do contato: a que depende de um módulo desligado vira false. A tela segue a lógica que já tem
 * (só olha a permissão) e a seção do módulo desligado some sozinha — sem mexer no que o escritório concedeu.
 */
export function permissoesComModulos(permissoes: Record<string, boolean> | null | undefined, modulos: ModulosDoPortal): Record<string, boolean> {
  const p = { ...(permissoes ?? {}) };
  for (const [chave, modulo] of Object.entries(PERMISSAO_DO_MODULO)) if (p[chave] && !modulos[modulo]) p[chave] = false;
  return p;
}
