/**
 * Frivo IA, tarefas pelo chat (grupo 4): boleto, nota, acordo, o que muda numa conta (conta bancária, exclusão, cópia e
 * anexo) e o envio do mês ao contador. Aqui nada grava nem sai: a proposta vai selada para o cartão, e só o Confirmar
 * chama a rota da tela (executar-cobranca).
 *
 * - Boleto, nota e e-mail nunca saem sem a confirmação: o cartão diz o valor, o vencimento e para quem vai.
 * - O que a tela recusa (cadastro incompleto, pendência da nota, conta conciliada) volta como motivo, sem cartão.
 * - Valor é o gravado na conta; juros e desconto do acordo, só os que a pessoa disse. A divisão é a do financeiro.
 */
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { formatarCpfCnpj, formatarMoeda } from "@/lib/utils";
import { diaBR, lista, podeCtx, t, textoCurto, type ContextoIA, type Ferramenta } from "@/lib/ia/base";
import { nivelBloqueia, selar, type ResultadoAcao as Proposta } from "@/lib/ia/ferramentas-acoes";
import { acharContas, carregarContas, citados, listaDeContas, rotuloConta, type ContaAchada, type Lado, type Pendencia } from "@/lib/ia/achar-conta-server";
import {
  acharBanco, busca, BUSCA, DATA, dia, dividir, nomeDoBanco, objeto, PREPARA, registros, ROTULO_FORMA, semPermissao, separar, UM_LADO, valorZ,
} from "@/lib/ia/ferramentas-contas";
import { entradaLembrete, prepararLembrete } from "@/lib/ia/lembrete-server";
import { bancoDeEmissao } from "@/lib/bancos";
import { MSG_SEM_CLIENTE } from "@/lib/financeiro/sem-cliente";
import { motivoSemBoleto } from "@/lib/financeiro/boleto-motivo";
import { avisoBoletoSemNota } from "@/lib/faturamento/boleto-sem-nota";
import { faturaDaOsSemNota } from "@/lib/faturamento/boleto-sem-nota-server";
import { faltasDoPagador, textoFaltasDoPagador } from "@/lib/financeiro/boleto-situacao";
import { emailConfigAtiva, getEmailsCobranca, montarDestinatarios } from "@/lib/email";
import { ErroEmissao, previaEmissao } from "@/lib/nfse/emissao-server";
import { motivoEncargosInvalidos, motivoNaoRenegociar, motivoPlanoRenegociacao, totalRenegociacao } from "@/lib/financeiro/renegociacao";
import { baixasConciliadas } from "@/lib/financeiro/conciliacao-guarda";
import { dividirEmParcelas, MAX_PARCELAS, somarMeses } from "@/lib/financeiro/parcelas";
import { motivoLotePagar, motivoLoteReceber } from "@/lib/financeiro/acoes-lote";
import { camposParaClonar } from "@/lib/financeiro/clonar-lancamento-server";
import { contraparteDaDespesa } from "@/lib/financeiro/lancamento";
import { listarContadores } from "@/lib/contador/acessos-server";
import { conferenciaDoMes } from "@/lib/contador/fechamento-server";
import { avisosDoFechamento } from "@/lib/contador/fechamento";
import { conferirMes, MSG_SEM_EMAIL, MSG_SEM_PERMISSAO } from "@/lib/contador/pacote";
import { rotuloMes } from "@/lib/financeiro/relacao-contas";
import { permissoesExcedentes, PRESETS } from "@/lib/permissoes";
import { nomeExibido } from "@/lib/clientes/nome-exibido";

type ResultadoAcao = Proposta | Pendencia;
const cent = (n: number) => Math.round(n * 100);
/** "novembro de 2026" (no meio da frase, sem maiúscula) */
export const mesPorExtenso = (mes: string) => rotuloMes(mes).toLowerCase();
const hojeDe = (ctx: ContextoIA) => chaveDiaBR(ctx.agora ?? new Date());
const umaConta = { conta: textoCurto(30).optional(), quem: textoCurto(120).optional(), valor: valorZ.optional() };
const UMA_CONTA = {
  conta: { type: "string", description: "Número da conta a receber (CR-7), se a pessoa disse" },
  quem: { type: "string", description: "Cliente, como a pessoa disse" },
  valor: { type: "number", description: "Só se a pessoa disse" },
};

