/**
 * ARQUIVOS FORA DO BANCO — gravar, conferir, ler e entregar (Fase 1: gravar fora, ler dos dois).
 *
 * Gravação nova (`guardar` + `criarComArquivo`):
 *   1. envia o arquivo ao armazenamento com uma chave nova (empresa no caminho, nome não adivinhável);
 *   2. confere: lê de volta e compara o TAMANHO e o SHA-256;
 *   3. só então cria a linha no banco com a chave e SEM conteúdo.
 *   Se o armazenamento está DESLIGADO (sem a variável de ambiente) ou FALHA em qualquer passo: o arquivo vai para o
 *   banco como sempre e a linha fica marcada `arquivoPendente` — a pessoa nunca perde a foto. Se o banco falhar depois
 *   do envio, o arquivo enviado (que nunca foi referenciado) é apagado: não sobra arquivo órfão nem linha sem arquivo.
 *
 * Leitura: com chave, do armazenamento (pelas MESMAS rotas de hoje, que já conferiram a permissão); sem chave, o
 * `conteudo`, como hoje.
 */
import { prisma } from "@/lib/prisma";
import { decodificarDataUrl, respostaAnexo } from "@/lib/anexos-server";
import { armazenamento } from "@/lib/arquivos/armazenamento";
import { chaveDaEmpresa, dataUrlDe, novaChave, sha256Hex, type TipoArquivo } from "@/lib/arquivos/chave";
import { fotoDaChave } from "@/lib/arquivos/foto-equipamento-ref";
import { reduzirMiniatura } from "@/lib/arquivos/foto-reduzir";

/** Validade do endereço assinado: poucos minutos */
export const VALIDADE_ENDERECO_MS = 5 * 60_000;
/** Miniaturas não mudam nunca (a chave é nova a cada arquivo): cache longo */
export const CACHE_MINIATURA_SEGUNDOS = 365 * 24 * 3600;
/** Foto/anexo cujo conteúdo não muda depois de gravado (o id muda se trocar): 30 dias no navegador */
export const CACHE_ARQUIVO_FIXO_SEGUNDOS = 30 * 24 * 3600;
/** Acima disto a rota não repassa o arquivo (limite de resposta da hospedagem): manda ao endereço assinado */
export const LIMITE_REPASSAR_BYTES = 4 * 1024 * 1024;
/** Foto até este peso vai inteira para a grade: reduzir não compensa */
const PESO_SEM_MINIATURA = 40 * 1024;

export type Guardado = { chave: string; sha256: string; tamanho: number };
export type ResultadoGuardar = ({ ok: true } & Guardado) | { ok: false; motivo: "desligado" | "falhou" };

/** Envia e confere (tamanho + sha256 lidos de volta). Qualquer falha: apaga o que enviou e devolve `ok: false`. */
export async function guardar(empresaId: string, tipo: TipoArquivo, bytes: Uint8Array, mime: string, op?: { cacheSegundos?: number }): Promise<ResultadoGuardar> {
  const a = await armazenamento();
  if (!a) return { ok: false, motivo: "desligado" };
  const chave = novaChave(empresaId, tipo, mime);
  const sha = sha256Hex(bytes);
  try {
    await a.gravar(chave, bytes, mime, op);
    const volta = await a.ler(chave);
    if (!volta || volta.length !== bytes.length || sha256Hex(volta) !== sha) throw new Error("O arquivo não pôde ser conferido. Envie de novo.");
    return { ok: true, chave, sha256: sha, tamanho: bytes.length };
  } catch {
    // Nunca referenciado (a linha ainda não existe): pode apagar
    await a.apagar(chave).catch(() => {});
    return { ok: false, motivo: "falhou" };
  }
}

