/**
 * A24/A30 (segunda rodada, item 5): os dados do equipamento alterados em campo, o lado do SERVIDOR (o puro está em
 * lib/equipamento/alteracoes-campo). Sempre restrito à empresa.
 *  - o app corrige pela fila (operação `corrigirEquipamento`): com conferência grava na hora; só sugere guarda a
 *    sugestão; desligado recusa;
 *  - a série lida na etiqueta que preencheu o vazio (lib/execucao/serie-campo) também entra na lista;
 *  - o escritório confere em Equipamentos › Conferir cadastro: Manter, Voltar ao anterior, Aplicar ou Descartar.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { temModulo } from "@/lib/modulos/servidor";
import { MSG_MODULO_DESLIGADO } from "@/lib/modulos/catalogo";
import { resolverTipoEquipamento } from "@/lib/tipo-equipamento";
import { LABELS_TIPO_EQUIPAMENTO } from "@/lib/utils";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { nomeOuFabricante } from "@/lib/equipamento-descricao";
import { fecharAvisoDeEtiqueta } from "@/lib/equipamento/etiqueta-ilegivel-server";
import type { ContextoExecucao } from "@/lib/execucao/contexto";
import type { ResultadoAcao } from "@/lib/execucao/acoes";
import { tiposParaCadastro } from "@/lib/execucao/cadastro-campo";
import { DO_APP } from "@/lib/colaborador/app";
import { conhecimentoParaRetrato } from "@/lib/execucao/tipo-sugestao-server";
import type { CadastroCampo } from "@/lib/tecnico/cadastro-equipamento";
import type { CorrecaoRetrato } from "@/lib/tecnico/offline/tipos";
import { modoCorrecaoEfetivo } from "@/lib/tecnico/permissao-equipamento";
import {
  acoesDaAlteracao, conferirDecisao, gruposMesmoModelo, MSG_CORRECAO_DESLIGADA, MSG_JA_DECIDIDA, mudancasDaCorrecao, rotuloCampo,
  situacaoDaAcao, valorDaDecisao, valorLimpo, LISTA_CAMPOS_CORRIGIVEIS,
  type AcaoAlteracao, type CampoCorrigivel, type CorrecaoEquipamento, type ModoCorrecao, type Mudanca,
} from "@/lib/equipamento/alteracoes-campo";

export const ACAO_CORRECAO_CAMPO = "Cadastro do equipamento corrigido em campo";
export const ACAO_SUGESTAO_CAMPO = "Correção do cadastro sugerida em campo";

const SELECT_CAMPOS = Object.fromEntries(LISTA_CAMPOS_CORRIGIVEIS.map((c) => [c, true])) as Record<CampoCorrigivel, true>;

type Cliente = Prisma.TransactionClient | typeof prisma;

/** O que gravar no cadastro para um campo (o tipo grava o par tipo + tipoEquipamentoId; marca e modelo nunca nulos) */
async function dadosDoCampo(empresaId: string, campo: CampoCorrigivel, valor: string | null, tipoAtual: string | null): Promise<{ ok: true; data: Prisma.EquipamentoUpdateInput } | { ok: false; erro: string }> {
  if (campo === "tipoEquipamentoId") {
    if (!valor) return { ok: true, data: { tipoEquipamento: { disconnect: true } } };
    const t = await resolverTipoEquipamento(empresaId, "", valor, tipoAtual);
    if ("erro" in t) return { ok: false, erro: t.erro };
    return { ok: true, data: { tipo: t.tipo as never, tipoEquipamento: { connect: { id: t.tipoEquipamentoId! } } } };
  }
  if (campo === "marca" || campo === "modelo") return { ok: true, data: { [campo]: valor ?? "" } };
  return { ok: true, data: { [campo]: valor } };
}

/** Sem nome, marca e modelo (a ficha que começou só pelo tipo): o tipo, para a linha nunca dizer só "Equipamento" */
const tituloDoEquipamento = nomeOuFabricante;
const SELECT_TITULO = { nome: true, tipo: true, tipoEquipamento: { select: { nome: true } } } as const;

/**
 * App (fila): o técnico corrige dados do equipamento vinculado à atividade (o contexto já conferiu o vínculo).
 * Devolve as mudanças e se foram gravadas (`aplicada`) ou ficaram como sugestão.
 */
