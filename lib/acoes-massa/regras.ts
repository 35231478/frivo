import type { Prisma, StatusContrato } from "@prisma/client";
import { registrarAlteracaoClienteFora } from "@/lib/clientes/alteracoes-server";
import { registrarAlteracaoEquipamento } from "@/lib/equipamento/historico-cadastro-server";
import { fecharAvisoDeQrInativo } from "@/lib/equipamento/etiqueta-inativo-server";
import { semDerrubar, sincronizarOcorrenciasDaOs } from "@/lib/pmoc-ocorrencias-auto-server";
import { retirarEquipamentoDasFuturas, textoRetirada } from "@/lib/pmoc-futuras-server";
import { prisma } from "@/lib/prisma";
import { acertarVendaDaOs } from "@/lib/estoque/venda-server";
import { confirmarRetornosDe, reabrirRetornosDe } from "@/lib/retornos/pendencia-server";
import { fecharPendenciasPeloOrcamento, reabrirPendenciasDoOrcamento, semDerrubarPendencia } from "@/lib/orcamentos/pendencia-server";
import { contratoGeraFinanceiro, devolverCobrancasDoCancelamento, encerrarFinanceiroDoContrato, gerarPrevisaoContratoContasReceber, reabrirOsDoContrato } from "@/lib/financeiro-server";
import { agendarPush, notificarOsCancelada } from "@/lib/push/eventos";
import { motivoBloqueioInativacao } from "@/lib/os-server";
import { anotarInativacao, cancelarPrevistasDoOrcamento, impactoColaborador, impactoEquipe, impactoOrcamento, impactoVeiculo } from "@/lib/inativacao-server";
import { gerarQrCodeEquipamento } from "@/lib/qrcode-server";
import { temModulo } from "@/lib/modulos/servidor";
import { MSG_MODULO_DESLIGADO } from "@/lib/modulos/catalogo";
import { CADASTROS, type EntidadeCadastro } from "@/lib/cadastros/registro";
import { REGRAS, type Registro } from "@/lib/cadastros/especificos";
import { concluidaTravada, MSG_CONCLUIDA_PEDE_REABRIR } from "@/lib/os/reabrir";
import { pode, type Permissoes } from "@/lib/permissoes";
import { ENCERRADAS, ROTULO_SITUACAO, type SituacaoAdmissao } from "@/lib/admissao/admissao";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { grupoDoCadastro, oCadastro } from "@/lib/auditoria/cadastro";
import { CICLO_RECOMECA } from "@/lib/orcamentos/ciclo";
import { registrarEvento } from "@/lib/orcamentos/ciclo-server";
import { conferirVaga } from "@/lib/assinatura/plano-da-empresa";
import { excluirRegistro } from "@/lib/exclusao/servidor";
import { ErroMesFechado } from "@/lib/financeiro/mes-fechado-server";

/**
 * Regras de inativar/reativar POR REGISTRO — a mesma função atende a ação individual (rotas
 * /api/<entidade>/[id]) e a ação em massa (/api/acoes-massa). Assim o lote nunca tem regra
 * diferente da tela de um registro só.
 *
 * Aqui NÃO se confere permissão (quem chama confere: a rota individual com o guard, o lote por
 * item). Toda busca filtra pelo empresaId recebido: id de outra empresa = "não encontrado".
 */

export interface ContextoItem {
  empresaId: string;
  usuarioId: string;
  usuarioNome: string;
  /** Texto que entra no histórico/observação (ex.: "Inativado em massa") */
  origem?: "individual" | "massa";
  motivo?: string;
  /** Papel e acessos de quem age (travas que dependem do ator: perfil/usuário com mais acesso que ele) */
  role?: string;
  permissoes?: Permissoes;
  /** Valores do formulário da ação (ex.: "aplicar dados fiscais"), já validados pela rota */
  dados?: Record<string, unknown>;
}

export type CodigoFalha = "nao_encontrado" | "sem_permissao" | "bloqueado" | "invalido" | "erro";

