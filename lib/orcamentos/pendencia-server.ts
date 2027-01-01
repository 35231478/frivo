/**
 * R5 (teste de campo 05/12): a pendência "ORÇAMENTO A FAZER" — o servidor. As regras moram em ./pendencia.
 *
 *  - NASCE pela conclusão da OS (lib/os/ao-concluir-server, o caminho único) ou pelo "Precisa de orçamento" do
 *    técnico (lib/os/sincronizar-status chama `pendenciaPedidaPeloTecnico` a cada mudança da OS; o app também pode
 *    chamar direto). Uma por OS: o único de os_pendencias_orcamento.ordem_servico_id segura a corrida.
 *  - Não nasce com o módulo Orçamentos desligado, na OS cancelada, nem quando a OS já tem orçamento nascido dela.
 *  - FECHA sozinha quando o orçamento nasce da OS (POST /api/orcamentos com osOrigemId, ou a OS na lista de OS do
 *    orçamento) ou é DISPENSADA com motivo (quem e quando ficam na pendência e no histórico da OS).
 *  - AVISA por e-mail quem faz orçamento (permissão Orçamentos › Criar, fora do modo técnico): ao nascer e ao vencer
 *    (cada aviso uma vez; o de vencida pela rotina diária /api/cron/orcamentos-a-fazer).
 * Nada aqui trava a OS: quem chama de dentro da conclusão usa `semDerrubar`.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { valeOValorMensal, valorDaNegociacao } from "@/lib/orcamentos/valor-da-negociacao";
import { enquantoDerTempo } from "@/lib/rotinas/tempo";
import { temModulo, empresasComModulo } from "@/lib/modulos/servidor";
import { pode, permissoesDoUsuario } from "@/lib/permissoes";
import { emModoTecnico } from "@/lib/tecnico/modo";
import { comEscopo } from "@/lib/escopo/proprios";
import { jornadaDaEmpresa } from "@/lib/atendimento/prazo-server";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { fimDoDiaUtil } from "@/lib/atendimento/prazo";
import { baseUrl, enviarEmailInterno } from "@/lib/email";
import { montarEmailHtml } from "@/lib/email-templates";
import { SELECT_EMPRESA_EMAIL, empresaDoEmail } from "@/lib/email-empresa";
import { carregarGaleria, equipamentosDaOs } from "@/lib/os/galeria-server";
import {
  DIAS_PENDENCIA_PADRAO, WHERE_OS_ORCAMENTO_A_FAZER, estadoDaPendencia, pedeOrcamento, textoDaOrigem, textoDoPrazo,
  type OrigemPendencia,
} from "@/lib/orcamentos/pendencia";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { textoDoPedido } from "@/lib/tecnico/medidas";
import { acaoHistoricoOrcamento } from "@/lib/tecnico/precisa-orcamento";
import { desligaramEmail } from "@/lib/notificacoes-email/servidor";
import { falhaNaRotina, soAtivas } from "@/lib/rotinas/servidor";
import { URL_ORCAMENTOS_A_FAZER } from "@/lib/alertas/pendencias";

const DIA_MS = 86_400_000;
/** O aviso da pendência nova sai até estes dias depois de nascer (a rotina diária não manda aviso velho) */
const DIAS_AVISO_NOVA = 2;
/** O aviso de vencida sai até estes dias depois do prazo */
const DIAS_AVISO_VENCIDA = 7;

/** Falha aqui nunca derruba quem chamou (a conclusão da OS, a gravação do app): fica só no log */
export async function semDerrubarPendencia<T>(f: () => Promise<T>): Promise<T | null> {
  try { return await f(); } catch (e) { console.error("[orcamento-a-fazer]", (e as Error)?.message); return null; }
}

/* ───────── nascer ───────── */

/** O prazo da empresa (dias úteis) */
export async function diasDaPendencia(empresaId: string): Promise<number> {
  const c = await prisma.configuracao.findUnique({ where: { empresaId }, select: { orcamentoPendenciaDias: true } });
  return c?.orcamentoPendenciaDias ?? DIAS_PENDENCIA_PADRAO;
}

/**
 * Abre a pendência da OS (idempotente: a que já existe fica como está, aberta ou resolvida). Devolve a pendência
 * nova, ou null quando não abriu (já havia, módulo desligado, OS cancelada ou já com orçamento nascido dela).
 */
