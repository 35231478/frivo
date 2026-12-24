/**
 * DESPESAS DE CAMPO — lado do banco. Regras puras em lib/tecnico/despesas.ts.
 *  - app (fila offline): `lancarDespesa` (idempotente pelo clientId; com ou sem OS; só o próprio colaborador);
 *    `despesasDoColaborador` e `fotoDaDespesa` (só as dele);
 *  - escritório (Financeiro › Despesas de campo): `listarDespesas`, `aprovarDespesa` (do bolso → conta a pagar de
 *    reembolso ao colaborador, na mesma transação; pela empresa → conta a pagar JÁ PAGA na conta ou no cartão que
 *    pagou, também na mesma transação), `recusarDespesa` (motivo obrigatório),
 *    o mapa de categorias e as despesas de uma OS (o custo fica na OS);
 *  - sino: as pendentes.
 */
import { MSG_DESPESA_PROPRIA } from "@/lib/despesas-campo/acesso";
import { ignorarAcento } from "@/lib/busca-sem-acento";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { escopoDaSessao } from "@/lib/tecnico/escopo";
import { prisma } from "@/lib/prisma";
import { identificarTipo, TIPOS_IMAGEM } from "@/lib/anexos";
import { decodificarDataUrl, validarDataUrl } from "@/lib/anexos-server";
import { apagarNuncaReferenciado, camposDoArquivo, criarComArquivo, guardar, type LinhaArquivo } from "@/lib/arquivos/servidor";
import { sha256Hex } from "@/lib/arquivos/chave";
import { chaveDiaBR, chaveHojeBR, diaCivilDeChave, chaveDiaCivil, horaBR, periodoDiaCivil } from "@/lib/fuso";
import { ligarAoReembolso, configDaEmpresa, type ReembolsoDaAprovacao } from "@/lib/reembolso/servidor";
import { MSG_EXIGE_FOTO, MSG_EXIGE_OS, textoPrevisao, type QuandoTipo } from "@/lib/reembolso/config";
import { horarioDoToque } from "@/lib/tecnico/aviso-cliente";
import { contextoDasDespesas, type ContextoDespesa } from "@/lib/reembolso/contexto-server";
import { tecnicoDoUsuario } from "@/lib/tecnico/escopo";
import { formasDaCategoria } from "@/lib/execucao/categoria-despesa";
import { ACAO_CORRIGIDA, bloqueioDaCorrecao } from "@/lib/execucao/corrigir-despesa";
import { agendarPush, notificarDespesa, URL_DESPESAS_APP, URL_DESPESAS_ESCRITORIO } from "@/lib/push/eventos";
import type { Ator, ContextoExecucao } from "@/lib/execucao/contexto";
import { MSG_VEICULO_INVALIDO, pedeVeiculo } from "@/lib/execucao/veiculo-despesa";
import { litrosEVeiculo, placaDoVeiculo, veiculoDaEmpresa } from "@/lib/execucao/veiculo-despesa-server";
import { ErroConta } from "@/lib/financeiro/parcelas-server";
import { PREFIXO_EXCLUIDA_ESCRITORIO } from "@/lib/execucao/desfazer-despesa";
import { meioDaConta, MSG_CONTA_INVALIDA, MSG_ESCOLHA_CONTA } from "@/lib/financeiro/despesa-campo-conta";
import {
  comprovanteDaDespesa, contaSugeridaDaDespesa, ErroContaDespesa, lancarContaPagaDaDespesa, type ContaDaDespesaEmpresa,
} from "@/lib/financeiro/despesa-campo-conta-server";
import {
  categoriaFinanceiraDe, dataDespesaValida, detalhesDoReenvio, lerMapa, MSG_DESPESA_DECIDIDA_CORRIGIR, MSG_REENVIO_APROVADA, MSG_REENVIO_SEM_MUDANCA, MSG_REENVIO_SO_RECUSADA, MSG_DESPESA_DE_OUTRO, MSG_DESPESA_EXCLUIDA,
  MSG_DESPESAS_DESLIGADAS, MSG_DESPESAS_DESLIGADAS_CORRIGIR, MSG_JA_DECIDIDA, MSG_SEM_COLABORADOR, mudancasDaDespesa, NOME_CATEGORIA, resumoDaDespesa,
  dataDespesaEscritorioValida, lancadaPeloEscritorio, MSG_DESPESA_DO_ESCRITORIO, PREFIXO_DESPESA_ESCRITORIO, type DadosDespesaEscritorio,
  situacaoDespesa, type CategoriaDespesa, type DadosDespesa, type DespesaTela, type EdicaoDespesa, type MapaCategorias, type Pagamento, type StatusDespesa,
  meioGravado, type MeioDespesa,
} from "@/lib/tecnico/despesas";

type Resultado<T> = { ok: true; status: number; dados: T } | { ok: false; status: number; erro: string };
const erro = (status: number, mensagem: string): Resultado<never> => ({ ok: false, status, erro: mensagem });
const TAMANHO_MAX_CUPOM = 5 * 1024 * 1024;

/**
 * Fotos fora do banco (b): a foto NOVA do cupom vai para o armazenamento de arquivos e o banco guarda só a chave; sem
 * armazenamento (ou se ele falhar agora), fica no banco como antes, marcada para migrar. Quem chama já validou a foto.
 */
async function guardarCupom(empresaId: string, dataUrl: string) {
  const bytes = decodificarDataUrl(dataUrl) ?? new Uint8Array();
  const g = await guardar(empresaId, "despesa-cupom", bytes, identificarTipo(bytes) ?? "image/jpeg");
  return { guardado: g.ok ? g : null, campos: camposDoArquivo(g, dataUrl) };
}

/** A foto da correção é outra? No armazenamento, compara o sha256 dos bytes; no banco, o texto (como antes). */
async function cupomTrocou(despesaId: string, nova: string): Promise<boolean> {
  const atual = await prisma.despesaCampoFoto.findUnique({ where: { despesaId }, select: { conteudo: true, chaveArquivo: true, sha256: true } });
  if (!atual) return true;
  if (atual.chaveArquivo) return sha256Hex(decodificarDataUrl(nova) ?? new Uint8Array()) !== atual.sha256;
  return nova !== atual.conteudo;
}

/** O colaborador de quem lança: o da sessão; ligado depois do login, pelo e-mail. */
async function colaboradorDoAtor(ator: Ator): Promise<string | null> {
  if (ator.escopo.tecnicoId) {
    const t = await prisma.tecnico.findFirst({ where: { id: ator.escopo.tecnicoId, empresaId: ator.empresaId, ativo: true }, select: { id: true } });
    if (t) return t.id;
  }
  const u = await prisma.usuario.findFirst({ where: { id: ator.usuarioId, empresaId: ator.empresaId }, select: { email: true } });
  return (await tecnicoDoUsuario(ator.empresaId, u?.email))?.id ?? null;
}

/** O app lança a despesa (com ou sem OS). A mesma gravação reenviada não duplica. */
/** REEMBOLSO: a posição do app vale para a despesa se foi lida até 30 min da hora do lançamento */
export const POSICAO_JANELA_MS = 30 * 60_000;

/** "Lançar despesas" (Equipes › App do colaborador) desligado na empresa? Sem linha de configuração = ligado (o padrão). */
async function lancamentoDesligado(empresaId: string): Promise<boolean> {
  const cfg = await prisma.configuracao.findUnique({ where: { empresaId }, select: { appLancarDespesas: true } });
  return !!cfg && !cfg.appLancarDespesas;
}

