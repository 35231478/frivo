/**
 * PROJETOS / OBRAS (O-1) — o banco: cadastro, situação, inativação, etapas, modelos, documentos e a trilha.
 * Tudo filtrado pela empresa; todo vínculo (cliente, local, responsável, técnico, equipe, tipo de OS) é conferido
 * antes de gravar. As regras puras estão em lib/projetos/regras.ts.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { proximoNumero } from "@/lib/numeracao-server";
import { comOQueFica, conferirCadastro } from "@/lib/ao-mesmo-tempo/cadastro";
import { corpoMudou, type CorpoMudou } from "@/lib/ao-mesmo-tempo/edicao";
import { formatarMoeda } from "@/lib/utils";
import { camposDoArquivo, criarComArquivo, guardar, type LinhaArquivo } from "@/lib/arquivos/servidor";
import { decodificarDataUrl } from "@/lib/anexos-server";
import {
  avancoEtapa, avancoObra, avisoContasDaObra, dataBR, dataISO, diferencasDaEtapa, diferencasDoProjeto, diferencasDoRecebimento, efeitosDaSituacao, etapasDoModelo, etapasParaModelo,
  hojeISO, labelSituacao, labelTipoDocumento, LABEL_FREQUENCIA, MODELO_PADRAO, MSG_MODELO_EXISTE, MSG_SEM_ETAPAS, MSG_TECNICO_E_EQUIPE,
  MSG_TRANSICAO_INVALIDA, NOME_MODELO_PADRAO, paraData, MSG_ORCAMENTO_NAO_APROVADO, MSG_ORCAMENTO_NAO_ENCONTRADO, MSG_ORCAMENTO_OUTRO_CLIENTE, msgOrcamentoJaTemObra, podeIrPara, SEM_EXECUCAO, textoPercentual,
  type EtapaInput, type ExecucaoEtapa, type Frequencia, type ProjetoInput, type ProjetoNovoInput,type RecebimentoInput, type Situacao, type TipoDocumento,
} from "@/lib/projetos/regras";
import { garantiaDaObra, MSG_PENDENCIAS_ABERTAS, textoGarantiaMeses } from "@/lib/projetos/entrega";

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;

/** Quem fez (a trilha grava o nome: apagar o usuário não apaga a trilha) */
export interface QuemFez { usuarioId: string; usuarioNome: string }

/** Recusa que pertence a um campo do formulário (a rota responde `{ erro, campos }`) */
export class ErroProjeto extends Error {
  constructor(public campo: string | null, mensagem: string, public status = 400) { super(mensagem); }
}

export const MSG_PROJETO_NAO_ENCONTRADO = "Obra não encontrada. Atualize a página.";
export const MSG_ETAPA_NAO_ENCONTRADA = "Etapa não encontrada. Atualize a página.";
export const MSG_DOCUMENTO_NAO_ENCONTRADO = "Documento não encontrado. Atualize a página.";
export const MSG_MODELO_NAO_ENCONTRADO = "Modelo não encontrado. Atualize a página.";
export const MSG_PROJETO_INATIVO = "A obra está inativa. Reative para alterar.";

const num = (d: Prisma.Decimal | number | null | undefined): number | null => (d === null || d === undefined ? null : Number(d));

/** Quem aparece na trilha: um usuário do sistema ou o cliente no link público (sem usuário, só o nome) */
export interface Autor { usuarioId: string | null; usuarioNome: string }

export async function registrar(db: Db, empresaId: string, projetoId: string, quem: Autor, acao: string, detalhes?: string | null) {
  await db.projetoHistorico.create({ data: { empresaId, projetoId, usuarioId: quem.usuarioId, usuarioNome: quem.usuarioNome, acao, detalhes: detalhes || null } });
}

/* ───────── vínculos ───────── */

/**
 * O cliente, o local e o responsável são desta empresa (o local, deste cliente). Devolve os nomes para a trilha.
 * `atual`: o que a obra já tem continua aceito mesmo inativo; escolha nova precisa estar ativa.
 */
export async function validarVinculosProjeto(
  empresaId: string, d: Pick<ProjetoInput, "clienteId" | "unidadeId" | "responsavelId">, atual?: Pick<ProjetoInput, "unidadeId" | "responsavelId">,
) {
  const [cliente, unidade, responsavel] = await Promise.all([
    prisma.cliente.findFirst({ where: { id: d.clienteId, empresaId }, select: { id: true, nome: true, nomeFantasia: true } }),
    d.unidadeId ? prisma.unidade.findFirst({ where: { id: d.unidadeId, empresaId }, select: { id: true, nome: true, clienteId: true, ativo: true } }) : null,
    d.responsavelId ? prisma.usuario.findFirst({ where: { id: d.responsavelId, empresaId }, select: { id: true, nome: true, ativo: true } }) : null,
  ]);
  if (!cliente) throw new ErroProjeto("clienteId", "Cliente não encontrado. Atualize a página.", 404);
  if (d.unidadeId && (!unidade || unidade.clienteId !== d.clienteId)) throw new ErroProjeto("unidadeId", "O local não é deste cliente.");
  if (unidade && !unidade.ativo && unidade.id !== atual?.unidadeId) throw new ErroProjeto("unidadeId", "O local está inativo.");
  if (d.responsavelId && !responsavel) throw new ErroProjeto("responsavelId", "Responsável não encontrado. Atualize a página.", 404);
  if (responsavel && !responsavel.ativo && responsavel.id !== atual?.responsavelId) throw new ErroProjeto("responsavelId", "O responsável está inativo.");
  return { clienteNome: cliente.nomeFantasia || cliente.nome, unidadeNome: unidade?.nome ?? null, responsavelNome: responsavel?.nome ?? null };
}

type VinculosEtapa = Pick<EtapaInput, "tecnicoId" | "equipeId" | "tipoOsId">;
/**
 * O técnico, a equipe e o tipo de OS da etapa são desta empresa. `atual` (o que a etapa já tem) continua aceito mesmo
 * inativo; escolha nova precisa estar ativa. Sem `atual` (gerar OS), quem executa precisa estar ativo.
 */
export async function validarVinculosEtapa(empresaId: string, d: VinculosEtapa, atual?: VinculosEtapa) {
  if (d.tecnicoId && d.equipeId) throw new ErroProjeto("equipeId", MSG_TECNICO_E_EQUIPE);
  const [tecnico, equipe, tipoOs] = await Promise.all([
    d.tecnicoId ? prisma.tecnico.findFirst({ where: { id: d.tecnicoId, empresaId }, select: { nome: true, ativo: true } }) : null,
    d.equipeId ? prisma.equipe.findFirst({ where: { id: d.equipeId, empresaId }, select: { nome: true, status: true } }) : null,
    d.tipoOsId ? prisma.tipoOs.findFirst({ where: { id: d.tipoOsId, empresaId }, select: { nome: true, ativo: true } }) : null,
  ]);
  if (d.tecnicoId && !tecnico) throw new ErroProjeto("tecnicoId", "Técnico não encontrado. Atualize a página.", 404);
  if (tecnico && !tecnico.ativo && d.tecnicoId !== atual?.tecnicoId) throw new ErroProjeto("tecnicoId", "O técnico está inativo.");
  if (d.equipeId && !equipe) throw new ErroProjeto("equipeId", "Equipe não encontrada. Atualize a página.", 404);
  if (equipe && equipe.status !== "ATIVA" && d.equipeId !== atual?.equipeId) throw new ErroProjeto("equipeId", "A equipe está inativa.");
  if (d.tipoOsId && !tipoOs) throw new ErroProjeto("tipoOsId", "Tipo de OS não encontrado. Atualize a página.", 404);
  if (atual && tipoOs && !tipoOs.ativo && d.tipoOsId !== atual.tipoOsId) throw new ErroProjeto("tipoOsId", "O tipo de OS está inativo.");
}

/** O projeto desta empresa (ativo, quando pedido). Sem ele: 404 */
async function projetoDaEmpresa(db: Db, empresaId: string, id: string, exigirAtivo = true) {
  const p = await db.projeto.findFirst({ where: { id, empresaId }, select: { id: true, ativo: true, situacao: true, dataInicio: true, numero: true, titulo: true } });
  if (!p) throw new ErroProjeto(null, MSG_PROJETO_NAO_ENCONTRADO, 404);
  if (exigirAtivo && !p.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO, 409);
  return p;
}

