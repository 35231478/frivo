/** Frivo IA: o vendedor que a pessoa disse ("eu", "meus" ou o nome), entre os usuários ativos da empresa da sessão. */
import { prisma } from "@/lib/prisma";
import { semAcento } from "@/lib/ia/entender";
import { t, type ContextoIA } from "@/lib/ia/base";

export async function acharVendedorIA(termo: string, ctx: Pick<ContextoIA, "empresaId" | "usuarioId">) {
  const usuarios = await prisma.usuario.findMany({ where: { empresaId: ctx.empresaId, ativo: true }, select: { id: true, nome: true }, orderBy: { nome: "asc" } });
  const pedido = semAcento(termo.trim().toLowerCase());
  if (/^(eu|meu|meus|minha|minhas)$/.test(pedido)) {
    const eu = usuarios.find((u) => u.id === ctx.usuarioId);
    if (eu) return eu;
  }
  const achados = usuarios.filter((u) => semAcento(u.nome.toLowerCase()).includes(pedido));
  const exatos = achados.filter((u) => semAcento(u.nome.toLowerCase()) === pedido);
  if (exatos.length === 1 || achados.length === 1) return exatos[0] ?? achados[0];
  if (!achados.length) return { encontrado: false as const, mensagem: `Nenhum vendedor com "${t(termo, 80)}".` };
  return { escolher: "vendedor" as const, opcoes: achados.slice(0, 6).map((u) => u.nome) };
}
