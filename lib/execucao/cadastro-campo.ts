/**
 * Cadastro de equipamento em campo (app do técnico) — o lado do SERVIDOR. Reaproveita o que o
 * cadastro do painel já usa: o tipo é resolvido pela mesma função (`resolverTipoEquipamento`: tem de
 * ser um tipo que existe e está ativo), as fotos passam pela mesma validação (tipo pelos bytes) e o QR
 * sai do mesmo contador (`gerarQrCodeEquipamento`). O que é próprio daqui: o equipamento nasce na
 * unidade da OS, já vinculado à atividade, com o id que o aparelho gerou (reenviar não duplica).
 */
import { prisma } from "@/lib/prisma";
import { LABELS_TIPO_EQUIPAMENTO } from "@/lib/utils";
import { PREFIXO_TIPO_CUSTOM, opcoesTipoEquipamento } from "@/lib/cadastros/tipos-equipamento";
import { resolverTipoEquipamento } from "@/lib/tipo-equipamento";
import { prepararFotosEquipamento } from "@/lib/arquivos/foto-equipamento-gravar";
import { criarComArquivo } from "@/lib/arquivos/servidor";
import { gerarQrCodeEquipamento, WHERE_QR_NAO_CANCELADO } from "@/lib/qrcode-server";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { temModulo } from "@/lib/modulos/servidor";
import { MSG_MODULO_DESLIGADO } from "@/lib/modulos/catalogo";
import {
  MSG_CADASTRO_DESLIGADO, MSG_SEM_UNIDADE, SERIE_MIN, apresentarCadastro, type CadastroCampo, type CadastroEquipamento, type TipoCadastro, type UsoNoLocal,
} from "@/lib/tecnico/cadastro-equipamento";
import { colunasDaExterna, colunasExtrasDaExterna } from "@/lib/equipamento-externa";
import { condensadoraDoCliente } from "@/lib/equipamento-externa-server";
import { horaDaGravacao, type ContextoExecucao } from "@/lib/execucao/contexto";
import type { ResultadoAcao } from "@/lib/execucao/acoes";
import { avisarEtiquetaIlegivel } from "@/lib/equipamento/etiqueta-ilegivel-server";
import { ACAO_CADASTRO_CAMPO } from "@/lib/tecnico/desfazer-cadastro";
import { grafiaExistente } from "@/lib/texto/comparar";
import { aprenderTipoDoModelo, conhecimentoParaRetrato } from "@/lib/execucao/tipo-sugestao-server";
import { DO_APP } from "@/lib/colaborador/app";
import { etiquetaNova, type RecusaEtiqueta } from "@/lib/qrcodes/etiqueta-lida";
import { criarEtiquetaLida, etiquetaDaEmpresa } from "@/lib/qrcodes/etiqueta-lida-server";

/** A observação técnica com que o equipamento cadastrado em campo nasce (N6: marca o que nasceu aqui) */
export const MARCA_CADASTRO_CAMPO = "Cadastrado em campo, pelo app do colaborador.";

const ok = <T>(dados: T, status = 200): ResultadoAcao<T> => ({ ok: true, status, dados });
const erro = (status: number, mensagem: string): ResultadoAcao<never> => ({ ok: false, status, erro: mensagem });
const limpo = (v: string | null | undefined) => (v ?? "").trim() || null;

/** A unidade onde o equipamento nasce: a da OS; sem ela, a ÚNICA do cliente. Mais de uma = não dá para saber. */
export async function unidadeDoCadastro(empresaId: string, os: { clienteId: string; unidadeId: string | null }): Promise<string | null> {
  if (os.unidadeId) return os.unidadeId;
  const unidades = await prisma.unidade.findMany({ where: { empresaId, clienteId: os.clienteId }, select: { id: true }, take: 2 });
  return unidades.length === 1 ? unidades[0].id : null;
}