export type ResultadoItem =
  | { ok: true; detalhe?: string; dados?: Record<string, unknown> }
  | { ok: false; codigo: CodigoFalha; motivo: string };

export const ok = (detalhe?: string, dados?: Record<string, unknown>): ResultadoItem => ({ ok: true, detalhe, dados });
/** Feito, mas a ação contrária não devolve o registro ao que era: o lote não oferece Desfazer para ele */
export const okSemVolta = (detalhe?: string): ResultadoItem => ok(detalhe, { semVolta: true });
export const falha = (codigo: CodigoFalha, motivo: string): ResultadoItem => ({ ok: false, codigo, motivo });
const NAO_ENCONTRADO = falha("nao_encontrado", "Registro não encontrado. Atualize a página.");

/** O item mudou agora e a ação contrária o devolve ao que era: a tela pode oferecer Desfazer para ele */
export const voltaInteiro = (def: { reversa?: string }, r: ResultadoItem): boolean =>
  !!def.reversa && r.ok && !r.detalhe?.startsWith("Já") && !r.dados?.semVolta;

/** HTTP para a rota individual (mantém os status de antes: 404 / 403 / 409 / 400). */
export function statusHttp(r: ResultadoItem) {
  if (r.ok) return 200;
  return { nao_encontrado: 404, sem_permissao: 403, bloqueado: 409, invalido: 400, erro: 500 }[r.codigo];
}

const sufixoMassa = (ctx: ContextoItem) => (ctx.origem === "massa" ? " (ação em massa)" : "");

/* ───────── Ordem de serviço: inativar = CANCELADA (não cancela OS que entrou no financeiro) ───────── */
export async function cancelarOs(id: string, ctx: ContextoItem, opts: {
  recusa?: boolean;
  /** Só cancela se a OS ainda atende isto na hora de gravar (o portal: ninguém saiu para atender); senão, `motivo` */
  enquanto?: { where: Prisma.OrdemServicoWhereInput; motivo: string };
} = {}): Promise<ResultadoItem> {
  const os = await prisma.ordemServico.findFirst({ where: { id, empresaId: ctx.empresaId }, select: { id: true, status: true } });
  if (!os) return NAO_ENCONTRADO;
  if (os.status === "CANCELADA") return ok("Já estava cancelada");
  if (concluidaTravada(os.status, ctx.permissoes, ctx.role)) return falha("sem_permissao", MSG_CONCLUIDA_PEDE_REABRIR);
  const bloqueio = await motivoBloqueioInativacao(id);
  if (bloqueio) return falha("bloqueado", bloqueio);
  const cancelou = await prisma.$transaction(async (tx) => {
    if (opts.enquanto) {
      const { count } = await tx.ordemServico.updateMany({ where: { AND: [{ id, empresaId: ctx.empresaId }, opts.enquanto.where] }, data: { status: "CANCELADA" } });
      if (!count) return false;
    } else await tx.ordemServico.update({ where: { id }, data: { status: "CANCELADA" } });
    await acertarVendaDaOs(tx, { empresaId: ctx.empresaId, usuarioId: ctx.usuarioId }, id);
    await reabrirRetornosDe(tx, ctx.empresaId, { osId: id });
    return true;
  });
  if (!cancelou) return falha("bloqueado", opts.enquanto!.motivo);
  // Os técnicos das atividades em aberto recebem o push "OS cancelada" (depois da resposta)
  agendarPush(() => notificarOsCancelada(ctx.empresaId, id, ctx.motivo));
  await prisma.osHistorico.create({
    data: {
      ordemServicoId: id, usuarioId: ctx.usuarioId,
      acao: opts.recusa ? "Solicitação recusada" : `OS inativada (cancelada)${sufixoMassa(ctx)}`,
      detalhes: `${os.status} → CANCELADA${ctx.motivo ? ` — Motivo: ${ctx.motivo}` : ""}`, criadoEm: new Date(),
    },
  });
  // PMOC: a ocorrência automática da OS sai (fica na trilha)
  await semDerrubar("OS cancelada", () => sincronizarOcorrenciasDaOs(id, ctx.empresaId, ctx.usuarioId));
  return ok();
}

