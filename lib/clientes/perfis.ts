/**
 * CADASTRO ÚNICO COM PERFIS (Frente F, item 5; tela única desde 22/12, decisão do Edione): uma lista só, "Clientes e
 * fornecedores", com as etiquetas Cliente e Fornecedor (a Transportadora saiu de todas as telas; a coluna
 * clientes.perfil_transportadora fica no banco, sem uso). As tabelas continuam separadas, sem copiar dado:
 *  - o cadastro com a etiqueta Cliente (ou que já foi cliente) é uma linha de `clientes`; a etiqueta é
 *    clientes.perfil_cliente (padrão true: todo cadastro de hoje continua Cliente);
 *  - a etiqueta Fornecedor é o fornecedor LIGADO a ele (fornecedores.cliente_id) com fornecedores.perfil_fornecedor;
 *  - quem existe só como fornecedor (sem cliente ligado) é uma linha de `fornecedores` e aparece na mesma lista.
 * Desmarcar uma etiqueta só muda a coluna dela: o cadastro, a ligação, as contas e o histórico ficam.
 * Regras puras aqui; o banco em perfis-server.ts.
 */
import type { Acao } from "@/lib/permissoes";
import { plural } from "@/lib/texto/plural";

export type IdPerfil = "cliente" | "fornecedor";
export const PERFIS: readonly { id: IdPerfil; rotulo: string }[] = [
  { id: "cliente", rotulo: "Cliente" },
  { id: "fornecedor", rotulo: "Fornecedor" },
];
export const rotuloPerfil = (p: IdPerfil) => (p === "cliente" ? "Cliente" : "Fornecedor");

export interface Perfis { cliente: boolean; fornecedor: boolean }

/** Os perfis de uma linha de `clientes` (o fornecedor ligado, se houver, com a etiqueta dele) */
export function perfisDoCliente(c: { perfilCliente?: boolean | null; fornecedor?: { perfilFornecedor?: boolean | null } | null }): Perfis {
  return { cliente: c.perfilCliente !== false, fornecedor: !!c.fornecedor && c.fornecedor.perfilFornecedor !== false };
}
/** Os perfis de um fornecedor SEM cliente ligado */
export const perfisDoFornecedor = (f: { perfilFornecedor?: boolean | null }): Perfis => ({ cliente: false, fornecedor: f.perfilFornecedor !== false });

/**
 * O texto da coluna "Tipo" da lista (retorno do Edione, 22/12: discreto, texto simples, só o que vale):
 * "Cliente", "Fornecedor" ou "Cliente e fornecedor".
 */
export function textoDoTipo(p: Perfis): string {
  if (p.cliente && p.fornecedor) return "Cliente e fornecedor";
  return p.fornecedor ? "Fornecedor" : "Cliente";
}

/** As etiquetas marcadas, na ordem da tela */
export const etiquetasDe = (p: Perfis) => PERFIS.filter((x) => p[x.id]).map((x) => x.rotulo);

/** CPF/CNPJ não é obrigatório no cadastro: o boleto pede na hora de emitir */
export const MSG_BOLETO_SEM_DOCUMENTO = "Informe o CPF/CNPJ do cliente para emitir o boleto.";

export const MSG_UM_PERFIL = "Marque pelo menos um: Cliente ou Fornecedor.";

/** Tirar uma etiqueta com conta em aberto: a tela pergunta antes (as contas continuam) */
export function avisoContasEmAberto(perfil: IdPerfil, n: number, nome?: string): string {
  const contas = perfil === "cliente" ? plural(n, "conta a receber", "contas a receber") : plural(n, "conta a pagar", "contas a pagar");
  return `${nome ? `${nome} tem` : "Tem"} ${contas} em aberto. A etiqueta ${rotuloPerfil(perfil)} sai, e as contas continuam.`;
}

/**
 * Quem VÊ fornecedores: as mesmas permissões de "listar" do cadastro de fornecedores (lib/cadastros/registro.ts;
 * teste em cadastro-unico.test.ts). A tela única não abre fornecedor para quem não o via antes.
 */
export const VER_FORNECEDORES: readonly [string, Acao][] = [
  ["financeiro", "visualizar"], ["configuracoes", "visualizar"], ["compras", "visualizar"], ["ordens", "editar"], ["orcamentos", "editar"],
];
type Pode = (modulo: string, acao: Acao) => boolean;
export const podeVerFornecedores = (pode: Pode) => VER_FORNECEDORES.some(([m, a]) => pode(m, a));
export const podeVerClientes = (pode: Pode) => pode("clientes", "visualizar");

/**
 * Quem marca ou desmarca a etiqueta Fornecedor (e grava o cadastro só de fornecedor): quem grava fornecedores
 * (Financeiro › Fluxo de caixa ou Configurações › gerenciar), como no cadastro de Fornecedores.
 */
export const podePerfilFornecedor = (pode: Pode) => pode("financeiro", "fluxoCaixa") || pode("configuracoes", "gerenciar");

