import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { marcadoresValidos } from "@/lib/clientes/marcadores-server";
import { variantesDocumento } from "@/lib/listagem";
import { BUSCA_SEM_ACENTO } from "@/lib/busca-sem-acento";
import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { perfilDaAprovacao } from "@/lib/faturamento/faturar-mes";
import { registrarAlteracaoClienteFora } from "@/lib/clientes/alteracoes-server";
import { erroDeValidacao, erroNoCampo, errosNosCampos } from "@/lib/forms/erros-server";
import { faltandoNoCliente, MSG_EXIGIR_ENDERECO, resumoFaltando, SELECT_PREFERENCIAS_CLIENTE } from "@/lib/clientes/campos-obrigatorios";
import { locaisDoClienteNovo } from "@/lib/clientes/endereco-principal";
import { erroDocumentoCliente } from "@/lib/clientes/documento-server";
import { auth } from "@/lib/auth";
import { pode, type Acao } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { respostaRefEmpresa, validarRefEmpresa } from "@/lib/ref-empresa";
import { validarDataUrl, type ArquivoValidado } from "@/lib/anexos-server";
import { clienteSchema } from "@/lib/validations";
import { erroCodigoRepetido } from "@/lib/clientes/codigo-server";
import { avisoDoPerfil, MSG_UM_PERFIL, podePerfilFornecedor } from "@/lib/clientes/perfis";
import { cadastroComMesmoDocumento, msgCadastroExistente } from "@/lib/clientes/cadastro-existente-server";
import { aplicarPerfilFornecedor } from "@/lib/clientes/perfis-server";
import { caixaNome, caixaEndereco, caixaEmail, caixaLivre } from "@/lib/texto/zod";
import { comCodigoIbge } from "@/lib/municipios/municipios-server";
import { z } from "zod";
import { gravarPadraoDoLigado, padraoParaGravar } from "@/lib/clientes/padrao-fornecedor-server";

const unidadeInlineSchema = z.object({
  nome: z.string().min(1).transform(caixaEndereco),
  principal: z.boolean().default(false),
  logradouro: z.string().optional().transform(caixaEndereco),
  numero: z.string().optional(),
  complemento: z.string().optional().transform(caixaEndereco),
  bairro: z.string().optional().transform(caixaEndereco),
  cidade: z.string().optional().transform(caixaEndereco),
  estado: z.string().optional(),
  cep: z.string().optional(),
  latitude: z.number().optional().nullable(),
  longitude: z.number().optional().nullable(),
  telefone: z.string().optional(),
  observacoes: z.string().optional().transform(caixaLivre),
});

const anexoInlineSchema = z.object({
  nome: z.string().min(1),
  tipo: z.string().min(1),
  tamanho: z.number(),
  conteudo: z.string().min(1),
});

const contatoInlineSchema = z.object({
  nome: z.string().min(1).transform(caixaNome),
  cargo: z.string().optional().transform(caixaNome),
  tipo: z.string().default("OUTRO"),
  telefone: z.string().optional(),
  whatsapp: z.string().optional(),
  email: z.string().optional().transform(caixaEmail),
  principal: z.boolean().default(false),
});

const clienteComUnidadesSchema = clienteSchema.extend({
  unidades: z.array(unidadeInlineSchema).optional(),
  anexos: z.array(anexoInlineSchema).optional(),
  contatos: z.array(contatoInlineSchema).optional(),
});

/** Quem pode LER a lista básica de clientes: quem vê clientes e quem cria ou edita PMOC */
// Projetos (O-1): a gaveta da obra escolhe o cliente e o local do mesmo jeito
const LEITURA_CLIENTES: [string, Acao][] = [["clientes", "visualizar"], ["pmoc", "criar"], ["pmoc", "editar"], ["projetos", "criar"], ["projetos", "editar"]];
/**
 * D16 (O9): quem cria OS escolhe o cliente na abertura mesmo sem "Clientes, visualizar". Recebe a lista
 * mínima (nome, nome fantasia e documento): sem telefone, sem cidade. O corte dos campos é aqui, no servidor.
 */
