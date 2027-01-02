import { corpoMudou } from "@/lib/ao-mesmo-tempo/edicao";
import { quemEditouOrcamento } from "@/lib/ao-mesmo-tempo/quem-server";
import { NextRequest, NextResponse } from "next/server";
import { gravarFrete, linhaDoFrete, NumeroEmUso, numeroEscolhido } from "@/lib/orcamentos/frete-e-numero-server";
import { registrarCampos, retratoDoOrcamento } from "@/lib/orcamentos/historico-campos-server";
import { prepararEscolha } from "@/lib/clientes/escolha-server";
import { issDoOrcamentoNoBanco } from "@/lib/orcamentos/iss-orcamento-server";
import { erroDeValidacao, erroNoCampo } from "@/lib/forms/erros-server";
import { artDoCliente, ErroArt } from "@/lib/arts/art-server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { editarVendaAprovada } from "@/lib/orcamentos/editar-venda-server";
import { respostaRefEmpresa, validarRefEmpresa, validarRefsEmpresa } from "@/lib/ref-empresa";
import { conferirCatalogoDoCliente } from "@/lib/precos/catalogo-cliente-server";
import { orcamentoSchema } from "@/lib/validations";
import { camposDaVenda, conferirVenda } from "@/lib/orcamentos/venda-server";
import { camposCondicoes, montarValoresOrcamento, montarCamposProposta } from "@/lib/orcamento-helpers";
import { nomeDoOrcamento } from "@/lib/orcamentos/nome-server";
import { validarDestinatario } from "@/lib/orcamentos/padroes-server";
import { retornoAoEnviar } from "@/lib/orcamentos/retorno-server";
import { CICLO_RECOMECA, MOTIVO_RECUSA_MAX, msgEnvioVencido, podeMudarStatus } from "@/lib/orcamentos/ciclo";
import { diaCivilPassou } from "@/lib/fuso";
import { guardarAntesDeReabrir } from "@/lib/orcamentos/versoes-server";
import { registrarEvento, registrarEdicao, registrarMudancaDeTotal } from "@/lib/orcamentos/ciclo-server";
import { ONDE_DESCONTO_LIVRE, travaDoDesconto } from "@/lib/orcamentos/aprovacao-desconto";
import { ErroLimiteDesconto, reavaliarDesconto, retratoDoDesconto } from "@/lib/orcamentos/aprovacao-desconto-server";
import { itensDoOrcamentoParaTrava, precosAnterioresDoOrcamento, verificarPrecoDeTabela } from "@/lib/precos/trava-tabela-server";
import { textoDaTrilha } from "@/lib/precos/trava-tabela";
import { LABELS_STATUS_ORCAMENTO } from "@/lib/utils";
import { exigirPermissao } from "@/lib/permissoes-server";
import { fixarCustosDosMateriais, podeVerCusto } from "@/lib/orcamentos/estoque-margem-server";
import { semCustoNosServicos } from "@/lib/orcamentos/estoque-margem";
import { pode } from "@/lib/permissoes";
import { cancelarPrevistasDoOrcamento, impactoOrcamento } from "@/lib/inativacao-server";
import { statusReabreAoSalvar } from "@/lib/orcamentos/reabrir";
import { lembretesDaValidadeNova } from "@/lib/orcamentos/lembretes";
import { reabrirRetornosDe } from "@/lib/retornos/pendencia-server";
import { reabrirPendenciasDoOrcamento, semDerrubarPendencia } from "@/lib/orcamentos/pendencia-server";
import { cancelarOrcamento, reativarOrcamento, statusHttp } from "@/lib/acoes-massa/regras";
import { apagarItensOrcamento, gravarItensOrcamento, validarMateriaisDoOrcamento } from "@/lib/orcamentos/materiais-server";
import { idsNoEscopo, escopoBarra } from "@/lib/escopo/proprios-server";
import { comRecusaDaConta } from "@/lib/financeiro/resposta-conta";

