/**
 * A24 (segunda rodada, item 11) — CORRIGIR os dados do equipamento pela ficha do app, o lado do SERVIDOR. As regras
 * puras estão em lib/tecnico/corrigir-equipamento (as mesmas no aparelho). Aqui:
 *  - o que o retrato leva para o "Corrigir" (o modo da empresa; os tipos quando o cadastro em campo está desligado);
 *  - a operação da fila (`corrigirEquipamento`), conferida de novo: só equipamento DESTA empresa e vinculado à
 *    atividade do técnico (o contexto da sincronização já confere o vínculo e o escopo), o módulo Equipamentos, e o
 *    modo da empresa AGORA (vale o mais restrito entre ele e o que o aparelho mostrou);
 *  - o histórico (equipamento_correcoes): o antes e o depois de cada campo, quem, quando e em qual OS/atividade;
 *  - o que o escritório faz com ela (a tela é de outra sessão; a API está pronta): conferir a correção que já valeu,
 *    aceitar ou recusar a sugestão.
 * Tudo sempre com o empresaId: uma empresa nunca vê nem corrige o equipamento da outra.
 */
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { temModulo } from "@/lib/modulos/servidor";
import { MSG_MODULO_DESLIGADO } from "@/lib/modulos/catalogo";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { prepararFotosEquipamento } from "@/lib/arquivos/foto-equipamento-gravar";
import { apagarNuncaReferenciado, criarComArquivo, type Guardado } from "@/lib/arquivos/servidor";
import { idDaFotoArquivo, ehFotoArquivo } from "@/lib/arquivos/foto-equipamento-ref";
import { formatarCapacidade } from "@/lib/equipamento-descricao";
import { resolverTipoEquipamento } from "@/lib/tipo-equipamento";
import { PREFIXO_TIPO_CUSTOM } from "@/lib/cadastros/tipos-equipamento";
import { grafiaExistente } from "@/lib/texto/comparar";
import { horarioDoToque } from "@/lib/tecnico/aviso-cliente";
import { chaveModelo, type ModeloConhecido } from "@/lib/tecnico/tipo-sugestao";
import { tiposParaCadastro } from "@/lib/execucao/cadastro-campo";
import { aprenderTipoDoModelo, conhecimentoParaRetrato } from "@/lib/execucao/tipo-sugestao-server";
import {
  CAMPOS_CORRECAO, MAX_FOTOS_EQUIPAMENTO, MSG_CORRECAO_DESLIGADA, MSG_ESCRITORIO_MUDOU, ROTULO_CAMPO, aparado, avisoMesmoModelo, camposQueValem,
  linhaDasMudancas, modoEfetivo, textoFotos,
  type CampoCorrecao, type CampoRegistrado, type CorrecaoEquipamento, type ModoCorrecao, type ValoresCorrecao,
} from "@/lib/tecnico/corrigir-equipamento";
import type { CadastroCampo, TipoCadastro } from "@/lib/tecnico/cadastro-equipamento";
import type { CorrecaoRetrato } from "@/lib/tecnico/offline/tipos";
import type { ContextoExecucao } from "@/lib/execucao/contexto";
import type { ResultadoAcao } from "@/lib/execucao/acoes";

export const ACAO_CORRECAO_CAMPO = "Cadastro do equipamento corrigido em campo";
export const ACAO_SUGESTAO_CAMPO = "Correção do cadastro sugerida em campo";
export const ACAO_SUGESTAO_ACEITA = "Correção do cadastro aceita no escritório";
export const ACAO_SUGESTAO_RECUSADA = "Correção do cadastro recusada no escritório";
export const MSG_MUITAS_FOTOS = `O cadastro guarda no máximo ${MAX_FOTOS_EQUIPAMENTO} fotos: tire uma antes de pôr outra.`;

/** As situações da linha (o modo CONFERENCIA começa A_CONFERIR; a SUGESTAO começa PENDENTE) */
export const SITUACOES_CORRECAO = ["A_CONFERIR", "CONFERIDA", "PENDENTE", "ACEITA", "RECUSADA"] as const;
export type SituacaoCorrecao = (typeof SITUACOES_CORRECAO)[number];

const ok = <T>(dados: T, status = 200): ResultadoAcao<T> => ({ ok: true, status, dados });
const erro = (status: number, mensagem: string): ResultadoAcao<never> => ({ ok: false, status, erro: mensagem });

