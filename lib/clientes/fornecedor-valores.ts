/** O cadastro só de fornecedor como o formulário da tela única o abre: a tela e a conferência de duas pessoas usam o mesmo */
import { formatarCpfCnpj, formatarTelefone } from "@/lib/utils";

/** O tipo de pessoa pelo documento gravado no fornecedor (11 dígitos: CPF; 14: CNPJ; outro texto: estrangeiro) */
export function tipoDoDocumento(doc: string | null): "FISICA" | "JURIDICA" | "ESTRANGEIRA" {
  const d = (doc ?? "").replace(/\D/g, "");
  return d.length === 11 ? "FISICA" : d.length === 14 || !doc?.trim() ? "JURIDICA" : "ESTRANGEIRA";
}

type Gravado = { nome: string; documento: string | null; telefone: string | null; celular: string | null; dataNascimento: Date | null;
  contatos?: { nome: string; cargo: string | null; tipo: string; telefone: string | null; whatsapp: string | null; email: string | null; principal: boolean }[]; marcadores?: { marcadorId: string }[] } & Record<string, unknown>;
const IGUAIS = ["email", "observacoes", "codigo", "rg", "pais", "razaoSocial", "inscricaoEstadual", "indicadorInscricaoEstadual", "inscricaoMunicipal", "cep", "endereco", "numero", "complemento", "bairro", "cidade", "estado"] as const;

/** O que está gravado, no formato em que a tela manda (documento e telefone com máscara, data como dia) */
export function valoresDoFormulario(f: Gravado): Record<string, unknown> {
  const tipoPessoa = tipoDoDocumento(f.documento);
  return {
    ...Object.fromEntries(IGUAIS.map((c) => [c, f[c] ?? ""])),
    nome: f.nome, tipoPessoa, cpfCnpj: tipoPessoa === "ESTRANGEIRA" ? f.documento ?? "" : formatarCpfCnpj(f.documento ?? ""),
    telefone: f.telefone ? formatarTelefone(f.telefone) : "", celular: f.celular ? formatarTelefone(f.celular) : "",
    dataNascimento: f.dataNascimento ? f.dataNascimento.toISOString().slice(0, 10) : "",
    ...(f.contatos && { contatos: f.contatos.map((c) => ({ nome: c.nome, cargo: c.cargo ?? "", tipo: c.tipo, telefone: c.telefone ?? "", whatsapp: c.whatsapp ?? "", email: c.email ?? "", principal: c.principal })) }),
    ...(f.marcadores && { marcadorIds: f.marcadores.map((m) => m.marcadorId) }),
  };
}
