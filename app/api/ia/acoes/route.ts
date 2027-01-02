import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { contextoDaSessao } from "@/lib/ia/contexto-server";
import { assinarProposta, lerProposta, VALIDADE_PROPOSTA_MS, type ConteudoProposta, type TipoAcao } from "@/lib/ia/acoes-token";
import { iaLigada, MODULO_IA, podeUsar, type ContextoIA } from "@/lib/ia/ferramentas";
import { MSG_MODULO_DESLIGADO } from "@/lib/modulos/catalogo";
import { formatarMoeda } from "@/lib/utils";
import type { EdicaoOs } from "@/lib/ia/abrir-os";
import { ehPassoFechar, passoNaFrase, type EdicaoFechar } from "@/lib/ia/fechar-os";
import type { EdicaoOrcar } from "@/lib/ia/orcar";
import type { FeitoIA } from "@/lib/ia/proposta";
import { edicaoOsSchema, executarAbrirOs } from "@/app/api/ia/acoes/abrir-os";
import { POST as criarContaReceber } from "@/app/api/contas-receber/route";
import { POST as renovarContratoRota } from "@/app/api/contratos/[id]/renovacao/route";
import { POST as lembreteRota } from "@/app/api/financeiro/inadimplentes/lembrete/route";
import { POST as faturarMesRota } from "@/app/api/faturar-mes/route";
import { executarCronograma } from "@/lib/pmoc-cronograma-server";
import { executarContas } from "@/app/api/ia/acoes/executar-contas";
import { executarOs } from "@/app/api/ia/acoes/executar-os";
import { executarMudancaDeVisita } from "@/app/api/ia/acoes/mudar-visita";
import { executarComercial } from "@/app/api/ia/acoes/executar-comercial";
import { executarCompra } from "@/app/api/ia/acoes/executar-compra";
import { executarBanco } from "@/app/api/ia/acoes/executar-banco";
import { executarConjunto } from "@/app/api/ia/acoes/cadastro-conjunto";
import type { DadosDoConjunto } from "@/lib/ia/cadastro-conjunto-server";
import { executarCobranca } from "@/app/api/ia/acoes/executar-cobranca";
import { executarAceite } from "@/app/api/ia/acoes/aceitar-chamado";
import { executarEnvioDoOrcamento } from "@/app/api/ia/acoes/enviar-orcamento";
import { executarAvisoDeAtraso } from "@/app/api/ia/acoes/avisar-atraso";
import { executarSeparacao } from "@/app/api/ia/acoes/separar-material";
import { executarFecharOs, fechamentoSchema } from "@/app/api/ia/acoes/fechar-os";
import { edicaoOrcarSchema, produtoConfirmado } from "@/app/api/ia/acoes/orcar";
import { executarLembrete } from "@/app/api/ia/acoes/executar-lembrete";
import { executarVolta, fotoDeAntes, montarVolta, type Volta } from "@/app/api/ia/acoes/desfazer";
import { REQUISITOS_ACAO } from "@/lib/ia/requisitos-acao";
import { AUTONOMIA_DA_ACAO, MSG_NIVEL_SEM_PREPARO } from "@/lib/ia/autonomia";
import { autonomiaDaEmpresa } from "@/lib/ia/autonomia-server";
import { abrirValido } from "@/lib/ia/proposta";
import { canalDoServidor } from "@/lib/acesso/identidade-servidor";
import { regraDaConversa } from "@/lib/whatsapp/comando/na-conversa-server";
import { confirmandoPorLink } from "@/lib/whatsapp/comando/origem-server";
import { MSG as MSG_WHATSAPP } from "@/lib/whatsapp/comando/regras";
import { clienteDaEscolha } from "@/lib/clientes/escolha";
import { aprenderComOCartao, type Escolhido } from "@/lib/ia/memoria-uso";

