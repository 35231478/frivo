/**
 * Frivo IA, número certo: as consultas de material, estoque, compras, contratos, retornos, frota e preço que faltavam
 * (só leitura). Cada uma chama a MESMA função da tela que o link abre:
 *  - visitas: as próximas e as últimas, na ordem da agenda;
 *  - material_visitas: Estoque › Separação das visitas de um dia; para o técnico, o "O que levar" do app;
 *  - estoque_baixo: Estoque com o filtro de situação;      - compras: Compras por movimento;
 *  - contratos_lista: os cartões e a lista de Contratos;   - retornos_previstos: Retornos previstos;
 *  - veiculos_avisos: a frota com o filtro de aviso;       - preco_servico: o preço do cadastro de Serviços.
 */
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { comEscopo } from "@/lib/escopo/proprios";
import { acharClientesIA, acharTecnicosIA } from "@/lib/ia/nomes-server";
import { enderecoEmLinha, localDoAtendimento } from "@/lib/tecnico/cartao";
import { clientesVisiveis, dataBR, diaBR, ehTecnico, escopoOs, lista, nomeCli, podeCtx, t, textoCurto, type ContextoIA, type Ferramenta, type ItemListaIA } from "@/lib/ia/base";
import { camposPeriodo, periodoDaTela, schemaPeriodo } from "@/lib/ia/periodo-tela";
import { semAcento } from "@/lib/ia/entender";
import { chaveDiaBR, chaveDiaCivil, inicioHojeBR } from "@/lib/fuso";
import { atividadesDoDia, lerDia } from "@/lib/operacao/atividades-do-dia-server";
import { filaSeparacao, separacaoDaOs } from "@/lib/estoque/separacao-server";
import { tecnicoDoUsuario } from "@/lib/tecnico/escopo";
import { materiaisPorOs } from "@/lib/tecnico/o-que-levar-server";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { whereEstoque } from "@/lib/estoque/servidor";
import { situacaoEstoque } from "@/lib/estoque/regras";
import { formatarQtd } from "@/lib/estoque/regras";
import { carregarCompras } from "@/lib/compras/lista-server";
import { LABEL_FAIXA } from "@/lib/compras/movimento";
import { whereContratos } from "@/lib/listas/filtros";
import { diasAvisoContratoDaEmpresa } from "@/lib/contratos/renovacao-server";
import { equivalenteEmMeses } from "@/lib/financeiro/contrato-previsao";
import { resumoRetornos, retornosPrevistos } from "@/lib/retornos/lista-server";
import { URL_RETORNOS_PREVISTOS } from "@/lib/retornos/regras";
import { datasAviso, lerFiltrosVeiculos, montarWhereVeiculos, whereAviso } from "@/lib/veiculo-listagem";
import { diasAvisoVeiculoDaEmpresa, documentosQuitados } from "@/lib/veiculos/despesas-server";

const MAX = 10;
const objeto = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });
const quemDe = (ctx: ContextoIA) => ({ id: ctx.usuarioId, role: ctx.role, permissoes: ctx.permissoes });
const agoraDe = (ctx: ContextoIA) => ctx.agora ?? new Date();
const qtd = (n: number, un: string) => `${formatarQtd(n)} ${un}`;

/** O colaborador de quem usa o app, pelo e-mail, como no app (lib/tecnico/escopo) */
async function euTecnico(ctx: ContextoIA) {
  const conta = await prisma.usuario.findFirst({ where: { id: ctx.usuarioId, empresaId: ctx.empresaId }, select: { email: true } });
  return conta ? tecnicoDoUsuario(ctx.empresaId, conta.email) : null;
}
const doTecnicoNaVisita = (id: string): Prisma.AtividadeOsWhereInput => ({ OR: [{ tecnicoId: id }, { tecnicosEquipe: { some: { tecnicoId: id } } }] });

/* ───────── material das visitas de um dia ───────── */

const entradaMaterial = z.object({ dia: z.string().optional() }).strict();

