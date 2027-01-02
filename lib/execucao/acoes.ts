/**
 * Execução da OS — AÇÕES de gravação, as mesmas para a tela da OS (rotas REST) e para o app do
 * técnico (sincronização offline). Cada ação é INCREMENTAL e idempotente: grava só o que veio, nunca
 * apaga o que já subiu e, repetida, dá o mesmo resultado (fotos/serviços com o id gerado no aparelho
 * — `clientId` — não duplicam). O técnico só CAPTURA: medição é número + unidade, sem avaliar.
 */
import { guardaPrimeiro } from "@/lib/execucao/primeiro-autor";
import { quantidadeDoCampo } from "@/lib/projetos/os-server";
import { congelarAoConcluir } from "@/lib/projetos/apontamentos-server";
import { itensDoLado } from "@/lib/checklist/lado-unidade";
import { ladosDosEquipamentos } from "@/lib/checklist/lado-unidade-server";
import { congelarModelosAoIniciar, filtroItensDosModelos, modelosDaAtividade, SELECT_ATIVIDADE_MODELO } from "@/lib/checklist/modelos-server";
import { itensDoPerfil, perfilDoTipoOs, SELECT_PERFIL_TIPO_OS } from "@/lib/os/perfil-tipo-os";
import { MSG_TEXTO_LONGO, tipoDoItem } from "@/lib/checklist/tipo";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { momentoDaConclusao, type RelogioDaConclusao } from "@/lib/os/conclusao-atividade";
import { historicoTermino, inicioDaAtividade, MSG_TERMINO_FORA, terminoValido } from "@/lib/tecnico/andamento";
import { prisma } from "@/lib/prisma";
import { espelharResposta, espelharRespostaDaAtividade } from "@/lib/formularios/modelo-novo";
import { vinculosDoTipoOs } from "@/lib/formularios/tipo-os-server";
import { vinculosDaAtividade } from "@/lib/formularios/da-atividade-server";
import { espelharChecklistDaAtividade } from "@/lib/formularios/checklist-novo";
import { WHERE_QR_NAO_CANCELADO } from "@/lib/qrcode-server";
import { travaIniciarAtividade } from "@/lib/pedido-cliente/server";
import { marcarComparecimento } from "@/lib/atendimento/prazo-server";
import { horarioDoToque } from "@/lib/tecnico/aviso-cliente";
import { TIPOS_IMAGEM } from "@/lib/anexos";
import { decodificarDataUrl, validarDataUrl } from "@/lib/anexos-server";
import { MAX_DOCUMENTO_PERGUNTA, MAX_IMAGENS_PERGUNTA, imagensDaResposta, normalizarResposta } from "@/lib/formularios/perguntas";
import { camposDoArquivo, criarComArquivo, guardar } from "@/lib/arquivos/servidor";
import { guardarFotoAtendimento } from "@/lib/arquivos/foto-atendimento";
import { carregarExecucao } from "@/lib/execucao/dados";
import { horaDaGravacao, itemDoEquipamento, marcarAtendido, travaDiaFuturo, type ContextoExecucao } from "@/lib/execucao/contexto";
import { validarAudio } from "@/lib/execucao/audio";
import { registrarFeitaAntesDaRemarcacao } from "@/lib/execucao/contexto";
import { toqueSemSinal } from "@/lib/execucao/sem-sinal";
import { itemNaFaixaDoEquipamento } from "@/lib/equipamento/temperatura";
import { alimentaCalculo, fotoDaFaixa, recalcularCalculadas } from "@/lib/execucao/faixas-server";
import { ehCalculada, grandezaDoItem } from "@/lib/checklist/faixas";
import { equipamentosDoCliente, nomeEquipamento } from "@/lib/execucao/vinculos";
import { temModulo } from "@/lib/modulos/servidor";
import { MSG_MODULO_DESLIGADO } from "@/lib/modulos/catalogo";
import { marcarItensAoConcluirUltima } from "@/lib/execucao/itens-ao-concluir";
import type { Execucao } from "@/lib/execucao/dados";
import { conclusaoDoQueViu, registrarChecklistMudou } from "@/lib/execucao/checklist-mudou";
import { registrarExigenciaNova } from "@/lib/execucao/exigencia-nova";
import { sincronizarStatusOs } from "@/lib/os/sincronizar-status";
import { semDerrubar, sincronizarOcorrenciaDaResposta } from "@/lib/pmoc-ocorrencias-auto-server";
import { erroDaAssinatura } from "@/lib/formularios/assinatura-resposta";
import { fecharPausaAoConcluir } from "@/lib/pausas/servidor";
import { PREFIXO_NAO_CONCLUIDA } from "@/lib/pausas/regras";
import { equipamentosDaOs } from "@/lib/os/galeria-server";
import { limparLegenda, MSG_EQUIPAMENTO_FORA, MSG_LEGENDA, nomeArquivoFoto, ORIGEM_GALERIA } from "@/lib/os/galeria";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { MSG_SO_CAMERA, podeGaleria } from "@/lib/tecnico/camera";
import { contarFotosGerais } from "@/lib/execucao/fotos-gerais-server";
import { FOTOS_GERAIS_MAX, msgLimiteFotosGerais } from "@/lib/tecnico/fotos-gerais";
import { MAX_FOTOS_EQUIPAMENTO_ATIVIDADE, MSG_MEDICAO_GRANDE, VALOR_MAX_MEDICAO } from "@/lib/checklist/tipo";
import { podeApagarFotoEquipamentoNoApp, podeMexerNoApp } from "@/lib/execucao/autoria";
import { MSG_SO_QUEM_LANCOU, MSG_SO_QUEM_TIROU } from "@/lib/tecnico/autoria";
import { conferirVinculos } from "@/lib/os/continuidade-server";
import { normalizarRecado, RECADO_MAX } from "@/lib/os/continuidade";
import { DO_APP, NOME_APP } from "@/lib/colaborador/app";
import { lerValorQr } from "@/lib/tecnico/qr-campo";

export type ResultadoAcao<T = Record<string, unknown>> =
  | { ok: true; status: number; dados: T }
  | { ok: false; status: number; erro: string; extra?: Record<string, unknown> };

const ok = <T>(dados: T, status = 200): ResultadoAcao<T> => ({ ok: true, status, dados });
const erro = (status: number, mensagem: string, extra?: Record<string, unknown>): ResultadoAcao<never> => ({ ok: false, status, erro: mensagem, extra });

/** Fotos por equipamento numa atividade (o app confere o mesmo antes de pôr na fila — lib/checklist/tipo) */
export const MAX_FOTOS_EQUIPAMENTO = MAX_FOTOS_EQUIPAMENTO_ATIVIDADE;
export const MAX_FOTOS_ADICIONAL = 20;
/** Fotos + documentos enviados à OS (galeria "Fotos & Anexos do serviço") */
export const MAX_ANEXOS_OS = 300;
const TAMANHO_MAX_FOTO = 5 * 1024 * 1024;
const MSG_FOTO = "Envie uma foto (JPG, PNG, WEBP ou HEIC).";
/** Maior número que cabe na coluna (DECIMAL 12,3 — o banco arredonda em 3 casas); o app confere o mesmo */
const VALOR_MAX = VALOR_MAX_MEDICAO;

const clientIdSchema = z.string().trim().min(8).max(64).regex(/^[A-Za-z0-9_-]+$/, "Equipamento não reconhecido. Atualize a tela e tente de novo.");
const ehDuplicado = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

/* ───────────────────────── Checklist ───────────────────────── */

export const respostaSchema = z.object({
  status: z.enum(["OK", "ATENCAO", "NAO_SE_APLICA"]).nullable().optional(),
  observacao: z.string().max(2000, "Observação com no máximo 2.000 caracteres.").nullable().optional(),
  valor: z.number({ invalid_type_error: "Informe um número." }).finite("Informe um número.").nullable().optional(),
  unidade: z.string().trim().max(20, "Unidade com no máximo 20 caracteres.").nullable().optional(),
  /**
   * Varredura do app (22/12): o desmarcar (status null) diz o que desmarca. Com dois técnicos no mesmo equipamento,
   * o toque de quem via a resposta antiga não apaga a que o outro marcou depois.
   */
  de: z.enum(["OK", "ATENCAO", "NAO_SE_APLICA"]).optional(),
}).strict().refine((d) => d.status !== undefined || d.observacao !== undefined || d.valor !== undefined || d.unidade !== undefined, "Nada para gravar.");
export type RespostaEntrada = z.infer<typeof respostaSchema>;

/**
 * Responde UM item do checklist de UM equipamento. Só muda o que veio (a observação não apaga o
 * status e vice-versa). Item de MEDIÇÃO: número + unidade (padrão = a do item), ou "Não se aplica";
 * OK/Atenção não valem para medição (o técnico não avalia o valor).
 */
