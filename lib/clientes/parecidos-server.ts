import { prisma } from "@/lib/prisma";
import { chaveDoAvulso, etiquetasDe, hrefFornecedorAvulso, perfisDoCliente, perfisDoFornecedor } from "@/lib/clientes/perfis";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { gruposRepetidos, parecidosCom, type CadastroComparado, type DadosParaComparar, type GrupoRepetido, type Parecido } from "@/lib/clientes/parecidos";

/** O que a pessoa vê da lista única (lib/clientes/perfis › podeVerClientes e podeVerFornecedores) */
export interface Ve { clientes: boolean; fornecedores: boolean }

/**
 * Os cadastros da empresa com o que se compara, só do lado que a pessoa vê. O que já foi juntado a outro e continua
 * inativo fica de fora: não é repetido, é o que sobrou da junção (lib/clientes/juntar-server).
 */
export async function cadastrosParaComparar(empresaId: string, ve: Ve): Promise<CadastroComparado[]> {
  const [clientes, avulsos, juntados] = await Promise.all([
    ve.clientes || ve.fornecedores ? prisma.cliente.findMany({
      where: { empresaId, ...(!ve.clientes && { fornecedor: { is: { perfilFornecedor: true } } }) },
      select: { id: true, nome: true, nomeFantasia: true, cpfCnpj: true, tipoPessoa: true, telefone: true, celular: true, email: true, ativo: true, perfilCliente: true, fornecedor: { select: { perfilFornecedor: true } } },
      orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
    }) : [],
    ve.fornecedores ? prisma.fornecedor.findMany({
      where: { empresaId, clienteId: null },
      select: { id: true, nome: true, razaoSocial: true, documento: true, telefone: true, celular: true, email: true, ativo: true, perfilFornecedor: true, observacoes: true },
      orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
    }) : [],
    prisma.clienteAlteracao.findMany({ where: { empresaId, acao: "JUNTADO_A_OUTRO" }, select: { clienteId: true } }),
  ]);
  const saiu = new Set(juntados.map((j) => j.clienteId));
  return [
    ...clientes.filter((c) => c.ativo || !saiu.has(c.id)).map((c) => ({
      chave: c.id, nome: c.nome, nomeFantasia: c.nomeFantasia, exibido: nomeExibido(c), documento: c.tipoPessoa === "ESTRANGEIRA" ? null : c.cpfCnpj, telefone: c.telefone, celular: c.celular, email: c.email,
      ativo: c.ativo, href: `/clientes/${c.id}`, etiquetas: etiquetasDe(perfisDoCliente(c)),
    })),
    ...avulsos.filter((f) => f.ativo || !f.observacoes?.includes(MARCA_JUNTADO)).map((f) => ({
      chave: chaveDoAvulso(f.id), nome: f.nome, nomeFantasia: f.razaoSocial, exibido: f.nome, documento: f.documento, telefone: f.telefone, celular: f.celular, email: f.email,
      ativo: f.ativo, href: hrefFornecedorAvulso(f.id), etiquetas: etiquetasDe(perfisDoFornecedor(f)),
    })),
  ];
}
/** Quem é só fornecedor não tem histórico de cadastro: o rastro da junção fica nas observações dele, com esta frase */
export const MARCA_JUNTADO = "Juntado ao cadastro";

export async function buscarParecidos(empresaId: string, ve: Ve, novo: DadosParaComparar, excetoChave?: string | null): Promise<Parecido[]> {
  return parecidosCom(novo, await cadastrosParaComparar(empresaId, ve), excetoChave);
}

export interface LinhaRepetida { chave: string; nome: string; razao: string | null; documento: string | null; telefone: string | null; email: string | null; ativo: boolean; etiquetas: string[]; href: string }
export interface GrupoNaTela extends Omit<GrupoRepetido, "chaves"> { cadastros: LinhaRepetida[] }

export async function listarRepetidos(empresaId: string, ve: Ve): Promise<{ repetidos: GrupoNaTela[]; filiais: GrupoNaTela[] }> {
  const todos = await cadastrosParaComparar(empresaId, ve);
  const por = new Map(todos.map((c) => [c.chave, c]));
  const naTela = (g: GrupoRepetido): GrupoNaTela => ({
    motivos: g.motivos,
    cadastros: g.chaves.map((k) => {
      const c = por.get(k)!;
      return { chave: c.chave, nome: c.exibido, razao: c.nome !== c.exibido ? c.nome : null, documento: c.documento ?? null, telefone: c.telefone || c.celular || null, email: c.email ?? null, ativo: c.ativo, etiquetas: c.etiquetas, href: c.href };
    }),
  });
  const { repetidos, filiais } = gruposRepetidos(todos);
  return { repetidos: repetidos.map(naTela), filiais: filiais.map(naTela) };
}