/** A identificação de uma foto do cadastro que o aparelho manda para tirar: o id da "arquivo:", senão o md5 da data URL */
export function refDaFoto(valor: string): string | null {
  if (!valor) return null;
  if (ehFotoArquivo(valor)) return idDaFotoArquivo(valor);
  return `md5:${createHash("md5").update(valor).digest("hex")}`;
}
/** Para o histórico: a "arquivo:" como está (curta); a data URL pelo md5 (a imagem inteira fica na coluna `fotos`) */
const resumoDaFoto = (valor: string) => (ehFotoArquivo(valor) ? valor : refDaFoto(valor)!);

/**
 * O que vai no retrato para o "Corrigir" da ficha. null = desligado (modo "Não" ou sem o módulo Equipamentos). Com o
 * cadastro em campo no retrato, os tipos e o conhecimento são os dele (não vão duas vezes).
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

type EquipCorrecao = {
  id: string; nome: string | null; tipo: string; tipoEquipamentoId: string | null; marca: string; modelo: string; capacidade: string | null;
  numeroSerie: string | null; setor: string | null; localizacao: string | null; unidadeId: string; fotos: string[] | null;
};
const SELECT_EQUIP = {
  id: true, nome: true, tipo: true, tipoEquipamentoId: true, marca: true, modelo: true, capacidade: true, numeroSerie: true, setor: true, localizacao: true, unidadeId: true, fotos: true,
} as const;

/** O valor do seletor do tipo gravado no equipamento (a mesma regra do A16) */
function valorTipoServidor(e: Pick<EquipCorrecao, "tipo" | "tipoEquipamentoId">, tipos: readonly TipoCadastro[]): string {
  if (e.tipoEquipamentoId) return tipos.find((t) => t.tipoEquipamentoId === e.tipoEquipamentoId)?.valor ?? `${PREFIXO_TIPO_CUSTOM}${e.tipoEquipamentoId}`;
  return e.tipo;
}

function valoresDoCadastro(e: EquipCorrecao, tipos: readonly TipoCadastro[]): ValoresCorrecao {
  return {
    tipo: valorTipoServidor(e, tipos), ambiente: aparado(e.localizacao), setor: aparado(e.setor), marca: aparado(e.marca), modelo: aparado(e.modelo),
    capacidade: aparado(e.capacidade), numeroSerie: aparado(e.numeroSerie),
  };
}

function textoDoCampo(campo: CampoCorrecao, v: string | null, tipos: readonly TipoCadastro[]): string | null {
  if (!v) return null;
  if (campo === "tipo") return tipos.find((t) => t.valor === v)?.nome ?? v;
  if (campo === "capacidade") return formatarCapacidade(v);
  return v;
}

const tituloDo = (e: Pick<EquipCorrecao, "nome" | "marca" | "modelo">) => (e.nome ?? "").trim() || [e.marca, e.modelo].filter((v) => (v ?? "").trim()).join(" ") || "Equipamento";

/** As colunas do equipamento para os campos que valem (o tipo resolvido como no cadastro do escritório) */
async function colunasDosCampos(empresaId: string, eq: EquipCorrecao, vale: Partial<ValoresCorrecao>): Promise<{ ok: true; dados: Record<string, unknown> } | { ok: false; erro: string }> {
  const dados: Record<string, unknown> = {};
  if (vale.tipo) {
    const custom = vale.tipo.startsWith(PREFIXO_TIPO_CUSTOM) ? vale.tipo.slice(PREFIXO_TIPO_CUSTOM.length) : null;
    const t = await resolverTipoEquipamento(empresaId, custom ? "OUTRO" : vale.tipo, custom, eq.tipoEquipamentoId);
    if ("erro" in t) return { ok: false, erro: t.erro };
    dados.tipo = t.tipo;
    dados.tipoEquipamentoId = t.tipoEquipamentoId;
  }
  // Sala e setor: igual (maiúscula, acento, espaço) a um que a unidade JÁ tem → a grafia que já existe (regra do cadastro)
  if (vale.ambiente !== undefined || vale.setor !== undefined) {
    const existentes = await prisma.equipamento.findMany({
      where: { empresaId, unidadeId: eq.unidadeId, id: { not: eq.id }, OR: [{ setor: { not: null } }, { localizacao: { not: null } }] },
      select: { setor: true, localizacao: true }, distinct: ["setor", "localizacao"], orderBy: { criadoEm: "asc" }, take: 2000,
    });
    if (vale.ambiente !== undefined) dados.localizacao = grafiaExistente(vale.ambiente, existentes.map((e) => e.localizacao));
    if (vale.setor !== undefined) dados.setor = grafiaExistente(vale.setor, existentes.map((e) => e.setor));
  }
  // Marca e modelo não são nulos no banco: vazio = em branco (como o cadastro em campo)
  if (vale.marca !== undefined) dados.marca = vale.marca ?? "";
  if (vale.modelo !== undefined) dados.modelo = vale.modelo ?? "";
  if (vale.capacidade !== undefined) dados.capacidade = vale.capacidade;
  if (vale.numeroSerie !== undefined) dados.numeroSerie = vale.numeroSerie;
  return { ok: true, dados };
}