export async function responderItem(ctx: ContextoExecucao, itemId: string, d: RespostaEntrada) {
  const vinculo = ctx.vinculo!;
  const item = await itemDoEquipamento(ctx.empresaId, ctx.atividade.id, vinculo.equipamento, itemId, ctx.canal);
  if (!item) return erro(400, "Este item não é do checklist deste equipamento.");

  const medicao = item.tipoResposta === "MEDICAO";
  // T2 (12): texto longo — a resposta é o texto (na observação) ou "Não se aplica"; OK/Atenção não valem
  if (tipoDoItem(item) === "TEXTO_LONGO" && (d.status === "OK" || d.status === "ATENCAO")) return erro(400, MSG_TEXTO_LONGO);
  const grandeza = grandezaDoItem(item);
  // ΔT e afins: o app calcula a partir das leituras; ninguém digita (a observação continua livre)
  if (ehCalculada(grandeza) && (d.valor !== undefined || d.status !== undefined || d.unidade !== undefined)) {
    return erro(400, "Este valor é calculado a partir das outras medições.");
  }
  let { status, valor, unidade } = d;
  if (medicao) {
    if (status === "OK" || status === "ATENCAO") return erro(400, "Item de medição: informe o número (ou “Não se aplica”).");
    if (valor !== undefined && valor !== null) {
      if (Math.abs(valor) > VALOR_MAX) return erro(400, MSG_MEDICAO_GRANDE);
      status = null; // mediu: deixa de ser "Não se aplica"
    }
    if (status === "NAO_SE_APLICA") valor = null;
  } else if ((valor !== undefined && valor !== null) || (unidade !== undefined && unidade !== null)) {
    return erro(400, "Este item não é de medição.");
  } else {
    valor = undefined; unidade = undefined;
  }
  if (unidade !== undefined) unidade = unidade?.trim() || null;

  const atividadeId = ctx.atividade.id;
  const equipamentoId = vinculo.equipamento.id;
  const observacao = d.observacao === undefined ? undefined : (d.observacao ?? "").trim() || null;
  const atual = await prisma.checklistResposta.findUnique({
    where: { atividadeId_equipamentoId_itemId: { atividadeId, equipamentoId, itemId } },
    select: { unidade: true, valor: true, status: true, respondidoPorId: true, primeiroPorId: true },
  });
  // Desmarcar o que já não está lá (outro técnico mudou a resposta depois): não apaga a resposta dele
  if (status === null && d.de && atual && atual.status !== d.de) status = undefined;
  if (status === undefined && observacao === undefined && valor === undefined && unidade === undefined && d.de) {
    const r = await prisma.checklistResposta.findUnique({
      where: { atividadeId_equipamentoId_itemId: { atividadeId, equipamentoId, itemId } },
      select: { itemId: true, status: true, observacao: true, valor: true, unidade: true, foraDaFaixa: true },
    });
    return ok({ ...r!, valor: r!.valor === null ? null : r!.valor.toNumber(), feito: vinculo.feito });
  }
  // Mediu sem dizer a unidade: fica a que já estava, senão a padrão do item
  if (medicao && valor !== undefined && valor !== null && unidade === undefined) unidade = atual?.unidade ?? item.unidade ?? null;
  // A faixa do momento, na unidade da resposta (o relatório continua fiel se a faixa mudar depois)
  const faixa = medicao && (valor !== undefined || unidade !== undefined)
    ? fotoDaFaixa(itemNaFaixaDoEquipamento(item, vinculo.equipamento), valor !== undefined ? valor : atual?.valor?.toNumber() ?? null, unidade !== undefined ? unidade : atual?.unidade ?? item.unidade ?? null)
    : {};

  const agora = horaDaGravacao(ctx);
  const r = await prisma.checklistResposta.upsert({
    where: { atividadeId_equipamentoId_itemId: { atividadeId, equipamentoId, itemId } },
    create: {
      empresaId: ctx.empresaId, atividadeId, equipamentoId, itemId, textoItem: item.texto,
      status: status ?? null, observacao: observacao ?? null, valor: valor ?? null, unidade: unidade ?? null, ...faixa,
      respondidoPorId: ctx.usuarioId, respondidoEm: agora,
    },
    update: {
      ...(status !== undefined && { status }),
      ...(observacao !== undefined && { observacao }),
      ...(valor !== undefined && { valor }),
      ...(unidade !== undefined && { unidade }),
      ...faixa,
      textoItem: item.texto, respondidoPorId: ctx.usuarioId, respondidoEm: agora, ...guardaPrimeiro(atual, ctx.usuarioId),
    },
    select: { itemId: true, status: true, observacao: true, valor: true, unidade: true, foraDaFaixa: true },
  });
  if (r.status || r.observacao || r.valor !== null) await marcarAtendido(vinculo, horaDaGravacao(ctx));
  // Insuflamento, retorno (ou água): o ΔT do equipamento se refaz
  const calculadas = alimentaCalculo(grandeza) && (valor !== undefined || status !== undefined || unidade !== undefined)
    ? await recalcularCalculadas({ empresaId: ctx.empresaId, atividadeId, equipamentoId, tipoEquipamentoId: vinculo.equipamento.tipoEquipamentoId, usuarioId: ctx.usuarioId })
    : [];
  // PMOC: a "Atenção" (ou a medição fora da faixa) em equipamento coberto por plano vigente vira ocorrência; a
  // resposta corrigida desfaz a que o escritório ainda não viu (o mesmo para o ΔT que se refez)
  for (const id of [itemId, ...calculadas.map((c) => c.itemId)])
    await semDerrubar("resposta", () => sincronizarOcorrenciaDaResposta({ empresaId: ctx.empresaId, atividadeId, equipamentoId, itemId: id, usuarioId: ctx.usuarioId, canal: ctx.canal }));
  // Formulários, modelo único: com a cópia feita, o checklist da atividade se refaz no modelo novo
  await espelharChecklistDaAtividade(prisma, ctx.empresaId, atividadeId);
  return ok({ ...r, valor: r.valor === null ? null : r.valor.toNumber(), feito: vinculo.feito, ...(calculadas.length && { calculadas }) });
}

/** Observação em ÁUDIO de um item (null tira o áudio). Vale como a observação do item. */
export async function gravarAudio(ctx: ContextoExecucao, itemId: string, dataUrl: string | null) {
  const vinculo = ctx.vinculo!;
  const item = await itemDoEquipamento(ctx.empresaId, ctx.atividade.id, vinculo.equipamento, itemId, ctx.canal);
  if (!item) return erro(400, "Este item não é do checklist deste equipamento.");
  let audioUrl: string | null = null;
  if (dataUrl !== null) {
    const v = validarAudio(dataUrl);
    if (!v.ok) return erro(400, v.erro);
    audioUrl = v.dataUrl;
  }
  const atividadeId = ctx.atividade.id;
  const equipamentoId = vinculo.equipamento.id;
  const chave = { atividadeId_equipamentoId_itemId: { atividadeId, equipamentoId, itemId } };
  const atual = await prisma.checklistResposta.findUnique({ where: chave, select: { respondidoPorId: true, primeiroPorId: true } });
  const r = await prisma.checklistResposta.upsert({
    where: chave,
    create: {
      empresaId: ctx.empresaId, atividadeId, equipamentoId, itemId, textoItem: item.texto, audioUrl,
      respondidoPorId: ctx.usuarioId, respondidoEm: horaDaGravacao(ctx),
    },
    update: { audioUrl, respondidoPorId: ctx.usuarioId, respondidoEm: horaDaGravacao(ctx), ...guardaPrimeiro(atual, ctx.usuarioId) },
    select: { id: true, itemId: true },
  });
  if (audioUrl) await marcarAtendido(vinculo, horaDaGravacao(ctx));
  await espelharChecklistDaAtividade(prisma, ctx.empresaId, atividadeId);
  return ok({ itemId: r.itemId, audioId: audioUrl ? r.id : null, feito: vinculo.feito });
}

/**
 * "TUDO OK": marca como OK, num toque, os itens ATIVOS do checklist (OK/Atenção/N.A.) que ainda
 * estão SEM resposta. O que já foi respondido (inclusive Atenção) fica como está; medição não entra
 * (precisa do número).
 */
export async function tudoOk(ctx: ContextoExecucao, vistos?: readonly string[]) {
  const vinculo = ctx.vinculo!;
  const tipoId = vinculo.equipamento.tipoEquipamentoId;
  if (!tipoId) return erro(400, "Este equipamento não tem tipo: não há checklist para marcar.");
  const atividadeId = ctx.atividade.id;
  const equipamentoId = vinculo.equipamento.id;
  // D10: só os itens do modelo desta atividade (o do tipo da OS, senão o geral; congelado se ela já começou)
  const atividade = await prisma.atividadeOs.findFirst({ where: { id: atividadeId, empresaId: ctx.empresaId }, select: { ...SELECT_ATIVIDADE_MODELO, tipoOs: { select: SELECT_PERFIL_TIPO_OS } } });
  const modelos = atividade ? await modelosDaAtividade(atividade, [tipoId]) : new Map([[tipoId, null]]);
  const [itensDosModelos, lados, respostas] = await Promise.all([
    // `vistos`: os itens que o toque marcou no aparelho. O que o escritório tirou depois entra (o técnico conferiu), e o
    // que entrou depois fica sem resposta (ninguém olhou)
    prisma.checklistTipoItem.findMany({ where: vistos ? { empresaId: ctx.empresaId, tipoEquipamentoId: tipoId, id: { in: [...vistos] }, tipoResposta: "OK_ATENCAO_NA" } : { ...filtroItensDosModelos(ctx.empresaId, modelos), tipoResposta: "OK_ATENCAO_NA" }, select: { id: true, texto: true, tipoResposta: true, formatoResposta: true } }),
    // VRF e multi-split: só os itens desta unidade (o que a tela mostra)
    ladosDosEquipamentos(ctx.empresaId, [equipamentoId]),
    prisma.checklistResposta.findMany({ where: { atividadeId, equipamentoId }, select: { itemId: true, status: true, respondidoPorId: true, primeiroPorId: true } }),
  ]);
  // T2 (8): com as abas Antes/Depois, "Foto antes"/"Foto depois" não estão no checklist: o "Tudo normal" não os marca
  // T2 (12): o texto longo precisa do texto do técnico: o "Tudo normal" não o responde
  const itens = itensDoLado(itensDoPerfil(itensDosModelos, perfilDoTipoOs(atividade?.tipoOs)), lados.get(equipamentoId)).filter((i) => tipoDoItem(i) === "OK_ATENCAO_NA");
  const comStatus = new Set(respostas.filter((r) => r.status).map((r) => r.itemId));
  const marcar = itens.filter((i) => !comStatus.has(i.id));
  const gravadas = new Map(respostas.map((r) => [r.itemId, r]));
  const agora = horaDaGravacao(ctx);
  await prisma.$transaction(marcar.map((i) => prisma.checklistResposta.upsert({
    where: { atividadeId_equipamentoId_itemId: { atividadeId, equipamentoId, itemId: i.id } },
    create: { empresaId: ctx.empresaId, atividadeId, equipamentoId, itemId: i.id, textoItem: i.texto, status: "OK", respondidoPorId: ctx.usuarioId, respondidoEm: agora },
    update: { status: "OK", textoItem: i.texto, respondidoPorId: ctx.usuarioId, respondidoEm: agora, ...guardaPrimeiro(gravadas.get(i.id), ctx.usuarioId) },
  })));
  if (marcar.length) await marcarAtendido(vinculo, horaDaGravacao(ctx));
  if (marcar.length) await espelharChecklistDaAtividade(prisma, ctx.empresaId, atividadeId);
  return ok({ marcados: marcar.map((i) => i.id), feito: vinculo.feito });
}

