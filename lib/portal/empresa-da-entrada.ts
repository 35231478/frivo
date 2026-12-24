import { getPortalBranding } from "@/lib/portal-server";
import { empresaLembrada } from "@/lib/portal/empresa-lembrada";

/**
 * Varredura 23/12: a marca das telas de ENTRADA do portal. Antes de entrar não se sabia a empresa, e aparecia a do Frivo.
 * O link do convite e o da nova senha dizem a empresa; nas outras, vale a lembrada neste aparelho. A tela mostra só o
 * nome e o logo, os mesmos da página pública do QR.
 */
export interface MarcaDaEntrada { nome: string; logo: string | null }

/** A empresa do link ou da sessão; sem ela, a lembrada no aparelho; sem nenhuma, null (a tela fica sem marca) */
export async function marcaDaEntrada(empresaId?: string | null): Promise<MarcaDaEntrada | null> {
  const id = empresaId ?? await empresaLembrada();
  if (!id) return null;
  const m = await getPortalBranding(id).catch(() => null);
  return m && (m.empresaNome || m.logo) ? { nome: m.empresaNome, logo: m.logo } : null;
}