export async function corrigirEquipamentoEmCampo(
  ctx: ContextoExecucao, equipamentoId: string, d: CorrecaoEquipamento,
  /** P-05: tem "Equipamentos › Editar" (ausente = sim). Sem ela, "com conferência" vira "só sugere" */
  permissao: { podeEditarEquipamento?: boolean } = {},
): Promise<ResultadoAcao<{ equipamentoId: string; modo: ModoCorrecao; aplicada: boolean; mudancas: Mudanca[] }>> {
  const { empresaId, usuarioId } = ctx;
  if (!(await temModulo(empresaId, "equipamentos"))) return { ok: false, status: 403, erro: MSG_MODULO_DESLIGADO("equipamentos") };
  const modo = modoCorrecaoEfetivo((await carregarConfigApp(empresaId)).corrigirEquipamento, permissao.podeEditarEquipamento ?? true);
  if (modo === "NAO") return { ok: false, status: 403, erro: MSG_CORRECAO_DESLIGADA };

  const eq = await prisma.equipamento.findFirst({ where: { id: equipamentoId, empresaId }, select: { id: true, ...SELECT_TITULO, ...SELECT_CAMPOS } });
  if (!eq) return { ok: false, status: 404, erro: "Equipamento não encontrado. Atualize a página." };
  const mudancas = mudancasDaCorrecao(eq, d.campos);
  // Nada diferente do cadastro (reenvio, ou o escritório já corrigiu igual): nada a fazer
  if (!mudancas.length) return { ok: true, status: 200, dados: { equipamentoId, modo, aplicada: false, mudancas } };
  const aplicada = modo === "CONFERENCIA";

  // O tipo escolhido precisa ser da empresa e ativo (o mesmo do cadastro no escritório)
  const dados: Prisma.EquipamentoUpdateInput = {};
  for (const m of mudancas) {
    const r = await dadosDoCampo(empresaId, m.campo, m.depois, eq.tipoEquipamentoId);
    if (!r.ok) return { ok: false, status: 400, erro: r.erro };
    Object.assign(dados, r.data);
  }

  const osId = ctx.atividade.ordemServico.id;
  const texto = mudancas.map((m) => `${rotuloCampo(m.campo)}: ${m.antes ?? "vazio"} → ${m.depois ?? "vazio"}`).join("; ");
  await prisma.$transaction(async (tx) => {
    // Sugestão repetida (mesmo campo, mesmo valor, ainda a conferir): não duplica
    const pendentes = aplicada ? [] : await tx.equipamentoAlteracaoCampo.findMany({ where: { equipamentoId, situacao: "PENDENTE", aplicada: false }, select: { campo: true, valorDepois: true } });
    const novas = mudancas.filter((m) => !pendentes.some((p) => p.campo === m.campo && p.valorDepois === m.depois));
    if (aplicada) {
      await tx.equipamento.update({ where: { id: equipamentoId }, data: dados });
      await fecharAvisoDeEtiqueta(empresaId, equipamentoId, usuarioId, tx);
    }
    if (novas.length) {
      await tx.equipamentoAlteracaoCampo.createMany({
        data: novas.map((m) => ({ empresaId, equipamentoId, campo: m.campo, valorAntes: m.antes, valorDepois: m.depois, origem: "CORRECAO", aplicada, situacao: "PENDENTE", porId: usuarioId, ordemServicoId: osId })),
      });
    }
    await tx.osHistorico.create({
      data: { ordemServicoId: osId, usuarioId, acao: aplicada ? ACAO_CORRECAO_CAMPO : ACAO_SUGESTAO_CAMPO, detalhes: `${tituloDoEquipamento(eq)}: ${texto} ${DO_APP}.` },
    });
  });
  return { ok: true, status: 200, dados: { equipamentoId, modo, aplicada, mudancas } };
}

/**
 * Item 11 (a folha "Corrigir o cadastro" na ficha do app): o que o retrato da atividade leva para o técnico corrigir
 * sem sinal — o modo da empresa e, sem o cadastro em campo no retrato, os tipos e o que a empresa sabe deles (o aviso
 * do mesmo modelo, A16). Desligado (NAO) ou sem o módulo Equipamentos: null (o "Corrigir" não aparece).
 */