/* ───────────────────────── Formulário do tipo (Etapa 1) ───────────────────────── */

export const formularioSchema = z.object({
  formularioId: z.string().min(1),
  campoId: z.string().min(1),
  resposta: z.string().max(5000).nullable().optional(),
  arquivoUrl: z.string().nullable().optional(),
}).strict().refine((d) => d.resposta !== undefined || d.arquivoUrl !== undefined, "Nada para gravar.");

/**
 * SEG-23 (varredura de segurança 18/12): o texto é um endereço (http, data, javascript, blob..., "//" ou um caminho
 * "/..."). Fora do campo FOTO, `arquivoUrl` só leva texto: o relatório mostra a assinatura como imagem, e um endereço
 * ali faria o navegador do cliente buscar a imagem fora (rastreio) ou chamar uma rota do próprio sistema.
 */
export const pareceEndereco = (v: string) =>
  /^\s*(?:(?:https?|data|javascript|vbscript|blob|ftp|file|wss?|mailto|tel|cid):|\/|\\)/i.test(v);

/** A resposta de uma pergunta conferida pelo tipo dela: texto formatado, foto, imagens e documento como arquivo */
function conferirResposta(tipo: string, d: { resposta?: string | null; arquivoUrl?: string | null }): ResultadoAcao<{ resposta: string | null | undefined; arquivoUrl: string | null | undefined }> {
  let arquivoUrl = d.arquivoUrl;
  let resposta = d.resposta;
  // Tipos novos (modelo único): texto conferido e formatado; imagens e documento conferidos como arquivo
  if (resposta && ["TELEFONE", "EMAIL", "HORA", "MOEDA"].includes(tipo)) {
    const n = normalizarResposta(tipo, resposta);
    if (!n.ok) return erro(400, n.erro);
    resposta = n.valor;
  }
  if (arquivoUrl && tipo === "MULTIPLAS_IMAGENS") {
    const imagens = imagensDaResposta(arquivoUrl);
    if (!arquivoUrl.trim().startsWith("[") || !imagens.length || imagens.length > MAX_IMAGENS_PERGUNTA) return erro(400, `Envie de 1 a ${MAX_IMAGENS_PERGUNTA} imagens.`);
    const conferidas: string[] = [];
    for (const img of imagens) {
      const v = validarDataUrl(img, "foto.jpg", { tipos: TIPOS_IMAGEM, tamanhoMax: TAMANHO_MAX_FOTO, mensagemTipo: MSG_FOTO });
      if (!v.ok) return erro(400, v.erro);
      conferidas.push(v.arquivo.conteudo);
    }
    arquivoUrl = JSON.stringify(conferidas);
  } else if (arquivoUrl && tipo === "DOCUMENTO") {
    const v = validarDataUrl(arquivoUrl, resposta || "documento.pdf", { tipos: ["application/pdf", ...TIPOS_IMAGEM], tamanhoMax: MAX_DOCUMENTO_PERGUNTA, mensagemTipo: "Envie um PDF ou uma imagem." });
    if (!v.ok) return erro(400, v.erro);
    arquivoUrl = v.arquivo.conteudo;
  } else if (arquivoUrl && tipo === "FOTO") {
    const v = validarDataUrl(arquivoUrl, "foto.jpg", { tipos: TIPOS_IMAGEM, tamanhoMax: TAMANHO_MAX_FOTO, mensagemTipo: MSG_FOTO });
    if (!v.ok) return erro(400, v.erro);
    arquivoUrl = v.arquivo.conteudo;
  } else if (arquivoUrl && tipo === "ASSINATURA" && /^data:/i.test(arquivoUrl)) {
    // o desenho do quadro: só PNG de verdade, conferido pelos bytes e pelo tamanho
    const falha = erroDaAssinatura(arquivoUrl);
    if (falha) return erro(400, falha);
  } else if (arquivoUrl && (arquivoUrl.length > 300 || pareceEndereco(arquivoUrl))) {
    // SEG-23: fora daqui, o campo guarda texto (o app antigo manda só o nome de quem assina); um endereço ali vira a
    // imagem da assinatura no relatório do cliente, carregada de fora (rastreio)
    return erro(400, "Valor inválido para este campo. Confira o campo.");
  }
  return ok({ resposta, arquivoUrl });
}

/**
 * Responde UM campo do formulário do tipo (tipo de OS × tipo de equipamento) para ESTE equipamento.
 * Só o campo enviado muda, só neste equipamento (nada é replicado para outro do mesmo tipo).
 */
export async function responderFormulario(ctx: ContextoExecucao, d: z.infer<typeof formularioSchema>) {
  const vinculo = ctx.vinculo!;
  const atividadeId = ctx.atividade.id;
  const equipamentoId = vinculo.equipamento.id;
  const { formularioId, campoId } = d;
  // O formulário precisa ser o deste tipo de equipamento neste tipo de OS (ou já ter resposta aqui)
  // Formulários, modelo único: o vínculo do modelo novo; sem a cópia feita, o de form_type_mappings
  const mapeado = vinculo.equipamento.tipoEquipamentoId
    ? (await vinculosDaAtividade(ctx.empresaId, atividadeId, ctx.atividade.tipoOsId, [vinculo.equipamento.tipoEquipamentoId])).some((v) => v.formularioId === formularioId)
    : false;
  const campo = await prisma.formularioCampo.findFirst({ where: { id: campoId, formularioId, formulario: { empresaId: ctx.empresaId } }, select: { id: true, tipo: true, ativo: true } });
  const ja = await prisma.respostaFormularioEquipamento.findFirst({ where: { atividadeId, equipamentoId, campoId }, select: { id: true } });
  if (!campo || (!mapeado && !ja) || (!campo.ativo && !ja)) return erro(400, "Este campo não é do formulário deste equipamento.");

  const valor = conferirResposta(campo.tipo, d);
  if (!valor.ok) return valor;
  const { resposta, arquivoUrl } = valor.dados;

  const agora = horaDaGravacao(ctx);
  // Grava na tabela de hoje (o relatório, o PMOC e o desempenho leem dela) e, com a cópia feita, no modelo novo
  const r = await prisma.$transaction(async (tx) => {
    const gravada = await tx.respostaFormularioEquipamento.upsert({
    where: { atividadeId_equipamentoId_campoId: { atividadeId, equipamentoId, campoId } },
    create: {
      empresaId: ctx.empresaId, atividadeId, equipamentoId, formularioId, campoId,
      resposta: resposta ?? null, arquivoUrl: arquivoUrl ?? null, respondidoPorId: ctx.atividade.tecnicoId, respondidoEm: agora,
    },
    update: {
      ...(resposta !== undefined && { resposta }),
      ...(arquivoUrl !== undefined && { arquivoUrl }),
      respondidoPorId: ctx.atividade.tecnicoId, respondidoEm: agora,
    },
    select: { id: true, campoId: true, resposta: true, arquivoUrl: true, respondidoEm: true },
    });
    await espelharResposta(tx, ctx.empresaId, { ...gravada, atividadeId, equipamentoId, formularioId, usuarioId: ctx.usuarioId });
    return { campoId: gravada.campoId, resposta: gravada.resposta, arquivoUrl: gravada.arquivoUrl };
  });
  if ((r.resposta ?? "").trim() || r.arquivoUrl) await marcarAtendido(vinculo, horaDaGravacao(ctx));
  return ok({ ...r, feito: vinculo.feito });
}

/**
 * Responde UM campo do formulário vinculado ao TIPO DE OS: uma vez por atividade, sem equipamento. Vale o formulário
 * vinculado ao tipo desta atividade ou o que já tem resposta nela.
 */
