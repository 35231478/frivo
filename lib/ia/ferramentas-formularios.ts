/**
 * Frivo IA lê os formulários (só leitura): duas ferramentas sobre os checklists e os formulários de cada equipamento,
 * com a mesma regra da aba Formulários da OS (lib/ia/formularios-server).
 *  - formularios_alertas: os equipamentos que ficaram com Atenção ou com medição fora da faixa num período, por
 *    cliente, equipamento ou medida ("pressão fora da faixa no hospital", "o que ficou com Atenção este mês");
 *  - formularios_repeticoes: o que se repete num equipamento (o mesmo item marcado em duas ou mais visitas).
 * Cada linha da lista abre a OS na aba Formulários. Exigem ordens.visualizar (a permissão da aba).
 */
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { inicioDiaBR, inicioHojeBR } from "@/lib/fuso";
import { acharClientesIA } from "@/lib/ia/nomes-server";
import { comEscopo } from "@/lib/escopo/proprios";
import { clientesVisiveis, escopoOs, filtroNumero, lista, t, textoCurto, type ContextoIA, type Ferramenta, type ItemListaIA } from "@/lib/ia/base";
import { acharEquipamentosIA, alertasDosFormularios, repeticoes, type AlertaFormulario, type TipoAlerta } from "@/lib/ia/formularios-server";

const MAX_ITENS = 10;
const DIA = /^\d{4}-\d{2}-\d{2}$/;
/** Sem período na pergunta: os últimos 90 dias (alertas) e os últimos 12 meses (o que se repete) */
const DIAS_PADRAO_ALERTAS = 90;
const DIAS_PADRAO_REPETICOES = 365;

const hrefOs = (osId: string) => `/ordens/${osId}?aba=formularios`;
/** O começo do dia AAAA-MM-DD em Brasília (inicioDiaBR conta o mês a partir de 0) */
const dia = (k: string) => { const [a, m, d] = k.split("-").map(Number); return inicioDiaBR(a, m - 1, d); };
const umDia = 86_400_000;

/** O período pedido (dias de Brasília, inclusive) em instantes, e o texto dele */
function periodo(ctx: ContextoIA, de: string | undefined, ate: string | undefined, diasPadrao: number) {
  const agora = ctx.agora ?? new Date();
  const fim = ate ? new Date(dia(ate).getTime() + umDia) : inicioHojeBR(agora, 1);
  const inicio = de ? dia(de) : new Date(fim.getTime() - diasPadrao * umDia);
  return { de: inicio, ate: fim, texto: `${dataDe(inicio)} a ${dataDe(new Date(fim.getTime() - 1))}`, padrao: !de && !ate };
}
/** dd/mm/aaaa do dia de Brasília do instante */
const dataDe = (d: Date) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" }).format(d);

/** "95 psi (faixa 115 a 140 psi)" ou "Atenção" */
const textoResposta = (a: AlertaFormulario) => (a.faixa ? `${a.resposta} (faixa ${a.faixa})` : a.resposta);

/** Uma linha da lista por equipamento em cada OS (o cartão da aba Formulários), com os itens marcados */
function porCartao(alertas: readonly AlertaFormulario[]): ItemListaIA[] {
  const cartoes = new Map<string, AlertaFormulario[]>();
  for (const a of alertas) {
    const k = `${a.atividadeId}|${a.equipamentoId}`;
    cartoes.set(k, [...(cartoes.get(k) ?? []), a]);
  }
  return [...cartoes.values()].map((g) => ({
    rotulo: `${g[0].osNumero} · ${t(g[0].equipamento, 80)}`,
    detalhe: [g[0].cliente, dataDe(g[0].em), g.slice(0, 3).map((a) => `${t(a.item, 60)}: ${textoResposta(a)}`).join("; ") + (g.length > 3 ? `; e mais ${g.length - 3}` : "")]
      .filter(Boolean).join(" · "),
    href: hrefOs(g[0].osId),
  }));
}

/** Os detalhes que o modelo lê (cortados): uma linha por item marcado */
const detalhes = (alertas: readonly AlertaFormulario[], max = 15) => alertas.slice(0, max).map((a) => ({
  os: a.osNumero, equipamento: t(a.equipamento, 100), cliente: a.cliente, formulario: a.formulario, item: t(a.item, 120),
  resposta: textoResposta(a), observacao: t(a.observacao, 200), data: dataDe(a.em),
}));

