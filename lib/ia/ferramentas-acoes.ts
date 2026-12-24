/**
 * Frivo IA, Fase 5: AÇÕES pelo chat, sempre com confirmação na tela (nível 2). Estas ferramentas NÃO gravam nada: só
 * consultam, conferem as regras e montam uma PROPOSTA assinada (lib/ia/acoes-token). A tela mostra a proposta num
 * cartão com Confirmar e Cancelar; só o Confirmar (app/api/ia/acoes) grava, pela mesma rota da tela, e deixa o registro
 * em ia_uso e no histórico.
 *
 * - Empresa e pessoa vêm do contexto da sessão; o modelo só manda nomes e datas. Cliente, local, técnico e OS são
 *   procurados na empresa (e no escopo "Ver só os próprios"); nome com mais de um resultado volta como opções.
 * - A permissão é a da tela: Nova OS (ordens.criar), agendar (ordens.editar), cobrança (financeiro.contasReceber,
 *   nunca para o perfil técnico). Módulo desligado tira a ferramenta (podeUsar em lib/ia/ferramentas).
 * - Valor e vencimento da cobrança são só os que a pessoa disse: a ferramenta não calcula nem sugere valor.
 * - Boleto não sai daqui: a cobrança nasce sem forma "boleto"; emitir continua na tela do contas a receber.
 */
import { avisoMarcarTipo, clienteDaEscolha, PREFIXO_CADASTRO_CLIENTE, PREFIXO_SO_FORNECEDOR } from "@/lib/clientes/escolha";
import { textoDoTipo } from "@/lib/clientes/perfis";
import { pode } from "@/lib/permissoes";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { acharClientesIA, acharTecnicosIA, rotulosDosClientes } from "@/lib/ia/nomes-server";
import { semAcento } from "@/lib/ia/entender";
import { comEscopo } from "@/lib/escopo/proprios";
import { prepararExecucao } from "@/lib/os/abertura";
import { inicioDaJanela, sugestoesDoCliente } from "@/lib/os/sugestoes";
import { chaveDiaBR, horaBR, instanteBR, inicioDiaBR } from "@/lib/fuso";
import { formatarMoeda } from "@/lib/utils";
import { assinarProposta, type TipoAcao } from "@/lib/ia/acoes-token";
import type { PropostaIA } from "@/lib/ia/proposta";
import { escopoOs, filtroNumero, nomeCli, t, textoCurto, type ContextoIA, type Ferramenta } from "@/lib/ia/base";
import { AUTONOMIA_DA_ACAO, MSG_NIVEL_SEM_PREPARO } from "@/lib/ia/autonomia";
import { autonomiaDaEmpresa } from "@/lib/ia/autonomia-server";
import { dividirEmParcelas, MAX_PARCELAS, motivoPlanoInvalido } from "@/lib/financeiro/parcelas";
import { contaPadraoDaEmpresa } from "@/lib/financeiro/conta-padrao";

const PRIORIDADES = ["BAIXA", "NORMAL", "ALTA", "URGENTE"] as const;
const ROTULO_PRIORIDADE: Record<string, string> = { BAIXA: "Baixa", NORMAL: "Normal", ALTA: "Alta", URGENTE: "Urgente" };
const FORMAS = ["PIX", "TRANSFERENCIA", "DINHEIRO", "CARTAO"] as const;
const ROTULO_FORMA: Record<string, string> = { PIX: "Pix", TRANSFERENCIA: "Transferência", DINHEIRO: "Dinheiro", CARTAO: "Cartão" };

const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data no formato AAAA-MM-DD");
const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora no formato HH:MM");

/** O que volta ao modelo quando falta algo ou o nome bate com mais de um registro (nada é proposto) */
type Pendencia = { faltando: string } | { escolher: string; opcoes: string[] } | { erro: string };
type Resultado = { proposta: PropostaIA } | Pendencia;
export type ResultadoAcao = Resultado;

const ddmm = (d: Date) => { const [, m, x] = chaveDiaBR(d).split("-"); return `${x}/${m}`; };
export const quando = (d: Date) => `${ddmm(d)} às ${horaBR(d)}`;

