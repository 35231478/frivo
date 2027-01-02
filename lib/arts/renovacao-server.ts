/**
 * ARTs (anotações de 01/12, parte D3) — a renovação automática.
 *
 *  - O e-mail ao RT sai `artAvisoDias` antes do término (padrão 30) e o lembrete `artLembreteDias` antes (padrão 7),
 *    um de cada por ART individual ou por item da múltipla — nunca repetido (`ArtEnvio.chave`). Só com a renovação
 *    ligada na empresa. O RT é o da ART; senão, o do contrato; senão, o da empresa. Cópia ao escritório.
 *  - O e-mail traz os dados para emitir a nova (`linhasRenovacao`), o contrato vigente anexo (se há arquivo) e o
 *    link seguro, sem login, onde o RT manda a ART nova. O Frivo guarda, encerra a anterior e avisa o escritório.
 *  - Contrato sem vigência confirmada (parado, vencido ou terminando antes da ART): o escritório é avisado ANTES e o
 *    e-mail ao RT diz "aguardando renovação do contrato".
 *  - WhatsApp: o mesmo texto pronto, com o link, pelo botão da tela (wa.me) — também fica no histórico.
 */
import { chaveDoAlvo } from "@/lib/arts/sem-uso";
import { artsSemUso } from "@/lib/arts/sem-uso-server";
import { valorTotalDoContrato } from "@/lib/contratos/total-vigencia-server";
import { numeroArt } from "@/lib/arts/rotulo";
import { createHash, randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { filaDoDia } from "@/lib/rotinas/tempo";
import { enviarEmail } from "@/lib/email";
import { decodificarDataUrl, type ArquivoValidado } from "@/lib/anexos-server";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { camposDoArquivo, criarComArquivo, guardar, lerBytes } from "@/lib/arquivos/servidor";
import { diaCivilDeChave, diasAteDiaCivil } from "@/lib/fuso";
import { formatarCpfCnpj, formatarMoeda, LABELS_TIPO_EQUIPAMENTO, whatsappLink } from "@/lib/utils";
import {
  alvosDaArt, chaveEnvio, DIAS_DEPOIS_DO_TERMINO, etapaDevida, formatarTr, htmlRenovacao, objetoPadrao, textoDias, textoWhatsappRenovacao, totalTr,
  VALIDADE_LINK_DIAS, type AlvoArt, type DadosRenovacao, type RenovacaoInput,
} from "@/lib/arts/art";
import { configArt, ErroArt, espelhar } from "@/lib/arts/art-server";
import { plural } from "@/lib/texto/plural";
import { acertoNaRotina, falhaNaRotina, soAtivas } from "@/lib/rotinas/servidor";

const DIA_MS = 86_400_000;
const brData = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10).split("-").reverse().join("/") : null);
const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");
const baseUrl = () => (process.env.NEXTAUTH_URL || process.env.APP_URL || "").replace(/\/$/, "");
export const linkDoToken = (token: string) => `${baseUrl()}/art/${token}`;

function endereco(e: { logradouro?: string | null; endereco?: string | null; numero?: string | null; complemento?: string | null; bairro?: string | null; cidade?: string | null; estado?: string | null }) {
  const rua = [e.logradouro ?? e.endereco, e.numero].filter(Boolean).join(", ");
  const cidade = [e.cidade, e.estado].filter(Boolean).join("/");
  return [rua, e.complemento, e.bairro, cidade].filter((x) => x && String(x).trim()).join(" · ") || null;
}

const SELECT_CLIENTE = { nome: true, cpfCnpj: true, endereco: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true, cep: true } as const;

const STATUS_PARADO = ["SUSPENSO", "ENCERRADO", "CANCELADO", "VENCIDO"];

