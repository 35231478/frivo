/**
 * COMANDO PELO WHATSAPP: o serviço já feito, no servidor. Lê o relato e monta o cartão com as MESMAS funções da tela
 * Serviço já feito, e o Confirmar envia pelo MESMO envio dela (lib/os/ja-feita/envio), nas mesmas rotas: a OS entra pela
 * Nova OS e a execução, com as fotos, pelo envio do app. Cada passo é guardado antes do seguinte; repetir não duplica.
 */
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import type { Prisma, WhatsappComando, WhatsappConta } from "@prisma/client";
import { baseUrl } from "@/lib/email";
import { notaNoHistorico } from "@/lib/ia/nota-historico-server";
import type { responderPergunta } from "@/lib/ia/assistente";
import type { FeitoIA } from "@/lib/ia/proposta";
import { operacoesDoCartao, type OperacaoPronta } from "@/lib/os/ja-feita/cartao";
import { enviar } from "@/lib/os/ja-feita/envio";
import { anotarUso, portaDaLeitura } from "@/lib/os/ja-feita/guarda";
import type { JaFeitaGuardada } from "@/lib/os/ja-feita/guardadas";
import { completarPeloCadastro, lerFala, materiaisDaFala, montarCartao } from "@/lib/os/ja-feita/ler-server";
import { FALA_MAX } from "@/lib/os/ja-feita/leitura";
import { prisma } from "@/lib/prisma";
import { configDoEnvio } from "@/lib/relatorio-envio/server";
import { credenciaisDa } from "@/lib/whatsapp/conta-server";
import { baixarMidia } from "@/lib/whatsapp/meta";
import { FIM_DO_LINK } from "./cartao";
import { assumirCartao, motivoDoCartao, type Resultado } from "./confirmar-server";
import {
  faltas, foiQuemEscreve, juntar, lerFoto, lerJaFeito, linhasDoJaFeito, MAX_FOTOS_NA_CONVERSA, medicaoNaoLancada, opcaoDita, pedeJaFeito, pedeOutraCoisa, oQueAcontece, pareceServico, perguntar, textoDasFaltas, textoDoJaFeito,
  textoDoRegistro, type DadosFoto, type DadosJaFeito,
} from "./ja-feito";
import { CONVERSA_MS, MSG } from "./regras";

type Linha = WhatsappComando & { conta: WhatsappConta };
type Cliente = NonNullable<Parameters<typeof responderPergunta>[0]["cliente"]>;
const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
const daMesmaPessoa = (c: WhatsappComando) => ({ contaId: c.contaId, usuarioId: c.usuarioId, telefone: c.telefone });
/** O cartão vale o mesmo que o do chat */
const VALIDADE_MS = 30 * 60_000;
/** O que a pessoa manda de foto no WhatsApp vem reduzido; acima disto não é foto de celular */
const LIMITE_FOTO_BYTES = 16 * 1024 * 1024;

/* ───────── as fotos ───────── */

/** As fotos desta pessoa, deste celular, que ainda não entraram em nenhuma OS (ou que este cartão já tinha separado) */
async function fotosLivres(c: WhatsappComando, desde: Date) {
  const linhas = await prisma.whatsappComando.findMany({
    where: { ...daMesmaPessoa(c), empresaId: c.empresaId, tipo: "imagem", enviadaEm: { gte: desde } }, orderBy: [{ enviadaEm: "asc" }, { id: "asc" }], take: 100, select: { id: true, dados: true },
  });
  return linhas.flatMap((l) => { const f = lerFoto(l.dados); return f && (!f.usadaPor || f.usadaPor === c.id) ? [{ id: l.id, midiaId: f.midiaId }] : []; }).slice(0, MAX_FOTOS_NA_CONVERSA);
}
const antesDe = (c: WhatsappComando) => new Date(c.enviadaEm.getTime() - CONVERSA_MS);

/** A foto sozinha: a primeira pede o relato; as outras, e as que chegam com o serviço já contado, entram caladas */
export async function fotoPedeRelato(c: WhatsappComando): Promise<boolean> {
  const antes = await prisma.whatsappComando.findMany({
    where: { ...daMesmaPessoa(c), empresaId: c.empresaId, id: { not: c.id }, criadoEm: { lte: c.criadoEm, gte: new Date(c.criadoEm.getTime() - CONVERSA_MS) } },
    orderBy: [{ criadoEm: "desc" }, { id: "desc" }], take: 30, select: { tipo: true, texto: true, situacao: true, dados: true },
  });
  return !antes.some((x) => {
    const foto = lerFoto(x.dados);
    if (foto) return !foto.usadaPor;
    return ["RECEBIDO", "PROCESSANDO"].includes(x.situacao) ? pedeJaFeito(x.texto ?? "", true) : !!lerJaFeito(x.dados) && ["RESPONDIDO", "AGUARDANDO", "CONFIRMANDO"].includes(x.situacao);
  });
}