/* ───────── cadastro ───────── */

const dadosDoProjeto = (d: ProjetoInput) => ({
  titulo: d.titulo, descricao: d.descricao, clienteId: d.clienteId, unidadeId: d.unidadeId, responsavelId: d.responsavelId,
  dataInicio: paraData(d.dataInicio), dataFim: paraData(d.dataFim), valorFechado: d.valorFechado,
});

/**
 * PRJ-09: a obra que nasce do orçamento. O orçamento é desta empresa, comum, aprovado e do mesmo cliente, e ainda
 * não gerou outra obra ativa. Devolve o código do orçamento para a trilha.
 */
export async function validarOrcamentoDaObra(empresaId: string, d: Pick<ProjetoNovoInput, "orcamentoId" | "clienteId">): Promise<string | null> {
  if (!d.orcamentoId) return null;
  const [orc, obra] = await Promise.all([
    prisma.orcamento.findFirst({ where: { id: d.orcamentoId, empresaId }, select: { codigo: true, tipo: true, status: true, clienteId: true } }),
    prisma.projeto.findFirst({ where: { empresaId, orcamentoId: d.orcamentoId, ativo: true }, select: { numero: true } }),
  ]);
  if (!orc) throw new ErroProjeto(null, MSG_ORCAMENTO_NAO_ENCONTRADO, 404);
  if (orc.tipo !== "COMUM" || orc.status !== "APROVADO") throw new ErroProjeto(null, MSG_ORCAMENTO_NAO_APROVADO, 409);
  if (orc.clienteId !== d.clienteId) throw new ErroProjeto("clienteId", MSG_ORCAMENTO_OUTRO_CLIENTE);
  if (obra) throw new ErroProjeto(null, msgOrcamentoJaTemObra(obra.numero), 409);
  return orc.codigo;
}

/** `aoCriar`: o que corre na mesma transação, depois da obra criada (a troca da cobrança do orçamento) */
export async function criarProjeto(empresaId: string, d: ProjetoNovoInput, quem: QuemFez, aoCriar?: (tx: Prisma.TransactionClient, obra: { id: string; numero: string }) => Promise<void>): Promise<{ id: string; numero: string }> {
  await validarVinculosProjeto(empresaId, d);
  const codigoOrcamento = await validarOrcamentoDaObra(empresaId, d);
  return prisma.$transaction(async (tx) => {
    const numero = await proximoNumero(tx, empresaId, "projeto");
    const p: { id: string; numero: string; os?: string } = await tx.projeto.create({
      data: {
        empresaId, numero, criadoPorId: quem.usuarioId, situacaoEm: new Date(), ...dadosDoProjeto(d),
        // O cliente já disse sim no orçamento: a obra dele nasce Aprovada (coordenação, 02/01/2027)
        situacao: codigoOrcamento ? "APROVADO" : "EM_ORCAMENTO",
        orcamentoId: codigoOrcamento ? d.orcamentoId : null,
      },
      select: { id: true, numero: true },
    });
    // O número da OS ligada vai na resposta (`os`), para o aviso da tela
    const os = codigoOrcamento && (await ligarOsDoOrcamento(tx, empresaId, { ...p, titulo: d.titulo, clienteId: d.clienteId }, d.orcamentoId!, quem));
    if (os) p.os = os;
    await registrar(tx, empresaId, p.id, quem, "CRIOU", `${numero} — ${d.titulo}${codigoOrcamento ? `, do orçamento ${codigoOrcamento}` : ""}`);
    await aoCriar?.(tx, p);
    return p;
  }, aoCriar && { timeout: 60_000, maxWait: 20_000 });
}

/**
 * A OS que nasceu na aprovação do orçamento é da obra gerada dele: liga-se na criação (como "Adicionar OS existente", sem
 * etapa). A cancelada e a que já está em outra obra ficam como estão. Devolve o número da OS ligada.
 */
async function ligarOsDoOrcamento(tx: Tx, empresaId: string, obra: { id: string; numero: string; titulo: string; clienteId: string }, orcamentoId: string, quem: QuemFez): Promise<string | null> {
  const os = await tx.ordemServico.findFirst({
    where: { empresaId, orcamentoOrigemId: orcamentoId, clienteId: obra.clienteId, status: { not: "CANCELADA" }, projetoVinculo: null }, select: { id: true, numero: true },
  });
  if (!os) return null;
  await ligarOsNaObra(tx, empresaId, obra, os, quem);
  return os.numero;
}

/**
 * O caminho inverso: a OS gerada do orçamento quando a obra dele já existe. Vale a mesma regra: obra ativa, do mesmo cliente,
 * e a OS que já está em outra obra fica nela. Devolve o número da obra.
 */
export async function ligarObraDoOrcamento(tx: Tx, empresaId: string, os: { id: string; numero: string }, orcamentoId: string, usuarioId: string): Promise<string | null> {
  const dona = await tx.ordemServico.findFirst({ where: { id: os.id, empresaId, projetoVinculo: null }, select: { clienteId: true } });
  const obra = dona && (await tx.projeto.findFirst({ where: { empresaId, orcamentoId, ativo: true, clienteId: dona.clienteId }, select: { id: true, numero: true, titulo: true } }));
  if (!obra) return null;
  const quem = await tx.usuario.findUnique({ where: { id: usuarioId }, select: { nome: true } });
  await ligarOsNaObra(tx, empresaId, obra, os, { usuarioId, usuarioNome: quem?.nome ?? "Usuário" });
  return obra.numero;
}

async function ligarOsNaObra(tx: Tx, empresaId: string, obra: { id: string; numero: string; titulo: string }, os: { id: string; numero: string }, quem: QuemFez) {
  await tx.projetoOs.create({ data: { empresaId, projetoId: obra.id, ordemServicoId: os.id, origem: "VINCULADA", criadoPorId: quem.usuarioId } });
  await tx.osHistorico.create({ data: { ordemServicoId: os.id, usuarioId: quem.usuarioId, acao: "OS ligada à obra", detalhes: `${obra.numero} ${obra.titulo}.` } });
  await registrar(tx, empresaId, obra.id, quem, "OS_VINCULADA", `${os.numero} (do orçamento)`);
}

/** O projeto como o formulário o conhece (para a trilha do que mudou) */
async function projetoComoInput(empresaId: string, id: string) {
  const p = await prisma.projeto.findFirst({
    where: { id, empresaId },
    select: {
      ativo: true, titulo: true, descricao: true, clienteId: true, unidadeId: true, responsavelId: true, dataInicio: true, dataFim: true,
      valorFechado: true,
      cliente: { select: { nome: true, nomeFantasia: true } }, unidade: { select: { nome: true } }, responsavel: { select: { nome: true } },
    },
  });
  if (!p) return null;
  return {
    ativo: p.ativo,
    input: {
      titulo: p.titulo, descricao: p.descricao, clienteId: p.clienteId, unidadeId: p.unidadeId, responsavelId: p.responsavelId,
      dataInicio: dataISO(p.dataInicio), dataFim: dataISO(p.dataFim), valorFechado: num(p.valorFechado),
      clienteNome: p.cliente.nomeFantasia || p.cliente.nome, unidadeNome: p.unidade?.nome ?? null, responsavelNome: p.responsavel?.nome ?? null,
    },
  };
}

/** 35ª volta: duas pessoas na mesma obra (lib/ao-mesmo-tempo/cadastro). `recusa`: o que as duas mudaram */
export async function conferirEdicaoDaObra(empresaId: string, id: string, d: ProjetoInput, antes: unknown): Promise<{ dados: ProjetoInput; recusa: CorpoMudou | null }> {
  const atual = antes ? await projetoComoInput(empresaId, id) : null;
  if (!atual) return { dados: d, recusa: null };
  const { input } = atual;
  const r = conferirCadastro({
    antes, enviado: d, gravado: input, juntos: [["clienteId", "unidadeId"], ["dataInicio", "dataFim"]],
    campos: {
      titulo: { rotulo: "Título" }, descricao: { rotulo: "Descrição" }, clienteId: { rotulo: "Cliente", texto: () => input.clienteNome },
      unidadeId: { rotulo: "Local", texto: () => input.unidadeNome }, responsavelId: { rotulo: "Responsável", texto: () => input.responsavelNome },
      dataInicio: { rotulo: "Início previsto", tipo: "dia" }, dataFim: { rotulo: "Fim previsto", tipo: "dia" },
      valorFechado: { rotulo: "Valor fechado", tipo: "numero", texto: (v) => (v == null ? null : formatarMoeda(Number(v))) },
    },
  });
  const dados = comOQueFica(d, input, r.fica);
  if (!r.conflitos.length) return { dados, recusa: null };
  const e = await prisma.projetoHistorico.findFirst({ where: { projetoId: id, acao: "EDITOU" }, orderBy: { criadoEm: "desc" } });
  return { dados, recusa: corpoMudou(e ? { nome: e.usuarioNome, em: e.criadoEm } : null, r.conflitos) };
}

