/**
 * O teste da emissão do Inter pela tela e as chaves da correção (docs/financeiro/boleto-inter-teste-e-chaves.md).
 *
 * Usa a credencial já salva e as MESMAS chamadas da correção (lib/bancos/inter-pedido); não passa por conta a receber,
 * caixa, e-mail nem rotina. Cada chamada de `seguirTeste` anda um passo e grava: fechar a janela para o teste, voltar
 * continua de onde parou. Nenhuma rotina chama este arquivo (tests/unit/inter-teste-pg).
 */
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { adaptadorInter } from "@/lib/bancos/inter";
import { pedirCobrancaInter, procurarCobrancasInter } from "@/lib/bancos/inter-pedido";
import { cancelarBoletoInter, consultarBoletoInter } from "@/lib/inter-api";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { doPedido, FalhaDoBanco, PEDIDOS_DA_ROTINA, pedidoConfirmadoNoAmbiente, POSSE_MS, type CobrancaAchada } from "@/lib/financeiro/boleto-pedido";
import { conferenciaDaSituacao, faltasDoPagador, situacaoDaConsulta } from "@/lib/financeiro/boleto-situacao";
import { problemasDaCobrancaInter, textoProblemasDaCobranca } from "@/lib/financeiro/inter-cobranca";
import {
  boletosAbertos, camposDaBusca, CHAVES_EMISSAO, decidir, ENCERRADO_ANTES, envioDoPedido, etapasNaTela, IDS_CHAVES, impedimentoDaChave, MAXIMO_BOLETOS_TESTE, novoPedido,
  paraCancelar, pedidoAtual, proximoPasso, TITULO_VEREDITO, VALOR_TESTE,
  type BoletoTeste, type ChaveEmissao, type DadosTeste, type EtapaNaTela, type LigadasEmissao, type PedidoTeste, type SituacaoBoletoTeste, type VereditoTeste,
} from "@/lib/financeiro/inter-teste";
import { chaveDiaBR, chaveHojeBR } from "@/lib/fuso";

export class ErroDoTeste extends Error { constructor(message: string, public status = 409) { super(message); } }
export interface QuemTesta { id: string; nome: string }

const MSG = {
  producao: "O teste só existe com o ambiente Produção ligado.",
  credencial: "A credencial mudou desde o início do teste. Cancele os boletos de teste no Internet Banking do Inter e encerre.",
  empresa: "Complete os dados da empresa para o boleto de teste: ",
} as const;
const EM_ANDAMENTO = "EM_ANDAMENTO", CONCLUIDO = "CONCLUIDO";
type Linha = Prisma.InterTesteEmissaoGetPayload<object>;
const dadosDe = (l: { dados: Prisma.JsonValue }) => l.dados as unknown as DadosTeste;
const comoJson = (d: DadosTeste) => JSON.parse(JSON.stringify(d)) as Prisma.InputJsonValue;

/** O teste pode falar com o banco? Só com a integração ligada, em Produção, completa e com o certificado valendo */
async function situacaoDaIntegracao(empresaId: string) {
  const i = await prisma.integracaoInter.findUnique({
    where: { empresaId }, select: { ativo: true, ambiente: true, clientId: true, contaCorrente: true, boletoConfirmar: true, boletoNovaTentativa: true, boletoFila: true },
  });
  const producao = !!i?.ativo && i.ambiente === "PRODUCAO";
  const motivo = producao ? await adaptadorInter.bloqueioDeEmissao(empresaId) : MSG.producao;
  return {
    producao, motivo,
    credencial: createHash("sha256").update(`${i?.ambiente}|${i?.clientId}|${i?.contaCorrente}`).digest("hex").slice(0, 16),
    ligadas: { confirmar: !!i?.boletoConfirmar, novaTentativa: !!i?.boletoNovaTentativa, fila: !!i?.boletoFila } satisfies LigadasEmissao,
  };
}

const emAndamento = (empresaId: string, db: Prisma.TransactionClient = prisma) =>
  db.interTesteEmissao.findFirst({ where: { empresaId, situacao: EM_ANDAMENTO }, orderBy: { criadoEm: "desc" } });
const ultimoConcluido = (empresaId: string) =>
  prisma.interTesteEmissao.findFirst({ where: { empresaId, situacao: CONCLUIDO }, orderBy: { concluidoEm: "desc" } });
const esperandoOBanco = (empresaId: string) =>
  prisma.contaReceber.count({ where: { empresaId, boletoPedidoSituacao: { in: [...PEDIDOS_DA_ROTINA] } } });