/** Uma conta a receber só: pelo número ou pelo nome */
async function acharUma(i: { conta?: string; quem?: string; valor?: number }, ctx: ContextoIA): Promise<{ c: ContaAchada } | Pendencia> {
  const a = await acharContas({ lado: "receber", quem: i.quem, valor: i.valor, ...(i.conta && { contas: [i.conta] }) }, ctx, "aberta");
  return "contas" in a ? { c: a.contas[0] } : a;
}
/** "manda pro hospital" com o número de uma conta de outro cliente: o cartão avisa de quem é a conta */
const avisoDeOutro = (c: ContaAchada, quem?: string) =>
  (quem && !citados(quem, [c], (x) => x.nomes).length ? [`A ${c.numero} é de ${t(c.quem, 60)}, e não de "${t(quem, 60)}".`] : []);

/* ───────── Boleto ───────── */

const entradaBoleto = z.object({ ...umaConta, reenviar: z.boolean().optional(), enviar: z.boolean().optional(), vencimento: dia.optional() }).strict();

/** Para onde vai o boleto por e-mail e, quando não vai, por quê (as regras do envio da tela). Conta sem cliente: null */
async function destinoDoBoleto(contaId: string, ctx: ContextoIA) {
  const conta = await prisma.contaReceber.findFirstOrThrow({
    where: { id: contaId, empresaId: ctx.empresaId }, select: { boletoId: true, boletoStatus: true, boletoVencimento: true, clienteCnpj: true, status: true, contaBancariaId: true, cliente: true },
  });
  const cliente = conta.cliente;
  if (!cliente) return null;
  const [ligado, cfg, emails] = await Promise.all([
    emailConfigAtiva(ctx.empresaId),
    prisma.emailConfig.findUnique({ where: { empresaId: ctx.empresaId }, select: { notifBoletoEmitido: true } }),
    getEmailsCobranca(cliente),
  ]);
  const dest = montarDestinatarios(emails, cliente);
  const motivo = !ligado ? "O e-mail da empresa não está configurado: Configurações › E-mail."
    : !cliente.emailReceberBoletos ? "O cliente não recebe boletos por e-mail (cadastro do cliente)."
      : !dest ? "O cliente está sem e-mail de cobrança no cadastro." : null;
  return { conta, cliente, motivo, para: motivo ? null : [dest!.para, ...dest!.cc].join(", "), automatico: !motivo && !!cfg?.notifBoletoEmitido };
}

export async function prepararBoleto(i: z.infer<typeof entradaBoleto>, ctx: ContextoIA): Promise<ResultadoAcao> {
  const a = await acharUma(i, ctx);
  if (!("c" in a)) return a;
  const { c } = a;
  const citada = [listaDeContas("Conta citada", [c])];
  const destino = await destinoDoBoleto(c.id, ctx);
  if (!destino) return { erro: `${c.numero}: ${MSG_SEM_CLIENTE}`, listas: citada };
  const { conta, cliente: cli, motivo, para, automatico } = destino;
  const avisos = avisoDeOutro(c, i.quem);

  if (c.boletoEmitido) {
    if (!i.reenviar && !i.enviar) return { erro: `A ${c.numero} já tem boleto emitido.`, listas: citada };
    if (motivo) return { erro: motivo, listas: citada };
    return selar(ctx, "enviar_boleto", { contaId: c.id, numero: c.numero, para }, "Enviar boleto por e-mail", [
      `Conta: ${c.numero}, ${t(c.quem, 80)}`, `Valor: ${formatarMoeda(c.saldo)}`,
      `Vencimento do boleto: ${diaBR(conta.boletoVencimento) ?? diaBR(c.vencimento)}`, `Para: ${para}`,
    ], [...(i.reenviar ? [] : ["O boleto já estava emitido: só o e-mail sai."]), ...avisos], registros([c]));
  }
  if (i.reenviar) return { erro: `A ${c.numero} não tem boleto emitido.`, listas: citada };

  // A conta da fatura da OS não espera a nota: sai com o aviso, e o Confirmar libera a cobrança antes de emitir
  const semNota = conta.status === "PREVISTO" ? await faturaDaOsSemNota(ctx.empresaId, { contaId: c.id }) : null;
  const semBoleto = motivoSemBoleto(semNota ? { ...conta, status: "A_RECEBER" } : conta);
  if (semBoleto) return { erro: `${c.numero}: ${semBoleto}`, listas: citada };
  const faltas = faltasDoPagador({ nome: nomeExibido(cli), cpfCnpj: conta.clienteCnpj ?? cli.cpfCnpj ?? "", cep: cli.cep, endereco: cli.endereco, cidade: cli.cidade, uf: cli.estado });
  if (faltas.length) return { erro: textoFaltasDoPagador(faltas), listas: citada };
  const banco = await bancoDeEmissao(ctx.empresaId, conta.contaBancariaId);
  const bloqueio = await banco.bloqueioDeEmissao(ctx.empresaId);
  if (bloqueio) return { erro: bloqueio, listas: citada };
  const vencimento = i.vencimento ?? c.vencimento;
  if (!vencimento) return { faltando: `o vencimento do boleto da ${c.numero}` };
  if (vencimento < hojeDe(ctx)) return { faltando: `o novo vencimento do boleto: a ${c.numero} venceu em ${diaBR(c.vencimento)}` };
  const vai = !!para && (automatico || !!i.enviar);
  if (i.enviar && motivo) avisos.push(`O e-mail não sai. ${motivo}`);
  if (semNota) avisos.unshift(avisoBoletoSemNota({ valor: c.saldo, retido: semNota.retido, comNota: semNota.comNota }));
  return selar(ctx, "gerar_boleto", { contaId: c.id, numero: c.numero, saldo: c.saldo, ...(semNota && { semNota: semNota.medicaoId }), vencimento, enviar: vai, automatico, para }, vai ? "Emitir boleto e enviar" : "Emitir boleto", [
    `Conta: ${c.numero}, ${t(c.quem, 80)}`,
    `Valor: ${formatarMoeda(c.saldo)}`,
    `Vencimento: ${diaBR(vencimento)}`,
    `Banco: ${banco.nome}`,
    `E-mail: ${vai ? para : "não sai agora"}`,
  ], avisos, registros([c]));
}

