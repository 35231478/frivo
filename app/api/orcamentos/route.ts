import { ignorarAcento } from "@/lib/busca-sem-acento";
import { idsNoEscopo } from "@/lib/escopo/proprios-server";
import { gravarFrete, linhaDoFrete, NumeroEmUso, numeroEscolhido } from "@/lib/orcamentos/frete-e-numero-server";
import { prepararEscolha } from "@/lib/clientes/escolha-server";
import { NextRequest, NextResponse } from "next/server";
import { issDoOrcamentoNoBanco } from "@/lib/orcamentos/iss-orcamento-server";
import { vincularOrcamentoCriado } from "@/lib/whatsapp/os-server";
import { erroDeValidacao, erroNoCampo } from "@/lib/forms/erros-server";
import { artDoCliente, ErroArt } from "@/lib/arts/art-server";
import { comEscopo, filtroOrcamentos } from "@/lib/escopo/proprios";
import { registrarEvento } from "@/lib/orcamentos/ciclo-server";
import { reavaliarDesconto } from "@/lib/orcamentos/aprovacao-desconto-server";
import { itensDoOrcamentoParaTrava, verificarPrecoDeTabela } from "@/lib/precos/trava-tabela-server";
import { textoDaTrilha } from "@/lib/precos/trava-tabela";
import { StatusOrcamento, TipoOrcamento } from "@prisma/client";
import { daLista } from "@/lib/listagem/valor-do-endereco";
import { erroClienteInativo } from "@/lib/clientes/cliente-inativo-server";
import { prisma } from "@/lib/prisma";
import { respostaRefEmpresa, validarRefEmpresa, validarRefsEmpresa } from "@/lib/ref-empresa";
import { conferirCatalogoDoCliente } from "@/lib/precos/catalogo-cliente-server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { confirmarRetorno, ErroRetornoFechado, travarRetornoAberto } from "@/lib/retornos/pendencia-server";
import { orcamentoSchema } from "@/lib/validations";
import { camposCondicoes, montarValoresOrcamento, montarCamposProposta } from "@/lib/orcamento-helpers";
import { camposDaVenda, conferirVenda, vendedorAtivo } from "@/lib/orcamentos/venda-server";
import { nomeDoOrcamento } from "@/lib/orcamentos/nome-server";
import { destinatarioSugerido, padroesOrcamento, validadeDoPadrao, validarDestinatario } from "@/lib/orcamentos/padroes-server";
import { periodoInstanteBR } from "@/lib/fuso";
import { comNumero } from "@/lib/numeracao-server";
import { gravarItensOrcamento, validarMateriaisDoOrcamento } from "@/lib/orcamentos/materiais-server";
import { fixarCustosDosMateriais } from "@/lib/orcamentos/estoque-margem-server";
import { fecharPendenciasPeloOrcamento, semDerrubarPendencia } from "@/lib/orcamentos/pendencia-server";
import { levarFotosDaVistoria } from "@/lib/orcamentos/fotos-vistoria-server";
import type { Permissoes } from "@/lib/permissoes";
import { tiposQuePodeTratar } from "@/lib/ocorrencias/regras";
import { semDerrubarOcorrencias } from "@/lib/ocorrencias/servidor";
import { ligarOcorrenciasAoOrcamento, vendedorPorIndicacao } from "@/lib/ocorrencias/orcamento-server";