/**
 * Frivo IA, Fase 5: o CONFIRMAR do cartão do chat (nível 2). É o único ponto em que o chat grava, e só depois do
 * clique da pessoa:
 * 1. Empresa, pessoa e permissões vêm da sessão; o corpo traz só o selo da proposta (lib/ia/acoes-token).
 * 2. O selo tem de ser desta empresa e desta pessoa, dentro do prazo. O módulo Frivo IA e a permissão da ferramenta
 *    que preparou são conferidos de novo (módulo desligado ou permissão tirada depois da proposta: nada grava).
 * 3. Cada proposta grava uma vez só: a reserva em ia_uso, pela referência do selo e com trava no banco, segura o clique
 *    duplo. Depois de gravado, o que falhar (o histórico, a frase) não volta como erro: o Confirmar de novo gravaria outra vez.
 * 4. A gravação passa pela MESMA rota da tela (Nova OS, agenda da atividade, Nova conta a receber), com as regras
 *    e o histórico dela; o que der errado lá volta como erro no cartão, que continua com o Confirmar.
 * 5. O registro do que foi feito fica em ia_uso (origem "chat_acao") e, na OS, uma linha no histórico.
 * 6. Quando há volta exata, a resposta traz o Desfazer (app/api/ia/acoes/desfazer): outro selo, com os passos que voltam
 *    atrás pelas rotas da tela, que passa por todas as conferências acima.
 * 7. Memória da empresa: o que a pessoa deixou diferente do sugerido vira correção; na terceira igual, a resposta traz a
 *    pergunta. Só o Sim dela (app/api/ia/memoria) grava a regra.
 * Fase 6: os tipos de Sua semana (gerar as OS do PMOC, renovar contrato, lembrete de cobrança, faturar o mês) passam
 * pelo mesmo Confirmar; a permissão é a de lib/ia/requisitos-acao e o nível de autonomia da empresa tem de ser 2 ou 3.
 */

/** O pacote do contador e o boleto (que espera o banco) levam mais que uma gravação comum: o limite das rotas deles */
export const maxDuration = 300;

/** O arquivo (data URL) que a pessoa anexou no cartão: foto do cupom, comprovante ou extrato. Só entra no cartão que o pede; a rota da tela confere os bytes */
const corpoSchema = z.object({
  token: z.string().min(10).max(8000),
  comprovante: z.string().regex(/^data:(image\/|application\/pdf|application\/x-ofx)/).max(6_000_000).optional(),
  arquivoNome: z.string().trim().max(200).optional(),
  /** Nova OS: os campos como a pessoa deixou no cartão. A rota da tela confere cada um, como se viessem dela */
  edicao: edicaoOsSchema.optional(),
  /** Fechar a OS: os passos, as quantidades, o vencimento e quem recebe o relatório, como a pessoa deixou no cartão */
  fechamento: fechamentoSchema.optional(),
  /** Novo orçamento: os itens, o preço, o prazo, a garantia e o texto, como a pessoa deixou no cartão */
  orcar: edicaoOrcarSchema.optional(),
  /** A caixa do cartão (avisar o cliente), só quando a pessoa a marcou */
  caixa: z.literal(true).optional(),
}).strict();
const TIPO_ARQUIVO: Partial<Record<TipoAcao, RegExp>> = {
  despesa_os: /^data:image\//, anexar_pagar: /^data:(image\/|application\/pdf)/, anexar_receber: /^data:(image\/|application\/pdf)/, importar_extrato: /^data:application\/x-ofx/,
};