/* ───────── Equipamento: ativo true/false ───────── */
export async function definirAtivoEquipamento(id: string, ativo: boolean, ctx: ContextoItem): Promise<ResultadoItem> {
  const e = await prisma.equipamento.findFirst({ where: { id, empresaId: ctx.empresaId }, select: { ativo: true } });
  if (!e) return NAO_ENCONTRADO;
  if (e.ativo === ativo) return ok(ativo ? "Já estava ativo" : "Já estava inativo");
  await prisma.equipamento.update({ where: { id }, data: { ativo } });
  // Histórico do cadastro do equipamento (Inativar e Reativar, também em massa): Situação de → para
  await registrarAlteracaoEquipamento(id, ativo ? "REATIVADO" : "INATIVADO", ctx, { ativo: e.ativo }, { ativo });
  if (ativo) {
    await fecharAvisoDeQrInativo(ctx.empresaId, id, ctx.usuarioId);
    return ok();
  }
  // PMOC B-1: o inativado sai sozinho das OS futuras (não iniciadas) dos planos; o plano registra o aviso
  const retirada = await retirarEquipamentoDasFuturas(id, {
    empresaId: ctx.empresaId, usuarioId: ctx.usuarioId,
    podeCancelarOs: !!ctx.permissoes && pode(ctx.permissoes, "ordens", "excluir", ctx.role),
  }, "inativado");
  const aviso = textoRetirada(retirada);
  // Reativar não devolve o equipamento às OS de onde ele saiu
  return aviso ? okSemVolta(aviso) : ok();
}

/** Gera (e vincula) um QR para o equipamento; se já tiver, só devolve o QR existente. */
export async function gerarQrEquipamento(id: string, ctx: ContextoItem): Promise<ResultadoItem> {
  const e = await prisma.equipamento.findFirst({ where: { id, empresaId: ctx.empresaId }, select: { qrcode: { select: { id: true, codigo: true } } } });
  if (!e) return NAO_ENCONTRADO;
  if (e.qrcode) return ok(`Já tinha o QR ${e.qrcode.codigo}`, { qrcodeId: e.qrcode.id });
  // QR Codes desligado: o lote recusa o item com o motivo, em vez de gerar etiqueta de um módulo
  // que a empresa não usa (o que JÁ tem etiqueta acima continua respondendo com o código dele).
  if (!(await temModulo(ctx.empresaId, "qrcodes"))) return { ok: false, codigo: "sem_permissao", motivo: MSG_MODULO_DESLIGADO("qrcodes") };
  const qr = await gerarQrCodeEquipamento(ctx.empresaId, id);
  return ok(`QR ${qr.codigo} gerado`, { qrcodeId: qr.id });
}

/* ───────── Cadastros padronizados (produtos, serviços, cargos, categorias): ativo true/false ─────────
 * Única função de ativar/inativar desses cadastros: a usam a rota genérica /api/cadastros, as rotas
 * antigas (/api/produtos…) e as ações em massa. Nunca apaga: só ativo=false. */
type DelegateAtivo = {
  findFirst: (a: { where: { id: string; empresaId: string } }) => Promise<(Record<string, unknown> & { id: string; ativo: boolean }) | null>;
  update: (a: { where: { id: string }; data: { ativo: boolean } }) => Promise<unknown>;
};
export async function definirAtivoCadastro(entidade: EntidadeCadastro, id: string, ativo: boolean, ctx: ContextoItem): Promise<ResultadoItem> {
  const tabela = (prisma as unknown as Record<string, DelegateAtivo>)[CADASTROS[entidade].modelo];
  const r = await tabela.findFirst({ where: { id, empresaId: ctx.empresaId } });
  if (!r) return NAO_ENCONTRADO;
  if (r.ativo === ativo) return ok(ativo ? "Já estava ativo" : "Já estava inativo");
  // Travas do cadastro (perfil padrão, o próprio usuário, último admin…): nunca puladas, nem em massa
  const bloqueio = await verificarAtivoCadastro(entidade, r, ativo, ctx);
  if (bloqueio) return falha("bloqueado", bloqueio);
  await tabela.update({ where: { id }, data: { ativo } });
  await REGRAS[entidade]?.depoisDoAtivo?.(r as Registro, ativo);
  // Login inativado: o convite aberto termina (o bloqueio pela ficha já fazia); reativar pede um convite novo
  if (entidade === "usuarios" && !ativo) {
    const { encerrarConvitesAbertos } = await import("@/lib/acesso/convite-acesso");
    await encerrarConvitesAbertos(id, "BLOQUEADO");
  }
  await registrarTrilha({
    empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, grupo: grupoDoCadastro(entidade), nome: String(r.nome ?? ""),
    acao: `${ativo ? "Reativou" : "Inativou"} ${oCadastro(CADASTROS[entidade])}`, mudancas: situacaoNaTrilha(ativo, ctx.motivo),
  });
  return ok();
}

