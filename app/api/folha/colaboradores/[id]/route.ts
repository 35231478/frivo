import { juntarConfig, lerEnvio } from "@/lib/ao-mesmo-tempo/config";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { folhaColaboradorSchema } from "@/lib/folha/validacao";
import { calcularCusto } from "@/lib/folha/calculo";
import { horasParaGravar } from "@/lib/folha/horas-mes";
import { BENEFICIOS, DEFINICAO, lerPagoEm, pagoEmDaEmpresa, ROTULO_PAGO_EM } from "@/lib/folha/financeiro";
import { ehProLabore } from "@/lib/folha/itens-fixos";
import { categoriaParaGravar, respostaRefEmpresa } from "@/lib/ref-empresa";
import { dadosDoColaborador, garantirModelosPadrao, ITENS_FIXOS_DA_FICHA, listarModelos, modeloAplicado } from "@/lib/folha/server";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { diferencas, valorDaTrilha, type CampoTrilha } from "@/lib/auditoria/trilha";

/**
 * Seção "Dados financeiros / Folha" do colaborador. Só com "Financeiro › Custo de pessoal"
 * (salário, benefícios e encargos não aparecem para quem só gerencia colaboradores).
 */

type Params = { params: Promise<{ id: string }> };

const CAMPOS_TRILHA: CampoTrilha[] = [
  { key: "salario", label: "Salário", formato: "moeda" }, { key: "regime", label: "Tipo de contrato" }, { key: "valorDiaria", label: "Valor da diária", formato: "moeda" },
  { key: "diasMes", label: "Dias no mês" }, { key: "horasMes", label: "Horas no mês" }, { key: "adicionalTipo", label: "Adicional" },
  { key: "adicionalPercent", label: "Percentual do adicional", formato: "percentual" }, { key: "adicionalValor", label: "Valor do adicional", formato: "moeda" },
  { key: "horasExtrasValor", label: "Horas extras", formato: "moeda" }, { key: "valeTransporte", label: "Vale-transporte", formato: "moeda" },
  { key: "descontaVt", label: "Desconta o vale-transporte", formato: "simnao" }, { key: "valeAlimentacao", label: "Vale-alimentação", formato: "moeda" },
  { key: "planoSaude", label: "Plano de saúde", formato: "moeda" }, { key: "outrosBeneficios", label: "Outros benefícios", formato: "moeda" },
  { key: "itens", label: "Itens fixos" }, { key: "pagoEm", label: "Benefícios pagos em" },
  { key: "descontos", label: "Descontos", formato: "moeda" }, { key: "modelo", label: "Modelo de encargos" }, { key: "observacoes", label: "Observações" },
];

const n = (v: unknown) => (v == null ? null : Number(v));

async function carregar(id: string, empresaId: string) {
  const c = await prisma.tecnico.findFirst({ where: { id, empresaId }, select: { id: true, nome: true, salario: true, folha: true, folhaItensFixos: ITENS_FIXOS_DA_FICHA } });
  if (!c) return null;
  await garantirModelosPadrao(empresaId);
  const [categorias, cfg] = await Promise.all([
    prisma.categoriaFinanceira.findMany({ where: { empresaId, grupo: false, tipo: { not: "RECEITA" }, OR: [{ ativo: true }, { id: { in: c.folhaItensFixos.flatMap((i) => i.categoriaId ?? []) } }] }, select: { id: true, nome: true, codigo: true }, orderBy: [{ codigo: "asc" }, { nome: "asc" }] }),
    prisma.configuracao.findUnique({ where: { empresaId }, select: { folhaFinanceiro: true } }),
  ]);
  // Todos (ativos e inativos): a tela mantém visível o modelo inativo que ele já usa; o cálculo
  // (modeloAplicado) só usa modelos ativos — com inativo, cai no padrão do regime e a tela avisa
  const modelos = await listarModelos(empresaId);
  const dados = dadosDoColaborador(c);
  const modelo = modeloAplicado(modelos, dados.regime, c.folha?.modeloEncargosId);
  const f = c.folha;
  return {
    colaborador: { id: c.id, nome: c.nome },
    folha: {
      regime: dados.regime,
      salario: n(c.salario),
      valorDiaria: n(f?.valorDiaria), diasMes: f?.diasMes ?? null, horasMes: f?.horasMes ?? null,
      adicionalTipo: f?.adicionalTipo ?? "NENHUM", adicionalPercent: n(f?.adicionalPercent), adicionalValor: n(f?.adicionalValor),
      horasExtrasValor: n(f?.horasExtrasValor),
      valeTransporte: n(f?.valeTransporte), descontaVt: f?.descontaVt ?? true,
      valeAlimentacao: n(f?.valeAlimentacao), planoSaude: n(f?.planoSaude), outrosBeneficios: n(f?.outrosBeneficios),
      descontos: n(f?.descontos), descontosDescricao: f?.descontosDescricao ?? null,
      modeloEncargosId: f?.modeloEncargosId ?? null, observacoes: f?.observacoes ?? null,
      itensFixos: dados.itensFixos, beneficiosPagoEm: lerPagoEm(f?.beneficiosPagoEm),
    },
    /** Para a tela: as categorias de despesa e o "Pago em" padrão da empresa */
    categorias, pagoEmEmpresa: pagoEmDaEmpresa(cfg?.folhaFinanceiro),
    cadastrado: !!f,
    modelos: modelos.map((m) => ({ id: m.id, nome: m.nome, regime: m.regime, padrao: m.padrao, ativo: m.ativo, itens: m.itens })),
    custo: calcularCusto(dados, modelo?.itens ?? []),
    modeloAplicado: modelo?.nome ?? null,
  };
}

