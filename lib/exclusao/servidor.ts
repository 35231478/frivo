import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { consultasPara, contarVinculos, type ConsultaVinculo } from "@/lib/cadastros/vinculos";
import { impactoColaborador } from "@/lib/inativacao-server";
import { apagarCopiasIaDoOrcamento } from "@/lib/ia/orcamento/documentos-server";
import { podeEditarPedido, type UsuarioPedido } from "@/lib/compras/pedido";
import { desvincularNota, ErroConciliacao } from "@/lib/compras/conciliacao-server";
import { desfazerRecebimentos, ErroRecebimento, recebimentosValendo } from "@/lib/compras/recebimento-server";
import { ErroMesFechado } from "@/lib/financeiro/mes-fechado-server";
import { excluirContaReceber } from "@/lib/financeiro/conta-receber-server";
import { ErroConta } from "@/lib/financeiro/erro-conta";
import { pode, type Permissoes } from "@/lib/permissoes";
import { TIPOS_EXCLUIVEIS, type PreviaExclusao, type TipoExcluivel } from "@/lib/exclusao/tipos";

type Tx = Prisma.TransactionClient;
type Linha = Record<string, unknown> & { id: string };

/**
 * CE-01: excluir de vez o que foi criado por engano. Uso = qualquer registro que aponta para ele, aberto ou fechado
 * (lido do schema: tabela nova entra sozinha). Várias dessas relações são Cascade ou SetNull no banco, então a
 * conferência é aqui: dentro da transação, com a linha trancada (FOR UPDATE segura quem tentar criar um vínculo no meio).
 */
interface Def {
  modelo: string;
  tabela: string;
  /** Partes do próprio registro: saem junto e não contam como uso */
  partes?: readonly string[];
  /** Ids sem chave estrangeira no banco */
  soltos?: readonly (readonly [modelo: string, campo: string, lista?: boolean])[];
  /** Usos que dependem do conteúdo (ex.: o evento de envio, e não o de criação) */
  extras?: readonly ConsultaVinculo[];
  nome: (r: Linha) => string;
  /** O que impede pela situação do próprio registro */
  trava?: (r: Linha, tx: Tx, ator: AtorExclusao) => Promise<string | null> | string | null;
  /** Partes que o banco não leva junto (Restrict) */
  antes?: (id: string, tx: Tx, ator: AtorExclusao) => Promise<unknown>;
  /** O que a exclusão desfaz junto, para a pergunta (null = nada) */
  leva?: (r: Linha, tx: Tx) => Promise<string | null>;
  /** O que continua depois da exclusão, em frase pronta (null = nada a dizer) */
  fica?: (r: Linha, tx: Tx) => Promise<string | null>;
}

const texto = (campo: string) => (r: Linha) => String(r[campo] ?? "");

/** A compra tem recebimento sem NF valendo (nada disso muda se já foi devolvido) */
const recebidaSemNf = async (pedidoId: string, tx: Tx) =>
  recebimentosValendo(await tx.pedidoCompraRecebimento.findMany({ where: { pedidoId }, select: { itens: { select: { quantidade: true, quantidadeDevolvida: true } } } })).length > 0;

/**
 * As cobranças do contrato que ninguém usou ainda: previstas (nascem ao salvar) ou canceladas, sem nada recebido, sem
 * fatura, sem nota, sem boleto e sem aviso enviado. Saem com o contrato, como no Conta Azul; qualquer outra segura a exclusão.
 */
const SO_PREVISTA = {
  status: { in: ["PREVISTO", "CANCELADO"] }, valorRecebido: 0, medicaoId: null, boletoEmitidoEm: null, boletoPedidoSituacao: null, notificacaoEnviadaEm: null,
  notasFiscais: { none: {} },
} satisfies Prisma.ContaReceberWhereInput;

/** As NF ligadas à compra: por item ou só apontando para ela */
const notasDaCompra = (pedidoId: string, tx: Tx) =>
  tx.notaCompra.findMany({ where: { OR: [{ pedidoCompraId: pedidoId }, { vinculosPedido: { some: { pedidoId } } }] }, orderBy: { numero: "asc" }, select: { id: true, numero: true } });

