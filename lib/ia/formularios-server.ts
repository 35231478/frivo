/**
 * Frivo IA lê os formulários (só leitura): os itens em Atenção e as medições fora da faixa dos checklists e dos
 * formulários de cada equipamento, com o link da OS. Pedido do Edione (22/12), depois da cópia para o modelo único.
 *
 * A regra é a da aba Formulários da OS (lib/os/formularios-server › formulariosDaOs), para a IA nunca dizer outra
 * coisa que a tela:
 *  - as respostas do checklist vêm de respostasDoChecklist (o modelo novo quando a cópia foi feita; senão, as tabelas
 *    de hoje), e o alerta de cada uma é o de perguntaDoChecklist (Atenção; medição fora da faixa do item);
 *  - as do formulário do equipamento, de respostas_formulario_equipamento (espelhadas no modelo novo), com o alerta de
 *    perguntaDoFormulario ("Atenção");
 *  - só os equipamentos ligados à atividade e as atividades não canceladas, como no cartão da tela;
 *  - o escopo de quem pergunta: a empresa da sessão, "ver só os próprios" em OS e, para o técnico, só as atividades
 *    dele (o mesmo que a aba mostra no modo técnico).
 * Nada aqui grava.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { respostasDoChecklist } from "@/lib/formularios/checklist-novo";
import { modeloNovoAtivo } from "@/lib/formularios/modelo-novo";
import { perguntaDoChecklist, perguntaDoFormulario, TIPO_CHECKLIST } from "@/lib/os/ficha/formularios-field";
import { tipoDoItem } from "@/lib/checklist/tipo";
import { formulariosDaOs } from "@/lib/os/formularios-server";
import { GRANDEZA, grandezaDoItem } from "@/lib/checklist/faixas";
import { atividadesDoTecnico, tecnicoDoUsuario } from "@/lib/tecnico/escopo";
import { ehTecnico, escopoOs, type ContextoIA } from "@/lib/ia/base";
import { normalizarFala, palavrasDaFala } from "@/lib/ia/entender";

/** O que a tela marca: item em Atenção (checklist ou formulário) ou medição fora da faixa */
export type TipoAlerta = "atencao" | "fora_da_faixa";

export interface AlertaFormulario {
  tipo: TipoAlerta;
  osId: string;
  osNumero: string;
  atividadeId: string;
  equipamentoId: string;
  equipamento: string;
  cliente: string | null;
  /** "Checklist do equipamento" ou o nome do formulário (o "Tipo de formulário" da aba) */
  formulario: string;
  /** O texto da pergunta, como a aba mostra */
  item: string;
  /** A resposta por extenso, como a aba mostra ("Atenção", "95 psi") */
  resposta: string;
  /** A faixa esperada do item (medição), "115 a 140 psi" */
  faixa: string | null;
  observacao: string | null;
  em: Date;
}

export interface FiltroAlertas {
  /** Respondido a partir de (instante) */
  de: Date;
  /** Respondido antes de (instante, exclusivo) */
  ate: Date;
  clienteIds?: string[];
  equipamentoIds?: string[];
  tipo?: TipoAlerta;
  /** Parte do nome da medição ou do item ("pressão", "corrente", "filtro") */
  medida?: string;
}

const MAX_ATIVIDADES = 2000;
/** OS com resposta "Atenção" de formulário conferidas na aba (cada uma monta a aba inteira) */
const MAX_OS_FORMULARIO = 40;
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const br = (n: number) => String(n).replace(".", ",");
const CANCELADA = { not: "CANCELADA" as const };

/** O escopo de atividade de quem pergunta: o técnico vê só as dele (sem técnico ligado, nenhuma) */
async function escopoDoTecnico(ctx: ContextoIA): Promise<Prisma.AtividadeOsWhereInput> {
  if (!ehTecnico(ctx)) return {};
  const u = await prisma.usuario.findFirst({ where: { id: ctx.usuarioId, empresaId: ctx.empresaId }, select: { email: true } });
  const t = u ? await tecnicoDoUsuario(ctx.empresaId, u.email) : null;
  return t ? atividadesDoTecnico(t.id) : { id: { in: [] } };
}