export async function abrirPendencia(p: { empresaId: string; osId: string; origem: OrigemPendencia; atividadeId?: string | null; agora?: Date }) {
  const { empresaId, osId } = p;
  const agora = p.agora ?? new Date();
  if (await prisma.osPendenciaOrcamento.findUnique({ where: { ordemServicoId: osId }, select: { id: true } })) return null;
  if (!(await temModulo(empresaId, "orcamentos"))) return null;
  const os = await prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { status: true, _count: { select: { orcamentosNascidos: true } } } });
  if (!os || os.status === "CANCELADA" || os._count.orcamentosNascidos > 0) return null;
  const [dias, jornada] = await Promise.all([diasDaPendencia(empresaId), jornadaDaEmpresa(prisma, empresaId)]);
  try {
    const criada = await prisma.osPendenciaOrcamento.create({
      data: { empresaId, ordemServicoId: osId, origem: p.origem, atividadeId: p.atividadeId ?? null, prazoEm: fimDoDiaUtil(agora, dias, jornada) },
    });
    await semDerrubarPendencia(() => avisarPendencia(criada.id, "NOVA", agora));
    return criada;
  } catch (e) {
    // Duas conclusões ao mesmo tempo: a outra abriu primeiro
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return null;
    throw e;
  }
}

/** A OS acabou de concluir: abre a pendência se uma atividade pede orçamento (o tipo dela ou o técnico) */
export async function pendenciaAoConcluir(osId: string, empresaId: string, agora = new Date()) {
  const atividades = await prisma.atividadeOs.findMany({
    where: { ordemServicoId: osId, empresaId, status: { not: "CANCELADA" } },
    orderBy: { criadoEm: "asc" },
    select: { id: true, precisaOrcamento: true, tipoOs: { select: { pedirOrcamento: true } } },
  });
  const doTecnico = atividades.find((a) => a.precisaOrcamento);
  if (doTecnico) return abrirPendencia({ empresaId, osId, origem: "TECNICO", atividadeId: doTecnico.id, agora });
  if (atividades.some((a) => pedeOrcamento(a.tipoOs))) return abrirPendencia({ empresaId, osId, origem: "CONCLUSAO", agora });
  return null;
}

/**
 * O técnico marcou "Precisa de orçamento" numa atividade (qualquer OS, concluída ou não): abre a pendência.
 * Chamada a cada sincronização da OS (lib/os/sincronizar-status) — barato quando nada foi marcado.
 */
export async function pendenciaPedidaPeloTecnico(osId: string, empresaId: string, agora = new Date()) {
  const marcada = await prisma.atividadeOs.findFirst({
    where: {
      ordemServicoId: osId, empresaId, precisaOrcamento: true, status: { not: "CANCELADA" },
      // O tipo que já pede orçamento (vistoria) grava as medidas durante a visita: a pendência dele nasce ao concluir
      OR: [{ status: "CONCLUIDA" }, { tipoOsId: null }, { tipoOs: { is: { pedirOrcamento: null } } }, { tipoOs: { is: { pedirOrcamento: false } } }],
    },
    orderBy: { precisaOrcamentoEm: { sort: "asc", nulls: "last" } }, select: { id: true },
  });
  if (!marcada) return null;
  return abrirPendencia({ empresaId, osId, origem: "TECNICO", atividadeId: marcada.id, agora });
}

/**
 * Quem marcou "Precisa de orçamento" no app: o histórico da OS guarda (na visita de equipe, pode não ser o responsável
 * dela). Sem o registro, o responsável pela atividade.
 */
export async function quemPediuOrcamento(empresaId: string, osId: string, atividade: { titulo: string; tecnico: { nome: string } | null } | null): Promise<string | null> {
  const marcas = await prisma.osHistorico.findMany({
    where: { ordemServicoId: osId, ordemServico: { empresaId }, acao: acaoHistoricoOrcamento(true) },
    orderBy: { criadoEm: "desc" }, take: 20, select: { detalhes: true, usuario: { select: { nome: true } } },
  });
  const desta = atividade ? marcas.find((m) => m.detalhes?.startsWith(`"${atividade.titulo}"`)) : null;
  return (desta ?? marcas[0])?.usuario.nome ?? atividade?.tecnico?.nome ?? null;
}