export async function lancarDespesa(
  ator: Ator, d: DadosDespesa, ctx: ContextoExecucao | null, hoje: string = chaveHojeBR(),
  relogio: { em?: string | null; agoraAparelho?: string | null } = {},
): Promise<Resultado<{ id: string; repetida?: boolean }>> {
  if (await lancamentoDesligado(ator.empresaId)) return erro(403, MSG_DESPESAS_DESLIGADAS);
  const tecnicoId = await colaboradorDoAtor(ator);
  if (!tecnicoId) return erro(403, MSG_SEM_COLABORADOR);
  const ja = await prisma.despesaCampo.findUnique({ where: { empresaId_clientId: { empresaId: ator.empresaId, clientId: d.clientId } }, select: { id: true, tecnicoId: true } });
  if (ja) return ja.tecnicoId === tecnicoId ? { ok: true, status: 200, dados: { id: ja.id, repetida: true } } : erro(409, "Identificador de despesa já usado.");
  // D7: a excluída pelo colaborador não volta por um reenvio atrasado da fila
  const excluida = await prisma.despesaCampoHistorico.findFirst({ where: { empresaId: ator.empresaId, clientId: d.clientId, acao: "EXCLUIDA" }, select: { despesaId: true, tecnicoId: true } });
  if (excluida) return excluida.tecnicoId === tecnicoId ? { ok: true, status: 200, dados: { id: excluida.despesaId, repetida: true } } : erro(409, "Identificador de despesa já usado.");
  const invalida = dataDespesaValida(d.data, hoje);
  if (invalida) return erro(422, invalida);
  // REEMBOLSO: a política da empresa (exige OS / exige foto). O limite por categoria só avisa (no app e no escritório).
  const politica = await configDaEmpresa(ator.empresaId);
  if (politica.exigeOs && !ctx) return erro(422, MSG_EXIGE_OS);
  if (politica.exigeFoto && !d.foto) return erro(422, MSG_EXIGE_FOTO);
  if (d.foto) {
    const v = validarDataUrl(d.foto, "cupom.jpg", { tipos: TIPOS_IMAGEM, tamanhoMax: TAMANHO_MAX_CUPOM, mensagemTipo: "Envie a foto do cupom (JPG, PNG, WEBP ou HEIC)." });
    if (!v.ok) return erro(400, v.erro);
  }
  // A hora do toque no aparelho (a fila pode chegar horas depois) e a posição do app nessa hora, só se a empresa já
  // rastreia (nada novo é coletado: é a última leitura que o app mandou, se estiver perto da hora do lançamento)
  const lancadaEm = horarioDoToque(relogio.em, Date.now(), relogio.agoraAparelho).registradoEm;
  const pos = await prisma.tecnicoPosicao.findFirst({ where: { tecnicoId, empresaId: ator.empresaId }, select: { latitude: true, longitude: true, registradoEm: true } }).catch(() => null);
  const posicao = pos && Math.abs(pos.registradoEm.getTime() - lancadaEm.getTime()) <= POSICAO_JANELA_MS ? { posicaoLat: pos.latitude, posicaoLng: pos.longitude, posicaoEm: pos.registradoEm } : {};
  const doVeiculo = await litrosEVeiculo(ator.empresaId, tecnicoId, d);
  const cupom = d.foto ? await guardarCupom(ator.empresaId, d.foto) : null;
  try {
    // Se a linha não for criada (ex.: reenvio da fila em paralelo), a foto recém-enviada é apagada do armazenamento
    const criada = await criarComArquivo([cupom?.guardado], () => prisma.despesaCampo.create({
      data: {
        empresaId: ator.empresaId, tecnicoId, usuarioId: ator.usuarioId,
        ordemServicoId: ctx?.atividade.ordemServico.id ?? null, atividadeId: ctx?.atividade.id ?? null,
        categoria: d.categoria, valor: d.valor, data: diaCivilDeChave(d.data)!, pagamento: d.pagamento, pagamentoMeio: meioGravado(d.pagamento, d.meio),
        descricao: (d.descricao ?? "").trim() || null, clientId: d.clientId, lancadaEm, ...posicao, ...doVeiculo,
        ...(cupom && { foto: { create: cupom.campos } }),
      },
      select: { id: true },
    }));
    // Push "Despesa para aprovar": o escritório que aprova (Financeiro › Fluxo de caixa), menos quem lançou
    agendarPush(() => notificarDespesa({
      empresaId: ator.empresaId, despesaId: criada.id, situacao: "ENVIADA", autorUsuarioId: ator.usuarioId,
      descricao: (d.descricao ?? "").trim() || NOME_CATEGORIA[d.categoria], valor: d.valor, url: URL_DESPESAS_ESCRITORIO,
    }));
    return { ok: true, status: 201, dados: { id: criada.id } };
  } catch (e) {
    if ((e as { code?: string })?.code === "P2002") {
      const r = await prisma.despesaCampo.findUnique({ where: { empresaId_clientId: { empresaId: ator.empresaId, clientId: d.clientId } }, select: { id: true } });
      if (r) return { ok: true, status: 200, dados: { id: r.id, repetida: true } };
    }
    throw e;
  }
}

/**
 * O ESCRITÓRIO lança a despesa pela OS (aba Despesas, "Adicionar despesa", como no Field): na atividade desta OS, em
 * nome do colaborador que gastou. Entra "a aprovar", como a do app, e segue o mesmo caminho: a aprovação em Despesas de
 * campo gera o reembolso (do bolso) ou a conta já paga (paga pela empresa). Nada vai ao financeiro aqui, então
 * não há lançamento em dobro. O comprovante é opcional aqui (decisão de 23/12, como no Field): sem ele, a despesa leva a
 * etiqueta "Sem comprovante". A política "exige foto" e "Lançar despesas pelo app" são do app. O colaborador vê a despesa no app, mas não corrige nem exclui (quem lançou foi o escritório).
 */
export async function lancarDespesaEscritorio(
  empresaId: string, usuarioId: string, osId: string, d: DadosDespesaEscritorio, hoje: string = chaveHojeBR(),
): Promise<Resultado<{ id: string }>> {
  const invalida = dataDespesaEscritorioValida(d.data, hoje);
  if (invalida) return erro(422, invalida);
  // "Quem pagou: Empresa" com a conta ou o cartão: só uma conta ativa desta empresa (vira a sugerida na aprovação)
  const contaId = d.pagamento === "EMPRESA" ? d.contaBancariaId ?? null : null;
  const [atividade, tecnico, conta] = await Promise.all([
    prisma.atividadeOs.findFirst({ where: { id: d.atividadeId, empresaId, ordemServicoId: osId }, select: { id: true } }),
    prisma.tecnico.findFirst({ where: { id: d.tecnicoId, empresaId, ativo: true }, select: { id: true } }),
    contaId ? prisma.contaBancaria.findFirst({ where: { id: contaId, empresaId, ativo: true }, select: { id: true, tipo: true } }) : null,
  ]);
  if (!atividade) return erro(422, "Escolha uma atividade desta OS.");
  if (!tecnico) return erro(422, "Escolha um colaborador ativo da empresa.");
  if (contaId && !conta) return erro(422, MSG_CONTA_INVALIDA);
  if (d.veiculoId && !(await veiculoDaEmpresa(empresaId, d.veiculoId))) return erro(422, MSG_VEICULO_INVALIDO);
  const doVeiculo = await litrosEVeiculo(empresaId, d.tecnicoId, d);
  if (d.foto) {
    const v = validarDataUrl(d.foto, "cupom.jpg", { tipos: TIPOS_IMAGEM, tamanhoMax: TAMANHO_MAX_CUPOM, mensagemTipo: "Anexe a foto do cupom (JPG, PNG, WEBP ou HEIC)." });
    if (!v.ok) return erro(400, v.erro);
  }
  const cupom = d.foto ? await guardarCupom(empresaId, d.foto) : null;
  const descricao = (d.descricao ?? "").trim() || null;
  const criada = await criarComArquivo([cupom?.guardado], () => prisma.despesaCampo.create({
    data: {
      empresaId, tecnicoId: d.tecnicoId, usuarioId, ordemServicoId: osId, atividadeId: d.atividadeId,
      categoria: d.categoria, valor: d.valor, data: diaCivilDeChave(d.data)!, pagamento: d.pagamento, descricao,
      ...(conta && { contaBancariaId: conta.id, pagamentoMeio: meioDaConta(conta.tipo) }),
      clientId: `${PREFIXO_DESPESA_ESCRITORIO}${randomUUID()}`, lancadaEm: new Date(), ...doVeiculo,
      ...(cupom && { foto: { create: cupom.campos } }),
    },
    select: { id: true },
  }));
  // O mesmo aviso "Despesa para aprovar" da despesa do app (menos para quem lançou)
  agendarPush(() => notificarDespesa({
    empresaId, despesaId: criada.id, situacao: "ENVIADA", autorUsuarioId: usuarioId,
    descricao: descricao?.slice(0, 200) || NOME_CATEGORIA[d.categoria], valor: d.valor, url: URL_DESPESAS_ESCRITORIO,
  }));
  return { ok: true, status: 201, dados: { id: criada.id } };
}