/** Tudo o que a renovação de um alvo precisa (dados do texto, RT, contrato anexo). null: alvo não existe nesta empresa */
export async function carregarAlvo(empresaId: string, alvo: Pick<AlvoArt, "artId" | "itemId">, agora = new Date()) {
  const art = await prisma.art.findFirst({
    where: { id: alvo.artId, empresaId },
    select: {
      id: true, numero: true, tipo: true, inicio: true, termino: true, encerradaEm: true, clienteId: true,
      cliente: { select: SELECT_CLIENTE },
      responsavelTecnico: { select: { ativo: true, nome: true, email: true, whatsapp: true, celular: true } },
      itens: {
        where: alvo.itemId ? { id: alvo.itemId } : { encerradoEm: null },
        select: {
          id: true, contratante: true, cliente: { select: SELECT_CLIENTE }, inicio: true, termino: true, encerradoEm: true, unidadeId: true,
          unidade: { select: { id: true, nome: true, logradouro: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true, cep: true } },
          contrato: {
            select: {
              id: true, empresaId: true, numero: true, status: true, dataInicio: true, dataFim: true, valorMensal: true, periodicidade: true, intervaloMeses: true, descricaoServicos: true,
              responsavelTecnico: { select: { ativo: true, nome: true, email: true, whatsapp: true, celular: true } },
              unidades: { select: { unidade: { select: { id: true, nome: true, logradouro: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true, cep: true } } } },
              anexos: { where: { categoria: "ASSINADO" }, orderBy: { criadoEm: "desc" }, take: 1, select: { nome: true, conteudo: true, tipo: true } },
            },
          },
        },
      },
    },
  });
  if (!art) return null;
  const item = alvo.itemId ? art.itens[0] ?? null : null;
  if (alvo.itemId && !item) return null;
  // O contratante é o cliente do item (a múltipla cobre vários); sem ele, o da ART
  const cliente = item?.cliente ?? art.cliente;
  const linhas = item ? [item] : art.itens;
  const contrato = linhas.find((i) => i.contrato)?.contrato ?? null;
  const locais = [...new Map([
    ...linhas.filter((i) => i.unidade).map((i) => [i.unidade!.id, i.unidade!] as const),
    ...(contrato?.unidades ?? []).map((u) => [u.unidade.id, u.unidade] as const),
  ]).values()];
  const local = locais.length === 1 ? locais[0] : null;

  const empresa = await prisma.empresa.findUnique({
    where: { id: empresaId },
    select: { nome: true, nomeFantasia: true, email: true, responsavelTecnico: { select: { ativo: true, nome: true, email: true, whatsapp: true, celular: true } } },
  });
  // O RT inativo (que saiu da empresa) não recebe a renovação, que leva dados do cliente e o contrato: vale o próximo
  const rt = [art.responsavelTecnico, contrato?.responsavelTecnico, empresa?.responsavelTecnico].find((x) => x?.ativo) ?? null;

  const equips = locais.length
    ? await prisma.equipamento.findMany({ where: { empresaId, unidadeId: { in: locais.map((l) => l.id) }, ativo: true }, select: { capacidade: true, tipo: true, tipoEquipamento: { select: { nome: true } } } })
    : [];
  const tr = totalTr(equips.map((e) => e.capacidade));
  const sistemas = [...new Set(equips.map((e) => e.tipoEquipamento?.nome ?? LABELS_TIPO_EQUIPAMENTO[e.tipo] ?? e.tipo))];
  const trTotal = equips.length && tr.tr > 0 ? `${formatarTr(tr.tr)}${tr.semCapacidade ? ` (${plural(tr.semCapacidade, "equipamento", "equipamentos")} sem capacidade em BTU/h ou TR)` : ""}` : null;

  const termino = item ? (item.termino ?? art.termino) : art.termino;
  const inicio = item ? (item.inicio ?? art.inicio) : art.inicio;
  // Contrato sem vigência confirmada: parado, vencido, ou terminando antes (ou no dia) do término da ART
  const aguardandoContrato = !!contrato && (STATUS_PARADO.includes(contrato.status) || (contrato.dataFim != null && (
    (diasAteDiaCivil(contrato.dataFim, agora) ?? 0) < 0 || (termino != null && contrato.dataFim.getTime() <= termino.getTime()))));
  const totalContrato = contrato ? await valorTotalDoContrato(prisma, contrato, agora) : null;
  const valorPeriodo = totalContrato != null ? formatarMoeda(totalContrato) : null;

  const base: Omit<DadosRenovacao, "link" | "validadeLink"> = {
    empresaNome: empresa ? nomeExibido(empresa) : "",
    rtNome: rt?.nome ?? null,
    origem: item && art.tipo === "MULTIPLA" ? "ITEM_MULTIPLA" : "INDIVIDUAL",
    artNumero: art.numero, artInicio: brData(inicio), artTermino: brData(termino), dias: diasAteDiaCivil(termino, agora),
    contratante: {
      nome: item?.contratante || cliente.nome,
      documento: cliente.cpfCnpj ? formatarCpfCnpj(cliente.cpfCnpj) : null,
      endereco: endereco(cliente), cep: cliente.cep,
    },
    local: local ? { nome: local.nome, endereco: endereco(local), cep: local.cep } : null,
    contrato: contrato ? {
      numero: contrato.numero,
      vigencia: `${brData(contrato.dataInicio)} a ${contrato.dataFim ? brData(contrato.dataFim) : "prazo indeterminado"}`,
      valorMensal: contrato.valorMensal != null ? formatarMoeda(Number(contrato.valorMensal)) : null, valorPeriodo,
    } : null,
    aguardandoContrato, trTotal, sistemas,
    objeto: contrato?.descricaoServicos?.trim()
      ? `${contrato.descricaoServicos.trim()}${sistemas.length ? ` Sistemas: ${sistemas.join(", ")}${trTotal ? `, ${trTotal}` : ""}.` : ""}`
      : objetoPadrao({ sistemas, trTotal, local: local?.nome ?? null, contrato: contrato?.numero ?? null }),
  };
  const anexo = contrato?.anexos[0];
  return {
    art, item, termino, dados: base, rt,
    contratoAnexo: anexo ? { nome: anexo.nome, conteudo: anexo.conteudo, tipo: anexo.tipo } : null,
  };
}

