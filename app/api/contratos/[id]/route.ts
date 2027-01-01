import { corpoMudou } from "@/lib/ao-mesmo-tempo/edicao";
import { DADOS_ALTERADOS, quemEditouContrato } from "@/lib/ao-mesmo-tempo/quem-server";
import { faturamentoParaGravar } from "@/lib/contratos/faturamento-server";
import { artDoCliente, definirArtDoContrato, ErroArt } from "@/lib/arts/art-server";
import { textoDosLocais } from "@/lib/contratos/locais";
import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao, erroNoCampo } from "@/lib/forms/erros-server";
import { salvarRegrasDoContrato } from "@/lib/atendimento/prazo-server";
import { prisma } from "@/lib/prisma";
import { versaoDoContrato } from "@/lib/contratos/versao-server";
import { respostaRefEmpresa, validarRefEmpresa, validarRefsEmpresa } from "@/lib/ref-empresa";
import { exigirPermissao } from "@/lib/permissoes-server";
import { faltaPermissaoAutomacao } from "@/lib/contratos/automacao";
import { CAMPOS_PUBLICO, contratoPublicoSchema } from "@/lib/contratos/publico";
import { ErroContratoPublico, publicoParaGravar, type ContratoPublicoGravar } from "@/lib/contratos/publico-server";
import { contratoSchema } from "@/lib/validations";
import { materiaisCampoDesde } from "@/lib/contratos/materiais-campo";
import { semCamposSemRotina } from "@/lib/contratos/opcoes-sem-rotina";
import { contratoGeraFinanceiro, encerrarFinanceiroDoContrato, gerarPrevisaoContratoContasReceber, sincronizarPrevisoesDoContrato } from "@/lib/financeiro-server";
import { ErroItensContrato, gravarItensDoContrato, itensDoContrato, itensParaGravar } from "@/lib/contratos/itens-server";
import { itensDaCobranca, problemaDoContratoSemValor } from "@/lib/contratos/itens";
import { valorTotalDaVigencia } from "@/lib/contratos/renovacao";
import { APLICAR_VALOR, motivoDoValor, valorMudou, type AplicarValor } from "@/lib/contratos/valor-contrato";
import { campoTravadoMudou } from "@/lib/contratos/edicao";
import { chaveDiaCivil } from "@/lib/fuso";
import { proximaParcelaPrevista, valorSoNaParcela } from "@/lib/contratos/valor-contrato-server";
import { diferencas } from "@/lib/auditoria/trilha";
import { textoDaTroca } from "@/lib/contratos/troca-repeticao";
import { rotuloVisitas } from "@/lib/contratos/frequencia-visitas";
import { passoCobranca, repeticaoParaGravar, rotuloPeriodicidade, type Repeticao } from "@/lib/financeiro/contrato-previsao";
import { erroDasEquipesDoContrato, trocaDaEquipePreventiva } from "@/lib/contratos/equipe-preventiva-server";
import { comRecusaDaConta } from "@/lib/financeiro/resposta-conta";

type Params = { params: Promise<{ id: string }> };

export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("contratos", "visualizar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id } = await params;
  const empresaId = session.user!.empresaId;

  const contrato = await prisma.contrato.findFirst({
    where: { id, empresaId },
    include: {
      cliente: { select: { id: true, nome: true, nomeFantasia: true } },
      responsavelTecnico: { select: { id: true, nome: true, crea: true } },
      unidades: { include: { unidade: true } },
      anexos: { select: { id: true, nome: true, tipo: true, tamanho: true, categoria: true, criadoEm: true }, orderBy: [{ criadoEm: "desc" }, { id: "desc" }] },
      reajustes: { orderBy: [{ data: "desc" }, { id: "desc" }], include: { usuario: { select: { nome: true } } } },
    },
  });
  if (!contrato) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json(contrato);
}

export async function PUT(req: NextRequest, { params }: Params) {
  return comRecusaDaConta(() => editar(req, { params }));
}