export async function responderFormularioDaAtividade(ctx: ContextoExecucao, d: z.infer<typeof formularioSchema>) {
  const { formularioId, campoId } = d;
  const atividadeId = ctx.atividade.id;
  const [vinculos, campo, ja] = await Promise.all([
    vinculosDoTipoOs(ctx.empresaId, ctx.atividade.tipoOsId),
    prisma.formularioCampo.findFirst({ where: { id: campoId, formularioId, formulario: { empresaId: ctx.empresaId } }, select: { id: true, tipo: true, ativo: true, formulario: { select: { ativo: true } } } }),
    prisma.atividadeResposta.findFirst({ where: { atividadeId, formularioId, atividade: { empresaId: ctx.empresaId } }, select: { id: true } }),
  ]);
  const vinculado = vinculos.some((v) => v.formularioId === formularioId) && campo?.formulario.ativo;
  if (!campo || (!vinculado && !ja)) return erro(400, "Este campo não é do formulário desta atividade.");
  if (!campo.ativo && !(await prisma.atividadeResposta.findFirst({ where: { atividadeId, campoId, atividade: { empresaId: ctx.empresaId } }, select: { id: true } }))) return erro(400, "Este campo não é do formulário desta atividade.");
  const valor = conferirResposta(campo.tipo, d);
  if (!valor.ok) return valor;
  const { resposta, arquivoUrl } = valor.dados;
  const quem = { respondidoEm: horaDaGravacao(ctx), respondidoPorId: ctx.usuarioId };
  const r = await prisma.$transaction(async (tx) => {
    const gravada = await tx.atividadeResposta.upsert({
      where: { atividadeId_campoId: { atividadeId, campoId } },
      create: { atividadeId, campoId, formularioId, resposta: resposta ?? null, arquivoUrl: arquivoUrl ?? null, ...quem },
      update: { ...(resposta !== undefined && { resposta }), ...(arquivoUrl !== undefined && { arquivoUrl }), ...quem },
      select: { id: true, resposta: true, arquivoUrl: true },
    });
    await espelharRespostaDaAtividade(tx, ctx.empresaId, { ...gravada, atividadeId, formularioId, campoId, respondidoEm: quem.respondidoEm, usuarioId: ctx.usuarioId });
    return gravada;
  });
  return ok({ formularioId, campoId, resposta: r.resposta, arquivoUrl: r.arquivoUrl });
}

/* ───────────────────────── Fotos do equipamento ───────────────────────── */

export const fotoSchema = z.object({
  dataUrl: z.string().min(30),
  itemId: z.string().min(1).nullable().optional(),
  momento: z.enum(["ANTES", "DEPOIS"]).nullable().optional(),
  clientId: clientIdSchema.optional(),
  /** Item 9 (A33): a foto do problema da situação (Atenção/Parado) — do equipamento, sem item e sem antes/depois */
  problema: z.boolean().optional(),
}).strict().refine((d) => !(d.itemId && d.momento), "Foto de item não tem antes/depois.")
  .refine((d) => !(d.problema && (d.itemId || d.momento)), "A foto do problema não é de item nem de antes/depois.");
export type FotoEntrada = z.infer<typeof fotoSchema>;

/** Uma foto DESTE equipamento (antes/depois, de um item ou geral). Reenviar o mesmo `clientId` não duplica. */
export async function adicionarFoto(ctx: ContextoExecucao, d: FotoEntrada) {
  const vinculo = ctx.vinculo!;
  const atividadeId = ctx.atividade.id;
  const equipamentoId = vinculo.equipamento.id;
  const select = { id: true, itemId: true, momento: true, clientId: true, criadoEm: true } as const;
  if (d.clientId) {
    const ja = await prisma.fotoAtendimento.findUnique({ where: { clientId: d.clientId }, select: { ...select, atividadeId: true, equipamentoId: true, empresaId: true } });
    if (ja) {
      if (ja.empresaId !== ctx.empresaId || ja.atividadeId !== atividadeId || ja.equipamentoId !== equipamentoId) return erro(409, "Esta foto já está em outro atendimento. Tire outra.");
      const { atividadeId: _a, equipamentoId: _e, empresaId: _p, ...foto } = ja;
      return ok({ ...foto, feito: vinculo.feito });
    }
  }
  const itemId = d.itemId ?? null;
  if (itemId && !(await itemDoEquipamento(ctx.empresaId, atividadeId, vinculo.equipamento, itemId, ctx.canal)))
    return erro(400, "Este item não é do checklist deste equipamento.");
  const v = validarDataUrl(d.dataUrl, "foto.jpg", { tipos: TIPOS_IMAGEM, tamanhoMax: TAMANHO_MAX_FOTO, mensagemTipo: MSG_FOTO });
  if (!v.ok) return erro(400, v.erro);
  const ja = await prisma.fotoAtendimento.count({ where: { atividadeId, equipamentoId } });
  if (ja >= MAX_FOTOS_EQUIPAMENTO) return erro(400, `Limite de ${MAX_FOTOS_EQUIPAMENTO} fotos por equipamento nesta atividade.`);
  // Fotos fora do banco (b): a foto nova vai para o armazenamento de arquivos, com a miniatura; o banco guarda só a
  // chave. Sem armazenamento (ou se ele falhar agora), segue no banco como antes, marcada como pendente.
  const guardada = await guardarFotoAtendimento(ctx.empresaId, decodificarDataUrl(v.arquivo.conteudo) ?? new Uint8Array());
  if (!guardada) return erro(400, MSG_FOTO);
  try {
    // Se a linha não for criada, os arquivos recém-enviados são apagados (nada fica órfão no armazenamento)
    const foto = await criarComArquivo(guardada.guardados, () => prisma.fotoAtendimento.create({
      data: {
        empresaId: ctx.empresaId, atividadeId, equipamentoId, itemId, momento: d.momento ?? null, clientId: d.clientId ?? null,
        ...guardada.campos, criadoPorId: ctx.usuarioId, criadoEm: horaDaGravacao(ctx), ...(d.problema && { problema: true }),
      },
      select,
    }));
    // Item 9: a foto do problema é da situação, que não marca o equipamento como atendido (o mesmo no aparelho)
    if (!d.problema) await marcarAtendido(vinculo, horaDaGravacao(ctx));
    // PMOC: a foto do item vai junto para a ocorrência automática (enquanto o escritório não mexeu nela)
    if (itemId) await semDerrubar("foto", () => sincronizarOcorrenciaDaResposta({ empresaId: ctx.empresaId, atividadeId, equipamentoId, itemId, usuarioId: ctx.usuarioId, canal: ctx.canal }));
    // a foto do item vai para "arquivos" da resposta no modelo novo
    if (itemId) await espelharChecklistDaAtividade(prisma, ctx.empresaId, atividadeId);
    return ok({ ...foto, feito: vinculo.feito }, 201);
  } catch (e) {
    if (ehDuplicado(e) && d.clientId) return adicionarFoto(ctx, d); // enviada em paralelo: devolve a que ficou
    throw e;
  }
}

/**
 * Tira UMA foto (por id ou pelo id do aparelho), com a atividade aberta. Nada mais é apagado. N8: pelo app, só quem
 * tirou (o escritório segue com a permissão da OS).
 */
export async function removerFoto(ctx: ContextoExecucao, ref: { fotoId?: string; clientId?: string }) {
  if (!ref.fotoId && !ref.clientId) return erro(400, "Diga qual foto.");
  const onde = { atividadeId: ctx.atividade.id, empresaId: ctx.empresaId, ...(ref.fotoId ? { id: ref.fotoId } : { clientId: ref.clientId }) };
  const autores = await prisma.fotoAtendimento.findMany({ where: onde, select: { criadoPorId: true } });
  if (autores.some((f) => !podeApagarFotoEquipamentoNoApp(ctx, f.criadoPorId))) return erro(403, MSG_SO_QUEM_TIROU);
  const deItem = await prisma.fotoAtendimento.findMany({ where: { ...onde, itemId: { not: null } }, select: { equipamentoId: true, itemId: true } });
  const { count } = await prisma.fotoAtendimento.deleteMany({ where: onde });
  // PMOC: a ocorrência automática do item acompanha (a foto que sobrou, ou nenhuma)
  for (const f of deItem)
    await semDerrubar("foto", () => sincronizarOcorrenciaDaResposta({ empresaId: ctx.empresaId, atividadeId: ctx.atividade.id, equipamentoId: f.equipamentoId, itemId: f.itemId!, usuarioId: ctx.usuarioId, canal: ctx.canal }));
  if (deItem.length) await espelharChecklistDaAtividade(prisma, ctx.empresaId, ctx.atividade.id);
  // Pelo id do aparelho, "não achei" = já foi tirada (repetir não é erro)
  if (!count && ref.fotoId) return erro(404, "Foto não encontrada. Atualize a página.");
  return ok({ removidas: count });
}

/* ───────────────────────── Foto do serviço (galeria da OS) ───────────────────────── */

export const fotoOsSchema = z.object({
  dataUrl: z.string().min(30),
  /** Equipamento DA OS a que a foto se refere; null = "Geral da OS" (escolha obrigatória: o campo tem de vir) */
  equipamentoId: z.string().min(1).nullable(),
  // T2 (20): a legenda é opcional (a foto primeiro, a classificação depois); quando vem, de 2 a 200 caracteres
  legenda: z.string().refine((v) => !v.trim() || !!limparLegenda(v), MSG_LEGENDA).nullable().optional(),
  clientId: clientIdSchema.optional(),
  /** T2 (20): escolhida da GALERIA do celular (ausente = câmera) e quando foi tirada (EXIF, senão a data do arquivo) */
  origem: z.literal(ORIGEM_GALERIA).optional(),
  tiradaEm: z.string().datetime({ offset: true }).nullable().optional(),
}).strict().refine((d) => !d.tiradaEm || d.origem === ORIGEM_GALERIA, "Data original só vale para foto da galeria.");

/**
 * Foto do serviço tirada no app (fora do checklist): vai para "Fotos & Anexos do serviço" da OS
 * com a referência (equipamento da OS ou Geral) e a legenda. Reenviar o mesmo `clientId` não duplica.
 */