/** Alguma linha aponta para esta chave? */
async function chaveReferenciada(chave: string): Promise<boolean> {
  const [anexos, fotos, laudos, trocados, documentosObra, equipamentos, imagensAnotacao, midiasWhatsapp, fotosAtendimento, pdfsRelatorio, pdfsRelatorioOs, assinaturasHistorico, assinaturasAtuais, documentosEmpresa, editais, documentosIaOrcamento, documentosFila, excluidos, fotosProduto, manuais, empenhos] = await Promise.all([
    prisma.osAnexo.count({ where: { chaveArquivo: chave } }),
    prisma.osComentarioFoto.count({ where: { OR: [{ chaveArquivo: chave }, { chaveMiniatura: chave }] } }),
    // PMOC PR C: o arquivo do laudo da qualidade do ar
    prisma.laudoQualidadeAr.count({ where: { chaveArquivo: chave } }),
    // e o arquivo antigo do laudo, guardado na trilha quando foi trocado
    prisma.laudoQualidadeArHistorico.count({ where: { chaveArquivo: chave } }),
    // Projetos O-1: o documento da obra (o substituído continua guardado na própria linha)
    prisma.projetoDocumento.count({ where: { chaveArquivo: chave } }),
    // A foto do equipamento: a referência "arquivo:<chave>" dentro da lista de fotos
    // (item 12, A30+A31: ou dentro da lista de fotos da unidade externa)
    prisma.equipamento.count({ where: { OR: [{ fotos: { has: fotoDaChave(chave) } }, { externaFotos: { has: fotoDaChave(chave) } }] } }),
    // Anotações 02/12: a imagem anexada à anotação interna
    prisma.anotacaoImagem.count({ where: { chaveArquivo: chave } }),
    // Atendimento WhatsApp: a mídia da conversa
    prisma.whatsappMensagem.count({ where: { chaveArquivo: chave } }),
    // R1: a foto do atendimento e a miniatura dela
    prisma.fotoAtendimento.count({ where: { OR: [{ chaveArquivo: chave }, { chaveMiniatura: chave }] } }),
    // R1: o PDF do relatório da atividade (o anterior deixa de ser referenciado quando o conteúdo muda)
    prisma.relatorioPdf.count({ where: { chaveArquivo: chave } }),
    // Relatório único (e): o PDF do relatório da OS. Antes do SQL rodar, a tabela não existe: nada aponta para a chave
    prisma.relatorioOsPdf.count({ where: { chaveArquivo: chave } }).catch(() => 0),
    // R1 "Executado por": a assinatura do colaborador (a atual e as do histórico, que relatório antigo usa)
    prisma.tecnicoAssinatura.count({ where: { chave } }),
    prisma.tecnico.count({ where: { assinaturaChave: chave } }),
    // Licitações, fase 1: o arquivo do documento da empresa (o anterior, já renovado, continua guardado na própria linha)
    prisma.documentoEmpresa.count({ where: { chaveArquivo: chave } }),
    // Licitações, fase 1: o PDF do edital no cartão
    // (e o termo aditivo ou a apostila do contrato público)
    Promise.all([prisma.licitacao.count({ where: { chaveArquivo: chave } }), prisma.contratoAditivo.count({ where: { chaveArquivo: chave } })]).then(([a, b]) => a + b),
    // Frivo IA, Fase 3: o documento do "Elaborar com a IA" no orçamento
    prisma.orcamentoIaDocumento.count({ where: { chaveArquivo: chave } }),
    // Importações: o arquivo da fila (o mesmo vira o anexo da conta a pagar). Antes do SQL rodar, a tabela não existe
    prisma.documentoImportado.count({ where: { chaveArquivo: chave } }).catch(() => 0),
    // Anexo excluído que ainda pode ser recuperado. Antes do SQL rodar, a tabela não existe: nada aponta para a chave
    prisma.anexoExcluido.count({ where: { chaveArquivo: chave } }).catch((e) => { if (e?.code === "P2021") return 0; throw e; }),
    // A foto do produto. Antes do SQL rodar, a tabela não existe: nada aponta para a chave
    prisma.produtoFoto.count({ where: { chaveArquivo: chave } }).catch((e) => { if (e?.code === "P2021") return 0; throw e; }),
    // Frivo IA, manuais: o PDF do manual ou a tabela de códigos
    prisma.manualEquipamento.count({ where: { chaveArquivo: chave } }),
    // Contrato público: a nota de empenho
    prisma.contratoEmpenho.count({ where: { chaveArquivo: chave } }),
  ]);
  return anexos + fotos + laudos + trocados + documentosObra + equipamentos + imagensAnotacao + midiasWhatsapp + fotosAtendimento + pdfsRelatorio + pdfsRelatorioOs + assinaturasHistorico + assinaturasAtuais + documentosEmpresa + editais + documentosIaOrcamento + documentosFila + excluidos + fotosProduto + manuais + empenhos > 0;
}