/* ───────── D7: o colaborador corrige ou exclui (enquanto o escritório não decidiu) ───────── */

const SELECT_COMPARAR = { id: true, tecnicoId: true, status: true, categoria: true, valor: true, data: true, pagamento: true, pagamentoMeio: true, descricao: true, litros: true, veiculoId: true, veiculo: { select: { placa: true } } } as const;
type LinhaComparar = Prisma.DespesaCampoGetPayload<{ select: typeof SELECT_COMPARAR }>;
const comparavel = (d: LinhaComparar) => ({
  categoria: d.categoria as CategoriaDespesa, valor: Number(d.valor), data: chaveDiaCivil(d.data), pagamento: d.pagamento as Pagamento,
  meio: d.pagamentoMeio as MeioDespesa | null, descricao: d.descricao, litros: d.litros == null ? null : Number(d.litros), veiculo: d.veiculo?.placa ?? null,
});
/**
 * O que a correção grava. O meio vem do app novo; o app de antes (ou a fila gravada antes da atualização) não manda:
 * se continua paga pela empresa, fica o meio que já estava.
 */
const camposCorrigidos = async (empresaId: string, d: EdicaoDespesa, atual: LinhaComparar) => {
  // Os litros e o veículo seguem a mesma regra: sem o campo, fica o que já estava. A despesa que ainda não pedia veículo
  // e passou a pedir ganha o do dia
  const novos = await litrosEVeiculo(empresaId, atual.tecnicoId, {
    categoria: d.categoria, data: d.data, litros: d.litros === undefined && atual.litros != null ? Number(atual.litros) : d.litros,
    veiculoId: d.veiculoId === undefined && pedeVeiculo(atual.categoria) ? atual.veiculoId : d.veiculoId,
  });
  return {
    categoria: d.categoria, valor: d.valor, data: d.data, pagamento: d.pagamento,
    meio: meioGravado(d.pagamento, d.meio ?? (atual.pagamento === "EMPRESA" ? (atual.pagamentoMeio as MeioDespesa | null) : null)),
    descricao: (d.descricao ?? "").trim() || null, ...novos, veiculo: await placaDoVeiculo(empresaId, novos.veiculoId),
  };
};

/** A despesa do colaborador da sessão pelo clientId (ou o motivo de não poder mexer nela). */
async function despesaParaCorrigir(ator: Ator, clientId: string): Promise<{ ok: true; d: LinhaComparar; tecnicoId: string } | { ok: false; r: Resultado<never> } | { ok: "excluida" }> {
  // N2 (decisão do Edione): com o lançamento desligado, a lista do app é só para leitura — corrigir e excluir também param
  if (await lancamentoDesligado(ator.empresaId)) return { ok: false, r: erro(403, MSG_DESPESAS_DESLIGADAS_CORRIGIR) };
  const tecnicoId = await colaboradorDoAtor(ator);
  if (!tecnicoId) return { ok: false, r: erro(403, MSG_SEM_COLABORADOR) };
  const d = await prisma.despesaCampo.findUnique({ where: { empresaId_clientId: { empresaId: ator.empresaId, clientId } }, select: SELECT_COMPARAR });
  if (!d) {
    const ex = await prisma.despesaCampoHistorico.findFirst({ where: { empresaId: ator.empresaId, clientId, acao: "EXCLUIDA", tecnicoId }, select: { id: true } });
    return ex ? { ok: "excluida" } : { ok: false, r: erro(404, "Despesa não encontrada. Atualize a página.") };
  }
  if (d.tecnicoId !== tecnicoId) return { ok: false, r: erro(403, MSG_DESPESA_DE_OUTRO) };
  if (lancadaPeloEscritorio(clientId)) return { ok: false, r: erro(403, MSG_DESPESA_DO_ESCRITORIO) };
  if (d.status !== "PENDENTE") return { ok: false, r: erro(409, MSG_DESPESA_DECIDIDA_CORRIGIR) };
  return { ok: true, d, tecnicoId };
}

/**
 * Corrige a despesa (os mesmos campos do lançamento; a foto só se trocou). Só a do colaborador da sessão e só enquanto o
 * escritório não decidiu — a trava é a mesma da aprovação (a linha PENDENTE): quem chega primeiro vale. A trilha guarda
 * o que mudou. Reenviada (nada mudou): ok, sem trilha nova.
 */
export async function editarDespesa(ator: Ator, d: EdicaoDespesa, hoje: string = chaveHojeBR()): Promise<Resultado<{ id: string; mudou: boolean }>> {
  const achou = await despesaParaCorrigir(ator, d.clientId);
  if (achou.ok === "excluida") return erro(404, MSG_DESPESA_EXCLUIDA);
  if (!achou.ok) return achou.r;
  const { d: atual, tecnicoId } = achou;
  const invalida = dataDespesaValida(d.data, hoje);
  // Corrigir não pode mover a despesa para fora da janela; o dia que já estava (antigo) continua valendo
  if (invalida && d.data !== chaveDiaCivil(atual.data)) return erro(422, invalida);
  if (d.foto) {
    const v = validarDataUrl(d.foto, "cupom.jpg", { tipos: TIPOS_IMAGEM, tamanhoMax: TAMANHO_MAX_CUPOM, mensagemTipo: "Envie a foto do cupom (JPG, PNG, WEBP ou HEIC)." });
    if (!v.ok) return erro(400, v.erro);
  }
  const depois = await camposCorrigidos(ator.empresaId, d, atual);
  const trocouFoto = !!d.foto && (await cupomTrocou(atual.id, d.foto));
  const mudancas = mudancasDaDespesa(comparavel(atual), depois, trocouFoto);
  if (!mudancas.length) return { ok: true, status: 200, dados: { id: atual.id, mudou: false } };
  const cupom = trocouFoto ? await guardarCupom(ator.empresaId, d.foto!) : null;
  const r = await criarComArquivo([cupom?.guardado], () => prisma.$transaction(async (tx) => {
    const { count } = await tx.despesaCampo.updateMany({
      where: { id: atual.id, empresaId: ator.empresaId, status: "PENDENTE" },
      data: { categoria: depois.categoria, valor: depois.valor, data: diaCivilDeChave(depois.data)!, pagamento: depois.pagamento, pagamentoMeio: depois.meio, descricao: depois.descricao, litros: depois.litros, veiculoId: depois.veiculoId },
    });
    if (!count) return erro(409, MSG_DESPESA_DECIDIDA_CORRIGIR);
    if (cupom) await gravarCupom(tx, atual.id, cupom.campos);
    await tx.despesaCampoHistorico.create({ data: { empresaId: ator.empresaId, despesaId: atual.id, clientId: d.clientId, tecnicoId, usuarioId: ator.usuarioId, acao: "EDITADA", detalhes: mudancas.join(" · ") } });
    return { ok: true as const, status: 200, dados: { id: atual.id, mudou: true } };
  }));
  // Recusada pela trava (já decidida): a foto recém-enviada não ficou em linha nenhuma
  if (!r.ok && cupom?.guardado) await apagarNuncaReferenciado(cupom.guardado.chave);
  return r;
}