export async function adicionarFotoOs(ctx: ContextoExecucao, d: z.infer<typeof fotoOsSchema>) {
  const osId = ctx.atividade.ordemServico.id;
  const select = { id: true, clientId: true, equipamentoId: true, legenda: true } as const;
  if (d.clientId) {
    const ja = await prisma.osAnexo.findUnique({ where: { clientId: d.clientId }, select: { ...select, ordemServicoId: true, atividadeId: true } });
    if (ja) {
      if (ja.ordemServicoId !== osId || ja.atividadeId !== ctx.atividade.id) return erro(409, "Esta foto já está em outro atendimento. Tire outra.");
      const { ordemServicoId: _o, atividadeId: _a, ...foto } = ja;
      return ok(foto);
    }
  }
  const legenda = limparLegenda(d.legenda ?? "");
  const config = await carregarConfigApp(ctx.empresaId);
  // T2 (20) e P-06: a foto da galeria é recusada só onde a regra do app (`podeGaleria`) manda só a câmera: a do
  // equipamento com "Foto somente pela câmera" ligado. A foto geral da OS aceita a galeria sempre
  if (d.origem === ORIGEM_GALERIA && !podeGaleria(config, d.equipamentoId ? "equipamento" : "geralOs")) return erro(400, MSG_SO_CAMERA);
  // T2: o limite de fotos GERAIS por OS (da empresa); a foto do equipamento não conta
  if (!d.equipamentoId && (await contarFotosGerais(osId)) >= config.fotosGeraisLimite) return erro(400, msgRecusaGeral(config.fotosGeraisLimite));
  let referencia = "Geral da OS";
  if (d.equipamentoId) {
    const eq = (await equipamentosDaOs(ctx.empresaId, osId)).find((e) => e.id === d.equipamentoId);
    if (!eq) return erro(400, MSG_EQUIPAMENTO_FORA);
    referencia = eq.titulo;
  }
  const v = validarDataUrl(d.dataUrl, nomeArquivoFoto(legenda ?? referencia, d.clientId ?? Date.now().toString(36)), { tipos: TIPOS_IMAGEM, tamanhoMax: TAMANHO_MAX_FOTO, mensagemTipo: MSG_FOTO });
  if (!v.ok) return erro(400, v.erro);
  if ((await prisma.osAnexo.count({ where: { ordemServicoId: osId } })) >= MAX_ANEXOS_OS) return erro(400, `Limite de ${MAX_ANEXOS_OS} fotos e documentos por OS.`);
  // ARQUIVOS FORA DO BANCO: envia e confere (só quando vai mesmo criar); sem armazenamento ou com falha, fica no
  // banco, marcado para migrar. A fila do app não muda: a resposta é a mesma.
  const g = await guardar(ctx.empresaId, "os-anexo", decodificarDataUrl(v.arquivo.conteudo) ?? new Uint8Array(), v.arquivo.tipo);
  try {
    const foto = await criarComArquivo([g.ok ? g : null], () => prisma.osAnexo.create({
      data: {
        ordemServicoId: osId, atividadeId: ctx.atividade.id, equipamentoId: d.equipamentoId, legenda,
        nome: v.arquivo.nome, tipo: v.arquivo.tipo, tamanho: v.arquivo.tamanho, ...camposDoArquivo(g, v.arquivo.conteudo),
        criadoPorId: ctx.usuarioId, clientId: d.clientId ?? null, criadoEm: horaDaGravacao(ctx),
        ...(d.origem === ORIGEM_GALERIA && { origem: ORIGEM_GALERIA, tiradaEm: d.tiradaEm ? new Date(d.tiradaEm) : null }),
      },
      select,
    }));
    const daGaleria = d.origem === ORIGEM_GALERIA ? ", da galeria do celular" : "";
    await prisma.osHistorico.create({
      data: { ordemServicoId: osId, usuarioId: ctx.usuarioId, acao: "Foto adicionada", detalhes: `${legenda ? `${legenda} — ` : ""}${referencia} (${NOME_APP}${daGaleria})`, criadoEm: horaDaGravacao(ctx) },
    });
    return ok(foto, 201);
  } catch (e) {
    if (ehDuplicado(e) && d.clientId) return adicionarFotoOs(ctx, d); // enviada em paralelo: devolve a que ficou
    throw e;
  }
}

const msgRecusaGeral = (limite: number) => `${msgLimiteFotosGerais(limite)}: a foto não entrou.`;

const refFotoOs = z.object({ id: z.string().min(1).max(64).optional(), clientId: clientIdSchema.optional() }).strict()
  .refine((r) => !!r.id !== !!r.clientId, "Diga qual foto.");
export const classificarFotosOsSchema = z.object({
  fotos: z.array(refFotoOs).min(1).max(FOTOS_GERAIS_MAX),
  /** Equipamento DA OS; null = "Geral da OS" */
  equipamentoId: z.string().min(1).nullable(),
  legenda: z.string().refine((v) => !v.trim() || !!limparLegenda(v), MSG_LEGENDA).nullable().optional(),
}).strict();

/**
 * T2: a classificação do lote, DEPOIS das fotos. As fotos da aba Fotos entram como "Geral da OS", sem legenda, assim
 * que são tiradas (nada se perde se o técnico fechar sem classificar); aqui o lote ganha, de uma vez, o equipamento e a
 * legenda. Só as fotos desta atividade; N10: só quem tirou ou o líder. Foto que não está mais lá (tirada) é ignorada.
 */
export async function classificarFotosOs(ctx: ContextoExecucao, d: z.infer<typeof classificarFotosOsSchema>) {
  const osId = ctx.atividade.ordemServico.id;
  const ids = d.fotos.flatMap((f) => (f.id ? [f.id] : []));
  const clientIds = d.fotos.flatMap((f) => (f.clientId ? [f.clientId] : []));
  const fotos = await prisma.osAnexo.findMany({
    where: { ordemServicoId: osId, atividadeId: ctx.atividade.id, OR: [{ id: { in: ids } }, { clientId: { in: clientIds } }] },
    select: { id: true, equipamentoId: true, criadoPorId: true },
  });
  if (!fotos.length) return ok({ classificadas: 0 });
  for (const f of fotos) if (!(await podeMexerNoApp(ctx, f.criadoPorId))) return erro(403, MSG_SO_QUEM_LANCOU);
  let referencia = "Geral da OS";
  if (d.equipamentoId) {
    const eq = (await equipamentosDaOs(ctx.empresaId, osId)).find((e) => e.id === d.equipamentoId);
    if (!eq) return erro(400, MSG_EQUIPAMENTO_FORA);
    referencia = eq.titulo;
  } else {
    // Voltar para "Geral" conta no limite (as que já eram gerais já contavam)
    const novas = fotos.filter((f) => f.equipamentoId).length;
    const limite = (await carregarConfigApp(ctx.empresaId)).fotosGeraisLimite;
    if (novas && (await contarFotosGerais(osId)) + novas > limite) return erro(400, `${msgLimiteFotosGerais(limite)}.`);
  }
  const legenda = limparLegenda(d.legenda ?? "");
  await prisma.osAnexo.updateMany({ where: { id: { in: fotos.map((f) => f.id) } }, data: { equipamentoId: d.equipamentoId, legenda } });
  const n = fotos.length;
  await prisma.osHistorico.create({
    data: { ordemServicoId: osId, usuarioId: ctx.usuarioId, acao: "Fotos classificadas", detalhes: `${n === 1 ? "1 foto" : `${n} fotos`}: ${legenda ? `${legenda} — ` : ""}${referencia} ${DO_APP}`, criadoEm: horaDaGravacao(ctx) },
  });
  return ok({ classificadas: n });
}

/**
 * Tira UMA foto do serviço tirada NESTA atividade (pelo id ou pelo id do aparelho), com a atividade aberta. N10: pelo
 * app, só quem tirou ou o líder da atividade.
 */
export async function removerFotoOs(ctx: ContextoExecucao, ref: { fotoId?: string; clientId?: string }) {
  if (!ref.fotoId && !ref.clientId) return erro(400, "Diga qual foto.");
  const where = { atividadeId: ctx.atividade.id, ordemServicoId: ctx.atividade.ordemServico.id, ...(ref.fotoId ? { id: ref.fotoId } : { clientId: ref.clientId }) };
  const foto = await prisma.osAnexo.findFirst({ where, select: { id: true, legenda: true, criadoPorId: true } });
  // Pelo id do aparelho, "não achei" = já foi tirada (repetir não é erro)
  if (!foto) return ref.fotoId ? erro(404, "Foto não encontrada. Atualize a página.") : ok({ removidas: 0 });
  if (!(await podeMexerNoApp(ctx, foto.criadoPorId))) return erro(403, MSG_SO_QUEM_LANCOU);
  // Só o id de volta: sem select, o delete devolve a linha inteira, com a foto (fotos fora do banco, parte b)
  await prisma.osAnexo.delete({ where: { id: foto.id }, select: { id: true } });
  await prisma.osHistorico.create({
    data: { ordemServicoId: ctx.atividade.ordemServico.id, usuarioId: ctx.usuarioId, acao: "Foto excluída", detalhes: `${foto.legenda ?? "Foto"} ${DO_APP}`, criadoEm: horaDaGravacao(ctx) },
  });
  return ok({ removidas: 1 });
}

/* ───────────────────────── Equipamento na atividade ───────────────────────── */

export const equipamentoSchema = z.object({
  feito: z.boolean().optional(),
  observacao: z.string().max(4000, "Observação com no máximo 4.000 caracteres.").nullable().optional(),
}).strict().refine((d) => d.feito !== undefined || d.observacao !== undefined, "Nada para gravar.");

/**
 * Atendido / não atendido e a observação deste equipamento na atividade. "Não atendido" não apaga
 * nada: o checklist e as fotos ficam guardados (só deixam de contar até marcar de novo).
 */