/** As atividades com resposta de checklist ou de formulário do equipamento no período (o primeiro corte) */
async function atividadesComResposta(empresaId: string, f: FiltroAlertas): Promise<string[]> {
  const quando = { gte: f.de, lt: f.ate };
  const doEquipamento = f.equipamentoIds ? { equipamentoId: { in: f.equipamentoIds } } : {};
  const [checklist, formulario] = await Promise.all([
    (await modeloNovoAtivo(empresaId))
      ? prisma.formularioPreenchimento.findMany({
        where: {
          empresaId, atividadeId: { not: null }, ...doEquipamento,
          respostas: { some: { origemLegado: { startsWith: "checklist_resposta:" }, respondidoEm: quando } },
        },
        select: { atividadeId: true }, take: MAX_ATIVIDADES,
      })
      : prisma.checklistResposta.findMany({
        where: { empresaId, respondidoEm: quando, ...doEquipamento },
        select: { atividadeId: true }, distinct: ["atividadeId"], take: MAX_ATIVIDADES,
      }),
    f.tipo === "fora_da_faixa" ? [] : prisma.respostaFormularioEquipamento.findMany({
      where: { empresaId, respondidoEm: quando, ...doEquipamento },
      select: { atividadeId: true }, distinct: ["atividadeId"], take: MAX_ATIVIDADES,
    }),
  ]);
  return [...new Set([...checklist, ...formulario].map((x) => x.atividadeId!).filter(Boolean))];
}

/** "Split UTI · LG Dual Inverter 24000 · UTI" */
function nomeDoEquipamento(e: { nome: string | null; marca: string | null; modelo: string | null; setor: string | null; localizacao: string | null }) {
  const titulo = e.nome || [e.marca, e.modelo].filter(Boolean).join(" ") || "Equipamento";
  return [titulo, e.nome ? [e.marca, e.modelo].filter(Boolean).join(" ") : null, e.setor || e.localizacao].filter(Boolean).join(" · ");
}

/** A medida pedida ("pressão", "corrente do compressor") bate com o item: pelo texto, pela grandeza ou pela unidade */
export function itemDaMedida(item: { texto: string; grandeza?: string | null; unidade?: string | null }, medida: string | undefined): boolean {
  if (!medida) return true;
  const g = grandezaDoItem({ texto: item.texto, grandeza: item.grandeza ?? null });
  const unidade = (item.unidade ?? "").toLowerCase();
  const onde = ` ${normalizarFala([item.texto, g ? GRANDEZA[g].nome : "", unidade].join(" "))} `;
  const palavras = palavrasDaFala(normalizarFala(medida)).filter((p) => p.length >= 3);
  if (!palavras.length) return true;
  return palavras.every((p) => {
    // "pressao"/"pressoes", "temperaturas": o começo da palavra basta; "psi" e "bar" são pressão
    const raiz = p.length > 5 ? p.slice(0, Math.max(5, p.length - 2)) : p;
    if (onde.includes(` ${raiz}`)) return true;
    return raiz.startsWith("press") && /\b(psi|bar|kpa|mpa)\b/.test(unidade);
  });
}

/**
 * Os alertas dos formulários no período, no escopo de quem pergunta, na ordem da resposta (mais recente primeiro).
 * Cada um é uma pergunta marcada na aba Formulários da OS.
 */
