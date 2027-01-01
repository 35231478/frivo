import { avisoContasEmAberto, MSG_UM_PERFIL } from "@/lib/clientes/perfis";
import { cadastroComMesmoDocumento, msgCadastroExistente } from "@/lib/clientes/cadastro-existente-server";
import { STATUS_RECEBER_EM_ABERTO } from "@/lib/financeiro-status";
import { STATUS_PAGAR_EM_ABERTO } from "@/lib/financeiro/fluxo-caixa";
import { NextRequest, NextResponse } from "next/server";
import { perfilDaAprovacao } from "@/lib/faturamento/faturar-mes";
import { registrarAlteracaoClienteFora } from "@/lib/clientes/alteracoes-server";
import { enderecoPrincipalMudou, enderecosIguais, localDoEndereco, temEndereco } from "@/lib/clientes/endereco-principal";
import { erroDeValidacao, erroNoCampo, errosNosCampos } from "@/lib/forms/erros-server";
import { faltandoNoCliente, MSG_EXIGIR_ENDERECO, resumoFaltando, SELECT_PREFERENCIAS_CLIENTE } from "@/lib/clientes/campos-obrigatorios";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { nomesDosModelos } from "@/lib/relatorio-os/modelos-empresa-server";
import { respostaRefEmpresa, validarRefEmpresa } from "@/lib/ref-empresa";
import { clienteContextoSchema, clienteSchema, dadosParciais } from "@/lib/validations";
import { avisoDoPerfil, podePerfilFornecedor } from "@/lib/clientes/perfis";
import { acompanharFornecedorLigado, aplicarPerfilFornecedor } from "@/lib/clientes/perfis-server";
import { contatoSeguro } from "@/lib/contato-cliente";
import { definirAtivoCliente } from "@/lib/acoes-massa/regras";
import { erroDocumentoCliente, mesmoDocumento } from "@/lib/clientes/documento-server";
import { comCodigoIbge } from "@/lib/municipios/municipios-server";
import { erroCodigoRepetido } from "@/lib/clientes/codigo-server";
import { comOQueFica, conferirCadastro } from "@/lib/ao-mesmo-tempo/cadastro";
import { corpoMudou } from "@/lib/ao-mesmo-tempo/edicao";
import { quemEditouCliente } from "@/lib/ao-mesmo-tempo/quem-server";
import { CAMPOS_DO_CLIENTE, ENDERECO_JUNTO } from "@/lib/clientes/edicao-simultanea";
import { gravarPadraoDoLigado, padraoParaGravar } from "@/lib/clientes/padrao-fornecedor-server";

type Params = { params: Promise<{ id: string }> };

async function getClienteTenant(id: string, empresaId: string) {
  return prisma.cliente.findFirst({ where: { id, empresaId } });
}

/** CF-01: o que a empresa exige no cadastro e não veio (`parcial`: só o que o corpo mandou); null = nada falta */
async function recusaCamposExigidos(empresaId: string, dados: Record<string, unknown>, parcial = false) {
  const cfg = await prisma.configuracao.findUnique({ where: { empresaId }, select: SELECT_PREFERENCIAS_CLIENTE });
  const faltando = faltandoNoCliente(cfg, dados, { parcial });
  return Object.keys(faltando).length ? errosNosCampos(faltando, resumoFaltando(faltando) ?? undefined) : null;
}