/* ───────── NFS-e ───────── */

const entradaNota = z.object(umaConta).strict();

export async function prepararNota(i: z.infer<typeof entradaNota>, ctx: ContextoIA): Promise<ResultadoAcao> {
  const a = await acharUma(i, ctx);
  if (!("c" in a)) return a;
  const { c } = a;
  const da = await prisma.contaReceber.findFirstOrThrow({ where: { id: c.id, empresaId: ctx.empresaId }, select: { medicaoId: true, lancamento: { select: { medicaoId: true } } } });
  const medicaoId = da.medicaoId ?? da.lancamento?.medicaoId;
  if (!medicaoId) return { erro: `A ${c.numero} não tem fatura. A nota é emitida pela fatura da OS ou do contrato.`, listas: [listaDeContas("Conta citada", [c])] };
  let p: Awaited<ReturnType<typeof previaEmissao>>;
  try { p = await previaEmissao(ctx.empresaId, medicaoId); } catch (e) { if (e instanceof ErroEmissao) return { erro: e.message }; throw e; }
  const tela = `/financeiro/faturas/${medicaoId}?nfse=emitir`;
  const naTela = [lista("Onde corrigir", tela, 1, [{ rotulo: p.medicao.rotulo, detalhe: c.numero, href: tela }], 1)];
  if (p.pendencias.length) {
    return { erro: `A nota da ${c.numero} não pode sair ainda: ${p.pendencias.slice(0, 3).map((x) => x.texto).join(" ")}${p.pendencias.length > 3 ? ` E mais ${p.pendencias.length - 3}.` : ""}`, listas: naTela };
  }
  if (!p.grupos.length) return { erro: p.jaEmNota ? `Os serviços da ${c.numero} já estão em nota.` : `A fatura da ${c.numero} não tem serviço a emitir.`, listas: naTela };
  const total = p.grupos.reduce((s, g) => s + cent(g.valorServicos) - cent(g.valorDesconto), 0) / 100;
  const avisos = avisoDeOutro(c, i.quem);
  if (p.ambiente === "HOMOLOGACAO") avisos.push("Ambiente de teste: a nota não tem valor fiscal.");
  if (p.produtos.quantidade) avisos.push(`Produtos ficam fora da NFS-e: ${formatarMoeda(p.produtos.valor)}.`);
  if (p.itensSemServico.length) avisos.push(`${p.itensSemServico.length === 1 ? "1 item fica" : `${p.itensSemServico.length} itens ficam`} de fora: sem serviço do catálogo.`);
  return selar(ctx, "emitir_nota", { contaId: c.id, numero: c.numero, medicaoId, total, emails: p.tomador.emails }, p.grupos.length === 1 ? "Emitir NFS-e" : `Emitir ${p.grupos.length} NFS-e`, [
    `Cliente: ${t(p.tomador.nome, 80)}, ${formatarCpfCnpj(p.tomador.cpfCnpj)}`,
    `${p.medicao.rotulo}, conta ${c.numero}`,
    ...p.grupos.slice(0, 4).map((g) => `Serviço: ${t(g.rotulo, 100)}, ${formatarMoeda((cent(g.valorServicos) - cent(g.valorDesconto)) / 100)}, ISS ${String(g.aliquota ?? 0).replace(".", ",")}%${g.retido ? " retido" : ""}`),
    ...(p.grupos.length > 4 ? [`E mais ${p.grupos.length - 4} notas`] : []),
    `Total: ${formatarMoeda(total)}`,
    `Ambiente: ${p.ambienteLabel}`,
  ], avisos.slice(0, 4), registros([c]).concat({ rotulo: p.medicao.rotulo, href: `/financeiro/faturas/${medicaoId}` }));
}