/** Um link novo de renovação (o token só vai no link; o banco guarda o hash). Vale VALIDADE_LINK_DIAS e ao menos 15 dias depois do término. */
export async function criarLinkRenovacao(empresaId: string, alvo: Pick<AlvoArt, "artId" | "itemId">, termino: Date | null, agora = new Date()) {
  const token = randomBytes(32).toString("base64url");
  const expiraEm = new Date(Math.max(agora.getTime() + VALIDADE_LINK_DIAS * DIA_MS, (termino?.getTime() ?? 0) + 15 * DIA_MS));
  await prisma.artRenovacao.create({ data: { empresaId, artId: alvo.artId, artItemId: alvo.itemId, tokenHash: hashToken(token), expiraEm } });
  return { token, link: linkDoToken(token), expiraEm, validade: brData(expiraEm)! };
}

/** O WhatsApp pronto para a tela: cria o link, devolve o wa.me e registra no histórico */
export async function whatsappDaRenovacao(empresaId: string, alvo: Pick<AlvoArt, "artId" | "itemId">, agora = new Date()) {
  const c = await carregarAlvo(empresaId, alvo, agora);
  if (!c || c.art.encerradaEm || c.item?.encerradoEm) throw new ErroArt("ART não encontrada (ou já encerrada).", 404);
  const l = await criarLinkRenovacao(empresaId, alvo, c.termino, agora);
  const texto = textoWhatsappRenovacao({ ...c.dados, link: l.link, validadeLink: l.validade });
  const fone = c.rt?.whatsapp || c.rt?.celular || null;
  await prisma.artEnvio.create({ data: { empresaId, artId: alvo.artId, artItemId: alvo.itemId, etapa: "LINK", canal: "WHATSAPP", para: fone ?? "(escolher o contato)", ok: true } });
  return { url: fone ? whatsappLink(fone, texto) : `https://wa.me/?text=${encodeURIComponent(texto)}`, texto, temTelefone: !!fone, rtNome: c.rt?.nome ?? null };
}