/** Troca a foto do cupom (a antiga, se estava no armazenamento, fica lá: o que já foi referenciado não se apaga) */
const gravarCupom = (tx: Prisma.TransactionClient, despesaId: string, campos: Awaited<ReturnType<typeof guardarCupom>>["campos"]) =>
  tx.despesaCampoFoto.upsert({ where: { despesaId }, create: { despesaId, ...campos }, update: campos, select: { despesaId: true } });

/**
 * P-23 (varredura g4-23) — CORRIGIR E REENVIAR a despesa que o escritório recusou: os mesmos campos da correção (a foto
 * só se trocou). Só a do colaborador da sessão, só a RECUSADA e só com alguma mudança. Ela volta a PENDENTE, como uma
 * nova (sem o motivo, quem e quando da recusa: o escritório decide de novo pela tela de sempre). A recusa anterior e o
 * que mudou ficam no histórico (a mesma "correção" que o escritório já lê). A fila pode mandar o reenvio de novo: já
 * pendente, vale a regra da correção (nada mudou = ok, sem trilha nova). A aprovada nunca volta.
 */
export async function reenviarDespesa(ator: Ator, d: EdicaoDespesa, hoje: string = chaveHojeBR()): Promise<Resultado<{ id: string; mudou: boolean }>> {
  if (await lancamentoDesligado(ator.empresaId)) return erro(403, MSG_DESPESAS_DESLIGADAS_CORRIGIR);
  const tecnicoId = await colaboradorDoAtor(ator);
  if (!tecnicoId) return erro(403, MSG_SEM_COLABORADOR);
  const atual = await prisma.despesaCampo.findUnique({
    where: { empresaId_clientId: { empresaId: ator.empresaId, clientId: d.clientId } },
    select: { ...SELECT_COMPARAR, motivoRecusa: true, decididoPorId: true, decididoEm: true },
  });
  if (!atual) {
    const ex = await prisma.despesaCampoHistorico.findFirst({ where: { empresaId: ator.empresaId, clientId: d.clientId, acao: "EXCLUIDA", tecnicoId }, select: { id: true } });
    return erro(404, ex ? MSG_DESPESA_EXCLUIDA : "Despesa não encontrada. Atualize a página.");
  }
  if (atual.tecnicoId !== tecnicoId) return erro(403, MSG_DESPESA_DE_OUTRO);
  if (lancadaPeloEscritorio(d.clientId)) return erro(403, MSG_DESPESA_DO_ESCRITORIO);
  // Reenvio repetido pela fila (já está pendente): a correção de sempre — o que já vale não muda, nada novo na trilha
  if (atual.status === "PENDENTE") return editarDespesa(ator, d, hoje);
  if (atual.status === "APROVADA") return erro(409, MSG_REENVIO_APROVADA);
  if (atual.status !== "RECUSADA") return erro(409, MSG_REENVIO_SO_RECUSADA);
  const invalida = dataDespesaValida(d.data, hoje);
  // O dia que já estava (mesmo antigo) continua valendo; mudar, só para dentro da janela
  if (invalida && d.data !== chaveDiaCivil(atual.data)) return erro(422, invalida);
  if (d.foto) {
    const v = validarDataUrl(d.foto, "cupom.jpg", { tipos: TIPOS_IMAGEM, tamanhoMax: TAMANHO_MAX_CUPOM, mensagemTipo: "Envie a foto do cupom (JPG, PNG, WEBP ou HEIC)." });
    if (!v.ok) return erro(400, v.erro);
  }
  const depois = await camposCorrigidos(ator.empresaId, d, atual);
  const trocouFoto = !!d.foto && (await cupomTrocou(atual.id, d.foto));
  const mudancas = mudancasDaDespesa(comparavel(atual), depois, trocouFoto);
  if (!mudancas.length) return erro(422, MSG_REENVIO_SEM_MUDANCA);
  const quem = atual.decididoPorId ? await prisma.usuario.findFirst({ where: { id: atual.decididoPorId, empresaId: ator.empresaId }, select: { nome: true } }) : null;
  const em = atual.decididoEm ? `${chaveDiaBR(atual.decididoEm).split("-").reverse().join("/")} ${horaBR(atual.decididoEm)}` : null;
  const detalhes = detalhesDoReenvio({ motivo: atual.motivoRecusa, por: quem?.nome ?? null, em }, mudancas);
  const cupom = trocouFoto ? await guardarCupom(ator.empresaId, d.foto!) : null;
  const r = await criarComArquivo([cupom?.guardado], () => prisma.$transaction(async (tx) => {
    // A trava é a linha RECUSADA: dois reenvios ao mesmo tempo, só o primeiro passa
    const { count } = await tx.despesaCampo.updateMany({
      where: { id: atual.id, empresaId: ator.empresaId, status: "RECUSADA" },
      data: {
        categoria: depois.categoria, valor: depois.valor, data: diaCivilDeChave(depois.data)!, pagamento: depois.pagamento, pagamentoMeio: depois.meio, descricao: depois.descricao, litros: depois.litros, veiculoId: depois.veiculoId,
        status: "PENDENTE", motivoRecusa: null, decididoPorId: null, decididoEm: null,
      },
    });
    if (!count) return erro(409, MSG_REENVIO_SO_RECUSADA);
    if (cupom) await gravarCupom(tx, atual.id, cupom.campos);
    await tx.despesaCampoHistorico.create({ data: { empresaId: ator.empresaId, despesaId: atual.id, clientId: d.clientId, tecnicoId, usuarioId: ator.usuarioId, acao: "EDITADA", detalhes } });
    return { ok: true as const, status: 200, dados: { id: atual.id, mudou: true } };
  }));
  if (!r.ok && cupom?.guardado) await apagarNuncaReferenciado(cupom.guardado.chave);
  return r;
}

/** Exclui a despesa (a do colaborador, ainda não decidida). Reenviada: ok. A trilha guarda o que ela era. */
export async function excluirDespesa(ator: Ator, clientId: string): Promise<Resultado<{ excluida: true }>> {
  const achou = await despesaParaCorrigir(ator, clientId);
  if (achou.ok === "excluida") return { ok: true, status: 200, dados: { excluida: true } };
  if (!achou.ok) return achou.r;
  const { d, tecnicoId } = achou;
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.despesaCampo.deleteMany({ where: { id: d.id, empresaId: ator.empresaId, status: "PENDENTE" } });
    if (!count) return erro(409, MSG_DESPESA_DECIDIDA_CORRIGIR);
    await tx.despesaCampoHistorico.create({ data: { empresaId: ator.empresaId, despesaId: d.id, clientId, tecnicoId, usuarioId: ator.usuarioId, acao: "EXCLUIDA", detalhes: resumoDaDespesa(comparavel(d)) } });
    return { ok: true as const, status: 200, dados: { excluida: true as const } };
  });
}

