/**
 * O local em dobro: o "Principal", criado com o cliente a partir do endereço dele, e o mesmo lugar cadastrado de novo com
 * o nome de verdade ("Matriz"). Regra PURA: quem é o mesmo lugar, quem fica e o que passa para quem fica.
 */
import { mesmoEndereco } from "@/lib/clientes/endereco-principal";

const chave = (v: unknown) => (typeof v === "string" ? v : "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");

export interface EnderecoLocal { logradouro?: string | null; numero?: string | null; complemento?: string | null; bairro?: string | null; cidade?: string | null; cep?: string | null }

/** O nome que o Frivo dá ao local criado com o cliente: ninguém escolheu este nome */
export const nomeAutomatico = (nome: string | null | undefined) => chave(nome) === "principal";

/** Preenchido nos dois e diferente: não é o mesmo lugar (a sala 3 e a sala 5 do mesmo prédio são dois locais) */
const divergem = (a: unknown, b: unknown) => !!chave(a) && !!chave(b) && chave(a) !== chave(b);

/**
 * O mesmo lugar? Rua (ou CEP) e número iguais, sem cidade, CEP nem complemento que digam o contrário. Sem número, só com
 * a rua E o CEP iguais: "Rua das Acácias, s/n" sozinho não prova nada.
 */
export function mesmoLugar(a: EnderecoLocal, b: EnderecoLocal): boolean {
  if (!mesmoEndereco(a, { endereco: b.logradouro, numero: b.numero, cep: b.cep })) return false;
  if (divergem(a.cidade, b.cidade) || divergem(a.cep, b.cep) || divergem(a.complemento, b.complemento)) return false;
  if (chave(a.numero) && chave(a.numero) !== "sn") return true;
  return !!chave(a.logradouro) && chave(a.logradouro) === chave(b.logradouro) && !!chave(a.cep) && chave(a.cep) === chave(b.cep);
}

/** Os campos que passam do local que sai para o que fica, só onde o que fica está vazio */
export const CAMPOS_QUE_PASSAM = [
  "logradouro", "numero", "complemento", "bairro", "cidade", "estado", "codigoIbge", "cep", "telefone", "observacoes",
  "cnpj", "razaoSocial", "nomeFantasia", "contatoResponsavelId", "exigePedido",
] as const;
export type CampoQuePassa = (typeof CAMPOS_QUE_PASSAM)[number];
type Local = { id: string; nome: string } & Partial<Record<CampoQuePassa, string | null>>;

/** Quem fica: o que tem registros (OS, equipamentos, contratos). Os dois com registros: ninguém sai, a pessoa decide */
export function planoDeJuncao(principal: Local, outro: Local, usos: { principal: number; outro: number }): { fica: "principal" | "outro"; dados: Record<string, string | boolean> } | null {
  if (usos.principal && usos.outro) return null;
  const fica = usos.principal ? principal : outro, sai = usos.principal ? outro : principal;
  const dados: Record<string, string | boolean> = {};
  for (const c of CAMPOS_QUE_PASSAM) { const v = sai[c]; if (v && !fica[c]) dados[c] = v; }
  // O nome escolhido por alguém vale mais que o "Principal" automático; o que fica é sempre o principal do cliente
  if (fica === principal) dados.nome = outro.nome; else dados.principal = true;
  return { fica: fica === principal ? "principal" : "outro", dados };
}