type Resumo = { empresas: number; enviados: number; falhas: number; escritorio: number };

/** Uma reserva parada há mais que isto é de uma rodada interrompida: a próxima rotina pode tentar de novo */
const RESERVA_VALE_MS = 60 * 60 * 1000;
const RESERVADO = "Envio em andamento.";

/** Grava o envio com a chave ANTES do e-mail sair. Devolve o id, ou null quando outra rodada já tem a chave. */
async function reservarEnvio(dados: Omit<Prisma.ArtEnvioUncheckedCreateInput, "chave" | "ok" | "erro">, chave: string | null): Promise<string | null> {
  if (chave) {
    await prisma.artEnvio.updateMany({
      where: { empresaId: dados.empresaId, chave, ok: false, erro: RESERVADO, criadoEm: { lt: new Date(Date.now() - RESERVA_VALE_MS) } },
      data: { chave: null, erro: "O envio foi interrompido." },
    });
  }
  try {
    return (await prisma.artEnvio.create({ data: { ...dados, chave, ok: false, erro: RESERVADO, criadoEm: new Date() }, select: { id: true } })).id;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return null;
    throw e;
  }
}

/** O resultado do envio. A falha solta a chave (fica no histórico e é tentada de novo amanhã), menos a do RT sem e-mail. */
async function concluirEnvio(id: string, ok: boolean, erro: string | null, manterChave = false) {
  await prisma.artEnvio.update({ where: { id }, data: { ok, erro, ...(ok || manterChave ? {} : { chave: null }) } });
}

