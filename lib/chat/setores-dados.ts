/**
 * CHAT-2 (PR B) — os SETORES da conversa: só a LEITURA dos dados (quais existem, quem atende, a identidade). Módulo leve,
 * sem depender do resto do chat: o push e as listas usam sem criar ciclo de importação.
 */
import { prisma } from "@/lib/prisma";
import { adminVeTodosOsCanais } from "@/lib/chat/canais";
import type { IdentidadeConversa } from "@/lib/chat/identidade";

/** Um setor como as telas precisam (a imagem sai por endereço, com a versão) */
export interface SetorResumo { id: string; nome: string; ativo: boolean; ordem: number; imagem: string | null }

/** O endereço público da imagem do setor (como a da conversa principal), com a versão: cache longo sem ficar velho */
export const urlImagemSetor = (setorId: string, versao: number) => `/api/publico/setor-imagem/${encodeURIComponent(setorId)}?v=${versao}`;

/** Os setores da empresa, na ordem (sem ler as imagens: só se há uma) */
export async function setoresDaEmpresa(empresaId: string): Promise<SetorResumo[]> {
  const linhas = await prisma.$queryRaw<{ id: string; nome: string; ativo: boolean; ordem: number; atualizado_em: Date; tem_imagem: boolean }[]>`
    SELECT id, nome, ativo, ordem, atualizado_em, (imagem IS NOT NULL) AS tem_imagem
      FROM conversa_setores WHERE empresa_id = ${empresaId} ORDER BY ordem ASC, nome ASC`;
  return linhas.map((l) => ({ id: l.id, nome: l.nome, ativo: l.ativo, ordem: l.ordem, imagem: l.tem_imagem ? urlImagemSetor(l.id, new Date(l.atualizado_em).getTime()) : null }));
}

/** O nome e a imagem da conversa de um setor (o mesmo formato da principal: cabeçalho, balão, campo, push) */
export const identidadeDoSetor = (s: SetorResumo): IdentidadeConversa => ({ id: s.id, nome: s.nome, personalizado: true, imagem: s.imagem });

/** Os setores que esta pessoa do escritório atende (o admin: todos, pela regra de canais.ts) */
export async function setoresQueAtende(u: { id: string; empresaId: string; role?: string | null }): Promise<string[]> {
  if (adminVeTodosOsCanais(u)) return (await prisma.conversaSetor.findMany({ where: { empresaId: u.empresaId }, select: { id: true } })).map((s) => s.id);
  return (await prisma.conversaSetorAtendente.findMany({ where: { usuarioId: u.id, setor: { empresaId: u.empresaId } }, select: { setorId: true } })).map((a) => a.setorId);
}

/**
 * Decisão D5 (varredura do chat) — os setores que a pessoa atende DE FATO (está na lista de quem atende). O admin vê
 * todos os setores, mas os contadores contam só estes: antes, o selo do admin somava as conversas de todos os setores.
 */
export async function setoresQueAtendeDeFato(u: { id: string; empresaId: string }): Promise<string[]> {
  return (await prisma.conversaSetorAtendente.findMany({ where: { usuarioId: u.id, setor: { empresaId: u.empresaId } }, select: { setorId: true } })).map((a) => a.setorId);
}

/** Quem atende o setor (os usuários ativos) — o push vai só para eles */
export async function atendentesDoSetor(empresaId: string, setorId: string): Promise<string[]> {
  return (await prisma.conversaSetorAtendente.findMany({ where: { setorId, setor: { empresaId }, usuario: { ativo: true } }, select: { usuarioId: true } })).map((a) => a.usuarioId);
}

/** O setor desta empresa (ativo ou não) */
export async function setorDaEmpresa(empresaId: string, setorId: string): Promise<SetorResumo | null> {
  return (await setoresDaEmpresa(empresaId)).find((s) => s.id === setorId) ?? null;
}
