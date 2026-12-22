/**
 * Cadastro público da empresa (/teste-gratis): as regras PURAS, as mesmas no navegador (todos os erros de uma vez, cada
 * um no seu campo) e na API (que confere de novo).
 */
import { z } from "zod";
import { cnpjValido, digitos } from "@/lib/documento";

/** O link de confirmação vale 24 horas e é de uso único. */
export const VALIDADE_LINK_HORAS = 24;
/** Formulário enviado em menos de 4 s desde que a página abriu: robô. O pedido some sem resposta diferente. */
export const TEMPO_MINIMO_MS = 4_000;
/** O carimbo do formulário vale 6 horas (quem deixou a aba aberta além disso recarrega a página). */
export const VALIDADE_CARIMBO_MS = 6 * 60 * 60_000;
/** Teto de pedidos por dia, somando todo mundo: contra cadastro em massa de muitos IPs. */
export const LIMITE_PEDIDOS_DIA = 100;

export const MSG_CNPJ_JA_CADASTRADO = "Esta empresa já usa o Frivo. Peça o acesso ao administrador dela.";
export const MSG_CNPJ_NAO_ATIVO = "O CNPJ não está ativo na Receita Federal.";
export const MSG_LIMITE_DIA = "Muitos cadastros hoje. Tente de novo amanhã ou fale com o Frivo.";
export const MSG_FORMULARIO_VENCIDO = "O formulário ficou muito tempo aberto. Recarregue a página e envie de novo.";
export const MSG_EMAIL_NAO_ENVIADO = "Não foi possível enviar o e-mail de confirmação agora. Tente de novo em instantes.";
export const MSG_LINK_INVALIDO = "Link inválido. Faça o cadastro de novo.";
export const MSG_LINK_VENCIDO = "O link venceu. Faça o cadastro de novo para receber outro.";
export const MSG_LINK_USADO = "Este link já foi usado. Entre com o e-mail e a senha criados.";

const texto = (max: number) => z.string().trim().max(max);
const opcional = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => v || null);

export const cadastroSchema = z.object({
  cnpj: z.string().trim().refine(cnpjValido, "CNPJ inválido.").transform(digitos),
  razaoSocial: texto(200).min(2, "Informe a razão social."),
  nomeFantasia: opcional(200),
  emailEmpresa: texto(200).toLowerCase().email("E-mail da empresa inválido."),
  telefone: opcional(40),
  nome: texto(120).min(2, "Informe o nome do responsável."),
  email: texto(200).toLowerCase().email("E-mail de acesso inválido."),
  planoId: z.string().trim().min(1, "Escolha o plano."),
  cupom: opcional(30).transform((v) => (v ? v.replace(/\s+/g, "").toUpperCase() : null)),
  aceite: z.literal(true, { errorMap: () => ({ message: "Aceite os termos de uso e a política de privacidade." }) }),
  /** Campo escondido: gente não vê nem preenche; robô preenche. */
  site: z.string().max(200).optional().nullable(),
  /** Quando a página abriu, assinado pelo servidor (lib/cadastro-publico/servidor › carimboDoFormulario). */
  carimbo: z.string().max(200).optional().nullable(),
}).strict();

export type DadosCadastro = z.infer<typeof cadastroSchema>;

/** Os erros por campo (o primeiro de cada um), para a tela marcar todos de uma vez. */
export function errosDoCadastro(dados: unknown): Record<string, string> {
  const r = cadastroSchema.safeParse(dados);
  if (r.success) return {};
  const campos: Record<string, string> = {};
  for (const i of r.error.issues) {
    const nome = i.path.join(".") || "geral";
    if (!campos[nome]) campos[nome] = i.message;
  }
  return campos;
}

/** A situação cadastral que a Receita devolveu: vazia (o provedor não disse) ou ATIVA passa. */
export const situacaoAceita = (situacao: string | null | undefined) => !situacao?.trim() || /^ativa$/i.test(situacao.trim());

/** O e-mail mascarado na tela de "enviamos o link" (quem olha por cima do ombro não lê o endereço inteiro). */
export function mascararEmail(email: string): string {
  const [u, d] = email.split("@");
  if (!d) return email;
  return `${u.slice(0, 2)}${"•".repeat(Math.max(1, Math.min(6, u.length - 2)))}@${d}`;
}