/** Os e-mails devidos hoje de UMA empresa (só com a renovação ligada) */
export async function processarRenovacoesDaEmpresa(empresaId: string, agora = new Date()): Promise<Resumo> {
  const r: Resumo = { empresas: 1, enviados: 0, falhas: 0, escritorio: 0 };
  const cfg = await configArt(empresaId);
  if (!cfg.renovacaoAuto) return { ...r, empresas: 0 };
  const limite = new Date(agora.getTime() + (cfg.avisoDias + 1) * DIA_MS);
  const desde = new Date(agora.getTime() - (DIAS_DEPOIS_DO_TERMINO + 1) * DIA_MS);
  const arts = await prisma.art.findMany({
    where: { empresaId, encerradaEm: null, OR: [{ termino: { gte: desde, lte: limite } }, { tipo: "MULTIPLA" }] },
    select: { id: true, tipo: true, termino: true, encerradaEm: true, itens: { where: { encerradoEm: null }, select: { id: true, termino: true, encerradoEm: true } } },
  });
  // A ART (ou o item) que não cobre mais nenhum plano vigente não se renova: tem o próprio aviso
  const parados = arts.length ? await artsSemUso(empresaId, agora) : null;
  const empresaEmail = (await prisma.empresa.findUnique({ where: { id: empresaId }, select: { email: true } }))?.email ?? null;
  const escritorio = cfg.emailEscritorio || empresaEmail;

  for (const a of arts) {
    for (const alvo of alvosDaArt(a)) {
      if (parados?.has(chaveDoAlvo(alvo))) continue;
      const dias = diasAteDiaCivil(alvo.termino, agora);
      const feitas = await prisma.artEnvio.findMany({ where: { empresaId, chave: { startsWith: chaveEnvio(alvo, "") } }, select: { etapa: true, ok: true, chave: true } });
      const etapa = etapaDevida(dias, cfg, new Set(feitas.filter((f) => f.ok).map((f) => f.etapa)));
      if (!etapa) continue;
      const c = await carregarAlvo(empresaId, alvo, agora);
      if (!c) continue;
      const para = c.rt?.email?.trim() || null;
      // RT sem e-mail: fica registrado UMA vez por etapa (a pendência e o WhatsApp da tela cobrem); com o e-mail cadastrado, sai no dia seguinte
      const chaveSemEmail = `${chaveEnvio(alvo, etapa)}:SEM_EMAIL`;
      if (!para && feitas.some((f) => f.chave === chaveSemEmail)) continue;
      // O escritório primeiro, quando o contrato não tem a vigência confirmada (uma vez por alvo)
      if (c.dados.aguardandoContrato && !feitas.some((f) => f.ok && f.etapa === "ESCRITORIO_CONTRATO")) {
        const ok = await avisarEscritorio(empresaId, alvo, escritorio, "Contrato aguardando renovação: confirme a vigência antes de renovar a ART",
          c.dados, chaveEnvio(alvo, "ESCRITORIO_CONTRATO"), "ESCRITORIO_CONTRATO");
        if (ok) r.escritorio++;
      }
      // A etapa é reservada antes de enviar: duas rodadas ao mesmo tempo não mandam o mesmo e-mail
      const envio = {
        empresaId, artId: alvo.artId, artItemId: alvo.itemId, etapa, canal: "EMAIL", para, cc: escritorio && escritorio !== para ? escritorio : null,
      };
      const reservado = await reservarEnvio(envio, para ? chaveEnvio(alvo, etapa) : chaveSemEmail);
      if (!reservado) continue;
      let ok = false, erro: string | null = null;
      if (!para) erro = c.rt ? "O responsável técnico não tem e-mail cadastrado." : "Sem responsável técnico (na ART, no contrato e na empresa).";
      else {
        const l = await criarLinkRenovacao(empresaId, alvo, c.termino, agora);
        const dados = { ...c.dados, link: l.link, validadeLink: l.validade };
        const bytes = c.contratoAnexo ? await lerBytes({ conteudo: c.contratoAnexo.conteudo, tipo: c.contratoAnexo.tipo }) : null;
        const res = await enviarEmail(empresaId, {
          tipo: "ART_RENOVACAO", para, cc: escritorio && escritorio !== para ? [escritorio] : undefined, referenciaId: alvo.artId, referenciaTipo: "ART",
          variaveis: {
            rt_nome: c.rt?.nome ?? "", art_numero: numeroArt(c.art.numero), art_termino: dados.artTermino ?? "—", art_situacao: textoDias(dados.dias),
            cliente_nome: dados.contratante.nome, dados_art: htmlRenovacao(dados), link_renovacao: l.link, validade_link: l.validade,
          },
          anexos: bytes?.length ? [{ nome: c.contratoAnexo!.nome, conteudo: bytes }] : undefined,
        });
        ok = res.ok; erro = res.ok ? null : (res.erro ?? "Não foi possível enviar. Tente de novo.");
      }
      // A chave só no envio que deu certo: a falha fica no histórico e é tentada de novo amanhã
      await concluirEnvio(reservado, ok, erro, !para);
      if (ok) r.enviados++; else r.falhas++;
    }
  }
  return r;
}

async function avisarEscritorio(empresaId: string, alvo: Pick<AlvoArt, "artId" | "itemId">, para: string | null, mensagem: string,
  dados: Omit<DadosRenovacao, "link" | "validadeLink">, chave: string | null, etapa: string): Promise<boolean> {
  const reservado = await reservarEnvio({ empresaId, artId: alvo.artId, artItemId: alvo.itemId, etapa, canal: "EMAIL", para }, chave);
  if (!reservado) return false;
  let ok = false, erro: string | null = null;
  if (!para) erro = "Sem e-mail do escritório (Configurações › ARTs ou o e-mail da empresa).";
  else {
    const res = await enviarEmail(empresaId, {
      tipo: "ART_ESCRITORIO", para, referenciaId: alvo.artId, referenciaTipo: "ART",
      variaveis: {
        mensagem_escritorio: mensagem, art_numero: numeroArt(dados.artNumero), art_termino: dados.artTermino ?? "—",
        cliente_nome: dados.contratante.nome, dados_art: htmlRenovacao({ ...dados, link: "", validadeLink: "" }),
      },
    });
    ok = res.ok; erro = res.ok ? null : (res.erro ?? "Não foi possível enviar. Tente de novo.");
  }
  await concluirEnvio(reservado, ok, erro);
  return ok;
}