const SELECT_TELA = {
  id: true, clientId: true, categoria: true, valor: true, data: true, pagamento: true, pagamentoMeio: true, descricao: true, status: true, motivoRecusa: true, litros: true, veiculoId: true, veiculo: { select: { placa: true } },
  ordemServico: { select: { numero: true, chamadoNumero: true } }, contaPagar: { select: { status: true } },
  reembolsoConta: { select: { status: true, reembolsoTipo: true, dataVencimento: true, dataPagamento: true } },
} as const;
type LinhaTela = Prisma.DespesaCampoGetPayload<{ select: typeof SELECT_TELA }>;
const paraTela = (d: LinhaTela, quando: QuandoTipo): DespesaTela => {
  const r = d.reembolsoConta;
  const paga = d.contaPagar?.status === "PAGO_TOTAL" || r?.status === "PAGO_TOTAL";
  return {
    id: d.id, clientId: d.clientId, categoria: d.categoria as CategoriaDespesa, valor: Number(d.valor), data: chaveDiaCivil(d.data), pagamento: d.pagamento as Pagamento,
    meio: meioGravado(d.pagamento as Pagamento, d.pagamentoMeio as MeioDespesa | null),
    descricao: d.descricao, osNumero: d.ordemServico ? d.ordemServico.chamadoNumero ?? d.ordemServico.numero : null,
    situacao: situacaoDespesa({ status: d.status, pagamento: d.pagamento, contaPaga: paga }), motivoRecusa: d.motivoRecusa,
    litros: d.litros == null ? null : Number(d.litros), veiculoId: d.veiculoId, veiculo: d.veiculo?.placa ?? null,
    ...(lancadaPeloEscritorio(d.clientId) && { doEscritorio: true }),
    previsao: d.status === "APROVADA" && d.pagamento === "PROPRIO" && r && r.status !== "CANCELADO"
      ? textoPrevisao({ dia: r.dataVencimento ? chaveDiaCivil(r.dataVencimento) : null, tipo: r.reembolsoTipo as "AGRUPADO" | "ANTECIPADO" | "AVULSO" | null, pagoEm: r.status === "PAGO_TOTAL" && r.dataPagamento ? chaveDiaCivil(r.dataPagamento) : null, quando })
      : null,
  };
};

/** "Minhas despesas" (últimos 90 dias): só as do colaborador da sessão. */
export async function despesasDoColaborador(ator: Ator): Promise<DespesaTela[] | null> {
  const tecnicoId = await colaboradorDoAtor(ator);
  if (!tecnicoId) return null;
  const desde = new Date(Date.now() - 90 * 86_400_000);
  const [l, cfg] = await Promise.all([
    prisma.despesaCampo.findMany({ where: { empresaId: ator.empresaId, tecnicoId, data: { gte: desde } }, orderBy: [{ data: "desc" }, { criadoEm: "desc" }, { id: "desc" }], select: SELECT_TELA }),
    configDaEmpresa(ator.empresaId),
  ]);
  return l.map((d) => paraTela(d, cfg.quando));
}

/**
 * A foto do cupom: o escritório (qualquer despesa da empresa) ou o próprio colaborador. Fotos fora do banco (b): a linha
 * diz onde ela mora (no banco ou no armazenamento); quem serve usa `respostaDoArquivo`.
 */
export async function fotoDaDespesa(empresaId: string, id: string, op: { ator?: Ator } = {}): Promise<LinhaArquivo | null> {
  const d = await prisma.despesaCampo.findFirst({ where: { id, empresaId }, select: { tecnicoId: true, foto: { select: { conteudo: true, chaveArquivo: true } } } });
  if (!d) return null;
  if (op.ator && d.tecnicoId !== (await colaboradorDoAtor(op.ator))) return null;
  return d.foto && (d.foto.conteudo || d.foto.chaveArquivo) ? d.foto : null;
}

/* ───────── escritório ───────── */

/** As rotas do escritório não servem ao modo técnico (nem com Financeiro liberado): o técnico só vê as próprias, pelo app. */
export function soEscritorio(session: Parameters<typeof escopoDaSessao>[0]): NextResponse | null {
  return escopoDaSessao(session).restrito ? NextResponse.json({ erro: "O técnico vê as próprias despesas pelo app." }, { status: 403 }) : null;
}

export interface DespesaEscritorio {
  id: string; colaborador: string; categoria: CategoriaDespesa; categoriaNome: string; valor: number; data: string; pagamento: Pagamento;
  descricao: string | null; os: { id: string; numero: string } | null; status: StatusDespesa; motivoRecusa: string | null;
  decididoPor: string | null; decididoEm: string | null; contaPagar: { id: string; numero: string; status: string } | null; criadoEm: string;
  /** Paga pela empresa: como o técnico disse que pagou (DINHEIRO | CARTAO) e a conta ou o cartão que pagou */
  meio: string | null; contaQuePagou: string | null;
  /** Os litros do combustível e o veículo da despesa */
  litros: number | null; veiculo: { id: string; placa: string } | null;
  /** Sem a foto do cupom, a lista mostra "Sem comprovante" */
  temFoto?: boolean;
  /** D7 — o que o colaborador corrigiu pelo app antes da decisão (a mais recente primeiro) */
  correcoes: { em: string; detalhes: string }[];
  /** O valor e a categoria que o escritório corrigiu antes de pagar, com o motivo e quem corrigiu (a mais recente primeiro) */
  correcoesEscritorio: { em: string; detalhes: string; quem: string | null }[];
  /** Ainda dá para corrigir valor e categoria (antes de pagar, lib/execucao/corrigir-despesa) */
  podeCorrigir: boolean;
  /** De quem está olhando, que não aprova a própria despesa (só vem quando é verdade) */
  propria?: boolean;
  /** REEMBOLSO — a conta do reembolso (do grupo, antecipada ou avulsa) e a antecipação */
  reembolso: { id: string; numero: string; status: string; tipo: string | null; dia: string | null; dadosPendentes: boolean } | null;
  antecipacao: { em: string; motivo: string | null } | null;
  /** REEMBOLSO — o contexto para decidir sem abrir outras telas, com os sinais de atenção (só na lista do escritório) */
  contexto?: ContextoDespesa;
}
/** D7 — a despesa que o colaborador excluiu pelo app antes da decisão (o que ela era) */
/** `porEscritorio`: o escritório excluiu (com motivo; `quem` é a pessoa), não o colaborador pelo app */
export interface DespesaExcluida { id: string; colaborador: string; em: string; detalhes: string; porEscritorio?: boolean; quem?: string | null }

/** REEMBOLSO — os filtros da lista: colaborador, OS (número), período (dia da despesa), categoria e "com sinal" */
export interface FiltrosDespesas {
  status?: StatusDespesa | "TODAS"; osId?: string;
  tecnicoId?: string; os?: string; de?: string; ate?: string; categoria?: CategoriaDespesa;
  /** true = só com sinal de atenção; false = só sem; ausente = todas */
  comSinal?: boolean;
  /** Só as aprovadas pagas pelo colaborador: com o reembolso ainda a pagar ou já pago */
  reembolso?: "a-pagar" | "pago";
  /** Calcula o contexto e os sinais (a tela do escritório) */
  contexto?: boolean;
  /** Marca como `propria` as destes colaboradores */
  naoAprovaDe?: string[];
  /** FIN-92: a página pedida (sem: as 500 mais recentes, como antes) */
  skip?: number; /** null = todas do filtro */ take?: number | null;
}

