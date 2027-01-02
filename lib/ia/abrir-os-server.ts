/**
 * Frivo IA, "Abrir OS falando" (chat do escritório): a pessoa diz numa frase só o cliente, o equipamento, a equipe, o dia
 * e os avisos, e recebe UM cartão com tudo editável (components/ia/cartao-abrir-os). Aqui nada é gravado.
 *
 *  - Nunca adivinha: dois clientes, locais, equipamentos, técnicos ou equipes parecidos voltam como opções.
 *  - O que a pessoa não disse fica em branco no cartão. O tipo de OS e o contrato vêm como na tela Nova OS (o mais usado
 *    no cliente; o contrato vigente do local); o veículo, o da equipe ou o padrão do responsável.
 *  - A mensagem ao cliente começa desmarcada, mesmo pedida na fala: quem marca é a pessoa, no cartão.
 *  - O que a rota da tela recusaria (sem competência, data inválida) não vira cartão.
 */
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { clienteDaEscolha } from "@/lib/clientes/escolha";
import { rotuloEquipe } from "@/lib/atividade-equipe";
import { contratoDoChamado } from "@/lib/contratos/contrato-do-chamado-server";
import { rotuloContrato } from "@/lib/contratos/contrato-do-chamado";
import { prepararExecucao } from "@/lib/os/abertura";
import { inicioDaJanela, sugestoesDoCliente } from "@/lib/os/sugestoes";
import { detalheEquipamento, rotuloEquipamento } from "@/lib/os/vincular-equipamentos";
import { composicaoDaEquipe } from "@/lib/pmoc-executor";
import { LABELS_PRIORIDADE } from "@/lib/utils";
import { rotuloVeiculo } from "@/lib/veiculo-sugestao";
import { citados, falaNoNome } from "@/lib/ia/achar-conta-server";
import { acharLocal } from "@/lib/ia/achar-local-server";
import type { CampoDoAviso, FormularioOs } from "@/lib/ia/abrir-os";
import type { entradaOs } from "@/lib/ia/abrir-os-entrada";
import { nomeCli, t, type ContextoIA } from "@/lib/ia/base";
import { normalizarFala, semAcento } from "@/lib/ia/entender";
import { comMemoriaDoPedido, naoUsou, padraoAprendido, sugeriu } from "@/lib/ia/memoria-uso";
import { acharCliente, acharTecnico, agendaDoDia, avisoDoCliente, instanteDe, passou, quando, selar, type ResultadoAcao } from "@/lib/ia/ferramentas-acoes";
import { doMesmoServico, noTermoDaTela, semAbreviacao } from "@/lib/ia/termos-da-tela";

type Pendencia = Exclude<ResultadoAcao, { proposta: unknown }>;
const MAX_OPCOES = 5;
/** Só nomes iguais: perguntar "A ou A?" não ajuda, a pessoa escolhe no campo do cartão */
const todosIguais = (nomes: string[]) => nomes.length > 1 && new Set(nomes).size === 1;
const plano = (s: string) => semAcento(s.toLowerCase()).replace(/\s+/g, " ").trim();
const desligado = (ctx: ContextoIA, modulo: string) => !!ctx.desligados?.has(modulo as never);

/* ───────── o equipamento, dentro do cliente (e do local) ───────── */

const SELECT_EQUIPAMENTO = {
  id: true, nome: true, marca: true, modelo: true, capacidade: true, potencia: true, patrimonio: true, numeroSerie: true, setor: true, localizacao: true,
  unidadeId: true, unidade: { select: { id: true, nome: true } }, tipoEquipamento: { select: { id: true, nome: true } },
} as const;

/** Palavras que todo equipamento atende: sozinhas não escolhem nenhum */
const GENERICAS = new Set(["ar", "ares", "condicionado", "aparelho", "aparelhos", "equipamento", "equipamentos", "maquina", "maquinas", "unidade", "btu", "btus", "marca", "modelo", "la", "ali", "que", "fica", "esta", "de", "da", "do", "das", "dos", "na", "no", "nas", "nos", "o", "a", "os", "as", "um", "uma", "e", "com"]);
/** "12 mil", "12k" e "12.000 BTU" são a mesma capacidade */
const falaDoEquipamento = (s: string) => normalizarFala(semAbreviacao(s).replace(/(\d+)\s*(?:mil|k)\b/gi, "$1000"));