/* ───────── o relato vira cartão ───────── */

/** O pedido de serviço já feito que esta mensagem continua: a última da pessoa, ainda sem desfecho e sem OS */
async function emAberto(c: WhatsappComando): Promise<DadosJaFeito | null> {
  const u = await prisma.whatsappComando.findFirst({
    where: { ...daMesmaPessoa(c), empresaId: c.empresaId, id: { not: c.id }, NOT: { tipo: "imagem", texto: null }, criadoEm: { lte: c.criadoEm, gte: new Date(c.criadoEm.getTime() - CONVERSA_MS) } },
    orderBy: [{ criadoEm: "desc" }, { id: "desc" }], select: { situacao: true, dados: true },
  });
  const d = u && ["RESPONDIDO", "AGUARDANDO"].includes(u.situacao) ? lerJaFeito(u.dados) : null;
  return d && !d.envio?.os ? d : null;
}

export type JaFeitoPreparado = { texto: string; dados?: DadosJaFeito; como?: "botoes" | "link" };
/** null = a mensagem não é de serviço já feito: segue para os outros pedidos */
export async function prepararJaFeito(c: Linha, mensagem: string, cliente?: Cliente): Promise<JaFeitoPreparado | null> {
  const anterior = pedeOutraCoisa(mensagem) ? null : await emAberto(c);
  const fotos = await fotosLivres(c, antesDe(c));
  if (!anterior && !pedeJaFeito(mensagem, fotos.length > 0)) return null;
  const porta = await portaDaLeitura();
  if ("resposta" in porta) return { texto: porta.resposta.status === 403 ? MSG.semPermissao : ((await porta.resposta.json().catch(() => null))?.erro ?? MSG.falhou) };
  if (mensagem.length > FALA_MAX) return { texto: "Relato longo demais: até 4.000 caracteres." };
  // "Ontem" é ontem de quando a pessoa escreveu
  const ctx = { ...porta.ctx, agora: c.enviadaEm }, inicio = Date.now();

  const opcao = anterior ? opcaoDita(mensagem, anterior.pergunta) : null;
  let base: Pick<DadosJaFeito, "leitura" | "escolhas" | "fala" | "desde" | "chave">;
  if (anterior && opcao) base = { ...anterior, escolhas: { ...anterior.escolhas, [anterior.pergunta!.campo]: opcao } };
  else {
    const { leitura: lida, uso, erro } = await lerFala(mensagem, c.enviadaEm, { comModelo: porta.comModelo || !!cliente, cliente });
    await anotarUso(ctx, "whatsapp", mensagem, inicio, uso, erro);
    // Outro serviço, com outro cliente, começa do zero; o resto completa ou corrige o que já foi dito
    const continua = anterior && !(pedeJaFeito(mensagem) && lida.cliente && anterior.leitura.cliente) ? anterior : null;
    if (!continua) base = { leitura: uso ? lida : await completarPeloCadastro(lida, mensagem, ctx), escolhas: {}, fala: mensagem, desde: antesDe(c).toISOString(), chave: randomUUID() };
    else {
      const j = juntar(continua, lida), leitura = await completarPeloCadastro(j.leitura, mensagem, ctx);
      // Só faltava dizer o que foi feito: a resposta é o serviço
      if (!leitura.servico && !Object.keys(lida).length && leitura.cliente && pareceServico(mensagem) && JSON.stringify(leitura) === JSON.stringify(j.leitura)) leitura.servico = { valor: mensagem.trim(), trecho: mensagem.trim() };
      base = { ...continua, leitura, escolhas: j.escolhas, fala: `${continua.fala}\n${mensagem}`.slice(0, FALA_MAX) };
    }
  }

  const lido = await montarCartao({ fala: base.fala, leitura: base.leitura, escolhas: base.escolhas, lidos: [], avisosDaLeitura: [] }, ctx);
  const { cartao } = lido;
  if (!cartao.materiais.length) cartao.materiais = materiaisDaFala(base.fala);
  if (!cartao.tecnicos.length && !lido.opcoes.executor && !lido.avisos.executor && lido.eu && foiQuemEscreve(base.fala)) Object.assign(cartao, { tecnicos: [lido.eu], responsavelId: lido.eu.id });
  const linhas = linhasDoJaFeito(cartao);
  const dados: DadosJaFeito = {
    tipo: "ja_feito", chave: base.chave, fala: base.fala, desde: base.desde, leitura: base.leitura, escolhas: base.escolhas, cartao, linhas, vence: new Date(Date.now() + VALIDADE_MS).toISOString(),
  };
  const p = perguntar(lido.opcoes);
  if (p) return { texto: p.texto, dados: { ...dados, pergunta: p.pergunta } };
  const falta = faltas(cartao, new Date()), avisos = [...new Set(Object.values(lido.avisos))];
  if (falta.dizer.length || falta.recusas.length) return { texto: textoDoJaFeito(linhas, { fotos: fotos.length, fim: textoDasFaltas(falta, avisos) }), dados };
  const semEquipamento = !cartao.equipamentos.length && (await prisma.tipoOs.findFirst({ where: { id: cartao.tipoOsId, empresaId: c.empresaId }, select: { exigeEquipamento: true } }))?.exigeEquipamento !== false;
  const link = await vaiPorLink(c.empresaId);
  return { dados: { ...dados, ...(semEquipamento && { semEquipamento }) }, como: link ? "link" : "botoes", texto: textoDoJaFeito(linhas, { fotos: fotos.length, fim: [...avisos, ...medicaoNaoLancada(base.fala), oQueAcontece(semEquipamento, link), ...(link ? [FIM_DO_LINK] : [])] }) };
}

