/**
 * Emissão do boleto do Inter com o pedido anotado (docs/financeiro/boleto-inter-correcao.md, pontos 1, 2 e 5). Só roda
 * com a chave da empresa ligada (integracoes_inter.boleto_confirmar); desligada, vale a emissão de sempre
 * (lib/financeiro/boleto-server).
 *
 *  1. `reservar`: numa transação curta, tranca a conta, confere as regras e ANOTA o pedido (dados, hora, posse). A
 *     conexão é solta antes de falar com o banco;
 *  2. `pedir`: chama o banco. Veio o código: grava o boleto na hora e só depois busca os códigos. Não veio: a falha diz
 *     se o boleto pode existir (A confirmar), se tenta de novo hoje ou se foi recusado;
 *  3. `procurar`: pedido em dúvida nunca vira outro pedido sem a busca pelo nosso número. Uma cobrança, adota; mais de
 *     uma, só avisa (nunca cancela); nenhuma, a regra pura decide (lib/financeiro/boleto-pedido).
 * A posse (boleto_pedido_ate) é o que impede duas rotinas, ou a rotina e o clique, de andarem com o mesmo pedido.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { AdaptadorBanco, DadosEmissao } from "@/lib/bancos/tipos";
import { pedirCobrancaInter, procurarCobrancasInter } from "@/lib/bancos/inter-pedido";
import { consultarBoletoInter } from "@/lib/inter-api";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { enviarBoleto, type ResultadoEmail } from "@/lib/email";
import { emailDesligado } from "@/lib/faturamento/rotina-contratos";
import type { Encargos } from "@/lib/financeiro/boleto-encargos";
import { motivoSemBoleto } from "@/lib/financeiro/boleto-motivo";
import {
  CHAMADAS_POR_EMISSAO, CHAMADAS_POR_MINUTO, depoisDaBuscaVazia, doPedido, emDuvida, EMISSOES_POR_VEZ, FalhaDoBanco, mesmoPedido, PEDIDOS_DA_ROTINA, POSSE_MS,
  passadaDaRotina, pedidoConfirmadoNoAmbiente, PRAZO_AVISO_MS, proximaProcura, proximaTentativa, quando, TEXTO_PEDIDO, textoContaFechada, textoDois, textoRespostaDoBanco, textoValorDiferente,
  type CobrancaAchada, type Quem, type SituacaoPedido,
} from "@/lib/financeiro/boleto-pedido";
import {
  BoletoEmEspera, BoletoRecusado, dadosDoBoletoEmitido, emitirBoletoDaConta, ErroBoleto, SELECAO_EMITIDA, SEM_PROCURA, type ChavesInter, type OpcoesBoleto,
} from "@/lib/financeiro/boleto-server";
import { codigosDaConsulta, conferenciaDaSituacao, faltasDoPagador, textoFaltasDoPagador } from "@/lib/financeiro/boleto-situacao";
import { codigosAposEmissao, problemasDaCobrancaInter, textoProblemasDaCobranca } from "@/lib/financeiro/inter-cobranca";
import { registrarEventoCR } from "@/lib/financeiro/conta-receber-server";
import { mensagemBoletoDaConta, saldoDaConta } from "@/lib/financeiro/parcelas";
import { MSG_SEM_CLIENTE } from "@/lib/financeiro/sem-cliente";
import { serieDaConta } from "@/lib/financeiro/serie";
import { chaveDiaBR, chaveDiaCivil, chaveHojeBR } from "@/lib/fuso";
import { formatarData } from "@/lib/utils";

type Db = Prisma.TransactionClient | typeof prisma;
/** Muitas emissões juntas: cada uma espera a vez da conexão, que agora fica presa só por instantes */
const TX = { timeout: 20_000, maxWait: 45_000 };
const DIA_MS = 86_400_000;
const incluir = {
  cliente: true, recorrencia: { select: { ocorrencias: true } }, contrato: { select: { dataInicio: true, dataFim: true, periodicidade: true, intervaloMeses: true } },
} as const;
type Conta = Prisma.ContaReceberGetPayload<{ include: typeof incluir }>;