async function acharEquipamento(dito: string, clienteId: string, unidadeId: string | null, ctx: ContextoIA) {
  const todos = clienteId ? await prisma.equipamento.findMany({
    where: { empresaId: ctx.empresaId, ativo: true, unidade: { clienteId }, ...(unidadeId && { unidadeId }) },
    select: SELECT_EQUIPAMENTO, orderBy: [{ nome: "asc" }, { id: "asc" }],
  }) : [];
  const variosLocais = new Set(todos.map((e) => e.unidadeId)).size > 1;
  const rotulo = (e: (typeof todos)[number]) => [rotuloEquipamento(e), detalheEquipamento(e, variosLocais)].filter(Boolean).join(" · ");
  // O toque na opção volta com o rótulo inteiro; a etiqueta e o número de série são de um só
  const exatos = todos.filter((e) => [rotulo(e), e.patrimonio, e.numeroSerie].some((x) => x && plano(x) === plano(dito)));
  if (exatos.length === 1) return { equipamento: exatos[0] };
  const textoDe = (e: (typeof todos)[number]) =>
    [e.nome, e.tipoEquipamento?.nome, e.marca, e.modelo, e.capacidade, e.potencia, e.patrimonio, e.numeroSerie, e.setor, e.localizacao, e.unidade?.nome].filter(Boolean).join(" ");
  const palavras = falaDoEquipamento(dito).split(" ").filter((p) => p && !GENERICAS.has(p));
  // Só "o ar": serve quando há um equipamento; com vários, a pessoa diz qual
  let achados = todos;
  if (palavras.length) {
    const literais = todos.filter((e) => { const x = ` ${falaDoEquipamento(textoDe(e))} `; return palavras.every((p) => x.includes(/^\d+$/.test(p) && p.length < 4 ? ` ${p} ` : ` ${p}`)); });
    achados = literais.length ? literais : todos.filter((e) => falaNoNome(palavras.join(" "), textoDe(e)));
  }
  if (achados.length === 1) return { equipamento: achados[0] };
  if (todosIguais(achados.map(rotulo))) return { iguais: achados.length };
  if (achados.length > 1) return { escolher: "equipamento", opcoes: achados.slice(0, MAX_OPCOES).map(rotulo) };
  return { nenhum: true as const };
}

/* ───────── a equipe ───────── */

const SELECT_EQUIPE = { id: true, nome: true, liderId: true, lider: { select: { nome: true } } } as const;

export async function acharEquipe(dito: string, ctx: ContextoIA, soPeloNome = false) {
  const equipes = await prisma.equipe.findMany({
    where: { empresaId: ctx.empresaId, status: "ATIVA" }, orderBy: { nome: "asc" },
    select: SELECT_EQUIPE,
  });
  // "eq. alfa", "eqp alfa", "ekipe alfa": a palavra equipe abreviada ou com erro de digitação
  const nome = dito.replace(/^\s*(?:a\s+|o\s+)?(?:eq(?:u?i?pe?)?\.?|e(?:k|qu?)ip[ea]?|time|turma|pessoal)\s+(?:d[aeo]\s+)?/i, "").trim() || dito;
  const porNome = citados(nome, equipes, (e) => [e.nome, rotuloEquipe(e.nome), e.nome.replace(/^equipe\s+/i, "")]);
  // "A equipe do Rafael": sem equipe com esse nome, a que ele lidera
  const achadas = porNome.length || soPeloNome ? porNome : citados(nome, equipes.filter((e) => e.lider), (e) => [e.lider!.nome]);
  if (achadas.length === 1) return { equipe: achadas[0] };
  if (achadas.length > 1) return { escolher: "equipe", opcoes: achadas.slice(0, MAX_OPCOES).map((e) => rotuloEquipe(e.nome)) };
  const nomes = equipes.slice(0, 10).map((e) => e.nome).join(", ");
  return { erro: `Nenhuma equipe ativa encontrada com "${t(dito, 60)}". ${nomes ? `Equipes: ${nomes}.` : "Nenhuma equipe cadastrada."}` };
}