/** "AAAA-MM-DD" + "HH:MM" → o instante em Brasília (null se a data não existe) */
export function instanteDe(diaTxt: string, horaTxt: string): Date | null {
  const [a, m, d] = diaTxt.split("-").map(Number);
  const [h, mi] = horaTxt.split(":").map(Number);
  const x = instanteBR(a, m - 1, d, h, mi);
  return chaveDiaBR(x) === diaTxt ? x : null;
}

export function selar(ctx: ContextoIA, tipo: TipoAcao, dados: Record<string, unknown>, titulo: string, linhas: string[], avisos: string[], registros?: PropostaIA["registros"]): Resultado {
  const token = assinarProposta({ tipo, dados, empresaId: ctx.empresaId, usuarioId: ctx.usuarioId }, (ctx.agora ?? new Date()).getTime());
  if (!token) return { erro: "As ações pelo chat não estão disponíveis neste servidor." };
  return { proposta: { tipo, titulo, linhas, avisos, token, ...(registros?.length && { registros }) } };
}

/**
 * Cliente ativo da empresa pelo nome, nome fantasia ou documento. Um só, ou o igual ao digitado entre vários.
 * Cadastro único, fase 2: busca em todos os cadastros. Quem ainda não é Cliente vem com o valor de prefixo (o mesmo
 * do campo de escolher) e o cartão avisa que, ao confirmar, ganha a etiqueta Cliente (a rota confere a permissão).
 */
export async function acharCliente(termo: string, ctx: ContextoIA) {
  const podeEditar = pode(ctx.permissoes, "clientes", "editar", ctx.role);
  const podeCriar = pode(ctx.permissoes, "clientes", "criar", ctx.role);
  // Fase 7 da Frivo IA: a busca tolerante (sem acento, com erro de digitação); entre parecidos, a pessoa escolhe
  const [achados, soFornecedor] = await Promise.all([
    acharClientesIA(termo, ctx.empresaId, { take: 6, ativos: true, soClientes: !podeEditar }),
    podeCriar ? prisma.fornecedor.findMany({
      where: { empresaId: ctx.empresaId, ativo: true, clienteId: null, OR: [{ nome: { contains: termo.trim(), mode: "insensitive" } }, { documento: { contains: termo.trim() } }] },
      take: 6, orderBy: { nome: "asc" }, select: { id: true, nome: true },
    }) : Promise.resolve([]),
  ]);
  const tipos = new Map((achados.length ? await prisma.cliente.findMany({
    where: { empresaId: ctx.empresaId, id: { in: achados.map((c) => c.id) } },
    select: { id: true, perfilCliente: true, fornecedor: { select: { perfilFornecedor: true } } },
  }) : []).map((c) => [c.id, c]));
  const rotulos = rotulosDosClientes(achados);
  const lista = [
    ...achados.map((c, k) => {
      const cliente = tipos.get(c.id)?.perfilCliente ?? true;
      return {
        id: cliente ? c.id : `${PREFIXO_CADASTRO_CLIENTE}${c.id}`, nome: c.nome, nomeFantasia: c.nomeFantasia,
        tipo: textoDoTipo({ cliente, fornecedor: !!tipos.get(c.id)?.fornecedor?.perfilFornecedor }), falta: !cliente, rotulo: rotulos[k],
      };
    }),
    ...soFornecedor.map((f) => ({ id: `${PREFIXO_SO_FORNECEDOR}${f.id}`, nome: f.nome, nomeFantasia: null, tipo: "Fornecedor", falta: true, rotulo: f.nome })),
  ].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")).slice(0, 6);
  const mesmo = (n: string | null) => !!n && semAcento(n.trim().toLowerCase()) === semAcento(termo.trim().toLowerCase());
  const igual = lista.filter((c) => mesmo(c.nome) || mesmo(c.nomeFantasia));
  if (lista.length === 1 || igual.length === 1) return { cliente: igual.length === 1 ? igual[0] : lista[0] };
  if (!lista.length) return { erro: `Nenhum cliente ativo encontrado com "${t(termo, 60)}".` };
  return { escolher: "cliente", opcoes: lista.slice(0, 5).map((c) => `${c.rotulo} (${c.tipo})`) };
}