export async function editarProjeto(empresaId: string, id: string, d: ProjetoInput, quem: QuemFez): Promise<{ mudou: boolean; detalhes: string[] }> {
  const atual = await projetoComoInput(empresaId, id);
  if (!atual) throw new ErroProjeto(null, MSG_PROJETO_NAO_ENCONTRADO, 404);
  if (!atual.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO, 409);
  const nomes = await validarVinculosProjeto(empresaId, d, atual.input);
  const detalhes = diferencasDoProjeto(atual.input, { ...d, ...nomes });
  if (!detalhes.length) return { mudou: false, detalhes };
  await prisma.$transaction(async (tx) => {
    await tx.projeto.update({ where: { id }, data: dadosDoProjeto(d) });
    await registrar(tx, empresaId, id, quem, "EDITOU", detalhes.join("; "));
  });
  return { mudou: true, detalhes };
}

/** A aba Financeiro: a forma de recebimento e a observação, com a trilha do que mudou */
export async function definirRecebimento(empresaId: string, id: string, d: RecebimentoInput, quem: QuemFez): Promise<{ mudou: boolean }> {
  const p = await prisma.projeto.findFirst({ where: { id, empresaId }, select: { ativo: true, formaRecebimento: true, recebimentoObs: true } });
  if (!p) throw new ErroProjeto(null, MSG_PROJETO_NAO_ENCONTRADO, 404);
  if (!p.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO, 409);
  const detalhes = diferencasDoRecebimento({ formaRecebimento: p.formaRecebimento as RecebimentoInput["formaRecebimento"], recebimentoObs: p.recebimentoObs }, d);
  if (!detalhes.length) return { mudou: false };
  await prisma.$transaction(async (tx) => {
    await tx.projeto.update({ where: { id }, data: { formaRecebimento: d.formaRecebimento, recebimentoObs: d.recebimentoObs } });
    await registrar(tx, empresaId, id, quem, "RECEBIMENTO", detalhes.join("; "));
  });
  return { mudou: true };
}

export async function mudarSituacao(empresaId: string, id: string, para: Situacao, motivo: string | null, quem: Autor, agora = new Date()) {
  await prisma.$transaction((tx) => mudarSituacaoTx(tx, empresaId, id, para, motivo, quem, agora));
}

/**
 * A mudança de situação dentro de uma transação de quem chama (o termo de entrega assinado leva a obra para Entregue na
 * mesma transação da assinatura). O-5 (PR C), ao ir para Entregue:
 *  - a TRAVA: nenhuma pendência da obra aberta (resolvidas e justificadas não travam; reabrir o encerramento não confere);
 *  - a GARANTIA DA OBRA vai para os equipamentos da obra que não têm garantia nenhuma (a do fabricante fica).
 */
export async function mudarSituacaoTx(tx: Tx, empresaId: string, id: string, para: Situacao, motivo: string | null, quem: Autor, agora = new Date()) {
  const p = await tx.projeto.findFirst({ where: { id, empresaId }, select: { ativo: true, situacao: true, dataInicioReal: true, dataEntrega: true, garantiaMeses: true } });
  if (!p) throw new ErroProjeto(null, MSG_PROJETO_NAO_ENCONTRADO, 404);
  if (!p.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO, 409);
  if (!podeIrPara(p.situacao, para)) throw new ErroProjeto("situacao", MSG_TRANSICAO_INVALIDA(p.situacao, para), 409);
  if (para === "ENTREGUE" && p.situacao !== "ENCERRADO") {
    const abertas = await tx.projetoPendencia.count({ where: { projetoId: id, empresaId, situacao: "ABERTA" } });
    if (abertas > 0) throw new ErroProjeto(null, MSG_PENDENCIAS_ABERTAS(abertas), 409);
  }
  const efeitos = efeitosDaSituacao(para, { dataInicioReal: dataISO(p.dataInicioReal), dataEntrega: dataISO(p.dataEntrega) }, hojeISO(agora), p.situacao as Situacao);
  await tx.projeto.update({
    where: { id },
    data: {
      situacao: para, situacaoMotivo: motivo || null, situacaoEm: agora,
      ...(efeitos.dataInicioReal !== undefined && { dataInicioReal: paraData(efeitos.dataInicioReal) }),
      ...(efeitos.dataEntrega !== undefined && { dataEntrega: paraData(efeitos.dataEntrega) }),
    },
  });
  await registrar(tx, empresaId, id, quem, "SITUACAO", `${labelSituacao(p.situacao)} → ${labelSituacao(para)}${motivo ? ` — Motivo: ${motivo}` : ""}`);
  if (para === "EM_EXECUCAO" && p.situacao === "ENTREGUE") {
    const n = await retirarGarantiaDaObra(tx, empresaId, id, dataISO(p.dataEntrega), p.garantiaMeses);
    if (n > 0) await registrar(tx, empresaId, id, quem, "GARANTIA", `Garantia da obra retirada de ${n} ${n === 1 ? "equipamento" : "equipamentos"}: a obra voltou para a execução.`);
  }
  if (para === "ENTREGUE") {
    const entrega = efeitos.dataEntrega !== undefined ? efeitos.dataEntrega : dataISO(p.dataEntrega);
    const n = await aplicarGarantiaDaObra(tx, empresaId, id, entrega, p.garantiaMeses);
    const g = garantiaDaObra(entrega, p.garantiaMeses);
    if (n > 0 && g) await registrar(tx, empresaId, id, quem, "GARANTIA", `Garantia da obra (${textoGarantiaMeses(p.garantiaMeses)}, até ${dataBR(g.ate)}) aplicada a ${n} ${n === 1 ? "equipamento" : "equipamentos"} sem garantia.`);
  }
}

/* ───────── a garantia da obra (O-5, PR C) ───────── */

/**
 * Os equipamentos da obra sem garantia nenhuma (nem início, nem fim) recebem a garantia da obra: do dia da entrega até a
 * entrega + os meses. A garantia já cadastrada (a do fabricante) nunca é sobrescrita. `ids`: só estes (o equipamento que
 * entra na obra depois da entrega). Devolve quantos receberam.
 */
export async function aplicarGarantiaDaObra(db: Db, empresaId: string, projetoId: string, dataEntrega: string | null, meses: number | null, ids?: readonly string[]): Promise<number> {
  const g = garantiaDaObra(dataEntrega, meses);
  if (!g || (ids && !ids.length)) return 0;
  const r = await db.equipamento.updateMany({
    where: { empresaId, projetoId, garantiaInicio: null, garantiaAte: null, ...(ids ? { id: { in: [...ids] } } : {}) },
    data: { garantiaInicio: paraData(g.inicio), garantiaAte: paraData(g.ate) },
  });
  return r.count;
}

/**
 * FX-19: reabrir a execução desfaz a entrega, e com ela a garantia que a obra deu aos equipamentos. Sem isto, a nova
 * entrega não a renovava (o equipamento "já tinha garantia") e a data ficava a da entrega desfeita. Só sai a garantia
 * com o início e o fim da obra; a do fabricante fica.
 */
export async function retirarGarantiaDaObra(db: Db, empresaId: string, projetoId: string, dataEntrega: string | null, meses: number | null, ids?: readonly string[]): Promise<number> {
  const g = garantiaDaObra(dataEntrega, meses);
  if (!g) return 0;
  const r = await db.equipamento.updateMany({
    where: { empresaId, projetoId, garantiaInicio: paraData(g.inicio), garantiaAte: paraData(g.ate), ...(ids ? { id: { in: [...ids] } } : {}) },
    data: { garantiaInicio: null, garantiaAte: null },
  });
  return r.count;
}

