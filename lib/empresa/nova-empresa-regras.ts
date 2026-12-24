/**
 * Nova empresa (/admin/empresas): a regra do formulário, PURA — a mesma no navegador (todos os erros de uma vez, cada
 * um no seu campo, antes de ir ao servidor) e na API (que confere de novo e devolve todos, QA-13).
 */
import { z } from "zod";
import { cnpjValido } from "@/lib/documento";
import { problemaSenha } from "@/lib/acesso/senha";

export const novaEmpresaSchema = z.object({
  razaoSocial: z.string().trim().min(2, "Informe a razão social.").max(200),
  nomeFantasia: z.string().trim().max(200).optional().nullable(),
  cnpj: z.string().trim().refine(cnpjValido, "CNPJ inválido: confira os dígitos."),
  email: z.string().trim().toLowerCase().email("E-mail da empresa inválido: confira o endereço.").max(200),
  telefone: z.string().trim().max(40).optional().nullable(),
  admin: z.object({
    nome: z.string().trim().min(2, "Informe o nome do administrador.").max(120),
    email: z.string().trim().toLowerCase().email("E-mail do administrador inválido: confira o endereço.").max(200),
    senha: z.string().superRefine((s, ctx) => { const p = problemaSenha(s); if (p) ctx.addIssue({ code: "custom", message: p }); }),
  }).strict(),
}).strict();

export type NovaEmpresa = z.infer<typeof novaEmpresaSchema>;

/** Os erros do zod por campo (o nome é o caminho: "cnpj", "admin.senha"…), o primeiro de cada um. */
export function errosDaNovaEmpresa(dados: unknown): Record<string, string> {
  const r = novaEmpresaSchema.safeParse(dados);
  if (r.success) return {};
  const campos: Record<string, string> = {};
  for (const i of r.error.issues) {
    const nome = i.path.join(".") || "geral";
    if (!campos[nome]) campos[nome] = i.message;
  }
  return campos;
}