/** O aviso do cartão quando o cadastro ainda não é Cliente (o mesmo do campo de escolher) */
export const avisoDoCliente = (c: { nome: string; nomeFantasia: string | null; falta: boolean }) =>
  c.falta ? [avisoMarcarTipo(nomeCli(c) ?? c.nome, "cliente").mensagem] : [];

/** Técnico ativo da empresa pelo nome */
export async function acharTecnico(termo: string, ctx: ContextoIA) {
  const lista = await acharTecnicosIA(termo, ctx.empresaId, { take: 6, ativos: true });
  const igual = lista.filter((x) => semAcento(x.nome.trim().toLowerCase()) === semAcento(termo.trim().toLowerCase()));
  if (lista.length === 1 || igual.length === 1) return { tecnico: igual.length === 1 ? igual[0] : lista[0] };
  if (!lista.length) return { erro: `Nenhum técnico ativo encontrado com "${t(termo, 60)}".` };
  return { escolher: "técnico", opcoes: lista.slice(0, 5).map((x) => x.nome) };
}

/**
 * O tipo da OS nova (obrigatório no escritório, 23/12): o que a pessoa disse; sem dizer, o único da empresa ou o mais
 * usado no cliente (a regra da sugestão da tela). Sem nada disso, a pessoa escolhe.
 */
async function acharTipoOs(termo: string | undefined, clienteId: string, ctx: ContextoIA) {
  const tipos = await prisma.tipoOs.findMany({ where: { empresaId: ctx.empresaId, ativo: true }, select: { id: true, nome: true }, orderBy: { nome: "asc" } });
  if (!tipos.length) return { erro: "Nenhum tipo de OS cadastrado. Cadastre em Configurações." };
  const opcoes = (l: typeof tipos) => ({ escolher: "tipo de OS", opcoes: l.slice(0, 12).map((x) => x.nome) });
  if (termo) {
    const alvo = semAcento(termo.trim().toLowerCase());
    const achados = tipos.filter((x) => semAcento(x.nome.toLowerCase()).includes(alvo));
    const igual = achados.find((x) => semAcento(x.nome.trim().toLowerCase()) === alvo);
    if (igual || achados.length === 1) return { tipo: igual ?? achados[0] };
    return opcoes(achados.length ? achados : tipos);
  }
  if (tipos.length === 1) return { tipo: tipos[0] };
  const historico = clienteId ? await prisma.atividadeOs.findMany({
    where: { empresaId: ctx.empresaId, ordemServico: { clienteId, status: { not: "CANCELADA" } }, criadoEm: { gte: inicioDaJanela(ctx.agora) } },
    select: { ordemServicoId: true, tipoOsId: true, tecnicoId: true, equipeId: true }, orderBy: { criadoEm: "desc" }, take: 300,
  }) : [];
  const usado = tipos.find((x) => x.id === sugestoesDoCliente(historico).tipoOs?.valor);
  return usado ? { tipo: usado } : opcoes(tipos);
}

/** A agenda do técnico no dia (consulta, antes do modelo): as visitas que já tem, para o aviso do cartão */
export async function agendaDoDia(tecnico: { id: string; nome: string }, quandoEm: Date, ctx: ContextoIA, ignorar?: string) {
  const [a, m, d] = chaveDiaBR(quandoEm).split("-").map(Number);
  const inicio = inicioDiaBR(a, m - 1, d);
  const fim = new Date(inicio.getTime() + 86_400_000);
  const visitas = await prisma.atividadeOs.findMany({
    where: {
      empresaId: ctx.empresaId, status: { in: ["AGENDADA", "EM_ANDAMENTO"] }, dataAgendada: { gte: inicio, lt: fim },
      OR: [{ tecnicoId: tecnico.id }, { tecnicosEquipe: { some: { tecnicoId: tecnico.id } } }],
      ...(ignorar && { id: { not: ignorar } }),
    },
    orderBy: { dataAgendada: "asc" }, take: 6,
    select: { dataAgendada: true, semHorario: true },
  });
  if (!visitas.length) return [];
  const horas = visitas.map((v) => (v.semHorario || !v.dataAgendada ? "sem horário" : horaBR(v.dataAgendada)));
  const n = visitas.length;
  return [`${tecnico.nome} já tem ${n} ${n > 1 ? "visitas" : "visita"} em ${ddmm(quandoEm)}: ${horas.slice(0, 4).join(", ")}${n > 4 ? "…" : ""}.`];
}

