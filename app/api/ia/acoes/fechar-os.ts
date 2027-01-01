/**
 * Frivo IA, "Fechar a OS falando": o Confirmar do cartão com todos os passos. Cada passo chama a rota da tela dele, na
 * ordem do cartão, com a permissão e as travas dela.
 *
 *  - O selo diz o que pode sair; a tela manda só as escolhas (passos, quantidades, vencimento, contatos).
 *  - O passo que falha não derruba os outros: param só os que dependem dele, e o cartão diz o que saiu e o que faltou.
 *  - A referência do cartão só é liberada quando nada foi gravado. Com um passo gravado, ou sem resposta de um passo, o
 *    Confirmar de novo não repete nada: o próximo cartão já nasce com o que foi feito.
 *  - O andamento fica em ia_uso passo a passo: se o servidor parar no meio, sabe-se até onde foi.
 */
import { z } from "zod";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { round2 } from "@/lib/arredondar";
import { chaveDiaBR } from "@/lib/fuso";
import { formatarQtd } from "@/lib/estoque/regras";
import { verificarConclusaoOs } from "@/lib/execucao/dados";
import { marcarItensAoConcluirUltima } from "@/lib/execucao/itens-ao-concluir";
import { faturamentoDaOs } from "@/lib/faturamento/faturar-server";
import { classificacaoParaGravar, classificacaoSchema, type ClassificacaoDaFatura } from "@/lib/faturamento/classificacao-server";
import { ErroMesFechado, exigirMesAberto } from "@/lib/financeiro/mes-fechado-server";
import { MAX_PARCELAS, saldoDaConta } from "@/lib/financeiro/parcelas";
import { cobrancasDaMedicao } from "@/lib/financeiro/parcelas-server";
import { ErroRefEmpresa } from "@/lib/ref-empresa";
import { lerProposta, type ConteudoProposta, type TipoAcao } from "@/lib/ia/acoes-token";
import { podeCtx, type ContextoIA } from "@/lib/ia/base";
import { MAX_CONTATOS_FECHAR, MAX_MATERIAIS_FECHAR, passoNaFrase, PASSOS_FECHAR, QUANTIDADE_MAX, resumoDosPassos, TITULO_PASSO, valorNaOs, type EdicaoFechar, type PassoFechar, type ResultadoPasso } from "@/lib/ia/fechar-os";
import { NOTA_SO_EM_TESTE, SEM_PERMISSAO, type DadosFechamento } from "@/lib/ia/fechar-os-server";
import { nivelBloqueia, type ResultadoAcao } from "@/lib/ia/ferramentas-acoes";
import { prepararBoleto, prepararNota } from "@/lib/ia/ferramentas-cobranca";
import { REQUISITOS_ACAO } from "@/lib/ia/requisitos-acao";
import { notaNoHistorico } from "@/lib/ia/nota-historico-server";
import type { FeitoIA } from "@/lib/ia/proposta";
import { respostaPortaoConferencia } from "@/lib/materiais/conferencia-server";
import { sincronizarStatusOs } from "@/lib/os/sincronizar-status";
import { formatarMoeda } from "@/lib/utils";
import { quemVe } from "@/lib/ia/achar-orcamento-server";
import { lancadosNoApp } from "@/lib/os/material-lancado-app";
import type { AjudaGrupo4 } from "@/app/api/ia/acoes/executar-banco";
import { executarCobranca } from "@/app/api/ia/acoes/executar-cobranca";
import { executarComercial } from "@/app/api/ia/acoes/executar-comercial";
import { POST as aprovarConferencia } from "@/app/api/materiais/conferencia/route";
import { PUT as salvarAtividade } from "@/app/api/ordens/[id]/atividades/[atividadeId]/route";
import { POST as enviarRelatorio } from "@/app/api/ordens/[id]/atividades/[atividadeId]/envio-relatorio/route";
import { POST as informarConsumo } from "@/app/api/ordens/[id]/consumo/route";
import { POST as incluirItem } from "@/app/api/ordens/[id]/orcamento/route";

