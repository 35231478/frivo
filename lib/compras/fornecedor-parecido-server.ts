/**
 * O FORNECEDOR DA NOTA QUE JÁ EXISTE COM O NOME QUASE IGUAL ("Refrigeração Modelo" no cadastro, "Refrigeração Modelo
 * Ltda" na nota): a nota sugere juntar os dois, e quem decide é a pessoa, na janela Juntar cadastros (decisão da
 * coordenação, 01/01/2027: nunca juntar sozinho). Dois CNPJs diferentes não são parecidos. Empresa SEMPRE a de quem chama.
 */
import { prisma } from "@/lib/prisma";
import { chaveDoAvulso } from "@/lib/clientes/perfis";
import { buscarParecidos } from "@/lib/clientes/parecidos-server";
import type { Parecido } from "@/lib/clientes/parecidos";

export interface SugestaoDeFornecedor { daNota: { chave: string; nome: string }; parecido: Pick<Parecido, "chave" | "nome" | "href" | "motivos"> }

export async function fornecedorParecido(empresaId: string, fornecedorId: string): Promise<SugestaoDeFornecedor | null> {
  const f = await prisma.fornecedor.findFirst({ where: { id: fornecedorId, empresaId, ativo: true }, select: { id: true, clienteId: true, nome: true, razaoSocial: true, documento: true } });
  if (!f) return null;
  const chave = f.clienteId ?? chaveDoAvulso(f.id);
  const achados = await buscarParecidos(empresaId, { clientes: false, fornecedores: true }, { nome: f.nome, nomeFantasia: f.razaoSocial, documento: f.documento }, chave);
  const p = achados.find((x) => x.ativo && x.motivos.some((m) => m === "nome" || m === "nome-parecido"));
  return p ? { daNota: { chave, nome: f.nome }, parecido: { chave: p.chave, nome: p.nome, href: p.href, motivos: p.motivos } } : null;
}