export async function alertasDosFormularios(ctx: ContextoIA, f: FiltroAlertas): Promise<AlertaFormulario[]> {
  const empresaId = ctx.empresaId;
  const candidatas = await atividadesComResposta(empresaId, f);
  if (!candidatas.length) return [];
  const escopo = escopoOs(ctx);
  const tecnico = await escopoDoTecnico(ctx);
  const atividades = await prisma.atividadeOs.findMany({
    where: {
      id: { in: candidatas }, empresaId, status: CANCELADA,
      AND: [
        tecnico,
        Object.keys(escopo).length ? { ordemServico: escopo } : {},
        f.clienteIds ? { ordemServico: { clienteId: { in: f.clienteIds } } } : {},
      ],
    },
    select: {
      id: true,
      ordemServico: { select: { id: true, numero: true, cliente: { select: { nome: true, nomeFantasia: true } } } },
      equipamentos: {
        select: { equipamento: { select: { id: true, nome: true, marca: true, modelo: true, setor: true, localizacao: true } } },
      },
    },
  });
  if (!atividades.length) return [];
  const porAtividade = new Map(atividades.map((a) => [a.id, a]));
  const ligado = (atividadeId: string, equipamentoId: string) =>
    (!f.equipamentoIds || f.equipamentoIds.includes(equipamentoId))
    && !!porAtividade.get(atividadeId)?.equipamentos.some((v) => v.equipamento.id === equipamentoId);
  const dentro = (d: Date) => d >= f.de && d < f.ate;
  const ids = atividades.map((a) => a.id);

  const [checklist, formulario] = await Promise.all([
    respostasDoChecklist(empresaId, { atividadeId: ids }),
    f.tipo === "fora_da_faixa" ? [] : prisma.respostaFormularioEquipamento.findMany({
      where: { empresaId, atividadeId: { in: ids }, respondidoEm: { gte: f.de, lt: f.ate }, resposta: { contains: "Atenção" } },
      select: {
        atividadeId: true, equipamentoId: true, resposta: true, arquivoUrl: true, respondidoEm: true,
        campo: { select: { id: true, label: true, tipo: true, opcoes: true } }, formulario: { select: { nome: true } },
      },
    }),
  ]);
  // O formulário do equipamento só aparece no cartão quando o vínculo do tipo vale para a atividade: a própria aba
  // decide (formulariosDaOs), só nas OS que têm resposta "Atenção" de formulário no período (poucas)
  const naTela = new Set<string>();
  const osDosFormularios = [...new Set(formulario.map((r) => porAtividade.get(r.atividadeId)?.ordemServico.id).filter((x): x is string => !!x))].slice(0, MAX_OS_FORMULARIO);
  for (const osId of osDosFormularios) {
    for (const c of await formulariosDaOs(empresaId, osId, tecnico)) {
      if (c.origem !== "formulario_equipamento" || !c.equipamentoId) continue;
      for (const p of c.perguntas) if (p.alerta) naTela.add(`${c.atividade.id}|${c.equipamentoId}|${p.id}`);
    }
  }

  const alertas: AlertaFormulario[] = [];
  const base = (atividadeId: string, equipamentoId: string) => {
    const a = porAtividade.get(atividadeId)!;
    const eq = a.equipamentos.find((v) => v.equipamento.id === equipamentoId)!.equipamento;
    const c = a.ordemServico.cliente;
    return {
      osId: a.ordemServico.id, osNumero: a.ordemServico.numero, atividadeId, equipamentoId,
      equipamento: nomeDoEquipamento(eq), cliente: c ? c.nomeFantasia || c.nome : null,
    };
  };

  for (const r of checklist) {
    if (!dentro(r.respondidoEm) || !ligado(r.atividadeId, r.equipamentoId)) continue;
    const tipoItem = tipoDoItem(r.item);
    const texto = r.item.ativo ? r.item.texto : r.textoItem;
    const valorMin = num(r.item.valorMin), valorMax = num(r.item.valorMax);
    const p = perguntaDoChecklist(
      { id: r.itemId, texto, tipoResposta: tipoItem, unidade: r.item.unidade, valorMin, valorMax },
      { status: r.status, observacao: r.observacao, valor: num(r.valor), unidade: r.unidade },
      [],
    );
    if (!p.alerta || !p.resposta) continue;
    const tipo: TipoAlerta = tipoItem === "MEDICAO" ? "fora_da_faixa" : "atencao";
    if (f.tipo && f.tipo !== tipo) continue;
    if (!itemDaMedida({ texto, grandeza: r.item.grandeza, unidade: r.unidade || r.item.unidade }, f.medida)) continue;
    const unidade = r.unidade || r.item.unidade || "";
    const faixa = tipo === "fora_da_faixa"
      ? (valorMin != null && valorMax != null ? `${br(valorMin)} a ${br(valorMax)}` : valorMin != null ? `mínimo ${br(valorMin)}` : `máximo ${br(valorMax!)}`) + (unidade ? ` ${unidade}` : "")
      : null;
    alertas.push({ ...base(r.atividadeId, r.equipamentoId), tipo, formulario: TIPO_CHECKLIST, item: texto, resposta: p.resposta, faixa, observacao: p.observacao, em: r.respondidoEm });
  }

  for (const r of formulario) {
    if (!ligado(r.atividadeId, r.equipamentoId) || !naTela.has(`${r.atividadeId}|${r.equipamentoId}|${r.campo.id}`)) continue;
    const p = perguntaDoFormulario(r.campo, { resposta: r.resposta, arquivoUrl: r.arquivoUrl });
    if (!p.alerta || !p.resposta || !itemDaMedida({ texto: r.campo.label }, f.medida)) continue;
    alertas.push({ ...base(r.atividadeId, r.equipamentoId), tipo: "atencao", formulario: r.formulario.nome, item: r.campo.label, resposta: p.resposta, faixa: null, observacao: null, em: r.respondidoEm });
  }

  return alertas.sort((a, b) => b.em.getTime() - a.em.getTime() || a.osNumero.localeCompare(b.osNumero) || a.item.localeCompare(b.item));
}