/* ───────── Renegociar ───────── */

const entradaAcordo = z.object({
  quem: textoCurto(120).optional(), contas: z.array(textoCurto(30)).min(1).max(50).optional(), todas: z.boolean().optional(),
  vezes: z.number().int().min(1).max(MAX_PARCELAS).optional(), primeiro: dia.optional(), juros: valorZ.optional(), desconto: valorZ.optional(),
}).strict();

async function prepararAcordo(i: z.infer<typeof entradaAcordo>, ctx: ContextoIA): Promise<ResultadoAcao> {
  const hoje = hojeDe(ctx);
  let contas: ContaAchada[];
  if (i.contas) {
    const a = await acharContas({ lado: "receber", contas: i.contas }, ctx, "aberta");
    if (!("contas" in a)) return a;
    contas = a.contas;
  } else {
    if (!i.quem) return { faltando: "o cliente do acordo" };
    contas = citados(i.quem, await carregarContas(ctx, "receber", "aberta"), (c) => c.nomes);
    if (!contas.length) return { erro: `Nenhuma conta a receber em aberto com "${t(i.quem, 60)}".` };
    if (!i.todas) {
      const atrasadas = contas.filter((c) => c.vencimento && c.vencimento < hoje);
      if (!atrasadas.length) return { erro: `${t(contas[0].quem, 80)} não tem conta vencida.`, listas: [listaDeContas("Contas a receber em aberto", contas)] };
      contas = atrasadas;
    }
  }
  const semCliente = contas.find((c) => !c.quem);
  if (semCliente) return { erro: `${semCliente.numero}: ${MSG_SEM_CLIENTE}`, listas: [listaDeContas("Contas citadas", contas)] };
  const quem = [...new Set(contas.map((c) => c.quem))];
  if (quem.length > 1) return { escolher: "cliente", opcoes: quem.slice(0, 6), listas: [listaDeContas("Contas citadas", contas)] };
  const s = separar(contas, (c) => motivoNaoRenegociar(c.regra as Parameters<typeof motivoNaoRenegociar>[0]));
  if (!("entram" in s)) return s;
  // Da mais antiga para a mais nova
  const vao = s.entram.sort((a, b) => (a.vencimento ?? "9").localeCompare(b.vencimento ?? "9")).slice(0, 50);
  if (!i.vezes) return { faltando: "em quantas vezes fica o acordo" };
  if (!i.primeiro) return { faltando: "o vencimento da primeira parcela" };
  if (i.primeiro < hoje) return { erro: "O primeiro vencimento do acordo já passou." };
  const conciliadas = await baixasConciliadas(prisma, ctx.empresaId, { recebimentos: vao.flatMap((c) => c.baixas.map((b) => b.id)) });
  const presa = vao.find((c) => c.baixas.some((b) => conciliadas.has(b.id)));
  if (presa) return { erro: `O recebimento da ${presa.numero} está conciliado com o extrato. Desfaça a conciliação antes.`, listas: [listaDeContas("Contas citadas", vao)] };
  const enc = { juros: i.juros ?? 0, desconto: i.desconto ?? 0 };
  const { saldo, total } = totalRenegociacao(vao.map((c) => c.saldo), enc);
  const parcelas = dividirEmParcelas(total, i.vezes, i.primeiro);
  const motivo = motivoEncargosInvalidos(saldo, enc) ?? motivoPlanoRenegociacao(total, parcelas);
  if (motivo) return { erro: motivo };
  const n = parcelas.length;
  return selar(ctx, "renegociar", { corpo: { contaIds: vao.map((c) => c.id), parcelas, ...enc }, total }, "Renegociar", [
    `Cliente: ${t(quem[0], 80)}`,
    ...dividir(vao, (c) => `${c.numero}: ${formatarMoeda(c.saldo)}, venceu em ${diaBR(c.vencimento)}`.replace("venceu em", (c.vencimento ?? "9") < hoje ? "venceu em" : "vence em")),
    ...(enc.juros ? [`Juros: ${formatarMoeda(enc.juros)}`] : []), ...(enc.desconto ? [`Desconto: ${formatarMoeda(enc.desconto)}`] : []),
    `Total do acordo: ${formatarMoeda(total)}`,
    n === 1 ? `Vencimento: ${diaBR(parcelas[0].vencimento)}` : `Parcelas: ${n}, ${n <= 4 ? parcelas.map((p) => `${formatarMoeda(p.valor)} em ${diaBR(p.vencimento)}`).join("; ") : `de ${formatarMoeda(parcelas[n - 1].valor)}, de ${diaBR(parcelas[0].vencimento)} a ${diaBR(parcelas[n - 1].vencimento)}`}`,
    "As contas de hoje ficam como renegociadas, e uma conta nova é criada",
  ], s.avisos, registros(vao));
}