async function editar(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("contratos", "editar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id } = await params;
  const empresaId = session.user!.empresaId;

  const existente = await prisma.contrato.findFirst({ where: { id, empresaId }, include: { unidades: { select: { unidadeId: true } } } });
  if (!existente) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });

  const body = await req.json();
  const parsed = contratoSchema.safeParse(body);
  if (!parsed.success) {
    return erroDeValidacao(parsed.error);
  }

  // Contrato público: vai à parte; sem ele (contrato particular, tela antiga, integração), o gravado fica como está
  const publico = body?.publico ? contratoPublicoSchema.safeParse(body.publico) : null;
  if (publico && !publico.success) return erroDeValidacao(publico.error);
  let publicoGravar: Partial<ContratoPublicoGravar> = {};
  try { if (publico?.data) publicoGravar = await publicoParaGravar(empresaId, existente.clienteId, publico.data); }
  catch (e) { if (e instanceof ErroContratoPublico) return erroNoCampo(e.campo, e.message, 400); throw e; }

  if (parsed.data.numero !== existente.numero) {
    const dup = await prisma.contrato.findUnique({
      where: { numero_empresaId: { numero: parsed.data.numero, empresaId } },
    });
    if (dup) return erroNoCampo("numero", "Número já cadastrado", 409);
  }

  // PR3-A/B: a automação do faturamento fatura sem ninguém olhar — pede Financeiro › Medições (+ Fiscal / Contas a receber)
  const faltaAutomacao = faltaPermissaoAutomacao(parsed.data, existente, session.user!);
  if (faltaAutomacao) return NextResponse.json({ erro: faltaAutomacao }, { status: 403 });
  const { unidadeIds, recorrenciasLocais: _recorrenciaAntiga, prazosAtendimento, dataInicio, dataFim, valorMensal: _valorDigitado, valorTotal: _valorTotalDigitado, responsavelTecnicoId, tipoOsRecorrenciaId, tecnicoRecorrenciaId, artVencimento, artId, status: _statusIgnorado, origemOrcamentoId: _origemIgnorada, origemLicitacaoId: _licitacaoIgnorada, categoriaId, centroCustoId, contaBancariaId, formaPagamento, primeiroVencimento, observacoesPagamento, observacaoNota, itens: itensDaTela, descontoTipo, desconto, servicoId: _servicoDigitado, ...resto } = parsed.data;
  // Contratos (itens, 15/12): o valor da cobrança, o serviço da nota e o total são DERIVADOS dos itens (o total digitado
  // nunca vale; o valor e o serviço só valem da tela antiga, no contrato de item único — abaixo)
  void _valorTotalDigitado;
  void _origemIgnorada; // OR-07: a origem do contrato não muda na edição
  // O status NÃO muda por aqui: o formulário só o mostra, e a troca passa por PATCH …/status (com as
  // regras e o histórico dela). Antes, o padrão "ATIVO" do schema reativava um contrato suspenso ou
  // encerrado a cada edição que não mandasse o campo.
  void _statusIgnorado;
  // A recorrência de OS por local NÃO é mais gravada (anotação do dono, 30/11: a OS periódica vem do plano de
  // manutenção). O campo ainda é aceito (tela aberta antes da atualização) e ignorado; as linhas antigas ficam como estão.
  void _recorrenciaAntiga;
  // Como no Conta Azul: o cliente e a data de início não mudam depois de criado
  const travado = campoTravadoMudou({ clienteId: existente.clienteId, dataInicio: chaveDiaCivil(existente.dataInicio)! }, { clienteId: resto.clienteId, dataInicio });
  if (travado) return erroNoCampo(travado.campo, travado.erro, 400);
  const repeticao = repeticaoParaGravar(resto, existente);
  // Os itens: os da tela. Sem eles (tela aberta antes dos itens, que manda só o valor): no contrato de item único e sem
  // desconto, o valor e o serviço mandados trocam o item único (a tela antiga continua funcionando); com vários itens
  // ou desconto, os gravados ficam como estão (o valor digitado não desmancha os itens)
  const gravados = await itensDoContrato(prisma, id);
  const linhasGravadas = itensDaCobranca({ ...existente, itens: gravados });
  const itemUnico = linhasGravadas.length <= 1 && existente.desconto == null;
  const entradaItens = itensDaTela
    ? { itens: itensDaTela, descontoTipo, desconto }
    : itemUnico
      ? {
          itens: itensDaCobranca({ numero: resto.numero, ...repeticao, valorMensal: _valorDigitado, servicoId: _servicoDigitado === undefined ? existente.servicoId : _servicoDigitado })
            .map((it) => ({ ...it, descricao: linhasGravadas[0]?.descricao ?? it.descricao })),
        }
      : { itens: linhasGravadas, descontoTipo: existente.descontoTipo, desconto: Number(existente.desconto) };
  // O contrato que cobra não é salvo sem item nem valor. Só com os itens da tela: quem manda outra coisa (tela aberta
  // antes, integração) não é barrado pelo que já estava gravado
  const semValor = itensDaTela ? problemaDoContratoSemValor({
    status: existente.status, faturamentoAutomatico: resto.faturamentoAutomatico, itens: itensDaTela, desconto: { tipo: descontoTipo ?? null, valor: desconto ?? null },
  }) : null;
  if (semValor) return erroNoCampo(semValor.campo, semValor.erro, 400);
  let itensGravar: Awaited<ReturnType<typeof itensParaGravar>>;
  let faturamentoGravar: Awaited<ReturnType<typeof faturamentoParaGravar>>;
  // Cliente, locais, tipos de OS, técnicos e serviços dos itens precisam ser da mesma empresa (o serviço que o
  // contrato já tinha, mesmo inativo, vale)
  try {
    [itensGravar, faturamentoGravar] = await Promise.all([
      itensParaGravar(empresaId, entradaItens, [existente.servicoId, ...gravados.map((g) => g.servicoId)]),
      // PR2: categoria, centro de custo e conta de recebimento da empresa (os que o contrato já tinha valem)
      faturamentoParaGravar(empresaId, { categoriaId, centroCustoId, contaBancariaId, formaPagamento, primeiroVencimento, observacoesPagamento, observacaoNota }, existente),
      validarRefEmpresa("cliente", resto.clienteId || null, empresaId, "Cliente"),
      validarRefsEmpresa("unidade", unidadeIds, empresaId, "Local"),
      validarRefsEmpresa("tipoOs", [tipoOsRecorrenciaId], empresaId, "Tipo de OS"),
      validarRefsEmpresa("tecnico", [responsavelTecnicoId, tecnicoRecorrenciaId], empresaId, "Técnico"),
    ]);
  } catch (e) {
    if (e instanceof ErroItensContrato) return erroNoCampo(e.campo, e.message, 400);
    const r = respostaRefEmpresa(e); if (r) return r; throw e;
  }
  // D2 (como no CA): o valor mudou no meio da vigência. A tela pergunta se vale "apenas para a parcela prevista" (o contrato
  // fica como está e só a próxima parcela prevista leva o valor novo) ou "para todas as próximas" (o contrato muda e as
  // parcelas previstas acompanham). Sem a resposta (tela antiga, outra integração), vale para todas, como sempre foi.
  const aplicarValor: AplicarValor = APLICAR_VALOR.includes(body?.aplicarValor) ? body.aplicarValor : "TODAS";
  const valorAntes = existente.valorMensal == null ? 0 : Number(existente.valorMensal);
  const valorNovo = Number(itensGravar.contrato.valorMensal ?? 0);
  const mudouValor = valorMudou(valorAntes, valorNovo);
  const proxima = mudouValor && contratoGeraFinanceiro(existente.status) ? await proximaParcelaPrevista(prisma, existente) : null;
  const soNaParcela = aplicarValor === "PROXIMA" && !!proxima;
  if (soNaParcela) {
    // Os itens e o desconto gravados ficam (o resto da edição vale)
    itensGravar = await itensParaGravar(
      empresaId,
      { itens: linhasGravadas, descontoTipo: existente.descontoTipo, desconto: existente.desconto == null ? null : Number(existente.desconto) },
      [existente.servicoId, ...gravados.map((g) => g.servicoId)],
    );
  }
  const motivoValor = mudouValor
    ? motivoDoValor({ antes: valorAntes, depois: valorNovo, aplicar: aplicarValor, proxima, repeticao: existente, referencia: existente.nfseReferencia })
    : null;

  // Equipe da preventiva e reserva: em cada uma, uma equipe OU um colaborador, da empresa e ativo (o que o contrato já tinha vale)
  const equipeInvalida = await erroDasEquipesDoContrato(empresaId, resto, existente);
  if (equipeInvalida) return erroNoCampo(equipeInvalida.campo, equipeInvalida.erro, 400);
  // Anotações 01/12 (D): a ART escolhida tem de ser do cadastro deste cliente
  try { await artDoCliente(prisma, empresaId, resto.clienteId, artId); }
  catch (e) { if (e instanceof ErroArt) return erroNoCampo("artId", e.message, e.status); throw e; }

  // FX-12: a versão que a tela abriu (tela antiga ou integração, sem a versão: grava como sempre)
  const versao = typeof body?.versao === "string" && body.gravarPorCima !== true ? body.versao : null;
  const atualizado = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM contratos WHERE id = ${id} FOR UPDATE`;
    const versaoAntes = await versaoDoContrato(tx, id);
    if (versao && versao !== versaoAntes) return null;
    await tx.contratoUnidade.deleteMany({ where: { contratoId: id } });
    // Prazo de atendimento: troca as promessas do contrato. As OS já abertas ficam com os limites que
    // receberam — o que foi prometido a um chamado não muda quando o contrato muda.
    if (prazosAtendimento) await salvarRegrasDoContrato(tx, empresaId, id, prazosAtendimento);
    const c = await tx.contrato.update({
      where: { id },
      data: {
        // CT-08: renovação automática e alertas por contrato não existem; o gravado nessas colunas fica como está
        ...semCamposSemRotina(resto),
        ...publicoGravar,
        ...repeticao,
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
        // PJ4.2 (item 17): ao escolher a opção do material de campo, ela vale a partir de agora (o material de antes
        // fica como sempre foi); voltar a "como antes" limpa a data
        ...materiaisCampoDesde(resto.materiaisCampo, existente),
        unidades: {
          create: unidadeIds.map((unidadeId) => ({ unidadeId })),
        },
      },
      include: { unidades: true },
    });
    await gravarItensDoContrato(tx, id, itensGravar.itens);
    // D2: o antes e o depois do valor no Histórico do contrato (o status fica igual; a tela mostra "Valor alterado")
    if (motivoValor) {
      await tx.contratoHistoricoStatus.create({
        data: { empresaId, contratoId: id, statusAnterior: existente.status, statusNovo: existente.status, motivo: motivoValor.slice(0, 500), usuarioId: session.user!.id },
      });
    }
    // Vigência, cliente e periodicidade: o antes e o depois, na mesma linha do tempo
    const comRotulo = <T extends Repeticao>(x: T) => ({ ...x, periodicidade: rotuloPeriodicidade(x), intervaloVisitas: rotuloVisitas(x) ?? "Igual à cobrança" });
    const alteracoes = diferencas([
      { key: "dataInicio", label: "Data de início", formato: "data" }, { key: "dataFim", label: "Data de término", formato: "data" },
      { key: "periodicidade", label: "Periodicidade" }, { key: "intervaloVisitas", label: "Visitas" }, { key: "diaVencimento", label: "Dia do vencimento" }, ...CAMPOS_PUBLICO,
    ], comRotulo(existente), comRotulo(c));
    if (existente.clienteId !== c.clienteId) {
      const nomes = new Map((await tx.cliente.findMany({ where: { empresaId, id: { in: [existente.clienteId, c.clienteId] } }, select: { id: true, nome: true } })).map((x) => [x.id, x.nome]));
      alteracoes.push(`Cliente: ${nomes.get(existente.clienteId) ?? "—"} → ${nomes.get(c.clienteId) ?? "—"}`);
    }
    // O fiscal e o gestor do contrato público, pelo nome
    const pessoas = ([["Fiscal", existente.fiscalContatoId, c.fiscalContatoId], ["Gestor", existente.gestorContatoId, c.gestorContatoId]] as const).filter(([, a, d]) => a !== d);
    if (pessoas.length) {
      const ids = pessoas.flatMap(([, a, d]) => [a, d]).filter((x): x is string => !!x);
      const nomes = new Map((await tx.contatoCliente.findMany({ where: { empresaId, id: { in: ids } }, select: { id: true, nome: true } })).map((x) => [x.id, x.nome]));
      alteracoes.push(...pessoas.map(([rotulo, a, d]) => `${rotulo}: ${a ? nomes.get(a) ?? "—" : "—"} → ${d ? nomes.get(d) ?? "—" : "—"}`));
    }
    const daEquipe = await trocaDaEquipePreventiva(tx, empresaId, existente, c);
    if (daEquipe) alteracoes.push(daEquipe);
    // O local que saiu e o que entrou, pelo nome: é a pergunta de quem abre o contrato meses depois
    const antesLocais = existente.unidades.map((x) => x.unidadeId);
    const saiu = antesLocais.filter((x) => !unidadeIds.includes(x)), entrou = unidadeIds.filter((x) => !antesLocais.includes(x));
    if (saiu.length || entrou.length) {
      const nomes = new Map((await tx.unidade.findMany({ where: { empresaId, id: { in: [...saiu, ...entrou] } }, select: { id: true, nome: true } })).map((x) => [x.id, x.nome]));
      alteracoes.push(textoDosLocais(saiu.map((x) => nomes.get(x) ?? "—"), entrou.map((x) => nomes.get(x) ?? "—")));
    }
    if (alteracoes.length) {
      await tx.contratoHistoricoStatus.create({
        data: { empresaId, contratoId: id, statusAnterior: existente.status, statusNovo: existente.status, motivo: alteracoes.join("; ").slice(0, 500), usuarioId: session.user!.id },
      });
    }
    // Mudou outra coisa (itens, locais, pagamento…): quem e quando ficam registrados, uma linha por pessoa e por hora
    if (!alteracoes.length && !motivoValor && versaoAntes !== (await versaoDoContrato(tx, id))) {
      const recente = await tx.contratoHistoricoStatus.findFirst({ where: { contratoId: id }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { id: true, motivo: true, usuarioId: true, createdAt: true } });
      if (recente?.motivo === DADOS_ALTERADOS && recente.usuarioId === session.user!.id && recente.createdAt > new Date(Date.now() - 3_600_000)) {
        await tx.contratoHistoricoStatus.update({ where: { id: recente.id }, data: { createdAt: new Date() } });
      } else {
        await tx.contratoHistoricoStatus.create({ data: { empresaId, contratoId: id, statusAnterior: existente.status, statusNovo: existente.status, motivo: DADOS_ALTERADOS, usuarioId: session.user!.id } });
      }
    }
    if (soNaParcela && proxima) {
      await valorSoNaParcela(tx, { empresaId, contratoNumero: c.numero, parcela: proxima, valor: valorNovo, usuarioId: session.user!.id });
    }
    // A ART do contrato pelo item da ART (undefined: a tela não mandou, nada muda)
    if (artId !== undefined) await definirArtDoContrato(tx, empresaId, id, c.clienteId, artId);
    return c;
  });
  if (!atualizado) {
    const { quem, oque } = await quemEditouContrato(id);
    return NextResponse.json(corpoMudou(quem, [], oque), { status: 409 });
  }

  // CO2: só contrato ATIVO movimenta financeiro/recorrência; ao sair de ATIVO,
  // a receita fantasma é limpa (previsões PREVISTO e OS agendadas intocadas).
  if (contratoGeraFinanceiro(atualizado.status)) {
    // As previsões abertas acompanham o contrato (valor, vencimento, vigência) e depois
    // nascem os meses que entraram na vigência (idempotente).
    const sinc = await sincronizarPrevisoesDoContrato(id, existente, session.user!.id).catch((e) => console.error("[contrato] sincronizar previsões", id, e));
    // Trocou a repetição no meio de um período já cobrado: o Histórico diz o que aconteceu com os meses do meio
    const daTroca = sinc && passoCobranca(existente) !== passoCobranca(atualizado) ? textoDaTroca(sinc.troca.cobertos, sinc.troca.avulsos) : null;
    if (daTroca) {
      await prisma.contratoHistoricoStatus.create({ data: { empresaId, contratoId: id, statusAnterior: existente.status, statusNovo: existente.status, motivo: `Cobranças: ${daTroca}`, usuarioId: session.user!.id } });
    }
    await gerarPrevisaoContratoContasReceber(id, session.user!.id).catch(() => 0);
    // O contrato NÃO gera OS periódica: ela vem do plano de manutenção (PMOC), ligado a este contrato
  } else {
    await encerrarFinanceiroDoContrato(id, `Contrato ${atualizado.numero} não está ativo (${atualizado.status})`, session.user!.id).catch(() => null);
  }

  return NextResponse.json({ ...atualizado, versao: await versaoDoContrato(prisma, id) });
}

// Não há DELETE: o contrato nunca é apagado. Encerrar ou cancelar é a troca de status
// (PATCH …/status), com histórico, permissão própria para cancelar e o impacto mostrado antes.