/** A rotina diária (cron): todas as empresas com a renovação ligada. Uma empresa com erro não para as outras. */
export async function processarRenovacoesArt(agora = new Date()): Promise<Resumo & { erros: number }> {
  const empresas = await prisma.configuracao.findMany({ where: { artRenovacaoAuto: true }, select: { empresaId: true } });
  const total = { empresas: 0, enviados: 0, falhas: 0, escritorio: 0, erros: 0 };
  // Rotinas: empresa inativa fica de fora; a falha da empresa fica registrada (aviso ao administrador)
  for (const empresaId of await filaDoDia(await soAtivas(empresas.map((e) => e.empresaId)))) {
    try {
      const r = await processarRenovacoesDaEmpresa(empresaId, agora);
      total.empresas += r.empresas; total.enviados += r.enviados; total.falhas += r.falhas; total.escritorio += r.escritorio;
      if (r.falhas > 0 && r.enviados === 0) await falhaNaRotina(empresaId, new Error(`${r.falhas} ${r.falhas === 1 ? "aviso de renovação não saiu" : "avisos de renovação não saíram"}.`));
      else await acertoNaRotina(empresaId);
    } catch (e) {
      total.erros++;
      console.error("[arts] renovação da empresa falhou", empresaId, e);
      await falhaNaRotina(empresaId, e);
    }
  }
  return total;
}

// ---------------------------------------------------------------------------------------------------------------
// O link público (o RT, sem login)

/** O link vale? Devolve o registro (só o desta ART/item). Recusado: 404 (não existe), 410 (venceu ou já usado). */
async function linkValido(token: string, agora = new Date()) {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) throw new ErroArt("Este link não está mais disponível. Peça um novo à empresa que o enviou.", 404);
  const r = await prisma.artRenovacao.findUnique({ where: { tokenHash: hashToken(token) }, select: { id: true, empresaId: true, artId: true, artItemId: true, expiraEm: true, usadoEm: true, novaArtId: true } });
  if (!r) throw new ErroArt("Este link não está mais disponível. Peça um novo à empresa que o enviou.", 404);
  if (r.usadoEm) throw new ErroArt("Esta ART já foi renovada por este link.", 410);
  if (r.expiraEm.getTime() < agora.getTime()) throw new ErroArt("Este link venceu. Peça um novo a quem enviou.", 410);
  return r;
}

/** O que a página do link mostra: só a ART (ou o item) deste link */
export async function abrirLinkRenovacao(token: string, agora = new Date()) {
  const r = await linkValido(token, agora);
  const c = await carregarAlvo(r.empresaId, { artId: r.artId, itemId: r.artItemId }, agora);
  if (!c || c.art.encerradaEm || c.item?.encerradoEm) throw new ErroArt("Esta ART já foi renovada ou encerrada.", 410);
  const empresa = await prisma.empresa.findUnique({ where: { id: r.empresaId }, select: { logo: true } });
  return { dados: { ...c.dados, link: "", validadeLink: brData(r.expiraEm)! }, logo: empresa?.logo ?? null };
}

/**
 * O RT mandou a ART nova: grava a ART (cliente, do item na múltipla; RT e itens da anterior), encerra a anterior (ou o item da múltipla),
 * leva os PMOCs e os espelhos para a nova, marca o link como usado e avisa o escritório. Tudo ou nada.
 */