export const passou = (d: Date, ctx: ContextoIA) => d.getTime() < (ctx.agora ?? new Date()).getTime();

// ---------------------------------------------------------------------------------------------------------------
// Nova OS
// ---------------------------------------------------------------------------------------------------------------

const entradaOs = z.object({
  cliente: textoCurto(120),
  descricao: z.string().trim().min(5, "Descreva o serviço com pelo menos 5 letras").max(2000),
  local: textoCurto(120).optional(),
  tipo: textoCurto(120).optional(),
  tecnico: textoCurto(120).optional(),
  data: dia.optional(),
  hora: hora.optional(),
  prioridade: z.enum(PRIORIDADES).optional(),
}).strict(); // campo a mais (empresaId, usuarioId) é recusado, não ignorado

async function prepararOs(i: z.infer<typeof entradaOs>, ctx: ContextoIA): Promise<Resultado> {
  if (!i.tecnico) return { faltando: "quem executa (o nome do técnico): a OS não abre sem ele" };
  if (i.data && !i.hora) return { faltando: "o horário da visita (agendar exige hora)" };
  const c = await acharCliente(i.cliente, ctx);
  if (!("cliente" in c)) return c as Pendencia;
  const cliente = c.cliente!;
  const tc = await acharTecnico(i.tecnico, ctx);
  if (!("tecnico" in tc)) return tc as Pendencia;
  const tecnico = tc.tecnico!;
  const tp = await acharTipoOs(i.tipo, clienteDaEscolha(cliente.id), ctx);
  if (!("tipo" in tp)) return tp as Pendencia;
  const tipo = tp.tipo!;

  const locais = await prisma.unidade.findMany({
    where: { empresaId: ctx.empresaId, clienteId: clienteDaEscolha(cliente.id) || "-", ativo: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true },
  });
  let local: { id: string; nome: string } | null = null;
  if (i.local) {
    const achados = locais.filter((l) => semAcento(l.nome.toLowerCase()).includes(semAcento(i.local!.trim().toLowerCase())));
    if (!achados.length) return { erro: `O cliente não tem local ativo com "${t(i.local, 60)}". Locais: ${locais.slice(0, 30).map((l) => l.nome).join(", ") || "nenhum"}${locais.length > 30 ? ` e mais ${locais.length - 30}` : ""}.` };
    if (achados.length > 1) return { escolher: "local", opcoes: achados.slice(0, 5).map((l) => l.nome) };
    local = achados[0];
  } else if (locais.length === 1) local = locais[0];

  let dataAgendada: Date | null = null;
  if (i.data && i.hora) {
    dataAgendada = instanteDe(i.data, i.hora);
    if (!dataAgendada) return { erro: "Data inválida." };
    if (passou(dataAgendada, ctx)) return { erro: "A data e a hora já passaram." };
  }
  const execucao = { tipoOsId: tipo.id, tecnicoId: tecnico.id, ...(dataAgendada && { dataAgendada: dataAgendada.toISOString() }) };
  // A regra da tela (quem executa, data) antes de propor: o que a rota recusaria não vira cartão
  const prep = await prepararExecucao(ctx.empresaId, execucao);
  if ("erro" in prep) return { erro: prep.erro };

  const prioridade = i.prioridade ?? "NORMAL";
  const avisos = [...avisoDoCliente(cliente), ...(dataAgendada ? await agendaDoDia(tecnico, dataAgendada, ctx) : [])];
  if (!local && locais.length > 1) avisos.push(`O cliente tem ${locais.length} locais: o local fica em branco.`);
  return selar(ctx, "criar_os", {
    clienteId: cliente.id, ...(local && { unidadeId: local.id }), descricao: i.descricao, prioridade, execucao,
  }, "Nova OS", [
    `Cliente: ${nomeCli(cliente)}`,
    `Local: ${local?.nome ?? "não informado"}`,
    `Tipo de OS: ${tipo.nome}`,
    `Serviço: ${t(i.descricao, 160)}`,
    `Quem executa: ${tecnico.nome}`,
    `Quando: ${dataAgendada ? quando(dataAgendada) : "sem data (agendar depois)"}`,
    `Prioridade: ${ROTULO_PRIORIDADE[prioridade]}`,
  ], avisos);
}