const ROTULO: Record<TipoAcao, string> = {
  criar_os: "Nova OS", agendar_visita: "Agendar visita", criar_cobranca: "Nova cobrança",
  gerar_os_pmoc: "Gerar as OS do PMOC", renovar_contrato: "Renovar contrato", lembrete_cobranca: "Lembrete de cobrança", faturar_mes: "Gerar as faturas do mês",
  despesa_os: "Despesa da OS", novo_orcamento: "Novo orçamento", aprovar_orcamento: "Cliente aprovou", os_do_orcamento: "OS do orçamento", faturar_os: "Faturar OS",
  novo_cliente: "Novo cliente", novo_local: "Novo local", novo_equipamento: "Novo equipamento", novo_conjunto: "Novo cadastro",
  criar_despesa: "Nova despesa", baixar_pagar: "Informar pagamento", baixar_receber: "Informar recebimento", estornar_pagar: "Estornar pagamento", estornar_receber: "Estornar recebimento",
  vencimento_pagar: "Editar vencimento (a pagar)", vencimento_receber: "Editar vencimento (a receber)",
  trocar_tecnico: "Trocar técnico da visita", nova_visita: "Nova visita", cancelar_visita: "Cancelar visita", ajustar_os: "Editar prioridade ou prazo", comentar_os: "Novo comentário na OS",
  transferir: "Transferência entre contas", pedir_compra: "Pedido de compra",
  importar_extrato: "Importar extrato",
  conciliar: "Conciliar",
  lancar_extrato: "Nova despesa do extrato",
  desfazer_conciliacao: "Desfazer conciliação",
  gerar_boleto: "Emitir boleto",
  enviar_boleto: "Enviar boleto por e-mail",
  emitir_nota: "Emitir NFS-e",
  renegociar: "Renegociar",
  trocar_conta_pagar: "Editar conta (a pagar)",
  trocar_conta_receber: "Editar conta (a receber)",
  excluir_pagar: "Excluir conta a pagar",
  excluir_receber: "Excluir conta a receber",
  anexar_pagar: "Anexar comprovante (a pagar)",
  anexar_receber: "Anexar comprovante (a receber)",
  enviar_contador: "Enviar o mês ao contador",
  fechar_os: "Fechamento da OS",
  avisar_atraso: "Avisar o cliente do atraso",
  aceitar_chamado: "Aceitar solicitação",
  separar_material: "Separar material",
  enviar_orcamento: "Enviar o orçamento ao cliente",
};
/** Por onde a pessoa pediu e confirmou: o cartão da tela, a conversa do WhatsApp ou o link que ela mandou (lib/whatsapp/comando) */
const notaHistorico = () => (canalDoServidor() === "whatsapp" ? "Pelo WhatsApp, com confirmação na conversa."
  : confirmandoPorLink() ? "Pelo WhatsApp, com confirmação na tela." : "Pelo chat do Frivo IA, com confirmação na tela.");
const observacao = () => { const n = notaHistorico(); return `Lançada ${n.charAt(0).toLowerCase()}${n.slice(1)}`; };

const pedido = (base: string, caminho: string, metodo: string, dados: unknown) =>
  new NextRequest(new URL(caminho, base), { method: metodo, body: JSON.stringify(dados), headers: { "content-type": "application/json" } });

/** O formulário da tela, com o arquivo do cartão (null: sem arquivo) */
function pedidoComArquivo(base: string, caminho: string, campos: Record<string, string>, dataUrl?: string, nome?: string): NextRequest | null {
  const m = /^data:([^;,]+);base64,([\s\S]+)$/.exec(dataUrl ?? "");
  if (!m) return null;
  const form = new FormData();
  for (const [k, v] of Object.entries(campos)) form.append(k, v);
  form.append("arquivo", new File([Buffer.from(m[2], "base64")], nome || "comprovante", { type: m[1] }));
  return new NextRequest(new URL(caminho, base), { method: "POST", body: form });
}

/** A frase do erro da rota da tela (a geral ou a do primeiro campo) */
async function erroDa(r: Response) {
  const j = await r.json().catch(() => null) as { erro?: unknown; campos?: Record<string, unknown> } | null;
  const campo = j?.campos ? Object.values(j.campos).find((x) => typeof x === "string") : undefined;
  const geral = typeof j?.erro === "string" ? j.erro : undefined;
  return (geral && !geral.startsWith("Dados inválidos") ? geral : (campo as string | undefined) ?? geral) ?? "Não foi possível salvar. Tente de novo.";
}