/** O where da lista, sem a situação e sem o "com alerta" (que sai do contexto calculado) */
function whereDespesas(empresaId: string, f: FiltrosDespesas): Prisma.DespesaCampoWhereInput {
  const periodo = periodoDiaCivil(f.de, f.ate);
  const osBusca = (f.os ?? "").trim();
  return {
    empresaId, ...(f.osId && { ordemServicoId: f.osId }),
    ...(f.tecnicoId && { tecnicoId: f.tecnicoId }), ...(f.categoria && { categoria: { in: formasDaCategoria(f.categoria) } }), ...(periodo && { data: periodo }),
    ...(osBusca && { OR: buscaDespesas(osBusca) }),
    ...(f.reembolso && { AND: [whereReembolso(f.reembolso)] }),
  };
}

/**
 * O "A pagar" e o "Histórico de pagamentos" dos Reembolsos do Field: a aprovada do bolso do colaborador, pela situação da
 * conta do reembolso (a do grupo ou a própria, das antigas). Conta cancelada não está a pagar nem paga.
 */
function whereReembolso(r: "a-pagar" | "pago"): Prisma.DespesaCampoWhereInput {
  const conta = (status: Prisma.ContaPagarWhereInput["status"]): Prisma.DespesaCampoWhereInput => ({ OR: [{ reembolsoConta: { is: { status } } }, { contaPagar: { is: { status } } }] });
  return {
    pagamento: "PROPRIO", status: "APROVADA",
    ...(r === "pago" ? conta("PAGO_TOTAL") : { NOT: conta({ in: ["PAGO_TOTAL", "CANCELADO"] }) }),
  };
}

/**
 * A busca da lista: o número da OS (ou do chamado), o colaborador, a descrição ou a categoria (pelo nome que a tela
 * mostra: "Pedágio" acha PEDAGIO). Antes só o número da OS: "Rafael" ou "Pedágio" voltavam vazios.
 */
function buscaDespesas(termo: string): Prisma.DespesaCampoWhereInput[] {
  const contem = { contains: termo, mode: "insensitive" as const };
  const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const categorias = Object.entries(NOME_CATEGORIA).filter(([, nome]) => semAcento(nome).includes(semAcento(termo))).map(([id]) => id);
  return [
    { ordemServico: { OR: [{ numero: contem }, { chamadoNumero: contem }] } },
    { tecnico: { nome: contem } },
    { descricao: contem },
    ...(categorias.length ? [{ categoria: { in: categorias } }] : []),
  ];
}
const comStatus = (w: Prisma.DespesaCampoWhereInput, s?: StatusDespesa | "TODAS"): Prisma.DespesaCampoWhereInput =>
  s && s !== "TODAS" ? { ...w, status: s } : w;

/** Quantas e quanto em cada situação, com os mesmos filtros da lista (menos a situação); `aReembolsar`: as a aprovar pagas do bolso */
export interface SituacoesDespesas { PENDENTE: { q: number; v: number }; APROVADA: { q: number; v: number }; RECUSADA: { q: number; v: number }; TODAS: { q: number; v: number }; aReembolsar: number }

function somarSituacoes(l: { status: string; pagamento: string; q: number; v: number }[]): SituacoesDespesas {
  const r: SituacoesDespesas = { PENDENTE: { q: 0, v: 0 }, APROVADA: { q: 0, v: 0 }, RECUSADA: { q: 0, v: 0 }, TODAS: { q: 0, v: 0 }, aReembolsar: 0 };
  const cent = (n: number) => Math.round(n * 100);
  for (const x of l) {
    for (const k of [x.status, "TODAS"] as const) {
      const alvo = r[k as keyof Omit<SituacoesDespesas, "aReembolsar">];
      if (!alvo) continue;
      alvo.q += x.q; alvo.v = (cent(alvo.v) + cent(x.v)) / 100;
    }
    if (x.status === "PENDENTE" && x.pagamento === "PROPRIO") r.aReembolsar = (cent(r.aReembolsar) + cent(x.v)) / 100;
  }
  return r;
}

/**
 * FIN-92: a lista do escritório paginada no servidor (antes parava em 500, sem aviso), com o total e os números de cada
 * situação para os cards (FIN-90), todos com os mesmos filtros. O "com alerta" depende do contexto de cada despesa:
 * ligado, a lista do filtro é montada inteira e paginada aqui.
 */
export async function paginaDespesas(empresaId: string, f: FiltrosDespesas, pagina: number, por: number) {
  const skip = Math.max(0, (pagina - 1) * por);
  if (f.comSinal !== undefined) {
    const todas = await listarDespesas(empresaId, { ...f, status: "TODAS", contexto: true, take: null });
    const daSituacao = f.status && f.status !== "TODAS" ? todas.filter((d) => d.status === f.status) : todas;
    return {
      despesas: daSituacao.slice(skip, skip + por), total: daSituacao.length,
      situacoes: somarSituacoes(todas.map((d) => ({ status: d.status, pagamento: d.pagamento, q: 1, v: d.valor }))),
    };
  }
  const w = await ignorarAcento("DespesaCampo", empresaId, whereDespesas(empresaId, f));
  const [despesas, total, grupos] = await Promise.all([
    listarDespesas(empresaId, { ...f, skip, take: por }),
    prisma.despesaCampo.count({ where: comStatus(w, f.status) }),
    prisma.despesaCampo.groupBy({ by: ["status", "pagamento"], where: w, _count: { _all: true }, _sum: { valor: true } }),
  ]);
  return {
    despesas, total,
    situacoes: somarSituacoes(grupos.map((g) => ({ status: g.status, pagamento: g.pagamento, q: g._count._all, v: Number(g._sum.valor ?? 0) }))),
  };
}