export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("orcamentos", "visualizar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;

  const { searchParams } = new URL(req.url);
  const status = daLista(searchParams.get("status"), StatusOrcamento);
  const tipo = daLista(searchParams.get("tipo"), TipoOrcamento);
  const clienteId = searchParams.get("clienteId");
  const dataInicio = searchParams.get("dataInicio");
  const dataFim = searchParams.get("dataFim");
  const busca = searchParams.get("busca") ?? "";

  const where: any = { empresaId };
  if (status) where.status = status;
  if (tipo) where.tipo = tipo;
  if (clienteId) where.clienteId = clienteId;
  if (dataInicio || dataFim) {
    where.criadoEm = periodoInstanteBR(dataInicio, dataFim) ?? {}; // dias de Brasília
  }
  if (busca) {
    where.OR = [
      { codigo: { contains: busca, mode: "insensitive" } },
      { nome: { contains: busca, mode: "insensitive" } },
      { cliente: { nome: { contains: busca, mode: "insensitive" } } },
      { cliente: { nomeFantasia: { contains: busca, mode: "insensitive" } } },
    ];
  }

  const orcamentos = await prisma.orcamento.findMany({
    where: comEscopo(await ignorarAcento("Orcamento", empresaId, where), filtroOrcamentos(session.user)), // COM-1: "Ver só os próprios"
    include: {
      cliente: { select: { id: true, nome: true, nomeFantasia: true } },
      _count: { select: { ordensServico: true } },
    },
    orderBy: { criadoEm: "desc" },
    take: 100,
  });

  return NextResponse.json(orcamentos);
}

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("orcamentos", "criar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const usuarioId = session.user!.id;

  const body = await req.json();
  const parsed = orcamentoSchema.safeParse(body);
  if (!parsed.success) {
    return erroDeValidacao(parsed.error);
  }
  const data = parsed.data;

  // Cadastro único, fase 2: quem ainda não é Cliente (prefixo no valor) é conferido aqui, sem gravar; as conferências
  // seguem com o cliente que já existe (vazio quando ainda vai nascer) e a etiqueta só é marcada logo antes do INSERT
  const escolha = await prepararEscolha(session.user!, "cliente", data.clienteId, "clienteId");
  if (!escolha.ok) return escolha.resposta;
  data.clienteId = escolha.paraConferir ?? "";
  // Da OS que já existe, o orçamento sai mesmo com o cliente inativo: a OS segue até o fim
  const inativo = data.osOrigemId ? null : await erroClienteInativo(empresaId, data.clienteId);
  if (inativo) return erroNoCampo("clienteId", inativo, 400);

  // Cliente, responsável técnico e itens do catálogo precisam ser da mesma empresa
  try {
    await Promise.all([
      validarRefEmpresa("cliente", data.clienteId || null, empresaId, "Cliente"),
      validarRefEmpresa("tecnico", data.responsavelTecnicoId, empresaId, "Responsável técnico"),
      validarRefsEmpresa("servico", data.servicos.map((s) => s.catalogoId), empresaId, "Serviço do catálogo"),
      validarRefsEmpresa("produto", data.produtos.map((p) => p.catalogoId), empresaId, "Produto do catálogo"),
      validarDestinatario(empresaId, data.clienteId, data.unidadeId, data.contatoClienteId),
      conferirVenda(empresaId, data),
      // E3.3: materiais das linhas de serviço (regra pura + produtos da empresa)
      validarMateriaisDoOrcamento(empresaId, data.servicos),
      // Anotações 03/12: item exclusivo da tabela de preço de outro cliente não entra (lib/precos/catalogo-cliente)
      conferirCatalogoDoCliente(empresaId, data.clienteId, { servicoIds: data.servicos.map((s) => s.catalogoId), produtoIds: data.produtos.map((p) => p.catalogoId) }),
    ]);
  } catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }

  // COM-1: com "Ver só os próprios", a OS de outra pessoa não entra no orçamento
  const osPedidas = [...new Set([...data.ordensServicoIds, ...(data.osOrigemId ? [data.osOrigemId] : [])])];
  if ((await idsNoEscopo(session.user!, "ordens", osPedidas)).length !== osPedidas.length) {
    return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });
  }

  // Valida que as OS vinculadas pertencem ao mesmo tenant e cliente (evita vínculo cross-tenant)
  if (data.ordensServicoIds.length) {
    const validas = await prisma.ordemServico.count({
      where: { id: { in: data.ordensServicoIds }, empresaId, clienteId: data.clienteId },
    });
    if (validas !== data.ordensServicoIds.length) {
      return NextResponse.json(
        { erro: "Há ordem de serviço de outro cliente. Confira as escolhidas." },
        { status: 400 }
      );
    }
  }
  // Frente F, item 1: o orçamento clonado é da empresa e do escopo de quem clona ("Ver só os próprios"); o cliente pode ser outro
  const copiaDe = data.copiaDeId
    ? await prisma.orcamento.findFirst({ where: comEscopo({ id: data.copiaDeId, empresaId }, filtroOrcamentos(session.user)), select: { id: true, codigo: true, clienteId: true, osOrigemId: true } })
    : null;
  if (data.copiaDeId && !copiaDe) {
    return NextResponse.json({ erro: "O orçamento de origem da cópia não foi encontrado" }, { status: 400 });
  }
  // R5: a OS de onde o orçamento nasce (a vistoria) também é da empresa e do cliente
  const osOrigem = data.osOrigemId
    ? await prisma.ordemServico.findFirst({ where: { id: data.osOrigemId, empresaId, clienteId: data.clienteId }, select: { unidadeId: true } })
    : null;
  if (data.osOrigemId && !osOrigem) {
    return NextResponse.json({ erro: "A OS de origem é de outro cliente. Escolha outra." }, { status: 400 });
  }
  // A OS que dá o contexto (o "Para:" sugerido e o nome automático): as vinculadas ou, sem elas, a de origem
  const osDoContexto = data.ordensServicoIds.length || !data.osOrigemId ? data.ordensServicoIds : [data.osOrigemId];

  // Nova venda: outro vendedor só com "Trocar vendedor" (COM-1); fica na linha do tempo
  const outroVendedor = data.vendedorId && data.vendedorId !== usuarioId ? data.vendedorId : null;
  if (outroVendedor && !pode(session.user!.permissoes as Permissoes, "orcamentos", "trocarVendedor", session.user!.role)) {
    return NextResponse.json({ erro: "Escolher outro vendedor pede a permissão Orçamentos › Trocar vendedor." }, { status: 403 });
  }
  const vendedorEscolhido = outroVendedor ? await vendedorAtivo(empresaId, outroVendedor) : null;
  if (outroVendedor && !vendedorEscolhido) return erroNoCampo("vendedorId", "O vendedor precisa ser um usuário ativo da empresa.", 400);

  const tokenPublico = crypto.randomUUID();
  // Campo que não veio = padrão de Configurações (validade, garantias, não incluso, normas, RT padrão)
  const comErro = <T,>(p: Promise<T>) => p.then((v) => ({ v }), (e: unknown) => ({ e }));
  // Leituras que não dependem uma da outra saem juntas; as recusas seguem na ordem de sempre
  const [padroes, { sugerido, unidadeId, iss }, artLida, nome] = await Promise.all([
    padroesOrcamento(empresaId),
    (async () => {
      const sugerido = data.unidadeId === undefined || data.contatoClienteId === undefined
        ? await destinatarioSugerido(empresaId, data.clienteId, osDoContexto, data.unidadeId)
        : null;
      // R5: o orçamento que nasce da OS é para o local onde ela foi feita (a unidade dela, o que vier no corpo não vale)
      const unidadeId = osOrigem ? osOrigem.unidadeId : data.unidadeId === undefined ? sugerido!.unidadeId : data.unidadeId || null;
      // ISS (17/12, item 4): a alíquota da regra de incidência HOJE (município do prestador; o local só na exceção de
      // Dados fiscais), para o local do orçamento, fica congelada nele
      return { sugerido, unidadeId, iss: await issDoOrcamentoNoBanco(empresaId, { clienteId: data.clienteId, unidadeId }) };
    })(),
    // Anotações 01/12 (D): a ART do cadastro do cliente; com ela, o número é o dela (espelho)
    comErro(artDoCliente(prisma, empresaId, data.clienteId, data.artId)),
    // Nome em branco = automático (tipo da OS, equipamento, cliente/unidade ou itens)
    nomeDoOrcamento(empresaId, { ...data, ordensServicoIds: osDoContexto }),
  ]);
  // "Orçamento E2": a regra de cobrança dos materiais é a da EMPRESA hoje, congelada no orçamento (o navegador não escolhe)
  const frete = data.tipo === "PROPOSTA_CONTRATO" ? 0 : data.frete ?? 0;
  const valores = montarValoresOrcamento(data, iss.aliquota, padroes.cobrancaMateriais, frete > 0 ? [linhaDoFrete(frete)] : []);
  const [trava] = await Promise.all([
    // Preço que veio da tabela do cliente: travado (só com a permissão e o motivo — lib/precos/trava-tabela)
    verificarPrecoDeTabela({ user: session.user!, empresaId, clienteId: data.clienteId, itens: itensDoOrcamentoParaTrava(valores), motivo: data.motivoPrecoTabela }),
    // O custo dos materiais é decidido aqui (custo médio), nunca o que veio do navegador
    fixarCustosDosMateriais(empresaId, null, valores.servicos),
  ]);
  // Falta (ou é curto) o motivo: o erro mora no campo do motivo; sem a permissão, vai para a faixa
  if (!trava.veredito.ok) return NextResponse.json({ erro: trava.veredito.erro, precoTabela: true, ...(trava.veredito.status === 400 ? { campos: { motivoPrecoTabela: trava.veredito.erro } } : {}) }, { status: trava.veredito.status });
  if ("e" in artLida) { if (artLida.e instanceof ErroArt) return erroNoCampo("artId", artLida.e.message, artLida.e.status); throw artLida.e; }
  const artDoOrc = artLida.v;
  const comArt = { ...data, artId: artDoOrc?.id ?? null, artNumero: artDoOrc ? artDoOrc.numero : data.artNumero };
  const proposta = montarCamposProposta(
    comArt.responsavelTecnicoId === undefined ? { ...comArt, responsavelTecnicoId: padroes.responsavelTecnicoId } : comArt,
  );
  // A34: as ocorrências do painel (só os tipos que a pessoa trata). Comissão por indicação ligada: o vendedor nasce =
  // o técnico que indicou todas (o login dele); senão, quem criou
  const tiposOcorrencia = data.ocorrenciaIds?.length ? tiposQuePodeTratar(session.user!.permissoes as Permissoes, session.user!.role) : [];
  const vendedorIndicado = tiposOcorrencia.length ? await semDerrubarOcorrencias("vendedor por indicação", () => vendedorPorIndicacao(empresaId, data.ocorrenciaIds!)) : null;

  // Retorno programado: nasceu do "Cliente confirmou" → o retorno fica Confirmado e ligado a ele (sem Retorno › gerenciar
  // ou com o módulo desligado, o retorno fica como estava)
  const retornoId = data.retornoId && pode(session.user!.permissoes as Permissoes, "retornos", "gerenciar", session.user!.role)
    && !(await exigirModuloNaApi(empresaId, "retornos")) ? data.retornoId : null;

  // Cadastro único, fase 2: tudo conferido; agora o cadastro ganha a etiqueta Cliente (com a linha no Histórico)
  if (escolha.marca) {
    const g = await escolha.gravar();
    if (!g.ok) return g.resposta;
    data.clienteId = g.id ?? "";
  }

  // Número pelo contador da empresa, sob trava, na mesma transação do INSERT (nunca duplica). O trocado à mão é conferido
  // sob a mesma trava; o contador continua do maior já usado
  let orcamento;
  try {
  orcamento = await comNumero(empresaId, "orcamento", async (automatico, tx) => {
      const codigo = await numeroEscolhido(tx, empresaId, data.codigo, automatico);
      if (retornoId) await travarRetornoAberto(tx, empresaId, retornoId, data.clienteId);
      const criado = await tx.orcamento.create({
        data: {
          empresaId,
          codigo,
          nome,
          ...camposCondicoes(data, padroes),
          // Leva D: as opções do documento do cliente nascem com o padrão da empresa
          mostrarMateriais: padroes.mostrarMateriais,
          // "Orçamento E2": a regra com que o orçamento nasce (mudar a configuração depois não o altera)
          cobrancaMateriais: padroes.cobrancaMateriais,
          clienteId: data.clienteId,
          unidadeId,
          contatoClienteId: data.contatoClienteId === undefined ? sugerido!.contatoClienteId : data.contatoClienteId || null,
          criadoPorId: usuarioId,
          // COM-1: o vendedor nasce = quem criou (travado; só "Trocar vendedor" muda, com motivo na trilha)
          vendedorId: vendedorEscolhido?.id ?? vendedorIndicado ?? usuarioId,
          descricao: data.descricao ?? null,
          observacao: data.observacao ?? null,
          validadeEm: data.validadeEm === undefined ? validadeDoPadrao(padroes.validadeDias) : data.validadeEm ? new Date(data.validadeEm) : null,
          ...valores.campos,
          ...camposDaVenda(data, valores.totais.totalGeral),
          tokenPublico,
          ...proposta,
          // A cópia para o mesmo cliente continua da mesma vistoria (é dela que a OS tira os aparelhos)
          osOrigemId: data.osOrigemId || (copiaDe?.clienteId === data.clienteId ? copiaDe.osOrigemId : null),
          ordensServico: {
            create: data.ordensServicoIds.map((osId) => ({ ordemServicoId: osId })),
          },
        },
      });
      // Linhas em ordem: serviço → materiais (snapshot) → produtos → peças derivadas
      await gravarItensOrcamento(tx, criado.id, valores);
      if (frete > 0) await gravarFrete(tx, criado.id, frete);
      if (trava.alteracoes.length && trava.veredito.ok && trava.veredito.motivo) {
        await registrarEvento({ empresaId, orcamentoId: criado.id, tipo: "PRECO_TABELA", usuarioId, detalhe: textoDaTrilha(trava.alteracoes, trava.veredito.motivo) }, tx);
      }
      if (vendedorEscolhido) {
        await registrarEvento({ empresaId, orcamentoId: criado.id, tipo: "VENDEDOR", usuarioId, detalhe: `Vendedor: ${vendedorEscolhido.nome}, escolhido ao criar` }, tx);
      }
      // Clone: a trilha dos dois diz de onde veio e para onde foi (o original não muda em nada além da linha na trilha)
      if (copiaDe) {
        await registrarEvento({ empresaId, orcamentoId: criado.id, tipo: "COPIA", usuarioId, detalhe: `Cópia do ${copiaDe.codigo}` }, tx);
        await registrarEvento({ empresaId, orcamentoId: copiaDe.id, tipo: "COPIADO", usuarioId, detalhe: `Copiado para o ${criado.codigo}` }, tx);
      }
      if (retornoId) await confirmarRetorno(empresaId, retornoId, { orcamentoId: criado.id, clienteId: criado.clienteId }, session.user!.name ?? "Usuário", tx);
      // Acima do limite de desconto de quem cria, nasce aguardando aprovação
      const desconto = await reavaliarDesconto(tx, { empresaId, orcamentoId: criado.id, quem: { id: usuarioId, role: session.user!.role }, antes: null });
      return desconto.atualizadoEm ? tx.orcamento.findUniqueOrThrow({ where: { id: criado.id } }) : criado;
  });
  } catch (e) {
    if (e instanceof NumeroEmUso) return erroNoCampo("codigo", e.message, 409);
    if (e instanceof ErroRetornoFechado) return NextResponse.json({ erro: e.message }, { status: 409 });
    throw e;
  }

  // Atendimento WhatsApp (PR 4): criado a partir da conversa → fica ligado a ela (nunca derruba o orçamento)
  if (data.conversaWhatsappId) await vincularOrcamentoCriado(session.user!, empresaId, data.conversaWhatsappId, { id: orcamento.id, codigo: orcamento.codigo, clienteId: orcamento.clienteId });
  // R5: o orçamento nasceu da OS (origem ou vinculada): a pendência "Orçamento a fazer" dela fecha (nunca derruba o orçamento)
  await semDerrubarPendencia(() => fecharPendenciasPeloOrcamento(empresaId, orcamento, [data.osOrigemId, ...data.ordensServicoIds], usuarioId!));
  // Vistoria: as fotos dela entram na proposta (rascunho: dá para tirar); quem não vê OS cria sem elas
  if (data.osOrigemId && pode(session.user!.permissoes as Permissoes, "ordens", "visualizar", session.user!.role)) {
    await semDerrubarPendencia(() => levarFotosDaVistoria(empresaId, orcamento.id, data.osOrigemId!, usuarioId!));
  }
  // A34: as ocorrências escolhidas ficam ligadas ao orçamento (nunca derruba o orçamento)
  if (tiposOcorrencia.length) {
    await semDerrubarOcorrencias("orçamento", () => ligarOcorrenciasAoOrcamento(empresaId, data.ocorrenciaIds!, orcamento, usuarioId!, tiposOcorrencia));
    if (!vendedorEscolhido && vendedorIndicado && vendedorIndicado !== usuarioId) {
      await semDerrubarOcorrencias("trilha do vendedor", () => registrarEvento({ empresaId, orcamentoId: orcamento.id, tipo: "VENDEDOR", usuarioId: usuarioId!, detalhe: "Vendedor: o técnico que indicou as pendências (comissão por indicação, Configurações › Pendências técnicas)." }));
    }
  }

  return NextResponse.json(orcamento, { status: 201 });
}