const EM_ANDAMENTO = "em andamento";
/** " Feito: concluir a OS, faturar.", a partir do andamento guardado na reserva */
function passosJaFeitos(ferramentas: string[]): string {
  const feitos = ferramentas.flatMap((f) => { const [, passo, como] = /^passo:(\w+):(.+)$/.exec(f) ?? []; return como === "feito" && ehPassoFechar(passo) ? [passoNaFrase(passo)] : []; });
  return feitos.length ? ` Feito: ${feitos.join(", ")}.` : "";
}

type Execucao = { ok: true; feito: FeitoIA; registro: string; ids?: string[]; avisado?: boolean } | { ok: false; erro: string; status: number };

/** Fase 6 (Sua semana): os quatro tipos preparados pela consulta, cada um pelo mesmo caminho da tela */
async function executarSemana(c: ConteudoProposta, ctx: ContextoIA, base: string): Promise<Execucao | null> {
  const d = c.dados as Record<string, any>;
  if (c.tipo === "gerar_os_pmoc") {
    // O mesmo "criar" que roda ao salvar o cronograma: só cria o que falta, nunca muda data nem cancela
    const ids = (Array.isArray(d.pmocIds) ? d.pmocIds : []).filter((x: unknown): x is string => typeof x === "string").slice(0, 50);
    const ator = { empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, podeCancelarOs: false };
    let criadas = 0;
    const planos: string[] = [];
    for (const id of ids) {
      const r = await executarCronograma(id, ator, "criar");
      if (!r) continue;
      criadas += r.criadas.length;
      if (r.criadas.length || r.incluidos) planos.push(id);
    }
    if (!planos.length) return { ok: false, erro: "Nada a gerar agora: o cronograma já está em dia.", status: 409 };
    const texto = criadas === 1 ? "1 OS do PMOC gerada." : `${criadas} OS do PMOC geradas.`;
    return { ok: true, feito: { texto, href: planos.length === 1 ? `/pmoc/${planos[0]}` : "/pmoc" }, registro: planos.join(",") };
  }
  if (c.tipo === "renovar_contrato") {
    const id = String(d.contratoId);
    const r = await renovarContratoRota(pedido(base, `/api/contratos/${id}/renovacao`, "POST", { fimNovo: d.fimNovo, fimEsperado: d.fimEsperado, reajuste: null }), {
      params: Promise.resolve({ id }),
    });
    if (!r.ok) return { ok: false, erro: await erroDa(r), status: r.status };
    const fim = String(d.fimNovo).split("-").reverse().join("/");
    return { ok: true, feito: { texto: `Contrato${d.numero ? ` ${d.numero}` : ""} renovado até ${fim}.`, href: `/contratos/${id}` }, registro: id };
  }
  if (c.tipo === "lembrete_cobranca") {
    return executarLembrete(c, ctx, { registrar: (dados) => lembreteRota(pedido(base, "/api/financeiro/inadimplentes/lembrete", "POST", dados)), erroDa, linkValido: abrirValido });
  }
  if (c.tipo === "faturar_mes") {
    const r = await faturarMesRota(pedido(base, "/api/faturar-mes", "POST", { competencia: d.competencia, clientes: d.clientes }));
    if (!r.ok) return { ok: false, erro: await erroDa(r), status: r.status };
    const resumo = await r.json() as { faturas?: unknown[]; fora?: unknown[]; total?: number };
    const n = resumo.faturas?.length ?? 0;
    const fora = resumo.fora?.length ?? 0;
    const texto = `${n === 1 ? "1 fatura gerada" : `${n} faturas geradas`}${typeof resumo.total === "number" ? `, ${formatarMoeda(resumo.total)}` : ""}.${fora ? ` ${fora} ${fora === 1 ? "item ficou" : "itens ficaram"} de fora.` : ""}`;
    return { ok: true, feito: { texto, href: "/financeiro/faturas" }, registro: String(d.competencia) };
  }
  return null;
}

interface DoCartao { caixa?: boolean; comprovante?: string; arquivoNome?: string; edicao?: EdicaoOs; fechamento?: EdicaoFechar; orcar?: EdicaoOrcar; anotar: (marcas: string[]) => Promise<void> }