// ---------------------------------------------------------------------------------------------------------------
// Agendar a visita de uma OS
// ---------------------------------------------------------------------------------------------------------------

const entradaAgenda = z.object({
  os: textoCurto(30),
  data: dia,
  hora,
  tecnico: textoCurto(120).optional(),
  visita: dia.optional(),
}).strict();

async function prepararAgenda(i: z.infer<typeof entradaAgenda>, ctx: ContextoIA): Promise<Resultado> {
  const os = await prisma.ordemServico.findFirst({
    where: comEscopo(filtroNumero(i.os, ctx.empresaId), escopoOs(ctx)),
    orderBy: { criadoEm: "desc" },
    select: {
      id: true, numero: true, status: true, cliente: { select: { nome: true, nomeFantasia: true } },
      atividades: {
        where: { status: "AGENDADA" }, orderBy: [{ dataAgendada: "asc" }, { criadoEm: "asc" }],
        select: { id: true, titulo: true, dataAgendada: true, semHorario: true, tecnico: { select: { id: true, nome: true } } },
      },
    },
  });
  if (!os) return { erro: `OS ${t(i.os, 30)} não encontrada.` };
  if (os.status === "CONCLUIDA" || os.status === "CANCELADA") return { erro: `A ${os.numero} está ${os.status === "CONCLUIDA" ? "concluída" : "cancelada"}.` };
  // Sem visita por fazer, "agenda a OS-108 pra Ana na quinta às 14h" é a visita que falta marcar (import tardio: os dois arquivos se usam)
  if (!os.atividades.length) {
    const { prepararVisita } = await import("@/lib/ia/ferramentas-os");
    return prepararVisita({ os: i.os, tecnico: i.tecnico, data: i.data, hora: i.hora }, ctx);
  }
  const doDia = i.visita ? os.atividades.filter((a) => a.dataAgendada && chaveDiaBR(a.dataAgendada) === i.visita) : os.atividades;
  if (!doDia.length) return { erro: `A ${os.numero} não tem visita nesse dia. Visitas por fazer: ${os.atividades.slice(0, 4).map((a) => (a.dataAgendada ? quando(a.dataAgendada) : "sem data")).join("; ")}.` };
  // Mais de uma visita por fazer: a pessoa diz qual (antes, valia a primeira sem avisar)
  if (doDia.length > 1) return { escolher: "visita", opcoes: doDia.slice(0, 5).map((a) => `${a.dataAgendada ? quando(a.dataAgendada) : "sem data"}, ${a.tecnico?.nome ?? "sem técnico"}`) };
  const atividade = doDia[0];
  const novo = instanteDe(i.data, i.hora);
  if (!novo) return { erro: "Data inválida." };
  if (passou(novo, ctx)) return { erro: "A data e a hora já passaram." };

  let tecnico = atividade.tecnico;
  if (i.tecnico) {
    const tc = await acharTecnico(i.tecnico, ctx);
    if (!("tecnico" in tc)) return tc as Pendencia;
    tecnico = tc.tecnico!;
  }
  if (!tecnico) return { faltando: "quem executa (o nome do técnico): a visita não tem técnico" };
  const trocaTecnico = tecnico.id !== atividade.tecnico?.id;
  const antes = atividade.dataAgendada ? (atividade.semHorario ? `${ddmm(atividade.dataAgendada)}, sem horário` : quando(atividade.dataAgendada)) : "sem data";
  const avisos = await agendaDoDia(tecnico, novo, ctx, atividade.id);
  return selar(ctx, "agendar_visita", {
    ordemServicoId: os.id, atividadeId: atividade.id, dataAgendada: novo.toISOString(), ...(trocaTecnico && { tecnicoId: tecnico.id }),
  }, "Agendar visita", [
    `OS: ${os.numero}, ${nomeCli(os.cliente)}`,
    `Visita: ${t(atividade.titulo, 80)}`,
    `Quando: ${quando(novo)} (antes: ${antes})`,
    `Quem executa: ${tecnico.nome}${trocaTecnico && atividade.tecnico ? ` (antes: ${atividade.tecnico.nome})` : ""}`,
  ], avisos);
}