/* ───────── O que muda numa conta: conta bancária, exclusão, cópia e anexo ───────── */

const ACOES = ["trocar_banco", "excluir", "copiar", "anexar"] as const;
const entradaMudanca = z.object({
  ...busca, acao: z.enum(ACOES), contaBancaria: textoCurto(120).optional(), motivo: z.string().trim().max(500).optional(),
  mes: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
}).strict();
type EntradaMudanca = z.infer<typeof entradaMudanca>;
const motivoLote = (lado: Lado, acao: "conta" | "cancelar", c: ContaAchada, banco?: string) =>
  (lado === "pagar" ? motivoLotePagar(acao, c.regra, undefined, banco) : motivoLoteReceber(acao, c.regra, undefined, banco));

async function trocarBanco(i: EntradaMudanca, ctx: ContextoIA): Promise<ResultadoAcao> {
  if (!i.contaBancaria) return { faltando: "a conta bancária nova" };
  const b = await acharBanco(i.contaBancaria, ctx);
  if (!("banco" in b)) return b;
  const a = await acharContas(i, ctx, "aberta");
  if (!("contas" in a)) return a;
  const s = separar(a.contas, (c) => motivoLote(i.lado, "conta", c, b.banco.id));
  if (!("entram" in s)) return s;
  const nomes = new Map(await Promise.all([...new Set(s.entram.map((c) => c.contaBancariaId).filter((x): x is string => !!x))].map(async (id) => [id, await nomeDoBanco(id, ctx)] as const)));
  const antes = (c: ContaAchada) => (c.contaBancariaId ? nomes.get(c.contaBancariaId) : null) ?? "sem conta";
  return selar(ctx, i.lado === "pagar" ? "trocar_conta_pagar" : "trocar_conta_receber", { lote: { acao: "conta", ids: s.entram.map((c) => c.id), contaBancariaId: b.banco.id }, para: b.banco.nome },
    `Alterar conta${s.entram.length > 1 ? ` de ${s.entram.length} lançamentos` : ""}`, [
      ...dividir(s.entram, (c) => `${c.numero}, ${t(c.quem || c.descricao, 60)}, ${formatarMoeda(c.saldo)}: ${b.banco.nome} (antes: ${antes(c)})`),
      `Conta de ${i.lado === "pagar" ? "pagamento" : "recebimento"}: ${b.banco.nome}`,
    ], s.avisos, registros(s.entram));
}

