/**
 * As ações em massa da tela única Clientes e fornecedores. O id é o do cliente; quem existe só como fornecedor (sem
 * cliente ligado) vem como "f:<id>" e passa pela regra e pela permissão do cadastro de fornecedor, não pela do cliente.
 */
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { definirAtivoCadastro, definirAtivoCliente, falha, ok, type ContextoItem, type ResultadoItem } from "@/lib/acoes-massa/regras";
import { excluirCliente, excluirFornecedorAvulso, type ResultadoExclusao } from "@/lib/clientes/exclusao-server";
import { idDoAvulso, podePerfilFornecedor } from "@/lib/clientes/perfis";

const SEM_PERMISSAO = falha("sem_permissao", "Sem permissão para mudar fornecedor (Financeiro › Fluxo de caixa ou Configurações). Fale com o administrador.");
const doResultado = (r: ResultadoExclusao): ResultadoItem => (r.ok ? ok() : falha(r.status === 404 ? "nao_encontrado" : "bloqueado", r.erro));

/** Só com a permissão de gravar fornecedor, só da empresa e só quem não tem cliente ligado */
async function fornecedorAvulso(id: string, ctx: ContextoItem, fazer: () => Promise<ResultadoItem>): Promise<ResultadoItem> {
  if (!podePerfilFornecedor((m, a) => pode(ctx.permissoes, m, a, ctx.role))) return SEM_PERMISSAO;
  const f = await prisma.fornecedor.findFirst({ where: { id, empresaId: ctx.empresaId, clienteId: null }, select: { id: true } });
  return f ? fazer() : falha("nao_encontrado", "Registro não encontrado. Atualize a página.");
}

export function definirAtivoDoCadastro(id: string, ativo: boolean, ctx: ContextoItem): Promise<ResultadoItem> {
  const f = idDoAvulso(id);
  return f ? fornecedorAvulso(f, ctx, () => definirAtivoCadastro("fornecedores", f, ativo, ctx)) : definirAtivoCliente(id, ativo, ctx);
}

/** Excluir de vez: cada um confere o histórico de novo, na transação que apaga */
export async function excluirDoCadastro(id: string, ctx: ContextoItem): Promise<ResultadoItem> {
  const f = idDoAvulso(id);
  return f ? fornecedorAvulso(f, ctx, async () => doResultado(await excluirFornecedorAvulso(ctx.empresaId, f))) : doResultado(await excluirCliente(ctx.empresaId, id));
}