async function executar(c: ConteudoProposta, ctx: ContextoIA, base: string, { caixa, comprovante, arquivoNome, edicao, fechamento, orcar, anotar }: DoCartao): Promise<Execucao> {
  const semana = await executarSemana(c, ctx, base);
  if (semana) return semana;
  const contas = await executarContas(c, ctx, { pedido: (caminho, dados) => pedido(base, caminho, "POST", dados), erroDa, nota: observacao() });
  if (contas) return contas;
  const os = await executarOs(c, ctx, { pedido: (caminho, metodo, dados) => pedido(base, caminho, metodo, dados), erroDa, nota: notaHistorico() });
  if (os) return os;
  const visita = await executarMudancaDeVisita(c, ctx, !!caixa, { pedido: (caminho, metodo, dados) => pedido(base, caminho, metodo, dados), erroDa, nota: notaHistorico() });
  if (visita) return visita;
  const comercial = await executarComercial(c, ctx, { pedido: (caminho, metodo, dados) => pedido(base, caminho, metodo, dados), erroDa, nota: notaHistorico(), comprovante, orcar });
  if (comercial) return comercial;
  if (c.tipo === "novo_conjunto") return executarConjunto(c.dados as unknown as DadosDoConjunto, ctx, { pedido: (caminho, metodo, dados) => pedido(base, caminho, metodo, dados), erroDa });
  // Grupo 4: banco, boleto, nota e contador. O arquivo do cartão (extrato, comprovante) vai como o formulário da tela
  const compra = await executarCompra(c, ctx, { pedido: (caminho, metodo, dados) => pedido(base, caminho, metodo, dados), erroDa, nota: notaHistorico() });
  if (compra) return compra;
  const ajuda = { pedido: (caminho: string, dados: unknown) => pedido(base, caminho, "POST", dados), comArquivo: (caminho: string, campos: Record<string, string>) => pedidoComArquivo(base, caminho, campos, comprovante, arquivoNome), erroDa };
  const grupo4 = (await executarBanco(c, ctx, ajuda)) ?? (await executarCobranca(c, ctx, ajuda));
  if (grupo4) return grupo4;
  const d = c.dados as Record<string, any>;
  if (c.tipo === "aceitar_chamado") return executarAceite(c, ctx, !!caixa, { pedido: (caminho, metodo, dados) => pedido(base, caminho, metodo, dados), erroDa, nota: notaHistorico() });
  if (c.tipo === "enviar_orcamento") return executarEnvioDoOrcamento(c, ctx, base);
  if (c.tipo === "avisar_atraso") return executarAvisoDeAtraso(c, ctx, notaHistorico());
  if (c.tipo === "separar_material") return executarSeparacao(c, ctx, { pedido: (caminho, metodo, dados) => pedido(base, caminho, metodo, dados), erroDa, nota: notaHistorico() });
  if (c.tipo === "fechar_os") return executarFecharOs(d, fechamento, ctx, { pedido: (caminho, metodo, dados) => pedido(base, caminho, metodo, dados), grupo4: ajuda, erroDa, nota: notaHistorico(), anotar });
  if (c.tipo === "criar_os") return executarAbrirOs(d, edicao, ctx, { pedido: (caminho, metodo, dados) => pedido(base, caminho, metodo, dados), erroDa, nota: notaHistorico() });
  const r = await criarContaReceber(pedido(base, "/api/contas-receber", "POST", { ...d, observacao: observacao() }));
  if (!r.ok) return { ok: false, erro: await erroDa(r), status: r.status };
  const conta = await r.json() as { id: string; numero?: string | null; parcelas?: { id: string }[] };
  const venc = String(d.dataVencimento).split("-").reverse().join("/");
  const vezes = Array.isArray(d.parcelas) ? d.parcelas.length : 0;
  return {
    ok: true,
    feito: {
      texto: `Cobrança${conta.numero ? ` ${conta.numero}` : ""} de ${formatarMoeda(Number(d.valor))} lançada${vezes ? ` em ${vezes} parcelas, a primeira em ${venc}` : `, vencimento ${venc}`}.`,
      href: conta.numero ? `/financeiro/contas-receber?q=${encodeURIComponent(conta.numero)}&periodo=todos` : "/financeiro/contas-receber",
    },
    registro: conta.id,
    ids: conta.parcelas?.length ? conta.parcelas.map((p) => p.id) : [conta.id],
  };
}

