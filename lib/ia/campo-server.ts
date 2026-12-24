/**
 * Frivo IA no celular do técnico, a parte do SERVIDOR: as consultas que o app já mostra a ele, e só elas.
 *  - A agenda, a OS, o que levar, o histórico do equipamento e o manual da empresa. Nenhuma ferramenta do painel fica ao
 *    alcance (o kit de lib/ia/assistente), e nenhuma grava.
 *  - Sempre da empresa da sessão e das atividades dele (as mesmas funções das rotas do app, com a mesma privacidade).
 *  - Nada de valor, telefone, e-mail ou documento do cliente, nem quando está escrito no meio de um texto.
 *  - Elétrico, gás e pressão: o trecho literal do manual. O texto do modelo não aparece.
 */
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { AVISO_SEM_FONTE } from "@/lib/ia/falhas";
import { filtroNumero, t, textoCurto, type ContextoIA, type Ferramenta } from "@/lib/ia/base";
import { responderPergunta, type ClienteIA, type KitIA, type RespostaIA, type TurnoHistorico } from "@/lib/ia/assistente";
import { INSTRUCOES_CAMPO } from "@/lib/ia/campo-instrucoes";
import { falaNoNome } from "@/lib/ia/achar-conta-server";
import { normalizarFala, numeroOsDaFala, periodoDaFala } from "@/lib/ia/entender";
import {
  MSG_DO_MANUAL, MSG_SO_MANUAL, MSG_SO_REGISTROS, hrefDaVisita, juntarListas, levar, materiaisDoPeriodo, semContatoNemValor, textoDoModeloPode, visitasDoPeriodo,
  type LinhaCampo, type RespostaCampo, type TrechoCampo, type VisitaGuardada,
} from "@/lib/ia/campo";
import { MSG, assuntoPerigoso, rotuloDaFonte } from "@/lib/manuais/regras";
import { perguntarAoManual } from "@/lib/manuais/servidor";
import { carregarHistoricoEquipamento } from "@/lib/equipamento-historico";
import { paraFicha } from "@/lib/tecnico/qr-campo";
import { AGENDA_DIAS_ANTES, AGENDA_HORIZONTE } from "@/lib/tecnico/agenda";
import { agenda, ATIVA_NO_APP, cartaoDaAtividade, meuDia } from "@/lib/tecnico/dia";
import { aplicarPrivacidade } from "@/lib/tecnico/cartao";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { comMateriaisPrevistos } from "@/lib/tecnico/o-que-levar-server";

export const ORIGEM_CAMPO = "app_pergunta";
const MAX_LINHAS = 12;
const MAX_EVENTOS = 6;

export interface QuemPergunta {
  empresaId: string; usuarioId: string; tecnicoId: string;
  /** O mesmo filtro das rotas da OS no app (lib/tecnico/escopo › filtroEscopo) */ escopo: Prisma.AtividadeOsWhereInput;
  /** Equipamentos › Visualizar e o módulo ligado: sem isto, nem o histórico nem o manual */ equipamentos: boolean;
  agora: Date;
  /** A OS aberta no app quando ele perguntou (já conferida no escopo) */ atividadeId?: string | null;
}

/** O que cada ferramenta devolve para a tela (o modelo lê o resto) */
interface Resultado { resumo?: string; linhas?: LinhaCampo[]; trechos?: TrechoCampo[]; [k: string]: unknown }

