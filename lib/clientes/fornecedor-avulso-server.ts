/**
 * O cadastro só de fornecedor (sem cliente ligado) gravado pelo formulário único da tela Clientes e fornecedores.
 * Grava em `fornecedores` (nome, documento, telefone, e-mail, observações); a etiqueta Cliente marcada no mesmo
 * formulário vai para /api/clientes com o `fornecedorId` (cria o cliente e liga, sem repetir).
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { digitos } from "@/lib/documento";
import { erroDocumentoCliente } from "@/lib/clientes/documento-server";
import { cadastroComMesmoDocumento, msgCadastroExistente } from "@/lib/clientes/cadastro-existente-server";
import { erroNoCampo, errosNosCampos } from "@/lib/forms/erros-server";
import { caixaEmail, caixaNome } from "@/lib/texto/zod";

export const fornecedorAvulsoSchema = z.object({
  nome: z.string().trim().min(1, "Nome é obrigatório.").max(200),
  tipoPessoa: z.enum(["FISICA", "JURIDICA", "ESTRANGEIRA"]).default("JURIDICA"),
  cpfCnpj: z.string().trim().max(40).optional().default(""),
  telefone: z.string().trim().max(30).optional().nullable(),
  email: z.string().trim().max(200).email("E-mail inválido.").or(z.literal("")).optional().nullable(),
  observacoes: z.string().trim().max(2000).optional().nullable(),
});

/** Valida e monta os dados; devolve a resposta de erro (campo certo) quando não passa */
export async function dadosFornecedorAvulso(empresaId: string, corpo: unknown, exceto?: string) {
  const parsed = fornecedorAvulsoSchema.safeParse(corpo);
  if (!parsed.success) {
    const campos: Record<string, string> = {};
    for (const i of parsed.error.issues) campos[String(i.path[0] ?? "nome")] ??= i.message;
    return { resposta: errosNosCampos(campos) };
  }
  const v = parsed.data;
  // O documento é opcional no fornecedor (há fornecedor sem CNPJ); informado, precisa ser válido
  if (v.cpfCnpj) {
    const erro = erroDocumentoCliente(v.tipoPessoa, v.cpfCnpj);
    if (erro) return { resposta: erroNoCampo("cpfCnpj", erro) };
    const existente = await cadastroComMesmoDocumento(empresaId, v.cpfCnpj, exceto ? { tipo: "fornecedor", id: exceto } : undefined);
    if (existente) return { resposta: NextResponse.json({ erro: msgCadastroExistente(existente), campos: { cpfCnpj: msgCadastroExistente(existente) }, existente }, { status: 409 }) };
  }
  const d = digitos(v.cpfCnpj);
  return {
    dados: {
      nome: caixaNome(v.nome), documento: v.tipoPessoa === "ESTRANGEIRA" ? (v.cpfCnpj || null) : d.length === 11 || d.length === 14 ? d : null,
      telefone: v.telefone?.trim() || null, email: v.email ? caixaEmail(v.email.trim()) : null, observacoes: v.observacoes?.trim() || null,
    },
  };
}