/** Os tipos que o técnico pode escolher: a mesma lista (e a mesma regra de "só os ativos") do cadastro do painel. */
export async function tiposParaCadastro(empresaId: string): Promise<TipoCadastro[]> {
  const cadastro = await prisma.tipoEquipamentoCustom.findMany({ where: { empresaId }, select: { id: true, nome: true, chaveEnum: true, ativo: true }, orderBy: { nome: "asc" } });
  const porChave = new Map(cadastro.filter((t) => t.chaveEnum).map((t) => [t.chaveEnum as string, t.id]));
  return opcoesTipoEquipamento(cadastro).map((o) => ({
    valor: o.value, nome: o.label,
    tipoEquipamentoId: o.value.startsWith(PREFIXO_TIPO_CUSTOM) ? o.value.slice(PREFIXO_TIPO_CUSTOM.length) : porChave.get(o.value) ?? null,
  }));
}

/** O que vai no retrato da atividade para o app cadastrar sem sinal. null = permissão desligada na empresa. */
export async function cadastroParaRetrato(
  empresaId: string, permitido: boolean, os: { clienteId: string; unidadeId: string | null },
  daUnidade: readonly { setor: string | null; localizacao: string | null }[],
): Promise<CadastroCampo | null> {
  // Módulo Equipamentos desligado: o app nem oferece o cadastro em campo (campo-ponte do app)
  if (!permitido || !(await temModulo(empresaId, "equipamentos"))) return null;
  const distintos = (vs: (string | null)[]) => [...new Set(vs.map((v) => (v ?? "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR")).slice(0, 60);
  return {
    unidadeId: await unidadeDoCadastro(empresaId, os),
    tipos: await tiposParaCadastro(empresaId),
    setores: distintos(daUnidade.map((e) => e.setor)),
    ambientes: distintos(daUnidade.map((e) => e.localizacao)),
    // A16: regras, uso de cada tipo e modelos conhecidos da empresa (desligado = null). Falhou: o cadastro segue como sempre
    sugestaoTipo: await conhecimentoParaRetrato(empresaId).catch((e) => { console.error("[A16] conhecimento dos tipos", e); return null; }),
  };
}

/**
 * app-07 (19/12): a sala e o setor de cada equipamento do local (o mais recente primeiro), para o app ordenar as
 * sugestões pelos usados por último. `nestaOs`: os que quem está com o aparelho cadastrou em campo nesta OS.
 */
export function usosParaRetrato(
  daUnidade: readonly { id: string; setor: string | null; localizacao: string | null; criadoEm: Date }[], nestaOs: ReadonlySet<string>,
): UsoNoLocal[] {
  return daUnidade
    .filter((e) => limpo(e.setor) || limpo(e.localizacao))
    .map((e) => ({ id: e.id, setor: limpo(e.setor), ambiente: limpo(e.localizacao), em: e.criadoEm.toISOString(), ...(nestaOs.has(e.id) && { nestaOs: true }) }))
    .sort((a, b) => b.em.localeCompare(a.em));
}

/** Outros equipamentos da EMPRESA com a mesma série (sem ligar para maiúsculas e espaços nas pontas). */
export async function equipamentosComSerie(empresaId: string, numero: string, ignorarId: string) {
  const n = numero.trim();
  if (n.length < SERIE_MIN) return [];
  const ids = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM equipamentos
    WHERE empresa_id = ${empresaId} AND lower(btrim(numero_serie)) = lower(${n}) AND id <> ${ignorarId}
    LIMIT 10`;
  if (!ids.length) return [];
  return prisma.equipamento.findMany({
    where: { id: { in: ids.map((r) => r.id) } },
    select: {
      id: true, nome: true, tipo: true, capacidade: true, marca: true, modelo: true, ativo: true, setor: true, localizacao: true,
      tipoEquipamento: { select: { nome: true } }, unidade: { select: { nome: true, clienteId: true } },
    },
    orderBy: { criadoEm: "asc" },
  });
}

/**
 * Liga ao equipamento a etiqueta QR que já estava colada nele (lida no app): a livre da empresa ou, 24/12, a que ainda
 * não existe (nasce com o valor lido). O valor em uso em outra empresa recusa sem dizer de quem é.
 */
async function usarEtiquetaLida(empresaId: string, equipamentoId: string, valorLido: string): Promise<{ codigo: string | null; motivo: string | null }> {
  const qr = await etiquetaDaEmpresa(empresaId, valorLido);
  if (!qr) {
    const nova = etiquetaNova(valorLido);
    if ("recusa" in nova) return { codigo: null, motivo: MOTIVO_ETIQUETA[nova.recusa] };
    const criada = await criarEtiquetaLida(empresaId, equipamentoId, nova.token);
    return criada ? { codigo: criada.codigo, motivo: null } : { codigo: null, motivo: "a etiqueta lida já está vinculada" };
  }
  // Cancelada (perdida/danificada) nunca volta a valer: o equipamento ganha um número novo
  if (qr.canceladoEm) return { codigo: null, motivo: `a etiqueta ${qr.codigo} foi cancelada e não vale mais` };
  if (qr.equipamentoId === equipamentoId) return { codigo: qr.codigo, motivo: null };
  if (qr.equipamentoId) return { codigo: null, motivo: `a etiqueta ${qr.codigo} já é de outro equipamento` };
  // Só pega se ainda estiver avulsa (duas leituras ao mesmo tempo: uma ganha, a outra gera um número novo)
  const { count } = await prisma.qrcode.updateMany({ where: { id: qr.id, equipamentoId: null, ...WHERE_QR_NAO_CANCELADO }, data: { equipamentoId } });
  return count ? { codigo: qr.codigo, motivo: null } : { codigo: null, motivo: `a etiqueta ${qr.codigo} já é de outro equipamento` };
}

const MOTIVO_ETIQUETA: Record<RecusaEtiqueta, string> = {
  curta: "a etiqueta lida é curta demais", veiculo: "o QR Code lido é de um veículo", codigo: "a etiqueta lida não foi reconhecida",
};

export interface ResultadoCadastroCampo {
  equipamentoId: string; vinculoId: string;
  /** Código do QR do equipamento (o da etiqueta lida, ou o número gerado) */
  qr: string | null;
  /** Quantos outros equipamentos da empresa já tinham esta série (só aviso) */
  serieRepetida: number;
  jaExistia: boolean;
  /** O que o app mostra ao técnico quando a gravação sobe (série repetida, etiqueta QR recusada) */
  aviso: string | null;
}

/**
 * Cadastra o equipamento na unidade da OS e já o vincula à atividade. NUNCA trava por série repetida
 * nem por problema na etiqueta QR: grava, avisa e deixa registrado no histórico da OS.
 */
export async function cadastrarEquipamentoEmCampo(ctx: ContextoExecucao, d: CadastroEquipamento): Promise<ResultadoAcao<ResultadoCadastroCampo>> {
  const { empresaId } = ctx;
  const os = ctx.atividade.ordemServico;
  const atividadeId = ctx.atividade.id;
  // Equipamentos desligado: recusa graciosa com o motivo — cadastrar equipamento é do módulo
  if (!(await temModulo(empresaId, "equipamentos"))) return erro(403, MSG_MODULO_DESLIGADO("equipamentos"));
  if (!(await carregarConfigApp(empresaId)).cadastrarEquipamento) return erro(403, MSG_CADASTRO_DESLIGADO);

  // Reenvio (o aparelho perdeu a resposta): o equipamento já existe com este id — só garante o vínculo
  const ja = await prisma.equipamento.findUnique({ where: { id: d.id }, select: { empresaId: true, unidade: { select: { clienteId: true } }, qrcode: { select: { codigo: true } } } });
  if (ja) {
    if (ja.empresaId !== empresaId || ja.unidade.clienteId !== os.clienteId) return erro(409, "Identificador de equipamento já usado em outro cadastro.");
    const vinculo = await prisma.atividadeEquipamento.upsert({
      where: { atividadeId_equipamentoId: { atividadeId, equipamentoId: d.id } }, create: { atividadeId, equipamentoId: d.id, vinculadoEmCampoPorId: ctx.usuarioId }, update: {}, select: { id: true },
    });
    return ok({ equipamentoId: d.id, vinculoId: vinculo.id, qr: ja.qrcode?.codigo ?? null, serieRepetida: 0, jaExistia: true, aviso: null });
  }

  const unidadeId = await unidadeDoCadastro(empresaId, os);
  if (!unidadeId) return erro(409, MSG_SEM_UNIDADE);

  // Tipo: só um que JÁ existe e está ativo (criar tipo é do escritório). Mesma resolução do painel.
  const custom = d.tipo.startsWith(PREFIXO_TIPO_CUSTOM) ? d.tipo.slice(PREFIXO_TIPO_CUSTOM.length) : null;
  if (!custom && !(d.tipo in LABELS_TIPO_EQUIPAMENTO)) return erro(400, "Tipo de equipamento não encontrado. Atualize a página.");
  const tipo = await resolverTipoEquipamento(empresaId, custom ? "OUTRO" : d.tipo, custom);
  if ("erro" in tipo) return erro(400, tipo.erro);

  // A mesma gravação do escritório: reduzida no servidor e guardada fora do banco (sem armazenamento, no banco)
  const fotos = await prepararFotosEquipamento(empresaId, d.fotos);
  if (!fotos.ok) return erro(400, fotos.erro);

  const numeroSerie = limpo(d.numeroSerie);
  // Correção T3: "Bloco Administrativo" × "Bloco administrativo" viravam dois setores. Igual (maiúscula, acento, espaço)
  // a um setor/ambiente que a unidade JÁ tem → grava a grafia que já existe (o aparelho faz o mesmo; aqui vale a
  // unidade inteira, não só a lista do retrato). Os duplicados antigos ficam como estão.
  const existentes = await prisma.equipamento.findMany({
    where: { empresaId, unidadeId, OR: [{ setor: { not: null } }, { localizacao: { not: null } }] },
    select: { setor: true, localizacao: true }, distinct: ["setor", "localizacao"], orderBy: { criadoEm: "asc" },
  });
  const setor = grafiaExistente(d.setor, existentes.map((e) => e.setor));
  const localizacao = grafiaExistente(d.ambiente, existentes.map((e) => e.localizacao));
  // T3 (17): "Ligada a" — só uma condensadora do MESMO cliente da OS (na mesma empresa). Não achou (apagada, de outro
  // cliente, cadastro que não subiu): o equipamento nasce solto, com aviso — nunca trava
  const ligadaAId = d.ligadaAId ? await condensadoraDoCliente(empresaId, os.clienteId, d.ligadaAId, d.id) : null;
  const avisoLigacao = d.ligadaAId && !ligadaAId ? "A unidade externa escolhida não foi encontrada neste cliente: o equipamento ficou sem a ligação." : null;
  const vinculo = await criarComArquivo(fotos.guardados, () => prisma.$transaction(async (tx) => {
    await tx.equipamento.create({
      data: {
        id: d.id, empresaId, unidadeId, tipo: tipo.tipo as never, tipoEquipamentoId: tipo.tipoEquipamentoId,
        // Marca e modelo são opcionais em campo (nem toda etiqueta está legível): ficam em branco
        marca: limpo(d.marca) ?? "", modelo: limpo(d.modelo) ?? "",
        numeroSerie, capacidade: limpo(d.capacidade), setor, localizacao,
        // A31 (item 12): fluido e tensão (a etiqueta da condensadora traz) e, no split 1 para 1, os da externa
        fluido: limpo(d.fluido), tensao: limpo(d.tensao),
        fotos: fotos.fotos, observacoesTecnicas: MARCA_CADASTRO_CAMPO, criadoEm: horaDaGravacao(ctx),
        ...colunasDaExterna(d.externa), ...colunasExtrasDaExterna(d.externa), ligadaAId,
      },
    });
    // T5: vinculado em campo, por quem cadastrou (ele desvincula; o previsto pelo escritório, não)
    return tx.atividadeEquipamento.create({ data: { atividadeId, equipamentoId: d.id, vinculadoEmCampoPorId: ctx.usuarioId }, select: { id: true } });
  }));

  // QR: a etiqueta que já estava no equipamento, ou um número novo do contador da empresa.
  // Falha aqui não desfaz o cadastro (o escritório gera o QR pela ficha).
  let qr: string | null = null;
  let motivoQr: string | null = null;
  try {
    // QR Codes desligado: o equipamento nasce sem etiqueta — e nasce assim mesmo
    if (await temModulo(empresaId, "qrcodes")) {
      if (d.qrLido) ({ codigo: qr, motivo: motivoQr } = await usarEtiquetaLida(empresaId, d.id, d.qrLido));
      if (!qr) qr = (await gerarQrCodeEquipamento(empresaId, d.id)).codigo;
    }
  } catch (e) {
    console.error("[cadastro em campo] falha ao definir o QR do equipamento", e);
  }

  // Série: confere contra a EMPRESA inteira (o aparelho, sem sinal, só conferiu o que tinha). Só aviso.
  const repetidos = numeroSerie ? await equipamentosComSerie(empresaId, numeroSerie, d.id) : [];
  const avisos = [
    repetidos.length ? `O nº de série ${numeroSerie} já existia em ${repetidos.length === 1 ? "outro equipamento" : `${repetidos.length} equipamentos`}.` : null,
    motivoQr && qr ? `QR ${qr} gerado: ${motivoQr}.` : null,
    avisoLigacao,
  ].filter(Boolean);

  if (d.etiquetaIlegivel) await avisarEtiquetaIlegivel(ctx, d.id);

  const tiposDaEmpresa = await tiposParaCadastro(empresaId);
  const titulo = apresentarCadastro(d, tiposDaEmpresa).titulo;
  // A16: o app tinha dado um tipo sem dúvida e o técnico trocou: o tipo escolhido fica para o modelo nesta empresa.
  // Falhou: o cadastro já está gravado e segue (só não ensina)
  const ensinou = d.tipoCorrigidoDe
    ? await aprenderTipoDoModelo(empresaId, { marca: d.marca, modelo: d.modelo, tipo: d.tipo, tipoAnterior: d.tipoCorrigidoDe, usuarioId: ctx.usuarioId, equipamentoId: d.id })
      .catch((e) => { console.error("[A16] aprender o tipo do modelo", e); return false; })
    : false;
  const nomeTipo = (v: string) => tiposDaEmpresa.find((t) => t.valor === v)?.nome ?? v;
  const correcao = ensinou ? `Tipo corrigido no app: ${nomeTipo(d.tipoCorrigidoDe!)} para ${nomeTipo(d.tipo)}, vale para o modelo ${limpo(d.modelo)}.` : null;
  await prisma.osHistorico.create({
    data: {
      ordemServicoId: os.id, usuarioId: ctx.usuarioId, acao: ACAO_CADASTRO_CAMPO, criadoEm: horaDaGravacao(ctx),
      detalhes: [`${titulo}${qr ? ` · ${qr}` : ""} ${DO_APP}`, ...avisos, correcao].filter(Boolean).join(" "),
    },
  });

  return ok({
    equipamentoId: d.id, vinculoId: vinculo.id, qr, serieRepetida: repetidos.length, jaExistia: false,
    aviso: avisos.length ? `${avisos.join(" ")} Cadastro mantido. O escritório foi avisado.` : null,
  }, 201);
}