// ---------------------------------------------------------------------------------------------------------------------
// O que a tela lê

export interface TesteNaTela {
  id: string;
  emAndamento: boolean;
  iniciadoEm: string;
  por: string | null;
  concluidoEm: string | null;
  /** Quando o próximo passo sai (só com a janela aberta) */
  proximaEm: string | null;
  etapas: EtapaNaTela[];
  veredito: VereditoTeste | null;
  titulo: string | null;
  motivos: string[];
  boletos: { codigo: string; seuNumero: string; situacao: SituacaoBoletoTeste; erro: string | null }[];
}
export interface EstadoDaEmissao {
  producao: boolean;
  /** Por que o teste não pode falar com o banco agora; null = pode */
  impedimento: string | null;
  teste: TesteNaTela | null;
  aprovado: boolean;
  chaveGeral: boolean;
  chaves: { id: ChaveEmissao; nome: string; dica: string; ligada: boolean; impedimento: string | null }[];
}

function naTela(l: Linha, agora: Date): TesteNaTela {
  const d = dadosDe(l), andando = l.situacao === EM_ANDAMENTO;
  return {
    id: l.id, emAndamento: andando, iniciadoEm: l.criadoEm.toISOString(), por: l.usuarioNome, concluidoEm: l.concluidoEm?.toISOString() ?? null,
    proximaEm: andando ? proximoPasso(d, agora).em.toISOString() : null,
    etapas: etapasNaTela(d, agora),
    veredito: d.fim?.veredito ?? null, titulo: d.fim ? TITULO_VEREDITO[d.fim.veredito] : null, motivos: d.fim?.motivos ?? [],
    boletos: d.boletos.map((b) => ({ codigo: b.codigo, seuNumero: b.seuNumero, situacao: b.situacao, erro: b.erro ?? null })),
  };
}