async function materialVisitas(i: z.infer<typeof entradaMaterial>, ctx: ContextoIA) {
  const agora = agoraDe(ctx);
  const dia = i.dia ? lerDia(i.dia) : chaveDiaBR(agora);
  if (!dia) return { erro: "Data inválida." };
  const quando = diaBR(dia)!, tecnico = ehTecnico(ctx);
  // O administrador vê tudo; a permissão é a da tela Separação. O técnico vê o "O que levar" das visitas dele
  if (!tecnico && !podeCtx(ctx, "estoque", "separar")) return { erro: "O perfil não vê a separação de material." };
  if (tecnico && !(await carregarConfigApp(ctx.empresaId)).oQueLevar) return { erro: "O material previsto está desligado no app da empresa." };
  const visitas = (await atividadesDoDia(ctx.empresaId, quemDe(ctx), dia, agora)).filter((a) => a.situacao !== "CANCELADA");
  const doTecnico = tecnico ? (await euTecnico(ctx))?.id : null;
  const minhas = tecnico ? visitas.filter((a) => !!doTecnico && a.tecnicoIds.includes(doTecnico)) : visitas;
  const oss = [...new Map(minhas.map((a) => [a.osId, { id: a.osId, numero: a.numero, cliente: a.cliente }])).values()];
  if (!oss.length) return { encontrado: false, mensagem: `Nenhuma visita em ${quando}.`, periodo: quando };
  if (tecnico) {
    const mapa = await materiaisPorOs(ctx.empresaId, oss.map((o) => o.id));
    const itens = oss.flatMap((o) => (mapa.get(o.id) ?? []).map((m) => ({ rotulo: t(m.descricao, 80)!, detalhe: `${qtd(m.quantidade, m.unidade)} · ${o.numero}`, href: `/ordens/${o.id}` })));
    if (!itens.length) return { encontrado: false, mensagem: `Nenhum material previsto nas visitas de ${quando}.`, periodo: quando };
    return { periodo: quando, ...lista(`Material das visitas de ${quando}`, "/tecnico", itens.length, itens, 20, undefined, ["material", "materiais"]) };
  }
  const naFila = new Set((await filaSeparacao(ctx.empresaId, escopoOs(ctx))).map((o) => o.id));
  const comFalta = oss.filter((o) => naFila.has(o.id));
  if (!comFalta.length) return { encontrado: false, mensagem: `Nada a separar para as visitas de ${quando}.`, periodo: quando, href: "/estoque/separacao" };
  const separacoes = await Promise.all(comFalta.map((o) => separacaoDaOs(ctx.empresaId, o.id)));
  const itens: ItemListaIA[] = [];
  const porProduto = new Map<string, { nome: string; unidade: string; falta: number; saldo: number }>();
  separacoes.forEach((s, k) => {
    for (const m of s?.materiais ?? []) {
      if (m.falta <= 0) continue;
      const o = comFalta[k];
      itens.push({ rotulo: t(m.descricao, 80)!, detalhe: [`falta separar ${qtd(m.falta, m.unidade)}`, m.saldo === null ? null : `estoque ${qtd(m.saldo, m.unidade)}`, `${o.numero} · ${o.cliente}`].filter(Boolean).join(" · "), href: `/ordens/${o.id}` });
      if (!m.produtoId || m.saldo === null) continue;
      const p = porProduto.get(m.produtoId) ?? { nome: m.descricao, unidade: m.unidade, falta: 0, saldo: m.saldo };
      p.falta += m.falta;
      porProduto.set(m.produtoId, p);
    }
  });
  // O que separar não resolve: a soma das visitas passa do que há no estoque
  const semSaldo = [...porProduto].filter(([, p]) => p.falta > Math.max(0, p.saldo));
  const abre = podeCtx(ctx, "estoque", "visualizar");
  return {
    periodo: quando, ...lista(`Falta separar para ${quando}`, "/estoque/separacao", itens.length, itens, 20, undefined, ["material", "materiais"]),
    ...(semSaldo.length ? {} : { observacao: "O estoque cobre tudo o que falta separar." }),
    listas: semSaldo.length ? [lista(`Sem estoque para ${quando}`, "/estoque/separacao", semSaldo.length, semSaldo.map(([id, p]) => ({
      rotulo: t(p.nome, 80)!, detalhe: `precisa de ${qtd(p.falta, p.unidade)}, há ${qtd(p.saldo, p.unidade)}`, href: abre ? `/estoque/${id}` : "/estoque/separacao",
    })), 20, undefined, ["produto", "produtos"])] : [],
  };
}

