/**
 * O cadastro só de fornecedor (sem cliente ligado) gravado pelo formulário único da tela Clientes e fornecedores.
 * Grava em `fornecedores` o cadastro completo (23/12, como no Conta Azul: endereço e informações fiscais também); a
 * etiqueta Cliente marcada no mesmo formulário vai para /api/clientes com o `fornecedorId` (cria o cliente e liga, sem
 * repetir).
 */
import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { marcadoresValidos } from "@/lib/clientes/marcadores-server";
import { digitos } from "@/lib/documento";
import { erroDocumentoCliente } from "@/lib/clientes/documento-server";
import { cadastroComMesmoDocumento, msgCadastroExistente } from "@/lib/clientes/cadastro-existente-server";
import { erroNoCampo, errosNosCampos } from "@/lib/forms/erros-server";
import { caixaEmail, caixaEndereco, caixaNome } from "@/lib/texto/zod";
import { CODIGO_CADASTRO_MAX, dataCivilOpcional, textoCurtoOpcional } from "@/lib/validations";
import { erroCodigoRepetido } from "@/lib/clientes/codigo-server";
import { comCodigoIbge } from "@/lib/municipios/municipios-server";

/** Os contatos do cadastro (os mesmos campos dos do cliente, sem o portal) */
const contatoSchema = z.object({
  nome: z.string().trim().min(1, "Informe o nome do contato.").max(200),
  cargo: textoCurtoOpcional(120),
  tipo: z.enum(["FINANCEIRO", "OPERACIONAL", "TECNICO", "DIRETORIA", "CONTRATUAL", "OUTRO"]).default("OUTRO"),
  telefone: textoCurtoOpcional(30),
  whatsapp: textoCurtoOpcional(30),
  email: z.string().trim().max(200).email("E-mail inválido: confira o endereço.").or(z.literal("")).optional().nullable(),
  principal: z.boolean().default(false),
});

export const fornecedorAvulsoSchema = z.object({
  nome: z.string().trim().min(1, "Nome é obrigatório.").max(200),
  tipoPessoa: z.enum(["FISICA", "JURIDICA", "ESTRANGEIRA"]).default("JURIDICA"),
  cpfCnpj: z.string().trim().max(40).optional().default(""),
  telefone: z.string().trim().max(30).optional().nullable(),
  email: z.string().trim().max(200).email("E-mail inválido: confira o endereço.").or(z.literal("")).optional().nullable(),
  observacoes: z.string().trim().max(2000).optional().nullable(),
  codigo: textoCurtoOpcional(CODIGO_CADASTRO_MAX),
  rg: textoCurtoOpcional(20),
  dataNascimento: dataCivilOpcional,
  razaoSocial: textoCurtoOpcional(200),
  celular: textoCurtoOpcional(30),
  pais: textoCurtoOpcional(60),
  inscricaoEstadual: textoCurtoOpcional(40),
  indicadorInscricaoEstadual: z.preprocess((v) => (v === "" ? null : v), z.enum(["CONTRIBUINTE", "ISENTO", "NAO_CONTRIBUINTE"]).nullish()),
  inscricaoMunicipal: textoCurtoOpcional(40),
  cep: textoCurtoOpcional(10),
  endereco: textoCurtoOpcional(200),
  numero: textoCurtoOpcional(30),
  complemento: textoCurtoOpcional(200),
  bairro: textoCurtoOpcional(200),
  cidade: textoCurtoOpcional(200),
  estado: textoCurtoOpcional(2),
  contatos: z.array(contatoSchema).max(50).optional(),
  marcadorIds: z.array(z.string().min(1)).max(50).optional(),
});
/** Os campos de endereço, com maiúsculas e minúsculas arrumadas como no cadastro do cliente */
const ENDERECO = ["endereco", "complemento", "bairro", "cidade"] as const;

export interface PartesDoFornecedor { contatos?: Omit<Prisma.FornecedorContatoCreateManyInput, "empresaId" | "fornecedorId">[]; marcadorIds?: string[] }