const MSG_ORCAMENTO_MUDOU = "O orçamento foi alterado por outra pessoa enquanto estava aberto. Recarregue para ver a versão atual.";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("orcamentos", "visualizar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("orcamento", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;

  const orcamento = await prisma.orcamento.findFirst({
    where: { id, empresaId },
    include: {
      cliente: true,
      criadoPor: { select: { id: true, nome: true } },
      // E3.3: o snapshot dos materiais de cada linha de serviço; a peça derivada traz `materialId`
      servicos: { include: { servico: { select: { id: true, nome: true, unidade: true } }, materiais: { orderBy: { ordem: "asc" } } }, orderBy: { ordem: "asc" } },
      produtos: { include: { produto: { select: { id: true, nome: true, unidade: true } } }, orderBy: { ordem: "asc" } },
      ordensServico: {
        include: {
          ordemServico: { select: { id: true, numero: true, status: true, descricao: true } },
        },
      },
    },
  });
  if (!orcamento) return NextResponse.json({ erro: "Orçamento não encontrado. Atualize a página." }, { status: 404 });

  // Sem "Ver custo e margem", o custo dos materiais não sai do servidor
  if (!podeVerCusto(session.user)) return NextResponse.json({ ...orcamento, servicos: semCustoNosServicos(orcamento.servicos) });
  return NextResponse.json(orcamento);
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return comRecusaDaConta(() => editar(req, { params }));
}