/* ───────── as visitas, na ordem da agenda ───────── */

const entradaVisitas = z.object({ quando: z.enum(["proximas", "ultimas"]), cliente: textoCurto(80).optional(), tecnico: textoCurto(80).optional() }).strict();

async function visitas(i: z.infer<typeof entradaVisitas>, ctx: ContextoIA) {
  const agora = agoraDe(ctx), e = ctx.empresaId, campo = ehTecnico(ctx);
  const cond: Prisma.AtividadeOsWhereInput[] = [{ ordemServico: comEscopo({ empresaId: e, status: { not: "CANCELADA" as const } }, escopoOs(ctx)) }];
  // Quem não abre a Linha do tempo recebe o link da lista de OS, que é a permissão desta consulta
  let quem = "", href = podeCtx(ctx, "calendario") ? `/linha-do-tempo?dia=${chaveDiaBR(agora)}` : "/ordens";
  if (i.cliente) {
    const achados = await acharClientesIA(i.cliente, e, { visiveis: clientesVisiveis(ctx), memoria: ctx.memoria });
    const igual = achados.filter((c) => [c.nome, c.nomeFantasia].some((n) => n && semAcento(n.trim().toLowerCase()) === semAcento(i.cliente!.trim().toLowerCase())));
    const c = igual.length === 1 ? igual[0] : achados.length === 1 ? achados[0] : null;
    if (!achados.length) return { encontrado: false, mensagem: `Nenhum cliente com "${t(i.cliente, 80)}".` };
    if (!c) return { escolher: "cliente", opcoes: achados.map((x) => nomeCli(x)!) };
    cond.push({ ordemServico: { clienteId: c.id } });
    quem = ` em ${nomeCli(c)}`; if (podeCtx(ctx, "clientes")) href = `/clientes/${c.id}`;
  }
  // No app de campo, as visitas são as da pessoa, salvo quando ela pergunta de um cliente
  const eu = campo ? await euTecnico(ctx) : null;
  if (campo && !i.cliente) {
    if (!eu) return { erro: "O usuário não está ligado a um colaborador." };
    cond.push(doTecnicoNaVisita(eu.id));
    href = "/tecnico";
  } else if (i.tecnico) {
    const tecs = await acharTecnicosIA(i.tecnico, e, { ativos: true });
    const igual = tecs.filter((x) => x.nome.toLowerCase() === i.tecnico!.trim().toLowerCase());
    const tec = igual.length === 1 ? igual[0] : tecs.length === 1 ? tecs[0] : null;
    if (!tecs.length) return { encontrado: false, mensagem: `Nenhum técnico com "${t(i.tecnico, 80)}".` };
    if (!tec) return { escolher: "técnico", opcoes: tecs.map((x) => x.nome) };
    cond.push(doTecnicoNaVisita(tec.id));
    quem += ` de ${tec.nome}`;
  }
  const proximas = i.quando === "proximas";
  cond.push(proximas ? { status: { in: ["AGENDADA", "EM_ANDAMENTO"] }, dataAgendada: { gte: inicioHojeBR(agora) } } : { status: "CONCLUIDA" });
  const where = { AND: cond };
  const [total, linhas] = await Promise.all([
    prisma.atividadeOs.count({ where }),
    prisma.atividadeOs.findMany({
      where, orderBy: proximas ? [{ dataAgendada: "asc" }, { id: "asc" }] : [{ dataAgendada: { sort: "desc", nulls: "last" } }, { id: "asc" }], take: 5,
      select: {
        titulo: true, dataAgendada: true, concluidaEm: true, tecnico: { select: { nome: true } }, tecnicosEquipe: { select: { tecnico: { select: { nome: true } } } },
        ordemServico: { select: {
          id: true, numero: true, cliente: { select: { nome: true, nomeFantasia: true, endereco: true, numero: true, bairro: true, cidade: true, estado: true, cep: true } },
          unidade: { select: { nome: true, logradouro: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true, cep: true, latitude: true, longitude: true } },
        } },
      },
    }),
  ]);
  // O endereço vai dentro do texto da linha: com "Exibir dados do cliente" desligado no app, não é escrito
  const comEndereco = proximas && (!campo || (await carregarConfigApp(e)).exibirDadosCliente);
  const titulo = `${proximas ? "Próximas visitas" : "Últimas visitas"}${quem}`;
  if (!total) return { encontrado: false, mensagem: proximas ? `Nenhuma visita marcada${quem}.` : `Nenhuma visita concluída${quem}.`, href };
  return lista(titulo, href, total, linhas.map((a) => {
    const o = a.ordemServico, quando = proximas ? a.dataAgendada : a.concluidaEm ?? a.dataAgendada;
    const equipe = [a.tecnico?.nome, ...a.tecnicosEquipe.map((x) => x.tecnico.nome)].filter(Boolean).join(", ");
    return {
      rotulo: `${dataBR(quando) ?? "Sem data"} · ${nomeCli(o.cliente)}`,
      detalhe: [o.numero, t(a.titulo, 80), equipe || "sem técnico", comEndereco ? enderecoEmLinha(localDoAtendimento({ unidade: o.unidade, cliente: o.cliente }).endereco) || o.unidade?.nome : null].filter(Boolean).join(" · "),
      href: `/ordens/${o.id}`,
    };
  }), 5, undefined, ["visita", "visitas"]);
}