async function excluir(i: EntradaMudanca, ctx: ContextoIA): Promise<ResultadoAcao> {
  const a = await acharContas(i, ctx, "aberta");
  if (!("contas" in a)) return a;
  const s = separar(a.contas, (c) => motivoLote(i.lado, "cancelar", c));
  if (!("entram" in s)) return s;
  const motivo = (i.motivo ?? "").trim();
  if (motivo.length < 3) return { faltando: `o motivo da exclusão ${s.entram.length === 1 ? `da ${s.entram[0].numero}` : `das ${s.entram.length} contas`}` };
  const total = s.entram.reduce((x, c) => x + cent(c.saldo), 0) / 100;
  return selar(ctx, i.lado === "pagar" ? "excluir_pagar" : "excluir_receber", { lote: { acao: "cancelar", ids: s.entram.map((c) => c.id), motivo } },
    s.entram.length === 1 ? "Excluir conta" : `Excluir ${s.entram.length} contas`, [
      ...dividir(s.entram, (c) => rotuloConta(c)),
      ...(s.entram.length > 1 ? [`Total: ${formatarMoeda(total)}`] : []),
      `Motivo: ${t(motivo, 160)}`,
      "Saem do que falta pagar e ficam como canceladas, com o motivo".replace("falta pagar", i.lado === "pagar" ? "falta pagar" : "falta receber"),
    ], s.avisos, registros(s.entram));
}

async function copiar(i: EntradaMudanca, ctx: ContextoIA): Promise<ResultadoAcao> {
  if (i.lado !== "pagar") return { erro: "Pelo chat, só a conta a pagar é copiada. A cobrança nova é lançada com o cliente, o valor e o vencimento." };
  const todas = (await carregarContas(ctx, "pagar", "todas")).filter((c) => c.status !== "CANCELADO");
  let achadas: ContaAchada[];
  if (i.contas || !i.quem) {
    const a = await acharContas(i, ctx, "aberta");
    if (!("contas" in a)) return a;
    if (a.contas.length > 1) return { erro: "Uma conta por vez na cópia." };
    achadas = a.contas;
  } else {
    achadas = citados(i.quem, todas, (c) => c.nomes);
    if (!achadas.length) achadas = citados(i.quem, todas, (c) => [c.descricao]);
    if (i.valor) achadas = achadas.filter((c) => cent(c.total) === cent(i.valor!));
    if (!achadas.length) return { erro: `Nenhuma conta a pagar com "${t(i.quem, 60)}".` };
    const quem = [...new Set(achadas.map((c) => c.quem))];
    if (quem.length > 1) return { escolher: "fornecedor", opcoes: quem.slice(0, 6), listas: [listaDeContas("Contas a pagar citadas", achadas)] };
  }
  // Do mesmo fornecedor, vale a mais nova antes do mês pedido (a do mês pedido já é a cópia)
  const ordem = achadas.filter((c) => c.vencimento).sort((a, b) => b.vencimento!.localeCompare(a.vencimento!));
  const c = (i.mes ? ordem.find((x) => x.vencimento!.slice(0, 7) < i.mes!) : null) ?? ordem[0];
  if (!c) return { erro: "A conta está sem vencimento: lance a despesa com a data." };
  const o = await camposParaClonar(ctx.empresaId, "pagar", c.id);
  if (!o) return { erro: "Conta não encontrada. Atualize a página." };
  const meses = i.mes ? (Number(i.mes.slice(0, 4)) - Number(c.vencimento!.slice(0, 4))) * 12 + Number(i.mes.slice(5)) - Number(c.vencimento!.slice(5, 7)) : 1;
  if (meses === 0) return { erro: `A ${c.numero} já vence em ${mesPorExtenso(i.mes!)}.`, listas: [listaDeContas("Conta citada", [c])] };
  const vencimento = somarMeses(c.vencimento!, meses);
  const igual = achadas.find((x) => x.id !== c.id && x.vencimento?.slice(0, 7) === vencimento.slice(0, 7) && cent(x.total) === cent(c.total));
  const [categoria, banco] = await Promise.all([
    o.categoriaId ? prisma.categoriaFinanceira.findFirst({ where: { id: o.categoriaId, empresaId: ctx.empresaId }, select: { nome: true } }) : null,
    o.contaBancariaId ? nomeDoBanco(o.contaBancariaId, ctx) : null,
  ]);
  const { fornecedorId, tecnicoId } = contraparteDaDespesa(o.contraparteId);
  const corpo = {
    ...(fornecedorId && { fornecedorId }), ...(tecnicoId && { tecnicoId }), descricao: o.descricao, valorTotal: c.total, dataVencimento: vencimento,
    dataCompetencia: o.competencia ? somarMeses(o.competencia, meses) : vencimento,
    ...(o.rateio?.length ? { rateio: o.rateio } : { ...(o.categoriaId && { categoriaId: o.categoriaId }), ...(o.centroCustoId && { centroCustoId: o.centroCustoId }) }),
    ...(o.contaBancariaId && { contaBancariaId: o.contaBancariaId }), ...(o.forma && { formaPagamento: o.forma }),
  };
  return selar(ctx, "criar_despesa", { conta: corpo }, "Nova despesa, copiada", [
    `Copiada de: ${rotuloConta(c, c.total)}`,
    `Fornecedor: ${c.quem || "não informado"}`,
    `Descrição: ${t(o.descricao, 160)}`,
    `Valor: ${formatarMoeda(c.total)}`,
    `Vencimento: ${diaBR(vencimento)}`,
    `Categoria: ${o.rateio?.length ? "a mesma divisão" : categoria?.nome ?? "não informada"}`,
    `Conta de pagamento: ${banco ?? "não informada"}`,
    `Forma: ${o.forma ? ROTULO_FORMA[o.forma] : "a definir"}`,
  ], igual ? [`Já existe uma despesa igual: ${rotuloConta(igual, igual.total)}.`] : [], registros([c]));
}

