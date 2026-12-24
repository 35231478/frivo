import { prisma } from "@/lib/prisma";
import { ErroEmissao } from "@/lib/nfse/emissao-server";
import { MAX_GRUPOS_RASCUNHO, MAX_TEXTO_RASCUNHO, type Rascunho } from "@/lib/nfse/rascunho";
import { normalizarEmails } from "@/lib/nfse/emails";

/**
 * EDITOR DA NOTA (Frente F, item 3b): o rascunho da emissão da NFS-e de uma medição. Multiempresa: toda leitura e
 * escrita filtra pela empresa da sessão; medição de outra empresa = 404. Só guarda: o envio à prefeitura continua no
 * "Emitir" (emissao-server › emitirNotas), que recebe as descrições da tela como antes.
 */

async function medicaoDaEmpresa(empresaId: string, medicaoId: string) {
  const m = await prisma.medicao.findFirst({ where: { id: medicaoId, empresaId }, select: { id: true, status: true } });
  if (!m) throw new ErroEmissao("Medição não encontrada. Atualize a página.", 404);
  return m;
}

export async function lerRascunho(empresaId: string, medicaoId: string): Promise<Rascunho | null> {
  const r = await prisma.nfseRascunho.findFirst({ where: { medicaoId, empresaId, excluidaEm: null }, select: { discriminacoes: true, emails: true, atualizadoEm: true, atualizadoPorId: true } });
  if (!r) return null;
  const por = r.atualizadoPorId
    ? (await prisma.usuario.findFirst({ where: { id: r.atualizadoPorId, empresaId }, select: { nome: true } }))?.nome ?? null
    : null;
  const d = r.discriminacoes;
  const discriminacoes = d && typeof d === "object" && !Array.isArray(d)
    ? Object.fromEntries(Object.entries(d as Record<string, unknown>).filter(([, v]) => typeof v === "string")) as Record<string, string>
    : {};
  return { discriminacoes, emails: normalizarEmails(r.emails), atualizadoEm: r.atualizadoEm.toISOString(), por };
}

export async function salvarRascunho(ator: { id: string; empresaId: string }, medicaoId: string, discriminacoes: Record<string, string>, emailsTela: string[] = []) {
  const m = await medicaoDaEmpresa(ator.empresaId, medicaoId);
  if (m.status === "CANCELADA") throw new ErroEmissao("A medição está cancelada.", 409);
  const entradas = Object.entries(discriminacoes);
  if (entradas.length > MAX_GRUPOS_RASCUNHO) throw new ErroEmissao("Pedido inválido. Atualize a página e tente de novo.", 400);
  const dados = Object.fromEntries(entradas.map(([k, v]) => [k, v.slice(0, MAX_TEXTO_RASCUNHO)]));
  const emails = normalizarEmails(emailsTela);
  await prisma.nfseRascunho.upsert({
    where: { medicaoId },
    create: { empresaId: ator.empresaId, medicaoId, discriminacoes: dados, emails, atualizadoPorId: ator.id },
    // Salvar de novo pela fatura traz a nota excluída de volta para a lista
    update: { discriminacoes: dados, emails, atualizadoPorId: ator.id, excluidaEm: null, excluidaPorId: null },
  });
  return lerRascunho(ator.empresaId, medicaoId);
}

/** Apaga só o rascunho desta medição, nesta empresa (a nota e a medição não mudam) */
export async function descartarRascunho(empresaId: string, medicaoId: string) {
  await medicaoDaEmpresa(empresaId, medicaoId);
  await prisma.nfseRascunho.deleteMany({ where: { medicaoId, empresaId, excluidaEm: null } });
}