/** Grava os contatos e os marcadores do cadastro só de fornecedor: a lista inteira de uma vez. Sem a lista no corpo, nada muda */
export async function gravarPartesDoFornecedor(tx: Prisma.TransactionClient, empresaId: string, fornecedorId: string, { contatos, marcadorIds }: PartesDoFornecedor) {
  if (contatos) {
    await tx.fornecedorContato.deleteMany({ where: { fornecedorId, empresaId } });
    if (contatos.length) await tx.fornecedorContato.createMany({ data: contatos.map((c) => ({ ...c, empresaId, fornecedorId })) });
  }
  if (marcadorIds) {
    await tx.fornecedorMarcadorVinculo.deleteMany({ where: { fornecedorId, empresaId, marcadorId: { notIn: marcadorIds } } });
    if (marcadorIds.length) await tx.fornecedorMarcadorVinculo.createMany({ data: marcadorIds.map((marcadorId) => ({ empresaId, fornecedorId, marcadorId })), skipDuplicates: true });
  }
}

/** Valida e monta os dados; devolve a resposta de erro (campo certo) quando não passa */
export async function dadosFornecedorAvulso(empresaId: string, corpo: unknown, exceto?: string) {
  const parsed = fornecedorAvulsoSchema.safeParse(corpo);
  if (!parsed.success) {
    const campos: Record<string, string> = {};
    for (const i of parsed.error.issues) campos[String(i.path[0] ?? "nome")] ??= i.message;
    return { resposta: errosNosCampos(campos) };
  }
  const v = parsed.data;
  // O documento é opcional no fornecedor (há fornecedor sem CNPJ); informado, precisa ser válido
  if (v.cpfCnpj) {
    const erro = erroDocumentoCliente(v.tipoPessoa, v.cpfCnpj);
    if (erro) return { resposta: erroNoCampo("cpfCnpj", erro) };
    const existente = await cadastroComMesmoDocumento(empresaId, v.cpfCnpj, exceto ? { tipo: "fornecedor", id: exceto } : undefined);
    if (existente) return { resposta: NextResponse.json({ erro: msgCadastroExistente(existente), campos: { cpfCnpj: msgCadastroExistente(existente) }, existente }, { status: 409 }) };
  }
  const repetido = v.codigo ? await erroCodigoRepetido(empresaId, v.codigo, exceto ? { tipo: "fornecedor", id: exceto } : undefined) : null;
  if (repetido) return { resposta: erroNoCampo("codigo", repetido) };
  const d = digitos(v.cpfCnpj);
  // Sem o campo no corpo (undefined), o valor gravado fica como está
  const { nome: _n, tipoPessoa: _t, cpfCnpj: _c, telefone: _f, email: _e, observacoes: _o, contatos, marcadorIds, ...completo } = v;
  for (const k of ENDERECO) if (completo[k]) completo[k] = caixaEndereco(completo[k]!);
  if (completo.razaoSocial) completo.razaoSocial = caixaNome(completo.razaoSocial);
  const marcadoresOk = marcadorIds && (await marcadoresValidos(empresaId, marcadorIds, exceto));
  if (marcadoresOk === null) return { resposta: NextResponse.json({ erro: "Marcador inválido. Escolha outro." }, { status: 400 }) };
  return {
    partes: {
      contatos: contatos?.map((c) => ({ ...c, nome: caixaNome(c.nome), cargo: c.cargo ? caixaNome(c.cargo) : null, email: c.email ? caixaEmail(c.email) : null })),
      marcadorIds: marcadoresOk,
    } satisfies PartesDoFornecedor,
    dados: {
      ...(await comCodigoIbge(completo)),
      pais: v.tipoPessoa === "ESTRANGEIRA" ? completo.pais : completo.pais === undefined ? undefined : null,
      nome: caixaNome(v.nome), documento: v.tipoPessoa === "ESTRANGEIRA" ? (v.cpfCnpj || null) : d.length === 11 || d.length === 14 ? d : null,
      telefone: v.telefone?.trim() || null, email: v.email ? caixaEmail(v.email.trim()) : null, observacoes: v.observacoes?.trim() || null,
    },
  };
}
