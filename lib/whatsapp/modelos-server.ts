/**
 * ATENDIMENTO WHATSAPP (PR 5) — os MODELOS no servidor: cadastro (Configurações › WhatsApp, só quem gerencia) e a lista
 * que a tela de Atendimento usa para enviar. Sempre da empresa e da conta (número) dela: modelo de outra empresa,
 * ou de um número antigo, não aparece nem sai.
 */
import { Prisma, type WhatsappModelo } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { contaDaEmpresa } from "./conta-server";
import { conferirValores, preencher, variaveisDoCorpo, type ModeloEntrada, type ModeloTela } from "./modelos";

export type { ModeloTela };
import type { Conteudo } from "./enviar-server";

export const MSG_MODELO_REPETIDO = "Já existe um modelo com esse nome e idioma neste número.";

export const modeloParaTela = (m: WhatsappModelo): ModeloTela => ({
  id: m.id, nome: m.nome, idioma: m.idioma, categoria: m.categoria, corpo: m.corpo,
  variaveis: variaveisDoCorpo(m.corpo).length, ativo: m.ativo, atualizadoEm: m.atualizadoEm.toISOString(),
});

/** Os modelos do número conectado (`soAtivos`: os que a tela de Atendimento oferece). Sem número: lista vazia */
export async function listarModelos(empresaId: string, soAtivos = false): Promise<ModeloTela[] | null> {
  const conta = await contaDaEmpresa(empresaId);
  if (!conta) return null;
  const lista = await prisma.whatsappModelo.findMany({
    where: { empresaId, contaId: conta.id, ...(soAtivos ? { ativo: true } : {}) },
    orderBy: [{ ativo: "desc" }, { nome: "asc" }, { idioma: "asc" }],
  });
  return lista.map(modeloParaTela);
}

export type ResultadoCadastro = { ok: true; modelo: ModeloTela } | { ok: false; status: number; erro: string; campo?: string };

const repetido = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

export async function criarModelo(empresaId: string, usuarioId: string | null, d: ModeloEntrada): Promise<ResultadoCadastro> {
  const conta = await contaDaEmpresa(empresaId);
  if (!conta) return { ok: false, status: 404, erro: "Conecte o número antes." };
  try {
    const m = await prisma.whatsappModelo.create({ data: { ...d, empresaId, contaId: conta.id, criadoPorId: usuarioId } });
    return { ok: true, modelo: modeloParaTela(m) };
  } catch (e) {
    if (repetido(e)) return { ok: false, status: 409, erro: MSG_MODELO_REPETIDO, campo: "nome" };
    throw e;
  }
}

/** Só o modelo da empresa e do número conectado (o id de outra empresa responde 404, como se não existisse) */
async function doNumero(empresaId: string, id: string) {
  const conta = await contaDaEmpresa(empresaId);
  if (!conta) return null;
  return prisma.whatsappModelo.findFirst({ where: { id, empresaId, contaId: conta.id } });
}

export async function editarModelo(empresaId: string, id: string, d: Partial<ModeloEntrada>): Promise<ResultadoCadastro> {
  const atual = await doNumero(empresaId, id);
  if (!atual) return { ok: false, status: 404, erro: "Modelo não encontrado. Atualize a página." };
  try {
    const m = await prisma.whatsappModelo.update({ where: { id: atual.id }, data: d });
    return { ok: true, modelo: modeloParaTela(m) };
  } catch (e) {
    if (repetido(e)) return { ok: false, status: 409, erro: MSG_MODELO_REPETIDO, campo: "nome" };
    throw e;
  }
}

/**
 * Excluir: o modelo some do cadastro. As mensagens que já saíram com ele ficam na conversa como estão (guardam o nome
 * e o texto que saiu, não apontam para o cadastro).
 */
export async function excluirModelo(empresaId: string, id: string): Promise<boolean> {
  const atual = await doNumero(empresaId, id);
  if (!atual) return false;
  await prisma.whatsappModelo.delete({ where: { id: atual.id } });
  return true;
}

/** O conteúdo do envio a partir do modelo escolhido na tela (ativo, da empresa e do número) e dos valores preenchidos */
export async function conteudoDoModelo(empresaId: string, modeloId: string, valores: string[]): Promise<{ ok: true; conteudo: Conteudo } | { ok: false; status: number; erro: string }> {
  const m = await doNumero(empresaId, modeloId);
  if (!m || !m.ativo) return { ok: false, status: 404, erro: "Modelo não encontrado (excluído ou inativo). Escolha outro." };
  const v = conferirValores(m.corpo, valores);
  if (!v.ok) return { ok: false, status: 400, erro: v.erro };
  return { ok: true, conteudo: { tipo: "modelo", nome: m.nome, idioma: m.idioma, variaveis: v.valores, textoExibido: preencher(m.corpo, v.valores) } };
}
