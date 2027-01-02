import { juntarConfig } from "@/lib/ao-mesmo-tempo/config";
import { lerEnvioDaRota } from "@/lib/ao-mesmo-tempo/config-rota";
import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao, erroNoCampo } from "@/lib/forms/erros-server";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { normalizarCnae } from "@/lib/nfse/servico";
import { cnpjValido, digitos } from "@/lib/documento";
import { formatarCnpj, MSG_CNPJ_EM_USO } from "@/lib/empresa/criar-empresa";
import { cnpjTravado, MSG_CNPJ_TRAVADO } from "@/lib/empresa/cnpj-travado";
import { hojeBrasilia } from "@/lib/precos/tabela-vigente";
import { comCodigoIbge } from "@/lib/municipios/municipios-server";
import { sincronizarClienteDoAsaas } from "@/lib/assinatura/faturamento";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroFiscal, salvarRegimeTributario } from "@/lib/nfse/emitente-server";
import { REGIMES } from "@/lib/nfse/regras";

const textoBanco = (max: number) =>
  z.string().trim().max(max).transform((v) => v || null).optional().nullable();

/** O nome que a tela mostra, para dizer o que a outra pessoa mudou */
const ROTULOS: Record<string, string> = {
  nome: "Razão social", nomeFantasia: "Nome fantasia", cnpj: "CNPJ", email: "E-mail", telefone: "Telefone", celular: "Celular", site: "Site",
  cep: "CEP", endereco: "Endereço", numero: "Número", complemento: "Complemento", bairro: "Bairro", cidade: "Cidade", estado: "Estado",
  bancoNome: "Banco", bancoAgencia: "Agência", bancoConta: "Conta", bancoTipoConta: "Tipo da conta", bancoTitular: "Titular", pixChave: "Chave PIX",
  inscricaoEstadual: "Inscrição estadual", registroCrea: "Registro no CREA", cnaePrincipal: "CNAE principal", dataFundacao: "Data de fundação",
};
const ENDERECO = [["cep", "endereco", "numero", "complemento", "bairro", "cidade", "estado", "latitude", "longitude"]] as const;