/* ───────── estoque ───────── */

const SIT_ESTOQUE = [["negativo", "Com saldo negativo"], ["zerado", "Sem estoque"], ["abaixo", "Abaixo do mínimo"]] as const;

async function estoqueBaixo(ctx: ContextoIA) {
  // A regra da lista de Estoque (whereEstoque e situacaoEstoque), sem abrir a lista: ela cria o almoxarifado da empresa
  // na primeira vez, e perguntar não grava
  const produtos = (await prisma.produto.findMany({ where: whereEstoque(ctx.empresaId, {}), select: { id: true, nome: true, unidade: true, saldo: true, estoqueMinimo: true }, orderBy: { nome: "asc" } }))
    .map((p) => ({ ...p, saldo: Number(p.saldo), situacao: situacaoEstoque(Number(p.saldo), p.estoqueMinimo) }));
  const listas = SIT_ESTOQUE.map(([situacao, titulo]) => {
    const dela = produtos.filter((p) => p.situacao === situacao);
    return lista(titulo, `/estoque?situacao=${situacao}`, dela.length, dela.map((p) => ({
      rotulo: t(p.nome, 80)!, detalhe: [`saldo ${qtd(p.saldo, p.unidade)}`, p.estoqueMinimo === null ? null : `mínimo ${qtd(p.estoqueMinimo, p.unidade)}`].filter(Boolean).join(" · "), href: `/estoque/${p.id}`,
    })), MAX, undefined, ["produto", "produtos"]);
  }).filter((l) => l.quantidade > 0);
  if (!listas.length) return { encontrado: false, mensagem: "Nenhum produto sem estoque nem abaixo do mínimo.", href: "/estoque" };
  return { resumo: listas.map((l) => `${l.titulo}: ${l.quantidade}`).join("; "), listas };
}

/* ───────── compras ───────── */

const FAIXAS = { cotacao: "COTACAO", pedido: "PEDIDO", compra: "COMPRA", cancelada: "CANCELADA" } as const;
const NOMES_FAIXA = Object.keys(FAIXAS) as [keyof typeof FAIXAS, ...(keyof typeof FAIXAS)[]];
const entradaCompras = z.object({ situacao: z.enum(NOMES_FAIXA).optional(), ...camposPeriodo }).strict();