/** O relatório que sai sozinho ao concluir é mensagem ao cliente: confirma só dentro do Frivo */
export const vaiPorLink = async (empresaId: string) => (await configDoEnvio(empresaId)).modo === "AUTOMATICO";

/* ───────── o Confirmar ───────── */

const guardarDados = (c: WhatsappComando, d: DadosJaFeito) => prisma.whatsappComando.updateMany({ where: { id: c.id, empresaId: c.empresaId, usuarioId: c.usuarioId }, data: { dados: json(d) } });
const fechar = (c: WhatsappComando, data: Prisma.WhatsappComandoUpdateManyMutationInput) => prisma.whatsappComando.updateMany({ where: { id: c.id, empresaId: c.empresaId, usuarioId: c.usuarioId }, data });

/** As rotas da tela, dentro do servidor: a mesma entrada, com a pessoa de quem é o pedido */
const fazer = (async (url: string | URL | Request, init?: RequestInit) => {
  const caminho = String(url), req = new NextRequest(new URL(caminho, baseUrl() || "http://localhost"), { method: "POST", headers: { "content-type": "application/json" }, body: String(init?.body) });
  if (caminho === "/api/ordens") return (await import("@/app/api/ordens/route")).POST(req);
  if (caminho === "/api/tecnico/sync") return (await import("@/app/api/tecnico/sync/route")).POST(req);
  throw new Error(`Rota fora do envio: ${caminho}`);
}) as typeof fetch;

/** As fotos livres passam a ser deste cartão. Duas confirmações ao mesmo tempo não chegam aqui: só quem assumiu o cartão */
async function levarFotos(c: WhatsappComando, d: DadosJaFeito): Promise<NonNullable<DadosJaFeito["fotos"]>> {
  const livres = await fotosLivres(c, new Date(d.desde));
  for (const f of livres) await marcarFoto(c, f.id, { tipo: "foto", midiaId: f.midiaId, usadaPor: c.id });
  return livres.map((f) => ({ ...f, clientId: randomUUID() }));
}
const marcarFoto = (c: WhatsappComando, id: string, dados: DadosFoto) => prisma.whatsappComando.updateMany({ where: { id, empresaId: c.empresaId, usuarioId: c.usuarioId }, data: { dados: json(dados) } });

async function baixarFoto(token: string, midiaId: string): Promise<string | null> {
  const baixar = () => baixarMidia(token, midiaId, LIMITE_FOTO_BYTES);
  try {
    const { bytes } = await baixar().catch(baixar);
    const { reduzirFotoDaOs } = await import("@/lib/arquivos/foto-reduzir");
    const jpeg = await reduzirFotoDaOs(bytes);
    return jpeg && `data:image/jpeg;base64,${Buffer.from(jpeg).toString("base64")}`;
  } catch (e) {
    console.error("[whatsapp-comando] a foto não foi baixada:", e instanceof Error ? e.message : e);
    return null;
  }
}

