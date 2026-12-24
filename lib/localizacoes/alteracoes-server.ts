import type { Prisma } from "@prisma/client";
import { formatarDocumento } from "@/lib/documento";
import { prisma } from "@/lib/prisma";
import type { AcaoCliente, AlteracaoCampo } from "@/lib/clientes/alteracoes";
import { ROTULO_MODO_PEDIDO } from "@/lib/pedido-cliente/regra";
import { semTabela } from "@/lib/localizacoes/anexos-server";

/** Os campos do local que entram no Histórico, com o rótulo da tela */
const CAMPOS: Record<string, string> = {
  nome: "Nome do local", telefone: "Telefone", cnpj: "CNPJ", razaoSocial: "Razão social", nomeFantasia: "Nome fantasia",
  contatoResponsavelId: "Contato responsável", cep: "CEP", logradouro: "Logradouro", numero: "Número", complemento: "Complemento",
  bairro: "Bairro", cidade: "Cidade", estado: "UF", observacoes: "Observações", exigePedido: "Exige pedido do cliente",
  principal: "Local principal", ativo: "Situação",
};
type Registro = Record<string, unknown>;

/** O que mudou no local, só nos campos do histórico. `contatos`: o nome de cada contato responsável */
export function diferencasDoLocal(antes: Registro, depois: Registro, contatos: ReadonlyMap<string, string> = new Map()): AlteracaoCampo[] {
  const texto = (campo: string, v: unknown): string | null => {
    if (v === null || v === undefined || v === "") return null;
    if (campo === "ativo") return v ? "Ativo" : "Inativo";
    if (campo === "contatoResponsavelId") return contatos.get(String(v)) ?? "Contato excluído";
    if (campo === "cnpj") return formatarDocumento(String(v).trim()) || null;
    if (campo === "exigePedido") return ROTULO_MODO_PEDIDO[v as keyof typeof ROTULO_MODO_PEDIDO] ?? String(v);
    return typeof v === "boolean" ? (v ? "Sim" : "Não") : String(v).trim() || null;
  };
  return Object.entries(CAMPOS).flatMap(([campo, rotulo]) => {
    if (!(campo in depois)) return [];
    const de = texto(campo, antes[campo]), para = texto(campo, depois[campo]);
    return de === para ? [] : [{ campo, rotulo, de, para }];
  });
}

/**
 * Grava uma linha do Histórico do local, depois da gravação do cadastro. Na edição, só se algo mudou. Nunca derruba a
 * gravação do local: sem a tabela (SQL não rodado), segue sem histórico.
 */
export async function registrarAlteracaoLocal(
  unidadeId: string, acao: AcaoCliente, quem: { empresaId: string; id?: string | null; name?: string | null }, antes: Registro | null, depois: Registro,
): Promise<void> {
  try {
    const ids = [antes?.contatoResponsavelId, depois.contatoResponsavelId].filter((x): x is string => typeof x === "string" && !!x);
    const contatos = ids.length ? await prisma.contatoCliente.findMany({ where: { id: { in: ids }, empresaId: quem.empresaId }, select: { id: true, nome: true } }) : [];
    const alteracoes = antes ? diferencasDoLocal(antes, depois, new Map(contatos.map((c) => [c.id, c.nome]))) : [];
    if (acao === "ATUALIZADO" && !alteracoes.length) return;
    await prisma.unidadeAlteracao.create({
      data: { empresaId: quem.empresaId, unidadeId, acao, usuarioId: quem.id ?? null, usuarioNome: quem.name?.trim() || null, alteracoes: alteracoes as unknown as Prisma.InputJsonValue },
    });
  } catch (e) {
    console.error("[historico do local] não gravado", e instanceof Error ? e.message : e);
  }
}

export interface RegistroHistorico { id: string; acao: AcaoCliente; quem: string | null; em: string; alteracoes: AlteracaoCampo[] }

/** Do mais novo para o mais antigo. O local de antes do histórico mostra a criação pela data do cadastro, sem autor */
export async function historicoDoLocal(empresaId: string, local: { id: string; criadoEm: Date }): Promise<RegistroHistorico[]> {
  const linhas = await prisma.unidadeAlteracao.findMany({
    where: { unidadeId: local.id, empresaId }, orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
    select: { id: true, acao: true, usuarioNome: true, alteracoes: true, criadoEm: true },
  }).catch((e) => { if (semTabela(e)) return []; throw e; });
  const registros: RegistroHistorico[] = linhas.map((l) => ({
    id: l.id, acao: l.acao as AcaoCliente, quem: l.usuarioNome, em: l.criadoEm.toISOString(),
    alteracoes: (Array.isArray(l.alteracoes) ? l.alteracoes : []) as unknown as AlteracaoCampo[],
  }));
  if (!registros.some((r) => r.acao === "CRIADO")) registros.push({ id: "criacao", acao: "CRIADO", quem: null, em: local.criadoEm.toISOString(), alteracoes: [] });
  return registros;
}