/** O que fica anotado do pedido (boleto_pedido_dados) */
interface Anotado {
  /** O que foi ao banco: a repetição manda exatamente isto */
  envio: DadosEmissao;
  /** As escolhas de quem pediu, para a rotina seguir no lugar da pessoa */
  opcoes: OpcoesBoleto;
  /** O primeiro pedido que ficou em dúvida: a busca começa daqui, mesmo depois de outro pedido */
  desde?: string;
  /** Falhas passageiras de hoje */
  falhas?: { desde: string; vezes: number };
}
interface Contexto { empresaId: string; contaId: string; o: OpcoesBoleto; banco: AdaptadorBanco; encargos: Encargos; chaves: ChavesInter }
type Emitida = { conta: Prisma.ContaReceberGetPayload<{ select: typeof SELECAO_EMITIDA }>; email: ResultadoEmail };

const SEM_PEDIDO = {
  boletoPedidoSituacao: null, boletoPedidoEm: null, boletoPedidoAte: null, boletoPedidoProxima: null, boletoPedidoDados: Prisma.DbNull, boletoPedidoAviso: null,
};
const comoJson = (a: Anotado) => JSON.parse(JSON.stringify(a)) as Prisma.InputJsonValue;
const anotadoDe = (c: { boletoPedidoDados: Prisma.JsonValue }) => (c.boletoPedidoDados as unknown as Anotado | null);
/** O jsonb não guarda a ordem dos campos */
const igual = (a: unknown, b: unknown): boolean => {
  const arrumar = (v: any): any => (v && typeof v === "object" ? Object.fromEntries(Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => [k, arrumar(v[k])])) : v);
  return JSON.stringify(arrumar(a)) === JSON.stringify(arrumar(b));
};
const guardarOpcoes = ({ daRotina: _r, insistir: _i, soProcurar: _s, ...o }: OpcoesBoleto): OpcoesBoleto => o;

/** Reserva `n` chamadas ao banco no minuto em curso; false = o minuto está cheio */
async function reservarChamadas(db: Db, empresaId: string, n: number): Promise<boolean> {
  const agora = new Date(), corte = new Date(agora.getTime() - 60_000);
  return (await db.$executeRaw`
    UPDATE integracoes_inter SET
      chamadas = CASE WHEN chamadas_desde IS NULL OR chamadas_desde <= ${corte} THEN ${n}::int ELSE chamadas + ${n}::int END,
      chamadas_desde = CASE WHEN chamadas_desde IS NULL OR chamadas_desde <= ${corte} THEN ${agora} ELSE chamadas_desde END
    WHERE empresa_id = ${empresaId} AND (
      chamadas_desde IS NULL OR chamadas_desde <= ${corte}
      OR chamadas + ${n}::int <= CASE WHEN ambiente::text = 'PRODUCAO' THEN ${CHAMADAS_POR_MINUTO.PRODUCAO}::int ELSE ${CHAMADAS_POR_MINUTO.SANDBOX}::int END)`) > 0;
}
/** O banco disse que passou do limite: ninguém mais chama neste minuto */
const encherMinuto = (empresaId: string) => prisma.integracaoInter.updateMany({
  where: { empresaId }, data: { chamadasDesde: new Date(), chamadas: CHAMADAS_POR_MINUTO.PRODUCAO },
});

/** O que vai ao banco, igual à emissão de sempre; ou por que não vai */
function montar(conta: Conta, o: OpcoesBoleto, encargos: Encargos, vencimentoAnotado?: string): { envio: DadosEmissao } | { problema: string; status: number } {
  const cli = conta.cliente;
  if (!cli) return { problema: MSG_SEM_CLIENTE, status: 400 };
  const cpfCnpj = conta.clienteCnpj ?? cli.cpfCnpj ?? "";
  const faltas = faltasDoPagador({ nome: nomeExibido(cli), cpfCnpj, cep: cli.cep, endereco: cli.endereco, cidade: cli.cidade, uf: cli.estado });
  if (faltas.length) return { problema: textoFaltasDoPagador(faltas), status: 400 };
  const envio: DadosEmissao = {
    seuNumero: conta.numero.replace(/\D/g, "").slice(-15) || conta.id.slice(-15),
    valorNominal: saldoDaConta(conta),
    // Conta sem vencimento: vale a data do primeiro pedido (o "daqui a 7 dias" mudaria a cada dia)
    dataVencimento: o.vencimento || (conta.dataVencimento ? chaveDiaCivil(conta.dataVencimento) : "") || vencimentoAnotado || chaveHojeBR(7),
    mensagem: mensagemBoletoDaConta(serieDaConta(conta), o.mensagem),
    descontoValor: o.descontoValor,
    multaPercentual: encargos.multaPercentual,
    jurosPercentualMes: encargos.jurosPercentualMes,
    pagador: {
      nome: nomeExibido(cli), cpfCnpj, tipoPessoa: cli.tipoPessoa === "FISICA" ? "FISICA" : "JURIDICA",
      cep: cli.cep ?? undefined, endereco: cli.endereco ?? undefined, numero: cli.numero ?? undefined, bairro: cli.bairro ?? undefined,
      cidade: cli.cidade ?? undefined, uf: cli.estado ?? undefined,
    },
  };
  const problemas = problemasDaCobrancaInter(envio, chaveHojeBR());
  return problemas.length ? { problema: textoProblemasDaCobranca(problemas), status: 502 } : { envio };
}