const situacaoNaTrilha = (ativo: boolean, motivo?: string | null) =>
  [`Situação: ${ativo ? "Inativo → Ativo" : "Ativo → Inativo"}`, motivo?.trim() ? `Motivo: ${motivo.trim()}` : ""];

/** O que impede mudar o `ativo` deste registro (null = pode). Sem acessos no contexto, trava (seguro). */
export async function verificarAtivoCadastro(entidade: EntidadeCadastro, registro: Registro, ativo: boolean, ctx: ContextoItem) {
  const regra = REGRAS[entidade]?.bloqueioAtivo;
  const bloqueio = regra ? await regra(registro, ativo, { id: ctx.usuarioId, empresaId: ctx.empresaId, role: ctx.role, permissoes: ctx.permissoes ?? {} }) : null;
  if (bloqueio) return bloqueio;
  // D-15: conta financeira com saldo não se inativa (também em massa e pela API); antes, transferir o saldo
  if (entidade === "contas-bancarias" && !ativo) {
    const { bloqueioSaldoAoInativar } = await import("@/lib/financeiro/inativar-conta-server");
    return bloqueioSaldoAoInativar(ctx.empresaId, String(registro.id));
  }
  return null;
}

/* ───────── Cliente: ativo true/false ───────── */
export async function definirAtivoCliente(id: string, ativo: boolean, ctx: ContextoItem): Promise<ResultadoItem> {
  const c = await prisma.cliente.findFirst({ where: { id, empresaId: ctx.empresaId }, select: { ativo: true } });
  if (!c) return NAO_ENCONTRADO;
  if (c.ativo === ativo) return ok(ativo ? "Já estava ativo" : "Já estava inativo");
  await prisma.cliente.update({ where: { id }, data: { ativo } });
  // Histórico do cadastro (como no Field): inativar e reativar entram com quem fez (o código gravado segue ARQUIVADO/DESARQUIVADO)
  await registrarAlteracaoClienteFora(id, ativo ? "DESARQUIVADO" : "ARQUIVADO", ctx, { ativo: c.ativo }, { ativo });
  return ok();
}