export async function listarDespesas(empresaId: string, f: FiltrosDespesas = {}): Promise<DespesaEscritorio[]> {
  const l = await prisma.despesaCampo.findMany({
    where: comStatus(await ignorarAcento("DespesaCampo", empresaId, whereDespesas(empresaId, f)), f.status),
    orderBy: [{ data: "desc" }, { criadoEm: "desc" }, { id: "desc" }], skip: f.skip, take: f.take === null ? undefined : f.take ?? 500,
    select: {
      id: true, categoria: true, valor: true, data: true, pagamento: true, descricao: true, status: true, motivoRecusa: true, decididoPorId: true, decididoEm: true, criadoEm: true,
      antecipadaEm: true, antecipacaoMotivo: true, pagamentoMeio: true, contaBancaria: { select: { nome: true } }, foto: { select: { despesaId: true } }, litros: true, veiculo: { select: { id: true, placa: true } },
      tecnicoId: true, tecnico: { select: { nome: true } }, ordemServico: { select: { id: true, numero: true, chamadoNumero: true } }, contaPagar: { select: { id: true, numero: true, status: true } },
      reembolsoConta: { select: { id: true, numero: true, status: true, reembolsoTipo: true, dataVencimento: true, dadosPagamentoPendentes: true, valorPago: true } },
    },
  });
  const trilha = l.length ? await prisma.despesaCampoHistorico.findMany({ where: { empresaId, acao: { in: ["EDITADA", ACAO_CORRIGIDA] }, despesaId: { in: l.map((d) => d.id) } }, orderBy: [{ criadoEm: "desc" }, { id: "desc" }], select: { despesaId: true, criadoEm: true, detalhes: true, acao: true, usuarioId: true } }) : [];
  const ids = [...new Set([...l.map((d) => d.decididoPorId), ...trilha.filter((t) => t.acao === ACAO_CORRIGIDA).map((t) => t.usuarioId)].filter((x): x is string => !!x))];
  const nomes = ids.length ? await prisma.usuario.findMany({ where: { id: { in: ids }, empresaId }, select: { id: true, nome: true } }).then((us) => new Map(us.map((u) => [u.id, u.nome]))) : new Map<string, string>();
  const correcoes = new Map<string, { em: string; detalhes: string }[]>();
  const doEscritorio = new Map<string, DespesaEscritorio["correcoesEscritorio"]>();
  for (const t of trilha) if (t.acao === ACAO_CORRIGIDA) doEscritorio.set(t.despesaId, [...(doEscritorio.get(t.despesaId) ?? []), { em: t.criadoEm.toISOString(), detalhes: t.detalhes, quem: t.usuarioId ? nomes.get(t.usuarioId) ?? null : null }]);
  for (const t of trilha) if (t.acao === "EDITADA") (correcoes.get(t.despesaId) ?? correcoes.set(t.despesaId, []).get(t.despesaId)!).push({ em: t.criadoEm.toISOString(), detalhes: t.detalhes });
  const contextos = f.contexto || f.comSinal !== undefined ? await contextoDasDespesas(empresaId, l.map((d) => d.id), await configDaEmpresa(empresaId)) : null;
  const linhas: DespesaEscritorio[] = l.map((d) => {
    const r = d.reembolsoConta;
    return {
      id: d.id, colaborador: d.tecnico.nome, categoria: d.categoria as CategoriaDespesa, categoriaNome: NOME_CATEGORIA[d.categoria as CategoriaDespesa] ?? d.categoria,
      valor: Number(d.valor), data: chaveDiaCivil(d.data), pagamento: d.pagamento as Pagamento, descricao: d.descricao,
      os: d.ordemServico ? { id: d.ordemServico.id, numero: d.ordemServico.chamadoNumero ?? d.ordemServico.numero } : null,
      status: d.status as StatusDespesa, motivoRecusa: d.motivoRecusa, decididoPor: d.decididoPorId ? nomes.get(d.decididoPorId) ?? null : null,
      decididoEm: d.decididoEm?.toISOString() ?? null, contaPagar: d.contaPagar, criadoEm: d.criadoEm.toISOString(),
      meio: d.pagamentoMeio, contaQuePagou: d.contaBancaria?.nome ?? null, temFoto: !!d.foto, litros: d.litros == null ? null : Number(d.litros), veiculo: d.veiculo,
      correcoes: correcoes.get(d.id) ?? [], correcoesEscritorio: doEscritorio.get(d.id) ?? [],
      podeCorrigir: !bloqueioDaCorrecao({ status: d.status, pagamento: d.pagamento, contaPagar: d.contaPagar, reembolso: r ? { status: r.status, pago: Number(r.valorPago) } : null }),
      reembolso: r ? { id: r.id, numero: r.numero, status: r.status, tipo: r.reembolsoTipo, dia: r.dataVencimento ? chaveDiaCivil(r.dataVencimento) : null, dadosPendentes: r.dadosPagamentoPendentes } : null,
      antecipacao: d.antecipadaEm ? { em: d.antecipadaEm.toISOString(), motivo: d.antecipacaoMotivo } : null,
      ...(f.naoAprovaDe?.includes(d.tecnicoId) && { propria: true }),
      ...(contextos?.get(d.id) && { contexto: contextos.get(d.id) }),
    };
  });
  if (f.comSinal === undefined) return linhas;
  return linhas.filter((d) => (d.contexto?.sinais.length ?? 0) > 0 === f.comSinal);
}

/** Quantas foram excluídas nos últimos 90 dias, pelo app ou pelo escritório (o número do filtro "Excluídas") */
export async function contarExcluidas(empresaId: string): Promise<number> {
  return prisma.despesaCampoHistorico.count({ where: { empresaId, acao: "EXCLUIDA", criadoEm: { gte: new Date(Date.now() - 90 * 86_400_000) } } });
}

/** D7 — as excluídas pelo colaborador nos últimos 90 dias (a trilha), da mais recente */
export async function despesasExcluidas(empresaId: string): Promise<DespesaExcluida[]> {
  const desde = new Date(Date.now() - 90 * 86_400_000);
  const l = await prisma.despesaCampoHistorico.findMany({ where: { empresaId, acao: "EXCLUIDA", criadoEm: { gte: desde } }, orderBy: [{ criadoEm: "desc" }, { id: "desc" }], select: { despesaId: true, tecnicoId: true, usuarioId: true, criadoEm: true, detalhes: true } });
  const tecs = [...new Set(l.map((x) => x.tecnicoId))];
  const nomes = new Map((tecs.length ? await prisma.tecnico.findMany({ where: { id: { in: tecs }, empresaId }, select: { id: true, nome: true } }) : []).map((t) => [t.id, t.nome]));
  const doEscritorio = l.filter((x) => x.detalhes.startsWith(PREFIXO_EXCLUIDA_ESCRITORIO) && x.usuarioId);
  const usuarios = new Map((doEscritorio.length ? await prisma.usuario.findMany({ where: { id: { in: [...new Set(doEscritorio.map((x) => x.usuarioId!))] }, empresaId }, select: { id: true, nome: true } }) : []).map((u) => [u.id, u.nome]));
  return l.map((x) => {
    const porEscritorio = x.detalhes.startsWith(PREFIXO_EXCLUIDA_ESCRITORIO);
    return {
      id: x.despesaId, colaborador: nomes.get(x.tecnicoId) ?? "Colaborador", em: x.criadoEm.toISOString(),
      detalhes: porEscritorio ? x.detalhes.slice(PREFIXO_EXCLUIDA_ESCRITORIO.length) : x.detalhes,
      porEscritorio, quem: porEscritorio && x.usuarioId ? usuarios.get(x.usuarioId) ?? null : null,
    };
  });
}

async function mapaDaEmpresa(empresaId: string, db: Prisma.TransactionClient | typeof prisma = prisma): Promise<MapaCategorias> {
  const c = await db.configuracao.findUnique({ where: { empresaId }, select: { despesasCampoCategorias: true } });
  return lerMapa(c?.despesasCampoCategorias);
}

/**
 * Aprova. Do próprio bolso: liga a despesa à conta a pagar do REEMBOLSO, pronta para pagar (lib/reembolso/servidor):
 * a do grupo do colaborador no dia do reembolso (a regra da empresa), ou uma conta própria ("na aprovação" ou
 * ANTECIPADA, com data e motivo — quem chama confere a permissão "Antecipar reembolso"). Dois cliques ou duas pessoas
 * ao mesmo tempo: só a primeira aprovação passa. Pela empresa (decisão do dono do produto, 12/12): nasce a conta a
 * pagar JÁ PAGA na conta ou no cartão que pagou (a escolhida, ou a sugerida: lib/financeiro/despesa-campo-conta), na
 * mesma transação; sem conta escolhida nem sugerida, não aprova (pede a conta).
 */