/* ───────── o tipo de OS ───────── */

/** O tipo que a pessoa disse. Sem dizer, o único da empresa ou o mais usado no cliente (a sugestão da tela); senão, em branco no cartão */
async function acharTipo(dito: string | undefined, clienteId: string, ctx: ContextoIA) {
  const tipos = await prisma.tipoOs.findMany({ where: { empresaId: ctx.empresaId, ativo: true }, select: { id: true, nome: true }, orderBy: { nome: "asc" } });
  if (!tipos.length) return { erro: "Nenhum tipo de OS cadastrado. Cadastre em Configurações." };
  if (dito) {
    const pelaFala = citados(dito, tipos, (x) => [x.nome]);
    const noTermo = pelaFala.length ? pelaFala : citados(noTermoDaTela(dito), tipos, (x) => [x.nome]);
    const achados = noTermo.length ? noTermo : doMesmoServico(dito, tipos, (x) => x.nome);
    if (achados.length === 1) return { tipo: achados[0] };
    if (todosIguais(achados.map((x) => x.nome))) return { tipo: null };
    return { escolher: "tipo de OS", opcoes: (achados.length ? achados : tipos).slice(0, 12).map((x) => x.nome) };
  }
  if (tipos.length === 1) return { tipo: tipos[0] };
  const historico = clienteId ? await prisma.atividadeOs.findMany({
    where: { empresaId: ctx.empresaId, ordemServico: { clienteId, status: { not: "CANCELADA" } }, criadoEm: { gte: inicioDaJanela(ctx.agora) } },
    select: { ordemServicoId: true, tipoOsId: true, tecnicoId: true, equipeId: true }, orderBy: { criadoEm: "desc" }, take: 300,
  }) : [];
  return { tipo: tipos.find((x) => x.id === sugestoesDoCliente(historico).tipoOs?.valor) ?? null };
}

/* ───────── o cartão ───────── */

type Pessoa = { id: string; nome: string };

/** O nome como foi dito; sem achar, o mesmo nome sem a abreviação ("sta clara", "bl b") */
export async function comAbreviacao<D extends string | undefined, R extends object>(dito: D, achar: (dito: D) => Promise<R>): Promise<R> {
  const r = await achar(dito), inteiro = dito && semAbreviacao(dito);
  return "erro" in r && inteiro !== dito ? achar(inteiro as D) : r;
}

/** "lma" está em "lima": as mesmas letras, na ordem, faltando no máximo uma */
const faltaUmaLetra = (dita: string, doNome: string) => {
  let k = 0;
  for (const c of doNome) if (c === dita[k]) k++;
  return dita[0] === doNome[0] && k === dita.length && doNome.length - dita.length <= 1;
};
/** Nome e sobrenome ditos, os dois batendo com o do cadastro ("rafael lma" é Rafael Lima, não Rafael Nunes) */
const nomeInteiro = (dito: string, nome: string) => {
  const ditas = plano(dito).split(" "), doNome = plano(nome).split(" ");
  return ditas.length > 1 && ditas.every((d) => doNome.some((n) => faltaUmaLetra(d, n)));
};

