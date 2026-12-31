/**
 * O local em dobro: o "Principal", criado com o cliente a partir do endereço dele, e o mesmo lugar cadastrado de novo com
 * o nome de verdade ("Matriz"). Regra PURA: quem é o mesmo lugar, quem fica e o que passa para quem fica.
 */
import { mesmoEndereco } from "@/lib/clientes/endereco-principal";
import { compararNomes, nomeComparavel, nomesDe } from "@/lib/clientes/parecidos";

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

/**
 * Quem fica: o que tem registros (OS, equipamentos, contratos). Os dois com registros: ninguém sai, a pessoa decide.
 * A exceção é o Principal em que só há contrato (`soContrato`): o contrato passa para o outro, e o Principal sai.
 */
export function planoDeJuncao(principal: Local, outro: Local, usos: { principal: number; outro: number; soContrato?: boolean }): { fica: "principal" | "outro"; dados: Record<string, string | boolean>; passaContrato: boolean } | null {
  const passaContrato = !!usos.principal && !!usos.outro && !!usos.soContrato;
  if (usos.principal && usos.outro && !passaContrato) return null;
  const ficaPrincipal = !!usos.principal && !passaContrato;
  const fica = ficaPrincipal ? principal : outro, sai = ficaPrincipal ? outro : principal;
  const dados: Record<string, string | boolean> = {};
  for (const c of CAMPOS_QUE_PASSAM) { const v = sai[c]; if (v && !fica[c]) dados[c] = v; }
  // O nome escolhido por alguém vale mais que o "Principal" automático; o que fica é sempre o principal do cliente
  if (fica === principal) dados.nome = outro.nome; else dados.principal = true;
  return { fica: fica === principal ? "principal" : "outro", dados, passaContrato };
}

export interface LocalComNome { id: string; nome: string; clienteId: string }
export interface ClienteComNome { id: string; nome: string; nomeFantasia?: string | null }
/**
 * O local com o nome igual ou quase igual ao de OUTRO cliente ativo: pode ter sido cadastrado no cliente errado. Só para
 * conferir. O nome que também é o do próprio cliente não conta (matriz e filial com o mesmo nome).
 */
export function locaisDeOutroCliente<L extends LocalComNome, C extends ClienteComNome>(locais: readonly L[], clientes: readonly C[]): { local: L; parece: C; igual: boolean }[] {
  const nomes = clientes.map((c) => ({ c, nomes: nomesDe(c) }));
  const doCliente = new Map(nomes.map((x) => [x.c.id, x.nomes]));
  return locais.flatMap((local): { local: L; parece: C; igual: boolean }[] => {
    const n = nomeAutomatico(local.nome) ? null : nomeComparavel(local.nome);
    if (!n || doCliente.get(local.clienteId)?.some((x) => compararNomes(n, x))) return [];
    let quase: C | null = null;
    for (const x of nomes) {
      if (x.c.id === local.clienteId) continue;
      const motivos = x.nomes.map((y) => compararNomes(n, y));
      if (motivos.includes("nome")) return [{ local, parece: x.c, igual: true }];
      if (!quase && motivos.includes("nome-parecido")) quase = x.c;
    }
    return quase ? [{ local, parece: quase, igual: false }] : [];
  });
}