export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "folha");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const r = await carregar(id, guard.session.user!.empresaId);
  if (!r) return NextResponse.json({ erro: "Colaborador não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json(r);
}

const ROTULOS = {
  regime: "Tipo de contrato", salario: "Salário", valorDiaria: "Diária", diasMes: "Dias no mês", horasMes: "Horas no mês",
  adicionalTipo: "Adicional", adicionalPercent: "Percentual do adicional", adicionalValor: "Valor do adicional", horasExtrasValor: "Horas extras",
  valeTransporte: "Vale-transporte", valeAlimentacao: "VA/VR", planoSaude: "Plano de saúde", outrosBeneficios: "Outros benefícios",
  descontos: "Descontos", descontosDescricao: "Descrição dos descontos", modeloEncargosId: "Modelo de encargos", observacoes: "Observações", itensFixos: "Itens fixos", beneficiosPagoEm: "Benefícios: pago em",
};

export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "folha");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;

  const existe = await prisma.tecnico.findFirst({ where: { id, empresaId }, select: { id: true } });
  if (!existe) return NextResponse.json({ erro: "Colaborador não encontrado. Atualize a página." }, { status: 404 });

  const envio = lerEnvio(await req.json().catch(() => null));
  const parsed = folhaColaboradorSchema.safeParse(envio.corpo);
  if (!parsed.success) {
    const primeiro = parsed.error.issues[0];
    return NextResponse.json({ erro: primeiro?.message ?? "Dados inválidos. Confira os campos e tente de novo.", detalhes: parsed.error.flatten() }, { status: 400 });
  }
  const antes = await carregar(id, empresaId);
  // 41ª volta: duas pessoas na mesma ficha: o que esta não mexeu fica como está gravado; o que as duas mudaram pergunta
  const { dados: conferido, mudou } = juntarConfig({
    envio, lido: parsed.data, antesLido: folhaColaboradorSchema.safeParse(envio.antes).data, gravado: antes?.folha ?? {}, rotulos: ROTULOS,
    juntos: [["regime", "modeloEncargosId"], ["adicionalTipo", "adicionalPercent", "adicionalValor"]],
  });
  if (mudou) return NextResponse.json(mudou, { status: 409 });
  const { salario, modeloEncargosId, itensFixos, beneficiosPagoEm, ...d } = conferido;

  // Modelo de encargos escolhido: precisa ser da mesma empresa e do mesmo regime
  if (modeloEncargosId) {
    const m = await prisma.modeloEncargos.findFirst({ where: { id: modeloEncargosId, empresaId }, select: { regime: true, ativo: true } });
    if (!m) return NextResponse.json({ erro: "Modelo de encargos inválido. Escolha outro." }, { status: 400 });
    if (m.regime !== d.regime) return NextResponse.json({ erro: "O modelo de encargos é de outro tipo de contrato" }, { status: 400 });
    // Escolha NOVA precisa ser de modelo ativo; manter o que ele já usava (mesmo inativo) é aceito
    if (!m.ativo) {
      const atual = await prisma.colaboradorFolha.findUnique({ where: { colaboradorId: id }, select: { modeloEncargosId: true } });
      if (atual?.modeloEncargosId !== modeloEncargosId) return NextResponse.json({ erro: "Modelo de encargos inativo: escolha um ativo." }, { status: 400 });
    }
  }

  // Os itens fixos: a categoria é de despesa e da empresa; o pró-labore nunca leva encargos
  const gravados = new Map((antes?.folha.itensFixos ?? []).map((i) => [i.id, i]));
  const itens: { id: string | null; nome: string; valor: number; categoriaId: string | null; comEncargos: boolean }[] = [];
  try {
    for (const i of itensFixos ?? []) {
      const atual = i.id ? gravados.get(i.id) : undefined;
      const cat = await categoriaParaGravar(i.categoriaId ?? null, empresaId, atual?.categoriaId ?? null, "DESPESA");
      itens.push({ id: atual?.id ?? null, nome: i.nome, valor: i.valor, categoriaId: cat.categoriaId ?? null, comEncargos: i.comEncargos && !ehProLabore(i.nome) && !ehProLabore(cat.nome) });
    }
  } catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }
  const usuario = guard.session.user!;

  const dados = {
    regime: d.regime,
    valorDiaria: d.valorDiaria ?? null, diasMes: d.diasMes ?? null,
    // Vazio: a conta que a ficha mostra no campo (diarista = dias × 8 h; os demais, 220 h)
    horasMes: horasParaGravar(d),
    adicionalTipo: d.adicionalTipo,
    adicionalPercent: d.adicionalTipo === "NENHUM" ? null : d.adicionalPercent ?? null,
    adicionalValor: d.adicionalTipo === "NENHUM" ? null : d.adicionalValor ?? null,
    horasExtrasValor: d.horasExtrasValor ?? null,
    valeTransporte: d.valeTransporte ?? null, descontaVt: d.descontaVt,
    valeAlimentacao: d.valeAlimentacao ?? null, planoSaude: d.planoSaude ?? null, outrosBeneficios: d.outrosBeneficios ?? null,
    descontos: d.descontos ?? null, descontosDescricao: d.descontosDescricao || null,
    modeloEncargosId: modeloEncargosId || null,
    observacoes: d.observacoes || null,
    ...(beneficiosPagoEm !== undefined && { beneficiosPagoEm: beneficiosPagoEm && Object.keys(beneficiosPagoEm).length ? beneficiosPagoEm : Prisma.DbNull }),
  };
  await prisma.$transaction([
    prisma.tecnico.update({ where: { id }, data: { salario: salario ?? null } }),
    prisma.colaboradorFolha.upsert({
      where: { colaboradorId: id },
      create: { ...dados, empresaId, colaboradorId: id },
      update: dados,
    }),
    ...(itensFixos ? [
      // Tirado da ficha: a linha fica marcada, e a foto dos meses fechados não muda
      prisma.folhaItemFixo.updateMany({ where: { empresaId, colaboradorId: id, removidoEm: null, id: { notIn: itens.flatMap((i) => i.id ?? []) } }, data: { removidoEm: new Date() } }),
      ...itens.map(({ id: item, ...i }) => (item
        ? prisma.folhaItemFixo.update({ where: { id: item, empresaId }, data: i })
        : prisma.folhaItemFixo.create({ data: { ...i, empresaId, colaboradorId: id, criadoPorNome: usuario.name || usuario.email || "usuário" } }))),
    ] : []),
  ]);
  const depois = await carregar(id, empresaId);
  if (antes && depois) {
    const doModelo = (r: typeof depois) => ({
      ...r.folha, itens: r.folha.itensFixos.map((i) => `${i.nome} ${valorDaTrilha(i.valor, "moeda")}`).join(", ") || null,
      pagoEm: BENEFICIOS.flatMap((b) => { const v = r.folha.beneficiosPagoEm[b]; return v ? [`${DEFINICAO[b].rotulo}: ${ROTULO_PAGO_EM[v]}`] : []; }).join(", ") || null,
      modelo: r.modelos.find((m) => m.id === r.folha.modeloEncargosId)?.nome ?? null });
    const mudancas = diferencas(CAMPOS_TRILHA, doModelo(antes), doModelo(depois));
    if (mudancas.length) await registrarTrilha({ empresaId, usuarioId: guard.session.user!.id, grupo: "FOLHA", acao: "Alterou os dados de folha de", nome: antes.colaborador.nome, mudancas });
  }
  return NextResponse.json(depois);
}