const DEFS: Record<TipoExcluivel, Def> = {
  contrato: {
    modelo: "Contrato", tabela: "contratos", nome: texto("numero"),
    partes: ["ContratoItem", "ContratoRecorrenciaLocal", "ContratoPrazoAtendimento", "ContratoHistoricoStatus", "ContratoUnidade", "ContaReceber"],
    extras: [{ modelo: "ContaReceber", where: (id) => ({ contratoId: id, excluidaEm: null, NOT: SO_PREVISTA }) }],
    trava: (r) => (r.origemOrcamentoId ? "Contrato gerado por um orçamento aprovado: cancele." : null),
    leva: async (r, tx) => ((await tx.contaReceber.count({ where: { contratoId: r.id, excluidaEm: null } })) ? "as cobranças previstas" : null),
    antes: async (id, tx, ator) => {
      const { numero } = await tx.contrato.findUniqueOrThrow({ where: { id }, select: { numero: true } });
      const contas = await tx.contaReceber.findMany({
        where: { contratoId: id, empresaId: ator.empresaId, excluidaEm: null },
        select: { id: true, numero: true, valor: true, status: true, canceladaEm: true, motivoCancelamento: true },
      });
      for (const conta of contas) await excluirContaReceber(tx, { empresaId: ator.empresaId, usuarioId: ator.id, conta, justificativa: `Contrato ${numero} excluído` });
    },
  },
  orcamento: {
    modelo: "Orcamento", tabela: "orcamentos", nome: texto("codigo"),
    partes: ["OrcamentoAnexo", "OrcamentoIaDocumento", "OrcamentoIaMensagem", "OrcamentoIaItem", "OrcamentoIaAjuste", "OrcamentoEvento", "OrcamentoVersao",
      "OrcamentoServico", "OrcamentoProduto", "OrcamentoDespesa", "OrcamentoMaterial", "OrcamentoMarcadorVinculo"],
    soltos: [["PedidoClienteLembrete", "orcamentoId"]],
    // Como no Conta Azul, o enviado, o visualizado, o recusado e o cancelado saem. O aprovado tem o aceite do cliente: fica
    trava: (r) => {
      if (r.pedidoClienteId) return "Orçamento com pedido do cliente: cancele.";
      return r.status === "APROVADO" || r.status === "CONVERTIDA" || r.assinadoEm ? "Orçamento aprovado não se exclui: cancele." : null;
    },
    leva: (r) => Promise.resolve(r.enviadoEm || r.visualizadoEm ? "o link que o cliente recebeu" : null),
  },
  obra: {
    modelo: "Projeto", tabela: "projetos", nome: texto("numero"),
    // A parcela é o plano; o que ela gerou é a conta a receber, que aponta para a obra e conta como uso
    partes: ["ProjetoEtapa", "ProjetoHistorico", "ProjetoCapitulo", "ProjetoItem", "ProjetoParcela"],
  },
  pmoc: {
    modelo: "Pmoc", tabela: "pmocs", nome: texto("nome"),
    partes: ["PmocHistorico", "PmocAviso", "PmocEquipamento", "PmocAmbiente", "PmocCronograma"],
    trava: async (r, tx) => {
      if (r.status !== "RASCUNHO") return "PMOC publicado não se exclui: inative.";
      const publicado = await tx.pmocHistorico.count({ where: { pmocId: r.id, acao: "Plano publicado" } });
      return publicado ? "PMOC que já foi publicado não se exclui: inative." : null;
    },
  },
  equipamento: {
    modelo: "Equipamento", tabela: "equipamentos", nome: (r) => String(r.nome || [r.marca, r.modelo].filter(Boolean).join(" ") || "sem nome"),
    partes: ["EquipamentoAlteracao"],
    soltos: [["Qrcode", "canceladoEquipamentoId"], ["Comissao", "equipamentoId"], ["ComissaoRevisao", "equipamentoId"]],
  },
  equipe: { modelo: "Equipe", tabela: "equipes", nome: texto("nome"), partes: ["Tecnico"] },
  colaborador: {
    modelo: "Tecnico", tabela: "tecnicos", nome: texto("nome"),
    partes: ["TecnicoPosicao", "ColaboradorFolha", "ColaboradorDependente", "DesempenhoParticipante", "TipoOs"],
    soltos: [["ContratoRecorrenciaLocal", "tecnicoId"], ["DespesaCampoHistorico", "tecnicoId"], ["FolhaSnapshot", "colaboradorId"],
      ["PmocOcorrencia", "indicadaPorTecnicoId"], ["Comissao", "tecnicoId"], ["ProjetoApontamento", "tecnicoId"]],
    trava: async (r) => {
      const usuario = (await impactoColaborador(r.id, String(r.empresaId)))?.usuarioVinculado;
      return usuario ? "Colaborador com usuário de acesso: inative." : null;
    },
  },
  veiculo: {
    modelo: "Veiculo", tabela: "veiculos", nome: texto("placa"),
    soltos: [["ContagemEstoque", "veiculoId"], ["AtividadeMaterial", "veiculoId"], ["EstoqueTransferencia", "veiculoId"]],
  },
  formulario: { modelo: "FormularioTemplate", tabela: "formulario_templates", nome: texto("nome"), partes: ["FormularioCampo", "FormularioHistorico"] },
  "checklist-veiculo": { modelo: "ChecklistTemplate", tabela: "checklist_templates", nome: texto("nome"), partes: ["ChecklistItemTemplate"] },
  "checklist-equipamento": {
    modelo: "ChecklistModelo", tabela: "checklist_modelos", nome: texto("nome"), partes: ["ChecklistTipoItem"],
    extras: [
      { modelo: "ChecklistResposta", where: (id) => ({ item: { modeloId: id } }) },
      { modelo: "FotoAtendimento", where: (id) => ({ item: { modeloId: id } }) },
    ],
    antes: (id, tx) => tx.checklistTipoItem.deleteMany({ where: { modeloId: id } }),
  },
  "regra-comissao": { modelo: "ComissaoRegra", tabela: "comissao_regras", nome: () => "" },
  "pedido-compra": {
    modelo: "PedidoCompraInterno", tabela: "pedidos_compra_interno", nome: texto("numero"), partes: ["PedidoCompraEvento", "PedidoCompraItem", "PedidoCompraRecebimento", "PedidoCompraAnexo", "PedidoCompraVinculo", "NotaCompra", "ContaPagar"],
    extras: [
      { modelo: "PedidoCompraEvento", where: (id) => ({ pedidoId: id, tipo: { startsWith: "ENVIADO" } }) },
      // A conta da NF é da nota, e fica com ela; a lançada à mão para a compra segura a exclusão
      { modelo: "ContaPagar", where: (id) => ({ pedidoCompraId: id, notaCompraId: null }) },
    ],
    // Como no Conta Azul, a compra recebida sai com a entrada no estoque e as contas a pagar. A recebida
    // pela NF também sai: a nota é desvinculada e continua em Notas de compra, com a entrada e a conta dela
    trava: async (r, tx, ator) => {
      if (!["CONCLUIDO", "ENTREGUE", "PARCIAL"].includes(String(r.status))) return null;
      if (!(await recebidaSemNf(r.id, tx)) && !(await notasDaCompra(r.id, tx)).length) return "Compra sem recebimento lançado. Reabra antes de excluir.";
      // Desfazer estoque e contas é de quem recebe a compra, e não de quem só pediu
      return pode(ator.permissoes as Permissoes, "compras", "gerenciar", ator.role) ? null : "Compra já recebida: a exclusão pede a permissão Compras › Gerenciar.";
    },
    leva: async (r, tx) => ((await recebidaSemNf(r.id, tx)) ? "a entrada no estoque e as contas a pagar" : null),
    fica: async (r, tx) => {
      const n = await notasDaCompra(r.id, tx);
      return n.length ? `A NF ${n.map((x) => x.numero).join(", ")} continua em Notas de compra, com o estoque e a conta a pagar dela.` : null;
    },
    antes: async (id, tx, ator) => {
      for (const n of await notasDaCompra(id, tx)) {
        if (await tx.pedidoCompraVinculo.count({ where: { notaId: n.id, pedidoId: id } })) await desvincularNota(tx, { empresaId: ator.empresaId, usuarioId: ator.id, notaId: n.id, pedidoId: id });
      }
      await tx.notaCompra.updateMany({ where: { empresaId: ator.empresaId, pedidoCompraId: id }, data: { pedidoCompraId: null } });
      await tx.contaPagar.updateMany({ where: { empresaId: ator.empresaId, pedidoCompraId: id, notaCompraId: { not: null } }, data: { pedidoCompraId: null } });
      const numero = (await tx.pedidoCompraInterno.findUniqueOrThrow({ where: { id }, select: { numero: true } })).numero;
      await desfazerRecebimentos(tx, { empresaId: ator.empresaId, usuarioId: ator.id, pedidoId: id, motivo: `Compra ${numero} excluída`, refaz: false });
    },
  },
};