/**
 * "Mesmo modelo cadastrado como outro tipo", visto pelo servidor na hora da correção (fica na linha, para o escritório
 * ver ao conferir): os OUTROS equipamentos da empresa com o mesmo modelo e a correção guardada por modelo (A16).
 */
export async function avisoDoModeloNoServidor(
  empresaId: string, equipamentoId: string, tipos: readonly TipoCadastro[], novo: { marca: string | null; modelo: string | null; tipo: string | null },
): Promise<string | null> {
  const k = chaveModelo(novo.marca, novo.modelo);
  if (!k || !novo.tipo) return null;
  // O modelo sem separadores (a mesma chave do aparelho, sem os acentos: modelo é código de fábrica)
  const separadores = "[\\s\\-_./\\\\]+";
  const [grupos, corrigidos] = await Promise.all([
    prisma.$queryRaw<{ marca: string; modelo: string; tipo: string; tipo_equipamento_id: string | null; n: number }[]>`
      SELECT marca, modelo, tipo::text AS tipo, tipo_equipamento_id, count(*)::int AS n FROM equipamentos
      WHERE empresa_id = ${empresaId} AND id <> ${equipamentoId} AND regexp_replace(lower(modelo), ${separadores}, '', 'g') = ${k.modelo}
      GROUP BY 1, 2, 3, 4
    `,
    prisma.tipoEquipamentoModelo.findMany({ where: { empresaId, modeloChave: k.modelo }, select: { marcaChave: true, modeloChave: true, tipo: true } }),
  ]);
  const modelos = new Map<string, ModeloConhecido>();
  for (const g of grupos) {
    const gk = chaveModelo(g.marca, g.modelo);
    if (!gk || gk.modelo !== k.modelo) continue;
    const id = `${gk.marca}|${gk.modelo}`;
    const m = modelos.get(id) ?? { ...gk, tipos: {} };
    const valor = valorTipoServidor({ tipo: g.tipo, tipoEquipamentoId: g.tipo_equipamento_id }, tipos);
    m.tipos[valor] = (m.tipos[valor] ?? 0) + g.n;
    modelos.set(id, m);
  }
  for (const c of corrigidos) {
    const id = `${c.marcaChave}|${c.modeloChave}`;
    modelos.set(id, { ...(modelos.get(id) ?? { marca: c.marcaChave, modelo: c.modeloChave, tipos: {} }), corrigido: c.tipo });
  }
  return avisoMesmoModelo({ modelos: [...modelos.values()] }, tipos, { marca: null, modelo: null, tipo: null }, novo);
}

export interface ResultadoCorrecao {
  correcaoId: string | null;
  /** O que valeu: CONFERENCIA (mudou o cadastro, a conferir) ou SUGESTAO (o escritório decide); null = nada mudou */
  modo: "CONFERENCIA" | "SUGESTAO" | null;
  situacao: SituacaoCorrecao | null;
  /** Os rótulos do que foi corrigido (ou sugerido) e do que o escritório já tinha mudado (não trocado) */
  campos: string[];
  ignorados: string[];
  aviso: string | null;
}

const resultadoDaLinha = (l: { id: string; modo: string; situacao: string; campos: unknown; ignorados: unknown; aviso: string | null }): ResultadoCorrecao => ({
  correcaoId: l.id, modo: l.modo as ResultadoCorrecao["modo"], situacao: l.situacao as SituacaoCorrecao,
  campos: ((l.campos as CampoRegistrado[] | null) ?? []).map((c) => c.rotulo), ignorados: ((l.ignorados as CampoRegistrado[] | null) ?? []).map((c) => c.rotulo), aviso: l.aviso,
});