const LEITURA_MINIMA_OS: [string, Acao] = ["ordens", "criar"];
const CAMPOS_LISTA = { id: true, nome: true, nomeFantasia: true, cpfCnpj: true, telefone: true, celular: true, cidade: true } as const;
const CAMPOS_LISTA_MINIMA = { id: true, nome: true, nomeFantasia: true, cpfCnpj: true } as const;

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  // A lista da empresa inteira é do escritório; no app, o colaborador chega ao cliente e ao equipamento pela OS dele
  const painel = bloqueioPainelTecnico(session);
  if (painel) return painel;
  const { permissoes, role } = session.user!;
  // PMOC: o editor do plano escolhe o cliente (a lista é só o básico: nome, documento, telefone e cidade)
  const listaBasica = LEITURA_CLIENTES.some(([m, a]) => pode(permissoes, m, a, role));
  const listaMinima = !listaBasica && pode(permissoes, LEITURA_MINIMA_OS[0], LEITURA_MINIMA_OS[1], role);
  if (!listaBasica && !listaMinima) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });

  const empresaId = session.user!.empresaId;
  const { searchParams } = new URL(req.url);
  const busca = searchParams.get("busca") ?? "";

  const clientes = await prisma.cliente.findMany({
    where: {
      empresaId,
      ativo: true,
      ...(busca && {
        OR: [
          { nome: { contains: busca, mode: "insensitive" } },
          // o seletor mostra o fantasia: buscar por ele também precisa achar
          { nomeFantasia: { contains: busca, mode: "insensitive" } },
          { cpfCnpj: { contains: busca } }, ...variantesDocumento(busca).map((d) => ({ cpfCnpj: { contains: d } })),
          ...(await BUSCA_SEM_ACENTO.clientes(empresaId, busca, { telefone: listaBasica })),
        ],
      }),
    },
    orderBy: { nome: "asc" },
    select: listaMinima ? CAMPOS_LISTA_MINIMA : CAMPOS_LISTA,
  });

  return NextResponse.json(clientes);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (!pode(session.user!.permissoes, "clientes", "criar", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });

  const empresaId = session.user!.empresaId;
  const bruto = await req.json();
  // Frente F, item 5: o perfil Fornecedor não é coluna do cliente (é o fornecedor ligado): sai do corpo antes do schema
  // Tela única (22/12): a etiqueta Cliente e o `fornecedorId` (o cadastro só de fornecedor que ganhou a etiqueta Cliente
  // no formulário: o cliente nasce ligado a ele) também vêm à parte
  const { perfilFornecedor, perfilCliente, padraoFornecedor, fornecedorId, marcadorIds: marcadoresPedidos, ...body } = bruto && typeof bruto === "object" ? bruto : {} as Record<string, unknown>;
  const idFornecedor = typeof fornecedorId === "string" && fornecedorId ? fornecedorId : null;
  if (perfilCliente === false && perfilFornecedor !== true && !idFornecedor) return erroNoCampo("perfis", MSG_UM_PERFIL);
  if (idFornecedor && !(await prisma.fornecedor.findFirst({ where: { id: idFornecedor, empresaId, clienteId: null }, select: { id: true } })))
    return NextResponse.json({ erro: "Fornecedor não encontrado. Atualize a página." }, { status: 404 });
  if (perfilFornecedor === true && !podePerfilFornecedor((m, a) => pode(session.user!.permissoes, m, a, session.user!.role)))
    return NextResponse.json({ erro: "Sem permissão para o perfil Fornecedor (Financeiro › Fluxo de caixa ou Configurações). Fale com o administrador." }, { status: 403 });
  // O padrão das compras só acompanha a etiqueta Fornecedor, já conferida acima
  const padrao = await padraoParaGravar(empresaId, perfilFornecedor === true ? padraoFornecedor : undefined);
  if ("resposta" in padrao) return padrao.resposta;
  const parsed = clienteComUnidadesSchema.safeParse(body);

  if (!parsed.success) {
    // o documento é conferido fora do zod (aceita o estrangeiro): o aviso dele vem junto com os outros
    const b = body as { tipoPessoa?: string; cpfCnpj?: unknown };
    return erroDeValidacao(parsed.error, undefined, undefined, { cpfCnpj: typeof b.cpfCnpj === "string" && b.cpfCnpj.trim() ? erroDocumentoCliente(b.tipoPessoa, b.cpfCnpj) : null });
  }

  // Documento válido de verdade; repetido = os mesmos dígitos, com ou sem pontuação (lib/clientes/documento-server)
  // CPF/CNPJ não é obrigatório: só confere (e procura repetido) quando informado
  const erroDoc = parsed.data.cpfCnpj ? erroDocumentoCliente(parsed.data.tipoPessoa, parsed.data.cpfCnpj) : null;
  if (erroDoc) return erroNoCampo("cpfCnpj", erroDoc);
  // Tela única: mesmo CPF/CNPJ abre o cadastro que já existe (cliente ou só fornecedor), nunca cria outro
  const existente = parsed.data.cpfCnpj && await cadastroComMesmoDocumento(empresaId, parsed.data.cpfCnpj, idFornecedor ? { tipo: "fornecedor", id: idFornecedor } : undefined);
  if (existente) return NextResponse.json({ erro: msgCadastroExistente(existente), campos: { cpfCnpj: msgCadastroExistente(existente) }, existente }, { status: 409 });

  const codigoRepetido = parsed.data.codigo ? await erroCodigoRepetido(empresaId, parsed.data.codigo, idFornecedor ? { tipo: "fornecedor", id: idFornecedor } : undefined) : null;
  if (codigoRepetido) return erroNoCampo("codigo", codigoRepetido);

  // CF-01: os campos que a empresa exige (Configurações › Cadastro de clientes) e o "exigir endereço" — a regra é esta, a tela só antecipa
  const cfg = await prisma.configuracao.findUnique({ where: { empresaId }, select: { clienteExigirUnidade: true, ...SELECT_PREFERENCIAS_CLIENTE } });
  const faltando = faltandoNoCliente(cfg, parsed.data);
  if (Object.keys(faltando).length) return errosNosCampos(faltando, resumoFaltando(faltando) ?? undefined);

  const { responsavelTecnicoId, unidades, anexos, contatos, faturaComAprovacao, ...resto } = parsed.data;
  // Tabela de preço e responsável técnico precisam ser da mesma empresa (tabela: só ativa)
  try {
    await Promise.all([
      validarRefEmpresa("tabelaPreco", resto.tabelaPrecoId, empresaId, "Tabela de preço", { novoAtivo: true }),
      validarRefEmpresa("tecnico", responsavelTecnicoId, empresaId, "Responsável técnico"),
      validarRefEmpresa("relatorioModelo", resto.relatorioModeloId, empresaId, "Modelo de relatório"),
    ]);
  } catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }

  const marcadorIds = await marcadoresValidos(empresaId, marcadoresPedidos, idFornecedor);
  if (!marcadorIds) return NextResponse.json({ erro: "Marcador inválido. Escolha outro." }, { status: 400 });

  // Anexos chegam como data URL: o tipo gravado vem do conteúdo, não do que foi declarado
  const anexosValidos: ArquivoValidado[] = [];
  for (const a of anexos ?? []) {
    const v = validarDataUrl(a.conteudo, a.nome);
    if (!v.ok) return NextResponse.json({ erro: `Anexo "${a.nome}": ${v.erro}` }, { status: 400 });
    anexosValidos.push(v.arquivo);
  }

  // Leva H: o endereço principal (o da consulta do CNPJ, nos campos do cadastro) vira o local principal, com o nome
  // do cliente (resto.nome) — as OS, os equipamentos e o PMOC precisam de um local; os outros entram como secundários.
  const novos = locaisDoClienteNovo(resto, unidades ?? []);
  const locais: z.infer<typeof unidadeInlineSchema>[] = novos.principal
    ? [{ ...novos.principal, telefone: resto.telefone ?? undefined }, ...novos.locais]
    : novos.locais;
  // "Exigir endereço" da empresa vale também aqui, não só na tela: o endereço principal ou um local
  if (cfg?.clienteExigirUnidade && locais.length === 0)
    return erroNoCampo("endereco", MSG_EXIGIR_ENDERECO);

  // O código IBGE da cidade vai junto com cada endereço (lista nacional de municípios)
  const [dadosCliente, locaisComCodigo] = await Promise.all([comCodigoIbge(resto), Promise.all(locais.map((u) => comCodigoIbge(u)))]);
  const cliente = await prisma.cliente.create({
    data: {
      ...dadosCliente,
      ...perfilDaAprovacao(faturaComAprovacao, null),
      empresaId,
      ...(perfilCliente === false && { perfilCliente: false }),
      ...(marcadorIds.length && { marcadores: { create: marcadorIds.map((marcadorId) => ({ marcadorId, empresaId })) } }),
      responsavelTecnicoId: responsavelTecnicoId || null,
      unidades: locaisComCodigo.length > 0
        ? {
            create: locaisComCodigo.map((u) => ({
              ...u,
              empresaId,
              latitude: u.latitude ?? null,
              longitude: u.longitude ?? null,
            })),
          }
        : undefined,
      anexos: anexosValidos.length > 0
        ? {
            create: anexosValidos.map((a) => ({ ...a, empresaId })),
          }
        : undefined,
      contatosCliente: contatos && contatos.length > 0
        ? {
            create: contatos.map((c) => ({
              ...c,
              tipo: c.tipo as any,
              empresaId,
            })),
          }
        : undefined,
    },
    include: { unidades: true },
  }).catch(async (e: unknown) => {
    // Duas pessoas (ou dois cliques) no mesmo CPF/CNPJ ao mesmo tempo: a segunda recebe o aviso de sempre
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return null;
    throw e;
  });
  if (!cliente) {
    const dup = resto.cpfCnpj ? await cadastroComMesmoDocumento(empresaId, resto.cpfCnpj) : null;
    const erro = dup ? msgCadastroExistente(dup) : "Já existe um cadastro com estes dados. Atualize a página.";
    return NextResponse.json({ erro, ...(dup && { campos: { cpfCnpj: erro }, existente: dup }) }, { status: 409 });
  }

  // Histórico do cadastro (como no Field): "Cliente criado por ..."
  await registrarAlteracaoClienteFora(cliente.id, "CRIADO", { empresaId, usuarioId: session.user!.id, usuarioNome: session.user!.name }, null, cliente);
  // Frente F, item 5: perfil Fornecedor marcado = liga ao fornecedor de mesmo CPF/CNPJ (sem criar repetido) ou cria
  let perfil = idFornecedor || perfilFornecedor === true ? await aplicarPerfilFornecedor(empresaId, cliente, true, prisma, idFornecedor ?? undefined) : null;
  if (perfil && perfil.acao !== "recusado") await gravarPadraoDoLigado(empresaId, cliente.id, padrao.dados);
  // Veio de um cadastro só de fornecedor e a etiqueta Fornecedor foi desmarcada no formulário: liga e tira a etiqueta
  if (idFornecedor && perfilFornecedor === false && perfil?.acao !== "recusado") perfil = await aplicarPerfilFornecedor(empresaId, cliente, false);
  return NextResponse.json({ ...cliente, ...(perfil ? { perfilFornecedor: perfil, avisoPerfil: avisoDoPerfil(perfil) } : {}) }, { status: 201 });
}