/* ───────── fechar ───────── */

/**
 * O orçamento nasceu destas OS: as pendências abertas delas ficam ORÇADAS (com o orçamento) e o histórico da OS
 * registra. As já resolvidas não mudam.
 */
export async function fecharPendenciasPeloOrcamento(empresaId: string, orcamento: { id: string; codigo: string }, osIds: (string | null | undefined)[], usuarioId: string, agora = new Date()) {
  const ids = [...new Set(osIds.filter((x): x is string => !!x))];
  if (!ids.length) return 0;
  const abertas = await prisma.osPendenciaOrcamento.findMany({ where: { empresaId, ordemServicoId: { in: ids }, situacao: "ABERTA" }, select: { id: true, ordemServicoId: true } });
  let fechadas = 0;
  for (const p of abertas) {
    const r = await prisma.osPendenciaOrcamento.updateMany({ where: { id: p.id, situacao: "ABERTA" }, data: { situacao: "ORCADA", orcamentoId: orcamento.id, resolvidaEm: agora } });
    if (!r.count) continue;
    fechadas++;
    await prisma.osHistorico.create({ data: { ordemServicoId: p.ordemServicoId, usuarioId, acao: "Orçamento feito", detalhes: `Orçamento ${orcamento.codigo} criado a partir desta OS. A pendência foi fechada.` } });
  }
  return fechadas;
}

/**
 * O orçamento que fechou a pendência foi cancelado: o pedido da OS continua sem resposta. Com outro orçamento válido
 * nascido da mesma OS, a pendência passa para ele; sem nenhum, volta a "Orçamento a fazer" com prazo novo (o antigo já
 * correu enquanto havia orçamento). OS cancelada não volta à fila.
 */
export async function reabrirPendenciasDoOrcamento(empresaId: string, orcamento: { id: string; codigo: string }, usuarioId: string, agora = new Date()) {
  const presas = await prisma.osPendenciaOrcamento.findMany({
    where: { empresaId, orcamentoId: orcamento.id, situacao: "ORCADA", ordemServico: { status: { not: "CANCELADA" } } },
    select: { id: true, ordemServicoId: true },
  });
  if (!presas.length) return 0;
  const [dias, jornada] = await Promise.all([diasDaPendencia(empresaId), jornadaDaEmpresa(prisma, empresaId)]);
  let reabertas = 0;
  for (const p of presas) {
    const outro = await prisma.orcamento.findFirst({
      where: { empresaId, id: { not: orcamento.id }, status: { not: "CANCELADO" }, OR: [{ osOrigemId: p.ordemServicoId }, { ordensServico: { some: { ordemServicoId: p.ordemServicoId } } }] },
      orderBy: { criadoEm: "desc" }, select: { id: true },
    });
    const r = await prisma.osPendenciaOrcamento.updateMany({
      where: { id: p.id, situacao: "ORCADA", orcamentoId: orcamento.id },
      data: outro ? { orcamentoId: outro.id } : { situacao: "ABERTA", orcamentoId: null, resolvidaEm: null, prazoEm: fimDoDiaUtil(agora, dias, jornada), avisoVencidaEm: null },
    });
    if (!r.count || outro) continue;
    reabertas++;
    await prisma.osHistorico.create({ data: { ordemServicoId: p.ordemServicoId, usuarioId, acao: "Orçamento cancelado", detalhes: `Orçamento ${orcamento.codigo} cancelado. A OS volta a "Orçamento a fazer".` } });
  }
  return reabertas;
}

export class ErroPendencia extends Error { constructor(msg: string, public status = 400) { super(msg); } }

