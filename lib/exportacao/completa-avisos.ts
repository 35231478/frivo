/**
 * LGPD: quem fica sabendo da exportação completa.
 *  - o HISTÓRICO da empresa (empresa_eventos, tipo TRILHA_EXPORTACAO): o pedido e cada download, com quem e quando. A 1ª
 *    linha é a ação; as outras, os detalhes. Nenhum dado pessoal além do nome de quem fez;
 *  - os OUTROS administradores ativos: no sino (sempre) e por e-mail (se a empresa configurou o envio).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { baseUrl, enviarEmailInterno } from "@/lib/email";
import { montarEmailHtml } from "@/lib/email-templates";
import { empresaDoEmail, SELECT_EMPRESA_EMAIL } from "@/lib/email-empresa";
import { instante } from "@/lib/exportacao/arquivos";
import { PARTE_COMPLETA, VALIDADE_COMPLETA_HORAS } from "@/lib/exportacao/segundo-plano-regras";

export async function historicoDaCompleta(
  tx: Prisma.TransactionClient, o: { empresaId: string; usuarioId: string; acao: string; mudancas?: string[] },
): Promise<void> {
  await tx.empresaEvento.create({ data: { empresaId: o.empresaId, usuarioId: o.usuarioId, tipo: "TRILHA_EXPORTACAO", detalhe: [o.acao, ...(o.mudancas ?? [])].join("\n") } });
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

/** O e-mail aos outros administradores. Depois do pedido gravado; nunca lança: o sino avisa de qualquer jeito */
export async function avisarAdministradores(exportacaoId: string, empresaId: string): Promise<number> {
  try {
    const [e, empresa] = await Promise.all([
      prisma.exportacaoDados.findFirst({ where: { id: exportacaoId, empresaId, parte: PARTE_COMPLETA }, select: { usuarioId: true, usuarioNome: true, criadoEm: true } }),
      prisma.empresa.findUnique({ where: { id: empresaId }, select: SELECT_EMPRESA_EMAIL }),
    ]);
    if (!e || !empresa) return 0;
    const outros = await prisma.usuario.findMany({ where: { empresaId, ativo: true, role: "ADMIN", id: { not: e.usuarioId } }, select: { email: true } });
    const html = montarEmailHtml({
      empresa: empresaDoEmail(empresa),
      corpoHtml: `<p><strong>${esc(e.usuarioNome)}</strong> gerou a exportação completa dos dados da empresa em ${instante(e.criadoEm)}.</p>` +
        `<p>O arquivo inclui salário, folha e documentos dos colaboradores. O link vale ${VALIDADE_COMPLETA_HORAS} horas e só quem gerou consegue baixar.</p>` +
        `<p>Se a exportação não era esperada, desative o acesso dessa pessoa em Configurações › Usuários.</p>`,
      botaoLabel: "Abrir Exportar dados", botaoUrl: `${baseUrl()}/configuracoes?secao=exportar-dados`,
    });
    const r = await Promise.all(outros.filter((u) => u.email.trim()).map((u) => enviarEmailInterno(empresaId, u.email.trim(), "Exportação completa dos dados da empresa", html).catch(() => ({ ok: false }))));
    return r.filter((x) => x.ok).length;
  } catch (err) {
    console.error("[exportacao-completa] aviso", (err as Error)?.name);
    return 0;
  }
}

/** Por quantos dias o aviso fica no sino (cobre um fim de semana); o histórico guarda para sempre */
export const DIAS_NO_SINO = 3;
export const SEM_EXPORTACAO_COMPLETA = { exportacoesCompletas: 0, exportacaoCompletaId: null as string | null, exportacaoCompletaTexto: null as string | null };

/** As exportações completas que OUTRA pessoa gerou nos últimos dias */
export async function contarExportacoesCompletas(empresaId: string, usuarioId: string, agora = new Date()): Promise<typeof SEM_EXPORTACAO_COMPLETA> {
  const l = await prisma.exportacaoDados.findMany({
    where: { empresaId, parte: PARTE_COMPLETA, usuarioId: { not: usuarioId }, criadoEm: { gte: new Date(agora.getTime() - DIAS_NO_SINO * 86_400_000) } },
    orderBy: { criadoEm: "desc" }, select: { id: true, usuarioNome: true, criadoEm: true }, take: 50,
  });
  return l.length ? { exportacoesCompletas: l.length, exportacaoCompletaId: l[0].id, exportacaoCompletaTexto: `${l[0].usuarioNome}, ${instante(l[0].criadoEm)}` } : SEM_EXPORTACAO_COMPLETA;
}