/* ───────── Orçamento: inativar = CANCELADO (com bloqueios); reativar = RASCUNHO ───────── */
/** `ignorarOsId`: a OS que vira garantia no mesmo pedido (D-35) não segura o orçamento. `detalhe`: o que a linha do tempo diz */
export async function cancelarOrcamento(id: string, ctx: ContextoItem, op: { ignorarOsId?: string; detalhe?: string } = {}): Promise<ResultadoItem> {
  const o = await prisma.orcamento.findFirst({ where: { id, empresaId: ctx.empresaId }, select: { status: true, codigo: true } });
  if (!o) return NAO_ENCONTRADO;
  if (o.status === "CANCELADO") return ok("Já estava cancelado");
  const impacto = await impactoOrcamento(id, ctx.empresaId, { ignorarOsId: op.ignorarOsId });
  if (impacto?.bloqueio) return falha("bloqueado", impacto.bloqueio);
  // Opção A (P2): a previsão antiga (conta PREVISTO da aprovação) é cancelada junto, com motivo e evento
  const recusa = await prisma.$transaction(async (tx) => {
    await tx.orcamento.update({ where: { id }, data: { status: "CANCELADO", lembretesAtivos: false } });
    await cancelarPrevistasDoOrcamento(tx, { id, codigo: o.codigo, empresaId: ctx.empresaId }, ctx.usuarioId);
    await reabrirRetornosDe(tx, ctx.empresaId, { orcamentoId: id });
    // Quem cancelou e quando, também em massa (a tela de Leads do site mostra isso)
    await registrarEvento({ empresaId: ctx.empresaId, orcamentoId: id, tipo: "STATUS", usuarioId: ctx.usuarioId, detalhe: op.detalhe ?? "Cancelado" }, tx);
  }).then(() => null, (e) => { if (e instanceof ErroMesFechado) return e.message; throw e; });
  if (recusa) return falha("bloqueado", recusa);
  // A vistoria que pediu este orçamento volta à fila "Orçamento a fazer"
  await semDerrubarPendencia(() => reabrirPendenciasDoOrcamento(ctx.empresaId, { id, codigo: o.codigo }, ctx.usuarioId));
  // Frivo IA, Fase 3: os documentos do "Elaborar com a IA" saem da Anthropic (no Frivo ficam, como os anexos)
  const { apagarCopiasIaDoOrcamento } = await import("@/lib/ia/orcamento/documentos-server");
  await apagarCopiasIaDoOrcamento(ctx.empresaId, id);
  return ok();
}

/** Excluir de vez, pela mesma regra do Excluir da linha (lib/exclusao/servidor): o aprovado e o que está em uso ficam */
export async function excluirOrcamento(id: string, ctx: ContextoItem): Promise<ResultadoItem> {
  const r = await excluirRegistro("orcamento", id, { id: ctx.usuarioId, empresaId: ctx.empresaId, role: ctx.role, permissoes: ctx.permissoes });
  if (r.ok) return ok("Excluído");
  return falha(r.status === 404 ? "nao_encontrado" : r.status === 403 ? "sem_permissao" : "bloqueado", r.erro);
}

export async function reativarOrcamento(id: string, ctx: ContextoItem): Promise<ResultadoItem> {
  const o = await prisma.orcamento.findFirst({ where: { id, empresaId: ctx.empresaId }, select: { status: true, codigo: true, osOrigemId: true, ordensServico: { select: { ordemServicoId: true } } } });
  if (!o) return NAO_ENCONTRADO;
  if (o.status !== "CANCELADO") return ok("Não estava cancelado", { status: o.status });
  // PJ4.2b (decisão 2): as comissões da aprovação anterior ficam "substituídas" (histórico); a nova aprovação gera
  // com o valor e as regras do dia. Na mesma transação: ou reativa e substitui, ou nada muda.
  const { substituirComissoesNaReativacao } = await import("@/lib/comissoes/servidor");
  await prisma.$transaction(async (tx) => {
    // O ciclo recomeça, como no "Voltar para rascunho": o envio, a visualização e a data da aprovação eram da versão
    // cancelada (a linha do tempo guarda quem aprovou, quando e o IP), e os lembretes que o cancelamento desligou
    // voltam. O CPF e a imagem da assinatura ficam no registro até a próxima aprovação: são a prova do aceite antigo
    await tx.orcamento.update({
      where: { id },
      data: {
        status: "RASCUNHO", lembretesAtivos: true, ...CICLO_RECOMECA, assinadoEm: null,
      },
    });
    await substituirComissoesNaReativacao(tx, ctx.empresaId, id);
    await confirmarRetornosDe(tx, ctx.empresaId, { orcamentoId: id }, ctx.usuarioNome);
    await registrarEvento({ empresaId: ctx.empresaId, orcamentoId: id, tipo: "STATUS", usuarioId: ctx.usuarioId, detalhe: "Reaberto" }, tx);
  }, { timeout: 60_000 });
  // O orçamento vale de novo: a pendência que o cancelamento devolveu à fila fecha com ele
  await semDerrubarPendencia(() => fecharPendenciasPeloOrcamento(ctx.empresaId, { id, codigo: o.codigo }, [o.osOrigemId, ...o.ordensServico.map((v) => v.ordemServicoId)], ctx.usuarioId));
  return ok(undefined, { status: "RASCUNHO" });
}