/** A conta não pode mais ter boleto (recebida, cancelada, excluída, parcelada...) */
const foraDeCobranca = (c: { status: string; excluidaEm: Date | null }) => (c.excluidaEm ? "Conta excluída." : motivoSemBoleto({ status: c.status }));

/** NOVO = conta sem pedido em dúvida; REPETIR = os mesmos dados no prazo do banco; DE_NOVO = outro, depois da busca vazia */
type Modo = "NOVO" | "REPETIR" | "DE_NOVO";
type Reserva =
  | { acao: "PEDIR"; posse: Date; anotado: Anotado; pedidoEm: Date; duvida: boolean }
  | { acao: "PROCURAR"; posse: Date; conta: Conta }
  | { acao: "ESPERAR"; texto: string; situacao: SituacaoPedido }
  | { acao: "RECUSAR"; texto: string; status: number };

async function reservar(x: Contexto, modo: Modo, minhaPosse?: Date): Promise<Reserva> {
  const { empresaId, contaId, o, chaves } = x;
  return prisma.$transaction(async (tx): Promise<Reserva> => {
    // A vaga e as chamadas do minuto são contadas uma emissão por vez em cada empresa
    if (chaves.fila) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('boleto-inter'), hashtext(${empresaId}))`;
    await tx.$queryRaw`SELECT id FROM contas_receber WHERE id = ${contaId} AND empresa_id = ${empresaId} FOR UPDATE`;
    const conta = await tx.contaReceber.findFirst({ where: { id: contaId, empresaId }, include: incluir });
    if (!conta) throw new ErroBoleto("Conta não encontrada. Atualize a página.", 404);
    const agora = new Date();
    const posse = new Date(agora.getTime() + POSSE_MS);
    const situacao = conta.boletoPedidoSituacao as SituacaoPedido | null;
    const gravar = (data: Prisma.ContaReceberUpdateInput) => tx.contaReceber.update({ where: { id: contaId }, data });

    if (conta.boletoPedidoAte && conta.boletoPedidoAte > agora && conta.boletoPedidoAte.getTime() !== minhaPosse?.getTime()) {
      return { acao: "ESPERAR", texto: TEXTO_PEDIDO.enviando, situacao: "ENVIANDO" };
    }
    if (modo === "NOVO" && emDuvida(situacao)) {
      // Quem pediu caiu no meio (ou o banco não respondeu): primeiro a busca
      await gravar({ boletoPedidoAte: posse, ...(situacao === "ENVIANDO" ? { boletoPedidoSituacao: "A_CONFIRMAR" } : {}) });
      return { acao: "PROCURAR", posse, conta };
    }
    if (minhaPosse && conta.boletoPedidoAte?.getTime() !== minhaPosse.getTime()) return { acao: "ESPERAR", texto: TEXTO_PEDIDO.procurando, situacao: "A_CONFIRMAR" };
    if (conta.excluidaEm) throw new ErroBoleto("Conta não encontrada. Atualize a página.", 404);
    const motivo = motivoSemBoleto(conta);
    if (motivo) throw new ErroBoleto(motivo);
    if (o.soProcurar) throw new ErroBoleto(SEM_PROCURA);

    const antes = anotadoDe(conta);
    const pessoa = !!(o.usuarioId && !o.daRotina) || !!o.insistir;
    if (!pessoa && (situacao === "FILA" || situacao === "NOVA_TENTATIVA") && conta.boletoPedidoProxima && conta.boletoPedidoProxima > agora) {
      return { acao: "ESPERAR", texto: conta.boletoPedidoAviso ?? TEXTO_PEDIDO.fila, situacao };
    }
    const m = montar(conta, o, x.encargos, antes?.envio.dataVencimento);
    if (modo !== "REPETIR" && "problema" in m) {
      // A rotina recusada aqui não tem quem leia o erro: a conta mostra
      if (chaves.novaTentativa && !o.usuarioId) await gravar({ ...SEM_PEDIDO, boletoPedidoSituacao: "RECUSADO", boletoPedidoAviso: m.problema });
      return { acao: "RECUSAR", texto: m.problema, status: m.status };
    }
    const envio = modo === "REPETIR" ? antes!.envio : (m as { envio: DadosEmissao }).envio;
    // Recusa por dado errado: a rotina não insiste enquanto o dado for o mesmo
    if (situacao === "RECUSADO" && !pessoa && antes && igual(antes.envio, envio)) return { acao: "RECUSAR", texto: conta.boletoPedidoAviso ?? TEXTO_PEDIDO.recusado, status: 502 };

    const duvida = modo !== "NOVO";
    const anotado: Anotado = {
      envio, opcoes: guardarOpcoes(o), desde: duvida ? antes?.desde ?? conta.boletoPedidoEm?.toISOString() : undefined,
      falhas: situacao === "NOVA_TENTATIVA" ? antes?.falhas : undefined,
    };
    if (chaves.fila) {
      const ocupadas = await tx.contaReceber.count({ where: { empresaId, boletoPedidoSituacao: "ENVIANDO", boletoPedidoAte: { gt: agora }, id: { not: contaId } } });
      if (ocupadas >= EMISSOES_POR_VEZ || !(await reservarChamadas(tx, empresaId, CHAMADAS_POR_EMISSAO))) {
        if (duvida) {
          await gravar({ boletoPedidoAte: null, boletoPedidoSituacao: "A_CONFIRMAR", boletoPedidoProxima: proximaDaBusca(conta.boletoPedidoEm ?? agora, agora) });
          return { acao: "ESPERAR", texto: TEXTO_PEDIDO.procurando, situacao: "A_CONFIRMAR" };
        }
        await gravar({ ...SEM_PEDIDO, boletoPedidoSituacao: "FILA", boletoPedidoProxima: agora, boletoPedidoDados: comoJson(anotado) });
        return { acao: "ESPERAR", texto: TEXTO_PEDIDO.fila, situacao: "FILA" };
      }
    }
    const pedidoEm = modo === "REPETIR" ? conta.boletoPedidoEm! : agora;
    await gravar({
      boletoPedidoSituacao: "ENVIANDO", boletoPedidoEm: pedidoEm, boletoPedidoAte: posse, boletoPedidoProxima: proximaProcura(pedidoEm, agora),
      boletoPedidoDados: comoJson(anotado), boletoPedidoAviso: null,
    });
    return { acao: "PEDIR", posse, anotado, pedidoEm, duvida };
  }, TX);
}
/** Faltou vaga para seguir um pedido em dúvida: a rotina volta logo, sem passar do prazo da busca seguinte */
const proximaDaBusca = (pedidoEm: Date, agora: Date) => {
  const logo = passadaDaRotina(new Date(agora.getTime() + 60_000)), certa = proximaProcura(pedidoEm, agora);
  return logo < certa ? logo : certa;
};

/** Solta o pedido (só quem está com ele na mão grava) */
const soltar = (x: Contexto, posse: Date, data: Prisma.ContaReceberUpdateManyMutationInput) =>
  prisma.contaReceber.updateMany({ where: { id: x.contaId, empresaId: x.empresaId, boletoPedidoAte: posse }, data: { ...data, boletoPedidoAte: null } });

async function pedir(x: Contexto, r: Extract<Reserva, { acao: "PEDIR" }>): Promise<Emitida> {
  let codigo: string;
  try {
    codigo = await pedirCobrancaInter(x.empresaId, r.anotado.envio);
  } catch (e) {
    throw await anotarFalha(x, r, e instanceof FalhaDoBanco ? e : new FalhaDoBanco((e as Error)?.message || "Falha ao falar com o banco.", "SEM_CERTEZA"));
  }
  return gravarBoleto(x, r.posse, codigo, r.anotado, false);
}

/** Anota o que a falha quer dizer e devolve o erro de quem chamou */
async function anotarFalha(x: Contexto, r: Extract<Reserva, { acao: "PEDIR" }>, f: FalhaDoBanco): Promise<ErroBoleto> {
  const agora = new Date();
  if (x.chaves.fila && f.status === 429) await encherMinuto(x.empresaId).catch(() => {});
  if (r.duvida || f.tipo === "SEM_CERTEZA") {
    // Pedido repetido com resposta estranha também cai aqui: volta para a busca, nunca vira dado errado
    const proxima = proximaProcura(r.pedidoEm, agora);
    await soltar(x, r.posse, { boletoPedidoSituacao: "A_CONFIRMAR", boletoPedidoProxima: proxima, boletoPedidoAviso: f.status ? textoRespostaDoBanco(f.message) : null });
    return new BoletoEmEspera(`${TEXTO_PEDIDO.procurando} Próxima busca ${quando(proxima, agora)}.`, "A_CONFIRMAR");
  }
  if (x.chaves.novaTentativa && f.tipo === "PASSAGEIRA") {
    const falhas = { desde: r.anotado.falhas?.desde ?? agora.toISOString(), vezes: (r.anotado.falhas?.vezes ?? 0) + 1 };
    const proxima = proximaTentativa(new Date(falhas.desde), falhas.vezes, agora);
    const aviso = textoRespostaDoBanco(f.message);
    await soltar(x, r.posse, {
      boletoPedidoSituacao: proxima ? "NOVA_TENTATIVA" : "FALHOU", boletoPedidoProxima: proxima, boletoPedidoDados: comoJson({ ...r.anotado, falhas }), boletoPedidoAviso: aviso,
    });
    return proxima ? new BoletoEmEspera(`${aviso} Nova tentativa ${quando(proxima, agora)}.`, "NOVA_TENTATIVA") : new ErroBoleto(f.message, 502);
  }
  if (x.chaves.novaTentativa && f.tipo === "RECUSA") {
    await soltar(x, r.posse, { boletoPedidoSituacao: "RECUSADO", boletoPedidoProxima: null, boletoPedidoAviso: f.message });
    return new BoletoRecusado(f.message);
  }
  await soltar(x, r.posse, SEM_PEDIDO);
  return new ErroBoleto(f.message, 502);
}

/** O banco tem o boleto: grava na conta na hora (se tudo cair depois, ele já está aqui) e busca os códigos em seguida */
async function gravarBoleto(x: Contexto, posse: Date, codigo: string, a: Anotado, adotado: boolean, pago = false): Promise<Emitida> {
  const { empresaId, contaId, banco } = x;
  const vencimento = a.envio.dataVencimento, usuarioId = a.opcoes.usuarioId;
  const aviso = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM contas_receber WHERE id = ${contaId} FOR UPDATE`;
    const conta = await tx.contaReceber.findFirstOrThrow({ where: { id: contaId, empresaId } });
    if (conta.boletoPedidoAte?.getTime() !== posse.getTime()) throw new BoletoEmEspera(TEXTO_PEDIDO.procurando, "A_CONFIRMAR"); // a busca de quem assumiu acha este
    const saldo = saldoDaConta(conta);
    const texto = foraDeCobranca(conta) ? textoContaFechada(codigo)
      : Math.round(saldo * 100) !== Math.round(a.envio.valorNominal * 100) ? textoValorDiferente(a.envio.valorNominal, saldo) : null;
    await tx.contaReceber.update({
      where: { id: contaId },
      data: {
        ...dadosDoBoletoEmitido(banco, { codigoSolicitacao: codigo, nossoNumero: null, codigoBarras: null, linhaDigitavel: null, pixCopiaECola: null }, vencimento),
        ...SEM_PEDIDO, ...(texto ? { boletoPedidoSituacao: "DIVERGE", boletoPedidoAviso: texto } : {}),
      },
    });
    await registrarEventoCR({
      empresaId, contaReceberId: contaId, tipo: "BOLETO_EMITIDO", usuarioId,
      detalhe: `${banco.nome} · vence ${formatarData(vencimento)}${adotado ? " · encontrado no banco" : usuarioId ? "" : " · pela rotina do contrato"}`,
    }, tx);
    return texto;
  }, TX);

  // O pedido já reservou as duas primeiras consultas; as outras só se couberem no minuto
  let reservadas = adotado ? 0 : CHAMADAS_POR_EMISSAO - 1;
  const codigos = await codigosAposEmissao(async () => {
    if (x.chaves.fila && reservadas-- <= 0 && !(await reservarChamadas(prisma, empresaId, 1))) throw new Error("minuto cheio");
    return codigosDaConsulta(await consultarBoletoInter(empresaId, codigo));
  });
  await prisma.contaReceber.updateMany({
    where: { id: contaId, boletoId: codigo },
    data: { boletoNossoNumero: codigos.nossoNumero, boletoCodigoBarras: codigos.codigoBarras, boletoLinhaDigitavel: codigos.linhaDigitavel, boletoPixCopiaECola: codigos.pixCopiaECola },
  });
  // O cliente já pagou o boleto que ficou em dúvida: a baixa sai pelo caminho de sempre, sem e-mail
  if (pago) await import("@/lib/financeiro/boleto-conferir-server").then((m) => m.conferirBoletoDaConta(empresaId, contaId));
  const email: ResultadoEmail = aviso ? { ok: false, erro: aviso } : pago ? { ok: true }
    : await enviarBoleto(contaId).catch((e) => ({ ok: false, erro: (e as Error)?.message ?? "Erro no envio." }));
  return { conta: await prisma.contaReceber.findUniqueOrThrow({ where: { id: contaId }, select: SELECAO_EMITIDA }), email };
}