/** "Dispensar" com motivo: quem e quando ficam na pendência; o histórico da OS registra */
export async function dispensarPendencia(empresaId: string, osId: string, usuarioId: string, motivo: string, agora = new Date()) {
  const p = await prisma.osPendenciaOrcamento.findFirst({ where: { empresaId, ordemServicoId: osId }, select: { id: true, situacao: true } });
  if (!p) throw new ErroPendencia("Esta OS não tem orçamento a fazer.", 404);
  if (p.situacao !== "ABERTA") throw new ErroPendencia("A pendência já foi resolvida. Atualize a página.", 409);
  const r = await prisma.osPendenciaOrcamento.updateMany({
    where: { id: p.id, situacao: "ABERTA" },
    data: { situacao: "DISPENSADA", dispensadaPorId: usuarioId, dispensaMotivo: motivo, resolvidaEm: agora },
  });
  if (!r.count) throw new ErroPendencia("A pendência já foi resolvida. Atualize a página.", 409);
  await prisma.osHistorico.create({ data: { ordemServicoId: osId, usuarioId, acao: "Orçamento dispensado", detalhes: motivo } });
}

/* ───────── ler (a OS) ───────── */

/** O cartão da OS: a pendência (se há), de onde veio, e os orçamentos que nasceram dela com a OS de execução */
export async function pendenciaDaOs(empresaId: string, osId: string, agora = new Date()) {
  const [p, nascidos, tipos] = await Promise.all([
    prisma.osPendenciaOrcamento.findFirst({
      where: { empresaId, ordemServicoId: osId },
      select: {
        id: true, origem: true, situacao: true, prazoEm: true, criadoEm: true, resolvidaEm: true, dispensaMotivo: true,
        dispensadaPor: { select: { nome: true } },
        orcamento: { select: { id: true, codigo: true } },
        atividade: { select: { id: true, titulo: true, precisaOrcamentoObs: true, medidasOrcamento: true, precisaOrcamentoEm: true, tecnico: { select: { nome: true } } } },
      },
    }),
    prisma.orcamento.findMany({
      where: { empresaId, osOrigemId: osId },
      orderBy: { criadoEm: "asc" },
      select: { id: true, codigo: true, nome: true, status: true, tipo: true, totalGeral: true, valorMensal: true, enviadoEm: true, criadoEm: true, osGerada: { select: { id: true, numero: true } } },
    }),
    prisma.atividadeOs.findMany({
      where: { ordemServicoId: osId, empresaId, status: { not: "CANCELADA" } },
      select: { tipoOs: { select: { nome: true, pedirOrcamento: true } } },
    }),
  ]);
  const tecnico = p?.origem === "TECNICO" ? await quemPediuOrcamento(empresaId, osId, p.atividade) : null;
  const tiposQuePedem = [...new Set(tipos.map((t) => t.tipoOs).filter((t) => t && pedeOrcamento(t)).map((t) => t!.nome))];
  return {
    pendencia: p ? {
      id: p.id, origem: p.origem, situacao: p.situacao, estado: estadoDaPendencia(p, agora),
      prazoEm: p.prazoEm.toISOString(), prazo: textoDoPrazo(p.prazoEm), criadoEm: p.criadoEm.toISOString(),
      resolvidaEm: p.resolvidaEm?.toISOString() ?? null, dispensaMotivo: p.dispensaMotivo, dispensadaPor: p.dispensadaPor?.nome ?? null,
      orcamento: p.orcamento,
      origemTexto: textoDaOrigem({ origem: p.origem, tecnico, tipos: tiposQuePedem }),
      pedidoTecnico: textoDoPedido(p.atividade?.precisaOrcamentoObs, p.atividade?.medidasOrcamento),
    } : null,
    orcamentos: nascidos.map(({ tipo, valorMensal, ...o }) => ({ ...o, totalGeral: valorDaNegociacao({ tipo, valorMensal, totalGeral: o.totalGeral }), porCobranca: valeOValorMensal({ tipo, valorMensal, totalGeral: o.totalGeral }), enviadoEm: o.enviadoEm?.toISOString() ?? null, criadoEm: o.criadoEm.toISOString() })),
  };
}

/**
 * O que o técnico escreveu e as fotos, para o lado do orçamento novo ("Criar orçamento" da pendência): por atividade,
 * o tipo, o técnico, a observação, o resumo e o pedido de orçamento; por equipamento, a observação; os itens do
 * checklist em Atenção com a observação; e as fotos de Fotos & Anexos (miniaturas servidas pela rota de cada uma).
 */
