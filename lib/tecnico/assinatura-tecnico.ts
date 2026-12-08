/**
 * Leva de campo 05/12 (T2, item 22): "Minha assinatura" no Perfil do app — a assinatura do PRÓPRIO colaborador, a mesma
 * do "Executado por" do relatório (R1). Nada de campo próprio: grava pela função do master
 * (lib/colaborador/assinatura-server › gravarAssinaturaTecnico: armazenamento ligado = chave, desligado = data URL) e o
 * gatilho do banco põe uma linha nova em `tecnico_assinaturas` a cada troca (refazer = linha nova; nunca se apaga).
 * A tela lê a mais recente do histórico, do mesmo jeito que o relatório lê a vigente (assinaturaComoDataUrl).
 *
 * P-25 (g4-35): o app grava pela fila do aparelho (op `minhaAssinatura`, sempre sem OS), com ou sem sinal; o servidor
 * aplica aqui (gravarMinhaAssinaturaDaFila), com a mesma gravação do PUT. O PUT continua (escritório e quem não tem a fila).
 */
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { assinaturaComoDataUrl, gravarAssinaturaTecnico, type ResultadoAssinatura } from "@/lib/colaborador/assinatura-server";
import { assinaturaTecnicoSchema, MSG_ASSINATURA_TECNICO } from "@/lib/colaborador/assinatura";
import { tecnicoDoUsuario } from "@/lib/tecnico/escopo";
import { MSG_SEM_TECNICO } from "@/lib/tecnico/sessao";
import type { ResultadoAcao } from "@/lib/execucao/acoes";

export { assinaturaTecnicoSchema, MSG_ASSINATURA_TECNICO };

/** Os dados da op `minhaAssinatura` da fila do app: o mesmo corpo do PUT ({ assinatura }) */
export const minhaAssinaturaOpSchema = assinaturaTecnicoSchema;

/** A assinatura atual (a linha mais recente do histórico) como data URL; null = sem assinatura (ou removida) */
export async function minhaAssinaturaAtual(empresaId: string, tecnicoId: string): Promise<{ url: string; em: Date } | null> {
  const ultima = await prisma.tecnicoAssinatura.findFirst({
    where: { empresaId, tecnicoId },
    orderBy: { criadoEm: "desc" },
    select: { url: true, chave: true, criadoEm: true },
  });
  if (!ultima) return null;
  const url = await assinaturaComoDataUrl(ultima, empresaId);
  return url ? { url, em: ultima.criadoEm } : null;
}

/** Grava (ou refaz) a assinatura do colaborador da sessão — a mesma gravação da ficha do escritório */
export function gravarMinhaAssinatura(empresaId: string, tecnicoId: string, dataUrl: string): Promise<ResultadoAssinatura> {
  return gravarAssinaturaTecnico(empresaId, tecnicoId, dataUrl);
}

/**
 * O técnico de quem mandou a fila: o da sessão (ativo, da empresa) ou, para quem foi ligado depois do login, o achado
 * pelo e-mail do usuário — a mesma regra de `tecnicoDaSessao` (lib/tecnico/sessao), a partir do ator do lote.
 */
async function tecnicoDoAtor(ator: { empresaId: string; usuarioId: string; escopo: { tecnicoId: string | null } }) {
  if (ator.escopo.tecnicoId) {
    const t = await prisma.tecnico.findFirst({ where: { id: ator.escopo.tecnicoId, empresaId: ator.empresaId, ativo: true }, select: { id: true } });
    if (t) return t;
  }
  const u = await prisma.usuario.findFirst({ where: { id: ator.usuarioId, empresaId: ator.empresaId }, select: { email: true } });
  return tecnicoDoUsuario(ator.empresaId, u?.email);
}

/**
 * P-25: a op `minhaAssinatura` da fila (sem OS). Só a do próprio colaborador (o ator do lote): a mesma gravação e as
 * mesmas recusas do PUT. Reenviar a mesma op não grava de novo (sync_operacoes); o resultado não guarda o desenho.
 */
export async function gravarMinhaAssinaturaDaFila(
  ator: { empresaId: string; usuarioId: string; escopo: { tecnicoId: string | null } },
  d: z.infer<typeof minhaAssinaturaOpSchema>,
): Promise<ResultadoAcao<{ assinatura: true }>> {
  const t = await tecnicoDoAtor(ator);
  if (!t) return { ok: false, status: 404, erro: MSG_SEM_TECNICO };
  const r = await gravarMinhaAssinatura(ator.empresaId, t.id, d.assinatura);
  if (!r.ok) return r.erro === "nao-encontrado" ? { ok: false, status: 404, erro: MSG_SEM_TECNICO } : { ok: false, status: 400, erro: MSG_ASSINATURA_TECNICO };
  return { ok: true, status: 200, dados: { assinatura: true } };
}