/**
 * Grava a garantia da obra (meses), com a trilha. Com a obra já entregue, os equipamentos da obra ainda sem garantia
 * recebem a nova (os que já receberam a anterior ficam como estão). Devolve se mudou.
 */
export async function gravarGarantiaTx(tx: Tx, empresaId: string, projetoId: string, meses: number | null, quem: Autor): Promise<boolean> {
  const p = await tx.projeto.findFirst({ where: { id: projetoId, empresaId }, select: { ativo: true, garantiaMeses: true, situacao: true, dataEntrega: true } });
  if (!p) throw new ErroProjeto(null, MSG_PROJETO_NAO_ENCONTRADO, 404);
  if (!p.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO, 409);
  if ((p.garantiaMeses ?? null) === meses) return false;
  await tx.projeto.update({ where: { id: projetoId }, data: { garantiaMeses: meses } });
  await registrar(tx, empresaId, projetoId, quem, "GARANTIA", `Garantia da obra: ${textoGarantiaMeses(p.garantiaMeses)} → ${textoGarantiaMeses(meses)}`);
  if ((p.situacao === "ENTREGUE" || p.situacao === "ENCERRADO") && p.dataEntrega) {
    const n = await aplicarGarantiaDaObra(tx, empresaId, projetoId, dataISO(p.dataEntrega), meses);
    const g = garantiaDaObra(dataISO(p.dataEntrega), meses);
    if (n > 0 && g) await registrar(tx, empresaId, projetoId, quem, "GARANTIA", `Garantia da obra (até ${dataBR(g.ate)}) aplicada a ${n} ${n === 1 ? "equipamento" : "equipamentos"} sem garantia.`);
  }
  return true;
}

export async function ajustarAvancoObra(empresaId: string, id: string, avanco: number | null, motivo: string | null, quem: QuemFez) {
  const p = await prisma.projeto.findFirst({ where: { id, empresaId }, select: { ativo: true, avancoManual: true } });
  if (!p) throw new ErroProjeto(null, MSG_PROJETO_NAO_ENCONTRADO, 404);
  if (!p.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO, 409);
  const antes = num(p.avancoManual);
  if (antes === avanco) return { mudou: false };
  await prisma.$transaction(async (tx) => {
    await tx.projeto.update({ where: { id }, data: { avancoManual: avanco, avancoManualMotivo: avanco === null ? null : motivo } });
    const av = (v: number | null) => (v === null ? "Calculado pelas etapas" : textoPercentual(v));
    await registrar(tx, empresaId, id, quem, "AVANCO", `Obra: ${av(antes)} → ${av(avanco)}${avanco !== null && motivo ? ` — Motivo: ${motivo}` : ""}`);
  });
  return { mudou: true };
}

/** O que acontece ao inativar: a obra sai da lista (fica guardada); o que ainda está andando é avisado */
/** Quantas contas a receber em aberto (ou previstas) a obra tem: cancelar e inativar a obra não mexem nelas */
export const contasEmAbertoDaObra = (empresaId: string, projetoId: string) =>
  prisma.contaReceber.count({ where: { empresaId, projetoId, excluidaEm: null, status: { in: ["PREVISTO", "A_RECEBER", "ATRASADO"] } } });

export async function impactoInativar(empresaId: string, id: string): Promise<{ bloqueio: string | null; avisos: string[] }> {
  const p = await prisma.projeto.findFirst({ where: { id, empresaId }, select: { situacao: true, _count: { select: { etapas: true, documentos: { where: { ativo: true } } } } } });
  if (!p) throw new ErroProjeto(null, MSG_PROJETO_NAO_ENCONTRADO, 404);
  const avisos: string[] = ["A obra sai da lista e do Painel de Pendências. Nada é apagado: reativando, tudo volta como estava."];
  if (p.situacao === "EM_EXECUCAO" || p.situacao === "APROVADO" || p.situacao === "PAUSADO") avisos.push(`A obra ainda está em andamento (${labelSituacao(p.situacao)}). Para encerrar, prefira mudar a situação.`);
  const contas = await contasEmAbertoDaObra(empresaId, id);
  if (contas) avisos.push(avisoContasDaObra(contas));
  if (p._count.etapas) avisos.push(`${p._count.etapas} ${p._count.etapas === 1 ? "etapa fica guardada" : "etapas ficam guardadas"}.`);
  if (p._count.documentos) avisos.push(`${p._count.documentos} ${p._count.documentos === 1 ? "documento fica guardado" : "documentos ficam guardados"}.`);
  return { bloqueio: null, avisos };
}

export async function definirAtivo(empresaId: string, id: string, ativo: boolean, motivo: string | null, quem: QuemFez) {
  const p = await prisma.projeto.findFirst({ where: { id, empresaId }, select: { ativo: true } });
  if (!p) throw new ErroProjeto(null, MSG_PROJETO_NAO_ENCONTRADO, 404);
  if (p.ativo === ativo) return;
  await prisma.$transaction(async (tx) => {
    await tx.projeto.update({ where: { id }, data: { ativo } });
    await registrar(tx, empresaId, id, quem, ativo ? "REATIVOU" : "INATIVOU", motivo ? `Motivo: ${motivo}` : null);
  });
}

/* ───────── leitura ───────── */

/**
 * A execução das etapas que alimenta o avanço (PR B): as OS da etapa que contam (não canceladas), as concluídas e a soma
 * da quantidade executada informada em cada OS (projeto_os).
 */
export async function execucaoDasEtapas(etapaIds: readonly string[]): Promise<Map<string, ExecucaoEtapa>> {
  const r = new Map<string, ExecucaoEtapa>();
  if (!etapaIds.length) return r;
  const linhas = await prisma.projetoOs.findMany({
    where: { etapaId: { in: [...etapaIds] }, ordemServico: { status: { not: "CANCELADA" } } },
    select: { etapaId: true, quantidadeExecutada: true, ordemServico: { select: { status: true } } },
  });
  for (const l of linhas) {
    const x = r.get(l.etapaId!) ?? { osTotal: 0, osConcluidas: 0, quantidadeExecutada: 0 };
    x.osTotal++;
    if (l.ordemServico?.status === "CONCLUIDA") x.osConcluidas++;
    x.quantidadeExecutada = Math.round((x.quantidadeExecutada + Number(l.quantidadeExecutada ?? 0)) * 100) / 100;
    r.set(l.etapaId!, x);
  }
  return r;
}

type EtapaAvanco = { id: string; peso: Prisma.Decimal | number; avancoManual: Prisma.Decimal | number | null; quantidadePrevista: Prisma.Decimal | number | null };
/** O avanço de cada etapa e o da obra */
export function calcularAvanco(projeto: { avancoManual: Prisma.Decimal | number | null }, etapas: readonly EtapaAvanco[], execucao: Map<string, ExecucaoEtapa>) {
  const porEtapa = new Map(etapas.map((e) => [e.id, avancoEtapa({ avancoManual: num(e.avancoManual), quantidadePrevista: num(e.quantidadePrevista) }, execucao.get(e.id) ?? SEM_EXECUCAO)]));
  const obra = avancoObra({ avancoManual: num(projeto.avancoManual) }, etapas.map((e) => ({ peso: num(e.peso) ?? 0, percentual: porEtapa.get(e.id)!.percentual })));
  return { porEtapa, obra };
}

/** O avanço de vários projetos de uma vez (a lista) */
export async function avancoDosProjetos(projetos: readonly { id: string; avancoManual: Prisma.Decimal | number | null }[]): Promise<Map<string, number>> {
  if (!projetos.length) return new Map();
  const etapas = await prisma.projetoEtapa.findMany({
    where: { projetoId: { in: projetos.map((p) => p.id) } },
    select: { id: true, projetoId: true, peso: true, avancoManual: true, quantidadePrevista: true },
  });
  const execucao = await execucaoDasEtapas(etapas.map((e) => e.id));
  const r = new Map<string, number>();
  for (const p of projetos) r.set(p.id, calcularAvanco(p, etapas.filter((e) => e.projetoId === p.id), execucao).obra.percentual);
  return r;
}


/** As linhas da trilha que mostram custo: só para quem tem Projetos › Ver custo e margem */
export const ACOES_DE_CUSTO = ["PLANILHA_CUSTO", "MAO_DE_OBRA"] as const;

/**
 * O projeto inteiro para a tela (as datas "AAAA-MM-DD", os números como número). `verCusto` (Projetos › Ver custo e
 * margem): sem ele, a trilha não traz as linhas da planilha de custo.
 */