const DIA = /^\d{4}-\d{2}-\d{2}$/;
const dia = z.string().regex(DIA, "Data no formato AAAA-MM-DD");
const TEXTO = (d: string) => ({ type: "string", description: d });
const objeto = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });
const texto = (s: string | null | undefined, max = 400) => t(s ? semContatoNemValor(s) : s, max);
const medicao = (m: { texto: string; valor: number; unidade: string | null }) => `${texto(m.texto, 60)}: ${String(m.valor).replace(".", ",")}${m.unidade ? ` ${m.unidade}` : ""}`;
/** "Split, Sala 2"; o lugar que já está no nome ("Split sala 2") não se repete */
const comLugar = (nome: string, onde: string | null) => (onde && !normalizarFala(nome).includes(normalizarFala(onde)) ? `${nome}, ${onde}` : nome);
const diasEntre = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** As listas do app, lidas agora: a mesma regra que responde no celular conta e soma no servidor */
async function listas(q: QuemPergunta, config: Awaited<ReturnType<typeof carregarConfigApp>>, de: string, ate: string) {
  const hoje = chaveDiaBR(q.agora);
  const desde = Math.max(-AGENDA_DIAS_ANTES, Math.min(0, diasEntre(hoje, de)));
  const dias = Math.min(AGENDA_HORIZONTE, Math.max(1, diasEntre(hoje, ate) + 1)) - desde;
  const [d, dosDias] = await Promise.all([meuDia(q.empresaId, q.tecnicoId, q.agora), agenda(q.empresaId, q.tecnicoId, dias, q.agora, desde)]);
  const todas = [...d.atividades, ...d.anteriores, ...dosDias.flatMap((g) => g.atividades)];
  const material = new Map((await comMateriaisPrevistos(q.empresaId, todas, config.oQueLevar)).map((c) => [c.atividadeId, c.materiais]));
  const ver = (c: (typeof todas)[number]): VisitaGuardada => {
    const v = aplicarPrivacidade(c, config);
    return {
      atividadeId: v.atividadeId, osId: v.osId, osNumero: v.osNumero, titulo: texto(v.titulo, 120)!, tipoOs: v.tipoOs, status: v.status, hora: v.hora, dia: v.dia,
      cliente: v.cliente, unidade: v.unidade, endereco: v.endereco, materiais: material.get(v.atividadeId),
    };
  };
  const g = juntarListas({
    hoje, oQueLevar: config.oQueLevar,
    meuDia: { dia: hoje, atividades: d.atividades.map(ver), anteriores: d.anteriores.map(ver), em: null },
    agenda: { ate: ate > hoje ? ate : hoje, dias: dosDias.map((x) => ({ dia: x.dia, atividades: x.atividades.map(ver) })), anteriores: [], em: null },
  })!;
  // Dias de antes de hoje (até 7): vêm da Agenda, como em "Dias anteriores"
  const passadas = dosDias.filter((x) => x.dia < hoje).flatMap((x) => x.atividades.map(ver)).filter((v) => !g.visitas.some((o) => o.atividadeId === v.atividadeId));
  return { hoje, visitas: [...g.visitas, ...passadas] };
}

/** O período pedido, dentro do que a Agenda do app abre */
function periodo(i: { de?: string; ate?: string }, agora: Date): { de: string; ate: string } | { erro: string } {
  const hoje = chaveDiaBR(agora);
  const de = i.de ?? i.ate ?? hoje, ate = i.ate ?? i.de ?? hoje;
  if (ate < de) return { erro: "Período invertido." };
  if (diasEntre(hoje, de) < -AGENDA_DIAS_ANTES || diasEntre(hoje, ate) >= AGENDA_HORIZONTE || diasEntre(de, ate) > 31) {
    return { erro: `O app mostra de ${AGENDA_DIAS_ANTES} dias antes até ${AGENDA_HORIZONTE / 7} semanas à frente, 31 dias por vez.` };
  }
  return { de, ate };
}

