import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { getPortalBranding } from "@/lib/portal-server";

/**
 * A empresa de um link público que não abre mais (vencido ou cancelado): nome, logo e contato, para a pessoa saber de
 * quem é o link e com quem falar. É o que a prévia do mesmo link já mostra no WhatsApp; nada do documento nem do
 * cliente. Só vale para token que existe: o link inexistente segue sem empresa (components/public/link-indisponivel).
 */
export interface EmpresaDoLink { nome: string; logo: string | null; telefone: string | null; email: string | null }

export const empresaDoLink = cache(async (empresaId: string | null | undefined): Promise<EmpresaDoLink | null> => {
  if (!empresaId) return null;
  const [marca, e] = await Promise.all([
    getPortalBranding(empresaId),
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { telefone: true, email: true } }),
  ]);
  if (!e || !marca.empresaNome) return null;
  return { nome: marca.empresaNome, logo: marca.logo, telefone: e.telefone?.trim() || null, email: e.email?.trim() || null };
});

const so = { empresaId: true } as const;
const POR_TOKEN = {
  relatorio: (t: string) => prisma.relatorioOs.findUnique({ where: { tokenPublico: t }, select: so }),
  aceite: (t: string) => prisma.osAceite.findUnique({ where: { token: t }, select: so }),
  medicaoObra: (t: string) => prisma.projetoMedicao.findUnique({ where: { tokenPublico: t }, select: so }),
  aditivo: (t: string) => prisma.projetoAditivo.findUnique({ where: { tokenPublico: t }, select: so }),
  termo: (t: string) => prisma.projetoTermoEntrega.findUnique({ where: { token: t }, select: so }),
  relatorioObra: (t: string) => prisma.projeto.findFirst({ where: { relatorioToken: t }, select: so }),
  cotacao: (t: string) => prisma.cotacaoCompra.findUnique({ where: { tokenPublico: t }, select: so }),
} as const;

/** A empresa do documento pelo token do próprio link */
export async function empresaDoToken(tipo: keyof typeof POR_TOKEN, token: string): Promise<EmpresaDoLink | null> {
  return empresaDoLink((await POR_TOKEN[tipo](token))?.empresaId);
}
