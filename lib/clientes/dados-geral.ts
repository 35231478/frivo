/**
 * Os dados do cliente que se editam direto na Geral, como no Field (linha 112): nome, CPF/CNPJ, telefone, celular, e-mail
 * e observações. Função pura: a tela mostra e o PATCH /api/clientes/[id] recebe só o que mudou.
 */
import { formatoDoDocumento, validarFormato, type ErrosDeCampo, type Formato } from "@/lib/forms/erros";
import { formatarCpfCnpj, formatarTelefone } from "@/lib/utils";

export const CAMPOS_DA_GERAL = ["nome", "cpfCnpj", "telefone", "celular", "email", "observacoes"] as const;
export type CampoDaGeral = (typeof CAMPOS_DA_GERAL)[number];
export type ValoresDaGeral = Record<CampoDaGeral, string>;

export interface ClienteDaGeral {
  tipoPessoa?: string | null; nome: string; nomeFantasia?: string | null; cpfCnpj?: string | null;
  telefone?: string | null; celular?: string | null; email?: string | null; observacoes?: string | null;
}

/** O nome da Geral é o que aparece no sistema: o fantasia (sem ele, a razão social); na pessoa física, o nome completo */
const nomeDaGeral = (c: ClienteDaGeral) => (c.tipoPessoa === "FISICA" ? c.nome : c.nomeFantasia?.trim() || c.nome);

/** O número como a tela mostra: com DDD formatado quando tem 10 ou 11 dígitos; senão, como foi gravado */
function telefoneDaTela(v: string | null | undefined): string {
  const t = (v ?? "").trim();
  const d = t.replace(/\D/g, "");
  return d.length === 10 || d.length === 11 ? formatarTelefone(d) : t;
}

export function documentoDaGeral(tipoPessoa: string | null | undefined): { rotulo: string; formato?: Formato } {
  if (tipoPessoa === "ESTRANGEIRA") return { rotulo: "Documento" };
  return { rotulo: tipoPessoa === "FISICA" ? "CPF" : "CNPJ", formato: formatoDoDocumento(tipoPessoa) };
}

export function valoresDaGeral(c: ClienteDaGeral): ValoresDaGeral {
  const doc = c.cpfCnpj?.trim() ?? "";
  return {
    nome: nomeDaGeral(c).trim(), cpfCnpj: doc && c.tipoPessoa !== "ESTRANGEIRA" ? formatarCpfCnpj(doc) : doc,
    telefone: telefoneDaTela(c.telefone), celular: telefoneDaTela(c.celular), email: c.email?.trim() ?? "", observacoes: c.observacoes?.trim() ?? "",
  };
}

/** Só o que mudou, sem contar espaço nas pontas */
export function camposMudados(antes: ValoresDaGeral, depois: ValoresDaGeral): Partial<ValoresDaGeral> {
  return Object.fromEntries(CAMPOS_DA_GERAL.filter((c) => antes[c].trim() !== depois[c].trim()).map((c) => [c, depois[c].trim()]));
}

/** O corpo do PATCH: na empresa e no estrangeiro, o nome da Geral é o fantasia (a razão social é dado fiscal: só no cadastro completo) */
export function corpoDaGeral(tipoPessoa: string | null | undefined, mudancas: Partial<ValoresDaGeral>): Record<string, string> {
  const { nome, ...resto } = mudancas;
  return { ...resto, ...(nome === undefined ? {} : tipoPessoa === "FISICA" ? { nome } : { nomeFantasia: nome }) };
}

/** O que a tela confere antes de enviar; o servidor confere de novo e olha o documento repetido */
export function errosDaGeral(tipoPessoa: string | null | undefined, mudancas: Partial<ValoresDaGeral>): ErrosDeCampo {
  const erros: ErrosDeCampo = {};
  if (mudancas.nome !== undefined && mudancas.nome.length < 2) erros.nome = "Informe o nome, com pelo menos 2 letras.";
  const conferir = (campo: CampoDaGeral, formato?: Formato) => {
    const v = mudancas[campo];
    const msg = formato && v ? validarFormato(formato, v) : null;
    if (msg) erros[campo] = msg;
  };
  conferir("cpfCnpj", documentoDaGeral(tipoPessoa).formato);
  conferir("telefone", "telefone"); conferir("celular", "telefone"); conferir("email", "email");
  return erros;
}