const tresCasas = (v: number) => Math.abs(v * 1000 - Math.round(v * 1000)) < 1e-6;
export const fechamentoSchema: z.ZodType<EdicaoFechar, z.ZodTypeDef, unknown> = z.object({
  passos: z.array(z.enum(PASSOS_FECHAR)).min(1).max(PASSOS_FECHAR.length),
  materiais: z.array(z.object({ chave: z.string().min(1).max(60), quantidade: z.number().positive().max(QUANTIDADE_MAX).refine(tresCasas) }).strict()).max(MAX_MATERIAIS_FECHAR),
  vencimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  // O cartão aberto antes destes campos não manda: à vista, com os padrões da empresa
  parcelas: z.number().int().min(1).max(MAX_PARCELAS).default(1),
  cobranca: classificacaoSchema.nullable().default(null),
  contatoIds: z.array(z.string().min(1).max(100)).max(MAX_CONTATOS_FECHAR),
}).strict();

export type ExecucaoFechar = { ok: true; feito: FeitoIA; registro: string } | { ok: false; erro: string; status: number };
interface Ajuda {
  pedido: (caminho: string, metodo: string, dados: unknown) => NextRequest;
  grupo4: AjudaGrupo4;
  erroDa: (r: Response) => Promise<string>;
  nota: string;
  /** Guarda o andamento na reserva do cartão */
  anotar: (marcas: string[]) => Promise<void>;
}

/** O passo não saiu. `gravou`: uma parte dele ficou gravada */
class NaoSaiu extends Error { constructor(message: string, public gravou = false) { super(message); } }
const SEM_RESPOSTA = "Sem confirmação deste passo. Confira na tela antes de repetir.";
const MUDOU = "A OS mudou depois que o cartão foi preparado. Peça de novo no chat.";
const MATERIAL_MUDOU = "O material da OS mudou depois do cartão. Confira na tela da OS.";
const cent = (n: number) => Math.round(n * 100);
const TIPO_DO_PASSO: Partial<Record<PassoFechar, TipoAcao>> = { faturar: "faturar_os", boleto: "gerar_boleto", nota: "emitir_nota" };

/** O passo que o perfil ou o nível da empresa não deixa mais fazer (o cartão pode ter sido feito antes da mudança) */
async function passoBloqueado(d: DadosFechamento, passos: PassoFechar[], ctx: ContextoIA): Promise<string | null> {
  const ordens = (...l: ("editar" | "concluir" | "enviarRelatorio" | "conferirMateriais")[]) => l.some((x) => podeCtx(ctx, "ordens", x));
  for (const p of passos) {
    const tipo = TIPO_DO_PASSO[p];
    const pode = p === "materiais" ? ordens(...(d.materiais.some((m) => !m.osMaterialId) ? ["editar" as const] : ["editar" as const, "concluir" as const]))
      : p === "concluir" ? ordens("editar", "concluir") : p === "relatorio" ? ordens("enviarRelatorio")
        : REQUISITOS_ACAO[tipo!].exige.every(([m, x]) => podeCtx(ctx, m, x)) && (p !== "faturar" || !d.aprovaConferencia || ordens("conferirMateriais"));
    if (!pode) return `${TITULO_PASSO[p]}: ${SEM_PERMISSAO}`;
    const b = tipo ? await nivelBloqueia(ctx, tipo) : null;
    if (b && "erro" in b) return `${TITULO_PASSO[p]}: ${b.erro}`;
  }
  return null;
}

/** As escolhas da pessoa contra o selo: só passo que o cartão ofereceu, com os que ele precisa e nada em branco */
function erroDaEscolha(d: DadosFechamento, e: EdicaoFechar, hoje: string): string | null {
  const passos = new Set(e.passos);
  if (passos.size !== e.passos.length) return "Passo repetido. Peça de novo no chat.";
  for (const p of e.passos) {
    const precisa = d.passos[p];
    if (!precisa) return `${TITULO_PASSO[p]}: este passo não pode sair por este cartão.`;
    const semEle = precisa.find((x) => !passos.has(x));
    if (semEle) return `${TITULO_PASSO[p]} precisa de "${TITULO_PASSO[semEle]}". Marque os dois ou nenhum.`;
  }
  const chaves = e.materiais.map((m) => m.chave);
  const esperadas = passos.has("materiais") ? d.materiais.map((m) => m.chave) : [];
  if (chaves.length !== esperadas.length || new Set(chaves).size !== chaves.length || chaves.some((c) => !esperadas.includes(c))) return "Os materiais não são os do cartão. Peça de novo no chat.";
  if (passos.has("faturar")) {
    if (!e.vencimento || new Date(`${e.vencimento}T12:00:00Z`).toISOString().slice(0, 10) !== e.vencimento) return "Informe o vencimento.";
    if (e.vencimento < hoje) return "O vencimento já passou.";
  }
  if (passos.has("relatorio") && (!e.contatoIds.length || e.contatoIds.some((c) => !d.contatos.includes(c)))) return "Marque quem recebe o relatório.";
  return null;
}