async function compras(i: z.infer<typeof entradaCompras>, ctx: ContextoIA) {
  const agora = agoraDe(ctx), p = periodoDaTela(i, agora), mov = FAIXAS[i.situacao ?? "pedido"];
  // Pedido em aberto não tem mês: sem período pedido, todos (o mesmo link)
  const sp = { mov, ...(Object.keys(p).length ? p : { periodo: "todos" }) };
  const r = await carregarCompras({ ...quemDe(ctx), empresaId: ctx.empresaId }, sp, agora);
  const href = `/compras/pedidos?${new URLSearchParams(sp)}`, titulo = LABEL_FAIXA[mov];
  if (!r.total) return { encontrado: false, mensagem: `${titulo}: nada em ${r.periodo.rotulo}.`, periodo: r.periodo.rotulo, href };
  return { periodo: r.periodo.rotulo, ...lista(`${titulo}, ${r.periodo.rotulo}`, href, r.total, r.linhas.map((l) => ({
    rotulo: [l.numero, l.fornecedor?.nome].filter(Boolean).join(" · "), detalhe: [t(l.itens, 120), l.previsao ? `chega até ${diaBR(l.previsao)}` : null].filter(Boolean).join(" · "),
    ...(l.valor === null ? {} : { valor: l.valor }), href: `/compras/pedidos/${l.id}`,
  })), MAX, undefined, ["compra", "compras"]) };
}

/* ───────── contratos ───────── */

const SIT_CONTRATO = ["ativos", "vencendo", "vencidos"] as const;
const entradaContratos = z.object({ situacao: z.enum(SIT_CONTRATO) }).strict();

async function contratosLista(i: z.infer<typeof entradaContratos>, ctx: ContextoIA) {
  const agora = agoraDe(ctx), dias = await diasAvisoContratoDaEmpresa(ctx.empresaId);
  // O filtro da lista de Contratos, com o nome da URL
  const status = { ativos: "ATIVOS", vencendo: "VENCENDO", vencidos: "VENCIDO" }[i.situacao];
  const where = whereContratos(ctx.empresaId, { status }, agora, dias), href = `/contratos?status=${status}`;
  const [grupos, linhas] = await Promise.all([
    prisma.contrato.groupBy({ by: ["periodicidade", "intervaloMeses"], where, _sum: { valorMensal: true }, _count: { _all: true } }),
    prisma.contrato.findMany({
      where, orderBy: [{ dataFim: { sort: "asc", nulls: "last" } }, { numero: "asc" }], take: MAX,
      select: { id: true, numero: true, dataFim: true, periodicidade: true, intervaloMeses: true, valorMensal: true, cliente: { select: { nome: true, nomeFantasia: true } } },
    }),
  ]);
  const quantidade = grupos.reduce((s, g) => s + g._count._all, 0);
  const titulo = { ativos: "Contratos ativos", vencendo: `Contratos que vencem em até ${dias} dias`, vencidos: "Contratos vencidos" }[i.situacao];
  if (!quantidade) return { encontrado: false, mensagem: `${titulo}: nenhum.`, href };
  return {
    criterio: "o valor é o equivalente por mês",
    ...lista(titulo, href, quantidade, linhas.map((c) => ({
      rotulo: `${c.numero} · ${nomeCli(c.cliente)}`, detalhe: c.dataFim ? `até ${diaBR(chaveDiaCivil(c.dataFim))}` : "sem fim",
      ...(c.valorMensal === null ? {} : { valor: equivalenteEmMeses([{ periodicidade: c.periodicidade, intervaloMeses: c.intervaloMeses, _sum: { valorMensal: c.valorMensal } }], 1) }), href: `/contratos/${c.id}`,
    })), MAX, equivalenteEmMeses(grupos, 1), ["contrato", "contratos"]),
  };
}

/* ───────── retornos ───────── */