export async function GET(_: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (!pode(session.user!.permissoes, "clientes", "visualizar", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const { id } = await params;
  const empresaId = session.user!.empresaId;

  const cliente = await prisma.cliente.findFirst({
    where: { id, empresaId },
    include: {
      responsavelTecnico: { select: { id: true, nome: true, crea: true } },
      unidades: { where: { ativo: true }, orderBy: [{ principal: "desc" }, { nome: "asc" }] },
      anexos: { select: { id: true, nome: true, tipo: true, tamanho: true, criadoEm: true }, orderBy: { criadoEm: "desc" } },
      contatosCliente: { where: { ativo: true }, orderBy: [{ principal: "desc" }, { nome: "asc" }] },
      _count: { select: { contratos: true } },
      fornecedor: { select: { id: true, nome: true, perfilFornecedor: true } },
    },
  });
  if (!cliente) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json({ ...cliente, contatosCliente: cliente.contatosCliente.map(contatoSeguro) });
}

export async function PUT(req: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (!pode(session.user!.permissoes, "clientes", "editar", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const { id } = await params;
  const empresaId = session.user!.empresaId;

  const existente = await getClienteTenant(id, empresaId);
  if (!existente) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });

  const bruto = await req.json();
  // PJ4.2 (decisão 12): "Atualizar também o local Principal?" — só com o "sim" (a tela pergunta)
  // Frente F, item 5: o perfil Fornecedor (o fornecedor ligado) vem à parte; sem o campo, fica como está
  // Tela única (22/12): a etiqueta Cliente (perfilCliente) também vem à parte; tirar uma etiqueta com conta em aberto
  // pede `confirmarPerfil` (a tela pergunta antes)
  const { atualizarLocalPrincipal, perfilFornecedor: fornecedorPedido, perfilCliente: clientePedido, padraoFornecedor, confirmarPerfil, antes, gravarPorCima, ...body } = bruto && typeof bruto === "object" ? bruto : {} as Record<string, unknown>;
  const parsed = clienteSchema.safeParse(body);
  if (!parsed.success) {
    return erroDeValidacao(parsed.error);
  }
  // 35ª volta: duas pessoas no mesmo cadastro. O que esta tela não mexeu fica como a outra deixou; o que as duas mudaram, pergunta
  const gravado = { ...existente, faturaComAprovacao: existente.tipoFaturamento === "COM_APROVACAO" };
  const lido = antes && typeof antes === "object" ? clienteSchema.safeParse(antes) : null;
  const juntas = conferirCadastro({ antes, antesLido: lido?.success ? lido.data : null, enviado: parsed.data, gravado, campos: CAMPOS_DO_CLIENTE, juntos: ENDERECO_JUNTO });
  if (gravarPorCima !== true && juntas.conflitos.length) {
    const rt = juntas.conflitos.find((c) => c.campo === "responsavelTecnicoId");
    if (rt && existente.responsavelTecnicoId) rt.agora = (await prisma.tecnico.findFirst({ where: { id: existente.responsavelTecnicoId, empresaId }, select: { nome: true } }))?.nome ?? rt.agora;
    const mr = juntas.conflitos.find((c) => c.campo === "relatorioModeloId");
    if (mr && existente.relatorioModeloId) mr.agora = (await nomesDosModelos(empresaId, [existente.relatorioModeloId])).get(existente.relatorioModeloId) ?? mr.agora;
    return NextResponse.json(corpoMudou(await quemEditouCliente(id), juntas.conflitos), { status: 409 });
  }
  parsed.data = comOQueFica(parsed.data, gravado, juntas.fica);
  // As etiquetas que esta tela não mexeu também ficam como estão
  const aberto = (antes ?? {}) as Record<string, unknown>;
  const perfilFornecedor = aberto.perfilFornecedor === fornecedorPedido ? undefined : fornecedorPedido;
  const perfilCliente = aberto.perfilCliente === clientePedido ? undefined : clientePedido;
  const fornecedorLigado = await prisma.fornecedor.findFirst({ where: { empresaId, clienteId: id }, select: { id: true, perfilFornecedor: true, categoriaPadraoId: true, centroCustoPadraoId: true } });
  const ligadoAntes = !!fornecedorLigado?.perfilFornecedor;
  const mudaPerfil = typeof perfilFornecedor === "boolean" && perfilFornecedor !== ligadoAntes;
  if ((mudaPerfil || padraoFornecedor) && !podePerfilFornecedor((m, a) => pode(session.user!.permissoes, m, a, session.user!.role)))
    return NextResponse.json({ erro: "Sem permissão para o perfil Fornecedor (Financeiro › Fluxo de caixa ou Configurações). Fale com o administrador." }, { status: 403 });
  const clienteDepois = typeof perfilCliente === "boolean" ? perfilCliente : existente.perfilCliente !== false;
  const fornecedorDepois = typeof perfilFornecedor === "boolean" ? perfilFornecedor : ligadoAntes;
  const padrao = await padraoParaGravar(empresaId, fornecedorDepois ? padraoFornecedor : undefined, fornecedorLigado);
  if ("resposta" in padrao) return padrao.resposta;
  if (!clienteDepois && !fornecedorDepois) return erroNoCampo("perfis", MSG_UM_PERFIL);
  // Tirar uma etiqueta com conta em aberto: a tela pergunta antes (409 com o aviso; com `confirmarPerfil`, segue)
  if (confirmarPerfil !== true) {
    const [aReceber, aPagar] = await Promise.all([
      existente.perfilCliente !== false && !clienteDepois ? prisma.contaReceber.count({ where: { empresaId, clienteId: id, status: { in: [...STATUS_RECEBER_EM_ABERTO] } } }) : 0,
      ligadoAntes && !fornecedorDepois && fornecedorLigado ? prisma.contaPagar.count({ where: { empresaId, fornecedorId: fornecedorLigado.id, status: { in: [...STATUS_PAGAR_EM_ABERTO] } } }) : 0,
    ]);
    const avisos = [
      aReceber ? avisoContasEmAberto("cliente", aReceber) : null,
      aPagar ? avisoContasEmAberto("fornecedor", aPagar) : null,
    ].filter(Boolean);
    if (avisos.length) return NextResponse.json({ precisaConfirmar: true, erro: avisos.join(" "), avisos }, { status: 409 });
  }

  // Inativar pela edição completa exige "excluir", como no DELETE e no PATCH.
  if (existente.ativo && parsed.data.ativo === false
    && !pode(session.user!.permissoes, "clientes", "excluir", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });

  // Documento trocado (os dígitos mudaram): válido de verdade e sem outro cliente com os mesmos dígitos
  // CPF/CNPJ não é obrigatório: apagar é aceito; novo ou trocado é conferido
  if (parsed.data.cpfCnpj && !mesmoDocumento(parsed.data.cpfCnpj, existente.cpfCnpj)) {
    const erroDoc = erroDocumentoCliente(parsed.data.tipoPessoa, parsed.data.cpfCnpj);
    if (erroDoc) return erroNoCampo("cpfCnpj", erroDoc);
    // Tela única: o repetido pode ser cliente ou só fornecedor (o fornecedor ligado a este não conta)
    const dup = await cadastroComMesmoDocumento(empresaId, parsed.data.cpfCnpj, { tipo: "cliente", id });
    if (dup) return NextResponse.json({ erro: msgCadastroExistente(dup), campos: { cpfCnpj: msgCadastroExistente(dup) }, existente: dup }, { status: 409 });
  }
  const codigoRepetido = parsed.data.codigo && parsed.data.codigo !== existente.codigo ? await erroCodigoRepetido(empresaId, parsed.data.codigo, { tipo: "cliente", id }) : null;
  if (codigoRepetido) return erroNoCampo("codigo", codigoRepetido);
  // CF-01: a edição completa cobra os campos exigidos (o cliente antigo sem o campo é cobrado aqui, ao salvar)
  const recusa = await recusaCamposExigidos(empresaId, parsed.data);
  if (recusa) return recusa;
  // "Exigir pelo menos um endereço": o endereço principal ou um local ativo do cliente
  if (!temEndereco(parsed.data)) {
    const cfg = await prisma.configuracao.findUnique({ where: { empresaId }, select: { clienteExigirUnidade: true } });
    if (cfg?.clienteExigirUnidade && !(await prisma.unidade.count({ where: { clienteId: id, empresaId, ativo: true } })))
      return erroNoCampo("endereco", MSG_EXIGIR_ENDERECO);
  }

  const { responsavelTecnicoId, segmento, origem, satisfacao, faturaComAprovacao, ...resto } = parsed.data;
  // Tabela de preço e responsável técnico precisam ser da mesma empresa; tabela NOVA precisa estar
  // ativa (manter a que o cliente já usa, mesmo inativa, é aceito)
  try {
    await Promise.all([
      validarRefEmpresa("tabelaPreco", resto.tabelaPrecoId, empresaId, "Tabela de preço", { novoAtivo: true, manter: [existente.tabelaPrecoId] }),
      validarRefEmpresa("tecnico", responsavelTecnicoId, empresaId, "Responsável técnico"),
      validarRefEmpresa("relatorioModelo", resto.relatorioModeloId, empresaId, "Modelo de relatório"),
    ]);
  } catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }

  // O código IBGE da cidade vai junto com o endereço (lista nacional de municípios)
  const dadosCliente = await comCodigoIbge(resto, existente);
  const atualizado = await prisma.$transaction(async (tx) => {
    const c = await tx.cliente.update({
      where: { id },
      data: {
        ...dadosCliente,
        ...perfilDaAprovacao(faturaComAprovacao, existente.tipoFaturamento),
        responsavelTecnicoId: responsavelTecnicoId || null,
        segmento: segmento || null,
        origem: origem || null,
        // O campo manual de satisfação saiu da tela (a satisfação é a média do aceite das OS): só grava se
        // vier explícito — a edição do cadastro não apaga o que já estava no banco
        ...(satisfacao !== undefined && { satisfacao }),
        ...(typeof perfilCliente === "boolean" && { perfilCliente }),
      },
    });
    // PJ4.2 (decisão 12): com o "sim", o local Principal acompanha — e só se ele tinha EXATAMENTE o endereço de
    // antes (nunca sincroniza sozinho; as OS já criadas guardam o endereço delas e não mudam)
    if (atualizarLocalPrincipal === true && enderecoPrincipalMudou(existente, c)) {
      const principal = await tx.unidade.findFirst({ where: { clienteId: id, empresaId, principal: true, ativo: true } });
      if (principal && enderecosIguais(principal, existente)) await tx.unidade.update({ where: { id: principal.id }, data: { ...localDoEndereco(c), codigoIbge: c.codigoIbge } });
    }
    return c;
  });
  await acompanharFornecedorLigado(prisma, empresaId, id, existente, atualizado);
  // Histórico do cadastro (como no Field): quem mudou o quê, de e para (só se algum campo do histórico mudou)
  const quem = { empresaId, usuarioId: session.user!.id, usuarioNome: session.user!.name };
  const perfil = mudaPerfil ? await aplicarPerfilFornecedor(empresaId, atualizado, perfilFornecedor as boolean) : null;
  if (perfil?.acao !== "recusado") await gravarPadraoDoLigado(empresaId, id, padrao.dados);
  const fornecedorFinal = perfil && perfil.acao !== "recusado" && perfil.acao !== "nada" ? fornecedorDepois : ligadoAntes;
  // O histórico guarda o nome do modelo de relatório, não o código
  const nomes = existente.relatorioModeloId === atualizado.relatorioModeloId ? new Map<string, string>() : await nomesDosModelos(empresaId, [existente.relatorioModeloId, atualizado.relatorioModeloId]);
  await registrarAlteracaoClienteFora(id, existente.ativo && !atualizado.ativo ? "ARQUIVADO" : !existente.ativo && atualizado.ativo ? "DESARQUIVADO" : "ATUALIZADO", quem,
    { ...existente, perfilFornecedor: ligadoAntes, relatorioModelo: nomes.get(existente.relatorioModeloId ?? "") }, { ...atualizado, perfilFornecedor: fornecedorFinal, relatorioModelo: nomes.get(atualizado.relatorioModeloId ?? "") });
  return NextResponse.json({ ...atualizado, ...(perfil ? { perfilFornecedor: perfil, avisoPerfil: avisoDoPerfil(perfil) } : {}) });
}

// PATCH { telefone?, celular?, email? }: edição no contexto (parcial). PATCH { ativo }: como sempre —
// Alteração pontual de status (ativo/inativo) sem mexer no restante do cadastro.
// Inativar é um soft-delete: apenas `ativo` muda; todo o histórico é preservado.
// Reativar exige "editar"; inativar exige também "excluir" (mesma regra do DELETE).
export async function PATCH(req: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (!pode(session.user!.permissoes, "clientes", "editar", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const { id } = await params;
  const empresaId = session.user!.empresaId;

  const existente = await getClienteTenant(id, empresaId);
  if (!existente) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  // Edição no contexto (da OS, do orçamento e da Geral do cliente aberto): só os campos de clienteContextoSchema, e só o que mudou.
  // Mesma permissão da edição completa (conferida acima); o resto do cadastro não é tocado.
  if (body && typeof body === "object" && !Array.isArray(body) && !("ativo" in body)) {
    const parsed = clienteContextoSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
    const dados = dadosParciais(parsed.data);
    if (!Object.keys(dados).length) return NextResponse.json({ erro: "Nada para alterar." }, { status: 400 });
    // CF-01: apagar um campo que a empresa exige é recusado (o que não veio no corpo não é cobrado)
    const recusa = await recusaCamposExigidos(empresaId, dados, true);
    if (recusa) return recusa;
    // O documento completado na emissão segue a regra do cadastro: válido e sem outro cliente com ele
    if (dados.cpfCnpj !== undefined && !mesmoDocumento(dados.cpfCnpj, existente.cpfCnpj)) {
      const erroDoc = erroDocumentoCliente(dados.tipoPessoa ?? existente.tipoPessoa, dados.cpfCnpj);
      if (erroDoc) return erroNoCampo("cpfCnpj", erroDoc);
      const dup = dados.cpfCnpj ? await cadastroComMesmoDocumento(empresaId, dados.cpfCnpj, { tipo: "cliente", id }) : null;
      if (dup) return NextResponse.json({ erro: msgCadastroExistente(dup), campos: { cpfCnpj: msgCadastroExistente(dup) }, existente: dup }, { status: 409 });
    }
    const atualizado = await prisma.cliente.update({
      where: { id }, data: await comCodigoIbge(dados, existente), select: { id: true, nome: true, nomeFantasia: true, cpfCnpj: true, telefone: true, celular: true, email: true, observacoes: true, tipoPessoa: true },
    });
    await acompanharFornecedorLigado(prisma, empresaId, id, existente, atualizado);
    await registrarAlteracaoClienteFora(id, "ATUALIZADO", { empresaId, usuarioId: session.user!.id, usuarioNome: session.user!.name }, existente, dados);
    return NextResponse.json(atualizado);
  }
  if (typeof body.ativo !== "boolean") {
    return NextResponse.json({ erro: "Informe se o cadastro fica ativo." }, { status: 400 });
  }
  if (body.ativo === false && !pode(session.user!.permissoes, "clientes", "excluir", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });

  await definirAtivoCliente(id, body.ativo, { empresaId, usuarioId: session.user!.id, usuarioNome: session.user!.name ?? "usuário" });
  return NextResponse.json({ ok: true, ativo: body.ativo });
}

export async function DELETE(_: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (!pode(session.user!.permissoes, "clientes", "excluir", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const { id } = await params;
  const empresaId = session.user!.empresaId;

  const existente = await getClienteTenant(id, empresaId);
  if (!existente) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });

  await definirAtivoCliente(id, false, { empresaId, usuarioId: session.user!.id, usuarioNome: session.user!.name ?? "usuário" });
  return NextResponse.json({ ok: true });
}