/** Memória da empresa: o valor confirmado de cada sugestão do cartão. undefined: aquilo não foi gravado por este cartão */
function escolhasDoCartao(c: ConteudoProposta, { edicao, fechamento, orcar }: { edicao?: EdicaoOs; fechamento?: EdicaoFechar; orcar?: EdicaoOrcar }, feito: FeitoIA): Escolhido {
  const passoFeito = (p: "materiais" | "faturar") => !!feito.passos?.some((x) => x.passo === p && x.situacao === "feito");
  return (s) => {
    if (s.tipo === "cliente") return edicao ? clienteDaEscolha(edicao.clienteId) || undefined : s.valor;
    if (s.tipo === "produto" && c.tipo === "novo_orcamento") return produtoConfirmado(c.dados, orcar, s.dito);
    if (s.tipo === "produto") return passoFeito("materiais") ? s.valor : undefined;
    if (s.tipo === "equipe") {
      if (c.tipo !== "criar_os") return undefined;
      if (!edicao) return s.valor;
      // Outro cliente no cartão, ou mais de uma equipe: não é a correção da equipe deste cliente
      return clienteDaEscolha(edicao.clienteId) !== s.clienteId || (edicao.execucao.equipeIds?.length ?? 0) > 1 ? undefined : edicao.execucao.equipeId;
    }
    if (!passoFeito("faturar") || !fechamento) return undefined;
    return s.tipo === "vencimento" ? fechamento.vencimento : fechamento.cobranca ? fechamento.cobranca.formaPagamento : undefined;
  };
}
/** "OS-205 aberta." → OS-205: o registro em que a regra foi usada, para a tela da memória */
const registroDoTexto = (texto: string, tipo: TipoAcao) => /\b[A-Z]{2,4}-\d[\d-]*/.exec(texto)?.[0] ?? ROTULO[tipo];

/** O selo do Desfazer para a tela (nada quando a ação não tem volta, o perfil não pode ou a lista é grande demais) */
async function oferecerVolta(c: ConteudoProposta, antes: Awaited<ReturnType<typeof fotoDeAntes>>, r: Extract<Execucao, { ok: true }>, ctx: ContextoIA): Promise<FeitoIA["desfazer"]> {
  try {
    const v = await montarVolta(c, antes, { registro: r.registro, ids: r.ids, href: r.feito.href, avisado: r.avisado }, ctx);
    const token = v && assinarProposta({ tipo: c.tipo, dados: {}, empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, volta: v.volta });
    return token && token.length <= 8000 ? { token, texto: v.texto, ate: Date.now() + VALIDADE_PROPOSTA_MS } : undefined;
  } catch (e) {
    console.error(`[frivo-ia] o Desfazer de ${c.tipo} não pôde ser montado:`, e);
    return undefined;
  }
}