async function retornos(ctx: ContextoIA) {
  const agora = agoraDe(ctx);
  const [resumo, r] = await Promise.all([resumoRetornos(ctx.empresaId, agora), retornosPrevistos(ctx.empresaId, "aConfirmar", "", agora)]);
  const linhas = r.meses.flatMap((m) => m.linhas);
  const valores = !ehTecnico(ctx);
  if (!linhas.length) return { encontrado: false, mensagem: "Nenhum retorno a confirmar.", href: URL_RETORNOS_PREVISTOS };
  return {
    proximos30Dias: { quantidade: resumo.proximos30.quantidade, ...(valores && { valor: resumo.proximos30.valor }) },
    proximos90Dias: { quantidade: resumo.proximos90.quantidade, ...(valores && { valor: resumo.proximos90.valor }) },
    ...lista("Retornos a confirmar", URL_RETORNOS_PREVISTOS, r.total, linhas.map((l) => ({
      rotulo: l.cliente.nome, detalhe: [diaBR(l.dataPrevista), l.servico, l.local, l.selo.texto].filter(Boolean).join(" · "), ...(valores && l.valorEstimado !== null ? { valor: l.valorEstimado } : {}), href: l.href,
    })), MAX, undefined, ["retorno", "retornos"]),
  };
}

/* ───────── frota ───────── */

const AVISOS = [["documentos", "Documento vencido ou vencendo"], ["revisao_vencida", "Revisão vencida"], ["revisao_proxima", "Revisão próxima"]] as const;

async function veiculosAvisos(ctx: ContextoIA) {
  const agora = agoraDe(ctx);
  const [dias, quitados] = await Promise.all([diasAvisoVeiculoDaEmpresa(ctx.empresaId), documentosQuitados(ctx.empresaId)]);
  const { limite } = datasAviso(agora, dias);
  const daFrota = montarWhereVeiculos(ctx.empresaId, lerFiltrosVeiculos({}), { aviso: true });
  const listas = (await Promise.all(AVISOS.map(async ([aviso, titulo]) => {
    const where = { AND: [daFrota, whereAviso(aviso, agora, dias, quitados)!] };
    const [total, vs] = await Promise.all([prisma.veiculo.count({ where }), prisma.veiculo.findMany({
      where, orderBy: { placa: "asc" }, take: MAX,
      select: {
        id: true, placa: true, modelo: true, seguroVencimento: true, proximaRevisaoData: true, proximaRevisaoKm: true, quilometragemAtual: true,
        documentos: { where: { dataVencimento: { lt: limite }, ...(quitados.length && { id: { notIn: quitados } }) }, orderBy: { dataVencimento: "asc" }, select: { nome: true, dataVencimento: true } },
      },
    })]);
    return lista(titulo, `/veiculos?aviso=${aviso}`, total, vs.map((v) => ({
      rotulo: `${v.placa} · ${t(v.modelo, 60)}`,
      detalhe: (aviso === "documentos"
        ? [...v.documentos.map((d) => `${t(d.nome, 40)} em ${diaBR(d.dataVencimento)}`), v.seguroVencimento && v.seguroVencimento < limite ? `seguro em ${diaBR(v.seguroVencimento)}` : null]
        : [v.proximaRevisaoData ? `revisão em ${diaBR(v.proximaRevisaoData)}` : null, v.proximaRevisaoKm ? `aos ${v.proximaRevisaoKm.toLocaleString("pt-BR")} km` : null]).filter(Boolean).join(" · "),
      href: `/veiculos/${v.id}`,
    })), MAX, undefined, ["veículo", "veículos"]);
  }))).filter((l) => l.quantidade > 0);
  if (!listas.length) return { encontrado: false, mensagem: "Nenhum veículo com documento ou revisão vencendo.", href: "/veiculos" };
  return { resumo: listas.map((l) => `${l.titulo}: ${l.quantidade}`).join("; "), listas };
}

/* ───────── preço de um serviço ───────── */

const entradaPreco = z.object({ servico: textoCurto(80) }).strict();