/** Os equipamentos da empresa pelo nº de série, patrimônio, marca, modelo, nome, local ou cliente (até `take`) */
export async function acharEquipamentosIA(termo: string, empresaId: string, take = 8) {
  const select = {
    id: true, nome: true, marca: true, modelo: true, numeroSerie: true, setor: true, localizacao: true,
    unidade: { select: { nome: true, cliente: { select: { nome: true, nomeFantasia: true } } } },
  } as const;
  const c = { contains: termo.trim(), mode: "insensitive" as const };
  const diretos = await prisma.equipamento.findMany({
    where: { empresaId, OR: [{ numeroSerie: c }, { patrimonio: c }, { nome: c }, { modelo: c }] }, take, orderBy: { atualizadoEm: "desc" }, select,
  });
  if (diretos.length) return diretos;
  // "split da UTI do hospital", "camara fria" sem acento: cada palavra em algum campo
  const palavras = palavrasDaFala(normalizarFala(termo)).filter((p) => p.length >= 2);
  if (!palavras.length) return [];
  const todos = await prisma.equipamento.findMany({ where: { empresaId }, take: 5000, orderBy: { atualizadoEm: "desc" }, select: { ...select, patrimonio: true } });
  return todos.filter((e) => {
    const texto = ` ${normalizarFala([e.numeroSerie, e.patrimonio, e.marca, e.modelo, e.nome, e.setor, e.localizacao, e.unidade?.nome, e.unidade?.cliente?.nome, e.unidade?.cliente?.nomeFantasia].filter(Boolean).join(" "))} `;
    return palavras.every((p) => texto.includes(` ${p}`));
  }).slice(0, take);
}

export interface Repeticao {
  equipamentoId: string;
  equipamento: string;
  item: string;
  tipo: TipoAlerta;
  /** Cada vez que o item ficou marcado (uma por OS e visita), a mais recente primeiro */
  vezes: AlertaFormulario[];
}

/** O que se repete: o mesmo item marcado em duas ou mais visitas (atividades) do mesmo equipamento */
export function repeticoes(alertas: readonly AlertaFormulario[]): Repeticao[] {
  const grupos = new Map<string, AlertaFormulario[]>();
  for (const a of alertas) {
    const k = `${a.equipamentoId}|${a.tipo}|${normalizarFala(a.item)}`;
    grupos.set(k, [...(grupos.get(k) ?? []), a]);
  }
  const out: Repeticao[] = [];
  for (const g of grupos.values()) {
    // uma vez por visita: o mesmo item respondido de novo na mesma atividade não conta duas vezes
    const porVisita = [...new Map(g.map((a) => [a.atividadeId, a])).values()];
    if (porVisita.length < 2) continue;
    out.push({ equipamentoId: g[0].equipamentoId, equipamento: g[0].equipamento, item: g[0].item, tipo: g[0].tipo, vezes: porVisita });
  }
  return out.sort((a, b) => b.vezes.length - a.vezes.length || b.vezes[0].em.getTime() - a.vezes[0].em.getTime());
}