// ---------------------------------------------------------------------------------------------------------------
// Nova cobrança (conta a receber)
// ---------------------------------------------------------------------------------------------------------------

const entradaCobranca = z.object({
  cliente: textoCurto(120),
  descricao: textoCurto(200),
  valor: z.number().positive("Valor maior que zero").max(10_000_000),
  vencimento: dia,
  forma: z.enum(FORMAS).optional(),
  parcelas: z.number().int().min(1).max(MAX_PARCELAS).optional(),
  valorDaParcela: z.boolean().optional(),
}).strict();

const diaDoPlano = (k: string) => k.split("-").reverse().join("/");

async function prepararCobranca(i: z.infer<typeof entradaCobranca>, ctx: ContextoIA): Promise<Resultado> {
  const dito = Math.round(i.valor * 100) / 100;
  if (dito <= 0 || Math.abs(dito - i.valor) > 1e-9) return { erro: "Valor com mais de duas casas decimais." };
  // Em 2 ou mais vezes: o plano do financeiro (os centavos que sobram vão na 1ª). "10x de 150" = o valor é o da parcela
  const vezes = (i.parcelas ?? 1) > 1 ? i.parcelas! : 0;
  const valor = vezes && i.valorDaParcela ? Math.round(dito * 100) * vezes / 100 : dito;
  const venc = instanteDe(i.vencimento, "12:00");
  if (!venc) return { erro: "Vencimento inválido." };
  const c = await acharCliente(i.cliente, ctx);
  if (!("cliente" in c)) return c as Pendencia;
  const cliente = c.cliente!;
  const plano = vezes ? dividirEmParcelas(valor, vezes, i.vencimento) : null;
  const motivo = plano && motivoPlanoInvalido(valor, plano);
  if (motivo) return { erro: motivo };
  // A conta de recebimento padrão, como a tela já traz marcada
  const contaBancariaId = await contaPadraoDaEmpresa(ctx.empresaId);
  const hoje = chaveDiaBR(ctx.agora ?? new Date());
  const avisos = [...avisoDoCliente(cliente), ...(i.vencimento < hoje ? ["O vencimento já passou: a conta nasce vencida."] : [])];
  return selar(ctx, "criar_cobranca", {
    clienteId: cliente.id, descricao: i.descricao, valor, dataVencimento: i.vencimento, ...(i.forma && { formaPagamento: i.forma }),
    ...(contaBancariaId && { contaBancariaId }), ...(plano && { parcelas: plano }),
  }, "Nova cobrança", [
    `Cliente: ${nomeCli(cliente)}`,
    `Descrição: ${t(i.descricao, 160)}`,
    `Valor: ${formatarMoeda(valor)}`,
    plano
      ? `Parcelas: ${plano.length}, ${plano.length <= 4 ? plano.map((p) => `${formatarMoeda(p.valor)} em ${diaDoPlano(p.vencimento)}`).join("; ") : `de ${formatarMoeda(plano.at(-1)!.valor)}, de ${diaDoPlano(plano[0].vencimento)} a ${diaDoPlano(plano.at(-1)!.vencimento)}`}`
      : `Vencimento: ${diaDoPlano(i.vencimento)}`,
    `Forma: ${i.forma ? ROTULO_FORMA[i.forma] : "a definir"}`,
  ], avisos);
}