async function procurar(x: Contexto, r: Extract<Reserva, { acao: "PROCURAR" }>): Promise<Emitida> {
  const { empresaId, contaId, chaves } = x;
  const { conta, posse } = r;
  const quem: Quem = x.o.usuarioId && !x.o.daRotina ? "CLIQUE" : "ROTINA";
  const a = anotadoDe(conta)!;
  const pedidoEm = conta.boletoPedidoEm!;
  const esperar = async (texto: string, data: Prisma.ContaReceberUpdateManyMutationInput, situacao: SituacaoPedido = "A_CONFIRMAR") => {
    await soltar(x, posse, data);
    return new BoletoEmEspera(texto, situacao);
  };
  let achadas: CobrancaAchada[];
  try {
    if (chaves.fila && !(await reservarChamadas(prisma, empresaId, 1))) throw new FalhaDoBanco("O limite de chamadas deste minuto foi atingido.", "PASSAGEIRA");
    const desde = new Date(a.desde ?? pedidoEm);
    achadas = await procurarCobrancasInter(empresaId, { seuNumero: a.envio.seuNumero.trim().slice(0, 15), de: chaveDiaBR(new Date(desde.getTime() - DIA_MS)), ate: chaveHojeBR() });
  } catch (e) {
    // A busca que falhou não diz nada: nunca conta como vazia
    if (chaves.fila && e instanceof FalhaDoBanco && e.status === 429) await encherMinuto(empresaId).catch(() => {});
    const agora = new Date(), proxima = passadaDaRotina(new Date(agora.getTime() + 60_000));
    throw await esperar(`${(e as Error)?.message ?? "A busca no banco falhou."} Próxima busca ${quando(proxima, agora)}.`, { boletoPedidoProxima: proxima });
  }
  const codigos = achadas.map((c) => c.codigo);
  const deOutras = codigos.length ? await prisma.contaReceber.findMany({ where: { empresaId, boletoId: { in: codigos } }, select: { boletoId: true } }) : [];
  const minhas = doPedido(achadas, a.envio, new Set(deOutras.map((c) => c.boletoId!)));
  if (minhas.length === 1) return gravarBoleto(x, posse, minhas[0].codigo, a, true, conferenciaDaSituacao(minhas[0].situacao || null) === "PAGO");

  const agora = new Date();
  if (minhas.length > 1) {
    const texto = textoDois(minhas.map((c) => c.codigo));
    const amanha = proximaProcura(new Date(agora.getTime() - PRAZO_AVISO_MS), agora);
    throw await esperar(texto, { boletoPedidoSituacao: "DOIS", boletoPedidoAviso: texto, boletoPedidoProxima: amanha }, "DOIS");
  }
  const fora = foraDeCobranca(conta);
  const aindaIgual = !fora && (() => { const m = montar(conta, a.opcoes, x.encargos, a.envio.dataVencimento); return "envio" in m && mesmoPedido(m.envio, a.envio); })();
  const passo = depoisDaBuscaVazia(pedidoEm, agora, quem, aindaIgual);
  if (fora && agora.getTime() - pedidoEm.getTime() >= PRAZO_AVISO_MS) {
    // A conta saiu da cobrança e o banco não tem boleto dela: nada a fazer
    await soltar(x, posse, SEM_PEDIDO);
    throw new ErroBoleto(fora);
  }
  if (passo === "ESPERAR" || fora || x.o.soProcurar) {
    const proxima = proximaProcura(pedidoEm, agora);
    throw await esperar(`${TEXTO_PEDIDO.procurando} Próxima busca ${quando(proxima, agora)}.`, { boletoPedidoSituacao: "A_CONFIRMAR", boletoPedidoProxima: proxima });
  }
  // A rotina segue com as escolhas de quem pediu; o clique traz as dele
  const y: Contexto = quem === "ROTINA" ? { ...x, o: { ...a.opcoes, daRotina: true } } : x;
  const nova = await reservar(y, passo === "REPETIR" ? "REPETIR" : "DE_NOVO", posse);
  if (nova.acao === "PEDIR") return pedir(y, nova);
  if (nova.acao === "RECUSAR") throw await recusar(y, nova, posse);
  throw new BoletoEmEspera(nova.acao === "ESPERAR" ? nova.texto : TEXTO_PEDIDO.procurando, "A_CONFIRMAR");
}