export async function correcaoParaRetrato(empresaId: string, modo: ModoCorrecao, cadastro: CadastroCampo | null): Promise<CorrecaoRetrato | null> {
  if (modo === "NAO" || !(await temModulo(empresaId, "equipamentos"))) return null;
  if (cadastro) return { modo };
  const [tipos, sugestaoTipo] = await Promise.all([
    tiposParaCadastro(empresaId),
    conhecimentoParaRetrato(empresaId).catch((e) => { console.error("[A24] conhecimento dos tipos", e); return null; }),
  ]);
  return { modo, tipos, sugestaoTipo };
}

/**
 * A série lida na etiqueta que preencheu o cadastro vazio (lib/execucao/serie-campo) entra na lista "Alterados em
 * campo" para o escritório conferir. Com a correção desligada na empresa, fica só no histórico (já conferida).
 */
export async function registrarSerieDeCampo(p: { empresaId: string; equipamentoId: string; numeroSerie: string; porId: string; ordemServicoId: string }, db: Cliente = prisma) {
  await registrarEtiquetaDeCampo({ ...p, campos: [{ campo: "numeroSerie", valor: p.numeroSerie }], origem: "SERIE" }, db);
}

/**
 * A23 + A24/A30: os campos vazios que a leitura da etiqueta preencheu depois do cadastro (lib/execucao/etiqueta-campo)
 * entram na lista do mesmo jeito que a série: a conferir, ou já conferidos com a correção desligada na empresa.
 */
export async function registrarEtiquetaDeCampo(
  p: { empresaId: string; equipamentoId: string; porId: string; ordemServicoId: string; campos: { campo: CampoCorrigivel; valor: string }[]; origem?: "SERIE" | "ETIQUETA" },
  db: Cliente = prisma,
) {
  if (!p.campos.length) return;
  const modo = (await carregarConfigApp(p.empresaId)).corrigirEquipamento;
  await db.equipamentoAlteracaoCampo.createMany({
    data: p.campos.map((c) => ({
      empresaId: p.empresaId, equipamentoId: p.equipamentoId, campo: c.campo, valorAntes: null, valorDepois: c.valor,
      origem: p.origem ?? "ETIQUETA", aplicada: true, situacao: modo === "NAO" ? "MANTIDA" : "PENDENTE", porId: p.porId, ordemServicoId: p.ordemServicoId,
    })),
  });
}

// ── Escritório ─────────────────────────────────────────────────────────────────────────────────────────────────────

export interface AlteracaoNaLista {
  id: string;
  campo: string;
  rotulo: string;
  antes: string | null;
  depois: string | null;
  /** O valor no cadastro agora */
  atual: string | null;
  origem: string;
  aplicada: boolean;
  situacao: string;
  acoes: AcaoAlteracao[];
  criadoEm: string;
  por: string | null;
  decididoPor: string | null;
  decididoEm: string | null;
  os: { id: string; numero: string } | null;
  equipamento: { id: string; titulo: string; cliente: string | null; unidade: string | null; local: string | null };
}

/** Os nomes dos tipos (o valor guardado do campo Tipo é o id) */
async function nomesDosTipos(empresaId: string, ids: (string | null)[]): Promise<Map<string, string>> {
  const unicos = [...new Set(ids.filter((v): v is string => !!v))];
  if (!unicos.length) return new Map();
  const tipos = await prisma.tipoEquipamentoCustom.findMany({ where: { empresaId, id: { in: unicos } }, select: { id: true, nome: true } });
  return new Map(tipos.map((t) => [t.id, t.nome]));
}