export async function receberRenovacao(token: string, d: RenovacaoInput, arquivo: ArquivoValidado, agora = new Date()): Promise<{ numero: string; avisado: boolean }> {
  const r = await linkValido(token, agora);
  const antiga = await prisma.art.findFirst({
    where: { id: r.artId, empresaId: r.empresaId },
    select: { id: true, clienteId: true, numero: true, tipo: true, responsavelTecnicoId: true, registroRt: true, encerradaEm: true,
      itens: { where: r.artItemId ? { id: r.artItemId } : { encerradoEm: null }, select: { id: true, clienteId: true, contratoId: true, unidadeId: true, contratante: true, encerradoEm: true } } },
  });
  if (!antiga || antiga.encerradaEm || (r.artItemId && (!antiga.itens.length || antiga.itens[0].encerradoEm))) throw new ErroArt("Esta ART já foi renovada ou encerrada.", 410);
  const mesma = await prisma.art.findFirst({ where: { empresaId: r.empresaId, numero: d.numero }, select: { id: true } });
  if (mesma) throw new ErroArt("Este número de ART já está cadastrado. Confira o número da ART nova.", 409);

  const clienteId = (r.artItemId && antiga.itens[0].clienteId) || antiga.clienteId;
  const g = await guardar(r.empresaId, "art", decodificarDataUrl(arquivo.conteudo) ?? new Uint8Array(), arquivo.tipo);
  const nova = await criarComArquivo([g.ok ? g : null], () => prisma.$transaction(async (tx) => {
    // O link é usado uma vez só (corrida: quem marca primeiro leva)
    const marcou = await tx.artRenovacao.updateMany({ where: { id: r.id, usadoEm: null }, data: { usadoEm: agora } });
    if (!marcou.count) throw new ErroArt("Esta ART já foi renovada por este link.", 410);
    const n = await tx.art.create({ data: {
      empresaId: r.empresaId, clienteId, numero: d.numero, tipo: "INDIVIDUAL", responsavelTecnicoId: antiga.responsavelTecnicoId,
      registroRt: antiga.registroRt, inicio: diaCivilDeChave(d.inicio), termino: diaCivilDeChave(d.termino),
      arquivoNome: arquivo.nome.slice(0, 200), arquivoTipo: arquivo.tipo, arquivoTamanho: arquivo.tamanho, ...camposDoArquivo(g, arquivo.conteudo),
      observacao: `Renovação da ART ${antiga.numero}, recebida pelo link do responsável técnico.`,
    }, select: { id: true, numero: true } });
    for (const i of antiga.itens) {
      await tx.artItem.create({ data: { empresaId: r.empresaId, artId: n.id, clienteId, contratoId: i.contratoId, unidadeId: i.unidadeId, contratante: i.contratante } });
      await tx.artItem.update({ where: { id: i.id }, data: { encerradoEm: agora, substituidoPorArtId: n.id } });
    }
    if (!r.artItemId) {
      await tx.art.update({ where: { id: antiga.id }, data: { encerradaEm: agora, substituidaPorId: n.id } });
      await tx.pmoc.updateMany({ where: { empresaId: r.empresaId, artId: antiga.id }, data: { artId: n.id } });
    } else if (antiga.itens[0].contratoId) {
      // Na múltipla, só os planos do contrato renovado passam para a ART nova; os dos outros itens ficam
      await tx.pmoc.updateMany({ where: { empresaId: r.empresaId, artId: antiga.id, contratoId: antiga.itens[0].contratoId }, data: { artId: n.id } });
    }
    await tx.artRenovacao.update({ where: { id: r.id }, data: { novaArtId: n.id } });
    await tx.artEnvio.create({ data: { empresaId: r.empresaId, artId: antiga.id, artItemId: r.artItemId, etapa: "RENOVADA", canal: "LINK", para: `ART nova ${n.numero}`, ok: true } });
    await espelhar(tx, r.empresaId, n.id);
    return n;
  }));

  // O escritório fica sabendo (fora da transação: e-mail não desfaz a renovação)
  const cfg = await configArt(r.empresaId);
  const empresaEmail = (await prisma.empresa.findUnique({ where: { id: r.empresaId }, select: { email: true } }))?.email ?? null;
  const c = await carregarAlvo(r.empresaId, { artId: nova.id, itemId: null }, agora);
  const avisado = !!c && await avisarEscritorio(r.empresaId, { artId: antiga.id, itemId: r.artItemId }, cfg.emailEscritorio || empresaEmail,
    `ART nova recebida: ${numeroArt(nova.numero)} (substitui a ${numeroArt(antiga.numero)})`, c.dados, null, "RENOVADA_ESCRITORIO");
  return { numero: nova.numero, avisado };
}