/* ───────── Contrato: troca de status com histórico (mesma regra da tela do contrato) ───────── */
export async function mudarStatusContrato(id: string, novo: StatusContrato, ctx: ContextoItem): Promise<ResultadoItem> {
  const c = await prisma.contrato.findFirst({ where: { id, empresaId: ctx.empresaId }, select: { status: true, numero: true } });
  if (!c) return NAO_ENCONTRADO;
  if (c.status === novo) return falha("invalido", "O contrato já está nesta situação. Atualize a página.");
  // Cancelado por engano: as cobranças dos meses já prestados voltam junto (antes de o histórico receber a volta)
  if (c.status === "CANCELADO" && contratoGeraFinanceiro(novo)) await devolverCobrancasDoCancelamento(id, c.numero, ctx.usuarioId).catch(() => 0);
  const [, historico] = await prisma.$transaction([
    prisma.contrato.update({ where: { id }, data: { status: novo } }),
    prisma.contratoHistoricoStatus.create({
      data: { empresaId: ctx.empresaId, contratoId: id, statusAnterior: c.status, statusNovo: novo, motivo: ctx.motivo || null, usuarioId: ctx.usuarioId },
      include: { usuario: { select: { id: true, nome: true } } },
    }),
  ]);
  // CO2: saiu de ATIVO → limpa a receita fantasma (previsões PREVISTO e OS futuras intocadas);
  // voltou a ATIVO → regenera as previsões dali em diante e devolve à agenda as OS futuras que a saída cancelou.
  if (!contratoGeraFinanceiro(novo)) {
    await encerrarFinanceiroDoContrato(id, `Contrato ${novo.toLowerCase().replace(/_/g, " ")}${ctx.motivo ? ` — ${ctx.motivo}` : ""}`, ctx.usuarioId).catch(() => null);
  } else {
    await gerarPrevisaoContratoContasReceber(id, ctx.usuarioId).catch(() => 0);
    await reabrirOsDoContrato(id, `Contrato voltou a ativo${ctx.motivo ? ` — ${ctx.motivo}` : ""}`, ctx.usuarioId).catch(() => 0);
  }
  // COM-1.2: fechou (saiu de "Aguardando assinatura") gera a comissão do vendedor; renovou gera se a empresa quiser;
  // parou/voltou recalcula (as mensalidades dali em diante param de gerar). Nunca derruba a troca de status.
  const { comissoesDoContratoNoStatus } = await import("@/lib/comissoes/contrato-server");
  await comissoesDoContratoNoStatus(ctx.empresaId, id, c.status, novo);
  // Retorno programado: o cliente passou a ter contrato ativo, os retornos em aberto dele encerram (nunca derruba)
  if (novo === "ATIVO") {
    const { encerrarRetornosPorContrato } = await import("@/lib/retornos/servidor");
    await encerrarRetornosPorContrato(ctx.empresaId, id);
  }
  return ok(undefined, { historico });
}

/** Em massa, "inativar" contrato = SUSPENDER (reversível). Encerrado/cancelado não muda. */
export async function suspenderContrato(id: string, ctx: ContextoItem): Promise<ResultadoItem> {
  const c = await prisma.contrato.findFirst({ where: { id, empresaId: ctx.empresaId }, select: { status: true } });
  if (!c) return NAO_ENCONTRADO;
  if (c.status === "SUSPENSO") return ok("Já estava suspenso");
  if (c.status === "ENCERRADO" || c.status === "CANCELADO")
    return falha("bloqueado", `Contrato ${c.status === "ENCERRADO" ? "encerrado" : "cancelado"}: a suspensão não é possível.`);
  return mudarStatusContrato(id, "SUSPENSO", { ...ctx, motivo: ctx.motivo || `Suspenso${sufixoMassa(ctx)}` });
}

