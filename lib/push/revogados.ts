/**
 * O APARELHO REVOGADO DE LONGE (Meu perfil › Avisos › Revogar): a inscrição sai do servidor, mas o navegador revogado
 * ainda tem a permissão, e a conferência automática ao abrir o app a gravava de volta. A lista guarda só o resumo (hash)
 * do endereço, em preferencias_usuario; ativar de novo NO aparelho tira da lista.
 */
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";

const CHAVE = "push:revogados";
/** Os mais recentes (o navegador troca de endereço de tempos em tempos: os antigos não servem para nada) */
const MAXIMO = 50;

const hash = (endpoint: string) => createHash("sha256").update(endpoint).digest("hex").slice(0, 32);
const ler = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

async function mudar(usuarioId: string, fn: (lista: string[]) => string[]) {
  const onde = { usuarioId_chave: { usuarioId, chave: CHAVE } };
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${CHAVE}:${usuarioId}`}))`;
    const antes = ler((await tx.preferenciaUsuario.findUnique({ where: onde, select: { valor: true } }))?.valor);
    const valor = fn(antes);
    if (valor.length === antes.length && valor.every((x, i) => x === antes[i])) return;
    await tx.preferenciaUsuario.upsert({ where: onde, create: { usuarioId, chave: CHAVE, valor }, update: { valor } });
  });
}

export const revogarEndereco = (usuarioId: string, endpoint: string) => mudar(usuarioId, (l) => [...l.filter((h) => h !== hash(endpoint)), hash(endpoint)].slice(-MAXIMO));
export const liberarEndereco = (usuarioId: string, endpoint: string) => mudar(usuarioId, (l) => l.filter((h) => h !== hash(endpoint)));
export async function enderecoRevogado(usuarioId: string, endpoint: string): Promise<boolean> {
  const p = await prisma.preferenciaUsuario.findUnique({ where: { usuarioId_chave: { usuarioId, chave: CHAVE } }, select: { valor: true } });
  return ler(p?.valor).includes(hash(endpoint));
}
