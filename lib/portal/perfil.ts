/**
 * PC2-15: "Minha conta" no portal. O próprio contato vê e corrige os dados dele (nome, cargo, telefone e WhatsApp) e
 * troca a senha sem depender da empresa. O e-mail é o login: muda só pela empresa (a ficha do cliente), para ninguém
 * tirar o acesso de si mesmo por engano nem trocar o login de outro.
 */
import { z } from "zod";
import { caixaNome } from "@/lib/texto/zod";

export const ROTA_PERFIL_PORTAL = "/portal/perfil";
export const API_PERFIL_PORTAL = "/api/portal/perfil";

export const TITULO_PERFIL = "Minha conta";
export const SECAO_DADOS = "Seus dados";
export const SECAO_ACESSO = "Acesso";
export const SECAO_AVISOS = "Avisos por e-mail";
export const SECAO_SENHA = "Trocar a senha";
export const AJUDA_EMAIL = "O e-mail é o acesso ao portal. Para trocar, fale com a empresa.";
export const MSG_DADOS_SALVOS = "Dados salvos.";
export const MSG_SENHA_TROCADA = "Senha trocada. As outras sessões abertas com a senha antiga foram encerradas.";

const NOME_MIN = 3;
const NOME_MAX = 120;
const CARGO_MAX = 80;

/** Telefone: só os dígitos, com DDD (10 ou 11). Vazio = sem telefone */
export function telefoneDoPerfil(v: string | null | undefined): string | null | false {
  const d = (v ?? "").replace(/\D/g, "").replace(/^0+/, "").replace(/^55(?=\d{10,11}$)/, "");
  if (!d) return null;
  return d.length === 10 || d.length === 11 ? d : false;
}

const telefone = (rotulo: string) =>
  z.string().max(30).optional().nullable().transform((v, ctx) => {
    const t = telefoneDoPerfil(v);
    if (t === false) { ctx.addIssue({ code: "custom", message: `${rotulo} com DDD, como (62) 99999-0000.` }); return z.NEVER; }
    return t;
  });

/** O que o contato pode mudar em si mesmo (nada de e-mail, papel, locais, permissões ou id: .strict recusa) */
export const perfilSchema = z.object({
  nome: z.string().trim().min(NOME_MIN, "Informe o seu nome.").max(NOME_MAX, "Nome longo demais.").transform(caixaNome),
  cargo: z.string().trim().max(CARGO_MAX, "Cargo longo demais.").optional().nullable().transform((v) => (v ? caixaNome(v) : null)),
  telefone: telefone("Telefone"),
  whatsapp: telefone("WhatsApp"),
}).strict();

export type DadosDoPerfil = z.infer<typeof perfilSchema>;

/** As mensagens da troca de senha: no 1º acesso a senha é a "recebida"; na Minha conta, a "atual" */
export function textosDaSenha(primeiroAcesso: boolean) {
  const qual = primeiroAcesso ? "recebida" : "atual";
  return {
    informe: `Informe a senha ${qual}.`,
    incorreta: `Senha ${qual} incorreta.`,
    diferente: `A nova senha precisa ser diferente da ${qual}.`,
    bloqueio: (minutos: number) => `Muitas tentativas com a senha ${qual} errada. Aguarde ${minutos} min e tente de novo.`,
  };
}
