/**
 * Rotas do plano de categorias (PR 2): sessão e permissão do cadastro "categorias-financeiras" (ler: qualquer
 * logado; gravar: Configurações › gerenciar), empresa SEMPRE da sessão.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { exigirCadastro } from "@/lib/cadastros/rotas";
import { CADASTROS, type AcaoCadastro } from "@/lib/cadastros/registro";
import { ErroPlano } from "@/lib/financeiro/plano-categorias-server";
import { MAX_CODIGO } from "@/lib/financeiro/plano-categorias";

export async function sessaoPlano(acao: AcaoCadastro) {
  const r = await exigirCadastro(CADASTROS["categorias-financeiras"], acao);
  if ("resposta" in r) return { resposta: r.resposta };
  return { empresaId: r.sessao.user.empresaId, usuarioId: r.sessao.user.id };
}

export const json = (corpo: unknown, status = 200) => NextResponse.json(corpo, { status });

/** Erro de regra vira 4xx com a mensagem; erro de validação, 400 com o primeiro motivo */
export function respostaErro(e: unknown) {
  if (e instanceof ErroPlano) return json({ erro: e.message }, e.status);
  if (e instanceof z.ZodError) return json({ erro: e.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.", campos: Object.fromEntries(e.issues.map((i) => [String(i.path[0] ?? ""), i.message])) }, 400);
  throw e;
}

const nome = z.string().trim().min(1, "Informe o nome.").max(120, "Use até 120 caracteres.");
const tipo = z.enum(["RECEITA", "DESPESA"], { errorMap: () => ({ message: "Escolha Receita ou Despesa." }) });
const cor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida. Escolha outra.").optional().nullable();
const codigo = z.string().trim().max(MAX_CODIGO, `Use até ${MAX_CODIGO} caracteres.`).optional().nullable().transform((v) => v || null);
const id = z.string().min(1).max(40);

export const criarSchema = z.object({
  nome, tipo, grupo: z.boolean().default(false), grupoId: id.optional().nullable().transform((v) => v || null), codigo, cor,
}).strict();

export const editarSchema = z.object({
  nome: nome.optional(), tipo: tipo.optional(), grupoId: id.optional().nullable(), codigo, cor,
}).strict();

export const classificarSchema = z.object({
  itens: z.array(z.object({ id, tipo, grupoId: id.optional().nullable().transform((v) => v || null) }).strict()).min(1, "Marque ao menos uma categoria.").max(500),
}).strict();

export const padraoSchema = z.object({ padroes: z.record(z.string().max(60), id.nullable()) }).strict();

/** Alterar e excluir categoria: para onde vão os lançamentos e contratos */
export const alterarEExcluirSchema = z.object({ novaId: id }).strict();