async function anexar(i: EntradaMudanca, ctx: ContextoIA): Promise<ResultadoAcao> {
  // O comprovante costuma ser da conta já paga; sem ela, o da que está em aberto
  let a = await acharContas(i, ctx, "aberta");
  if ("erro" in a && !i.contas) a = await acharContas(i, ctx, "baixada");
  if (!("contas" in a)) return a;
  if (a.contas.length > 1) return { erro: "Um anexo por vez: informe uma conta só." };
  const c = a.contas[0];
  const r = selar(ctx, i.lado === "pagar" ? "anexar_pagar" : "anexar_receber", { contaId: c.id, numero: c.numero }, "Anexar comprovante", [
    `Conta: ${c.numero}, ${t(c.quem || c.descricao, 80)}`, `Valor: ${formatarMoeda(c.total)}`, `Vencimento: ${diaBR(c.vencimento) ?? "sem data"}`, "Arquivo: PDF ou imagem",
  ], [], registros([c]));
  return "proposta" in r ? { proposta: { ...r.proposta, comprovante: "obrigatorio", arquivo: "documento" } } : r;
}

const TIPO_MUDANCA = { trocar_banco: "trocar_conta", excluir: "excluir", anexar: "anexar" } as const;
const mudar = { trocar_banco: trocarBanco, excluir, copiar, anexar };

/* ───────── O mês para o contador ───────── */

const entradaContador = z.object({ mes: z.string() }).strict();

async function prepararContador(i: z.infer<typeof entradaContador>, ctx: ContextoIA): Promise<ResultadoAcao> {
  // As mesmas portas do Fechamento do mês: Configurações e tudo o que o contador vê
  if (!podeCtx(ctx, "configuracoes", "gerenciar") || permissoesExcedentes(ctx.permissoes, PRESETS.CONTADOR, ctx.role).length) return { erro: MSG_SEM_PERMISSAO };
  const erro = conferirMes(i.mes, hojeDe(ctx));
  if (erro) return { erro };
  const contadores = await listarContadores(ctx.empresaId);
  if (!contadores.length) return { erro: "Nenhum contador com acesso. O convite fica em Configurações › Contador." };
  if (!(await emailConfigAtiva(ctx.empresaId))) return { erro: MSG_SEM_EMAIL };
  const avisos = avisosDoFechamento(await conferenciaDoMes(ctx.empresaId, i.mes, ctx.agora), i.mes).map((x) => x.texto);
  return selar(ctx, "enviar_contador", { mes: i.mes }, "Enviar o mês ao contador", [
    `Mês: ${mesPorExtenso(i.mes)}`,
    ...contadores.slice(0, 5).map((c) => `Para: ${c.nome}, ${c.email}`),
    ...(contadores.length > 5 ? [`E mais ${contadores.length - 5} contadores`] : []),
    "Vai: notas, contas a pagar e a receber, extratos, comprovantes e DRE",
  ], avisos.length > 4 ? [...avisos.slice(0, 3), `Mais ${avisos.length - 3} pontos a conferir no Fechamento do mês.`] : avisos,
  [{ rotulo: "Fechamento do mês", href: `/financeiro/fechamento?mes=${i.mes}` }]);
}