/**
 * A operação da fila: a correção que o técnico fez na ficha. `opId` = o id da operação (reenviar não duplica).
 * CONFERENCIA: grava no cadastro na hora (só os campos cujo `antes` ainda é o do cadastro) e marca para conferir.
 * SUGESTAO: não muda o cadastro; grava a sugestão (as fotos novas já guardadas, à espera da decisão).
 */
export async function corrigirEquipamentoEmCampo(
  ctx: ContextoExecucao, equipamentoId: string, d: CorrecaoEquipamento, op: { id: string; em?: string | null; agoraAparelho?: string | null },
): Promise<ResultadoAcao<ResultadoCorrecao>> {
  const { empresaId, usuarioId } = ctx;
  if (!(await temModulo(empresaId, "equipamentos"))) return erro(403, MSG_MODULO_DESLIGADO("equipamentos"));
  const modo = modoEfetivo((await carregarConfigApp(empresaId)).corrigirEquipamento, d.modo);
  if (!modo) return erro(403, MSG_CORRECAO_DESLIGADA);

  // Reenvio (o aparelho perdeu a resposta): a correção já está gravada com este id
  const ja = await prisma.equipamentoCorrecao.findUnique({ where: { clientId: op.id }, select: { id: true, empresaId: true, modo: true, situacao: true, campos: true, ignorados: true, aviso: true } });
  if (ja) return ja.empresaId === empresaId ? ok(resultadoDaLinha(ja)) : erro(409, "Identificador de operação já usado.");

  const eq = await prisma.equipamento.findFirst({ where: { id: equipamentoId, empresaId }, select: SELECT_EQUIP }) as EquipCorrecao | null;
  if (!eq) return erro(404, "Equipamento não encontrado.");
  const tipos = await tiposParaCadastro(empresaId);
  const atuais = valoresDoCadastro(eq, tipos);
  const { vale, ignorados } = camposQueValem(atuais, d);
  // Tipo: só um que JÁ existe e está ativo (criar tipo é do escritório)
  if (vale.tipo && !tipos.some((t) => t.valor === vale.tipo)) return erro(400, "Tipo de equipamento não encontrado.");

  // Fotos: as que o técnico tirou (pelo id; a que o escritório já tirou não conta) e as novas (a primeira vira a capa)
  const fotosAntes = (eq.fotos ?? []).filter(Boolean);
  const remover = new Set(d.fotos?.remover ?? []);
  const tiradas = fotosAntes.filter((f) => remover.has(refDaFoto(f) ?? ""));
  const ficam = fotosAntes.filter((f) => !tiradas.includes(f));
  if ((d.fotos?.novas.length ?? 0) + ficam.length > MAX_FOTOS_EQUIPAMENTO) return erro(400, MSG_MUITAS_FOTOS);
  let novas: string[] = [];
  let guardados: Guardado[] = [];
  if (d.fotos?.novas.length) {
    const p = await prepararFotosEquipamento(empresaId, d.fotos.novas, []);
    if (!p.ok) return erro(400, p.erro);
    ({ fotos: novas, guardados } = p);
  }
  const soltar = async () => { for (const g of guardados) await apagarNuncaReferenciado(g.chave); };
  const mudouFotos = novas.length > 0 || tiradas.length > 0;
  const fotosDepois = [...novas, ...ficam];

  if (!Object.keys(vale).length && !mudouFotos) {
    await soltar();
    if (ignorados.length) return erro(409, MSG_ESCRITORIO_MUDOU);
    return ok({ correcaoId: null, modo: null, situacao: null, campos: [], ignorados: [], aviso: null });
  }

  const colunas = modo === "CONFERENCIA" ? await colunasDosCampos(empresaId, eq, vale) : { ok: true as const, dados: {} as Record<string, unknown> };
  if (!colunas.ok) { await soltar(); return erro(400, colunas.erro); }
  // O histórico guarda o que foi gravado: a sala e o setor com a grafia que a unidade já tinha
  if ("localizacao" in colunas.dados) vale.ambiente = colunas.dados.localizacao as string | null;
  if ("setor" in colunas.dados) vale.setor = colunas.dados.setor as string | null;

  const registro = (campo: CampoCorrecao, antes: string | null, depois: string | null): CampoRegistrado => ({
    campo, rotulo: ROTULO_CAMPO[campo], antes, depois, antesTexto: textoDoCampo(campo, antes, tipos), depoisTexto: textoDoCampo(campo, depois, tipos),
  });
  const campos: CampoRegistrado[] = CAMPOS_CORRECAO.filter(({ campo }) => campo in vale).map(({ campo }) => registro(campo, atuais[campo], vale[campo] ?? null));
  if (mudouFotos) {
    campos.push({
      campo: "fotos", rotulo: ROTULO_CAMPO.fotos, antes: fotosAntes.map(resumoDaFoto), depois: fotosDepois.map(resumoDaFoto),
      antesTexto: textoFotos(fotosAntes.length), depoisTexto: textoFotos(fotosDepois.length),
      novas, remover: tiradas.map((f) => refDaFoto(f)!),
    });
  }
  // O que o escritório mudou depois do que o técnico via: fica registrado (o que ele queria e o que está no cadastro)
  const naoTrocados: CampoRegistrado[] = ignorados.map((campo) => ({ ...registro(campo, d.campos[campo]!.antes, aparado(d.campos[campo]!.depois)), noCadastro: atuais[campo] }));

  const final = { ...atuais, ...vale };
  const mexeuNoModelo = "tipo" in vale || "marca" in vale || "modelo" in vale;
  const aviso = mexeuNoModelo
    ? await avisoDoModeloNoServidor(empresaId, eq.id, tipos, { marca: final.marca, modelo: final.modelo, tipo: final.tipo }).catch(() => null)
    : null;

  const { registradoEm } = horarioDoToque(op.em, Date.now(), op.agoraAparelho);
  const situacao: SituacaoCorrecao = modo === "CONFERENCIA" ? "A_CONFERIR" : "PENDENTE";
  const linha = await criarComArquivo(guardados, () => prisma.$transaction(async (tx) => {
    if (modo === "CONFERENCIA") {
      await tx.equipamento.update({ where: { id: eq.id }, data: { ...colunas.dados, ...(mudouFotos && { fotos: fotosDepois }) } });
    }
    return tx.equipamentoCorrecao.create({
      data: {
        empresaId, equipamentoId: eq.id, clientId: op.id, modo, situacao,
        campos: campos as never, ...(naoTrocados.length && { ignorados: naoTrocados as never }),
        // As imagens inteiras do que entrou e do que saiu: o arquivo nunca se apaga enquanto a linha existir
        fotos: [...novas, ...tiradas],
        aviso, usuarioId, ordemServicoId: ctx.atividade.ordemServico.id, atividadeId: ctx.atividade.id, feitoEm: registradoEm,
      },
      select: { id: true, modo: true, situacao: true, campos: true, ignorados: true, aviso: true },
    });
  }));

  // A16: corrigir o tipo ENSINA o modelo (com conferência, na hora; a sugestão, só quando o escritório aceitar)
  if (modo === "CONFERENCIA" && vale.tipo) {
    await aprenderTipoDoModelo(empresaId, { marca: final.marca, modelo: final.modelo, tipo: vale.tipo, tipoAnterior: atuais.tipo, usuarioId, equipamentoId: eq.id, origem: "APP_CORRECAO" })
      .catch((e) => { console.error("[A24] aprender o tipo do modelo", e); return false; });
  }
  const mudancas = linhaDasMudancas(campos);
  await prisma.osHistorico.create({
    data: {
      ordemServicoId: ctx.atividade.ordemServico.id, usuarioId,
      acao: modo === "CONFERENCIA" ? ACAO_CORRECAO_CAMPO : ACAO_SUGESTAO_CAMPO,
      detalhes: [`${tituloDo(eq)}: ${mudancas} (app do técnico).`, modo === "CONFERENCIA" ? "A conferir no escritório." : "O cadastro só muda se o escritório aceitar.", aviso].filter(Boolean).join(" "),
    },
  });
  return ok(resultadoDaLinha(linha));
}