/** O dado não passa nas regras do banco (a busca já disse que não há boleto lá): solta a conta e diz o que corrigir */
async function recusar(x: Contexto, r: Extract<Reserva, { acao: "RECUSAR" }>, posse?: Date): Promise<ErroBoleto> {
  if (posse) await soltar(x, posse, x.chaves.novaTentativa ? { boletoPedidoSituacao: "RECUSADO", boletoPedidoProxima: null, boletoPedidoAviso: r.texto } : SEM_PEDIDO);
  return x.chaves.novaTentativa ? new BoletoRecusado(r.texto, r.status) : new ErroBoleto(r.texto, r.status);
}

/** A emissão com a chave ligada: a mesma resposta da de sempre, ou BoletoEmEspera (a rotina segue sozinha) */
export async function emitirComPedido(x: Contexto): Promise<Emitida> {
  const r = await reservar(x, "NOVO");
  if (r.acao === "PEDIR") return pedir(x, r);
  if (r.acao === "PROCURAR") return procurar(x, r);
  if (r.acao === "RECUSAR") throw await recusar(x, r);
  throw new BoletoEmEspera(r.texto, r.situacao);
}

/** A conta trocou de banco com o pedido só na fila (nada foi ao Inter): o pedido sai */
export const largarPedido = (empresaId: string, contaId: string) => prisma.contaReceber.updateMany({ where: { id: contaId, empresaId }, data: SEM_PEDIDO });