/** Os técnicos ditos pelo nome, o primeiro como responsável */
export async function acharTecnicos(ditos: string[], ctx: ContextoIA): Promise<{ tecnicos: Pessoa[] } | Pendencia> {
  const tecnicos: Pessoa[] = [];
  for (const dito of ditos) {
    let r: Awaited<ReturnType<typeof acharTecnico>> | { tecnico: Pessoa } = await acharTecnico(dito, ctx);
    // "brno", "rafael lma": o nome curto com uma letra a menos, entre os técnicos ativos
    if (!("tecnico" in r)) {
      const ativos = await prisma.tecnico.findMany({ where: { empresaId: ctx.empresaId, ativo: true }, select: { id: true, nome: true }, orderBy: { nome: "asc" } });
      const inteiros = ativos.filter((x) => nomeInteiro(dito, x.nome));
      const parecidos = inteiros.length ? inteiros : citados(dito, ativos, (x) => [x.nome]);
      if (parecidos.length === 1) r = { tecnico: parecidos[0] };
      else if (parecidos.length > 1) return { escolher: "técnico", opcoes: parecidos.slice(0, MAX_OPCOES).map((x) => x.nome).sort((a, b) => a.localeCompare(b, "pt-BR")) };
    }
    if (!("tecnico" in r)) return r as Pendencia;
    if (!tecnicos.some((x) => x.id === r.tecnico!.id)) tecnicos.push({ id: r.tecnico!.id, nome: r.tecnico!.nome });
  }
  return { tecnicos };
}