export async function executarFecharOs(dados: Record<string, unknown>, e: EdicaoFechar | undefined, ctx: ContextoIA, a: Ajuda): Promise<ExecucaoFechar> {
  const d = dados as unknown as DadosFechamento;
  const { empresaId } = ctx;
  const recusa = (erro: string, status = 409): ExecucaoFechar => ({ ok: false, erro, status });
  if (!e) return recusa("Escolha os passos no cartão.", 400);
  const hoje = chaveDiaBR(ctx.agora ?? new Date());
  let invalida: string | null;
  try { invalida = erroDaEscolha(d, e, hoje); } catch { invalida = "Data inválida. Confira o dia, o mês e o ano."; }
  if (invalida) return recusa(invalida, 400);
  // A permissão e o nível de cada passo, conferidos antes de o primeiro gravar
  const bloqueado = await passoBloqueado(d, e.passos, ctx);
  if (bloqueado) return recusa(bloqueado, 403);
  // Os dados da conta também: recusa daqui não deixa a OS concluída pela metade
  if (e.cobranca) {
    if (!e.passos.includes("faturar")) return recusa("Marque o passo Faturar para informar a cobrança.", 400);
    if (!podeCtx(ctx, "financeiro", "contasReceber")) return recusa(`${TITULO_PASSO.faturar}: ${SEM_PERMISSAO}`, 403);
    try {
      await classificacaoParaGravar(empresaId, d.ordemServicoId, e.cobranca as ClassificacaoDaFatura);
      await exigirMesAberto(prisma, empresaId, [e.cobranca.dataCompetencia]);
    } catch (x) {
      if (x instanceof ErroRefEmpresa || x instanceof ErroMesFechado) return recusa(x.message, 400);
      throw x;
    }
  }
  const osId = d.ordemServicoId, hrefOs = `/ordens/${osId}`;
  const lerOs = () => prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { status: true, statusManual: true, atividades: { select: { id: true, status: true } } } });
  const antes = await lerOs();
  if (!antes) return recusa("OS não encontrada. Atualize a página.", 404);
  const abertas = antes.atividades.filter((v) => v.status !== "CONCLUIDA" && v.status !== "CANCELADA").map((v) => v.id);
  // Uma visita nova, a OS cancelada ou concluída por outra pessoa: o cartão não descreve mais a OS
  if (antes.status === "CANCELADA" || (e.passos.includes("concluir") && (antes.status === "CONCLUIDA" || antes.statusManual || abertas.some((v) => !d.visitas.includes(v))))) return recusa(MUDOU);

  const comOs = { params: Promise.resolve({ id: osId }) };
  const daVisita = (atividadeId: string) => ({ params: Promise.resolve({ id: osId, atividadeId }) });
  const quantidadeDe = new Map(e.materiais.map((m) => [m.chave, m.quantidade]));
  let medicaoId = d.medicaoId;

  const materiais = async (): Promise<string> => {
    const novos = d.materiais.filter((m) => !m.osMaterialId), jaNaOs = d.materiais.filter((m) => m.osMaterialId);
    // Outro cartão ou a tela já lançou: repetir somaria de novo
    const atuais = await prisma.osMaterial.findMany({ where: { ordemServicoId: osId, id: { in: jaNaOs.map((m) => m.osMaterialId!) } }, select: { id: true, estadoSeparacao: true, quantidadeConsumida: true } });
    const igual = (m: DadosFechamento["materiais"][number]) => atuais.some((x) => x.id === m.osMaterialId && x.estadoSeparacao !== "CONSUMIDO" && x.estadoSeparacao !== "DEVOLVIDO" && Number(x.quantidadeConsumida) === m.consumido);
    if (!jaNaOs.every(igual) || (novos.length && await prisma.osItemOrcamento.count({ where: { ordemServicoId: osId, produtoId: { in: novos.map((m) => m.produtoId!) } } }))) throw new NaoSaiu(MATERIAL_MUDOU);
    // O técnico lançou no app depois do cartão: já baixou do estoque
    if ((await lancadosNoApp(empresaId, osId, d.materiais.flatMap((m) => m.produtoId ?? []))).size) throw new NaoSaiu(MATERIAL_MUDOU);
    const consumo = jaNaOs.map((m) => ({ id: m.osMaterialId!, quantidade: quantidadeDe.get(m.chave)! }));
    const incluidos: string[] = [];
    const parou = (erro: string) => new NaoSaiu(incluidos.length ? `Entrou na OS: ${incluidos.join(", ")}. ${erro}` : erro, incluidos.length > 0);
    for (const m of novos) {
      const quantidade = quantidadeDe.get(m.chave)!;
      const r = await incluirItem(a.pedido(`/api/ordens/${osId}/orcamento`, "POST", { tipo: "PRODUTO", produtoId: m.produtoId, descricao: m.nome, quantidade, valorUnitario: m.preco }), comOs);
      if (!r.ok) throw parou(`${m.nome}: ${await a.erroDa(r)}`);
      const item = await r.json() as { id: string };
      incluidos.push(m.nome);
      // O produto que controla estoque nasce com o material a informar (o kit, com um para cada peça). A linha cobra com 2
      // casas; o consumo do produto é a quantidade usada, como a pessoa confirmou
      const nascidos = await prisma.osMaterial.findMany({ where: { ordemServicoId: osId, osItemId: item.id }, select: { id: true, produtoId: true, quantidade: true } });
      consumo.push(...nascidos.map((x) => ({ id: x.id, quantidade: x.produtoId === m.produtoId ? quantidade : Number(x.quantidade) })));
    }
    if (consumo.length) {
      const r = await informarConsumo(a.pedido(`/api/ordens/${osId}/consumo`, "POST", { materiais: consumo }), comOs);
      if (!r.ok) throw parou(`O consumo não foi informado: ${await a.erroDa(r)}`);
    }
    return `${d.materiais.map((m) => `${m.nome}: ${formatarQtd(quantidadeDe.get(m.chave)!)} ${m.unidade}`).join("; ")}.`;
  };

  const concluir = async (): Promise<string> => {
    let gravou = false;
    for (const id of abertas) {
      const r = await salvarAtividade(a.pedido(`/api/ordens/${osId}/atividades/${id}`, "PUT", { status: "CONCLUIDA" }), daVisita(id));
      if (!r.ok) throw new NaoSaiu(await a.erroDa(r), gravou);
      gravou = true;
    }
    if (!abertas.length) await sincronizarStatusOs(osId, empresaId, ctx.usuarioId);
    if ((await lerOs())?.status === "CONCLUIDA") {
      // A regra do app: a última visita concluída marca os itens como executados. Sem isso, não há o que faturar
      await marcarItensAoConcluirUltima(empresaId, osId, ctx.usuarioId, ctx.agora ?? new Date());
      return `${d.numero} concluída.${d.relatorioAutomatico ? " O relatório segue pelo envio automático." : ""}`;
    }
    const v = await verificarConclusaoOs(empresaId, osId);
    throw new NaoSaiu(`${gravou ? "A visita foi concluída, e a OS segue aberta. " : ""}${v.mensagem ?? "Confira a situação na tela da OS."}`, gravou);
  };

  /** O valor da fatura com as quantidades que a pessoa confirmou */
  const valorNoCartao = () => round2(d.valorBase + (e.passos.includes("materiais") ? d.materiais.filter((m) => !m.osMaterialId) : []).reduce((s, m) => s + valorNaOs(quantidadeDe.get(m.chave)!, m.preco), 0));

  const faturar = async (): Promise<{ texto: string; href: string }> => {
    const esperado = valorNoCartao();
    const { saldo } = await faturamentoDaOs(osId);
    if (cent(saldo) !== cent(esperado)) throw new NaoSaiu(`A OS vale ${formatarMoeda(saldo)} e o cartão mostrava ${formatarMoeda(esperado)}. Fature pela tela da OS.`);
    if (d.aprovaConferencia && await respostaPortaoConferencia(empresaId, quemVe(ctx), osId)) {
      const r = await aprovarConferencia(a.pedido("/api/materiais/conferencia", "POST", { osIds: [osId] }));
      if (!r.ok) throw new NaoSaiu(`A conferência dos materiais não foi aprovada: ${await a.erroDa(r)}`);
    }
    const c = { tipo: "faturar_os", dados: { ordemServicoId: osId, saldo, corpo: { parcelamento: { quantidade: e.parcelas, primeiroVencimento: e.vencimento }, ...(e.cobranca && { classificacao: e.cobranca }) } } } as unknown as ConteudoProposta;
    const r = await executarComercial(c, ctx, { pedido: a.pedido, erroDa: a.erroDa, nota: a.nota });
    if (!r?.ok) throw new NaoSaiu(r?.erro ?? "A fatura não saiu.");
    medicaoId = r.registro;
    return { texto: r.feito.texto.replace(" A nota e o boleto não saíram.", ""), href: r.feito.href! };
  };

  /** O boleto e a nota passam pelo preparo e pela gravação do pedido avulso, com todas as conferências deles */
  const cobranca = async (r: ResultadoAcao) => {
    if (!("proposta" in r)) throw new NaoSaiu("erro" in r ? r.erro : "faltando" in r ? `Falta ${r.faltando}.` : "Confira na tela da fatura.");
    const lida = lerProposta(r.proposta.token, (ctx.agora ?? new Date()).getTime());
    if (!lida.ok) throw new NaoSaiu(lida.erro);
    const x = await executarCobranca(lida.conteudo, ctx, a.grupo4);
    if (!x?.ok) throw new NaoSaiu(x?.erro ?? "Confira na tela da fatura.");
    return { texto: [x.feito.texto, ...r.proposta.avisos.filter((v) => v.startsWith("O e-mail não sai"))].join(" "), href: x.feito.href };
  };
  const contasDaFatura = () => prisma.contaReceber.findMany({
    where: { empresaId, ...cobrancasDaMedicao(medicaoId!), excluidaEm: null, status: { notIn: ["CANCELADO", "PARCELADO"] } }, orderBy: { dataVencimento: "asc" },
    select: { numero: true, boletoId: true, valor: true, valorRecebido: true, status: true },
  });

  const boleto = async () => {
    // As contas e os valores que o cartão mostrou
    const contas = await contasDaFatura();
    const alvos = d.medicaoId ? contas.filter((c) => !c.boletoId && d.contas.some((x) => x.numero === c.numero && cent(x.saldo) === cent(saldoDaConta(c)))) : contas.filter((c) => !c.boletoId);
    if (!alvos.length || (d.medicaoId && alvos.length !== d.contas.length)) throw new NaoSaiu("A conta da fatura mudou depois do cartão. Confira na tela.");
    // A fatura saiu agora, neste cartão: os boletos somam o valor dela sem o imposto retido, como o aviso mostrou
    const soma = round2(alvos.reduce((s, c) => s + saldoDaConta(c), 0)), mostrado = round2(valorNoCartao() - d.retido);
    if (!d.medicaoId && cent(soma) !== cent(mostrado)) throw new NaoSaiu(`O valor mudou: ${formatarMoeda(soma)}, e não ${formatarMoeda(mostrado)}. Emita pela fatura.`);
    const feitos: { texto: string; href?: string }[] = [];
    for (const c of alvos) {
      try { feitos.push(await cobranca(await prepararBoleto({ conta: c.numero, enviar: d.enviarBoleto, ...(d.vencimentoBoleto && { vencimento: d.vencimentoBoleto }) }, ctx))); }
      catch (x) { if (x instanceof NaoSaiu && feitos.length) throw new NaoSaiu(`${feitos.map((f) => f.texto).join(" ")} ${c.numero}: ${x.message}`, true); throw x; }
    }
    return { texto: feitos.map((f) => f.texto).join(" "), href: feitos[0].href };
  };

  const nota = async () => {
    const fiscal = await prisma.empresaFiscal.findUnique({ where: { empresaId }, select: { ambiente: true } });
    if (NOTA_SO_EM_TESTE && fiscal?.ambiente === "PRODUCAO") throw new NaoSaiu("A empresa emite nota em produção. Emita pela tela da fatura.");
    const [conta] = await contasDaFatura();
    if (!conta) throw new NaoSaiu("A fatura não tem conta a receber. Emita pela tela da fatura.");
    return cobranca(await prepararNota({ conta: conta.numero }, ctx));
  };

  const relatorio = async (): Promise<string> => {
    // O relatório é o da visita: o das que este cartão concluiu ou, com a OS já concluída, o da última
    const visitas = e.passos.includes("concluir") && abertas.length ? abertas
      : (await prisma.atividadeOs.findMany({ where: { ordemServicoId: osId, empresaId, status: "CONCLUIDA" }, orderBy: [{ concluidaEm: "desc" }, { criadoEm: "desc" }], take: 1, select: { id: true } })).map((v) => v.id);
    if (!visitas.length) throw new NaoSaiu("A OS não tem visita concluída.");
    const foi: string[] = [], naoFoi: string[] = [];
    for (const id of visitas) {
      const r = await enviarRelatorio(a.pedido(`/api/ordens/${osId}/atividades/${id}/envio-relatorio`, "POST", { canal: "EMAIL", contatoIds: e.contatoIds }), daVisita(id));
      if (!r.ok) { naoFoi.push(await a.erroDa(r)); continue; }
      for (const x of (await r.json() as { envios: { destino: string; situacao: string; erro?: string | null }[] }).envios) {
        if (x.situacao === "ENVIADO") foi.push(x.destino); else naoFoi.push(`${x.destino}: ${x.erro ?? "o e-mail não saiu"}`);
      }
    }
    const para = [...new Set(foi)].join(", ");
    if (naoFoi.length || !foi.length) throw new NaoSaiu(`${foi.length ? `Enviado para ${para}. ` : ""}Não saiu: ${[...new Set(naoFoi)].join("; ") || "sem resposta do e-mail"}.`.replace(/\.\.$/, "."), foi.length > 0);
    return `Relatório enviado para ${para}.`;
  };

  const FAZER: Record<PassoFechar, () => Promise<string | { texto: string; href?: string }>> = { materiais, concluir, faturar, boleto, nota, relatorio };
  const resultados: ResultadoPasso[] = [], marcas: string[] = [];
  const parados = new Set<PassoFechar>();
  let gravou = false;
  for (const passo of PASSOS_FECHAR.filter((p) => e.passos.includes(p))) {
    // O material que entraria na fatura e não entrou: ela sairia com outro valor
    const semEle = d.passos[passo]!.find((x) => parados.has(x)) ?? (passo === "faturar" && parados.has("materiais") && d.materiais.some((m) => !m.osMaterialId) ? "materiais" as const : undefined);
    if (semEle) { parados.add(passo); resultados.push({ passo, situacao: "faltou", texto: `Não saiu: depende de "${TITULO_PASSO[semEle]}".`, href: hrefOs }); continue; }
    try {
      const r = await FAZER[passo]();
      gravou = true;
      marcas.push(`passo:${passo}:feito`);
      resultados.push({ passo, situacao: "feito", ...(typeof r === "string" ? { texto: r, href: hrefOs } : { texto: r.texto, ...(r.href && { href: r.href }) }) });
    } catch (x) {
      parados.add(passo);
      const href = medicaoId && (passo === "boleto" || passo === "nota") ? `/financeiro/faturas/${medicaoId}` : hrefOs;
      if (x instanceof NaoSaiu) gravou ||= x.gravou;
      else { gravou = true; console.error(`[frivo-ia] fechamento da OS: o passo ${passo} ficou sem resposta:`, x); }
      marcas.push(`passo:${passo}:${x instanceof NaoSaiu ? "faltou" : "sem-resposta"}`);
      resultados.push({ passo, situacao: "faltou", texto: x instanceof NaoSaiu ? x.message : SEM_RESPOSTA, href });
    }
    await a.anotar(marcas);
  }
  if (!gravou) return recusa(`Nada foi gravado. ${TITULO_PASSO[resultados[0].passo]}: ${resultados[0].texto}`, 422);
  const feitos = resultados.filter((r) => r.situacao === "feito").map((r) => passoNaFrase(r.passo));
  const faltou = resultados.filter((r) => r.situacao === "faltou").map((r) => passoNaFrase(r.passo));
  await notaNoHistorico(osId, ctx, `Fechamento. ${feitos.length ? `Feito: ${feitos.join(", ")}. ` : ""}${faltou.length ? `Não saiu: ${faltou.join(", ")}. ` : ""}${a.nota}`);
  return { ok: true, registro: osId, feito: { texto: resumoDosPassos(d.numero, resultados), href: hrefOs, passos: resultados } };
}