export async function kitDeCampo(q: QuemPergunta, pergunta: string): Promise<KitIA & { contexto: string }> {
  const config = await carregarConfigApp(q.empresaId);

  /** A OS dele pelo número, ou a que está aberta no app */
  async function atividadeDaOs(os?: string) {
    if (!os) return q.atividadeId ? { id: q.atividadeId } : null;
    const achadas = await prisma.atividadeOs.findMany({
      where: { AND: [{ empresaId: q.empresaId, ...ATIVA_NO_APP }, q.escopo, { ordemServico: { ...filtroNumero(os, q.empresaId), status: { not: "CANCELADA" } } }] },
      select: { id: true, status: true, dataAgendada: true }, orderBy: { dataAgendada: "desc" },
    });
    // a em andamento; senão, a próxima por fazer; senão, a última
    const abertas = achadas.filter((a) => a.status === "AGENDADA").reverse();
    return achadas.find((a) => a.status === "EM_ANDAMENTO") ?? abertas[0] ?? achadas[0] ?? null;
  }
  const SEM_OS = (os?: string) => ({ resumo: os ? `Nenhuma ${/^\d+$/.test(os) ? `OS-${os}` : os} entre as atividades deste técnico.` : "Diga o número da OS." });

  /** Os equipamentos das OS dele: os vinculados à atividade e os da unidade atendida (os que o app abre) */
  async function acharEquipamento(termo: string | undefined, os?: string) {
    const daOs = os || (!termo && q.atividadeId) ? await atividadeDaOs(os) : null;
    if (os && !daOs) return [];
    const dele: Prisma.AtividadeOsWhereInput = { AND: [{ empresaId: q.empresaId, ...ATIVA_NO_APP }, q.escopo, ...(daOs ? [{ id: daOs.id }] : [])] };
    const lista = await prisma.equipamento.findMany({
      where: {
        empresaId: q.empresaId, ativo: true,
        OR: [{ atividades: { some: { atividade: dele } } }, { unidade: { ordensServico: { some: { empresaId: q.empresaId, atividades: { some: dele } } } } }],
      },
      select: {
        id: true, nome: true, marca: true, modelo: true, setor: true, localizacao: true, patrimonio: true, numeroSerie: true, tipoEquipamento: { select: { nome: true } },
        unidade: { select: { nome: true, cliente: { select: { nome: true, nomeFantasia: true } } } },
        atividades: { where: { atividade: dele }, select: { atividadeId: true }, orderBy: { atividade: { dataAgendada: "desc" } }, take: 1 },
      },
      orderBy: [{ localizacao: "asc" }, { nome: "asc" }],
    });
    const ditos = termo ? normalizarFala(termo) : "";
    const lugar = (e: (typeof lista)[number]) => [e.unidade?.cliente?.nomeFantasia || e.unidade?.cliente?.nome, e.unidade?.nome].filter(Boolean).join(", ");
    let achados = !ditos ? lista : lista.filter((e) => falaNoNome(ditos, [e.nome, e.marca, e.modelo, e.tipoEquipamento?.nome, e.setor, e.localizacao, e.patrimonio, e.numeroSerie, config.exibirDadosCliente ? lugar(e) : null].filter(Boolean).join(" ")));
    // Nome repetido com uma OS aberta no app: vale o que está nela
    if (achados.length > 1 && !os && q.atividadeId) {
      const daAberta = new Set((await prisma.atividadeEquipamento.findMany({ where: { atividadeId: q.atividadeId, atividade: { empresaId: q.empresaId } }, select: { equipamentoId: true } })).map((x) => x.equipamentoId));
      if (achados.some((e) => daAberta.has(e.id))) achados = achados.filter((e) => daAberta.has(e.id));
    }
    return achados.map((e) => ({
      id: e.id,
      nome: comLugar(e.nome?.trim() || [e.tipoEquipamento?.nome, e.marca].filter(Boolean).join(" ") || "Equipamento", e.localizacao || e.setor),
      onde: config.exibirDadosCliente ? lugar(e) : "", atividadeId: e.atividades[0]?.atividadeId ?? null,
    }));
  }
  type Achado = Awaited<ReturnType<typeof acharEquipamento>>[number];
  const linhaDoEquipamento = (e: Achado): LinhaCampo => ({ rotulo: e.nome, ...(e.onde && { detalhe: e.onde }), ...(e.atividadeId && { href: hrefDaVisita(e.atividadeId) }) });
  /** Um só: segue. Nenhum ou vários: o que dizer (a pessoa escolhe, a IA não) */
  function escolher(achados: Achado[], termo?: string): { um: Achado } | { resposta: Resultado } {
    if (achados.length === 1) return { um: achados[0] };
    if (!achados.length) return { resposta: { resumo: `Nenhum equipamento${termo ? ` "${t(termo, 60)}"` : ""} nas OS deste técnico.` } };
    return { resposta: { resumo: `${achados.length} equipamentos com esse nome.`, escolher: achados.slice(0, 8).map((e) => [e.nome, e.onde].filter(Boolean).join(" · ")), linhas: achados.slice(0, 8).map(linhaDoEquipamento) } };
  }

  async function doManual(e: Achado, pergunta: string): Promise<Resultado> {
    const r = await perguntarAoManual(q.empresaId, e.id, pergunta);
    if (!r) return { resumo: "Equipamento não encontrado." };
    const trechos: TrechoCampo[] = [
      ...r.codigos.map((c) => ({ texto: [`${c.codigo}: ${c.descricao}`, c.causa && `Causa: ${c.causa}`, c.solucao && `O que fazer: ${c.solucao}`].filter(Boolean).join("\n"), fonte: rotuloDaFonte(c.fonte), href: c.fonte.href })),
      ...r.trechos.map((x) => ({ texto: x.texto, fonte: rotuloDaFonte(x.fonte), href: x.fonte.href })),
    ].slice(0, 3);
    return { equipamento: e.nome, resumo: r.mensagem ?? MSG_DO_MANUAL, trechos };
  }

  const PERIODO = { de: TEXTO("Primeiro dia, AAAA-MM-DD. Sem ele: hoje."), ate: TEXTO("Último dia, AAAA-MM-DD. Sem ele: o mesmo dia.") };
  const EQUIP = { equipamento: TEXTO("Como a pessoa falou: nome, sala, marca, série ou patrimônio."), os: TEXTO("Número da OS, se a pessoa citou.") };
  const entradaEquip = z.object({ equipamento: textoCurto(120).optional(), os: textoCurto(20).optional() }).strict();

  const definir = <S extends z.ZodTypeAny>(f: Omit<Ferramenta<S>, "exige" | "executar"> & { executar: (i: z.infer<S>) => Promise<Resultado> }): Ferramenta =>
    ({ ...f, exige: [["ordens", "visualizar"]], executar: (i: unknown) => f.executar(i as z.infer<S>) }) as unknown as Ferramenta;

  const ferramentas: Ferramenta[] = [
    definir({
      nome: "minhas_visitas", descricao: "As visitas deste técnico num período (padrão: hoje): horário, cliente, OS e situação. Responde quantas, quais, a próxima e quando.",
      entrada: z.object({ de: dia.optional(), ate: dia.optional(), so_por_fazer: z.boolean().optional() }).strict(),
      schema: objeto({ ...PERIODO, so_por_fazer: { type: "boolean", description: "true: só as que faltam fazer." } }),
      executar: async (i) => {
        const p = periodo(i, q.agora);
        if ("erro" in p) return { resumo: p.erro };
        const l = await listas(q, config, p.de, p.ate);
        const r = visitasDoPeriodo(l.visitas, p, l.hoje, i.so_por_fazer);
        return { resumo: r.resposta, linhas: r.linhas };
      },
    }),
    definir({
      nome: "ler_os", descricao: "Uma OS deste técnico: o que fazer, local, endereço, situação e equipamentos. Sem número: a OS aberta no app.",
      entrada: z.object({ os: textoCurto(20).optional() }).strict(), schema: objeto({ os: EQUIP.os }),
      executar: async (i) => {
        const a = await atividadeDaOs(i.os);
        const c = a && await cartaoDaAtividade(q.empresaId, a.id, q.escopo);
        if (!c) return SEM_OS(i.os);
        const v = aplicarPrivacidade(c, config);
        const equipamentos = await prisma.atividadeEquipamento.findMany({
          where: { atividadeId: c.atividadeId, atividade: { empresaId: q.empresaId } },
          select: { feito: true, equipamento: { select: { nome: true, marca: true, localizacao: true, setor: true } } },
        });
        return {
          os: v.osNumero, tipo: v.tipoOs?.nome ?? null, situacao: v.status, dia: v.dia, hora: v.hora, cliente: v.cliente || null, unidade: v.unidade, endereco: v.endereco || null,
          o_que_fazer: texto(v.descricao, 800), orientacao: texto(v.orientacao, 500), prioridade: v.prioridade, aguardando_pedido: !!v.aguardandoPedido,
          equipamentos_total: equipamentos.length, equipamentos_feitos: equipamentos.filter((e) => e.feito).length,
          equipamentos: equipamentos.slice(0, 30).map((e) => [e.equipamento.nome || e.equipamento.marca, e.equipamento.localizacao || e.equipamento.setor, e.feito ? "feito" : "por fazer"].filter(Boolean).join(", ")),
          linhas: [{ rotulo: [v.osNumero, v.tipoOs?.nome ?? texto(v.titulo, 80)].filter(Boolean).join(" · "), ...([v.cliente, v.unidade].some(Boolean) && { detalhe: [v.cliente, v.unidade].filter(Boolean).join(", ") }), href: hrefDaVisita(c.atividadeId) },
            ...(v.descricao.trim() ? [{ rotulo: "O que fazer", detalhe: texto(v.descricao, 300)! }] : [])],
        };
      },
    }),
    ...(config.oQueLevar ? [definir({
      nome: "o_que_levar", descricao: "Os materiais e as peças previstos para as visitas de um período (padrão: hoje) ou de uma OS.",
      entrada: z.object({ de: dia.optional(), ate: dia.optional(), os: textoCurto(20).optional() }).strict(), schema: objeto({ ...PERIODO, os: EQUIP.os }),
      executar: async (i) => {
        if (i.os) {
          const a = await atividadeDaOs(i.os);
          const c = a && await cartaoDaAtividade(q.empresaId, a.id, q.escopo);
          if (!c) return SEM_OS(i.os);
          const [m] = await comMateriaisPrevistos(q.empresaId, [c], true);
          const r = levar([m], c.osNumero);
          return { resumo: r.resposta, linhas: r.linhas };
        }
        const p = periodo(i, q.agora);
        if ("erro" in p) return { resumo: p.erro };
        const l = await listas(q, config, p.de, p.ate);
        const r = materiaisDoPeriodo(l.visitas, p, l.hoje);
        return { resumo: r.resposta, linhas: r.linhas };
      },
    })] : []),
    ...(q.equipamentos ? [definir({
      nome: "historico_equipamento", descricao: "Os últimos atendimentos de um equipamento das OS deste técnico: data, serviço, medições, atenção e observação. Responde quando foi a última limpeza ou o que foi trocado.",
      entrada: entradaEquip, schema: objeto(EQUIP),
      executar: async (i) => {
        const e = escolher(await acharEquipamento(i.equipamento, i.os), i.equipamento);
        if ("resposta" in e) return e.resposta;
        const eventos = paraFicha(await carregarHistoricoEquipamento(q.empresaId, e.um.id), MAX_EVENTOS, q.agora);
        return {
          equipamento: e.um.nome, resumo: eventos.length ? undefined : "Nenhum atendimento registrado neste equipamento.",
          atendimentos: eventos.map((x) => ({
            dia: chaveDiaBR(x.data).split("-").reverse().join("/"), servico: x.tipoServico ?? texto(x.titulo, 100), situacao: x.status, os: x.osNumero, tecnico: x.tecnico,
            atencao: x.checklist?.itensAtencao.slice(0, 5).map((s) => texto(s, 100)), medicoes: x.medicoes.slice(0, 12).map(medicao),
            observacao: texto(x.observacao, 300), resumo: texto(x.resumo, 300), adicionais: x.adicionais.slice(0, 5).map((s) => texto(s, 120)),
          })),
          linhas: [linhaDoEquipamento(e.um), ...eventos.slice(0, 4).map((x) => ({
            rotulo: [chaveDiaBR(x.data).split("-").reverse().join("/"), x.tipoServico ?? texto(x.titulo, 80)].filter(Boolean).join(" · "),
            detalhe: texto([x.osNumero, ...x.medicoes.slice(0, 4).map(medicao), x.observacao ?? x.resumo].filter(Boolean).join(" · "), 200)!,
          }))],
        };
      },
    }),
    definir({
      nome: "manual_do_equipamento", descricao: "O trecho do manual do fabricante para um equipamento das OS deste técnico: código de erro e procedimento. O trecho aparece na tela como está no manual.",
      entrada: z.object({ equipamento: textoCurto(120).optional(), os: textoCurto(20).optional(), pergunta: textoCurto(300) }).strict(),
      schema: objeto({ ...EQUIP, pergunta: TEXTO("O código de erro ou o assunto, como a pessoa falou.") }, ["pergunta"]),
      executar: async (i) => {
        const e = escolher(await acharEquipamento(i.equipamento, i.os), i.equipamento);
        return "resposta" in e ? e.resposta : doManual(e.um, i.pergunta);
      },
    })] : []),
  ];
  const norm = normalizarFala(pergunta);
  const citado = periodoDaFala(norm, q.agora), numero = numeroOsDaFala(norm);
  const porNome = new Map(ferramentas.map((f) => [f.nome, f]));
  const aberta = q.atividadeId ? await cartaoDaAtividade(q.empresaId, q.atividadeId, q.escopo) : null;

  return {
    instrucoes: INSTRUCOES_CAMPO, ferramentas, esforco: "low",
    contexto: aberta ? `[OS aberta no app: ${aberta.osNumero}]\n` : "",
    // Só a regra da fala: o período e o número. Nenhum nome de cliente ou de colaborador sai do cadastro
    pistas: () => ({ clientes: [], tecnicos: [], ...(citado && { periodo: citado }), ...(numero && { os: numero }) }),
    executar: async (nome, entrada) => {
      const f = porNome.get(nome);
      if (!f) return { ok: false, erro: `Ferramenta "${nome}" não existe.` };
      const lida = f.entrada.safeParse(Object.fromEntries(Object.entries((entrada ?? {}) as object).filter(([, v]) => v !== null && v !== "")));
      if (!lida.success) return { ok: false, erro: `Parâmetros inválidos: ${lida.error.issues.map((x) => x.message).join("; ")}` };
      try {
        return { ok: true, dados: await f.executar(lida.data, {} as ContextoIA) };
      } catch (e) {
        console.error(`[frivo-ia] app: ${nome} falhou:`, e instanceof Error ? e.message : e);
        return { ok: false, erro: "Consulta fora do ar no momento." };
      }
    },
  };
}