export async function carregarProjeto(empresaId: string, id: string, opcoes: { verCusto?: boolean } = {}) {
  const p = await prisma.projeto.findFirst({
    where: { id, empresaId },
    select: {
      id: true, numero: true, titulo: true, descricao: true, clienteId: true, unidadeId: true, responsavelId: true,
      dataInicio: true, dataFim: true, dataInicioReal: true, dataEntrega: true, valorFechado: true, formaRecebimento: true, recebimentoObs: true, planoRecebimento: true,
      situacao: true, situacaoMotivo: true, situacaoEm: true, incluiSabado: true, incluiDomingo: true, avancoManual: true, avancoManualMotivo: true,
      ativo: true, criadoEm: true,
      cliente: { select: { nome: true, nomeFantasia: true } },
      unidade: { select: { nome: true, logradouro: true, numero: true, bairro: true, cidade: true, estado: true } },
      responsavel: { select: { nome: true } },
      etapas: {
        orderBy: [{ ordem: "asc" }, { criadoEm: "asc" }, { id: "asc" }],
        select: {
          id: true, ordem: true, nome: true, descricao: true, peso: true, dataInicio: true, dataFim: true, tecnicoId: true, equipeId: true, tipoOsId: true,
          quantidadePrevista: true, unidadeQuantidade: true, frequenciaOs: true, valor: true, avancoManual: true, avancoManualMotivo: true,
          tecnico: { select: { nome: true } }, equipe: { select: { nome: true } }, tipoOs: { select: { nome: true } },
        },
      },
      documentos: {
        where: { ativo: true }, orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
        select: { id: true, tipo: true, descricao: true, arquivoNome: true, arquivoTipo: true, arquivoTamanho: true, enviadoPorNome: true, visivelCliente: true, criadoEm: true },
      },
      historico: {
        where: opcoes.verCusto ? {} : { acao: { notIn: [...ACOES_DE_CUSTO] } }, orderBy: [{ criadoEm: "desc" }, { id: "desc" }], select: { id: true, acao: true, usuarioNome: true, detalhes: true, criadoEm: true } },
      // O-6: os aditivos (a aba aparece com o primeiro; o valor e o prazo vigentes)
      aditivos: { orderBy: { numero: "asc" }, select: { numero: true, situacao: true, valor: true, prazoNovo: true, prazoAnterior: true } },
    },
  });
  if (!p) return null;
  const aprovados = p.aditivos.filter((a) => a.situacao === "APROVADO");
  const valorAditivos = Math.round(aprovados.reduce((s, a) => s + Number(a.valor), 0) * 100) / 100;
  const primeiroPrazo = aprovados.find((a) => a.prazoNovo);
  const execucao = await execucaoDasEtapas(p.etapas.map((e) => e.id));
  const { porEtapa, obra } = calcularAvanco(p, p.etapas, execucao);
  const calculado = calcularAvanco({ avancoManual: null }, p.etapas, execucao).obra.percentual;
  return {
    id: p.id, numero: p.numero, titulo: p.titulo, descricao: p.descricao, clienteId: p.clienteId, unidadeId: p.unidadeId, responsavelId: p.responsavelId,
    clienteNome: p.cliente.nomeFantasia || p.cliente.nome,
    unidadeNome: p.unidade?.nome ?? null,
    unidadeEndereco: p.unidade ? [[p.unidade.logradouro, p.unidade.numero].filter(Boolean).join(", "), p.unidade.bairro, [p.unidade.cidade, p.unidade.estado].filter(Boolean).join("/")].filter(Boolean).join(" — ") : null,
    responsavelNome: p.responsavel?.nome ?? null,
    dataInicio: dataISO(p.dataInicio), dataFim: dataISO(p.dataFim), dataInicioReal: dataISO(p.dataInicioReal), dataEntrega: dataISO(p.dataEntrega),
    valorFechado: num(p.valorFechado), formaRecebimento: p.formaRecebimento, recebimentoObs: p.recebimentoObs, planoRecebimento: p.planoRecebimento,
    situacao: p.situacao as Situacao, situacaoMotivo: p.situacaoMotivo, situacaoEm: p.situacaoEm?.toISOString() ?? null,
    incluiSabado: p.incluiSabado, incluiDomingo: p.incluiDomingo,
    avancoManual: num(p.avancoManual), avancoManualMotivo: p.avancoManualMotivo, avanco: obra.percentual, avancoEhManual: obra.manual, avancoCalculado: calculado,
    ativo: p.ativo, criadoEm: p.criadoEm.toISOString(),
    etapas: p.etapas.map((e) => ({
      id: e.id, ordem: e.ordem, nome: e.nome, descricao: e.descricao, peso: num(e.peso) ?? 0, dataInicio: dataISO(e.dataInicio), dataFim: dataISO(e.dataFim),
      tecnicoId: e.tecnicoId, equipeId: e.equipeId, tipoOsId: e.tipoOsId, tecnicoNome: e.tecnico?.nome ?? null, equipeNome: e.equipe?.nome ?? null, tipoOsNome: e.tipoOs?.nome ?? null,
      quantidadePrevista: num(e.quantidadePrevista), unidadeQuantidade: e.unidadeQuantidade, frequenciaOs: e.frequenciaOs as Frequencia, valor: num(e.valor),
      avancoManual: num(e.avancoManual), avancoManualMotivo: e.avancoManualMotivo,
      avanco: porEtapa.get(e.id)!.percentual, origemAvanco: porEtapa.get(e.id)!.origem,
      execucao: execucao.get(e.id) ?? SEM_EXECUCAO,
    })),
    documentos: p.documentos.map((d) => ({ ...d, tipo: d.tipo as TipoDocumento, criadoEm: d.criadoEm.toISOString() })),
    historico: p.historico.map((h) => ({ ...h, criadoEm: h.criadoEm.toISOString() })),
    /** O-6: os aditivos — quantos (a aba só aparece com algum), os aprovados, o valor vigente e o prazo original */
    aditivos: {
      total: p.aditivos.length, aprovados: aprovados.length, valor: valorAditivos,
      valorVigente: p.valorFechado === null ? null : Math.round((Number(p.valorFechado) + valorAditivos) * 100) / 100,
      prazoOriginal: primeiroPrazo ? dataISO(primeiroPrazo.prazoAnterior) : dataISO(p.dataFim),
    },
  };
}
export type ProjetoTela = NonNullable<Awaited<ReturnType<typeof carregarProjeto>>>;
export type EtapaTela = ProjetoTela["etapas"][number];
export type DocumentoTela = ProjetoTela["documentos"][number];

/**
 * As listas dos seletores do formulário (só o básico, desta empresa): o que está ativo e, dos inativos, só o que a obra
 * já usa, com `ativo: false` (a tela mostra "(inativo)" no registro que tem e não oferece nos outros)
 */
export async function opcoesDoProjeto(empresaId: string, projetoId?: string): Promise<OpcoesProjeto> {
  const obra = projetoId ? await prisma.projeto.findFirst({
    where: { id: projetoId, empresaId }, select: { responsavelId: true, etapas: { select: { tecnicoId: true, equipeId: true, tipoOsId: true } } },
  }) : null;
  const usados = (campo: "tecnicoId" | "equipeId" | "tipoOsId") => [...new Set((obra?.etapas ?? []).map((e) => e[campo]).filter((x): x is string => !!x))];
  const ativoOu = (ids: string[]) => ({ empresaId, OR: [{ ativo: true }, { id: { in: ids } }] });
  const [usuarios, tecnicos, equipes, tiposOs] = await Promise.all([
    prisma.usuario.findMany({ where: ativoOu(obra?.responsavelId ? [obra.responsavelId] : []), select: { id: true, nome: true, ativo: true }, orderBy: { nome: "asc" } }),
    prisma.tecnico.findMany({ where: ativoOu(usados("tecnicoId")), select: { id: true, nome: true, ativo: true }, orderBy: { nome: "asc" } }),
    prisma.equipe.findMany({ where: { empresaId, OR: [{ status: "ATIVA" }, { id: { in: usados("equipeId") } }] }, select: { id: true, nome: true, status: true }, orderBy: { nome: "asc" } }),
    prisma.tipoOs.findMany({ where: ativoOu(usados("tipoOsId")), select: { id: true, nome: true, ativo: true }, orderBy: { nome: "asc" } }),
  ]);
  return { usuarios, tecnicos, equipes: equipes.map(({ status, ...e }) => ({ ...e, ativo: status === "ATIVA" })), tiposOs };
}
type OpcaoDaObra = { id: string; nome: string; ativo?: boolean };
export interface OpcoesProjeto { usuarios: OpcaoDaObra[]; tecnicos: OpcaoDaObra[]; equipes: OpcaoDaObra[]; tiposOs: OpcaoDaObra[] }