/** As abas da lista única (?perfil=), com a contagem de cada uma */
export const ABAS_PERFIL = { todos: "Todos", clientes: "Clientes", fornecedores: "Fornecedores" } as const;
export type AbaPerfil = keyof typeof ABAS_PERFIL;

/** A aba (?perfil=) é navegação, não filtro: não é lembrada nem restaurada, para o menu Clientes abrir sempre em Clientes. */
export const NAVEGACAO_CLIENTES = ["perfil"] as const;

/**
 * A aba pedida, dentro do que a pessoa vê. Sem nada: Clientes (o menu Clientes e todo link antigo para /clientes);
 * quem só vê fornecedores fica em Fornecedores. Links antigos do filtro (?perfil=fornecedor) também valem.
 */
export function abaPerfil(v: string | null | undefined, ve: { clientes: boolean; fornecedores: boolean }): AbaPerfil {
  const pedida = v === "fornecedor" ? "fornecedores" : v;
  if (!ve.fornecedores) return "clientes";
  if (!ve.clientes) return "fornecedores";
  return pedida === "todos" || pedida === "fornecedores" ? pedida : "clientes";
}

/** As abas que a pessoa vê (quem vê só um lado fica só com ele, sem "Todos") */
export function abasVisiveis(ve: { clientes: boolean; fornecedores: boolean }): AbaPerfil[] {
  if (ve.clientes && ve.fornecedores) return ["todos", "clientes", "fornecedores"];
  return ve.clientes ? ["clientes"] : ["fornecedores"];
}

/** O recorte de `clientes` para a aba (e o que a pessoa vê): Prisma where */
export function whereClientesDaAba(aba: AbaPerfil, ve: { clientes: boolean; fornecedores: boolean }): Record<string, unknown> {
  const comFornecedor = { fornecedor: { is: { perfilFornecedor: true } } };
  // "not false": só sai de Clientes quem teve a etiqueta desmarcada (todo cadastro atual continua Cliente)
  if (aba === "clientes" || !ve.fornecedores) return { perfilCliente: { not: false } };
  if (aba === "fornecedores" || !ve.clientes) return comFornecedor;
  return { OR: [{ perfilCliente: { not: false } }, comFornecedor] };
}

/** Entram os fornecedores sem cliente ligado? Só nas abas Todos e Fornecedores, para quem vê fornecedores */
export const abaTemFornecedoresAvulsos = (aba: AbaPerfil, ve: { fornecedores: boolean }) => ve.fornecedores && aba !== "clientes";

/** O endereço da lista na aba (o menu Fornecedores e o endereço antigo /financeiro/fornecedores abrem aqui) */
export const hrefAba = (aba: AbaPerfil) => (aba === "clientes" ? "/clientes" : `/clientes?perfil=${aba}`);
/** O id de quem existe só como fornecedor na seleção da tela única ("f:<id>"); null para o id de um cliente */
export const idDoAvulso = (chave: string) => (chave.startsWith("f:") ? chave.slice(2) : null);
export const chaveDoAvulso = (id: string) => `f:${id}`;
/** O cadastro de quem existe só como fornecedor abre no mesmo formulário */
export const hrefFornecedorAvulso = (id: string) => `/clientes/fornecedor/${id}`;
/** Novo cadastro já com a etiqueta da aba */
/** A situação dos cadastros na lista (?inativos=): as partes da faixa, com a contagem de cada uma, como no Conta Azul */
export type SituacaoCadastro = "ativo" | "inativo" | "todos";
export const situacaoDaLista = (inativos: string | null | undefined): SituacaoCadastro => (inativos === "1" ? "inativo" : inativos === "todos" ? "todos" : "ativo");
export const PARAM_SITUACAO: Record<SituacaoCadastro, string | null> = { ativo: null, inativo: "1", todos: "todos" };
export const hrefNovoCadastro = (aba: AbaPerfil) => (aba === "fornecedores" ? "/clientes/novo?perfil=fornecedor" : "/clientes/novo");

/** O que a tela mostra depois de salvar o perfil Fornecedor */
export type ResultadoPerfil =
  | { acao: "nada" }
  | { acao: "ligado-existente"; fornecedorId: string; nome: string }
  | { acao: "criado"; fornecedorId: string }
  | { acao: "religado"; fornecedorId: string }
  | { acao: "desligado"; fornecedorId: string }
  | { acao: "recusado"; motivo: string };

export function avisoDoPerfil(r: ResultadoPerfil): string | null {
  switch (r.acao) {
    case "ligado-existente": return `Já havia o fornecedor ${r.nome} com este CPF/CNPJ: o cadastro foi ligado a ele, sem criar outro.`;
    case "criado": return "Etiqueta Fornecedor marcada.";
    case "religado": return "Etiqueta Fornecedor marcada.";
    case "desligado": return "Etiqueta Fornecedor desmarcada. As contas a pagar continuam.";
    case "recusado": return r.motivo;
    default: return null;
  }
}