/** O cliente citado: um só (ou nenhum achado); com parecidos, a IA pergunta qual */
async function clienteDaPergunta(nome: string | undefined, ctx: ContextoIA) {
  if (!nome) return { ids: undefined as string[] | undefined };
  const achados = await acharClientesIA(nome, ctx.empresaId, { visiveis: clientesVisiveis(ctx), memoria: ctx.memoria });
  if (!achados.length) return { erro: { encontrados: 0, mensagem: `Nenhum cliente com "${t(nome, 80)}" nesta empresa.` } };
  return { ids: achados.map((c) => c.id), nomes: achados.map((c) => c.nomeFantasia || c.nome) };
}

const TIPOS = ["atencao", "fora_da_faixa", "todos"] as const;
const TITULO: Record<(typeof TIPOS)[number], string> = {
  atencao: "Equipamentos com Atenção", fora_da_faixa: "Medições fora da faixa", todos: "Equipamentos com alerta nos formulários",
};

export const FERRAMENTAS_FORMULARIOS: Ferramenta[] = [
  {
    nome: "formularios_alertas",
    descricao: "Checklists e formulários dos equipamentos: o que ficou com Atenção ou com medição fora da faixa num período (datas AAAA-MM-DD, fuso de Brasília; sem período, os últimos 90 dias), por cliente, equipamento ou medida (ex.: \"pressão\", \"corrente\", \"filtro\"). A mesma regra da aba Formulários da OS; cada linha abre a OS.",
    entrada: z.object({
      tipo: z.enum(TIPOS).optional(),
      de: z.string().regex(DIA).optional(),
      ate: z.string().regex(DIA).optional(),
      cliente: textoCurto(80).optional(),
      equipamento: textoCurto(80).optional(),
      medida: textoCurto(60).optional(),
    }).strict(),
    schema: {
      type: "object",
      properties: {
        tipo: { type: "string", enum: [...TIPOS], description: "atencao (item marcado Atenção), fora_da_faixa (medição fora da faixa esperada) ou todos (padrão)" },
        de: { type: "string", description: "Respondido a partir de (AAAA-MM-DD)" },
        ate: { type: "string", description: "Respondido até (AAAA-MM-DD, inclusive)" },
        cliente: { type: "string", description: "Nome do cliente" },
        equipamento: { type: "string", description: "Nº de série, nome, modelo ou local do equipamento" },
        medida: { type: "string", description: "Parte do nome da medição ou do item: pressão, temperatura, corrente, filtro..." },
      },
      additionalProperties: false,
    },
    exige: [["ordens", "visualizar"]],
    executar: async (i, ctx) => {
      const p = periodo(ctx, i.de, i.ate, DIAS_PADRAO_ALERTAS);
      const cli = await clienteDaPergunta(i.cliente, ctx);
      if (cli.erro) return cli.erro;
      let equipamentoIds: string[] | undefined;
      if (i.equipamento) {
        const eqs = await acharEquipamentosIA(i.equipamento, ctx.empresaId);
        if (!eqs.length) return { encontrados: 0, mensagem: `Nenhum equipamento com "${t(i.equipamento, 80)}" nesta empresa.` };
        equipamentoIds = eqs.map((e) => e.id);
      }
      const tipo: TipoAlerta | undefined = i.tipo && i.tipo !== "todos" ? i.tipo : undefined;
      const alertas = await alertasDosFormularios(ctx, { de: p.de, ate: p.ate, clienteIds: cli.ids, equipamentoIds, tipo, medida: i.medida });
      const itens = porCartao(alertas);
      const equipamentos = new Set(alertas.map((a) => a.equipamentoId)).size;
      const oss = new Set(alertas.map((a) => a.osId));
      const titulo = `${TITULO[(i.tipo ?? "todos") as (typeof TIPOS)[number]]}${i.medida && tipo !== "atencao" ? ` (${t(i.medida, 40)})` : ""}`;
      return {
        ...lista(titulo, oss.size === 1 ? hrefOs([...oss][0]) : "/ordens", itens.length, itens, MAX_ITENS, undefined, ["atendimento", "atendimentos"]),
        periodo: p.texto,
        ...(p.padrao ? { observacao: "Sem período na pergunta: considerados os últimos 90 dias." } : {}),
        equipamentos,
        itensMarcados: alertas.length,
        ...(cli.nomes ? { clientes: cli.nomes.slice(0, 3) } : {}),
        detalhes: detalhes(alertas),
        ...(alertas.length ? {} : { mensagem: `Nenhum item com alerta nos formulários de ${p.texto}.` }),
      };
    },
  },
  {
    nome: "formularios_repeticoes",
    descricao: "O que se repete num equipamento: o mesmo item do checklist ou do formulário marcado com Atenção ou fora da faixa em duas ou mais visitas. Pelo equipamento (nº de série, nome, local), pelo número da OS (os equipamentos dela) ou pelo cliente (todos os equipamentos dele). Sem período, os últimos 12 meses.",
    entrada: z.object({
      equipamento: textoCurto(80).optional(),
      os: textoCurto(30).optional(),
      cliente: textoCurto(80).optional(),
      de: z.string().regex(DIA).optional(),
      ate: z.string().regex(DIA).optional(),
    }).strict(),
    schema: {
      type: "object",
      properties: {
        equipamento: { type: "string", description: "Nº de série, nome, modelo ou local do equipamento" },
        os: { type: "string", description: "Número da OS: usa os equipamentos dela" },
        cliente: { type: "string", description: "Nome do cliente: todos os equipamentos dele" },
        de: { type: "string", description: "A partir de (AAAA-MM-DD)" },
        ate: { type: "string", description: "Até (AAAA-MM-DD, inclusive)" },
      },
      additionalProperties: false,
    },
    exige: [["ordens", "visualizar"]],
    executar: async (i, ctx) => {
      if (!i.equipamento && !i.os && !i.cliente) return { faltando: "o equipamento, a OS ou o cliente" };
      const p = periodo(ctx, i.de, i.ate, DIAS_PADRAO_REPETICOES);
      let equipamentoIds: string[] | undefined;
      let nomeEquipamento: string | undefined;
      if (i.os) {
        const os = await prisma.ordemServico.findFirst({
          where: comEscopo(filtroNumero(i.os, ctx.empresaId), escopoOs(ctx)), orderBy: { criadoEm: "desc" },
          select: { equipamentoId: true, atividades: { select: { equipamentos: { select: { equipamentoId: true } } } } },
        });
        if (!os) return { encontrada: false, mensagem: `Nenhuma OS com o número "${t(i.os, 30)}" nesta empresa.` };
        equipamentoIds = [...new Set([os.equipamentoId, ...os.atividades.flatMap((a) => a.equipamentos.map((e) => e.equipamentoId))].filter((x): x is string => !!x))];
      } else if (i.equipamento) {
        const eqs = await acharEquipamentosIA(i.equipamento, ctx.empresaId);
        if (!eqs.length) return { encontrados: 0, mensagem: `Nenhum equipamento com "${t(i.equipamento, 80)}" nesta empresa.` };
        const nome = (e: (typeof eqs)[number]) => [e.nome || [e.marca, e.modelo].filter(Boolean).join(" "), e.numeroSerie && `série ${e.numeroSerie}`, e.unidade?.cliente?.nomeFantasia || e.unidade?.cliente?.nome].filter(Boolean).join(" · ");
        if (eqs.length > 1) return { escolher: "equipamento", opcoes: eqs.map(nome) };
        equipamentoIds = [eqs[0].id];
        nomeEquipamento = nome(eqs[0]);
      }
      const cli = await clienteDaPergunta(i.cliente, ctx);
      if (cli.erro) return cli.erro;
      if (equipamentoIds && !equipamentoIds.length) return { encontrados: 0, mensagem: "A OS não tem equipamento ligado." };

      const alertas = await alertasDosFormularios(ctx, { de: p.de, ate: p.ate, clienteIds: cli.ids, equipamentoIds });
      const reps = repeticoes(alertas);
      const vezes = reps.flatMap((r) => r.vezes);
      const itens: ItemListaIA[] = reps.flatMap((r) => r.vezes.map((a) => ({
        rotulo: `${a.osNumero} · ${t(r.item, 60)}`,
        detalhe: [dataDe(a.em), textoResposta(a), t(a.equipamento, 60)].join(" · "),
        href: hrefOs(a.osId),
      })));
      const titulo = `O que se repete${nomeEquipamento ? `: ${t(nomeEquipamento, 60)}` : ""}`;
      const oss = new Set(vezes.map((a) => a.osId));
      return {
        ...lista(titulo, oss.size === 1 ? hrefOs([...oss][0]) : "/ordens", itens.length, itens, MAX_ITENS, undefined, ["vez", "vezes"]),
        periodo: p.texto,
        ...(nomeEquipamento ? { equipamento: nomeEquipamento } : {}),
        itensQueSeRepetem: reps.length,
        repeticoes: reps.slice(0, 10).map((r) => ({
          item: t(r.item, 120), equipamento: t(r.equipamento, 100), vezes: r.vezes.length,
          ocorrencias: r.vezes.slice(0, 6).map((a) => `${a.osNumero} em ${dataDe(a.em)}: ${textoResposta(a)}`),
        })),
        ...(reps.length ? {} : {
          mensagem: alertas.length
            ? `Nada se repete em ${p.texto}: ${alertas.length === 1 ? "1 item marcado, em uma visita" : `${alertas.length} itens marcados, cada um em uma visita só`}.`
            : `Nenhum item com alerta nos formulários de ${p.texto}.`,
        }),
      };
    },
  },
];