/* ───────────────────────── o escritório (a tela é de outra sessão) ───────────────────────── */

export interface CorrecaoListada {
  id: string; equipamentoId: string; equipamento: string; modo: string; situacao: string; campos: CampoRegistrado[]; ignorados: CampoRegistrado[];
  aviso: string | null; feitoEm: string; usuario: string | null; ordemServico: string | null; atividadeId: string | null;
  decididoEm: string | null; decididoPor: string | null; decisaoMotivo: string | null;
}

/** As correções da empresa (a fila do escritório e o histórico do equipamento), a mais recente primeiro */
export async function listarCorrecoes(empresaId: string, filtro: { situacao?: SituacaoCorrecao[]; equipamentoId?: string; limite?: number } = {}): Promise<CorrecaoListada[]> {
  const linhas = await prisma.equipamentoCorrecao.findMany({
    where: { empresaId, ...(filtro.situacao?.length && { situacao: { in: filtro.situacao } }), ...(filtro.equipamentoId && { equipamentoId: filtro.equipamentoId }) },
    orderBy: { feitoEm: "desc" }, take: Math.min(Math.max(filtro.limite ?? 100, 1), 500),
    select: {
      id: true, equipamentoId: true, modo: true, situacao: true, campos: true, ignorados: true, aviso: true, feitoEm: true, usuarioId: true, ordemServicoId: true, atividadeId: true,
      decididoEm: true, decididoPorId: true, decisaoMotivo: true, equipamento: { select: { nome: true, marca: true, modelo: true } },
    },
  });
  const usuarios = [...new Set(linhas.flatMap((l) => [l.usuarioId, l.decididoPorId]).filter((x): x is string => !!x))];
  const oss = [...new Set(linhas.map((l) => l.ordemServicoId).filter((x): x is string => !!x))];
  const [nomes, numeros] = await Promise.all([
    usuarios.length ? prisma.usuario.findMany({ where: { id: { in: usuarios }, empresaId }, select: { id: true, nome: true } }) : [],
    oss.length ? prisma.ordemServico.findMany({ where: { id: { in: oss }, empresaId }, select: { id: true, numero: true } }) : [],
  ]);
  const nome = new Map(nomes.map((u) => [u.id, u.nome]));
  const numero = new Map(numeros.map((o) => [o.id, o.numero]));
  // Sem as imagens inteiras das fotos novas (vão pela rota da foto, depois de aceitas)
  const semImagens = (cs: unknown) => ((cs as CampoRegistrado[] | null) ?? []).map(({ novas: _n, ...c }) => c);
  return linhas.map((l) => ({
    id: l.id, equipamentoId: l.equipamentoId, equipamento: tituloDo(l.equipamento), modo: l.modo, situacao: l.situacao,
    campos: semImagens(l.campos), ignorados: semImagens(l.ignorados), aviso: l.aviso, feitoEm: l.feitoEm.toISOString(),
    usuario: l.usuarioId ? nome.get(l.usuarioId) ?? null : null, ordemServico: l.ordemServicoId ? numero.get(l.ordemServicoId) ?? null : null, atividadeId: l.atividadeId,
    decididoEm: l.decididoEm?.toISOString() ?? null, decididoPor: l.decididoPorId ? nome.get(l.decididoPorId) ?? null : null, decisaoMotivo: l.decisaoMotivo,
  }));
}