export const FERRAMENTAS_COBRANCA: Ferramenta[] = [
  {
    nome: "preparar_boleto",
    descricao: `Prepara a emissão do boleto de uma conta a receber (enviar=true quando pediu para mandar ao cliente) ou o reenvio do que já existe (reenviar=true). ${PREPARA}`,
    entrada: entradaBoleto,
    schema: objeto({ ...UMA_CONTA, enviar: { type: "boolean" }, reenviar: { type: "boolean" }, vencimento: DATA("Só se a pessoa disse") }, []),
    exige: [["financeiro", "contasReceber"]],
    mostraValores: true,
    executar: async (i, ctx) => (await nivelBloqueia(ctx, "gerar_boleto")) ?? prepararBoleto(i, ctx),
  },
  {
    nome: "preparar_nota",
    descricao: `Prepara a emissão da NFS-e de uma conta a receber já faturada. ${PREPARA}`,
    entrada: entradaNota,
    schema: objeto(UMA_CONTA, []),
    exige: [["financeiro", "fiscal"]],
    mostraValores: true,
    executar: async (i, ctx) => (await nivelBloqueia(ctx, "emitir_nota")) ?? prepararNota(i, ctx),
  },
  {
    nome: "preparar_acordo",
    descricao: `Prepara o acordo do cliente que deve: as contas vencidas viram uma conta nova, parcelada. ${PREPARA}`,
    entrada: entradaAcordo,
    schema: objeto({
      quem: UMA_CONTA.quem, contas: BUSCA.contas, todas: { type: "boolean", description: "true: também as que não venceram" },
      vezes: { type: "integer" }, primeiro: DATA("Primeiro vencimento"),
      juros: { type: "number", description: "Em reais, só se a pessoa disse" }, desconto: { type: "number", description: "Em reais, só se a pessoa disse" },
    }, []),
    exige: [["financeiro", "perdas"]],
    mostraValores: true,
    executar: async (i, ctx) => (await nivelBloqueia(ctx, "renegociar")) ?? prepararAcordo(i, ctx),
  },
  {
    nome: "preparar_lembrete",
    descricao: `Prepara a cobrança de quem está com conta vencida, por WhatsApp ou e-mail, de um cliente, de alguns ou de todos os atrasados. Conta nova a cobrar é preparar_cobranca. ${PREPARA}`,
    entrada: entradaLembrete,
    schema: objeto({
      quem: { type: "array", items: { type: "string" }, description: "Clientes, como a pessoa disse" },
      todos: { type: "boolean", description: "true: todos os atrasados" },
      menos: { type: "array", items: { type: "string" }, description: "Quem a pessoa tirou" },
      contas: BUSCA.contas,
      canal: { type: "string", enum: ["whatsapp", "email"], description: "Só se a pessoa disse" },
      atrasoMinimo: { type: "integer", description: "Só se a pessoa disse. 'Mais de 30 dias' = 30; 'pelo menos 30' = 29" },
    }, []),
    exige: [["financeiro", "contasReceber"]],
    mostraValores: true,
    executar: async (i, ctx) => (await nivelBloqueia(ctx, "lembrete_cobranca")) ?? prepararLembrete(i, ctx),
  },
  {
    nome: "preparar_mudanca_conta",
    descricao: `Muda contas que já existem: trocar_banco (de qual conta bancária sai), excluir (lançada em dobro ou por engano), copiar para outro mês, anexar comprovante. ${PREPARA}`,
    entrada: entradaMudanca,
    schema: objeto({
      acao: { type: "string", enum: [...ACOES] }, ...BUSCA, valor: UMA_CONTA.valor,
      contaBancaria: { type: "string", description: "Em trocar_banco: a conta nova" }, motivo: { type: "string", description: "Em excluir: o que a pessoa disse" },
      mes: { type: "string", description: "Em copiar: o mês novo, AAAA-MM" },
    }, ["acao", "lado"]),
    exige: [], exigeUma: UM_LADO, mostraValores: true,
    executar: async (i: EntradaMudanca, ctx) => {
      const tipo = i.acao === "copiar" ? "criar_despesa" as const : `${TIPO_MUDANCA[i.acao]}_${i.lado}` as const;
      return semPermissao(ctx, i.lado) ?? (await nivelBloqueia(ctx, tipo)) ?? mudar[i.acao](i, ctx);
    },
  },
  {
    nome: "preparar_contador",
    descricao: `Prepara o envio do pacote do mês (notas, contas, extratos) por e-mail ao contador. ${PREPARA}`,
    entrada: entradaContador,
    schema: objeto({ mes: { type: "string", description: "AAAA-MM" } }, ["mes"]),
    exige: [["financeiro", "visualizar"]],
    mostraValores: true,
    executar: async (i, ctx) => (await nivelBloqueia(ctx, "enviar_contador")) ?? prepararContador(i, ctx),
  },
];