export async function marcarEquipamento(ctx: ContextoExecucao, d: z.infer<typeof equipamentoSchema>) {
  const vinculo = ctx.vinculo!;
  const { feito } = d;
  const observacao = d.observacao === undefined ? undefined : (d.observacao ?? "").trim() || null;
  const r = await prisma.atividadeEquipamento.update({
    where: { id: vinculo.id },
    data: {
      ...(feito !== undefined && { feito, feitoEm: feito ? (vinculo.feito ? undefined : horaDaGravacao(ctx)) : null }),
      ...(observacao !== undefined && { observacao }),
      // Escreveu uma observação: o equipamento passa a contar como atendido
      ...(feito === undefined && observacao && !vinculo.feito && { feito: true, feitoEm: horaDaGravacao(ctx) }),
    },
    select: { feito: true, observacao: true },
  });
  return ok(r);
}

/** Vincula equipamentos (da lista da unidade) à atividade. Só do cliente da OS e ativos; repetir não duplica. */
export async function vincularEquipamentos(ctx: ContextoExecucao, equipamentoIds: string[], op: {
  /** Incluído pelo QR lido no Meu dia: registra no histórico da OS */ origem?: "qr";
  /** A26: "Atender de novo (refazer)": estes entram mesmo já atendidos (ou em aberto) em outra atividade da OS */ refazer?: string[];
} = {}) {
  // Equipamentos desligado: recusa GRACIOSA de um vínculo NOVO (403 com o motivo). O que já está
  // vinculado continua na OS, e concluir a OS não passa por aqui — o vínculo é N:N e opcional.
  if (!(await temModulo(ctx.empresaId, "equipamentos"))) return erro(403, MSG_MODULO_DESLIGADO("equipamentos"));
  const { validos, erro: msg } = await equipamentosDoCliente(ctx.empresaId, ctx.atividade.ordemServico.clienteId, equipamentoIds);
  if (msg) return erro(400, msg);
  const ja = op.origem ? new Set((await prisma.atividadeEquipamento.findMany({ where: { atividadeId: ctx.atividade.id, equipamentoId: { in: validos } }, select: { equipamentoId: true } })).map((v) => v.equipamentoId)) : null;
  // T5: pelo app (a fila do técnico), o vínculo é "em campo" e guarda quem vinculou; pelo escritório, é previsto
  const emCampo = ctx.canal === "app" ? { vinculadoEmCampoPorId: ctx.usuarioId } : {};
  // A26: cada equipamento conta para uma atividade só; o "refazer" entra de propósito e fica marcado no vínculo
  const refazer = new Set((op.refazer ?? []).filter((id) => validos.includes(id)));
  const conf = await conferirVinculos(ctx.empresaId, ctx.atividade.ordemServico.id, ctx.atividade.id, validos, [...refazer]);
  if (!conf.ok) return erro(conf.status, conf.erro, { conflitos: conf.conflitos });
  await prisma.atividadeEquipamento.createMany({ data: validos.map((equipamentoId) => ({ atividadeId: ctx.atividade.id, equipamentoId, ...emCampo, ...(refazer.has(equipamentoId) && { refazer: true }) })), skipDuplicates: true });
  // Pelo QR do Meu dia: o escritório vê no histórico quem incluiu, o quê e em qual atividade (só o que entrou agora)
  const novos = ja ? validos.filter((id) => !ja.has(id)) : [];
  if (novos.length) {
    const eqs = await prisma.equipamento.findMany({ where: { id: { in: novos }, empresaId: ctx.empresaId }, select: { nome: true, marca: true, modelo: true } });
    await prisma.osHistorico.create({ data: {
      ordemServicoId: ctx.atividade.ordemServico.id, usuarioId: ctx.usuarioId, acao: "Equipamento incluído pelo técnico (QR Code)",
      detalhes: `"${ctx.atividade.titulo}": ${eqs.map(nomeEquipamento).join("; ")} ${DO_APP}`.slice(0, 1000), criadoEm: horaDaGravacao(ctx),
    } });
  }
  return ok({ vinculados: validos });
}

/**
 * Resolve um QR escaneado (link da etiqueta, token puro ou código QR-AAAA-NNNN) para o equipamento:
 * já vinculado à atividade → marca como atendido; ainda não → VINCULA (se for do cliente da OS e
 * estiver ativo) já como atendido. Equipamento de outro cliente nunca entra.
 */
export async function vincularPorQr(ctx: ContextoExecucao, valorLido: string) {
  const { empresaId } = ctx;
  // Ler etiqueta é do módulo QR Codes (que, pela cascata, já cai junto com Equipamentos)
  if (!(await temModulo(empresaId, "qrcodes"))) return erro(403, MSG_MODULO_DESLIGADO("qrcodes"));
  const atividadeId = ctx.atividade.id;
  const { token, codigo } = lerValorQr(valorLido);
  // Etiqueta CANCELADA (perdida/danificada) não é reconhecida
  const qrcode = await prisma.qrcode.findFirst({ where: { empresaId, ...WHERE_QR_NAO_CANCELADO, OR: [{ tokenPublico: token }, { codigo }] }, select: { equipamentoId: true } });
  if (!qrcode?.equipamentoId) return erro(404, "QR Code não reconhecido.");
  const equipamentoId = qrcode.equipamentoId;
  const eq = await prisma.equipamento.findFirst({
    where: { id: equipamentoId, empresaId },
    select: { nome: true, marca: true, modelo: true, ativo: true, unidade: { select: { clienteId: true } } },
  });
  if (!eq) return erro(404, "QR Code não reconhecido.");
  const nome = nomeEquipamento(eq);
  const vinculo = await prisma.atividadeEquipamento.findFirst({ where: { atividadeId, equipamentoId }, select: { id: true } });
  if (vinculo) {
    await prisma.atividadeEquipamento.update({ where: { id: vinculo.id }, data: { feito: true, feitoEm: horaDaGravacao(ctx) } });
    return ok({ ok: true, vinculado: false, vinculoId: vinculo.id, equipamentoId, nome });
  }
  if (eq.unidade?.clienteId !== ctx.atividade.ordemServico.clienteId) return erro(409, `O ${nome} é de outro cliente: não entra nesta OS.`);
  if (!eq.ativo) return erro(409, `O ${nome} está inativo: reative o cadastro dele para usar na OS.`);
  // A26: cada equipamento conta para uma atividade só (atender de novo é pela lista, com "Refazer")
  const conf = await conferirVinculos(empresaId, ctx.atividade.ordemServico.id, atividadeId, [equipamentoId]);
  if (!conf.ok) return erro(conf.status, conf.erro, { conflitos: conf.conflitos });
  const novo = await prisma.atividadeEquipamento.upsert({
    where: { atividadeId_equipamentoId: { atividadeId, equipamentoId } },
    create: { atividadeId, equipamentoId, feito: true, feitoEm: horaDaGravacao(ctx), ...(ctx.canal === "app" && { vinculadoEmCampoPorId: ctx.usuarioId }) },
    update: { feito: true },
    select: { id: true },
  });
  return ok({ ok: true, vinculado: true, vinculoId: novo.id, equipamentoId, nome }, 201);
}

/* ───────────────────────── Serviço adicional ───────────────────────── */

export const adicionalSchema = z.object({
  clientId: clientIdSchema.optional(),
  id: z.string().min(1).optional(),
  descricao: z.string().trim().min(3, "Descreva o serviço adicional.").max(2000, "Descrição com no máximo 2.000 caracteres."),
  equipamentoId: z.string().min(1).nullable().optional(),
}).strict();

const selectAdicional = {
  id: true, clientId: true, descricao: true, equipamentoId: true, statusCobranca: true, criadoEm: true,
  fotos: { orderBy: { criadoEm: "asc" as const }, select: { id: true, clientId: true } },
} as const;

/**
 * Depois que o escritório avalia a cobrança (cobrar / não cobrar), o serviço adicional deixa de ser
 * editável pelo app: o técnico não altera nem tira o que já tem decisão (e talvez preço) do escritório.
 */
export const MSG_ADICIONAL_AVALIADO = "O escritório já avaliou a cobrança deste serviço adicional. Para alterar ou tirar, fale com o escritório.";
const avaliado = (s: { statusCobranca: string }) => s.statusCobranca !== "A_AVALIAR";

/** Acha o serviço adicional desta atividade pelo id ou pelo id do aparelho. */
async function acharAdicional(ctx: ContextoExecucao, ref: { id?: string; clientId?: string }) {
  if (!ref.id && !ref.clientId) return null;
  return prisma.servicoAdicional.findFirst({
    where: { atividadeId: ctx.atividade.id, empresaId: ctx.empresaId, ...(ref.id ? { id: ref.id } : { clientId: ref.clientId }) },
    select: { id: true, statusCobranca: true, descricao: true, equipamentoId: true, criadoPorId: true },
  });
}

/**
 * Serviço a mais pedido na visita: entra na MESMA OS/atividade (nunca cria OS), com descrição,
 * equipamento (opcional, do cliente da OS) e fotos; sai destacado como "Adicional" no relatório e
 * fica "A avaliar" para o adm decidir a cobrança. Mesmo `clientId` = o mesmo serviço (edita). N10: pelo app, edita
 * quem lançou ou o líder da atividade (o reenvio que não muda nada passa, como na avaliação do escritório).
 */