export async function aprovarDespesa(
  empresaId: string, id: string, usuarioId: string,
  /** `naoAprovaDe`: os colaboradores cujas despesas esta pessoa não aprova (lib/despesas-campo/propria-server) */
  op: { categoriaId?: string; antecipar?: { dia: string; motivo: string }; contaBancariaId?: string; centroCustoId?: string | null; naoAprovaDe?: string[] } = {},
  hoje: string = chaveHojeBR(),
): Promise<Resultado<{ contaPagarId: string | null; reembolso: ReembolsoDaAprovacao | null; contaEmpresa?: ContaDaDespesaEmpresa | null }>> {
  const d = await prisma.despesaCampo.findFirst({
    where: { id, empresaId },
    select: { id: true, status: true, pagamento: true, categoria: true, valor: true, descricao: true, tecnicoId: true, usuarioId: true, pagamentoMeio: true, contaBancariaId: true },
  });
  if (!d) return erro(404, "Despesa não encontrada. Atualize a página.");
  if (op.naoAprovaDe?.includes(d.tecnicoId)) return erro(403, MSG_DESPESA_PROPRIA);
  if (d.status !== "PENDENTE") return erro(409, MSG_JA_DECIDIDA);
  if (op.antecipar && op.antecipar.dia < hoje) return erro(400, "Para antecipar, escolha hoje ou uma data adiante.");
  // Pela empresa: a conta que pagou é conferida ANTES de travar (sem ela, nada muda); o comprovante é lido fora da
  // transação (pode ir ao armazenamento de arquivos)
  let contaEscolhida: string | null = null;
  if (d.pagamento === "EMPRESA") {
    contaEscolhida = op.contaBancariaId ?? (await contaSugeridaDaDespesa(empresaId, d)).sugerida;
    if (!contaEscolhida) return erro(422, MSG_ESCOLHA_CONTA);
  }
  const comprovante = await comprovanteDaDespesa(id);
  // Push "Despesa aprovada" para quem lançou, depois da resposta (relê a situação: transação desfeita não avisa)
  agendarPush(() => notificarDespesa({
    empresaId, despesaId: id, situacao: "APROVADA", autorUsuarioId: d.usuarioId,
    descricao: d.descricao || NOME_CATEGORIA[d.categoria as CategoriaDespesa], valor: Number(d.valor), url: URL_DESPESAS_APP,
  }));
  try {
    return await prisma.$transaction(async (tx): Promise<Resultado<{ contaPagarId: string | null; reembolso: ReembolsoDaAprovacao | null; contaEmpresa?: ContaDaDespesaEmpresa | null }>> => {
      // Trava: só a primeira aprovação passa (dois cliques ou duas pessoas ao mesmo tempo não geram duas contas)
      const { count } = await tx.despesaCampo.updateMany({ where: { id, empresaId, status: "PENDENTE" }, data: { status: "APROVADA", decididoPorId: usuarioId, decididoEm: new Date() } });
      if (!count) return erro(409, MSG_JA_DECIDIDA);
      // D7: o colaborador pode ter corrigido entre a tela e o clique — vale o que está gravado AGORA (a linha já está
      // travada pela aprovação: nenhuma correção entra depois daqui)
      const agora = await tx.despesaCampo.findUniqueOrThrow({ where: { id }, select: { pagamento: true, categoria: true, pagamentoMeio: true, contaBancariaId: true } });
      if (agora.pagamento === "EMPRESA") {
        // Virou "pela empresa" depois que a tela abriu: vale a sugerida agora; sem ela, desfaz a aprovação e pede a conta
        const conta = contaEscolhida ?? (await contaSugeridaDaDespesa(empresaId, agora, tx)).sugerida;
        if (!conta) throw new ErroContaDespesa(422, MSG_ESCOLHA_CONTA);
        const contaEmpresa = await lancarContaPagaDaDespesa(tx, {
          empresaId, despesaId: id, contaBancariaId: conta, usuarioId, categoriaId: op.categoriaId, centroCustoId: op.centroCustoId, comprovante,
        });
        return { ok: true as const, status: 200, dados: { contaPagarId: contaEmpresa.contaPagarId, reembolso: null, contaEmpresa } };
      }
      const reembolso = await ligarAoReembolso(tx, {
        empresaId, despesaId: id, tecnicoId: d.tecnicoId, categoria: agora.categoria as CategoriaDespesa, categoriaEscolhida: op.categoriaId,
        antecipar: op.antecipar ? { ...op.antecipar, usuarioId } : null, hoje,
        // Regra 2 do dono do produto: a conta do reembolso leva o comprovante
        comprovante, usuarioId,
      });
      return { ok: true as const, status: 200, dados: { contaPagarId: reembolso.contaPagarId, reembolso } };
    }, { timeout: 20_000 });
  } catch (e) {
    if (e instanceof ErroContaDespesa) return erro(e.status, e.message);
    if (e instanceof ErroConta) return erro(e.status, e.message);
    throw e;
  }
}


export async function recusarDespesa(empresaId: string, id: string, usuarioId: string, motivo: string): Promise<Resultado<{ recusada: true }>> {
  const d = await prisma.despesaCampo.findFirst({ where: { id, empresaId }, select: { status: true, usuarioId: true, categoria: true, descricao: true, valor: true } });
  if (!d) return erro(404, "Despesa não encontrada. Atualize a página.");
  const { count } = await prisma.despesaCampo.updateMany({ where: { id, empresaId, status: "PENDENTE" }, data: { status: "RECUSADA", motivoRecusa: motivo.trim(), decididoPorId: usuarioId, decididoEm: new Date() } });
  if (!count) return erro(409, MSG_JA_DECIDIDA);
  // Push "Despesa recusada" (com o motivo) para quem lançou, depois da resposta
  agendarPush(() => notificarDespesa({
    empresaId, despesaId: id, situacao: "RECUSADA", autorUsuarioId: d.usuarioId, motivo: motivo.trim(),
    descricao: d.descricao || NOME_CATEGORIA[d.categoria as CategoriaDespesa], valor: Number(d.valor), url: URL_DESPESAS_APP,
  }));
  return { ok: true, status: 200, dados: { recusada: true } };
}

/** O mapa de categorias como a tela mostra: a ligada (ou a de mesmo nome) de cada categoria fixa. */
export async function categoriasParaTela(empresaId: string) {
  const [mapa, ativas] = await Promise.all([mapaDaEmpresa(empresaId), prisma.categoriaFinanceira.findMany({ where: { empresaId, ativo: true, grupo: false, OR: [{ tipo: "DESPESA" }, { tipo: null }] }, orderBy: { nome: "asc" }, select: { id: true, nome: true } })]);
  return { mapa, ativas, efetivas: Object.fromEntries(Object.keys(NOME_CATEGORIA).map((c) => [c, categoriaFinanceiraDe(c as CategoriaDespesa, { mapa, ativas })])) as Record<CategoriaDespesa, string | null> };
}

export async function salvarMapa(empresaId: string, mapa: MapaCategorias): Promise<Resultado<{ mapa: MapaCategorias }>> {
  const ids = [...new Set(Object.values(mapa))];
  const validas = await prisma.categoriaFinanceira.count({ where: { empresaId, id: { in: ids } } });
  if (validas !== ids.length) return erro(400, "Categoria financeira inválida. Escolha outra.");
  await prisma.configuracao.upsert({ where: { empresaId }, create: { empresaId, despesasCampoCategorias: mapa }, update: { despesasCampoCategorias: mapa } });
  return { ok: true, status: 200, dados: { mapa } };
}

export const contarDespesasPendentes = (empresaId: string, naoAprovaDe: string[] = []) =>
  prisma.despesaCampo.count({ where: { empresaId, status: "PENDENTE", ...(naoAprovaDe.length && { tecnicoId: { notIn: naoAprovaDe } }) } });