// ---------------------------------------------------------------------------------------------------------------------
// A rotina de 15 em 15 minutos

export interface ResumoPedidos { vistos: number; emitidos: number; esperando: number; recusados: number; erros: number }
export const empresasComPedidoConfirmado = async () =>
  (await prisma.integracaoInter.findMany({ where: { ativo: true, boletoConfirmar: true }, select: { empresaId: true }, orderBy: { empresaId: "asc" } })).map((i) => i.empresaId);

/** Segue os pedidos da empresa cuja hora chegou: os em dúvida primeiro, depois a fila e as novas tentativas */
export async function rodarPedidos(empresaId: string, prazo: number, dormir: (ms: number) => Promise<void> = (ms) => new Promise((ok) => setTimeout(ok, ms))): Promise<ResumoPedidos> {
  const resumo: ResumoPedidos = { vistos: 0, emitidos: 0, esperando: 0, recusados: 0, erros: 0 };
  if (!pedidoConfirmadoNoAmbiente()) return resumo;
  const chaves = await prisma.integracaoInter.findUnique({ where: { empresaId }, select: { boletoConfirmar: true, boletoFila: true } });
  if (!chaves?.boletoConfirmar) return resumo;
  const agora = new Date();
  const lista = await prisma.contaReceber.findMany({
    where: {
      empresaId, boletoPedidoSituacao: { in: [...PEDIDOS_DA_ROTINA] }, boletoPedidoProxima: { lte: agora },
      OR: [{ boletoPedidoAte: null }, { boletoPedidoAte: { lte: agora } }],
    },
    // Em ordem alfabética: A_CONFIRMAR, DOIS, ENVIANDO (quem caiu no meio), FILA, NOVA_TENTATIVA
    orderBy: [{ boletoPedidoSituacao: "asc" }, { boletoPedidoProxima: "asc" }, { id: "asc" }],
    select: { id: true, boletoPedidoDados: true, medicaoId: true, lancamento: { select: { medicaoId: true } } },
  });
  const uma = async (c: (typeof lista)[number]) => {
    const opcoes = anotadoDe(c)?.opcoes ?? { usuarioId: null };
    const medicaoId = c.medicaoId ?? c.lancamento?.medicaoId ?? null;
    resumo.vistos++;
    try {
      const r = await emitirBoletoDaConta(empresaId, c.id, { ...opcoes, daRotina: true });
      resumo.emitidos++;
      if (medicaoId) await seguirFatura(empresaId, medicaoId, opcoes, r);
    } catch (e) {
      if (e instanceof BoletoEmEspera) {
        // Sem vaga ou minuto cheio: volta para o fim da fila e tenta enquanto houver tempo
        if (e.situacao === "FILA" && Date.now() + 15_000 < prazo) { resumo.vistos--; lista.push(c); await dormir(5_000); return; }
        resumo.esperando++;
      } else if (e instanceof BoletoRecusado) {
        resumo.recusados++;
        if (medicaoId) await seguirFatura(empresaId, medicaoId, opcoes, null);
      } else {
        resumo.erros++;
        // Ninguém está olhando a tela: o que saiu da fila sem boleto aparece na conta e no sino, nunca some em silêncio
        if (e instanceof ErroBoleto) await prisma.contaReceber.updateMany({
          where: { id: c.id, empresaId, excluidaEm: null, OR: [{ boletoPedidoSituacao: null }, { boletoPedidoSituacao: { in: ["FILA", "NOVA_TENTATIVA"] } }] },
          data: { ...SEM_PEDIDO, boletoPedidoSituacao: "FALHOU", boletoPedidoAviso: e.message },
        });
        console.error("[boleto-pedido]", c.id, (e as Error)?.message);
      }
    }
  };
  const trabalhar = async () => { while (lista.length && Date.now() < prazo) await uma(lista.shift()!); };
  await Promise.all(Array.from({ length: chaves.boletoFila ? EMISSOES_POR_VEZ : 1 }, trabalhar));
  return resumo;
}

/** O boleto saiu (ou foi recusado) fora da rotina do contrato: a fatura e a execução do contrato seguem na hora */
async function seguirFatura(empresaId: string, medicaoId: string, opcoes: OpcoesBoleto, r: Emitida | null) {
  try {
    if (r && opcoes.medicaoId === medicaoId) await prisma.medicao.updateMany({ where: { id: medicaoId, empresaId, status: "NF_EMITIDA" }, data: { status: "BOLETO_GERADO" } });
    if (r && !r.email.ok && !emailDesligado(r.email.erro)) {
      await prisma.faturamentoContratoExecucao.updateMany({
        where: { medicaoId, empresaId, etapa: "BOLETO", situacao: { in: ["PENDENTE", "AGUARDANDO"] } },
        data: { situacao: "PENDENCIA", erro: `Boleto emitido, mas o e-mail não saiu: ${r.email.erro ?? "motivo desconhecido"}. Envie pela conta a receber.`, tentativas: 0, proximaTentativa: null },
      });
    }
    await import("@/lib/faturamento/rotina-contratos-server").then((m) => m.avancarPelaMedicao(medicaoId));
  } catch (e) {
    console.error("[boleto-pedido] fatura", medicaoId, (e as Error)?.message);
  }
}
