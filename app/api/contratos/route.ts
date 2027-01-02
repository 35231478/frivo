import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { faturamentoParaGravar } from "@/lib/contratos/faturamento-server";
import { prepararEscolha } from "@/lib/clientes/escolha-server";
import { artDoCliente, definirArtDoContrato, ErroArt } from "@/lib/arts/art-server";
import { contratoPublicoSchema } from "@/lib/contratos/publico";
import { ErroContratoPublico, publicoParaGravar, type ContratoPublicoGravar } from "@/lib/contratos/publico-server";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { erroDeValidacao, erroNoCampo } from "@/lib/forms/erros-server";
import { salvarRegrasDoContrato } from "@/lib/atendimento/prazo-server";
import { erroClienteInativo } from "@/lib/clientes/cliente-inativo-server";
import { prisma } from "@/lib/prisma";
import { respostaRefEmpresa, validarRefEmpresa, validarRefsEmpresa } from "@/lib/ref-empresa";
import { exigirAlgumaPermissao, exigirPermissao } from "@/lib/permissoes-server";
import { faltaPermissaoAutomacao } from "@/lib/contratos/automacao";
import { semCamposSemRotina } from "@/lib/contratos/opcoes-sem-rotina";
import { contratoSchema } from "@/lib/validations";
import { espiarProximo } from "@/lib/numeracao-server";
import { NUMERACOES } from "@/lib/numeracao";
import { ErroOrcamentoDoContrato, orcamentoParaContrato, type ContratoDoOrcamento } from "@/lib/contratos/do-orcamento-server";
import { licitacaoParaLigar, ligarContratoNaLicitacao } from "@/lib/licitacoes/contrato-server";
import { contratoGeraFinanceiro, gerarPrevisaoContratoContasReceber } from "@/lib/financeiro-server";
import { ErroItensContrato, gravarItensDoContrato, itensParaGravar } from "@/lib/contratos/itens-server";
import { itensDaCobranca, problemaDoContratoSemValor } from "@/lib/contratos/itens";
import { pode } from "@/lib/permissoes";
import { vendedorAtivo } from "@/lib/orcamentos/venda-server";
import { valorTotalDaVigencia } from "@/lib/contratos/renovacao";
import { repeticaoParaGravar } from "@/lib/financeiro/contrato-previsao";
import { erroDasEquipesDoContrato } from "@/lib/contratos/equipe-preventiva-server";
import { nomeDaEquipePreventiva } from "@/lib/contratos/equipe-preventiva";