/* ───────── etapas ───────── */

const dadosDaEtapa = (d: EtapaInput) => ({
  nome: d.nome, descricao: d.descricao, peso: d.peso, dataInicio: paraData(d.dataInicio), dataFim: paraData(d.dataFim),
  tecnicoId: d.tecnicoId, equipeId: d.equipeId, tipoOsId: d.tipoOsId, quantidadePrevista: d.quantidadePrevista,
  unidadeQuantidade: d.quantidadePrevista === null ? null : d.unidadeQuantidade, frequenciaOs: d.frequenciaOs, valor: d.valor,
  avancoManual: d.avancoManual, avancoManualMotivo: d.avancoManual === null ? null : d.avancoManualMotivo,
});

export async function criarEtapa(empresaId: string, projetoId: string, d: EtapaInput, quem: QuemFez): Promise<{ id: string }> {
  await projetoDaEmpresa(prisma, empresaId, projetoId);
  await validarVinculosEtapa(empresaId, d, { tecnicoId: null, equipeId: null, tipoOsId: null });
  return prisma.$transaction(async (tx) => {
    const ultima = await tx.projetoEtapa.aggregate({ where: { projetoId }, _max: { ordem: true } });
    const e = await tx.projetoEtapa.create({ data: { empresaId, projetoId, ordem: (ultima._max.ordem ?? 0) + 1, ...dadosDaEtapa(d) }, select: { id: true } });
    await registrar(tx, empresaId, projetoId, quem, "ETAPA_CRIADA", `${d.nome} (peso ${textoPercentual(d.peso)})`);
    return e;
  });
}

async function nomesParaTrilha(empresaId: string, ids: { tecnicos: (string | null)[]; equipes: (string | null)[]; tipos: (string | null)[] }) {
  const so = (l: (string | null)[]) => [...new Set(l.filter(Boolean) as string[])];
  const [t, e, o] = await Promise.all([
    prisma.tecnico.findMany({ where: { empresaId, id: { in: so(ids.tecnicos) } }, select: { id: true, nome: true } }),
    prisma.equipe.findMany({ where: { empresaId, id: { in: so(ids.equipes) } }, select: { id: true, nome: true } }),
    prisma.tipoOs.findMany({ where: { empresaId, id: { in: so(ids.tipos) } }, select: { id: true, nome: true } }),
  ]);
  const f = (l: { id: string; nome: string }[]) => (id: string | null) => (id ? l.find((x) => x.id === id)?.nome ?? "—" : "—");
  return { tecnico: f(t), equipe: f(e), tipoOs: f(o) };
}

export async function editarEtapa(empresaId: string, projetoId: string, etapaId: string, d: EtapaInput, quem: QuemFez) {
  await projetoDaEmpresa(prisma, empresaId, projetoId);
  const e = await prisma.projetoEtapa.findFirst({ where: { id: etapaId, projetoId, empresaId } });
  if (!e) throw new ErroProjeto(null, MSG_ETAPA_NAO_ENCONTRADA, 404);
  await validarVinculosEtapa(empresaId, d, e);
  const antes: EtapaInput = {
    nome: e.nome, descricao: e.descricao, peso: num(e.peso) ?? 0, dataInicio: dataISO(e.dataInicio), dataFim: dataISO(e.dataFim),
    tecnicoId: e.tecnicoId, equipeId: e.equipeId, tipoOsId: e.tipoOsId, quantidadePrevista: num(e.quantidadePrevista), unidadeQuantidade: e.unidadeQuantidade,
    frequenciaOs: e.frequenciaOs as Frequencia, valor: num(e.valor), avancoManual: num(e.avancoManual), avancoManualMotivo: e.avancoManualMotivo,
  };
  const depois: EtapaInput = { ...d, unidadeQuantidade: d.quantidadePrevista === null ? null : d.unidadeQuantidade, avancoManualMotivo: d.avancoManual === null ? null : d.avancoManualMotivo };
  const nomes = await nomesParaTrilha(empresaId, { tecnicos: [antes.tecnicoId, depois.tecnicoId], equipes: [antes.equipeId, depois.equipeId], tipos: [antes.tipoOsId, depois.tipoOsId] });
  const detalhes = diferencasDaEtapa(antes, depois, nomes);
  if (!detalhes.length) return { mudou: false };
  if ((antes.valor ?? 0) !== (depois.valor ?? 0) && (await medicoesDaEtapa(etapaId))) throw new ErroProjeto("valor", MSG_VALOR_ETAPA_MEDIDA, 409);
  await prisma.$transaction(async (tx) => {
    await tx.projetoEtapa.update({ where: { id: etapaId }, data: dadosDaEtapa(d) });
    await registrar(tx, empresaId, projetoId, quem, "ETAPA_EDITADA", `${e.nome}: ${detalhes.join("; ")}`);
  });
  return { mudou: true };
}

/** A trava de excluir: a etapa que já tem OS (não cancelada) não sai — a OS perderia a etapa */
export async function osDaEtapa(etapaId: string): Promise<number> {
  return prisma.projetoOs.count({ where: { etapaId, ordemServicoId: { not: null }, ordemServico: { status: { not: "CANCELADA" } } } });
}
export const MSG_ETAPA_COM_OS = (n: number) => `A etapa tem ${n} OS e não pode ser excluída. Cancele ou desligue as OS antes.`;

/** As medições que contam (não canceladas) com quantidade medida desta etapa */
export const medicoesDaEtapa = (etapaId: string) =>
  prisma.projetoMedicaoItem.count({ where: { etapaId, quantidadePeriodo: { gt: 0 }, medicao: { situacao: { not: "CANCELADA" } } } });
export const MSG_ETAPA_MEDIDA = "A etapa já tem medição e não pode ser excluída. Cancele a medição antes.";
export const MSG_VALOR_ETAPA_MEDIDA = "A etapa já tem medição: o valor não muda. Cancele a medição antes.";

export async function excluirEtapa(empresaId: string, projetoId: string, etapaId: string, quem: QuemFez) {
  await projetoDaEmpresa(prisma, empresaId, projetoId);
  const e = await prisma.projetoEtapa.findFirst({ where: { id: etapaId, projetoId, empresaId }, select: { nome: true } });
  if (!e) throw new ErroProjeto(null, MSG_ETAPA_NAO_ENCONTRADA, 404);
  const n = await osDaEtapa(etapaId);
  if (n > 0) throw new ErroProjeto(null, MSG_ETAPA_COM_OS(n), 409);
  if (await medicoesDaEtapa(etapaId)) throw new ErroProjeto(null, MSG_ETAPA_MEDIDA, 409);
  await prisma.$transaction(async (tx) => {
    await tx.projetoEtapa.delete({ where: { id: etapaId } });
    // As que ficam são renumeradas (1, 2, 3…), na ordem em que estavam
    const restantes = await tx.projetoEtapa.findMany({ where: { projetoId }, orderBy: [{ ordem: "asc" }, { criadoEm: "asc" }, { id: "asc" }], select: { id: true } });
    for (const [i, r] of restantes.entries()) await tx.projetoEtapa.update({ where: { id: r.id }, data: { ordem: i + 1 } });
    await registrar(tx, empresaId, projetoId, quem, "ETAPA_EXCLUIDA", e.nome);
  });
}