export async function POST(req: NextRequest) {
  const ctx = await contextoDaSessao();
  if (!ctx) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (!iaLigada(ctx)) return NextResponse.json({ erro: MSG_MODULO_DESLIGADO(MODULO_IA), modulo: MODULO_IA }, { status: 403 });

  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: "Proposta inválida. Atualize a página e tente de novo." }, { status: 400 });
  const lida = lerProposta(corpo.data.token);
  if (!lida.ok) return NextResponse.json({ erro: lida.erro, ...(lida.vencida && { vencida: true }) }, { status: lida.vencida ? 410 : 400 });
  const c = lida.conteudo;
  if (corpo.data.comprovante && !TIPO_ARQUIVO[c.tipo]?.test(corpo.data.comprovante)) return NextResponse.json({ erro: "Este cartão não aceita esse arquivo." }, { status: 400 });
  if (corpo.data.caixa && (!c.dados.avisar || c.volta)) return NextResponse.json({ erro: "Este cartão não envia aviso ao cliente." }, { status: 400 });
  if (corpo.data.edicao && (c.tipo !== "criar_os" || c.volta)) return NextResponse.json({ erro: "Este cartão não aceita edição." }, { status: 400 });
  if (corpo.data.fechamento && (c.tipo !== "fechar_os" || c.volta)) return NextResponse.json({ erro: "Este cartão não tem passos a escolher." }, { status: 400 });
  if (corpo.data.orcar && (c.tipo !== "novo_orcamento" || c.volta)) return NextResponse.json({ erro: "Este cartão não aceita edição." }, { status: 400 });
  // De outra empresa ou de outra pessoa: o mesmo "não vale" de um selo torto (não diz de quem é)
  if (c.empresaId !== ctx.empresaId || c.usuarioId !== ctx.usuarioId) return NextResponse.json({ erro: "Esta proposta não vale mais. Peça de novo no chat." }, { status: 400 });
  if (!podeUsar(REQUISITOS_ACAO[c.tipo], ctx)) return NextResponse.json({ erro: "Este perfil não permite esta ação." }, { status: 403 });
  // Fase 6: o nível de autonomia da empresa para este tipo (abaixo de 2, nada se confirma por aqui)
  const { niveis } = await autonomiaDaEmpresa(ctx.empresaId);
  if (niveis[AUTONOMIA_DA_ACAO[c.tipo]] < 2) return NextResponse.json({ erro: MSG_NIVEL_SEM_PREPARO }, { status: 403 });

  // Da conversa do WhatsApp só grava o que não mexe com dinheiro nem chega ao cliente, e sem campo editado
  if (canalDoServidor() === "whatsapp" && (corpo.data.edicao || corpo.data.orcar || corpo.data.comprovante || !(await regraDaConversa(c))(corpo.data.fechamento?.passos))) {
    return NextResponse.json({ erro: MSG_WHATSAPP.soNoFrivo }, { status: 403 });
  }

  // Grava uma vez só: a reserva com a referência do selo; entre duas ao mesmo tempo, vale a primeira
  const ref = `ref:${c.ref}`;
  const volta = c.volta as Volta | undefined;
  const acao = `${volta ? "desfazer" : "acao"}:${c.tipo}`;
  // Fechar a OS: um cartão por vez em cada OS (dois cartões da mesma OS lançariam o material e a fatura duas vezes)
  const osDoFechamento = c.tipo === "fechar_os" ? String(c.dados.ordemServicoId) : null;
  const daOs = osDoFechamento ? [`os:${osDoFechamento}`] : [];
  let reservaId: string;
  try {
    // A trava é do selo: o segundo Confirmar espera a reserva do primeiro ficar gravada, e só então procura por ela
    const reserva = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`frivo-ia-confirmar:${ctx.empresaId}:${c.ref}`}))`;
      if (osDoFechamento) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`frivo-ia-fechar-os:${ctx.empresaId}:${osDoFechamento}`}))`;
      const primeira = await tx.iaUso.findFirst({ where: { empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, ferramentas: { has: ref } }, select: { ferramentas: true } });
      const outro = !primeira && osDoFechamento ? await tx.iaUso.findFirst({
        where: { empresaId: ctx.empresaId, ferramentas: { hasEvery: [acao, ...daOs] }, sucesso: false, erro: EM_ANDAMENTO, criadoEm: { gte: new Date(Date.now() - maxDuration * 1000) } }, select: { id: true },
      }) : null;
      if (outro) return { id: null, primeira: null };
      const { id } = await tx.iaUso.create({
        data: {
          empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, modelo: "confirmacao", pergunta: `${volta ? "Desfazer" : "Confirmar"}: ${ROTULO[c.tipo]}`,
          ferramentas: primeira ? [acao, "repetida"] : [acao, ref, ...daOs], sucesso: false, erro: primeira ? "Confirmação repetida" : EM_ANDAMENTO, origem: "chat_acao",
        },
        select: { id: true },
      });
      return { id, primeira };
    }, { maxWait: 10_000, timeout: 15_000 });
    if (!reserva.id) return NextResponse.json({ erro: "Outro fechamento desta OS está em andamento. Aguarde e confira a OS." }, { status: 423 });
    if (reserva.primeira) {
      // A resposta que se perdeu no caminho: o cartão mostra a OS que a primeira confirmação abriu
      const aberta = osDoFechamento ?? (c.tipo === "criar_os" && !volta ? reserva.primeira.ferramentas.find((f) => f.startsWith("registro:"))?.slice("registro:".length) : undefined);
      const passos = osDoFechamento ? passosJaFeitos(reserva.primeira.ferramentas) : "";
      return NextResponse.json({ erro: volta ? "Esta ação já foi desfeita." : `Esta proposta já foi confirmada.${passos}`, jaConfirmada: true, ...(aberta && { href: `/ordens/${aberta}` }) }, { status: 409 });
    }
    reservaId = reserva.id;
  } catch (e) {
    console.error("[frivo-ia] reserva da ação falhou:", e);
    return NextResponse.json({ erro: "Não foi possível registrar a confirmação agora. Tente de novo." }, { status: 503 });
  }

  const inicio = Date.now();
  let marcas: string[] = [];
  let r: Execucao;
  let desfazer: FeitoIA["desfazer"];
  let antes: Awaited<ReturnType<typeof fotoDeAntes>> = {};
  try {
    if (!volta) antes = await fotoDeAntes(c, ctx);
    r = volta
      ? await executarVolta(c.tipo, volta, ctx, { pedido: (caminho, metodo, dados) => pedido(req.url, caminho, metodo, dados), erroDa, nota: notaHistorico() })
      : await executar(c, ctx, req.url, {
        ...corpo.data,
        anotar: async (novas) => { marcas = novas; await prisma.iaUso.update({ where: { id: reservaId }, data: { ferramentas: [acao, ref, ...daOs, ...novas] } }).catch((e) => console.error("[frivo-ia] andamento da ação não foi guardado:", e)); },
      });
  } catch (e) {
    console.error(`[frivo-ia] ação ${c.tipo} falhou:`, e);
    r = { ok: false, erro: "Não foi possível gravar agora. Tente de novo.", status: 500 };
  }
  // O Desfazer vem depois e à parte: se ele não puder ser montado, o que foi gravado continua gravado e só não há botão
  if (r.ok && !volta) desfazer = await oferecerVolta(c, antes, r, ctx);
  // O registro do que foi feito. Se falhou, a referência sai da reserva e o Confirmar pode tentar de novo.
  await prisma.iaUso.update({
    where: { id: reservaId },
    data: r.ok
      ? { pergunta: `${volta ? "Desfeito" : "Feito"} pelo chat: ${r.feito.texto}`.slice(0, 300), ferramentas: [acao, ref, `registro:${r.registro}`, ...daOs, ...marcas], sucesso: true, erro: null, duracaoMs: Date.now() - inicio }
      : { ferramentas: [acao], erro: r.erro.slice(0, 300), duracaoMs: Date.now() - inicio },
  }).catch((e) => console.error("[frivo-ia] registro da ação falhou:", e));
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status >= 400 && r.status < 600 ? r.status : 400 });
  // Também à parte: a memória não muda o que foi gravado
  const pergunta = volta ? null : await aprenderComOCartao(ctx, c, escolhasDoCartao(c, corpo.data, r.feito), { rotulo: registroDoTexto(r.feito.texto, c.tipo), href: r.feito.href });
  return NextResponse.json({ feito: { ...r.feito, ...(desfazer && { desfazer }), ...(pergunta && { pergunta }) } });
}