/** Confirma pela conversa ou pela página. Quem chama já conferiu a pessoa, o celular e a empresa */
export async function confirmarJaFeito(c: Linha, pelaPagina = false): Promise<Resultado> {
  const antes = lerJaFeito(c.dados);
  if (!antes) return { ok: false, status: 409, erro: motivoDoCartao(c) };
  if (!pelaPagina && !antes.envio?.os && c.situacao === "AGUARDANDO" && await vaiPorLink(c.empresaId)) return { ok: false, status: 403, erro: MSG.soNoFrivo };
  const outro = await assumirCartao(c);
  if (outro) return outro;
  let d = lerJaFeito((await prisma.whatsappComando.findFirstOrThrow({ where: { id: c.id, empresaId: c.empresaId }, select: { dados: true } })).dados)!;
  // Com a OS já aberta e fotos por subir, o prazo não corta pela metade
  if (!d.envio?.os && new Date(d.vence).getTime() < Date.now()) { await fechar(c, { situacao: "VENCIDO" }); return { ok: false, status: 410, erro: MSG.vencido }; }

  try {
    if (!d.confirmadaEm || !d.operacoes) {
      const confirmadaEm = new Date().toISOString(), fotos = await levarFotos(c, d);
      const operacoes = operacoesDoCartao(d.cartao, {}, fotos.map((f) => ({ clientId: f.clientId, dataUrl: "", tiradaEm: null })), randomUUID, confirmadaEm);
      d = { ...d, confirmadaEm, fotos, operacoes };
      await guardarDados(c, d);
    }
    const cred = credenciaisDa(c.conta), respondidas = new Set(d.envio?.respondidas ?? []);
    const clientIdDe = (o: OperacaoPronta) => (o as { dados?: { clientId?: string } }).dados?.clientId;
    const imagens = new Map<string, string | null>();
    const porSubir = d.operacoes!.filter((o) => o.tipo === "fotoOs" && !respondidas.has(o.id));
    for (let i = 0; i < porSubir.length; i += 4) await Promise.all(porSubir.slice(i, i + 4).map(async (o) => {
      const f = d.fotos!.find((x) => x.clientId === clientIdDe(o));
      imagens.set(o.id, cred && f ? await baixarFoto(cred.token, f.midiaId) : null);
    }));
    const fora = [...imagens].filter(([, v]) => !v).map(([id]) => id);
    const operacoes = d.operacoes!.filter((o) => !fora.includes(o.id)).map((o) => (imagens.has(o.id) ? { ...o, dados: { ...(o.dados as object), dataUrl: imagens.get(o.id) } } : o));
    const novaOs = !d.envio?.os;
    const g: JaFeitaGuardada = {
      chave: d.chave, usuarioId: c.usuarioId, criadaEm: d.confirmadaEm!, fala: "", audios: [], fotos: [], leituras: [], lido: { cartao: d.cartao, trechos: {}, opcoes: {}, avisos: {}, eu: null },
      confirmadaEm: d.confirmadaEm, operacoes, ...d.envio,
    };
    const guardar = (x: JaFeitaGuardada) => guardarDados(c, { ...d, envio: { os: x.os, respondidas: x.respondidas, concluida: x.concluida, avisos: x.avisos } });
    const r = await enviar(g, { guardar, fazer });
    const envio = { os: r.os, respondidas: r.respondidas, concluida: r.concluida, avisos: r.avisos };
    if (novaOs && r.os) await notaNoHistorico(r.os.id, c, `Pelo WhatsApp, com confirmação na ${pelaPagina ? "tela" : "conversa"}.`);
    if (r.erro) {
      // Recusada: nada foi gravado. As fotos voltam, e a correção pela conversa monta outro cartão
      for (const f of d.fotos ?? []) await marcarFoto(c, f.id, { tipo: "foto", midiaId: f.midiaId });
      await fechar(c, { situacao: "RESPONDIDO", erro: r.erro.slice(0, 300), dados: json({ ...d, confirmadaEm: undefined, operacoes: undefined, fotos: undefined, envio: undefined }) });
      return { ok: false, status: 422, erro: [r.erro, ...Object.values(r.campos ?? {}).filter((x) => x && !r.erro!.includes(x))].join(" ") };
    }
    if (!r.enviada) { await fechar(c, { situacao: "AGUARDANDO", erro: "Envio interrompido." }); return { ok: false, status: 503, erro: MSG.falhou, deMomento: true }; }
    d = { ...d, envio, fotosForaDaOs: fora.length };
    const feito: FeitoIA = { texto: textoDoRegistro(d), href: `/ordens/${r.os!.id}`, linhas: d.linhas };
    await fechar(c, { situacao: "CONFIRMADO", feito: json(feito), dados: json(d) });
    return { ok: true, feito };
  } catch (e) {
    console.error("[whatsapp-comando] o serviço já feito não foi registrado:", e instanceof Error ? e.message : e);
    await fechar(c, { situacao: "AGUARDANDO", erro: (e instanceof Error ? e.message : "Falha").slice(0, 300) });
    return { ok: false, status: 503, erro: MSG.falhou, deMomento: true };
  }
}