export async function estadoDaEmissao(empresaId: string, agora = new Date()): Promise<EstadoDaEmissao> {
  const i = await situacaoDaIntegracao(empresaId);
  const [andando, ultimo, esperando] = await Promise.all([emAndamento(empresaId), ultimoConcluido(empresaId), i.ligadas.confirmar ? esperandoOBanco(empresaId) : 0]);
  const teste = andando ?? ultimo, geral = pedidoConfirmadoNoAmbiente(), aprovado = ultimo?.veredito === "PODE";
  return {
    producao: i.producao,
    impedimento: i.motivo ?? (andando && dadosDe(andando).credencial !== i.credencial ? MSG.credencial : null),
    teste: teste ? naTela(teste, agora) : null, aprovado, chaveGeral: geral,
    chaves: IDS_CHAVES.map((id) => ({
      id, nome: CHAVES_EMISSAO[id].nome, dica: CHAVES_EMISSAO[id].dica, ligada: i.ligadas[id],
      impedimento: impedimentoDaChave(id, !i.ligadas[id], { ligadas: i.ligadas, geral, aprovado, emUso: i.producao, esperando }),
    })),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// O teste

/** Começa o teste (ou devolve o que já está em andamento). Nada é pedido ao banco aqui: o primeiro passo é de `seguirTeste` */
export async function iniciarTeste(empresaId: string, quem: QuemTesta, agora = new Date()): Promise<void> {
  const i = await situacaoDaIntegracao(empresaId);
  if (i.motivo) throw new ErroDoTeste(i.motivo);
  const e = await prisma.empresa.findUniqueOrThrow({
    where: { id: empresaId }, select: { nome: true, cnpj: true, cep: true, endereco: true, numero: true, bairro: true, cidade: true, estado: true },
  });
  const faltas = faltasDoPagador({ nome: e.nome, cpfCnpj: e.cnpj, cep: e.cep, endereco: e.endereco, cidade: e.cidade, uf: e.estado });
  if (faltas.length) throw new ErroDoTeste(`${MSG.empresa}${faltas.join(", ")}.`, 400);
  const dados: DadosTeste = {
    credencial: i.credencial, boletos: [], pedidos: [novoPedido(agora, 1)],
    pagador: {
      nome: e.nome, cpfCnpj: e.cnpj, tipoPessoa: "JURIDICA", cep: e.cep ?? undefined, endereco: e.endereco ?? undefined, numero: e.numero ?? undefined,
      bairro: e.bairro ?? undefined, cidade: e.cidade ?? undefined, uf: e.estado ?? undefined,
    },
  };
  const problemas = problemasDaCobrancaInter(envioDoPedido(dados, dados.pedidos[0]), chaveHojeBR(0, agora));
  if (problemas.length) throw new ErroDoTeste(textoProblemasDaCobranca(problemas).replaceAll("do cliente", "da empresa"), 400);
  await prisma.$transaction(async (tx) => {
    // Dois cliques juntos começam um teste só
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('inter-teste'), hashtext(${empresaId}))`;
    if (await emAndamento(empresaId, tx)) return;
    await tx.interTesteEmissao.create({ data: { empresaId, dados: comoJson(dados), usuarioId: quem.id, usuarioNome: quem.nome, criadoEm: agora } });
    await registrarTrilha({ empresaId, usuarioId: quem.id, grupo: "INTEGRACAO", acao: "Iniciou o teste da emissão do Banco Inter", mudancas: [`Até ${MAXIMO_BOLETOS_TESTE} boletos de R$ ${VALOR_TESTE.toFixed(2).replace(".", ",")}`] }, tx);
  });
}

/** Segura o teste por 90 s; null = outra janela está com ele */
async function pegar(id: string, situacao: string): Promise<{ dados: DadosTeste; gravar: (extra?: Prisma.InterTesteEmissaoUpdateManyMutationInput) => Promise<void> } | null> {
  const agora = new Date(), posse = new Date(agora.getTime() + POSSE_MS);
  const r = await prisma.interTesteEmissao.updateMany({ where: { id, situacao, OR: [{ ate: null }, { ate: { lte: agora } }] }, data: { ate: posse } });
  if (!r.count) return null;
  const dados = dadosDe(await prisma.interTesteEmissao.findUniqueOrThrow({ where: { id } }));
  return {
    dados,
    gravar: async (extra = {}) => {
      const g = await prisma.interTesteEmissao.updateMany({ where: { id, ate: posse }, data: { dados: comoJson(dados), ...extra } });
      if (!g.count) throw new ErroDoTeste("O teste continua em outra janela.");
    },
  };
}

const registrarBoleto = (d: DadosTeste, codigo: string, seuNumero: string, situacao: SituacaoBoletoTeste = "ABERTO") => {
  const b = d.boletos.find((x) => x.codigo === codigo);
  if (!b) d.boletos.push({ codigo, seuNumero, situacao });
};
const SITUACAO: Record<string, SituacaoBoletoTeste> = { PAGO: "PAGO", CANCELADO: "CANCELADO", VENCIDO: "SEM_VALOR" };
const situacaoLida = (s: string | null | undefined): SituacaoBoletoTeste => (s === "FALHA_EMISSAO" ? "SEM_VALOR" : SITUACAO[conferenciaDaSituacao(s)] ?? "ABERTO");
const falhaDe = (e: unknown) => (e instanceof FalhaDoBanco ? e : new FalhaDoBanco((e as Error)?.message || "Falha ao falar com o banco.", "SEM_CERTEZA"));

const buscar = (empresaId: string, p: PedidoTeste, aoReceber?: (json: unknown) => void): Promise<CobrancaAchada[]> =>
  procurarCobrancasInter(empresaId, { seuNumero: p.seuNumero, de: chaveDiaBR(p.em!), ate: chaveHojeBR(), aoReceber });

/** PROCURAR e CONFERIR: a mesma busca da rotina, com a leitura da rotina */
async function procurar(empresaId: string, d: DadosTeste, conferindo: boolean) {
  const p = pedidoAtual(d);
  let campos: ReturnType<typeof camposDaBusca> = null, achadas: CobrancaAchada[] | null = null;
  try {
    achadas = await buscar(empresaId, p, (json) => { campos ??= camposDaBusca(json); });
    delete p.erroBusca;
  } catch (e) { p.erroBusca = falhaDe(e).message; }
  const agora = new Date().toISOString();
  p.buscaEm = agora;
  const c = campos as ReturnType<typeof camposDaBusca>;
  if (c?.faltam.length) { d.campos = c; return; }
  if (!achadas) return;
  if (!achadas.length) { if (!p.achouEm) p.ultimaVaziaEm = agora; return; }
  for (const x of achadas) registrarBoleto(d, x.codigo, p.seuNumero, situacaoLida(x.situacao));
  const minhas = doPedido(achadas, envioDoPedido(d, p));
  if (!minhas.length) {
    // O número é só deste teste: ou o banco desistiu do boleto, ou a leitura do Frivo não reconheceu o valor ou o documento
    if (achadas.every((x) => situacaoLida(x.situacao) !== "ABERTO")) p.falha = { tipo: "RECUSA", texto: "O banco aceitou o pedido e depois não criou o boleto." };
    else d.campos = { faltam: ["valor ou documento iguais aos do pedido"], vieram: c?.vieram ?? [] };
    return;
  }
  if (!p.achouEm) {
    p.achouEm = agora;
    // O banco não respondeu ao pedido, mas criou: antes da repetição, o achado só pode ser dele
    if (!p.codigo && !p.repeticao) p.codigo = minhas[0].codigo;
  }
  if (conferindo) { p.conferidoEm = agora; p.quantos = minhas.length; }
}

/** Um boleto por passo: confere, cancela e confere de novo (o banco é quem diz se cancelou) */
async function cancelarUm(empresaId: string, b: BoletoTeste) {
  const ler = async () => { b.situacao = situacaoLida(situacaoDaConsulta(await consultarBoletoInter(empresaId, b.codigo))); };
  b.vezes = (b.vezes ?? 0) + 1;
  b.tentouEm = new Date().toISOString();
  delete b.erro;
  try {
    await ler();
    if (b.situacao !== "ABERTO") return;
    try { await cancelarBoletoInter(empresaId, b.codigo, "Teste de emissao"); } catch (e) { b.erro = falhaDe(e).message; }
    await ler();
    if (b.situacao !== "ABERTO") delete b.erro;
  } catch (e) { b.erro ??= falhaDe(e).message; }
}

async function varrer(empresaId: string, d: DadosTeste) {
  let feita = true;
  for (const p of d.pedidos.filter((x) => x.em)) {
    try { for (const x of await buscar(empresaId, p)) registrarBoleto(d, x.codigo, p.seuNumero, situacaoLida(x.situacao)); }
    catch { feita = false; }
  }
  d.varredura = { feita, vezes: (d.varredura?.vezes ?? 0) + 1, em: new Date().toISOString() };
}

const concluir = async (l: Linha, d: DadosTeste, gravar: (x?: Prisma.InterTesteEmissaoUpdateManyMutationInput) => Promise<void>) => {
  await gravar({ situacao: CONCLUIDO, veredito: d.fim!.veredito, concluidoEm: new Date(), ate: null });
  await registrarTrilha({
    empresaId: l.empresaId, usuarioId: l.usuarioId, grupo: "INTEGRACAO", acao: "Terminou o teste da emissão do Banco Inter",
    mudancas: [TITULO_VEREDITO[d.fim!.veredito], ...d.fim!.motivos],
  });
};

/** Anda um passo, se já deu a hora. Só a janela aberta chama */
export async function seguirTeste(empresaId: string): Promise<void> {
  const l = await emAndamento(empresaId);
  if (!l || proximoPasso(dadosDe(l), new Date()).em > new Date()) return;
  const i = await situacaoDaIntegracao(empresaId);
  if (i.motivo) throw new ErroDoTeste(i.motivo);
  if (dadosDe(l).credencial !== i.credencial) throw new ErroDoTeste(MSG.credencial);
  const t = await pegar(l.id, EM_ANDAMENTO);
  if (!t) return;
  const { dados: d, gravar } = t;
  // Decidir não fala com o banco: segue no mesmo pedido
  for (let falou = false; !falou;) {
    const { passo, em } = proximoPasso(d, new Date());
    if (em > new Date()) break;
    falou = passo !== "DECIDIR";
    if (passo === "DECIDIR") d.fim = decidir(d);
    else if (passo === "ACABOU") return concluir(l, d, gravar);
    else if (passo === "PEDIR") {
      // Voltou depois do prazo de repetir: um pedido novo, com outro número
      if (pedidoAtual(d).em) d.pedidos.push(novoPedido(new Date(), d.pedidos.length + 1));
      const p = pedidoAtual(d);
      p.em = new Date().toISOString();
      await gravar();
      try { p.codigo = await pedirCobrancaInter(empresaId, envioDoPedido(d, p)); registrarBoleto(d, p.codigo, p.seuNumero); }
      catch (e) { const f = falhaDe(e); p.falha = { tipo: f.tipo, texto: f.message }; }
    } else if (passo === "REPETIR") {
      const p = pedidoAtual(d);
      p.repeticao = { em: new Date().toISOString() };
      await gravar();
      try { p.repeticao.codigo = await pedirCobrancaInter(empresaId, envioDoPedido(d, p)); registrarBoleto(d, p.repeticao.codigo, p.seuNumero); }
      catch (e) {
        const f = falhaDe(e);
        // O banco nem avaliou o pedido: ainda não é a repetição
        if (f.tipo === "PASSAGEIRA" || f.tipo === "CONEXAO") { p.repetirDepoisDe = p.repeticao.em; delete p.repeticao; }
        else Object.assign(p.repeticao, { tipo: f.tipo, status: f.status, erro: f.message });
      }
    } else if (passo === "CANCELAR") {
      const alvo = paraCancelar(d, new Date());
      if (alvo === "VARRER") await varrer(empresaId, d);
      else if (alvo) await cancelarUm(empresaId, alvo);
      if (proximoPasso(d, new Date()).passo === "ACABOU") return concluir(l, d, gravar);
    } else await procurar(empresaId, d, passo === "CONFERIR");
  }
  await gravar({ ate: null });
}

/** Para antes do fim: o que foi emitido é cancelado; sem falar com o banco, o teste termina e a janela diz o que sobrou */
export async function encerrarTeste(empresaId: string): Promise<void> {
  const l = await emAndamento(empresaId);
  if (!l) return;
  const t = await pegar(l.id, EM_ANDAMENTO);
  if (!t) throw new ErroDoTeste("O teste continua em outra janela.");
  t.dados.fim ??= { veredito: "SEM_CONCLUSAO", motivos: [ENCERRADO_ANTES] };
  const i = await situacaoDaIntegracao(empresaId);
  if (i.motivo || t.dados.credencial !== i.credencial || !t.dados.pedidos[0].em) return concluir(l, t.dados, t.gravar);
  await t.gravar({ ate: null });
}

/** Teste já terminado com boleto em aberto: tenta cancelar de novo */
export async function cancelarSobras(empresaId: string): Promise<void> {
  const l = await ultimoConcluido(empresaId);
  if (!l || !boletosAbertos(dadosDe(l)).length) return;
  const i = await situacaoDaIntegracao(empresaId);
  if (i.motivo) throw new ErroDoTeste(i.motivo);
  if (dadosDe(l).credencial !== i.credencial) throw new ErroDoTeste(MSG.credencial);
  const t = await pegar(l.id, CONCLUIDO);
  if (!t) throw new ErroDoTeste("O teste continua em outra janela.");
  const fim = Date.now() + 30_000;
  for (const b of boletosAbertos(t.dados)) { if (Date.now() < fim) await cancelarUm(empresaId, b); }
  await t.gravar({ ate: null });
}

// ---------------------------------------------------------------------------------------------------------------------
// As chaves

/** Liga ou desliga UMA chave da correção da emissão. As outras duas não mudam */
export async function mudarChave(empresaId: string, chave: ChaveEmissao, ligar: boolean, quem: QuemTesta): Promise<void> {
  const { coluna, nome } = CHAVES_EMISSAO[chave];
  const conferir = async () => {
    const [i, ultimo, esperando] = await Promise.all([situacaoDaIntegracao(empresaId), ultimoConcluido(empresaId), esperandoOBanco(empresaId)]);
    return { i, motivo: impedimentoDaChave(chave, ligar, { ligadas: i.ligadas, geral: pedidoConfirmadoNoAmbiente(), aprovado: ultimo?.veredito === "PODE", emUso: i.producao, esperando }) };
  };
  const { i, motivo } = await conferir();
  if (i.ligadas[chave] === ligar) return;
  if (motivo) throw new ErroDoTeste(motivo);
  await prisma.integracaoInter.update({ where: { empresaId }, data: { [coluna]: ligar } });
  // Uma emissão que começou no mesmo instante pode ter ficado esperando o banco: a proteção continua ligada
  if (!ligar && chave === "confirmar") {
    const esperando = await esperandoOBanco(empresaId);
    if (esperando) {
      await prisma.integracaoInter.update({ where: { empresaId }, data: { [coluna]: true } });
      throw new ErroDoTeste(impedimentoDaChave(chave, false, { ligadas: i.ligadas, geral: true, aprovado: true, emUso: true, esperando })!);
    }
  }
  await registrarTrilha({ empresaId, usuarioId: quem.id, grupo: "INTEGRACAO", acao: `${ligar ? "Ligou" : "Desligou"} a proteção da emissão do Banco Inter`, nome });
}