const empresaUpdateSchema = z.object({
  // Mensagens em português: o erro cai no campo da tela (ERRO NO CAMPO)
  nome: z.string().trim().min(2, "Informe a razão social (mín. 2 letras).").max(200, "Use até 200 caracteres").optional(),
  nomeFantasia: z.string().max(200, "Use até 200 caracteres").optional(),
  cnpj: z.string().optional(),
  email: z.string().trim().email("E-mail inválido: confira o endereço.").optional(),
  telefone: z.string().optional(),
  celular: z.string().optional(),
  site: z.string().optional(),
  // Caçada PC-2: a logo NÃO entra aqui (antes aceitava qualquer texto: 4 MB em base64 ou uma URL de fora, que ia no
  // portal e nos e-mails aos clientes). Ela passa só por /api/empresa/logo, que confere o tipo pelos bytes e o tamanho
  endereco: z.string().optional(),
  numero: z.string().optional(),
  complemento: z.string().optional(),
  bairro: z.string().optional(),
  cidade: z.string().optional(),
  estado: z.string().optional(),
  cep: z.string().optional(),
  latitude: z.number().optional().nullable(),
  longitude: z.number().optional().nullable(),
  // Dados bancários (saem no orçamento do cliente). Vazio = sem o campo.
  bancoNome: textoBanco(80),
  bancoAgencia: textoBanco(20),
  bancoConta: textoBanco(30),
  bancoTipoConta: textoBanco(30),
  bancoTitular: textoBanco(120),
  pixChave: textoBanco(120),
  // Timbre do orçamento: inscrições e responsável técnico padrão (vazio = sem)
  inscricaoEstadual: textoBanco(30),
  registroCrea: textoBanco(40),
  // CF-08 (Edione, 17/12): a inscrição municipal se edita só em Dados fiscais (/api/fiscal/emitente); aqui não grava
  // CNAE principal: aceita "4321-5/00", grava os 7 dígitos (vazio = sem). Alterar exige Financeiro › Fiscal.
  cnaePrincipal: z.union([z.string(), z.number(), z.null()]).optional().transform((v, ctx) => {
    if (v === undefined) return undefined;
    const r = normalizarCnae(v);
    if (r.erro) { ctx.addIssue({ code: z.ZodIssueCode.custom, message: r.erro }); return z.NEVER; }
    return r.cnae;
  }),
  // Data de fundação (vazio = sem): um dia que existe e não futuro
  dataFundacao: z.string().trim().nullable().optional().transform((v, ctx) => {
    if (v === undefined) return undefined;
    if (!v) return null;
    const d = new Date(`${v}T00:00:00.000Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) { ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Data inválida. Confira o dia, o mês e o ano." }); return z.NEVER; }
    if (v > hojeBrasilia()) { ctx.addIssue({ code: z.ZodIssueCode.custom, message: "A data de fundação não pode ser futura. Informe hoje ou um dia anterior." }); return z.NEVER; }
    return d;
  }),
  // O que a empresa vende: decide quais inscrições a tela mostra (o número gravado não muda)
  vendeProduto: z.boolean().optional(),
  vendeServico: z.boolean().optional(),
  responsavelTecnicoId: z.string().trim().transform((v) => v || null).optional().nullable(),
  // O regime mora nos Dados fiscais (empresas_fiscal): a tela só manda quando mudou, e grava pela rotina de lá
  regimeTributario: z.enum(REGIMES, { errorMap: () => ({ message: "Regime de tributação inválido. Escolha outro." }) }).optional(),
}).refine((d) => d.vendeProduto !== false || d.vendeServico !== false, { path: ["vendeProduto"], message: "Marque Produto, Serviço ou os dois." });

export async function GET() {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });

  // Os dados da empresa são de todos (o cadastro de locais usa o endereço); o banco, o PIX, as inscrições e o plano, só
  // de quem gerencia Configurações
  const u = session.user!;
  const gerencia = pode(u.permissoes, "configuracoes", "gerenciar", u.role);
  const empresa = await prisma.empresa.findUnique({
    where: { id: u.empresaId },
    select: {
      id: true, nome: true, nomeFantasia: true, cnpj: true, email: true,
      telefone: true, celular: true, site: true, logo: true,
      endereco: true, numero: true, complemento: true, bairro: true,
      cidade: true, estado: true, cep: true, latitude: true, longitude: true,
      ...(gerencia && {
        bancoNome: true, bancoAgencia: true, bancoConta: true, bancoTipoConta: true, bancoTitular: true, pixChave: true,
        inscricaoEstadual: true, inscricaoMunicipal: true, registroCrea: true, cnaePrincipal: true, dataFundacao: true, vendeProduto: true, vendeServico: true, responsavelTecnicoId: true,
        plano: true,
      }),
    },
  });

  return NextResponse.json(empresa);
}

export async function PUT(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });

  // Permissão, não role: quem tem "Configurações > Gerenciar" no perfil também pode (I5)
  if (!pode(session.user!.permissoes, "configuracoes", "gerenciar", session.user!.role)) {
    return NextResponse.json({ erro: "Sem permissão para alterar configurações. Fale com o administrador." }, { status: 403 });
  }

  const envio = await lerEnvioDaRota(req);
  const parsed = empresaUpdateSchema.safeParse(envio.corpo);
  if (!parsed.success) {
    const cnae = parsed.error.flatten().fieldErrors.cnaePrincipal?.[0];
    return erroDeValidacao(parsed.error, cnae ?? "Dados inválidos. Confira os campos e tente de novo.");
  }

  // 41ª volta: duas pessoas nos dados da empresa (o banco e o PIX saem na cobrança): o que esta não mexeu não é regravado
  if (envio.antes) {
    const gravada = await prisma.empresa.findUnique({ where: { id: session.user!.empresaId }, omit: { logo: true } });
    const { fica, mudou } = juntarConfig({ envio, lido: parsed.data, antesLido: empresaUpdateSchema.safeParse(envio.antes).data, gravado: gravada ?? {}, rotulos: ROTULOS, juntos: ENDERECO });
    if (mudou) return NextResponse.json(mudou, { status: 409 });
    for (const c of fica) delete (parsed.data as Record<string, unknown>)[c];
  }

  // CNAE principal é dado fiscal (vai nas notas de todos os serviços sem CNAE próprio): mudar exige o Fiscal
  if (parsed.data.cnaePrincipal !== undefined && !pode(session.user!.permissoes, "financeiro", "fiscal", session.user!.role)) {
    const atual = await prisma.empresa.findUnique({ where: { id: session.user!.empresaId }, select: { cnaePrincipal: true } });
    if ((atual?.cnaePrincipal ?? null) !== parsed.data.cnaePrincipal) {
      return NextResponse.json({ erro: "Sem permissão para alterar o CNAE principal. Exige a permissão Financeiro › Fiscal (NFS-e)." }, { status: 403 });
    }
  }

  // O regime vale para as notas: a mesma permissão (e o mesmo módulo) dos Dados fiscais, conferida antes de gravar
  if (parsed.data.regimeTributario !== undefined) {
    const guard = await exigirPermissao("financeiro", "fiscal");
    if (guard.erro) return guard.resposta;
  }

  // RT padrão: um responsável técnico (com CREA) DESTA empresa; trocar exige que esteja ativo
  const rt = parsed.data.responsavelTecnicoId;
  if (rt) {
    const ok = await prisma.tecnico.count({
      where: { id: rt, empresaId: session.user!.empresaId, tipo: "RESPONSAVEL_TECNICO", ativo: true },
    });
    const atual = await prisma.empresa.findUnique({ where: { id: session.user!.empresaId }, select: { responsavelTecnicoId: true } });
    if (!ok && atual?.responsavelTecnicoId !== rt) {
      return erroNoCampo("responsavelTecnicoId", "Responsável técnico inválido: escolha um responsável técnico ativo da empresa.");
    }
  }

  // CNPJ: trocado, precisa ser válido (o de antes, mesmo que antigo e inválido, continua salvando os outros campos)
  // e único entre as empresas (a mesma regra da área do dono do Frivo)
  const { regimeTributario, ...data } = parsed.data;
  if (data.cnpj !== undefined) {
    const atual = await prisma.empresa.findUnique({ where: { id: session.user!.empresaId }, select: { cnpj: true } });
    if (digitos(data.cnpj) === digitos(atual?.cnpj ?? "")) delete data.cnpj;
    else if (!cnpjValido(data.cnpj)) return erroNoCampo("cnpj", "CNPJ inválido: confira os dígitos.");
    // Como no Conta Azul: com nota autorizada, o CNPJ não muda (os outros dados continuam salvando)
    else if (await cnpjTravado(session.user!.empresaId)) return erroNoCampo("cnpj", MSG_CNPJ_TRAVADO, 409);
    else data.cnpj = formatarCnpj(data.cnpj);
  }

  // O código IBGE da cidade vai junto com o endereço (lista nacional de municípios); o que não veio é o gravado
  const temEndereco = data.cidade !== undefined || data.estado !== undefined;
  const gravado = temEndereco ? await prisma.empresa.findUnique({ where: { id: session.user!.empresaId }, select: { cidade: true, estado: true } }) : null;
  try {
    const empresa = await prisma.empresa.update({
      where: { id: session.user!.empresaId },
      data: await comCodigoIbge(data, gravado),
    });
    // Quem é cobrado pela assinatura do Frivo é este cadastro: o Asaas acompanha
    if (["nome", "cnpj", "email", "cep", "endereco", "numero", "complemento", "bairro"].some((c) => c in data)) await sincronizarClienteDoAsaas(empresa.id);
    // Depois do cadastro, para o emissor de NFS-e já receber a razão social e o endereço novos
    const avisoRegime = regimeTributario ? await gravarRegime(empresa.id, session.user!.id!, regimeTributario) : null;
    return NextResponse.json({ ...empresa, ...(avisoRegime && { avisoRegime }) });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return erroNoCampo("cnpj", MSG_CNPJ_EM_USO, 409);
    throw e;
  }
}

/** Grava o regime; o que não deu certo volta como aviso, porque os dados da empresa já foram salvos */
async function gravarRegime(empresaId: string, usuarioId: string, regime: (typeof REGIMES)[number]): Promise<string | null> {
  try {
    const r = await salvarRegimeTributario({ empresaId, usuarioId, regime });
    return r && "erro" in r && r.erro ? `Dados salvos. O emissor de NFS-e não recebeu o regime: ${r.erro}` : null;
  } catch (e) {
    if (e instanceof ErroFiscal) return `Dados salvos, menos o regime de tributação: ${e.message}`;
    throw e;
  }
}