export async function GET(req: NextRequest) {
  // PMOC B-1: o plano escolhe o contrato do cliente (a lista é só número, tipo e status)
  const guard = await exigirAlgumaPermissao([["contratos", "visualizar"], ["ordens", "criar"], ["financeiro", "medicoes"], ["pmoc", "criar"], ["pmoc", "editar"]]);
  if (guard.erro) return guard.resposta;
  // A lista da empresa inteira é do escritório; no app, o colaborador chega ao cliente e ao equipamento pela OS dele
  const painel = bloqueioPainelTecnico(guard.session);
  if (painel) return painel;
  const { session } = guard;

  const empresaId = session.user!.empresaId;
  const { searchParams } = new URL(req.url);
  const clienteId = searchParams.get("clienteId");

  const contratos = await prisma.contrato.findMany({
    where: { empresaId, ...(clienteId && { clienteId }) },
    select: {
      id: true, numero: true, nome: true, tipo: true, status: true, clienteId: true,
      // O plano em branco mostra "Do contrato: Equipe X" (components/pmoc/pmoc-editor)
      equipePreventiva: { select: { nome: true } }, tecnicoPreventiva: { select: { nome: true } },
    },
    orderBy: { criadoEm: "desc" },
  });

  return NextResponse.json(contratos.map(({ equipePreventiva, tecnicoPreventiva, ...c }) => ({ ...c, equipe: nomeDaEquipePreventiva({ equipePreventiva, tecnicoPreventiva }) })));
}

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("contratos", "criar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;

  const empresaId = session.user!.empresaId;
  const body = await req.json();
  const parsed = contratoSchema.safeParse(body);

  if (!parsed.success) {
    return erroDeValidacao(parsed.error);
  }
  const publico = body?.publico ? contratoPublicoSchema.safeParse(body.publico) : null;
  if (publico && !publico.success) return erroDeValidacao(publico.error);
  // Orçamento de ponta a ponta (22/12): o campo nasce com o prefixo ("CT-"); salvo só com ele, o contrato ficava com o
  // número "CT-". Só o prefixo = o próximo número da empresa (o mesmo do "Gerar automático")
  const prefixo = NUMERACOES.contrato.prefixo;
  if (new RegExp(`^${prefixo}-?$`, "i").test(parsed.data.numero.trim())) parsed.data.numero = await espiarProximo(empresaId, "contrato");

  const comEsteNumero = () => prisma.contrato.findUnique({ where: { numero_empresaId: { numero: parsed.data.numero, empresaId } }, select: { id: true } });
  let dup = await comEsteNumero();
  // O número sugerido pela tela (ninguém mexeu) foi usado por outra pessoa no meio do caminho: vale o próximo
  if (dup && body?.numeroAutomatico === true) {
    parsed.data.numero = await espiarProximo(empresaId, "contrato");
    dup = await comEsteNumero();
  }
  if (dup) return erroNoCampo("numero", "Número de contrato já cadastrado", 409);

  // PR3-A/B: a automação do faturamento fatura sem ninguém olhar — pede Financeiro › Medições (+ Fiscal / Contas a receber)
  const faltaAutomacao = faltaPermissaoAutomacao(parsed.data, {}, session.user!);
  if (faltaAutomacao) return NextResponse.json({ erro: faltaAutomacao }, { status: 403 });
  const { unidadeIds, recorrenciasLocais: _recorrenciaAntiga, prazosAtendimento, dataInicio, dataFim, valorMensal, valorTotal: _valorTotalDigitado, responsavelTecnicoId, tipoOsRecorrenciaId, tecnicoRecorrenciaId, artVencimento, artId, origemOrcamentoId, origemLicitacaoId, categoriaId, centroCustoId, contaBancariaId, formaPagamento, primeiroVencimento, observacoesPagamento, observacaoNota, itens: itensDaTela, descontoTipo, desconto, servicoId: servicoDaTela, ...resto } = parsed.data;
  void _valorTotalDigitado; // derivado: valor da cobrança × cobranças na vigência (abaixo)
  // Cadastro único, fase 2: quem ainda não é Cliente é conferido aqui (permissão no servidor, sem gravar); a etiqueta
  // Cliente só é marcada logo antes de criar o contrato
  const escolha = await prepararEscolha(session.user!, "cliente", resto.clienteId, "clienteId");
  if (!escolha.ok) return escolha.resposta;
  resto.clienteId = escolha.paraConferir ?? "";
  // OR-07: o contrato do orçamento aprovado (da empresa, no escopo, comum, aprovado, do mesmo cliente e ainda sem contrato)
  let doOrcamento: ContratoDoOrcamento | null = null;
  if (origemOrcamentoId) {
    try { doOrcamento = await orcamentoParaContrato(empresaId, origemOrcamentoId, session.user!, resto.clienteId); }
    catch (e) {
      if (!(e instanceof ErroOrcamentoDoContrato)) throw e;
      return e.campo ? erroNoCampo(e.campo, e.message, e.status) : NextResponse.json({ erro: e.message }, { status: e.status });
    }
  }
  const inativo = await erroClienteInativo(empresaId, resto.clienteId);
  if (inativo) return erroNoCampo("clienteId", inativo, 400);
  // O vendedor é quem cria (ou o do orçamento); escolher outra pessoa pede Orçamentos › Trocar vendedor
  const vendedorPadrao = doOrcamento?.vendedorId ?? session.user!.id;
  const vendedorId = typeof body?.vendedorId === "string" && body.vendedorId ? body.vendedorId : vendedorPadrao;
  if (vendedorId !== vendedorPadrao) {
    const u = session.user!;
    if (!pode(u.permissoes, "orcamentos", "trocarVendedor", u.role)) return erroNoCampo("vendedorId", "Trocar o vendedor pede a permissão Orçamentos › Trocar vendedor.", 403);
    if (!(await vendedorAtivo(empresaId, vendedorId))) return erroNoCampo("vendedorId", "Vendedor não encontrado ou inativo. Escolha outro.", 400);
  }
  // Licitações › Execução › Gerar contrato: a licitação ganha de origem (do mesmo cliente e ainda sem contrato)
  let licitacaoId: string | null = null;
  try { licitacaoId = await licitacaoParaLigar(session.user!, origemLicitacaoId, resto.clienteId); }
  catch (e) { return NextResponse.json({ erro: (e as Error).message }, { status: 409 }); }
  // A recorrência de OS por local NÃO é mais gravada (anotação do dono, 30/11: a OS periódica vem do plano de
  // manutenção). O campo ainda é aceito (tela aberta antes da atualização) e ignorado; as linhas antigas ficam como estão.
  void _recorrenciaAntiga;
  // Repetir a cada N meses ou anos: o intervalo de nome próprio fica só na periodicidade
  const repeticao = repeticaoParaGravar(resto);
  // Contratos (itens, 15/12): os itens e o desconto; o valor da cobrança e o serviço da nota são DERIVADOS deles.
  // Tela antiga (sem itens): o valor e o serviço que ela mandou viram um item único.
  const entradaItens = itensDaTela
    ? { itens: itensDaTela, descontoTipo, desconto }
    : { itens: itensDaCobranca({ numero: resto.numero, valorMensal, servicoId: servicoDaTela, ...repeticao }) };
  // O contrato que cobra não nasce sem item nem valor (a tela confere igual, com o erro no campo)
  const semValor = problemaDoContratoSemValor({
    status: resto.status, faturamentoAutomatico: resto.faturamentoAutomatico, itens: entradaItens.itens,
    desconto: itensDaTela ? { tipo: descontoTipo ?? null, valor: desconto ?? null } : { tipo: null, valor: null },
  });
  if (semValor) return erroNoCampo(semValor.campo, semValor.erro, 400);
  let itensGravar: Awaited<ReturnType<typeof itensParaGravar>>;
  let faturamentoGravar: Awaited<ReturnType<typeof faturamentoParaGravar>>;
  // Cliente, locais, tipos de OS, técnicos e serviços dos itens precisam ser da mesma empresa
  try {
    [itensGravar, faturamentoGravar] = await Promise.all([
      itensParaGravar(empresaId, entradaItens),
      // PR2: categoria, centro de custo e conta de recebimento da empresa (e ativos)
      faturamentoParaGravar(empresaId, { categoriaId, centroCustoId, contaBancariaId, formaPagamento, primeiroVencimento, observacoesPagamento, observacaoNota }),
      validarRefEmpresa("cliente", resto.clienteId || null, empresaId, "Cliente"),
      validarRefsEmpresa("unidade", unidadeIds, empresaId, "Local"),
      validarRefsEmpresa("tipoOs", [tipoOsRecorrenciaId], empresaId, "Tipo de OS"),
      validarRefsEmpresa("tecnico", [responsavelTecnicoId, tecnicoRecorrenciaId], empresaId, "Técnico"),
    ]);
  } catch (e) {
    if (e instanceof ErroItensContrato) return erroNoCampo(e.campo, e.message, 400);
    const r = respostaRefEmpresa(e); if (r) return r; throw e;
  }
  // Equipe da preventiva e reserva: em cada uma, uma equipe OU um colaborador, da empresa e ativo
  const equipeInvalida = await erroDasEquipesDoContrato(empresaId, resto);
  if (equipeInvalida) return erroNoCampo(equipeInvalida.campo, equipeInvalida.erro, 400);
  // Anotações 01/12 (D): a ART escolhida tem de ser do cadastro deste cliente
  try { await artDoCliente(prisma, empresaId, resto.clienteId, artId); }
  catch (e) { if (e instanceof ErroArt) return erroNoCampo("artId", e.message, e.status); throw e; }

  if (escolha.marca) {
    const g = await escolha.gravar();
    if (!g.ok) return g.resposta;
    resto.clienteId = g.id ?? "";
  }

  // Contrato público: conferido depois do cliente gravado (o fiscal e o gestor são contatos dele)
  let publicoGravar: Partial<ContratoPublicoGravar> = {};
  try { if (publico?.data) publicoGravar = await publicoParaGravar(empresaId, resto.clienteId, publico.data); }
  catch (e) { if (e instanceof ErroContratoPublico) return erroNoCampo(e.campo, e.message, 400); throw e; }

  // Duas pessoas salvando no mesmo instante com o mesmo número: a conferência lá em cima não vê a outra, e a trava única do
  // banco recusa a segunda. Vira aviso no campo; Salvar de novo pega o próximo número (não repete aqui sozinho: um clique
  // duplo faria dois contratos)
  const numeroTomado = (e: unknown) => {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002" && String(e.meta?.target).includes("numero")) return null;
    throw e;
  };
  const contrato = await prisma.contrato.create({
    data: {
      ...publicoGravar,
      // CT-08: renovação automática e alertas por contrato não existem (as colunas ficam com o padrão do banco)
      ...semCamposSemRotina(resto),
      ...repeticao,
      empresaId,
      dataInicio: new Date(dataInicio),
      dataFim: dataFim ? new Date(dataFim) : null,
      // Derivados dos itens: valor da cobrança, desconto, serviço da nota e o total da vigência
      ...itensGravar.contrato,
      // PR2: classificação e informações de pagamento das cobranças
      ...faturamentoGravar,
      valorTotal: valorTotalDaVigencia(itensGravar.contrato.valorMensal, dataInicio.slice(0, 10), dataFim ? dataFim.slice(0, 10) : null, repeticao),
      responsavelTecnicoId: responsavelTecnicoId || null,
      tipoOsRecorrenciaId: tipoOsRecorrenciaId || null,
      tecnicoRecorrenciaId: tecnicoRecorrenciaId || null,
      artVencimento: artVencimento ? new Date(artVencimento) : null,
      // COM-1.2: o vendedor escolhido na criação; depois, travado ("Trocar vendedor" muda, com histórico)
      vendedorId,
      origemOrcamentoId: doOrcamento?.orcamentoId ?? null,
      // PJ4.2 (item 17): a opção do material de campo vale a partir de agora
      materiaisCampoDesde: resto.materiaisCampo ? new Date() : null,
      unidades: {
        create: unidadeIds.map((unidadeId) => ({ unidadeId })),
      },
    },
    include: { unidades: true },
  }).catch(numeroTomado);
  if (!contrato) return erroNoCampo("numero", body?.numeroAutomatico === true ? "Este número acabou de ser usado em outro contrato. Clique em Salvar de novo." : "Número de contrato já cadastrado", 409);

  await gravarItensDoContrato(prisma, contrato.id, itensGravar.itens);
  // A licitação de origem passa a mostrar este contrato na aba Execução
  if (licitacaoId) await ligarContratoNaLicitacao(empresaId, licitacaoId, contrato.id);
  // Prazo de atendimento prometido, por prioridade do chamado
  if (prazosAtendimento?.length) await salvarRegrasDoContrato(prisma, empresaId, contrato.id, prazosAtendimento);
  // A ART do contrato: o item da ART que aponta para ele (e o espelho do número/vencimento)
  if (artId) await definirArtDoContrato(prisma, empresaId, contrato.id, contrato.clienteId, artId);

  // Gera a previsão de contas a receber (idempotente).
  // CO2: só contrato ATIVO movimenta financeiro/recorrência
  if (contratoGeraFinanceiro(contrato.status)) {
    await gerarPrevisaoContratoContasReceber(contrato.id).catch(() => 0);
  }
  // O contrato NÃO gera OS periódica: ela vem do plano de manutenção (PMOC), ligado a este contrato
  // COM-1.2: contrato que já nasce ATIVO está fechado — gera a comissão do vendedor (nunca derruba a criação)
  const { comissoesDoContratoNoStatus } = await import("@/lib/comissoes/contrato-server");
  // Retorno programado: contrato que nasce ATIVO encerra os retornos em aberto do cliente (nunca derruba a criação)
  const { encerrarRetornosPorContrato } = await import("@/lib/retornos/servidor");
  await Promise.all([
    comissoesDoContratoNoStatus(empresaId, contrato.id, null, contrato.status),
    encerrarRetornosPorContrato(empresaId, contrato.id),
  ]);

  return NextResponse.json(contrato, { status: 201 });
}