export type AtorExclusao = { id: string; empresaId: string; role?: string; permissoes?: unknown };
type Falha = { ok: false; status: number; erro: string };

const delegate = (modelo: string, db: Tx | typeof prisma) =>
  (db as unknown as Record<string, { findFirst(a: object): Promise<Linha | null>; delete(a: object): Promise<unknown> }>)[modelo[0].toLowerCase() + modelo.slice(1)];

const juntar = (p: string[]) => (p.length <= 1 ? p.join("") : `${p.slice(0, -1).join(", ")} e ${p[p.length - 1]}`);

/** Consultas de uso do tipo (o teste confere que nenhuma tabela nova fica de fora) */
export const consultasDoTipo = (tipo: TipoExcluivel): ConsultaVinculo[] => {
  const d = DEFS[tipo];
  return [...consultasPara(d.modelo, d.partes, d.soltos), ...(d.extras ?? [])];
};

async function motivoParaNao(tipo: TipoExcluivel, r: Linha, tx: Tx, ator: AtorExclusao): Promise<string | null> {
  const meta = TIPOS_EXCLUIVEIS[tipo];
  const usos = await contarVinculos(consultasDoTipo(tipo), r.id, tx);
  if (usos.length) return `Em uso: ${juntar(usos.map((u) => u.rotulo))}. Para tirar da rotina, ${meta.saida}.`;
  return (await DEFS[tipo].trava?.(r, tx, ator)) ?? null;
}