export async function prepararOs(i: z.infer<typeof entradaOs>, sessao: ContextoIA): Promise<ResultadoAcao> {
  const ctx = comMemoriaDoPedido(sessao, "preparar_os");
  if (i.data && !i.hora) return { faltando: "o horário da visita (agendar exige hora)" };
  if (i.hora && !i.data) return { faltando: "o dia da visita" };
  const avisos: { campo: CampoDoAviso; texto: string }[] = [];

  const c = await comAbreviacao(i.cliente, (dito) => acharCliente(dito, ctx));
  if (!("cliente" in c)) return c as Pendencia;
  const cliente = c.cliente!, clienteId = clienteDaEscolha(cliente.id);
  avisoDoCliente(cliente).forEach((texto) => avisos.push({ campo: "cliente", texto }));

  const l = await comAbreviacao(i.local, (dito) => acharLocal(clienteId || null, dito, ctx));
  if (!("locais" in l)) return l;
  let local = l.local;

  // Os equipamentos ditos: só do cliente (e do local). Dois parecidos: pergunta. Nenhum: o cartão abre sem ele e avisa
  type Equipamento = NonNullable<Extract<Awaited<ReturnType<typeof acharEquipamento>>, { equipamento: unknown }>["equipamento"]>;
  const equipamentos: Equipamento[] = [];
  if (i.equipamentos?.length && !desligado(ctx, "equipamentos")) {
    for (const dito of i.equipamentos) {
      const e = await acharEquipamento(dito, clienteId, local?.id ?? null, ctx);
      if ("escolher" in e) return { escolher: e.escolher!, opcoes: e.opcoes! };
      if ("iguais" in e) avisos.push({ campo: "equipamentos", texto: `${e.iguais} equipamentos com o nome "${t(noTermoDaTela(dito), 60)}". Vincule o certo no cartão.` });
      else if ("nenhum" in e) avisos.push({ campo: "equipamentos", texto: `Equipamento "${t(noTermoDaTela(dito), 60)}" não encontrado${local ? ` em ${local.nome}` : " neste cliente"}. Vincule no cartão ou na execução.` });
      else if (!equipamentos.some((x) => x.id === e.equipamento!.id)) equipamentos.push(e.equipamento!);
    }
    // O local de onde o equipamento está: não é palpite, é o cadastro dele
    const lugares = [...new Set(equipamentos.map((e) => e.unidadeId))];
    if (!local && lugares.length === 1) local = l.locais.find((x) => x.id === lugares[0]) ?? null;
  }
  if (!local && l.locais.length > 1) avisos.push({ campo: "local", texto: `O cliente tem ${l.locais.length} locais: o local fica em branco.` });

  // Quem executa: a equipe, a equipe com um responsável, ou os técnicos. Nome dito como técnico que só existe como equipe é a equipe
  const ditos = [i.tecnico, ...(i.outrosTecnicos ?? [])].filter((x): x is string => !!x);
  let equipe: Extract<Awaited<ReturnType<typeof acharEquipe>>, { equipe: unknown }>["equipe"] | null = null;
  if (i.equipe) {
    const e = await acharEquipe(i.equipe, ctx);
    if (!("equipe" in e)) return e as Pendencia;
    equipe = e.equipe!;
  }
  const tc = await acharTecnicos(ditos, ctx);
  let tecnicos: Pessoa[] = [];
  if ("tecnicos" in tc) tecnicos = tc.tecnicos;
  else {
    const e = "erro" in tc && !equipe && ditos.length === 1 ? await acharEquipe(ditos[0], ctx, true) : null;
    if (!e || "erro" in e) return tc;
    if (!("equipe" in e)) return e as Pendencia;
    equipe = e.equipe!;
  }

  // Ninguém dito: a equipe que a empresa aprendeu para o cliente. Se ela não puder ir, o campo fica em branco, sem erro
  const semExecutor = !equipe && !tecnicos.length;
  let equipeAprendida = false;
  if (semExecutor) {
    const id = await padraoAprendido(ctx, "equipe", clienteId || null);
    equipe = id ? await prisma.equipe.findFirst({ where: { id, empresaId: ctx.empresaId, status: "ATIVA" }, select: SELECT_EQUIPE }) : null;
    equipeAprendida = !!equipe;
  }

  const tp = await acharTipo(i.tipo, clienteId, ctx);
  if (!("tipo" in tp)) return tp as Pendencia;
  const tipo = tp.tipo ?? null;

  let responsavelId: string | null = tecnicos[0]?.id ?? null;
  if (equipe) {
    const membros = await prisma.tecnico.findMany({
      where: { empresaId: ctx.empresaId, ativo: true, OR: [{ equipesMembro: { some: { id: equipe.id } } }, ...(equipe.liderId ? [{ id: equipe.liderId }] : [])] },
      select: { id: true, nome: true, competencias: { where: tipo ? { id: tipo.id } : undefined, select: { id: true }, take: 1 } },
    });
    const comp = composicaoDaEquipe({ liderId: equipe.liderId, membros: membros.map((m) => ({ id: m.id, nome: m.nome, ativo: true, competente: !tipo || m.competencias.length > 0 })) });
    if (!comp && equipeAprendida) equipe = null;
    else if (!comp && !tecnicos.length) return { erro: `A ${rotuloEquipe(equipe.nome)} não tem colaborador ${tipo ? `habilitado em ${tipo.nome}` : "ativo"}. Escolha outra equipe ou outro técnico.` };
    const daEquipe = comp ? [comp.responsavel, ...comp.outros].map((id) => ({ id, nome: membros.find((m) => m.id === id)!.nome })) : [];
    responsavelId ??= comp?.responsavel ?? null;
    tecnicos = [...tecnicos, ...daEquipe.filter((m) => !tecnicos.some((x) => x.id === m.id))];
  }

  let dataAgendada: Date | null = null;
  if (i.data && i.hora) {
    dataAgendada = instanteDe(i.data, i.hora);
    if (!dataAgendada) return { erro: "Data inválida." };
    if (passou(dataAgendada, ctx)) return { erro: "A data e a hora já passaram." };
  }

  let execucao = {
    ...(tipo && { tipoOsId: tipo.id }), tecnicoIds: tecnicos.map((x) => x.id), responsavelId, equipeId: equipe?.id ?? null,
    ...(dataAgendada && { dataAgendada: dataAgendada.toISOString() }),
  };
  // A regra da tela antes de propor: o que a rota recusaria não vira cartão. O veículo é o que ela puxaria
  let veiculoId: string | null = null;
  if (tecnicos.length) {
    const prep = await prepararExecucao(ctx.empresaId, execucao);
    if ("erro" in prep) {
      if (!equipeAprendida) return { erro: prep.erro };
      equipe = null; tecnicos = []; responsavelId = null;
      execucao = { ...execucao, tecnicoIds: [], responsavelId: null, equipeId: null };
    } else veiculoId = desligado(ctx, "veiculos") ? null : prep.execucao.veiculoId;
  }
  if (equipeAprendida && !equipe) naoUsou(ctx, "equipe");
  if (semExecutor) sugeriu(ctx, { tipo: "equipe", clienteId: clienteId || null, valor: equipe?.id ?? null });
  const [veiculo, contrato] = await Promise.all([
    veiculoId ? prisma.veiculo.findFirst({ where: { id: veiculoId, empresaId: ctx.empresaId }, select: { placa: true, marca: true, modelo: true } }) : null,
    clienteId && !desligado(ctx, "contratos") ? contratoDoChamado(ctx.empresaId, clienteId, local?.id ?? null) : null,
  ]);
  const contratoId = contrato?.contratoId ?? "";
  const oContrato = contrato?.opcoes.find((x) => x.id === contratoId);

  // O aviso ao cliente: pedido na fala, continua desmarcado. O cartão diz o que falta para ele sair
  const podeAvisarCliente = pode(ctx.permissoes, "ordens", "editar", ctx.role);
  if (i.avisarCliente) {
    avisos.push({ campo: "avisarCliente", texto: !podeAvisarCliente ? "Este perfil não envia aviso ao cliente." : dataAgendada ? "Aviso ao cliente pedido: marque a caixa no cartão para enviar." : "Aviso ao cliente pedido: informe a data e marque a caixa no cartão." });
  }
  if (dataAgendada) {
    for (const x of tecnicos.slice(0, 4)) (await agendaDoDia(x, dataAgendada, ctx)).forEach((texto) => avisos.push({ campo: "agenda", texto }));
  }

  const descricao = noTermoDaTela(i.descricao ?? "");
  const prioridade = i.prioridade ?? "NORMAL";
  const formulario: FormularioOs = {
    clienteId: cliente.id, unidadeId: local?.id ?? "", contratoId, tipoOsId: tipo?.id ?? "", descricao, prioridade,
    equipamentos: equipamentos.map((e) => ({ id: e.id, nome: rotuloEquipamento(e), detalhe: detalheEquipamento(e, l.locais.length > 1) })),
    tecnicos, responsavelId, equipeId: equipe?.id ?? null, veiculoId, dia: dataAgendada ? i.data! : "", hora: dataAgendada ? i.hora! : "",
    avisarTecnico: true, podeAvisarCliente, avisos,
    nomes: { [cliente.id]: nomeCli(cliente) ?? cliente.nome, ...(local && { [local.id]: local.nome }), ...(tipo && { [tipo.id]: tipo.nome }) },
  };
  const nomes = [responsavelId, ...tecnicos.map((x) => x.id)].filter((x, k, todos) => x && todos.indexOf(x) === k).map((id) => tecnicos.find((x) => x.id === id)!.nome).join(", ");
  const r = selar(ctx, "criar_os", {
    clienteId: cliente.id, ...(local && { unidadeId: local.id }), ...(contratoId && { contratoId }), ...(equipamentos.length && { equipamentoIds: equipamentos.map((e) => e.id) }),
    descricao, prioridade, execucao: { ...execucao, ...(veiculoId && { veiculoId }) },
  }, "Nova OS", [
    `Cliente: ${nomeCli(cliente)}`,
    `Local: ${local?.nome ?? "não informado"}`,
    ...(oContrato ? [`Contrato: ${rotuloContrato(oContrato)}`] : []),
    ...(equipamentos.length ? [`${equipamentos.length > 1 ? "Equipamentos" : "Equipamento"}: ${equipamentos.map((e) => rotuloEquipamento(e)).join("; ")}`] : []),
    `Tipo de OS: ${tipo?.nome ?? "não informado"}`,
    `Serviço: ${t(descricao, 160) || "não informado"}`,
    `Quem executa: ${equipe ? `${rotuloEquipe(equipe.nome)}: ` : ""}${nomes || "não informado"}`,
    ...(veiculo ? [`Veículo: ${rotuloVeiculo(veiculo)}`] : []),
    `Quando: ${dataAgendada ? quando(dataAgendada) : "sem data (agendar depois)"}`,
    `Prioridade: ${LABELS_PRIORIDADE[prioridade]}`,
  ], avisos.map((a) => a.texto));
  return "proposta" in r ? { proposta: { ...r.proposta, formulario } } : r;
}