export const MSG_ORDEM_INVALIDA = "A lista de etapas mudou. Recarregue a página.";
/** A nova ordem: a lista precisa ter exatamente as etapas da obra (nem uma a mais, nem uma a menos) */
export async function reordenarEtapas(empresaId: string, projetoId: string, ordem: string[], quem: QuemFez) {
  await projetoDaEmpresa(prisma, empresaId, projetoId);
  const etapas = await prisma.projetoEtapa.findMany({ where: { projetoId, empresaId }, orderBy: [{ ordem: "asc" }, { criadoEm: "asc" }, { id: "asc" }], select: { id: true, nome: true } });
  const ids = new Set(etapas.map((e) => e.id));
  if (ordem.length !== etapas.length || new Set(ordem).size !== ordem.length || ordem.some((id) => !ids.has(id))) throw new ErroProjeto(null, MSG_ORDEM_INVALIDA, 409);
  if (ordem.every((id, i) => etapas[i].id === id)) return { mudou: false };
  await prisma.$transaction(async (tx) => {
    for (const [i, id] of ordem.entries()) await tx.projetoEtapa.update({ where: { id }, data: { ordem: i + 1 } });
    const nome = new Map(etapas.map((e) => [e.id, e.nome]));
    await registrar(tx, empresaId, projetoId, quem, "ETAPAS_REORDENADAS", ordem.map((id, i) => `${i + 1}. ${nome.get(id)}`).join("; "));
  });
  return { mudou: true };
}

/* ───────── modelos de etapas ───────── */

export async function listarModelos(empresaId: string) {
  const ms = await prisma.projetoModelo.findMany({
    where: { empresaId }, orderBy: { nome: "asc" },
    select: { id: true, nome: true, descricao: true, etapas: { orderBy: { ordem: "asc" }, select: { nome: true, peso: true, duracaoDias: true, inicioDia: true } } },
  });
  return ms.map((m) => ({
    id: m.id, nome: m.nome, descricao: m.descricao,
    etapas: m.etapas.map((e) => ({ nome: e.nome, peso: num(e.peso) ?? 0 })),
    duracaoDias: m.etapas.reduce((mx, e) => (e.inicioDia !== null && e.duracaoDias ? Math.max(mx, e.inicioDia + e.duracaoDias) : mx), 0) || null,
  }));
}
export type ModeloTela = Awaited<ReturnType<typeof listarModelos>>[number];

/** Aplica o modelo: as etapas dele entram DEPOIS das que a obra já tem, com as datas a partir do início da obra */
export async function aplicarModelo(empresaId: string, projetoId: string, modeloId: string, quem: QuemFez): Promise<{ criadas: number }> {
  const p = await projetoDaEmpresa(prisma, empresaId, projetoId);
  const m = await prisma.projetoModelo.findFirst({ where: { id: modeloId, empresaId }, select: { nome: true, etapas: true } });
  if (!m) throw new ErroProjeto("modeloId", MSG_MODELO_NAO_ENCONTRADO, 404);
  // O tipo de OS do modelo que foi apagado (ou é de outra empresa, por dado antigo) entra vazio
  const tipos = new Set((await prisma.tipoOs.findMany({ where: { empresaId, id: { in: m.etapas.map((e) => e.tipoOsId).filter(Boolean) as string[] } }, select: { id: true } })).map((t) => t.id));
  return prisma.$transaction(async (tx) => {
    const ultima = await tx.projetoEtapa.aggregate({ where: { projetoId }, _max: { ordem: true } });
    const novas = etapasDoModelo(dataISO(p.dataInicio), m.etapas.map((e) => ({
      ordem: e.ordem, nome: e.nome, descricao: e.descricao, peso: num(e.peso) ?? 0, inicioDia: e.inicioDia, duracaoDias: e.duracaoDias,
      tipoOsId: e.tipoOsId && tipos.has(e.tipoOsId) ? e.tipoOsId : null, quantidadePrevista: num(e.quantidadePrevista), unidadeQuantidade: e.unidadeQuantidade,
      frequenciaOs: e.frequenciaOs as Frequencia,
    })), (ultima._max.ordem ?? 0) + 1);
    for (const n of novas) {
      await tx.projetoEtapa.create({ data: { empresaId, projetoId, ...n, dataInicio: paraData(n.dataInicio), dataFim: paraData(n.dataFim) } });
    }
    await registrar(tx, empresaId, projetoId, quem, "MODELO_APLICADO", `${m.nome} (${novas.length} ${novas.length === 1 ? "etapa" : "etapas"})`);
    return { criadas: novas.length };
  });
}

/** Salva as etapas da obra como modelo. Nome repetido: recusa (no campo), a menos que peça para substituir. */
export async function salvarComoModelo(empresaId: string, projetoId: string, d: { nome: string; descricao: string | null; substituir?: boolean }, quem: QuemFez): Promise<{ id: string; substituiu: boolean }> {
  const p = await projetoDaEmpresa(prisma, empresaId, projetoId, false);
  const etapas = await prisma.projetoEtapa.findMany({ where: { projetoId }, orderBy: [{ ordem: "asc" }, { criadoEm: "asc" }, { id: "asc" }] });
  if (!etapas.length) throw new ErroProjeto(null, MSG_SEM_ETAPAS, 409);
  const existe = await prisma.projetoModelo.findFirst({ where: { empresaId, nome: { equals: d.nome, mode: "insensitive" } }, select: { id: true } });
  if (existe && !d.substituir) throw new ErroProjeto("nome", MSG_MODELO_EXISTE, 409);
  const linhas = etapasParaModelo(dataISO(p.dataInicio), etapas.map((e) => ({
    nome: e.nome, descricao: e.descricao, peso: num(e.peso) ?? 0, dataInicio: dataISO(e.dataInicio), dataFim: dataISO(e.dataFim), tipoOsId: e.tipoOsId,
    quantidadePrevista: num(e.quantidadePrevista), unidadeQuantidade: e.unidadeQuantidade, frequenciaOs: e.frequenciaOs,
  })));
  return prisma.$transaction(async (tx) => {
    let id: string;
    if (existe) {
      await tx.projetoModeloEtapa.deleteMany({ where: { modeloId: existe.id } });
      await tx.projetoModelo.update({ where: { id: existe.id }, data: { nome: d.nome, descricao: d.descricao } });
      id = existe.id;
    } else {
      id = (await tx.projetoModelo.create({ data: { empresaId, nome: d.nome, descricao: d.descricao }, select: { id: true } })).id;
    }
    await tx.projetoModeloEtapa.createMany({ data: linhas.map((l) => ({ modeloId: id, ...l })) });
    await registrar(tx, empresaId, projetoId, quem, "MODELO_SALVO", `${d.nome} (${linhas.length} ${linhas.length === 1 ? "etapa" : "etapas"})${existe ? " — substituiu o modelo de mesmo nome" : ""}`);
    return { id, substituiu: !!existe };
  });
}

/** CE-21: nome e descrição do modelo (as etapas mudam salvando por cima, a partir de uma obra) */
export async function renomearModelo(empresaId: string, modeloId: string, d: { nome: string; descricao?: string | null }) {
  const outro = await prisma.projetoModelo.findFirst({ where: { empresaId, nome: d.nome, id: { not: modeloId } }, select: { id: true } });
  if (outro) throw new ErroProjeto(null, "Já existe um modelo com este nome.", 409);
  const r = await prisma.projetoModelo.updateMany({ where: { id: modeloId, empresaId }, data: { nome: d.nome, ...(d.descricao !== undefined && { descricao: d.descricao || null }) } });
  if (!r.count) throw new ErroProjeto(null, MSG_MODELO_NAO_ENCONTRADO, 404);
}

export async function excluirModelo(empresaId: string, modeloId: string) {
  const r = await prisma.projetoModelo.deleteMany({ where: { id: modeloId, empresaId } });
  if (!r.count) throw new ErroProjeto(null, MSG_MODELO_NAO_ENCONTRADO, 404);
}

/**
 * O modelo de exemplo da EMPRESA NOVA (chamado só por criarEmpresa, na mesma transação): os tipos de OS pelo nome
 * dos tipos padrão que a empresa acabou de ganhar. Já tem um modelo com o nome? Não faz nada.
 */
export async function criarModeloPadrao(db: Db, empresaId: string): Promise<number> {
  if (await db.projetoModelo.findFirst({ where: { empresaId, nome: NOME_MODELO_PADRAO }, select: { id: true } })) return 0;
  const tipos = await db.tipoOs.findMany({ where: { empresaId }, select: { id: true, nome: true } });
  const tipo = (nome: string | null) => (nome ? tipos.find((t) => t.nome === nome)?.id ?? null : null);
  await db.projetoModelo.create({
    data: {
      empresaId, nome: NOME_MODELO_PADRAO,
      etapas: { create: MODELO_PADRAO.map(({ tipoOs, ...e }) => ({ ...e, tipoOsId: tipo(tipoOs) })) },
    },
  });
  return 1;
}