/** Apaga o arquivo SÓ se nenhuma linha do banco aponta para ele (o que já foi referenciado nunca se apaga aqui) */
export async function apagarNuncaReferenciado(chave: string): Promise<boolean> {
  const a = await armazenamento();
  if (!a || (await chaveReferenciada(chave))) return false;
  await a.apagar(chave).catch(() => {});
  return true;
}

/**
 * Cria a linha que referencia os arquivos já guardados. Se criar falhar (ou a transação desfizer), os arquivos
 * enviados — que nunca chegaram a ser referenciados — são apagados, e o erro segue para quem chamou.
 */
export async function criarComArquivo<T>(guardados: (Guardado | null | undefined)[], criar: () => Promise<T>): Promise<T> {
  try {
    return await criar();
  } catch (e) {
    for (const g of guardados) if (g) await apagarNuncaReferenciado(g.chave);
    throw e;
  }
}

/** Os campos da linha para um arquivo: com chave (e sem conteúdo) quando guardou; no banco e pendente quando não */
export function camposDoArquivo(g: ResultadoGuardar, conteudoDataUrl: string): { conteudo: string; chaveArquivo: string | null; sha256: string | null; arquivoPendente: boolean } {
  return g.ok
    ? { conteudo: "", chaveArquivo: g.chave, sha256: g.sha256, arquivoPendente: false }
    : { conteudo: conteudoDataUrl, chaveArquivo: null, sha256: null, arquivoPendente: true };
}

/**
 * Vários anexos já validados (data URL) de uma vez, para quem cria as linhas aninhadas (chamado do portal e do QR):
 * guarda cada um e devolve as linhas prontas (com chave e sem conteúdo, ou no banco e pendentes) e o que foi guardado
 * — para passar a `criarComArquivo`, que apaga tudo se a criação falhar.
 */
export async function prepararAnexos<T extends { tipo: string; conteudo: string }>(empresaId: string, arquivos: T[]) {
  const gs = await Promise.all(arquivos.map((a) => guardar(empresaId, "os-anexo", decodificarDataUrl(a.conteudo) ?? new Uint8Array(), a.tipo)));
  return {
    guardados: gs.map((g) => (g.ok ? g : null)),
    linhas: arquivos.map((a, i) => ({ ...a, ...camposDoArquivo(gs[i], a.conteudo) })),
  };
}

/** O que a leitura precisa da linha */
export type LinhaArquivo = { conteudo: string; chaveArquivo?: string | null; tipo?: string | null };

/** Os bytes do arquivo (do armazenamento, se tem chave; do banco, se não). null: indisponível agora */
export async function lerBytes(l: LinhaArquivo): Promise<Uint8Array | null> {
  if (l.chaveArquivo) {
    const a = await armazenamento();
    if (!a) return null;
    try { return await a.ler(l.chaveArquivo); } catch { return null; }
  }
  const m = /^data:[^;,]*(?:;[^;,]*)*;base64,([\s\S]*)$/.exec(l.conteudo ?? "");
  return m ? new Uint8Array(Buffer.from(m[1], "base64")) : l.conteudo ? new Uint8Array(Buffer.from(l.conteudo, "base64")) : null;
}

/**
 * O arquivo como data URL (o formato que o resto do sistema usa: PDF do relatório, documento da proposta, IA…).
 * Sem chave, é o `conteudo` de sempre. Com chave, lê do armazenamento; indisponível → null.
 */
export async function conteudoComoDataUrl(l: LinhaArquivo): Promise<string | null> {
  if (!l.chaveArquivo) return l.conteudo || null;
  const bytes = await lerBytes(l);
  return bytes ? dataUrlDe(l.tipo || "application/octet-stream", bytes) : null;
}