/** O registro da empresa, com a permissão conferida (o pedido de compra tem regra própria: quem pediu também mexe) */
async function obter(tipo: TipoExcluivel, id: string, ator: AtorExclusao, db: Tx | typeof prisma): Promise<Linha | Falha> {
  const meta = TIPOS_EXCLUIVEIS[tipo];
  const permitido = pode(ator.permissoes as Permissoes, meta.modulo, meta.acao, ator.role)
    // o modelo de checklist de veículo também é de quem gerencia Veículos (a mesma regra de criar e editar)
    || (tipo === "checklist-veiculo" && pode(ator.permissoes as Permissoes, "veiculos", "gerenciar", ator.role));
  if (!permitido && tipo !== "pedido-compra") return { ok: false, status: 403, erro: "Sem permissão para esta ação. Fale com o administrador." };
  const r = await delegate(DEFS[tipo].modelo, db).findFirst({ where: { id, empresaId: ator.empresaId } });
  if (!r) return { ok: false, status: 404, erro: "Registro não encontrado. Atualize a página." };
  if (!permitido && !podeEditarPedido(ator as UsuarioPedido, r as never)) return { ok: false, status: 403, erro: "Sem permissão para esta ação. Fale com o administrador." };
  return r;
}
const ehFalha = (x: Linha | Falha): x is Falha => x.ok === false;

/** Dá para excluir? Se não, por quê (a tela mostra antes de perguntar) */
export async function previaExclusao(tipo: TipoExcluivel, id: string, ator: AtorExclusao): Promise<{ ok: true; previa: PreviaExclusao } | Falha> {
  const r = await obter(tipo, id, ator, prisma);
  if (ehFalha(r)) return r;
  const motivo = await motivoParaNao(tipo, r, prisma as unknown as Tx, ator);
  const leva = motivo ? null : await DEFS[tipo].leva?.(r, prisma as unknown as Tx);
  const fica = motivo ? null : await DEFS[tipo].fica?.(r, prisma as unknown as Tx);
  return { ok: true, previa: { podeExcluir: !motivo, motivo, ...(leva && { leva }), ...(fica && { fica }) } };
}

export async function excluirRegistro(tipo: TipoExcluivel, id: string, ator: AtorExclusao): Promise<{ ok: true } | Falha> {
  const def = DEFS[tipo];
  const antes = await previaExclusao(tipo, id, ator);
  if (!antes.ok) return antes;
  if (antes.previa.motivo) return { ok: false, status: 409, erro: antes.previa.motivo };
  // A cópia dos documentos fora do Frivo sai antes: depois da exclusão não há mais como achar
  if (tipo === "orcamento") await apagarCopiasIaDoOrcamento(ator.empresaId, id);
  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$queryRawUnsafe(`SELECT id FROM "${def.tabela}" WHERE id = $1 AND empresa_id = $2 FOR UPDATE`, id, ator.empresaId);
      const r = await obter(tipo, id, ator, tx);
      if (ehFalha(r)) return r;
      const motivo = await motivoParaNao(tipo, r, tx, ator);
      if (motivo) return { ok: false as const, status: 409, erro: motivo };
      await def.antes?.(id, tx, ator);
      await delegate(def.modelo, tx).delete({ where: { id } });
      await tx.empresaEvento.create({ data: {
        empresaId: ator.empresaId, usuarioId: ator.id, tipo: "REGISTRO_EXCLUIDO",
        detalhe: [TIPOS_EXCLUIVEIS[tipo].singular, def.nome(r)].filter(Boolean).join(" ").slice(0, 200),
      } });
      return { ok: true as const };
    }, { timeout: 20_000 });
  } catch (e) {
    // A conta paga ou a devolução feita impedem desfazer: o motivo vem pronto
    if (e instanceof ErroRecebimento || e instanceof ErroConciliacao || e instanceof ErroMesFechado || e instanceof ErroConta) return { ok: false, status: e.status, erro: e.message };
    if (e instanceof Prisma.PrismaClientKnownRequestError && ["P2003", "P2014"].includes(e.code))
      return { ok: false, status: 409, erro: `Em uso. Para tirar da rotina, ${TIPOS_EXCLUIVEIS[tipo].saida}.` };
    throw e;
  }
}