export type AcaoEscritorio = "conferir" | "aceitar" | "recusar";

/**
 * O escritório decide: CONFERIR a correção que já valeu (A_CONFERIR → CONFERIDA), ACEITAR a sugestão (aí ela vale no
 * cadastro, campo a campo, só onde o cadastro ainda está como o técnico via) ou RECUSAR (com o motivo). A decisão é
 * condicional na situação: duas pessoas ao mesmo tempo, uma ganha e a outra recebe 409.
 */
export async function decidirCorrecao(
  ator: { empresaId: string; usuarioId: string }, id: string, acao: AcaoEscritorio, motivo?: string | null,
): Promise<ResultadoAcao<{ id: string; situacao: SituacaoCorrecao; campos: string[]; ignorados: string[] }>> {
  const { empresaId, usuarioId } = ator;
  const l = await prisma.equipamentoCorrecao.findFirst({ where: { id, empresaId } });
  if (!l) return erro(404, "Correção não encontrada.");
  const esperado = acao === "conferir" ? { modo: "CONFERENCIA", situacao: "A_CONFERIR" } : { modo: "SUGESTAO", situacao: "PENDENTE" };
  if (l.modo !== esperado.modo || l.situacao !== esperado.situacao) return erro(409, "Esta correção já foi decidida (ou não é deste tipo).");
  const decisao = { decididoPorId: usuarioId, decididoEm: new Date(), decisaoMotivo: aparado(motivo) };
  const condicional = { id: l.id, empresaId, situacao: esperado.situacao };
  const camposDaLinha = (l.campos as unknown as CampoRegistrado[]) ?? [];

  if (acao !== "aceitar") {
    const situacao: SituacaoCorrecao = acao === "conferir" ? "CONFERIDA" : "RECUSADA";
    const r = await prisma.equipamentoCorrecao.updateMany({ where: condicional, data: { situacao, ...decisao } });
    if (!r.count) return erro(409, "Esta correção já foi decidida.");
    if (acao === "recusar" && l.ordemServicoId) {
      await prisma.osHistorico.create({ data: { ordemServicoId: l.ordemServicoId, usuarioId, acao: ACAO_SUGESTAO_RECUSADA, detalhes: [linhaDasMudancas(camposDaLinha), decisao.decisaoMotivo && `Motivo: ${decisao.decisaoMotivo}`].filter(Boolean).join(". ") } }).catch(() => undefined);
    }
    return ok({ id: l.id, situacao, campos: camposDaLinha.map((c) => c.rotulo), ignorados: [] });
  }

  // Aceitar: vale campo a campo, onde o cadastro AINDA está como o técnico via (o que o escritório mudou depois fica)
  const eq = await prisma.equipamento.findFirst({ where: { id: l.equipamentoId, empresaId }, select: SELECT_EQUIP }) as EquipCorrecao | null;
  if (!eq) return erro(404, "Equipamento não encontrado.");
  const tipos = await tiposParaCadastro(empresaId);
  const atuais = valoresDoCadastro(eq, tipos);
  const pedidos: CorrecaoEquipamento["campos"] = {};
  for (const c of camposDaLinha) if (c.campo !== "fotos") pedidos[c.campo] = { antes: c.antes as string | null, depois: c.depois as string | null };
  const { vale, ignorados } = camposQueValem(atuais, { campos: pedidos });
  if (vale.tipo && !tipos.some((t) => t.valor === vale.tipo)) { ignorados.push("tipo"); delete vale.tipo; }
  const fotosCampo = camposDaLinha.find((c) => c.campo === "fotos");
  const fotosAntes = (eq.fotos ?? []).filter(Boolean);
  const tirar = new Set(fotosCampo?.remover ?? []);
  const fotosDepois = fotosCampo ? [...(fotosCampo.novas ?? []), ...fotosAntes.filter((f) => !tirar.has(refDaFoto(f) ?? ""))] : fotosAntes;
  if (fotosDepois.length > MAX_FOTOS_EQUIPAMENTO) return erro(409, MSG_MUITAS_FOTOS);
  const colunas = await colunasDosCampos(empresaId, eq, vale);
  if (!colunas.ok) return erro(400, colunas.erro);
  const mudouFotos = !!fotosCampo && (fotosDepois.length !== fotosAntes.length || fotosDepois.some((f, i) => f !== fotosAntes[i]));

  const aceita = await prisma.$transaction(async (tx) => {
    const r = await tx.equipamentoCorrecao.updateMany({ where: condicional, data: { situacao: "ACEITA", ...decisao } });
    if (!r.count) return false;
    if (Object.keys(colunas.dados).length || mudouFotos) {
      await tx.equipamento.update({ where: { id: eq.id }, data: { ...colunas.dados, ...(mudouFotos && { fotos: fotosDepois }) } });
    }
    return true;
  });
  if (!aceita) return erro(409, "Esta correção já foi decidida.");
  if (vale.tipo) {
    const final = { ...atuais, ...vale };
    await aprenderTipoDoModelo(empresaId, { marca: final.marca, modelo: final.modelo, tipo: vale.tipo, tipoAnterior: atuais.tipo, usuarioId: l.usuarioId, equipamentoId: eq.id, origem: "APP_CORRECAO" })
      .catch((e) => { console.error("[A24] aprender o tipo do modelo", e); return false; });
  }
  const valeram = camposDaLinha.filter((c) => (c.campo === "fotos" ? mudouFotos : c.campo in vale));
  if (l.ordemServicoId) {
    await prisma.osHistorico.create({
      data: { ordemServicoId: l.ordemServicoId, usuarioId, acao: ACAO_SUGESTAO_ACEITA, detalhes: `${tituloDo(eq)}: ${linhaDasMudancas(valeram) || "nada mudou (o cadastro já estava diferente)"}.` },
    }).catch(() => undefined);
  }
  return ok({ id: l.id, situacao: "ACEITA", campos: valeram.map((c) => c.rotulo), ignorados: ignorados.map((c) => ROTULO_CAMPO[c]) });
}
