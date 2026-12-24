import { cache } from "react";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { prisma } from "@/lib/prisma";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { getPortalSession, type PortalSession } from "@/lib/auth-portal";
import { headers } from "next/headers";
import { CABECALHO_CAMINHO } from "@/lib/acesso/sem-sessao-pagina";
import { loginComDestino, ROTA_TROCA_PORTAL } from "@/lib/portal/senha-provisoria";
import { acento, neutro } from "@/lib/ui/tokens";
import { escopoDoLocal, locaisDoContato } from "@/lib/portal/escopo-local";
import { modulosDoPortal } from "@/lib/portal/modulos-server";

/** A página do portal desligado pela empresa (Loja de Módulos) */
export const ROTA_PORTAL_INDISPONIVEL = "/portal/indisponivel";

/**
 * Garante uma sessão de portal; sem sessão, o login (que volta ao endereço pedido depois de entrar); com a troca de senha pendente, a tela de troca; com o portal
 * desligado pela empresa, a página do portal indisponível (caçada P4-3: cada página confere, não só o layout).
 */
export async function requirePortalSession(): Promise<PortalSession> {
  const sessao = await getPortalSession({ comTroca: true });
  if (!sessao?.user) redirect(loginComDestino(await caminhoPedido()));
  if (sessao.user.trocarSenha) redirect(ROTA_TROCA_PORTAL);
  if (!(await modulosDoPortal(sessao.user.empresaId)).portal) redirect(ROTA_PORTAL_INDISPONIVEL);
  return sessao;
}

/** O endereço que o middleware gravou nesta requisição (fora de uma requisição, como num teste: nenhum) */
async function caminhoPedido(): Promise<string | null> {
  try { return (await headers()).get(CABECALHO_CAMINHO); } catch { return null; }
}

/** Bloqueia acesso a uma página quando a permissão não foi concedida. */
export function exigePermissao(sessao: PortalSession, chave: string): boolean {
  return !!sessao.user.permissoes?.[chave];
}

/**
 * F5: o cliente só vê COBRANÇAS reais (faturadas). PREVISTO é previsão interna do
 * contrato — mostrá-la virava "12 boletos vencidos" no portal.
 */
export const STATUS_CONTA_PORTAL = ["A_RECEBER", "ATRASADO"] as const;

/** Chamados e agenda do portal: exigem `verOS` (ou `abrirChamados`, para acompanhar o que o próprio contato abre). */
export function podeVerChamados(sessao: PortalSession): boolean {
  return exigePermissao(sessao, "verOS") || exigePermissao(sessao, "abrirChamados");
}

/** O escopo das OS de um contato: quem abriu (PC-03) e os locais (#607) */
export type EscopoDasOs = { contatoOrigemId?: string } & ReturnType<typeof escopoDoLocal>;

/**
 * PC-03: quais OS do cliente o contato acompanha. Com `verOS`, todas; só com `abrirChamados`, as que ele mesmo abriu
 * (o chamado guarda quem abriu em `contatoOrigemId`). Vale na lista, no detalhe, no Início e no equipamento.
 * Acessos por local (#607): o Usuário de local, além disso, só as OS dos locais dele (`escopoDoLocal`). `papel` e
 * `locais` são obrigatórios aqui de propósito: quem monta o contato à mão não esquece o local.
 */
export function escopoDasOs(user: { id: string; permissoes?: Record<string, boolean> | null } & Required<Pick<PortalSession["user"], "papel" | "locais">> | PortalSession["user"]): EscopoDasOs {
  return { ...(user.permissoes?.verOS ? {} : { contatoOrigemId: user.id }), ...escopoDoLocal(user) };
}

/** Os locais do cliente que o contato vê (para os seletores e os filtros de local das telas) */
export async function locaisDoPortal(user: PortalSession["user"], op: { soAtivos?: boolean } = {}): Promise<{ id: string; nome: string }[]> {
  const locais = locaisDoContato(user);
  return prisma.unidade.findMany({
    where: { empresaId: user.empresaId, clienteId: user.clienteId, ...(op.soAtivos ? { ativo: true } : {}), ...(locais ? { id: { in: locais } } : {}) },
    select: { id: true, nome: true }, orderBy: { nome: "asc" },
  });
}

/** Uma leitura por requisição: o layout e a página pedem a mesma marca (`cache`) */
export const getPortalBranding = cache(async (empresaId: string) => {
  const [empresa, config] = await Promise.all([
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true, nomeFantasia: true, logo: true } }),
    prisma.configuracao.findUnique({ where: { empresaId }, select: { portalCorPrimaria: true, portalLogo: true, portalBoasVindas: true } }),
  ]);
  return {
    // Sem nome cadastrado, vazio: o cliente nunca vê o nome do produto no lugar do da empresa
    empresaNome: empresa ? nomeExibido(empresa) : "",
    logo: config?.portalLogo || empresa?.logo || null,
    // Sem cor configurada, o petróleo do Frivo (o filete do topo do portal e do QR)
    cor: config?.portalCorPrimaria || acento.DEFAULT,
    boasVindas: config?.portalBoasVindas || null,
  };
});

/** Gera um QR Code como data URL (PNG) para um texto/URL. */
export async function gerarQrDataUrl(texto: string): Promise<string> {
  try {
    return await QRCode.toDataURL(texto, { width: 220, margin: 1, color: { dark: neutro.texto, light: "#FFFFFF" } });
  } catch {
    return "";
  }
}