/** Equipamentos › Conferir cadastro › Alterados em campo: a conferir (padrão) ou tudo, do mais novo para o mais antigo */
export async function listarAlteracoes(empresaId: string, f: { situacao?: "pendentes" | "todas"; equipamentoId?: string } = {}): Promise<AlteracaoNaLista[]> {
  const linhas = await prisma.equipamentoAlteracaoCampo.findMany({
    where: { empresaId, ...(f.situacao !== "todas" && { situacao: "PENDENTE" }), ...(f.equipamentoId && { equipamentoId: f.equipamentoId }) },
    orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
    select: {
      id: true, campo: true, valorAntes: true, valorDepois: true, origem: true, aplicada: true, situacao: true, criadoEm: true, decididoEm: true,
      por: { select: { nome: true } }, decididoPor: { select: { nome: true } },
      ordemServico: { select: { id: true, numero: true } },
      equipamento: {
        select: {
          id: true, ...SELECT_TITULO, ...SELECT_CAMPOS,
          unidade: { select: { nome: true, cliente: { select: { nome: true, nomeFantasia: true } } } },
        },
      },
    },
  });
  const tipos = await nomesDosTipos(empresaId, linhas.flatMap((l) => (l.campo === "tipoEquipamentoId" ? [l.valorAntes, l.valorDepois, l.equipamento.tipoEquipamentoId] : [])));
  const mostrar = (campo: string, v: string | null) => (campo === "tipoEquipamentoId" && v ? tipos.get(v) ?? v : v);
  return linhas.map((l) => {
    const e = l.equipamento;
    const atual = (e as Record<string, unknown>)[l.campo] as string | null | undefined;
    return {
      id: l.id, campo: l.campo, rotulo: rotuloCampo(l.campo),
      antes: mostrar(l.campo, l.valorAntes), depois: mostrar(l.campo, l.valorDepois), atual: mostrar(l.campo, valorLimpo(atual ?? null)),
      origem: l.origem, aplicada: l.aplicada, situacao: l.situacao, acoes: acoesDaAlteracao(l),
      criadoEm: l.criadoEm.toISOString(), por: l.por?.nome ?? null, decididoPor: l.decididoPor?.nome ?? null, decididoEm: l.decididoEm?.toISOString() ?? null,
      os: l.ordemServico ? { id: l.ordemServico.id, numero: l.ordemServico.numero } : null,
      equipamento: {
        id: e.id, titulo: tituloDoEquipamento(e),
        cliente: nomeExibido(e.unidade.cliente), unidade: e.unidade.nome,
        local: [e.setor, e.localizacao].map(valorLimpo).filter(Boolean).join(" · ") || null,
      },
    };
  });
}

export async function contarAlteracoesPendentes(empresaId: string): Promise<number> {
  return prisma.equipamentoAlteracaoCampo.count({ where: { empresaId, situacao: "PENDENTE" } });
}

/** Nada a conferir (o painel de Pendências sem a contagem) */
export const SEM_CADASTROS_A_CONFERIR = { cadastrosAConferir: 0, cadastroAConferirEquipamentoId: null as string | null };

/**
 * Anotação do Edione (varredura operacional, PR 3): as alterações do técnico como pendência. Para o painel de
 * Pendências, os EQUIPAMENTOS com dado alterado em campo ainda a conferir (um só: o id dele, e o toque abre a
 * conferência só dele).
 */
export async function contarCadastrosAConferir(empresaId: string): Promise<typeof SEM_CADASTROS_A_CONFERIR> {
  const grupos = await prisma.equipamentoAlteracaoCampo.groupBy({
    by: ["equipamentoId"], where: { empresaId, situacao: "PENDENTE", equipamento: { empresaId } }, orderBy: { equipamentoId: "asc" },
  });
  return { cadastrosAConferir: grupos.length, cadastroAConferirEquipamentoId: grupos.length === 1 ? grupos[0].equipamentoId : null };
}

/**
 * Um clique do escritório: Manter (fica como o técnico deixou), Voltar ao anterior (grava o valor de antes), Aplicar
 * (grava a sugestão) ou Descartar (a sugestão sai). Se o cadastro mudou depois (outra pessoa), nada é trocado: 409.
 */