/* ───────── documentos ───────── */

type Arquivo = { nome: string; tipo: string; tamanho: number; conteudo: string };

export async function enviarDocumento(empresaId: string, projetoId: string, d: { tipo: TipoDocumento; descricao: string | null }, arquivo: Arquivo, quem: QuemFez): Promise<{ id: string }> {
  await projetoDaEmpresa(prisma, empresaId, projetoId);
  const g = await guardar(empresaId, "projeto-doc", decodificarDataUrl(arquivo.conteudo) ?? new Uint8Array(), arquivo.tipo);
  return criarComArquivo([g.ok ? g : null], () => prisma.$transaction(async (tx) => {
    const doc = await tx.projetoDocumento.create({
      data: {
        empresaId, projetoId, tipo: d.tipo, descricao: d.descricao || null, arquivoNome: arquivo.nome, arquivoTipo: arquivo.tipo, arquivoTamanho: arquivo.tamanho,
        enviadoPorId: quem.usuarioId, enviadoPorNome: quem.usuarioNome, ...camposDoArquivo(g, arquivo.conteudo),
      },
      select: { id: true },
    });
    await registrar(tx, empresaId, projetoId, quem, "DOCUMENTO_ENVIADO", `${labelTipoDocumento(d.tipo)}: ${arquivo.nome}`);
    return doc;
  }));
}

/** O-5 (PR B): o documento visível (ou não) ao contato do cliente no portal, com a trilha */
export async function definirVisibilidadeDocumento(empresaId: string, projetoId: string, documentoId: string, visivel: boolean, quem: QuemFez) {
  await projetoDaEmpresa(prisma, empresaId, projetoId);
  const d = await prisma.projetoDocumento.findFirst({ where: { id: documentoId, projetoId, empresaId, ativo: true }, select: { id: true, tipo: true, descricao: true, arquivoNome: true, visivelCliente: true } });
  if (!d) throw new ErroProjeto(null, MSG_DOCUMENTO_NAO_ENCONTRADO, 404);
  if (d.visivelCliente === visivel) return { visivelCliente: visivel, mudou: false };
  await prisma.$transaction(async (tx) => {
    await tx.projetoDocumento.update({ where: { id: d.id }, data: { visivelCliente: visivel } });
    await registrar(tx, empresaId, projetoId, quem, "DOCUMENTO_VISIBILIDADE", `${labelTipoDocumento(d.tipo as TipoDocumento)}: ${d.descricao || d.arquivoNome} — ${visivel ? "visível ao cliente no portal" : "não visível ao cliente"}`);
  });
  return { visivelCliente: visivel, mudou: true };
}

/** Substitui o arquivo: nasce um documento novo (mesmo tipo e descrição) e o anterior sai da lista, guardado */
export async function substituirDocumento(empresaId: string, projetoId: string, documentoId: string, arquivo: Arquivo, quem: QuemFez): Promise<{ id: string }> {
  await projetoDaEmpresa(prisma, empresaId, projetoId);
  const atual = await prisma.projetoDocumento.findFirst({ where: { id: documentoId, projetoId, empresaId, ativo: true }, select: { tipo: true, descricao: true, arquivoNome: true, visivelCliente: true } });
  if (!atual) throw new ErroProjeto(null, MSG_DOCUMENTO_NAO_ENCONTRADO, 404);
  const g = await guardar(empresaId, "projeto-doc", decodificarDataUrl(arquivo.conteudo) ?? new Uint8Array(), arquivo.tipo);
  return criarComArquivo([g.ok ? g : null], () => prisma.$transaction(async (tx) => {
    const novo = await tx.projetoDocumento.create({
      data: {
        empresaId, projetoId, tipo: atual.tipo, descricao: atual.descricao, visivelCliente: atual.visivelCliente, arquivoNome: arquivo.nome, arquivoTipo: arquivo.tipo, arquivoTamanho: arquivo.tamanho,
        enviadoPorId: quem.usuarioId, enviadoPorNome: quem.usuarioNome, ...camposDoArquivo(g, arquivo.conteudo),
      },
      select: { id: true },
    });
    const r = await tx.projetoDocumento.updateMany({ where: { id: documentoId, ativo: true }, data: { ativo: false, substituidoPorId: novo.id } });
    if (!r.count) throw new ErroProjeto(null, MSG_DOCUMENTO_NAO_ENCONTRADO, 409);
    await registrar(tx, empresaId, projetoId, quem, "DOCUMENTO_SUBSTITUIDO", `${labelTipoDocumento(atual.tipo)}: ${atual.arquivoNome} → ${arquivo.nome}`);
    return novo;
  }));
}

export async function excluirDocumento(empresaId: string, projetoId: string, documentoId: string, quem: QuemFez) {
  await projetoDaEmpresa(prisma, empresaId, projetoId);
  const d = await prisma.projetoDocumento.findFirst({ where: { id: documentoId, projetoId, empresaId, ativo: true }, select: { tipo: true, arquivoNome: true } });
  if (!d) throw new ErroProjeto(null, MSG_DOCUMENTO_NAO_ENCONTRADO, 404);
  // CE-09: o arquivo do termo assinado sai junto com o registro da assinatura, na aba Entrega
  if (await prisma.projetoTermoEntrega.count({ where: { projetoId, empresaId, documentoId, situacao: "ASSINADO" } })) {
    throw new ErroProjeto(null, "É o termo de entrega assinado. Remova pela aba Entrega.", 409);
  }
  await prisma.$transaction(async (tx) => {
    await tx.projetoDocumento.update({ where: { id: documentoId }, data: { ativo: false } });
    await registrar(tx, empresaId, projetoId, quem, "DOCUMENTO_EXCLUIDO", `${labelTipoDocumento(d.tipo)}: ${d.arquivoNome}`);
  });
}

/** O arquivo do documento (para baixar). Também o substituído (a trilha leva a ele); o excluído não. */
export async function arquivoDoDocumento(empresaId: string, projetoId: string, documentoId: string): Promise<(LinhaArquivo & { nome: string; tamanho: number }) | null> {
  const d = await prisma.projetoDocumento.findFirst({
    where: { id: documentoId, projetoId, empresaId, OR: [{ ativo: true }, { substituidoPorId: { not: null } }] },
    select: { conteudo: true, chaveArquivo: true, arquivoTipo: true, arquivoNome: true, arquivoTamanho: true },
  });
  return d ? { conteudo: d.conteudo, chaveArquivo: d.chaveArquivo, tipo: d.arquivoTipo, nome: d.arquivoNome, tamanho: d.arquivoTamanho } : null;
}

/** As versões anteriores de cada documento atual (o histórico de substituições), da mais nova para a mais antiga */
export async function versoesAnteriores(empresaId: string, projetoId: string) {
  const subs = await prisma.projetoDocumento.findMany({
    where: { projetoId, empresaId, ativo: false, substituidoPorId: { not: null } },
    select: { id: true, arquivoNome: true, enviadoPorNome: true, criadoEm: true, substituidoPorId: true },
  });
  // Cada versão aponta para a que a substituiu; sobe a corrente até o documento atual
  const porId = new Map(subs.map((s) => [s.id, s]));
  const atualDe = (id: string): string => { let cur = id; const vistos = new Set<string>(); while (porId.has(cur) && !vistos.has(cur)) { vistos.add(cur); cur = porId.get(cur)!.substituidoPorId!; } return cur; };
  const r = new Map<string, { id: string; arquivoNome: string; enviadoPorNome: string; criadoEm: string }[]>();
  for (const s of subs) {
    const a = atualDe(s.id);
    r.set(a, [...(r.get(a) ?? []), { id: s.id, arquivoNome: s.arquivoNome, enviadoPorNome: s.enviadoPorNome, criadoEm: s.criadoEm.toISOString() }]);
  }
  for (const l of r.values()) l.sort((x, y) => (x.criadoEm < y.criadoEm ? 1 : -1));
  return Object.fromEntries(r);
}

/* ───────── resposta de erro ───────── */

export function respostaErroProjeto(e: ErroProjeto) {
  return Response.json(e.campo ? { erro: e.message, campos: { [e.campo]: e.message } } : { erro: e.message }, { status: e.status });
}

export const rotuloFrequencia = (f: string) => LABEL_FREQUENCIA[f as Frequencia] ?? f;