export async function salvarAdicional(ctx: ContextoExecucao, d: z.infer<typeof adicionalSchema>) {
  if (d.equipamentoId) {
    const { erro: msg } = await equipamentosDoCliente(ctx.empresaId, ctx.atividade.ordemServico.clienteId, [d.equipamentoId]);
    if (msg) return erro(400, msg);
  }
  const existente = await acharAdicional(ctx, d);
  if (d.id && !existente) return erro(404, "Serviço adicional não encontrado. Atualize a página.");
  if (d.clientId && !existente) {
    const deOutro = await prisma.servicoAdicional.findUnique({ where: { clientId: d.clientId }, select: { id: true } });
    if (deOutro) return erro(409, "Este serviço adicional já está em outra atividade. Atualize a tela.");
  }
  const dados = { descricao: d.descricao, ...(d.equipamentoId !== undefined && { equipamentoId: d.equipamentoId }) };
  // Já avaliado pelo escritório: só passa o reenvio que não muda nada (o app repete a gravação sem prejuízo)
  const mudou = !!existente && (existente.descricao !== d.descricao || (d.equipamentoId !== undefined && existente.equipamentoId !== d.equipamentoId));
  if (existente && mudou && avaliado(existente)) return erro(409, MSG_ADICIONAL_AVALIADO);
  if (existente && mudou && !(await podeMexerNoApp(ctx, existente.criadoPorId))) return erro(403, MSG_SO_QUEM_LANCOU);
  try {
    const s = existente
      ? await prisma.servicoAdicional.update({ where: { id: existente.id }, data: dados, select: selectAdicional })
      : await prisma.servicoAdicional.create({
        data: {
          ...dados, empresaId: ctx.empresaId, ordemServicoId: ctx.atividade.ordemServico.id, atividadeId: ctx.atividade.id,
          clientId: d.clientId ?? null, criadoPorId: ctx.usuarioId, criadoEm: horaDaGravacao(ctx),
        },
        select: selectAdicional,
      });
    return ok(s, existente ? 200 : 201);
  } catch (e) {
    if (ehDuplicado(e) && d.clientId) return salvarAdicional(ctx, d);
    throw e;
  }
}

/** Tira um serviço adicional lançado por engano (atividade aberta). As fotos dele vão junto. N10: pelo app, quem lançou ou o líder. */
export async function removerAdicional(ctx: ContextoExecucao, ref: { id?: string; clientId?: string }) {
  const s = await acharAdicional(ctx, ref);
  if (!s) return ref.id ? erro(404, "Serviço adicional não encontrado. Atualize a página.") : ok({ removidos: 0 });
  if (avaliado(s)) return erro(409, MSG_ADICIONAL_AVALIADO);
  if (!(await podeMexerNoApp(ctx, s.criadoPorId))) return erro(403, MSG_SO_QUEM_LANCOU);
  await prisma.servicoAdicional.delete({ where: { id: s.id } });
  return ok({ removidos: 1 });
}

export const fotoAdicionalSchema = z.object({
  servicoId: z.string().min(1).optional(),
  servicoClientId: clientIdSchema.optional(),
  dataUrl: z.string().min(30),
  clientId: clientIdSchema.optional(),
}).strict().refine((d) => d.servicoId || d.servicoClientId, "Diga de qual serviço adicional é a foto.");

export async function fotoAdicional(ctx: ContextoExecucao, d: z.infer<typeof fotoAdicionalSchema>) {
  const s = await acharAdicional(ctx, { id: d.servicoId, clientId: d.servicoClientId });
  if (!s) return erro(404, "Serviço adicional não encontrado. Atualize a página.");
  const select = { id: true, clientId: true } as const;
  if (d.clientId) {
    const ja = await prisma.servicoAdicionalFoto.findUnique({ where: { clientId: d.clientId }, select: { ...select, servicoId: true } });
    if (ja) return ja.servicoId === s.id ? ok({ id: ja.id, clientId: ja.clientId, servicoId: s.id }) : erro(409, "Esta foto já está em outro serviço. Tire outra.");
  }
  // N10: pôr foto no serviço extra é mexer nele — pelo app, quem lançou o serviço ou o líder
  if (!(await podeMexerNoApp(ctx, s.criadoPorId))) return erro(403, MSG_SO_QUEM_LANCOU);
  const v = validarDataUrl(d.dataUrl, "foto.jpg", { tipos: TIPOS_IMAGEM, tamanhoMax: TAMANHO_MAX_FOTO, mensagemTipo: MSG_FOTO });
  if (!v.ok) return erro(400, v.erro);
  if ((await prisma.servicoAdicionalFoto.count({ where: { servicoId: s.id } })) >= MAX_FOTOS_ADICIONAL)
    return erro(400, `Limite de ${MAX_FOTOS_ADICIONAL} fotos por serviço adicional.`);
  // Fotos fora do banco (b): como a foto do atendimento, a nova vai para o armazenamento (com a miniatura) e o banco
  // guarda só a chave. Sem armazenamento (ou se ele falhar agora), segue no banco como antes, marcada como pendente.
  const guardada = await guardarFotoAtendimento(ctx.empresaId, decodificarDataUrl(v.arquivo.conteudo) ?? new Uint8Array());
  if (!guardada) return erro(400, MSG_FOTO);
  try {
    // Se a linha não for criada, os arquivos recém-enviados são apagados (nada fica órfão no armazenamento)
    const f = await criarComArquivo(guardada.guardados, () => prisma.servicoAdicionalFoto.create({
      data: { empresaId: ctx.empresaId, servicoId: s.id, ...guardada.campos, clientId: d.clientId ?? null, criadoPorId: ctx.usuarioId, criadoEm: horaDaGravacao(ctx) },
      select,
    }));
    return ok({ ...f, servicoId: s.id }, 201);
  } catch (e) {
    if (ehDuplicado(e) && d.clientId) return fotoAdicional(ctx, d);
    throw e;
  }
}

/** Tira UMA foto de serviço adicional. N10: pelo app, quem tirou, quem lançou o serviço ou o líder da atividade. */
export async function removerFotoAdicional(ctx: ContextoExecucao, ref: { fotoId?: string; clientId?: string }) {
  if (!ref.fotoId && !ref.clientId) return erro(400, "Diga qual foto.");
  const onde = { empresaId: ctx.empresaId, servico: { atividadeId: ctx.atividade.id }, ...(ref.fotoId ? { id: ref.fotoId } : { clientId: ref.clientId }) };
  // A foto é a prova do adicional: depois da avaliação do escritório, não sai pelo app
  const foto = await prisma.servicoAdicionalFoto.findFirst({ where: onde, select: { criadoPorId: true, servico: { select: { statusCobranca: true, criadoPorId: true } } } });
  if (foto && avaliado(foto.servico)) return erro(409, MSG_ADICIONAL_AVALIADO);
  if (foto && !(await podeMexerNoApp(ctx, foto.criadoPorId, foto.servico.criadoPorId))) return erro(403, MSG_SO_QUEM_LANCOU);
  const { count } = await prisma.servicoAdicionalFoto.deleteMany({ where: onde });
  if (!count && ref.fotoId) return erro(404, "Foto não encontrada. Atualize a página.");
  return ok({ removidas: count });
}

/* ───────────────────────── Andamento da atividade ───────────────────────── */

/**
 * O técnico começou: Agendada → Em andamento (as outras situações ficam como estão). `relogio`: a
 * hora do toque no aparelho — sem sinal, a fila chega depois, e o comparecimento é o da hora do toque.
 */
export async function iniciarAtividade(ctx: ContextoExecucao, relogio: { em?: string | null; agoraAparelho?: string | null } = {}) {
  if (ctx.atividade.status !== "AGENDADA") return ok({ status: ctx.atividade.status });
  // N4 (decisão do Edione): no app, a OS de dia futuro não começa (só no dia dela; o escritório não passa por aqui)
  const futuro = await travaDiaFuturo(ctx, horarioDoToque(relogio.em, Date.now(), relogio.agoraAparelho).registradoEm, relogio);
  if (futuro) return erro(409, futuro);
  // O cliente exige o pedido dele antes da execução e ele ainda não veio (nem foi liberado): não começa (lib/pedido-cliente)
  const semPedido = await travaIniciarAtividade(ctx.empresaId, ctx.atividade.id);
  if (semPedido) return erro(409, semPedido);
  // A hora do início (atividade esquecida em andamento): a do toque no aparelho, mesmo que a fila chegue depois
  const iniciadaEm = momentoDaConclusao(relogio);
  // O que já foi feito abre com as horas reais: o início não muda (o toque aceita só até 7 dias atrás)
  const { count } = await prisma.atividadeOs.updateMany({ where: { id: ctx.atividade.id, status: "AGENDADA" }, data: { status: "EM_ANDAMENTO", ...(!ctx.atividade.concluidaEm && { iniciadaEm }) } });
  if (count) {
    // Retorno: o "não atendido" que o encerramento da visita anterior escreveu não vale nesta (o motivo fica na pausa e no
    // histórico da OS). Sem isto, a OS concluía sem ninguém fazer o equipamento, e o feito saía com "precisa voltar"
    await prisma.atividadeEquipamento.updateMany({ where: { atividadeId: ctx.atividade.id, feito: false, observacao: { startsWith: PREFIXO_NAO_CONCLUIDA } }, data: { observacao: null } });
    await prisma.osHistorico.create({
      data: { ordemServicoId: ctx.atividade.ordemServico.id, usuarioId: ctx.usuarioId, acao: "Status da atividade alterado", detalhes: `"${ctx.atividade.titulo}": AGENDADA → EM_ANDAMENTO ${DO_APP}`, criadoEm: iniciadaEm },
    });
    if (toqueSemSinal(relogio)) await registrarFeitaAntesDaRemarcacao(ctx, iniciadaEm);
    // Reserva do "Cheguei": quem começou a atividade sem tocar em "Cheguei" compareceu agora
    await marcarComparecimento(prisma, ctx.atividade.ordemServico.id, horarioDoToque(relogio.em, Date.now(), relogio.agoraAparelho).registradoEm);
  }
  ctx.atividade.status = "EM_ANDAMENTO";
  // D10: congela o modelo de checklist de cada tipo de equipamento desta atividade (a OS não troca de checklist no meio)
  if (count) await congelarModelosAoIniciar(ctx.empresaId, ctx.atividade.id);
  if (count) await sincronizarStatusOs(ctx.atividade.ordemServico.id, ctx.empresaId, ctx.usuarioId, iniciadaEm);
  return ok({ status: "EM_ANDAMENTO" });
}