/** Preenche `conteudo` das linhas com chave (para quem consome data URL); as indisponíveis ficam de fora */
export async function comConteudo<T extends LinhaArquivo>(linhas: T[]): Promise<T[]> {
  const prontas = await Promise.all(linhas.map(async (l) => {
    if (!l.chaveArquivo) return l;
    const c = await conteudoComoDataUrl(l);
    return c ? { ...l, conteudo: c } : null;
  }));
  return prontas.filter((l): l is Awaited<T> => !!l) as T[];
}

/** Endereço assinado de leitura, só para chave DESTA empresa, válido por poucos minutos */
export async function enderecoAssinado(empresaId: string, chave: string, agoraMs: number = Date.now()): Promise<string | null> {
  if (!chaveDaEmpresa(chave, empresaId)) return null;
  const a = await armazenamento();
  if (!a) return null;
  try { return await a.enderecoAssinado(chave, agoraMs + VALIDADE_ENDERECO_MS); } catch { return null; }
}

export const MSG_INDISPONIVEL = "Arquivo indisponível no momento. Tente de novo em instantes.";

/**
 * A resposta da rota que JÁ conferiu a permissão: sem chave, o arquivo do banco (como hoje); com chave, repassa o
 * arquivo com os mesmos cabeçalhos de segurança (tipo pelos bytes, nosniff, sandbox) — e, se passar do limite de
 * resposta, manda ao endereço assinado de poucos minutos. Chave de outra empresa: 404.
 */
export async function respostaDoArquivo(empresaId: string, l: LinhaArquivo & { nome: string; tamanho?: number | null }, inline: boolean, op?: { cacheSegundos?: number; miniatura?: boolean }): Promise<Response> {
  // A grade pede a miniatura (~320 px): 30 fotos de 4 MB pesavam 120 MB na abertura da tela
  if (op?.miniatura && l.tipo?.startsWith("image/") && (l.tamanho ?? 0) > PESO_SEM_MINIATURA && (!l.chaveArquivo || chaveDaEmpresa(l.chaveArquivo, empresaId))) {
    const bytes = await lerBytes(l);
    const mini = bytes && await reduzirMiniatura(bytes);
    if (mini) {
      return new Response(Buffer.from(mini), { headers: {
        "Content-Type": "image/jpeg", "Content-Length": String(mini.length), "Content-Disposition": "inline", "X-Content-Type-Options": "nosniff",
        "Cache-Control": `private, max-age=${CACHE_ARQUIVO_FIXO_SEGUNDOS}, immutable`, "Content-Security-Policy": "default-src 'none'; sandbox",
      } });
    }
  }
  if (!l.chaveArquivo) {
    // Arquivo ainda no banco: o conteúdo de um id não muda, então o navegador também guarda (antes, cada visita relia
    // a foto inteira do banco)
    const r = respostaAnexo({ nome: l.nome, conteudo: l.conteudo }, inline);
    if (op?.cacheSegundos) r.headers.set("Cache-Control", `private, max-age=${op.cacheSegundos}, immutable`);
    return r;
  }
  if (!chaveDaEmpresa(l.chaveArquivo, empresaId)) return Response.json({ erro: "Arquivo não encontrado. Atualize a página." }, { status: 404 });
  // Vídeo vai sempre pelo endereço assinado: o iPhone só toca com leitura por faixa (Range), que o repasse não faz
  if ((l.tamanho ?? 0) > LIMITE_REPASSAR_BYTES || l.tipo?.startsWith("video/")) {
    const url = await enderecoAssinado(empresaId, l.chaveArquivo);
    return url ? new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "private, no-store" } }) : Response.json({ erro: MSG_INDISPONIVEL }, { status: 503 });
  }
  const bytes = await lerBytes(l);
  if (!bytes) return Response.json({ erro: MSG_INDISPONIVEL }, { status: 503 });
  const r = respostaAnexo({ nome: l.nome, conteudo: dataUrlDe(l.tipo || "application/octet-stream", bytes) }, inline);
  if (op?.cacheSegundos) r.headers.set("Cache-Control", `private, max-age=${op.cacheSegundos}, immutable`);
  return r;
}