async function editar(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("orcamentos", "editar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("orcamento", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;

  const existente = await prisma.orcamento.findFirst({ where: { id, empresaId } });
  if (!existente) return NextResponse.json({ erro: "Orçamento não encontrado. Atualize a página." }, { status: 404 });

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });

  // Mudança simples de status (enviar, cancelar, reprovar) — só as transições da lista
  // A recusa pode trazer o motivo que o cliente disse
  if (body.status && Object.keys(body).every((k) => k === "status" || (k === "motivo" && body.status === "REPROVADO"))) {
    const novo = String(body.status);
    if (novo === existente.status) return NextResponse.json(existente);
    // Transições da equipe: lib/orcamentos/ciclo.ts (aprovar é só do cliente, pelo link, com assinatura)
    if (!podeMudarStatus(existente.status, novo)) {
      const motivo = novo === "APROVADO"
        ? "A aprovação é feita pelo cliente, com assinatura, no link do orçamento."
        : "O orçamento não pode mudar para esta situação. Atualize a página.";
      return NextResponse.json({ erro: motivo }, { status: 400 });
    }
    if (novo === "ENVIADO" && diaCivilPassou(existente.validadeEm)) {
      return NextResponse.json({ erro: msgEnvioVencido(existente.status) }, { status: 400 });
    }
    const desconto = novo === "ENVIADO" ? travaDoDesconto(existente) : null;
    if (desconto) return NextResponse.json({ erro: desconto }, { status: 409 });
    // Cancelar = inativar o orçamento: mesma regra do botão (exige "excluir" e não pode ter virado contrato/financeiro)
    if (novo === "CANCELADO") {
      if (!pode(session.user!.permissoes, "orcamentos", "excluir", session.user!.role))
        return NextResponse.json({ erro: "Sem permissão para cancelar orçamentos. Fale com o administrador." }, { status: 403 });
      const impacto = await impactoOrcamento(id, empresaId);
      if (impacto?.bloqueio) return NextResponse.json({ erro: impacto.bloqueio }, { status: 409 });
    }
    const agora = new Date();
    const motivoRecusa = novo === "REPROVADO" && typeof body.motivo === "string" ? body.motivo.trim().slice(0, MOTIVO_RECUSA_MAX) || null : null;
    const atualizado = await prisma.$transaction(async (tx) => {
     // O que o cliente recebeu fica guardado antes de voltar a rascunho
     if (novo === "RASCUNHO") await guardarAntesDeReabrir(tx, { empresaId, orcamentoId: id, usuarioId: session.user!.id });
     if (novo === "ENVIADO" && !(await tx.orcamento.count({ where: { id, ...ONDE_DESCONTO_LIVRE } }))) return null;
     const o = await tx.orcamento.update({
      where: { id },
      data: {
        status: novo as typeof existente.status,
        ...(novo === "ENVIADO" && (existente.status === "REPROVADO" ? { ...CICLO_RECOMECA, enviadoEm: agora } : { enviadoEm: existente.enviadoEm ?? agora })),
        ...(novo === "ENVIADO" && await retornoAoEnviar(existente, agora)),
        // Voltar para rascunho (para corrigir e reenviar): o ciclo recomeça; a linha do tempo guarda o histórico
        ...(novo === "RASCUNHO" && CICLO_RECOMECA),
        ...(novo === "CANCELADO" && { lembretesAtivos: false }),
        // Recusa registrada pela equipe (o cliente avisou por fora do link)
        ...(novo === "REPROVADO" && { recusadoEm: agora, recusadoPor: `Registrado por ${session.user!.name ?? "usuário"}`, recusaMotivo: motivoRecusa, recusadoIp: null, respostaVistaEm: agora }),
      },
     });
     // Opção A (P2): cancelar leva junto a previsão antiga (conta PREVISTO da aprovação), com motivo e evento
     if (novo === "CANCELADO") await cancelarPrevistasDoOrcamento(tx, { id, codigo: existente.codigo, empresaId }, session.user!.id);
     if (novo === "CANCELADO") await reabrirRetornosDe(tx, empresaId, { orcamentoId: id });
     return o;
    });
    if (!atualizado) return NextResponse.json({ erro: MSG_ORCAMENTO_MUDOU }, { status: 409 });
    if (novo === "CANCELADO") await semDerrubarPendencia(() => reabrirPendenciasDoOrcamento(empresaId, { id, codigo: existente.codigo }, session.user!.id));
    await registrarEvento({
      empresaId, orcamentoId: id, tipo: "STATUS", usuarioId: session.user!.id,
      detalhe: `${LABELS_STATUS_ORCAMENTO[existente.status] ?? existente.status} → ${LABELS_STATUS_ORCAMENTO[novo] ?? novo}${motivoRecusa ? `. Motivo: ${motivoRecusa}` : ""}`,
    });
    return NextResponse.json(atualizado);
  }

  // Edição completa: o rascunho, o já enviado ou recusado (`reabrir`: volta a Rascunho junto) e a venda aprovada sem nota e sem recebimento (lib/orcamentos/editar-venda-server)
  const aprovada = existente.status === "APROVADO";
  const reabre = body.reabrir === true && statusReabreAoSalvar(existente.status);
  if (existente.status !== "RASCUNHO" && !aprovada && !reabre) {
    return NextResponse.json({ erro: "Só o rascunho ou a venda aprovada se edita." }, { status: 400 });
  }
  // Refaz a cobrança: pede também a permissão de quem registra a venda
  if (aprovada && !pode(session.user!.permissoes, "orcamentos", "aprovar", session.user!.role)) {
    return NextResponse.json({ erro: "Editar a venda aprovada pede a permissão Orçamentos › Aprovar." }, { status: 403 });
  }

  const parsed = orcamentoSchema.safeParse(body);
  if (!parsed.success) {
    return erroDeValidacao(parsed.error);
  }
  const data = parsed.data;
  // Orçamento aprovado só muda virando venda (Criar venda)
  if (aprovada && !(data.dataVenda || (data.dataVenda === undefined && existente.dataVenda))) {
    return NextResponse.json({ erro: "Orçamento aprovado não se edita. Use Criar venda ou Clonar." }, { status: 400 });
  }
  // Cadastro único, fase 2: trocar para quem ainda não é Cliente confere aqui e marca logo antes de gravar
  const escolha = await prepararEscolha(session.user!, "cliente", data.clienteId, "clienteId");
  if (!escolha.ok) return escolha.resposta;
  data.clienteId = escolha.paraConferir ?? "";

  // Anotações 03/12: o que o orçamento JÁ tinha continua aceito (editar um antigo não trava por um item que já estava)
  const [servicosGravados, produtosGravados] = await Promise.all([
    prisma.orcamentoServico.findMany({ where: { orcamentoId: id }, select: { servicoId: true } }),
    prisma.orcamentoProduto.findMany({ where: { orcamentoId: id }, select: { produtoId: true } }),
  ]);
  // Cliente, responsável técnico e itens do catálogo precisam ser da mesma empresa
  try {
    await Promise.all([
      validarRefEmpresa("cliente", data.clienteId || null, empresaId, "Cliente"),
      conferirVenda(empresaId, data, existente),
      validarRefEmpresa("tecnico", data.responsavelTecnicoId, empresaId, "Responsável técnico"),
      validarRefsEmpresa("servico", data.servicos.map((s) => s.catalogoId), empresaId, "Serviço do catálogo"),
      validarRefsEmpresa("produto", data.produtos.map((p) => p.catalogoId), empresaId, "Produto do catálogo"),
      validarDestinatario(empresaId, data.clienteId, data.unidadeId, data.contatoClienteId),
      validarMateriaisDoOrcamento(empresaId, data.servicos),
      // Item NOVO exclusivo da tabela de preço de outro cliente não entra (lib/precos/catalogo-cliente)
      conferirCatalogoDoCliente(empresaId, data.clienteId,
        { servicoIds: data.servicos.map((s) => s.catalogoId), produtoIds: data.produtos.map((p) => p.catalogoId) },
        { servicoIds: servicosGravados.map((s) => s.servicoId), produtoIds: produtosGravados.map((p) => p.produtoId) }),
    ]);
  } catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }

  // COM-1: com "Ver só os próprios", só entra OS da pessoa; a que já estava ligada continua
  const ligadas = new Set((await prisma.orcamentoOs.findMany({ where: { orcamentoId: id }, select: { ordemServicoId: true } })).map((o) => o.ordemServicoId));
  const osNovas = [...new Set(data.ordensServicoIds)].filter((o) => !ligadas.has(o));
  if ((await idsNoEscopo(session.user!, "ordens", osNovas)).length !== osNovas.length) {
    return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });
  }

  // Valida que as OS vinculadas pertencem ao mesmo tenant e cliente (evita vínculo cross-tenant)
  if (data.ordensServicoIds.length) {
    const validas = await prisma.ordemServico.count({
      where: { id: { in: data.ordensServicoIds }, empresaId, clienteId: data.clienteId },
    });
    if (validas !== data.ordensServicoIds.length) {
      return NextResponse.json(
        { erro: "Há ordem de serviço que não é deste cliente. Escolha de novo." },
        { status: 400 }
      );
    }
  }

  // Destinatário que não veio: mantém o gravado se o cliente for o mesmo (trocou de cliente = solta)
  const mesmoCliente = data.clienteId === existente.clienteId;
  const destino = (novo: string | null | undefined, atual: string | null) =>
    (novo === undefined ? (mesmoCliente ? atual : null) : novo || null);

  // ISS: mantém a alíquota congelada no orçamento; só troca pela da regra de hoje (17/12, item 4: a de incidência,
  // para o local do orçamento) se pedirem
  const issAliquota = data.atualizarIss
    ? (await issDoOrcamentoNoBanco(empresaId, { clienteId: data.clienteId, unidadeId: destino(data.unidadeId, existente.unidadeId) })).aliquota
    : Number(existente.issAliquota);
  // "Orçamento E2": a regra de cobrança dos materiais é a congelada no orçamento (não a da configuração de hoje)
  // Parte 18c: do formulário só vem o frete; as outras despesas ficam como estão, e todas entram no total geral
  const gravadas = await prisma.orcamentoDespesa.findMany({ where: { orcamentoId: id }, select: { quantidade: true, valorUnitario: true, valorTotal: true, frete: true } });
  const frete = data.tipo === "PROPOSTA_CONTRATO" ? undefined : data.frete === null ? 0 : data.frete;
  const despesas = frete === undefined ? gravadas : [...gravadas.filter((d) => !d.frete), ...(frete > 0 ? [linhaDoFrete(frete)] : [])];
  const valores = montarValoresOrcamento(data, issAliquota, existente.cobrancaMateriais, despesas);
  // O custo dos materiais é decidido aqui (o gravado ou o custo médio), nunca o que veio do navegador
  await fixarCustosDosMateriais(empresaId, id, valores.servicos);
  // Preço que veio da tabela do cliente: travado; o que já estava gravado não pede de novo (lib/precos/trava-tabela)
  const trava = await verificarPrecoDeTabela({
    user: session.user!, empresaId, clienteId: data.clienteId, itens: itensDoOrcamentoParaTrava(valores),
    anteriores: await precosAnterioresDoOrcamento(id), motivo: data.motivoPrecoTabela,
  });
  // Falta (ou é curto) o motivo: o erro mora no campo do motivo; sem a permissão, vai para a faixa
  if (!trava.veredito.ok) return NextResponse.json({ erro: trava.veredito.erro, precoTabela: true, ...(trava.veredito.status === 400 ? { campos: { motivoPrecoTabela: trava.veredito.erro } } : {}) }, { status: trava.veredito.status });
  // Anotações 01/12 (D): a ART do cadastro do cliente (não veio: mantém a do orçamento, se o cliente é o mesmo);
  // com ART, o número é o dela (espelho)
  const artIdEfetivo = data.artId !== undefined ? data.artId : existente.clienteId === data.clienteId ? existente.artId : null;
  let artDoOrc: { id: string; numero: string } | null;
  try { artDoOrc = await artDoCliente(prisma, empresaId, data.clienteId, artIdEfetivo); }
  catch (e) { if (e instanceof ErroArt) return erroNoCampo("artId", e.message, e.status); throw e; }
  // RT/ART que não vieram: mantém os do orçamento (como garantias, normas e destinatário)
  const proposta = montarCamposProposta({
    ...data,
    responsavelTecnicoId: data.responsavelTecnicoId === undefined ? existente.responsavelTecnicoId : data.responsavelTecnicoId,
    artId: artDoOrc?.id ?? null,
    artNumero: artDoOrc ? artDoOrc.numero : data.artNumero === undefined ? existente.artNumero : data.artNumero,
  });
  // Nome em branco = automático (tipo da OS, equipamento, cliente/unidade ou itens)
  const nome = await nomeDoOrcamento(empresaId, data);

  // FX-12: a situação e a versão que a tela abriu, conferidas com o orçamento trancado (o envio, a aprovação pelo link
  // ou outra edição podem ter chegado no meio). Sem a versão (integração, tela antiga), só a situação
  const versao = typeof body.versao === "string" && body.gravarPorCima !== true ? body.versao : null;
  const validadeEm = data.validadeEm === undefined ? existente.validadeEm : data.validadeEm ? new Date(data.validadeEm) : null;
  const dados = {
    nome,
    // Garantias/não incluso/normas que não vieram: mantém o que o orçamento já tem
    ...camposCondicoes(data, existente),
    descricao: data.descricao ?? null,
    observacao: data.observacao ?? null,
    validadeEm,
    ...valores.campos,
    ...camposDaVenda(data, valores.totais.totalGeral),
    ...proposta,
  };
  const precoAlterado = trava.alteracoes.length && trava.veredito.ok && trava.veredito.motivo ? textoDaTrilha(trava.alteracoes, trava.veredito.motivo) : null;
  const registrarPreco = async (tx: Prisma.TransactionClient) => {
    if (frete !== undefined) await gravarFrete(tx, id, frete);
    if (precoAlterado) await registrarEvento({ empresaId, orcamentoId: id, tipo: "PRECO_TABELA", usuarioId: session.user!.id, detalhe: precoAlterado }, tx);
  };
  if (escolha.marca) {
    const g = await escolha.gravar();
    if (!g.ok) return g.resposta;
    data.clienteId = g.id ?? "";
  }
  const quem = { id: session.user!.id, role: session.user!.role };
  if (aprovada) {
    const dinheiroAntes = await retratoDoDesconto(prisma, id);
    const r = await editarVendaAprovada({
      empresaId, usuarioId: session.user!.id, id, versao, dados, valores, clienteId: data.clienteId,
      unidadeId: destino(data.unidadeId, existente.unidadeId),
      // A venda já fechada não volta a aguardar: acima do limite, a edição não salva
      registrar: async (tx) => { await registrarPreco(tx); await reavaliarDesconto(tx, { empresaId, orcamentoId: id, quem, antes: dinheiroAntes, vendaAprovada: true }); },
    }).catch((e) => { if (e instanceof ErroLimiteDesconto) return e; throw e; });
    if (r instanceof ErroLimiteDesconto) return NextResponse.json({ erro: r.message }, { status: 403 });
    // Outra pessoa editou enquanto isso: diz quem e pergunta, como no rascunho
    if (!r.ok && r.mudou) {
      const { quem, oque } = await quemEditouOrcamento(id);
      return NextResponse.json(corpoMudou(quem, [], oque), { status: 409 });
    }
    if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
    const salvo = await prisma.orcamento.findUniqueOrThrow({ where: { id } });
    return NextResponse.json({ ...salvo, vendaEditada: { aviso: r.aviso, fatura: r.fatura } });
  }
  const atualizado = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM orcamentos WHERE id = ${id} FOR UPDATE`;
    const agora = await tx.orcamento.findUniqueOrThrow({ where: { id }, select: { status: true, atualizadoEm: true } });
    if (agora.status !== existente.status || (versao && versao !== agora.atualizadoEm.toISOString())) return null;
    const codigo = await numeroEscolhido(tx, empresaId, data.codigo, existente.codigo, id);
    const antes = await retratoDoOrcamento(tx, id);
    const dinheiroAntes = await retratoDoDesconto(tx, id);
    if (reabre) await guardarAntesDeReabrir(tx, { empresaId, orcamentoId: id, usuarioId: session.user!.id });
    await apagarItensOrcamento(tx, id);
    await tx.orcamentoOs.deleteMany({ where: { orcamentoId: id } });

    const o = await tx.orcamento.update({
      where: { id },
      data: {
        ...dados,
        ...lembretesDaValidadeNova(existente.validadeEm, validadeEm),
        codigo,
        // O mesmo que o Reabrir: o ciclo recomeça, e a linha do tempo guarda o histórico
        ...(reabre && { status: "RASCUNHO" as const, ...CICLO_RECOMECA }),
        clienteId: data.clienteId,
        unidadeId: destino(data.unidadeId, existente.unidadeId),
        contatoClienteId: destino(data.contatoClienteId, existente.contatoClienteId),
        ordensServico: {
          create: data.ordensServicoIds.map((osId) => ({ ordemServicoId: osId })),
        },
      },
    });
    await gravarItensOrcamento(tx, id, valores);
    if (reabre) await registrarEvento({
      empresaId, orcamentoId: id, tipo: "STATUS", usuarioId: session.user!.id,
      detalhe: `${LABELS_STATUS_ORCAMENTO[existente.status] ?? existente.status} → ${LABELS_STATUS_ORCAMENTO.RASCUNHO}`,
    }, tx);
    await registrarPreco(tx);
    const mudouValor = await registrarMudancaDeTotal({ empresaId, orcamentoId: id, usuarioId: session.user!.id, antes: existente, depois: o }, tx);
    const comCampos = await registrarCampos(tx, { empresaId, orcamentoId: id, usuarioId: session.user!.id, antes });
    // Nenhum campo do histórico mudou: fica só quem editou e quando, para o aviso de edição ao mesmo tempo
    if (!comCampos && !mudouValor) await registrarEdicao({ empresaId, orcamentoId: id, usuarioId: session.user!.id }, tx);
    // Mudou itens ou desconto: acima do limite de quem salva, volta a aguardar aprovação
    const desconto = await reavaliarDesconto(tx, { empresaId, orcamentoId: id, quem, antes: dinheiroAntes });
    return desconto.atualizadoEm ? tx.orcamento.findUniqueOrThrow({ where: { id } }) : o;
  }).catch((e) => { if (e instanceof NumeroEmUso) return e; throw e; });
  if (atualizado instanceof NumeroEmUso) return erroNoCampo("codigo", atualizado.message, 409);
  if (!atualizado) {
    // Saiu de Rascunho no meio (enviado, aprovado): não há o que gravar por cima. Só outra edição: diz quem e pergunta
    const agora = await prisma.orcamento.findUnique({ where: { id }, select: { status: true } });
    if (agora?.status !== existente.status) return NextResponse.json({ erro: MSG_ORCAMENTO_MUDOU }, { status: 409 });
    const { quem, oque } = await quemEditouOrcamento(id);
    return NextResponse.json(corpoMudou(quem, [], oque), { status: 409 });
  }

  return NextResponse.json(atualizado);
}

/**
 * Inativa o orçamento — soft-delete: vira CANCELADO (nada é apagado; itens, vínculos
 * com OS e o link público são preservados) e pode ser reaberto depois.
 * Bloqueia orçamento que virou contrato, entrou no financeiro ou está aprovado em execução numa OS.
 */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("orcamentos", "excluir");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("orcamento", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;

  // Mesma regra da ação em massa (lib/acoes-massa/regras.ts)
  const r = await cancelarOrcamento(id, { empresaId, usuarioId: guard.session.user!.id, usuarioNome: guard.session.user!.name ?? "usuário" });
  if (!r.ok) return NextResponse.json({ erro: r.codigo === "nao_encontrado" ? "Orçamento não encontrado. Atualize a página." : r.motivo }, { status: statusHttp(r) });
  return NextResponse.json({ ok: true, status: "CANCELADO" });
}

/** Reabre um orçamento cancelado (volta para RASCUNHO, editável). Exige "editar". */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("orcamentos", "editar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("orcamento", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const body = await req.json().catch(() => ({}));
  if (body?.ativo !== true) return NextResponse.json({ erro: "Ação inválida. Atualize a página e tente de novo." }, { status: 400 });

  const r = await reativarOrcamento(id, { empresaId, usuarioId: guard.session.user!.id, usuarioNome: guard.session.user!.name ?? "usuário" });
  if (!r.ok) return NextResponse.json({ erro: "Orçamento não encontrado. Atualize a página." }, { status: statusHttp(r) });
  return NextResponse.json({ ok: true, status: r.dados?.status });
}