export async function notasDaOsParaOrcamento(empresaId: string, osId: string) {
  const [atividades, equipamentos, atencao, galeria] = await Promise.all([
    prisma.atividadeOs.findMany({
      where: { ordemServicoId: osId, empresaId, status: { not: "CANCELADA" } },
      orderBy: { criadoEm: "asc" },
      select: {
        id: true, titulo: true, observacao: true, resumo: true, concluidaEm: true, precisaOrcamento: true, precisaOrcamentoObs: true, medidasOrcamento: true,
        tipoOs: { select: { nome: true } }, tecnico: { select: { nome: true } },
        equipamentos: { where: { observacao: { not: null } }, select: { observacao: true, equipamentoId: true } },
      },
    }),
    equipamentosDaOs(empresaId, osId),
    prisma.checklistResposta.findMany({
      where: { empresaId, atividade: { ordemServicoId: osId, status: { not: "CANCELADA" } }, status: "ATENCAO" },
      orderBy: { respondidoEm: "asc" },
      select: { textoItem: true, observacao: true, equipamentoId: true },
    }).catch(() => [] as { textoItem: string; observacao: string | null; equipamentoId: string }[]),
    carregarGaleria(empresaId, osId),
  ]);
  const nomeEquip = new Map(equipamentos.map((e) => [e.id, e.titulo]));
  return {
    atividades: atividades.map((a) => ({
      id: a.id, titulo: a.titulo, tipo: a.tipoOs?.nome ?? null, tecnico: a.tecnico?.nome ?? null, concluidaEm: a.concluidaEm?.toISOString() ?? null,
      observacao: a.observacao?.trim() || null, resumo: a.resumo?.trim() || null,
      pedidoOrcamento: a.precisaOrcamento ? (textoDoPedido(a.precisaOrcamentoObs, a.medidasOrcamento) ?? "") : null,
      equipamentos: a.equipamentos.filter((e) => e.observacao?.trim()).map((e) => ({ equipamento: nomeEquip.get(e.equipamentoId) ?? "Equipamento", observacao: e.observacao!.trim() })),
    })),
    atencao: atencao.map((c) => ({ item: c.textoItem, observacao: c.observacao?.trim() || null, equipamento: nomeEquip.get(c.equipamentoId) ?? null })),
    equipamentos,
    fotos: galeria.fotos.map((f) => ({ chave: f.chave, src: f.src, legenda: f.legenda, equipamento: f.equipamentoId ? nomeEquip.get(f.equipamentoId) ?? null : null })),
  };
}

/* ───────── contar (o sino e o painel) ───────── */

export const SEM_ORCAMENTOS_A_FAZER = { orcamentosAFazer: 0, orcamentoAFazerOsId: null as string | null, orcamentosAFazerVencidos: 0, orcamentoAFazerVencidoOsId: null as string | null };

/** As abertas no prazo e as vencidas (a mais antiga de cada vai no link quando é uma só). COM-1: no escopo das OS */
export async function contarOrcamentosAFazer(empresaId: string, agora: Date, eo: Prisma.OrdemServicoWhereInput = {}) {
  const os = comEscopo({ empresaId, ...WHERE_OS_ORCAMENTO_A_FAZER } as Prisma.OrdemServicoWhereInput, eo);
  const base = { empresaId, situacao: "ABERTA", ordemServico: os };
  const noPrazo = { ...base, prazoEm: { gte: agora } };
  const vencidas = { ...base, prazoEm: { lt: agora } };
  const [n, primeira, v, primeiraVencida] = await Promise.all([
    prisma.osPendenciaOrcamento.count({ where: noPrazo }),
    prisma.osPendenciaOrcamento.findFirst({ where: noPrazo, orderBy: { prazoEm: "asc" }, select: { ordemServicoId: true } }),
    prisma.osPendenciaOrcamento.count({ where: vencidas }),
    prisma.osPendenciaOrcamento.findFirst({ where: vencidas, orderBy: { prazoEm: "asc" }, select: { ordemServicoId: true } }),
  ]);
  return { orcamentosAFazer: n, orcamentoAFazerOsId: primeira?.ordemServicoId ?? null, orcamentosAFazerVencidos: v, orcamentoAFazerVencidoOsId: primeiraVencida?.ordemServicoId ?? null };
}

/* ───────── avisar (e-mail) ───────── */