/** Em massa, "reativar" contrato = SUSPENSO → ATIVO. Encerrado/cancelado só pela tela do contrato. */
export async function reativarContrato(id: string, ctx: ContextoItem): Promise<ResultadoItem> {
  const c = await prisma.contrato.findFirst({ where: { id, empresaId: ctx.empresaId }, select: { status: true } });
  if (!c) return NAO_ENCONTRADO;
  if (c.status === "ATIVO") return ok("Já estava ativo");
  if (c.status !== "SUSPENSO")
    return falha("bloqueado", `Só contratos suspensos são reativados em massa (este está ${c.status.toLowerCase().replace(/_/g, " ")}). Altere pela tela do contrato.`);
  return mudarStatusContrato(id, "ATIVO", { ...ctx, motivo: ctx.motivo || `Reativado${sufixoMassa(ctx)}` });
}

/* ───────── Veículo: inativar = INATIVO (+ anotação); reativar = ATIVO ───────── */
export async function inativarVeiculo(id: string, ctx: ContextoItem): Promise<ResultadoItem> {
  const v = await prisma.veiculo.findFirst({ where: { id, empresaId: ctx.empresaId }, select: { placa: true, status: true, observacoes: true } });
  if (!v) return NAO_ENCONTRADO;
  if (v.status === "INATIVO") return ok("Já estava inativo");
  const impacto = await impactoVeiculo(id, ctx.empresaId);
  if (impacto?.bloqueio) return falha("bloqueado", impacto.bloqueio);
  await prisma.veiculo.update({
    where: { id },
    data: { status: "INATIVO", observacoes: anotarInativacao(v.observacoes, ctx.usuarioNome, ctx.motivo ?? "", `Inativado${sufixoMassa(ctx)}`) },
  });
  await registrarTrilha({
    empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, grupo: "VEICULO", nome: v.placa,
    acao: "Inativou o veículo", mudancas: situacaoNaTrilha(false, ctx.motivo),
  });
  // Em manutenção: Reativar volta como Ativo, e não como estava
  return v.status !== "ATIVO" ? okSemVolta() : ok();
}

export async function reativarVeiculo(id: string, ctx: ContextoItem): Promise<ResultadoItem> {
  const v = await prisma.veiculo.findFirst({ where: { id, empresaId: ctx.empresaId }, select: { placa: true, status: true } });
  if (!v) return NAO_ENCONTRADO;
  if (v.status !== "INATIVO") return ok("Já estava ativo");
  await prisma.veiculo.update({ where: { id }, data: { status: "ATIVO" } });
  await registrarTrilha({
    empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, grupo: "VEICULO", nome: v.placa,
    acao: "Reativou o veículo", mudancas: situacaoNaTrilha(true, ctx.motivo),
  });
  return ok();
}

/* ───────── Colaborador: inativar = ativo false + INATIVO (+ anotação); reativar = ATIVO ───────── */
export async function inativarColaborador(id: string, ctx: ContextoItem): Promise<ResultadoItem> {
  const t = await prisma.tecnico.findFirst({ where: { id, empresaId: ctx.empresaId }, select: { nome: true, ativo: true, statusColaborador: true, observacoes: true } });
  if (!t) return NAO_ENCONTRADO;
  if (!t.ativo) return ok("Já estava inativo");
  const impacto = await impactoColaborador(id, ctx.empresaId);
  if (impacto?.bloqueio) return falha("bloqueado", impacto.bloqueio);
  await prisma.tecnico.update({
    where: { id },
    data: { ativo: false, statusColaborador: "INATIVO", observacoes: anotarInativacao(t.observacoes, ctx.usuarioNome, ctx.motivo ?? "", `Inativado${sufixoMassa(ctx)}`) },
  });
  await registrarTrilha({
    empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, grupo: "EQUIPE", nome: t.nome,
    acao: "Inativou o colaborador", mudancas: situacaoNaTrilha(false, ctx.motivo),
  });
  // De férias ou afastado: Reativar volta como Ativo, e não como estava
  return t.statusColaborador && t.statusColaborador !== "ATIVO" ? okSemVolta() : ok();
}