async function precoServico(i: z.infer<typeof entradaPreco>, ctx: ContextoIA) {
  const pedidas = semAcento(i.servico.toLowerCase()).split(/[^a-z0-9]+/).filter((p) => p.length > 2);
  const todos = await prisma.servico.findMany({ where: { empresaId: ctx.empresaId, ativo: true, tipo: { not: "TOMADO" } }, orderBy: { nome: "asc" }, select: { id: true, codigo: true, nome: true, unidade: true, valorPadrao: true } });
  const achados = pedidas.length ? todos.filter((s) => { const n = semAcento(`${s.codigo ?? ""} ${s.nome}`.toLowerCase()); return pedidas.every((p) => n.includes(p)); }) : [];
  if (!achados.length) return { encontrado: false, mensagem: `Nenhum serviço com "${t(i.servico, 80)}".`, href: "/servicos" };
  return lista("Preço de tabela", "/servicos", achados.length, achados.map((s) => ({
    rotulo: t(s.nome, 80)!, detalhe: s.valorPadrao === null ? "sem preço cadastrado" : `por ${s.unidade}`, ...(s.valorPadrao === null ? {} : { valor: Number(s.valorPadrao) }), href: "/servicos",
  })), MAX, undefined, ["serviço", "serviços"]);
}

/* ───────── o registro ───────── */

export const FERRAMENTAS_CAMPO: Ferramenta[] = [
  {
    nome: "visitas", descricao: "As próximas visitas ou as últimas concluídas, na ordem da agenda, com dia, hora, cliente, endereço e quem vai. Para 'minha próxima visita', 'última visita no cliente X', 'quando o Rafael vai'. O técnico recebe as dele.",
    entrada: entradaVisitas, schema: objeto({ quando: { type: "string", enum: ["proximas", "ultimas"] }, cliente: { type: "string" }, tecnico: { type: "string" } }, ["quando"]), exige: [["ordens", "visualizar"]],
    executar: visitas,
  },
  {
    nome: "material_visitas", descricao: "Material das visitas de um dia (AAAA-MM-DD; padrão hoje): o que falta separar e o que não há no estoque. 'Que peça falta para amanhã', 'o que levar'.",
    entrada: entradaMaterial, schema: objeto({ dia: { type: "string", description: "AAAA-MM-DD" } }), exige: [["ordens", "visualizar"]],
    executar: materialVisitas,
  },
  {
    nome: "estoque_baixo", descricao: "Produtos sem estoque, abaixo do mínimo ou com saldo negativo. De uma peça só: estoque_peca.",
    entrada: z.object({}).strict(), schema: objeto({}), exige: [["estoque", "visualizar"]], executar: (_i, ctx) => estoqueBaixo(ctx),
  },
  {
    nome: "compras", descricao: "Compras por situação: pedido (padrão, o que ainda vai chegar), cotacao, compra (recebidas) ou cancelada. Sem período: todas.",
    entrada: entradaCompras, schema: objeto({ situacao: { type: "string", enum: [...NOMES_FAIXA] }, ...schemaPeriodo }), exige: [["compras", "visualizar"]], mostraValores: true, executar: compras,
  },
  {
    nome: "contratos_lista", descricao: "Contratos ativos, vencendo (nos dias de aviso da empresa) ou vencidos: quantos, o valor por mês e quais. De um cliente só: status_contrato.",
    entrada: entradaContratos, schema: objeto({ situacao: { type: "string", enum: [...SIT_CONTRATO] } }, ["situacao"]), exige: [["contratos", "visualizar"]], mostraValores: true, executar: contratosLista,
  },
  {
    nome: "retornos_previstos", descricao: "Retornos de manutenção a confirmar com clientes sem contrato: quantos nos próximos 30 e 90 dias e quais.",
    entrada: z.object({}).strict(), schema: objeto({}), exige: [["retornos", "visualizar"]], executar: (_i, ctx) => retornos(ctx),
  },
  {
    nome: "veiculos_avisos", descricao: "Veículos com documento, seguro ou revisão vencidos ou vencendo.",
    entrada: z.object({}).strict(), schema: objeto({}), exige: [["veiculos", "visualizar"]], executar: (_i, ctx) => veiculosAvisos(ctx),
  },
  {
    nome: "preco_servico", descricao: "Preço de tabela de um serviço do cadastro, pelo nome ou código.",
    entrada: entradaPreco, schema: objeto({ servico: { type: "string" } }, ["servico"]), exige: [["configuracoes", "visualizar"]], mostraValores: true, executar: precoServico,
  },
];