/** Quem recebe: ativo, da empresa, com Orçamentos › Criar, fora do modo técnico, com e-mail */
export async function quemFazOrcamento(empresaId: string): Promise<{ id: string; nome: string; email: string }[]> {
  const usuarios = await prisma.usuario.findMany({
    where: { empresaId, ativo: true },
    select: { id: true, nome: true, email: true, role: true, perfilAcesso: { select: { permissoes: true, ativo: true } } },
    orderBy: { nome: "asc" },
  });
  const emails = usuarios.map((u) => u.email.trim().toLowerCase());
  const tecnicos = emails.length ? await prisma.tecnico.findMany({ where: { empresaId, ativo: true, email: { in: emails, mode: "insensitive" } }, select: { id: true, email: true } }) : [];
  const tecnicoDe = new Map(tecnicos.map((t) => [(t.email ?? "").trim().toLowerCase(), t.id]));
  return usuarios.filter((u) => {
    const permissoes = permissoesDoUsuario(u);
    const tecnicoId = tecnicoDe.get(u.email.trim().toLowerCase()) ?? null;
    return !!u.email.trim() && pode(permissoes, "orcamentos", "criar", u.role) && !emModoTecnico({ role: u.role, permissoes, tecnicoId });
  }).map((u) => ({ id: u.id, nome: u.nome, email: u.email.trim() }));
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

/**
 * O e-mail da pendência (NOVA ou VENCIDA) a quem faz orçamento. Cada etapa sai UMA vez: a marca é gravada antes do
 * envio (duas rotinas ao mesmo tempo não repetem); se nenhum e-mail saiu, a marca volta e a rotina tenta de novo.
 */
export async function avisarPendencia(pendenciaId: string, etapa: "NOVA" | "VENCIDA", agora = new Date()): Promise<{ enviados: number }> {
  const campo = etapa === "NOVA" ? "avisoEm" : "avisoVencidaEm";
  const onde = (v: Date | null): Prisma.OsPendenciaOrcamentoWhereInput => (campo === "avisoEm" ? { avisoEm: v } : { avisoVencidaEm: v });
  const grava = (v: Date | null): Prisma.OsPendenciaOrcamentoUpdateManyMutationInput => (campo === "avisoEm" ? { avisoEm: v } : { avisoVencidaEm: v });
  const marcou = await prisma.osPendenciaOrcamento.updateMany({ where: { id: pendenciaId, situacao: "ABERTA", ...onde(null) }, data: grava(agora) });
  if (!marcou.count) return { enviados: 0 };
  const p = await prisma.osPendenciaOrcamento.findUnique({
    where: { id: pendenciaId },
    select: {
      empresaId: true, origem: true, prazoEm: true,
      atividade: { select: { titulo: true, precisaOrcamentoObs: true, medidasOrcamento: true, tecnico: { select: { nome: true } } } },
      ordemServico: {
        select: {
          id: true, numero: true, chamadoNumero: true,
          cliente: { select: { nome: true, nomeFantasia: true } }, unidade: { select: { nome: true } },
          atividades: { where: { status: { not: "CANCELADA" } }, select: { tipoOs: { select: { nome: true, pedirOrcamento: true } } } },
          empresa: { select: SELECT_EMPRESA_EMAIL },
        },
      },
    },
  });
  if (!p) return { enviados: 0 };
  const os = p.ordemServico;
  const todos = await quemFazOrcamento(p.empresaId);
  // Quem desligou "Orçamento a fazer" (Meu perfil › Preferências › E-mails) não recebe. Se TODOS desligaram, a etapa
  // fica marcada como avisada: a rotina não insiste todo dia num aviso que ninguém quer por e-mail.
  const desligados = await desligaramEmail(todos.map((d) => d.id), "ORCAMENTO_A_FAZER");
  const destinos = todos.filter((d) => !desligados.has(d.id));
  if (todos.length && !destinos.length) return { enviados: 0 };
  const numero = os.chamadoNumero ?? os.numero;
  const cliente = nomeExibido(os.cliente);
  const local = os.unidade?.nome ? ` · ${os.unidade.nome}` : "";
  const tipos = [...new Set(os.atividades.map((a) => a.tipoOs).filter((t) => t && pedeOrcamento(t)).map((t) => t!.nome))];
  const origem = textoDaOrigem({ origem: p.origem, tecnico: p.origem === "TECNICO" ? await quemPediuOrcamento(p.empresaId, os.id, p.atividade) : null, tipos });
  const pedido = textoDoPedido(p.atividade?.precisaOrcamentoObs, p.atividade?.medidasOrcamento);
  const corpo = etapa === "NOVA"
    ? `<p>Orçamento a fazer na <strong>${esc(rotuloDaOs(numero))}</strong>: <strong>${esc(cliente)}</strong>${esc(local)}.</p><p>${esc(origem)}</p>${pedido ? `<p>O técnico escreveu: “${esc(pedido)}”</p>` : ""}<p>Prazo: ${esc(textoDoPrazo(p.prazoEm))}.</p>`
    : `<p>O prazo do orçamento da <strong>${esc(rotuloDaOs(numero))}</strong> (<strong>${esc(cliente)}</strong>${esc(local)}) venceu ${esc(textoDoPrazo(p.prazoEm).replace("até ", "em "))}.</p><p>Crie o orçamento pela OS ou dispense com o motivo.</p>`;
  const html = montarEmailHtml({ empresa: empresaDoEmail(os.empresa), corpoHtml: corpo, botaoLabel: "Abrir a OS", botaoUrl: `${baseUrl()}/ordens/${os.id}` });
  const assunto = etapa === "NOVA" ? `Orçamento a fazer: ${rotuloDaOs(numero)} · ${cliente}` : `Prazo vencido: orçamento da ${rotuloDaOs(numero)} · ${cliente}`;
  let enviados = 0;
  for (const d of destinos) {
    const r = await enviarEmailInterno(p.empresaId, d.email, assunto, html).catch(() => ({ ok: false }));
    if (r.ok) enviados++;
  }
  // Nenhum saiu (sem destinatário, e-mail desligado ou falha): a rotina diária tenta de novo enquanto estiver na janela
  if (!enviados) await prisma.osPendenciaOrcamento.updateMany({ where: { id: pendenciaId, ...onde(agora) }, data: grava(null) });
  return { enviados };
}

type EtapaAviso = "NOVA" | "VENCIDA";
/** Quantas OS o e-mail de resumo lista (o resto vai na contagem, e a lista abre pelo botão) */
const MAX_NO_RESUMO = 20;

/** Várias pendências da mesma etapa num e-mail só por pessoa. Mesma marca do aviso individual. Devolve quantas saíram. */
async function avisarPendenciasJuntas(empresaId: string, ids: string[], etapa: EtapaAviso, agora: Date): Promise<number> {
  const campo = etapa === "NOVA" ? "avisoEm" as const : "avisoVencidaEm" as const;
  const minhas: string[] = [];
  for (const id of ids) {
    if ((await prisma.osPendenciaOrcamento.updateMany({ where: { id, empresaId, situacao: "ABERTA", [campo]: null }, data: { [campo]: agora } })).count) minhas.push(id);
  }
  if (!minhas.length) return 0;
  const pendencias = await prisma.osPendenciaOrcamento.findMany({
    where: { id: { in: minhas } }, orderBy: { prazoEm: "asc" },
    select: { prazoEm: true, ordemServico: { select: { id: true, numero: true, chamadoNumero: true, cliente: { select: { nome: true, nomeFantasia: true } }, unidade: { select: { nome: true } }, empresa: { select: SELECT_EMPRESA_EMAIL } } } },
  });
  const todos = await quemFazOrcamento(empresaId);
  const desligados = await desligaramEmail(todos.map((d) => d.id), "ORCAMENTO_A_FAZER");
  const destinos = todos.filter((d) => !desligados.has(d.id));
  if (todos.length && !destinos.length) return 0; // todos desligaram: fica marcada, como no aviso individual
  const linhas = pendencias.slice(0, MAX_NO_RESUMO).map(({ prazoEm, ordemServico: os }) =>
    `<li><a href="${baseUrl()}/ordens/${os.id}">${esc(rotuloDaOs(os.chamadoNumero ?? os.numero))}</a>: ${esc(nomeExibido(os.cliente))}${os.unidade?.nome ? ` · ${esc(os.unidade.nome)}` : ""} (prazo ${esc(textoDoPrazo(prazoEm).replace("até ", ""))})</li>`);
  const faltam = pendencias.length - linhas.length;
  const assunto = etapa === "NOVA" ? `${pendencias.length} orçamentos a fazer` : `${pendencias.length} orçamentos com prazo vencido`;
  const corpo = `<p><strong>${assunto}</strong>:</p><ul>${linhas.join("")}</ul>${faltam > 0 ? `<p>E mais ${faltam}.</p>` : ""}`;
  const html = montarEmailHtml({ empresa: empresaDoEmail(pendencias[0].ordemServico.empresa), corpoHtml: corpo, botaoLabel: "Abrir a lista", botaoUrl: `${baseUrl()}${URL_ORCAMENTOS_A_FAZER}` });
  let enviados = 0;
  for (const d of destinos) if ((await enviarEmailInterno(empresaId, d.email, assunto, html).catch(() => ({ ok: false }))).ok) enviados++;
  if (!enviados) await prisma.osPendenciaOrcamento.updateMany({ where: { id: { in: minhas }, [campo]: agora }, data: { [campo]: null } });
  return enviados ? minhas.length : 0;
}

/**
 * A rotina diária (/api/cron/orcamentos-a-fazer): o aviso da nova que não saiu ao nascer (até DIAS_AVISO_NOVA dias) e o
 * aviso de vencida (até DIAS_AVISO_VENCIDA dias depois do prazo). Só empresas com Orçamentos ligado. Idempotente.
 */
export async function processarAvisosPendencias(agora = new Date()) {
  const abertas = await prisma.osPendenciaOrcamento.findMany({
    where: {
      situacao: "ABERTA", ordemServico: { status: { not: "CANCELADA" } },
      OR: [
        { avisoEm: null, criadoEm: { gte: new Date(agora.getTime() - DIAS_AVISO_NOVA * DIA_MS) } },
        { avisoVencidaEm: null, prazoEm: { lt: agora, gte: new Date(agora.getTime() - DIAS_AVISO_VENCIDA * DIA_MS) } },
      ],
    },
    select: { id: true, empresaId: true, avisoEm: true, avisoVencidaEm: true, prazoEm: true, criadoEm: true },
    orderBy: { prazoEm: "asc" },
  });
  // Rotinas: empresa inativa fica de fora
  const comModulo = new Set(await empresasComModulo(await soAtivas(abertas.map((a) => a.empresaId)), "orcamentos"));
  const r = { novas: 0, vencidas: 0 };
  // Por empresa e etapa: uma pendência, o e-mail dela; mais de uma, um resumo por pessoa (50 prazos vencidos = 1 e-mail)
  const grupos = new Map<string, { empresaId: string; etapa: EtapaAviso; ids: string[] }>();
  const juntar = (empresaId: string, etapa: EtapaAviso, id: string) => {
    const g = grupos.get(`${empresaId}|${etapa}`) ?? { empresaId, etapa, ids: [] };
    g.ids.push(id);
    grupos.set(`${empresaId}|${etapa}`, g);
  };
  for (const a of abertas) {
    if (!comModulo.has(a.empresaId)) continue;
    if (!a.avisoEm && a.criadoEm.getTime() >= agora.getTime() - DIAS_AVISO_NOVA * DIA_MS && a.prazoEm.getTime() >= agora.getTime()) juntar(a.empresaId, "NOVA", a.id);
    if (!a.avisoVencidaEm && a.prazoEm.getTime() < agora.getTime()) juntar(a.empresaId, "VENCIDA", a.id);
  }
  for (const g of enquantoDerTempo([...grupos.values()])) {
    const campo = g.etapa === "NOVA" ? "novas" : "vencidas";
    // A falha de uma empresa não para as outras e fica registrada (aviso ao administrador)
    try {
      if (g.ids.length === 1) { if ((await avisarPendencia(g.ids[0], g.etapa, agora)).enviados) r[campo]++; }
      else r[campo] += (await avisarPendenciasJuntas(g.empresaId, g.ids, g.etapa, agora)) ?? 0;
    } catch (e) {
      console.error("[orcamento-a-fazer]", g.empresaId, (e as Error)?.message);
      await falhaNaRotina(g.empresaId, e);
    }
  }
  return r;
}