/**
 * OS igual ao Field (parte 14): o "Visualizado em" da atividade — a 1ª vez que o colaborador a abriu no app. Vale a hora
 * do toque no aparelho (a fila pode chegar depois, sem sinal); só a 1ª grava (as seguintes não mudam nada). Não mexe no
 * status nem no histórico: a OS mostra na atividade (components/os/ficha/editar-atividade).
 */
export async function registrarVisualizacao(ctx: ContextoExecucao, relogio: RelogioDaConclusao = {}) {
  // Só conta quem é técnico da atividade (no modo técnico o contexto já conferiu que é dele); o gestor que espia pelo
  // app não marca a atividade como vista pelo colaborador
  const { tecnicoId, restrito } = ctx.escopo;
  if (!tecnicoId || (!restrito && ctx.atividade.tecnicoId !== tecnicoId)) return ok({ gravou: false });
  const visualizadaEm = momentoDaConclusao(relogio);
  const { count } = await prisma.atividadeOs.updateMany({ where: { id: ctx.atividade.id, visualizadaEm: null }, data: { visualizadaEm } });
  return ok({ gravou: count > 0 });
}

/** A trava da conclusão (Etapa 1): pelo menos 1 atendido e cada atendido completo. */
export async function travaConclusao(empresaId: string, osId: string, atividadeId: string) {
  return recusaDaConclusao((await carregarExecucao(empresaId, osId, atividadeId))?.conclusao);
}
function recusaDaConclusao(c: Execucao["conclusao"] | undefined) {
  if (!c || c.ok) return null;
  return erro(422, c.mensagem ?? "Execução incompleta.", { pendencias: c.pendencias, semEquipamento: c.semEquipamento, ...(c.formularios && { formularios: c.formularios }) });
}

export const concluirSchema = z.object({
  resumo: z.string().trim().max(4000, "Resumo com no máximo 4.000 caracteres.").nullable().optional(),
  /** Tempo suspeito: o término real que o técnico confirmou ou corrigiu (entre o início e o toque de concluir) */
  terminoEm: z.string().datetime({ offset: true, message: "Horário de término inválido. Confira a hora." }).optional(),
  /** Projetos (O-2): na OS de obra, quanto da quantidade prevista da etapa foi executado nesta OS (opcional) */
  quantidadeObra: z.number().min(0, "Quantidade inválida. Confira o campo.").max(9_999_999, "Quantidade inválida. Confira o campo.").nullable().optional(),
  /** A26: o "Recado para a próxima equipe" (opcional; vazio = sem recado). Interno, não sai no relatório */
  recadoProxima: z.string().trim().max(RECADO_MAX, `Recado com no máximo ${RECADO_MAX} caracteres.`).nullable().optional(),
}).strict();

/**
 * Conclui a atividade com a trava da Etapa 1 (a mensagem diz o que falta, equipamento por
 * equipamento). Já concluída = nada a fazer (repetir não é erro); cancelada não conclui.
 */
export async function concluirAtividade(ctx: ContextoExecucao, d: z.infer<typeof concluirSchema>,
  /** `vistoEm`: só do app, a hora do servidor em que o retrato que o técnico viu foi lido (lib/execucao/checklist-mudou) */
  relogio?: RelogioDaConclusao & { vistoEm?: string; /** D-81: as perguntas que o aparelho cobrou e o que mais ficou sem preencher (lib/tecnico/exigencias-vistas) */ campos?: string[]; faltou?: string[] }) {
  const { atividade } = ctx;
  if (atividade.status === "CONCLUIDA") return ok({ status: "CONCLUIDA", jaEstava: true });
  if (atividade.status === "CANCELADA") return erro(409, "Atividade cancelada: não pode ser concluída. Fale com o escritório.");
  const exec = await carregarExecucao(ctx.empresaId, atividade.ordemServico.id, atividade.id);
  // Pelo app, só se cobra o checklist que o aparelho mostrou: o que mudou depois de a visita descer não segura a conclusão
  const vistoEm = ctx.canal === "app" && relogio?.vistoEm ? new Date(relogio.vistoEm) : null;
  const campos = ctx.canal === "app" ? relogio?.campos : undefined;
  const visto = exec && (vistoEm || campos) && !exec.conclusao.ok ? await conclusaoDoQueViu(ctx.empresaId, exec, vistoEm, campos) : null;
  const trava = recusaDaConclusao(visto?.conclusao ?? exec?.conclusao);
  if (trava) return trava;
  const resumo = d.resumo === undefined ? undefined : d.resumo || null;
  // A data da conclusão (Desempenho: "no prazo"): a hora do toque no aparelho, mesmo que a fila chegue depois
  const toque = momentoDaConclusao(relogio);
  // Tempo suspeito (esqueceu de concluir): vale o término que o técnico confirmou, se ficou entre o início e o toque
  // O que já foi feito: o término informado na abertura fica, mesmo concluindo dias depois
  const informado = atividade.concluidaEm ?? null;
  let concluidaEm = informado ?? toque;
  if (d.terminoEm && !informado) {
    const a = await prisma.atividadeOs.findUnique({ where: { id: atividade.id }, select: { iniciadaEm: true, dataAgendada: true } });
    if (!terminoValido(d.terminoEm, inicioDaAtividade(a ?? {}), toque)) return erro(422, MSG_TERMINO_FORA);
    concluidaEm = new Date(Math.min(new Date(d.terminoEm).getTime(), toque.getTime()));
  }
  // A26: o recado para a próxima equipe vai junto (quem conclui escreve)
  const recado = d.recadoProxima === undefined ? undefined : normalizarRecado(d.recadoProxima);
  // Dois envios juntos (dois técnicos, ou o app e o escritório): só um conclui e grava o histórico e o que vem depois
  const { count } = await prisma.atividadeOs.updateMany({
    where: { id: atividade.id, status: { notIn: ["CONCLUIDA", "CANCELADA"] } },
    data: {
      status: "CONCLUIDA", concluidaEm, ...(resumo !== undefined && { resumo }),
      ...(recado !== undefined && { recadoProxima: recado, recadoProximaPorId: recado ? ctx.usuarioId : null, recadoProximaEm: recado ? toque : null }),
    },
  });
  if (!count) {
    const agora = await prisma.atividadeOs.findUnique({ where: { id: atividade.id }, select: { status: true } });
    if (agora?.status !== "CONCLUIDA") return erro(409, "Atividade cancelada: não pode ser concluída. Fale com o escritório.");
    return ok({ status: "CONCLUIDA", jaEstava: true });
  }
  // D1: concluiu pausada (esqueceu de retomar): a pausa fecha na hora da conclusão
  await fecharPausaAoConcluir(atividade.id, concluidaEm, ctx.usuarioId);
  // Projetos (O-3): na OS de obra, o custo por hora de cada pessoa fica congelado (mudar o salário depois não muda o
  // passado). Sem travar a conclusão: se falhar, a atividade conta pelo custo de hoje até alguém Recalcular
  await congelarAoConcluir(ctx.empresaId, atividade.id, ctx.usuarioId)
    .catch((e) => { console.error("[projetos] custo por hora não congelado", e); return false; });
  await prisma.osHistorico.create({
    data: { ordemServicoId: atividade.ordemServico.id, usuarioId: ctx.usuarioId, acao: "Status da atividade alterado", detalhes: `"${atividade.titulo}": ${atividade.status} → CONCLUIDA`, criadoEm: toque },
  });
  if (d.terminoEm || informado) {
    await prisma.osHistorico.create({ data: { ordemServicoId: atividade.ordemServico.id, usuarioId: ctx.usuarioId, acao: "Horário de término informado", detalhes: `"${atividade.titulo}": ${historicoTermino(concluidaEm, toque)}`, criadoEm: toque } });
  }
  atividade.status = "CONCLUIDA";
  const daAtividade = { empresaId: ctx.empresaId, id: atividade.id, titulo: atividade.titulo, ordemServicoId: atividade.ordemServico.id, usuarioId: ctx.usuarioId };
  if (visto && vistoEm) await registrarChecklistMudou(daAtividade, visto.itens, vistoEm, toque);
  await registrarExigenciaNova(daAtividade, [...(visto?.formularios ?? []), ...(relogio?.faltou ?? [])], visto?.campos ?? [], toque);
  // F (Pronto pra janeiro 2): a última atividade aberta concluída marca os itens da OS como executados (o escritório desmarca)
  await marcarItensAoConcluirUltima(ctx.empresaId, atividade.ordemServico.id, ctx.usuarioId, concluidaEm);
  await sincronizarStatusOs(atividade.ordemServico.id, ctx.empresaId, ctx.usuarioId, toque);
  // Projetos (O-2): a quantidade executada que o técnico informou ao concluir vai para a obra (a trilha diz que veio do
  // campo). Depois da conclusão e sem travá-la: obra inativa, módulo desligado ou OS fora de obra só não registram.
  // D-80: a da OS cancelada não vai para a medição da obra
  if (d.quantidadeObra !== undefined && d.quantidadeObra !== null && !ctx.osCancelada) {
    await quantidadeDoCampo(ctx.empresaId, atividade.ordemServico.id, d.quantidadeObra, ctx.usuarioId)
      .catch((e) => { console.error("[projetos] quantidade do campo não registrada", e); return false; });
  }
  return ok({ status: "CONCLUIDA", jaEstava: false });
}

/** Resposta HTTP de uma ação (rotas REST). */
export function respostaAcao(r: ResultadoAcao<unknown>): Response {
  return r.ok ? NextResponse.json(r.dados, { status: r.status }) : NextResponse.json({ erro: r.erro, ...r.extra }, { status: r.status });
}
