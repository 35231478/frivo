/**
 * "Mesmo CPF/CNPJ abre o cadastro que já existe, nunca cria outro" (tela única, 22/12): o cadastro da empresa com
 * estes dígitos, seja cliente (com ou sem fornecedor ligado) ou só fornecedor. Só CPF (11) e CNPJ (14) se repetem
 * por dígitos; o documento estrangeiro não entra nessa conta.
 */
import { prisma } from "@/lib/prisma";
import { digitos } from "@/lib/documento";
import { etiquetasDe, hrefFornecedorAvulso, perfisDoCliente, perfisDoFornecedor } from "@/lib/clientes/perfis";

export interface CadastroExistente { tipo: "cliente" | "fornecedor"; id: string; nome: string; href: string; etiquetas: string[]; ativo: boolean }

export async function cadastroComMesmoDocumento(empresaId: string, doc: string, exceto?: { tipo: "cliente" | "fornecedor"; id: string }): Promise<CadastroExistente | null> {
  const d = digitos(doc);
  if (d.length !== 11 && d.length !== 14) return null;
  const fim = d.slice(-2);
  const [clientes, fornecedores] = await Promise.all([
    prisma.cliente.findMany({
      where: { empresaId, tipoPessoa: { not: "ESTRANGEIRA" }, cpfCnpj: { contains: fim } },
      select: { id: true, nome: true, nomeFantasia: true, cpfCnpj: true, ativo: true, perfilCliente: true, fornecedor: { select: { id: true, perfilFornecedor: true } } },
    }),
    prisma.fornecedor.findMany({ where: { empresaId, clienteId: null, documento: { contains: fim } }, select: { id: true, nome: true, documento: true, ativo: true, perfilFornecedor: true } }),
  ]);
  const c = clientes.find((x) => digitos(x.cpfCnpj) === d && !(exceto?.tipo === "cliente" && exceto.id === x.id)
    && !(exceto?.tipo === "fornecedor" && x.fornecedor?.id === exceto.id));
  if (c) return { tipo: "cliente", id: c.id, nome: c.nomeFantasia || c.nome, href: `/clientes/${c.id}/editar`, etiquetas: etiquetasDe(perfisDoCliente(c)), ativo: c.ativo };
  const f = fornecedores.find((x) => digitos(x.documento ?? "") === d && !(exceto?.tipo === "fornecedor" && exceto.id === x.id));
  if (f) return { tipo: "fornecedor", id: f.id, nome: f.nome, href: hrefFornecedorAvulso(f.id), etiquetas: etiquetasDe(perfisDoFornecedor(f)), ativo: f.ativo };
  return null;
}

/** A frase do campo CPF/CNPJ quando o cadastro já existe */
export const msgCadastroExistente = (e: CadastroExistente) => `Já existe o cadastro ${e.nome}${e.ativo ? "" : " (inativo: reative em vez de criar outro)"} com este CPF/CNPJ.`;