export async function decidirAlteracao(empresaId: string, usuarioId: string, id: string, acao: AcaoAlteracao): Promise<ResultadoAcao<{ id: string; situacao: string }>> {
  const a = await prisma.equipamentoAlteracaoCampo.findFirst({ where: { id, empresaId }, select: { id: true, campo: true, valorAntes: true, valorDepois: true, origem: true, aplicada: true, situacao: true, equipamentoId: true } });
  if (!a) return { ok: false, status: 404, erro: "Alteração não encontrada. Atualize a página." };
  if (!acoesDaAlteracao(a).includes(acao)) return { ok: false, status: 409, erro: MSG_JA_DECIDIDA };
  const campo = a.campo as CampoCorrigivel;
  const valor = valorDaDecisao(acao, a);
  let dados: Prisma.EquipamentoUpdateInput | null = null;
  if (valor !== undefined) {
    if (!LISTA_CAMPOS_CORRIGIVEIS.includes(campo)) return { ok: false, status: 400, erro: "Campo desconhecido." };
    const eq = await prisma.equipamento.findFirst({ where: { id: a.equipamentoId, empresaId }, select: { id: true, ...SELECT_CAMPOS } });
    if (!eq) return { ok: false, status: 404, erro: "Equipamento não encontrado. Atualize a página." };
    const atual = valorLimpo((eq as Record<string, string | null>)[campo]);
    const recusa = conferirDecisao(acao, a, atual);
    if (recusa) return { ok: false, status: 409, erro: recusa };
    const r = await dadosDoCampo(empresaId, campo, valor, eq.tipoEquipamentoId);
    if (!r.ok) return { ok: false, status: 400, erro: r.erro };
    dados = r.data;
  }
  const situacao = situacaoDaAcao(acao);
  const feito = await prisma.$transaction(async (tx) => {
    // Condicional: dois cliques ao mesmo tempo, só um vale
    const marcado = await tx.equipamentoAlteracaoCampo.updateMany({ where: { id, situacao: "PENDENTE" }, data: { situacao, decididoPorId: usuarioId, decididoEm: new Date() } });
    if (!marcado.count) return false;
    if (dados) {
      await tx.equipamento.update({ where: { id: a.equipamentoId }, data: dados });
      await fecharAvisoDeEtiqueta(empresaId, a.equipamentoId, usuarioId, tx);
    }
    return true;
  });
  if (!feito) return { ok: false, status: 409, erro: MSG_JA_DECIDIDA };
  return { ok: true, status: 200, dados: { id, situacao } };
}

// ── Mesmo modelo com tipos diferentes ──────────────────────────────────────────────────────────────────────────────

const nomeDoTipo = (e: { tipo: string; tipoEquipamento: { nome: string } | null }) =>
  e.tipoEquipamento?.nome ?? LABELS_TIPO_EQUIPAMENTO[e.tipo as keyof typeof LABELS_TIPO_EQUIPAMENTO] ?? e.tipo;

/** Os modelos cadastrados com mais de um tipo, entre os equipamentos ATIVOS da empresa */
export async function listarMesmoModelo(empresaId: string) {
  const lista = await prisma.equipamento.findMany({
    where: { empresaId, ativo: true, NOT: { modelo: "" } },
    select: { id: true, marca: true, modelo: true, tipo: true, tipoEquipamentoId: true, tipoEquipamento: { select: { nome: true } } },
  });
  return gruposMesmoModelo(lista.map((e) => ({ id: e.id, marca: e.marca, modelo: e.modelo, tipoId: e.tipoEquipamentoId, tipoNome: nomeDoTipo(e) })));
}

/**
 * "Usar este tipo em todos": os equipamentos ativos do grupo (mesma marca e modelo, pela mesma comparação da lista)
 * passam ao tipo escolhido. Só os que estavam na lista do grupo; o tipo precisa ser da empresa e ativo.
 */
export async function padronizarTipoDoModelo(empresaId: string, chave: string, tipoEquipamentoId: string): Promise<ResultadoAcao<{ alterados: number }>> {
  const grupo = (await listarMesmoModelo(empresaId)).find((g) => g.chave === chave);
  if (!grupo) return { ok: false, status: 404, erro: "Este modelo já não tem tipos diferentes." };
  if (!grupo.tipos.some((t) => t.tipoId === tipoEquipamentoId)) return { ok: false, status: 400, erro: "Escolha um dos tipos do grupo." };
  const t = await resolverTipoEquipamento(empresaId, "", tipoEquipamentoId);
  if ("erro" in t) return { ok: false, status: 400, erro: t.erro };
  const ids = grupo.tipos.filter((x) => x.tipoId !== tipoEquipamentoId).flatMap((x) => x.ids);
  const r = await prisma.equipamento.updateMany({ where: { empresaId, id: { in: ids } }, data: { tipo: t.tipo as never, tipoEquipamentoId: t.tipoEquipamentoId } });
  return { ok: true, status: 200, dados: { alterados: r.count } };
}
