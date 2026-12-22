/**
 * Cadastro único com perfis (Frente F, item 5) — a parte que grava. Sempre na empresa de quem chama.
 * Ligar o perfil Fornecedor: o fornecedor já ligado fica; senão, o de MESMO CPF/CNPJ na empresa (só os dígitos) é
 * ligado (sem criar repetido); senão, cria um. Desligar só tira a ligação (o fornecedor e as contas dele continuam).
 */
import { prisma } from "@/lib/prisma";
import { digitos } from "@/lib/documento";
import type { ResultadoPerfil } from "@/lib/clientes/perfis";

type Db = Pick<typeof prisma, "fornecedor">;
interface ClienteDoPerfil { id: string; nome: string; nomeFantasia?: string | null; cpfCnpj: string; tipoPessoa?: string | null; telefone?: string | null; celular?: string | null; email?: string | null }

/** Fornecedor da empresa com os mesmos dígitos de documento (gravado com ou sem pontuação) */
export async function fornecedorComMesmoDocumento(db: Db, empresaId: string, doc: string) {
  const d = digitos(doc);
  if (d.length !== 11 && d.length !== 14) return null;
  const candidatos = await db.fornecedor.findMany({
    where: { empresaId, documento: { contains: d.slice(-2) } },
    select: { id: true, nome: true, documento: true, clienteId: true },
  });
  return candidatos.find((f) => digitos(f.documento ?? "") === d) ?? null;
}

export async function aplicarPerfilFornecedor(empresaId: string, cliente: ClienteDoPerfil, ligar: boolean, db: Db = prisma): Promise<ResultadoPerfil> {
  const ligado = await db.fornecedor.findFirst({ where: { empresaId, clienteId: cliente.id }, select: { id: true } });
  if (!ligar) {
    if (!ligado) return { acao: "nada" };
    await db.fornecedor.update({ where: { id: ligado.id }, data: { clienteId: null } });
    return { acao: "desligado", fornecedorId: ligado.id };
  }
  if (ligado) return { acao: "nada" };
  // Cadastro estrangeiro não tem CPF/CNPJ: não há como achar o repetido, cria sem documento
  const doc = cliente.tipoPessoa === "ESTRANGEIRA" ? "" : cliente.cpfCnpj;
  const existente = doc ? await fornecedorComMesmoDocumento(db, empresaId, doc) : null;
  if (existente) {
    if (existente.clienteId) return { acao: "recusado", motivo: `O fornecedor ${existente.nome}, de mesmo CPF/CNPJ, já está ligado a outro cliente.` };
    await db.fornecedor.update({ where: { id: existente.id }, data: { clienteId: cliente.id, ativo: true } });
    return { acao: "ligado-existente", fornecedorId: existente.id, nome: existente.nome };
  }
  const d = digitos(doc);
  const criado = await db.fornecedor.create({
    data: {
      empresaId, clienteId: cliente.id, nome: cliente.nome,
      documento: d.length === 11 || d.length === 14 ? d : null,
      telefone: cliente.telefone || cliente.celular || null, email: cliente.email || null,
    },
    select: { id: true },
  });
  return { acao: "criado", fornecedorId: criado.id };
}