/** A resposta para a tela do app: as linhas e os trechos saem das ferramentas; o texto do modelo só quando pode */
export function montarResposta(pergunta: string, r: Pick<RespostaIA, "resposta" | "avisos" | "falha"> & { dados?: unknown[] }): RespostaCampo {
  const dados = (r.dados ?? []) as Resultado[];
  const linhas: LinhaCampo[] = [];
  for (const l of dados.flatMap((d) => d.linhas ?? [])) if (linhas.length < MAX_LINHAS && !linhas.some((o) => o.rotulo === l.rotulo && o.href === l.href)) linhas.push(l);
  const trechos = dados.flatMap((d) => d.trechos ?? []).slice(0, 3);
  const pode = textoDoModeloPode(pergunta, r.resposta, dados);
  const resposta = trechos.length ? MSG_DO_MANUAL : pode ? semContatoNemValor(r.resposta) : linhas.length ? MSG_SO_REGISTROS : MSG_SO_MANUAL;
  // O aviso do número sem registro é do texto do modelo: sem ele na tela, não há o que avisar
  const avisos = (r.avisos ?? []).filter((a) => a !== AVISO_SEM_FONTE || resposta === r.resposta);
  if (trechos.length && assuntoPerigoso(pergunta)) avisos.push(MSG.perigoso);
  return { resposta, linhas, ...(trechos.length && { trechos }), ...(avisos.length && { avisos }) };
}

/** A pergunta do técnico, do começo ao fim */
export async function perguntarNoCampo(o: { pergunta: string; quem: QuemPergunta; ctx: ContextoIA; historico?: TurnoHistorico[]; cliente?: ClienteIA; prazoMs?: number }) {
  const kit = await kitDeCampo(o.quem, o.pergunta);
  const resultado = await responderPergunta({
    pergunta: `${kit.contexto}${o.pergunta}`, historico: o.historico, ctx: { ...o.ctx, agora: o.quem.agora }, cliente: o.cliente, prazoMs: o.prazoMs, kit,
  });
  return { resultado, campo: montarResposta(o.pergunta, resultado) };
}