/** EQ-02: o texto do bloqueio de reativar quem tem admissão digital aberta (a situação entre parênteses) */
export const msgAdmissaoAberta = (situacao: string) =>
  `Tem admissão digital aberta (${ROTULO_SITUACAO[situacao as SituacaoAdmissao] ?? situacao}): conclua ou cancele pela Admissão.`;

export async function reativarColaborador(id: string, ctx: ContextoItem): Promise<ResultadoItem> {
  const t = await prisma.tecnico.findFirst({ where: { id, empresaId: ctx.empresaId }, select: { nome: true, ativo: true, tipoEquipe: true, dataDemissao: true } });
  if (!t) return NAO_ENCONTRADO;
  if (t.ativo) return ok("Já estava ativo");
  // Assinatura do Frivo: reativar um técnico de campo ocupa vaga do plano
  if (t.tipoEquipe === "CAMPO") {
    const semVaga = await conferirVaga(ctx.empresaId, "tecnicos");
    if (semVaga) return falha("bloqueado", semVaga);
  }
  // EQ-02: a admissão digital cria o colaborador inativo e só "Admitir" o ativa; reativar por fora deixaria
  // a admissão aberta. Vale para o botão, o status do formulário e a ação em massa (todos passam por aqui).
  const aberta = await prisma.admissao.findFirst({
    where: { empresaId: ctx.empresaId, colaboradorId: id, situacao: { notIn: [...ENCERRADAS] } }, select: { situacao: true },
  });
  if (aberta) return falha("bloqueado", msgAdmissaoAberta(aberta.situacao));
  // Reativar um demitido é readmitir: a demissão sai (data e motivo), como no Field
  await prisma.tecnico.update({ where: { id }, data: { ativo: true, statusColaborador: "ATIVO", dataDemissao: null, motivoDemissao: null } });
  await registrarTrilha({
    empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, grupo: "EQUIPE", nome: t.nome,
    acao: "Reativou o colaborador", mudancas: situacaoNaTrilha(true, ctx.motivo),
  });
  // Readmitido: Inativar não traz de volta a data e o motivo da demissão
  return t.dataDemissao ? okSemVolta() : ok();
}

/* ───────── Equipe: inativar = status INATIVA (+ anotação); reativar = ATIVA ─────────
 * Única função: botão Inativar (DELETE), select de status do formulário (PUT) e reativar (PATCH). */
export async function inativarEquipe(id: string, ctx: ContextoItem): Promise<ResultadoItem> {
  const e = await prisma.equipe.findFirst({ where: { id, empresaId: ctx.empresaId }, select: { nome: true, status: true, observacoes: true } });
  if (!e) return NAO_ENCONTRADO;
  if (e.status === "INATIVA") return ok("Já estava inativa");
  const impacto = await impactoEquipe(id, ctx.empresaId);
  if (impacto?.bloqueio) return falha("bloqueado", impacto.bloqueio);
  await prisma.equipe.update({
    where: { id },
    data: { status: "INATIVA", observacoes: anotarInativacao(e.observacoes, ctx.usuarioNome, ctx.motivo ?? "", `Inativada${sufixoMassa(ctx)}`) },
  });
  await registrarTrilha({
    empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, grupo: "EQUIPE", nome: e.nome,
    acao: "Inativou a equipe", mudancas: situacaoNaTrilha(false, ctx.motivo),
  });
  return ok();
}

export async function reativarEquipe(id: string, ctx: ContextoItem): Promise<ResultadoItem> {
  const e = await prisma.equipe.findFirst({ where: { id, empresaId: ctx.empresaId }, select: { nome: true, status: true } });
  if (!e) return NAO_ENCONTRADO;
  if (e.status === "ATIVA") return ok("Já estava ativa");
  await prisma.equipe.update({ where: { id }, data: { status: "ATIVA" } });
  await registrarTrilha({
    empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, grupo: "EQUIPE", nome: e.nome,
    acao: "Reativou a equipe", mudancas: situacaoNaTrilha(true, ctx.motivo),
  });
  return ok();
}