/** Fase 6: o nível de autonomia da empresa. Abaixo de 2 o chat não prepara (0: a empresa desligou a ação) */
export async function nivelBloqueia(ctx: ContextoIA, tipo: TipoAcao): Promise<Pendencia | null> {
  const { niveis } = await autonomiaDaEmpresa(ctx.empresaId);
  const n = niveis[AUTONOMIA_DA_ACAO[tipo]];
  if (n >= 2) return null;
  return { erro: n === 0 ? "A empresa desligou esta ação no Frivo IA." : MSG_NIVEL_SEM_PREPARO };
}
const proposta = "Só PREPARA: a pessoa confirma no cartão.";

export const FERRAMENTAS_ACOES: Ferramenta[] = [
  {
    nome: "preparar_os",
    descricao: `Prepara uma nova OS para a pessoa confirmar na tela. ${proposta} Peça ao usuário o que faltar (cliente, serviço, técnico). Data e hora são opcionais; com data, a hora é obrigatória.`,
    entrada: entradaOs,
    schema: {
      type: "object",
      properties: {
        cliente: { type: "string", description: "Nome, nome fantasia ou CNPJ/CPF do cliente" },
        descricao: { type: "string", description: "O serviço a fazer, com as palavras do usuário" },
        local: { type: "string", description: "Nome do local do cliente (opcional)" },
        tecnico: { type: "string", description: "Nome do técnico que executa" },
        data: { type: "string", description: "Dia da visita, AAAA-MM-DD (opcional)" },
        tipo: { type: "string", description: "Tipo de OS, se o usuário disse (ex.: Preventiva, Corretiva)" },
        hora: { type: "string", description: "Hora da visita, HH:MM (obrigatória com data)" },
        prioridade: { type: "string", enum: [...PRIORIDADES] },
      },
      required: ["cliente", "descricao", "tecnico"],
    },
    exige: [["ordens", "criar"]],
    executar: async (i, ctx) => (await nivelBloqueia(ctx, "criar_os")) ?? prepararOs(i, ctx),
  },
  {
    nome: "preparar_agendamento",
    descricao: `Prepara o agendamento (ou reagendamento) da próxima visita de uma OS para a pessoa confirmar na tela. ${proposta}`,
    entrada: entradaAgenda,
    schema: {
      type: "object",
      properties: {
        os: { type: "string", description: "Número da OS (ex.: OS-107 ou 107)" },
        data: { type: "string", description: "Dia, AAAA-MM-DD" },
        hora: { type: "string", description: "Hora, HH:MM" },
        tecnico: { type: "string", description: "Nome do técnico, só se for trocar" },
        visita: { type: "string", description: "Dia em que a visita está hoje, AAAA-MM-DD, só se a pessoa disse" },
      },
      required: ["os", "data", "hora"],
    },
    exige: [["ordens", "editar"]],
    executar: async (i, ctx) => (await nivelBloqueia(ctx, "agendar_visita")) ?? prepararAgenda(i, ctx),
  },
  {
    nome: "preparar_cobranca",
    descricao: `Prepara uma conta a receber (cobrança) para a pessoa confirmar na tela. ${proposta} Valor e vencimento só os que o usuário disse: nunca calcule, estime nem sugira valor. Não emite boleto. Em várias vezes ("em 3 vezes", "3x"), use parcelas; o vencimento é o da primeira.`,
    entrada: entradaCobranca,
    schema: {
      type: "object",
      properties: {
        cliente: { type: "string", description: "Nome, nome fantasia ou CNPJ/CPF do cliente" },
        descricao: { type: "string", description: "Do que é a cobrança" },
        valor: { type: "number", description: "Valor em reais, como o usuário disse" },
        vencimento: { type: "string", description: "Vencimento (o da primeira parcela), AAAA-MM-DD" },
        forma: { type: "string", enum: [...FORMAS] },
        parcelas: { type: "integer", description: "Em quantas vezes" },
        valorDaParcela: { type: "boolean", description: "true quando o valor dito é o de cada parcela" },
      },
      required: ["cliente", "descricao", "valor", "vencimento"],
    },
    exige: [["financeiro", "contasReceber"]],
    mostraValores: true,
    executar: async (i, ctx) => (await nivelBloqueia(ctx, "criar_cobranca")) ?? prepararCobranca(i, ctx),
  },
];

