/**
 * FRIVO IA › MANUAIS DA EMPRESA: o servidor. Tudo filtrado pela empresa da sessão (empresa_id em cada tabela e em cada
 * consulta; o id de outra empresa responde como inexistente).
 *
 *  - enviarManual: o PDF (até 50 MB e 1000 páginas) ou o CSV de códigos (até 512 KB). O PDF é lido uma vez: as páginas
 *    saem do arquivo e os códigos saem da leitura pela IA conferida contra a página (lib/manuais/leitura-server). O
 *    custo de cada leitura é gravado no manual e em `ia_uso` (origem "manual"), só para o painel do dono do Frivo: a
 *    empresa não vê custo. O CSV não passa pela IA: custo zero. O mesmo PDF, na mesma marca e modelo, não entra de novo.
 *  - receberParte e concluirEnvio: o PDF grande sobe em partes ao armazenamento e é montado no fim.
 *  - perguntar: o equipamento (desta empresa) dá a marca e o modelo; a resposta é a linha da tabela ou o trecho literal
 *    da página, com o documento e a página. Nada é gerado: sem manual ou sem o assunto no manual, diz que não tem.
 */
import { prisma } from "@/lib/prisma";
import { armazenamentoLigado } from "@/lib/arquivos/armazenamento";
import { sha256Hex } from "@/lib/arquivos/chave";
import { apagarPartes, guardarParte, juntarPartes } from "@/lib/arquivos/partes";
import { camposDoArquivo, criarComArquivo, guardar, type LinhaArquivo } from "@/lib/arquivos/servidor";
import { identificarTipo, nomeSeguro } from "@/lib/anexos";
import { LIMITE_POR_HORA, perguntasNaUltimaHora } from "@/lib/ia/assistente";
import { avisarLimiteIa, conferirLimiteIa } from "@/lib/ia/limite-server";
import { ErroManual, lerManualPdf, type ClienteLeitura } from "@/lib/manuais/leitura-server";
import {
  BYTES_PARTE, ENVIO_VALIDO, MAX_BYTES_NO_BANCO, MAX_BYTES_PDF, MAX_BYTES_TABELA, MAX_PARTES, MAX_PERGUNTA, MSG, assuntoPerigoso, codigosDaPergunta, cortarTrecho, forcaDoModelo,
  hrefDaFonte, lerTabelaCsv, marcaCombina, normalizarCodigo, pontosDaPagina, posicaoDoCodigo, termosDaPergunta,
  textoDaTabela, trechoDaPagina, type Fonte, type RespostaCodigo, type RespostaManual, type RespostaTrecho,
} from "@/lib/manuais/regras";

export { ErroManual };

/** O limite de gasto da Frivo IA no mês (ou os pedidos do teste) para também a leitura do manual */
async function conferirLimite(empresaId: string) {
  const limite = await conferirLimiteIa(empresaId);
  if (limite) throw new ErroManual(limite, 429);
}

/** Uma tabela com várias marcas vira um manual por marca e modelo; acima disto, recusa */
const MAX_GRUPOS_TABELA = 40;
const MAX_CODIGOS = 6;
const MAX_TRECHOS = 3;
/** O manual de VRF tem centenas de páginas: gravadas em blocos */
const PAGINAS_POR_GRAVACAO = 200;

export interface EnvioManual {
  marca: string;
  modelo?: string | null;
  nome?: string | null;
  arquivo: { nome: string; bytes: Uint8Array };
}

export interface ManualNaLista {
  id: string; marca: string; modelo: string | null; tipo: "PDF" | "TABELA"; nome: string; arquivoNome: string;
  arquivoTamanho: number; paginas: number; codigos: number; situacao: string; criadoEm: string;
  criadoPor: string | null;
}

const limpar = (s: string | null | undefined, max: number) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** O tipo pelo conteúdo: PDF pela assinatura; CSV = texto (sem byte nulo) com extensão .csv/.txt */
function tipoDoEnvio(bytes: Uint8Array, nome: string): "PDF" | "TABELA" {
  const detectado = identificarTipo(bytes, nome);
  if (detectado === "application/pdf") return "PDF";
  if (/\.(xlsx?|ods)$/i.test(nome)) throw new ErroManual(MSG.planilha, 415);
  if (detectado || !/\.(csv|txt)$/i.test(nome) || bytes.subarray(0, 4096).includes(0)) throw new ErroManual(MSG.tipo, 415);
  return "TABELA";
}

const dataUrl = (tipo: string, bytes: Uint8Array) => `data:${tipo};base64,${Buffer.from(bytes).toString("base64")}`;

export interface ManualEnviado {
  manuais: ManualNaLista[]; descartados: number; avisoLeitura: "sem_ia" | "falhou" | null;
  /** O mesmo arquivo já estava na lista, na mesma marca e modelo: nada foi lido nem gravado de novo */
  repetido?: boolean;
}

/** Envia um manual (PDF) ou uma tabela de códigos (CSV). Devolve os manuais criados (a tabela pode virar vários). */
export async function enviarManual(
  empresaId: string, usuarioId: string, envio: EnvioManual, op: { cliente?: ClienteLeitura } = {},
): Promise<ManualEnviado> {
  const marca = limpar(envio.marca, 80);
  if (!marca) throw new ErroManual(MSG.marca, 400);
  const modelo = limpar(envio.modelo, 120) || null;
  const nomeArquivo = nomeSeguro(envio.arquivo.nome);
  const bytes = envio.arquivo.bytes;
  if (!bytes.length) throw new ErroManual("Arquivo vazio. Envie outro.", 400);
  const tipo = tipoDoEnvio(bytes, nomeArquivo);
  if (tipo === "PDF" && bytes.length > MAX_BYTES_PDF) throw new ErroManual(MSG.pdfGrande, 413);
  if (tipo === "TABELA" && bytes.length > MAX_BYTES_TABELA) throw new ErroManual(MSG.tabelaGrande, 413);
  const nome = limpar(envio.nome, 200) || nomeArquivo.replace(/\.(pdf|csv|txt)$/i, "");
  const mime = tipo === "PDF" ? "application/pdf" : "text/csv";

  if (tipo === "TABELA") {
    const lida = lerTabelaCsv(textoDaTabela(bytes));
    if (!lida.ok) throw new ErroManual(lida.erro, 422);
    // as linhas por marca e modelo (sem as colunas, vale o que foi informado no envio)
    const grupos = new Map<string, { marca: string; modelo: string | null; linhas: typeof lida.linhas }>();
    for (const l of lida.linhas) {
      const m = limpar(l.marca, 80) || marca;
      const mo = limpar(l.modelo, 120) || modelo;
      const chave = `${m.toLowerCase()}|${(mo ?? "").toLowerCase()}`;
      if (!grupos.has(chave)) grupos.set(chave, { marca: m, modelo: mo, linhas: [] });
      grupos.get(chave)!.linhas.push(l);
    }
    if (grupos.size > MAX_GRUPOS_TABELA) throw new ErroManual(`Tabela com mais de ${MAX_GRUPOS_TABELA} marcas e modelos. Divida o arquivo.`, 413);
    const g = await guardar(empresaId, "manual-equipamento", bytes, mime);
    const arquivo = { arquivoNome: nomeArquivo, arquivoTipo: mime, arquivoTamanho: bytes.length, ...camposDoArquivo(g, dataUrl(mime, bytes)) };
    const ids = await criarComArquivo([g.ok ? g : null], () => prisma.$transaction(async (tx) => {
      const out: string[] = [];
      for (const gr of grupos.values()) {
        const m = await tx.manualEquipamento.create({
          data: {
            empresaId, marca: gr.marca, modelo: gr.modelo, tipo, nome: grupos.size > 1 ? `${nome} (${gr.marca}${gr.modelo ? ` ${gr.modelo}` : ""})`.slice(0, 200) : nome,
            ...arquivo, codigos: gr.linhas.length, situacao: "PRONTO", criadoPorId: usuarioId,
          },
          select: { id: true },
        });
        await tx.manualCodigo.createMany({
          data: gr.linhas.map((l) => ({
            manualId: m.id, empresaId, codigo: normalizarCodigo(l.codigo), exibicao: l.codigo, descricao: l.descricao,
            causa: l.causa, solucao: l.solucao, pagina: l.linha,
          })),
        });
        out.push(m.id);
      }
      return out;
    }));
    return { manuais: await listarManuais(empresaId, { ids }), descartados: 0, avisoLeitura: null };
  }

  // a resposta perdida ou o envio em dobro: o mesmo arquivo, na mesma marca e modelo, já lido. Nada de ler e pagar de novo
  const jaTem = await prisma.manualEquipamento.findFirst({
    where: { empresaId, sha256: sha256Hex(bytes), marca, modelo, situacao: { not: "SO_TEXTO" } }, select: { id: true },
  });
  if (jaTem) return { manuais: await listarManuais(empresaId, { ids: [jaTem.id] }), descartados: 0, avisoLeitura: null, repetido: true };

  // PDF: a leitura (páginas sempre; códigos pela IA, conferidos) e o custo medido
  // o mesmo limite por hora das outras leituras com IA; a tabela CSV não passa por aqui (não usa a IA)
  if ((await perguntasNaUltimaHora(usuarioId)) >= LIMITE_POR_HORA) throw new ErroManual(MSG.limiteHora, 429);
  await conferirLimite(empresaId);
  const inicio = Date.now();
  const leitura = await lerManualPdf(bytes, op);
  const g = await guardar(empresaId, "manual-equipamento", bytes, mime);
  if (!g.ok && bytes.length > MAX_BYTES_NO_BANCO) throw new ErroManual(MSG.semArmazenamento, 503);
  const situacao = leitura.semIa || leitura.falha ? "SO_TEXTO" : leitura.codigos.length ? "PRONTO" : "SEM_CODIGOS";
  const id = await criarComArquivo([g.ok ? g : null], () => prisma.$transaction(async (tx) => {
    const m = await tx.manualEquipamento.create({
      data: {
        empresaId, marca, modelo, tipo, nome, arquivoNome: nomeArquivo, arquivoTipo: mime, arquivoTamanho: bytes.length,
        ...camposDoArquivo(g, g.ok ? "" : dataUrl(mime, bytes)), paginas: leitura.paginas.length, codigos: leitura.codigos.length, situacao,
        modeloIa: leitura.modelo, tokensEntrada: leitura.uso.entrada + leitura.uso.cacheLeitura + leitura.uso.cacheEscrita,
        tokensSaida: leitura.uso.saida, custoUsd: leitura.custoUsd, criadoPorId: usuarioId,
      },
      select: { id: true },
    });
    for (let i = 0; i < leitura.paginas.length; i += PAGINAS_POR_GRAVACAO) {
      await tx.manualPagina.createMany({
        data: leitura.paginas.slice(i, i + PAGINAS_POR_GRAVACAO).map((p) => ({ manualId: m.id, empresaId, pagina: p.pagina, texto: p.texto })),
      });
    }
    if (leitura.codigos.length) {
      await tx.manualCodigo.createMany({
        data: leitura.codigos.map((c) => ({
          manualId: m.id, empresaId, codigo: normalizarCodigo(c.codigo), exibicao: c.codigo, descricao: c.descricao,
          causa: c.causa, solucao: c.solucao, pagina: c.pagina,
        })),
      });
    }
    // o custo da leitura conta no uso da Frivo IA da empresa (Configurações › Frivo IA)
    if (leitura.modelo) {
      await tx.iaUso.create({
        data: {
          empresaId, usuarioId, modelo: leitura.modelo, pergunta: `Leitura do manual: ${nome}`.slice(0, 300), origem: "manual",
          tokensEntrada: leitura.uso.entrada, tokensSaida: leitura.uso.saida, tokensCacheLeitura: leitura.uso.cacheLeitura,
          tokensCacheEscrita: leitura.uso.cacheEscrita, custoUsd: leitura.custoUsd, sucesso: !leitura.falha,
          erro: leitura.falha ?? null, duracaoMs: Date.now() - inicio,
        },
      });
    }
    return m.id;
  }, { timeout: 60_000, maxWait: 10_000 }));
  if (leitura.modelo) await avisarLimiteIa(empresaId);
  return {
    manuais: await listarManuais(empresaId, { ids: [id] }),
    descartados: leitura.descartados,
    avisoLeitura: leitura.semIa ? "sem_ia" : leitura.falha ? "falhou" : null,
  };
}

/* ───────── O PDF grande, em partes ───────── */

/** O dono do envio entra na chave: a parte de uma pessoa ou empresa nunca se junta à de outra */
const idDoEnvio = (empresaId: string, usuarioId: string, envio: string) => `manual:${empresaId}:${usuarioId}:${envio}`;

function conferirEnvio(envio: string, partes: number) {
  if (!ENVIO_VALIDO.test(envio) || !Number.isInteger(partes) || partes < 1) throw new ErroManual("Dados inválidos. Confira os campos e tente de novo.", 400);
  if (partes > MAX_PARTES) throw new ErroManual(MSG.pdfGrande, 413);
}

/**
 * Uma parte do PDF (até 3 MB) direto para o armazenamento. A primeira confere o que faria o envio inteiro ser perdido:
 * o armazenamento ligado, o arquivo ser PDF e o limite de leituras por hora.
 */
export async function receberParte(empresaId: string, usuarioId: string, p: { envio: string; parte: number; partes: number; bytes: Uint8Array }): Promise<void> {
  conferirEnvio(p.envio, p.partes);
  if (!Number.isInteger(p.parte) || p.parte < 0 || p.parte >= p.partes) throw new ErroManual("Dados inválidos. Confira os campos e tente de novo.", 400);
  if (!p.bytes.length) throw new ErroManual("Arquivo vazio. Envie outro.", 400);
  if (p.bytes.length > BYTES_PARTE) throw new ErroManual(MSG.pdfGrande, 413);
  if (!(await armazenamentoLigado())) throw new ErroManual(MSG.semArmazenamento, 503);
  if (p.parte === 0) {
    if (identificarTipo(p.bytes) !== "application/pdf") throw new ErroManual(MSG.tipo, 415);
    if ((await perguntasNaUltimaHora(usuarioId)) >= LIMITE_POR_HORA) throw new ErroManual(MSG.limiteHora, 429);
    await conferirLimite(empresaId);
  }
  if (!(await guardarParte(empresaId, idDoEnvio(empresaId, usuarioId, p.envio), p.parte, p.bytes))) throw new ErroManual(MSG.semArmazenamento, 503);
}

/** Com todas as partes no armazenamento: monta o PDF, lê e grava. null: falta parte (o aparelho recomeça o envio) */
export async function concluirEnvio(
  empresaId: string, usuarioId: string, p: { envio: string; partes: number } & Omit<EnvioManual, "arquivo"> & { nomeArquivo: string }, op: { cliente?: ClienteLeitura } = {},
): Promise<ManualEnviado | null> {
  conferirEnvio(p.envio, p.partes);
  const dono = idDoEnvio(empresaId, usuarioId, p.envio);
  const bytes = await juntarPartes(empresaId, dono, p.partes);
  if (!bytes) return null;
  try {
    const r = await enviarManual(empresaId, usuarioId, { marca: p.marca, modelo: p.modelo, nome: p.nome, arquivo: { nome: p.nomeArquivo, bytes } }, op);
    await apagarPartes(empresaId, dono, p.partes);
    return r;
  } catch (e) {
    // recusa definitiva: as partes saem. Falha passageira: ficam, e "Tentar de novo" só repete esta conclusão
    if (e instanceof ErroManual && e.status < 500 && e.status !== 429) await apagarPartes(empresaId, dono, p.partes);
    throw e;
  }
}

/** Os manuais da empresa (por marca, os mais novos primeiro). O custo da leitura não sai daqui: é do painel do dono */
export async function listarManuais(empresaId: string, op: { ids?: string[] } = {}): Promise<ManualNaLista[]> {
  const linhas = await prisma.manualEquipamento.findMany({
    where: { empresaId, ...(op.ids ? { id: { in: op.ids } } : {}) },
    orderBy: [{ marca: "asc" }, { criadoEm: "desc" }],
    select: {
      id: true, marca: true, modelo: true, tipo: true, nome: true, arquivoNome: true, arquivoTamanho: true, paginas: true,
      codigos: true, situacao: true, criadoEm: true, criadoPorId: true,
    },
  });
  const pessoas = new Map((await prisma.usuario.findMany({
    where: { empresaId, id: { in: [...new Set(linhas.map((l) => l.criadoPorId).filter((x): x is string => !!x))] } },
    select: { id: true, nome: true },
  })).map((u) => [u.id, u.nome]));
  return linhas.map(({ criadoPorId, ...l }) => ({
    ...l, tipo: l.tipo === "TABELA" ? "TABELA" : "PDF", criadoEm: l.criadoEm.toISOString(),
    criadoPor: criadoPorId ? pessoas.get(criadoPorId) ?? null : null,
  }));
}

export async function excluirManual(empresaId: string, id: string): Promise<boolean> {
  const r = await prisma.manualEquipamento.deleteMany({ where: { id, empresaId } });
  return r.count > 0;
}

/** O arquivo para abrir (só desta empresa) */
export async function arquivoDoManual(empresaId: string, id: string): Promise<(LinhaArquivo & { nome: string; tamanho: number; tipoManual: "PDF" | "TABELA" }) | null> {
  const m = await prisma.manualEquipamento.findFirst({
    where: { id, empresaId },
    select: { arquivoNome: true, arquivoTipo: true, arquivoTamanho: true, conteudo: true, chaveArquivo: true, tipo: true },
  });
  if (!m) return null;
  return { nome: m.arquivoNome, tipo: m.arquivoTipo, tamanho: m.arquivoTamanho, conteudo: m.conteudo, chaveArquivo: m.chaveArquivo, tipoManual: m.tipo === "TABELA" ? "TABELA" : "PDF" };
}

/* ───────── A pergunta do técnico ───────── */

type ManualDaMarca = { id: string; nome: string; tipo: "PDF" | "TABELA"; forca: 0 | 1 | 2 };

/** Os manuais desta empresa que valem para a marca e o modelo (o modelo exato primeiro, depois a série, depois a marca) */
export async function manuaisDoEquipamento(empresaId: string, marca: string | null, modelo: string | null): Promise<ManualDaMarca[]> {
  if (!marca) return [];
  const todos = await prisma.manualEquipamento.findMany({
    where: { empresaId },
    select: { id: true, marca: true, modelo: true, nome: true, tipo: true, criadoEm: true },
    orderBy: { criadoEm: "desc" },
  });
  return todos
    .filter((m) => marcaCombina(m.marca, marca))
    .map((m) => ({ id: m.id, nome: m.nome, tipo: (m.tipo === "TABELA" ? "TABELA" : "PDF") as "PDF" | "TABELA", forca: forcaDoModelo(m.modelo, modelo) }))
    .filter((m): m is ManualDaMarca => m.forca !== null)
    .sort((a, b) => b.forca - a.forca)
    .slice(0, 12);
}

const fonte = (m: ManualDaMarca, pagina: number | null): Fonte => ({ manualId: m.id, nome: m.nome, tipo: m.tipo, pagina, href: hrefDaFonte(m.id, pagina, m.tipo) });

/** A resposta ao técnico, só do que está nos manuais desta empresa para a marca e o modelo do equipamento */
export async function perguntarAoManual(empresaId: string, equipamentoId: string, perguntaBruta: string): Promise<RespostaManual | null> {
  const eq = await prisma.equipamento.findFirst({ where: { id: equipamentoId, empresaId }, select: { marca: true, modelo: true } });
  if (!eq) return null;
  const pergunta = perguntaBruta.slice(0, MAX_PERGUNTA);
  const perigoso = assuntoPerigoso(pergunta);
  const base = { codigos: [] as RespostaCodigo[], trechos: [] as RespostaTrecho[], perigoso };
  const marca = limpar(eq.marca, 80);
  if (!marca) return { ...base, tipo: "sem_manual", mensagem: MSG.semMarca, manuais: [] };
  const manuais = await manuaisDoEquipamento(empresaId, marca, limpar(eq.modelo, 120) || null);
  if (!manuais.length) return { ...base, tipo: "sem_manual", mensagem: MSG.semManual, manuais: [] };
  const lista = manuais.map((m) => ({ id: m.id, nome: m.nome, href: hrefDaFonte(m.id, null, m.tipo) }));
  const porId = new Map(manuais.map((m) => [m.id, m]));
  const ids = manuais.map((m) => m.id);
  const ordem = (manualId: string) => ids.indexOf(manualId);

  // 1. O código citado ("E4 neste cassete"): a linha da tabela, depois o código no texto das páginas
  const codigos = codigosDaPergunta(pergunta);
  if (codigos.length) {
    const linhas = (await prisma.manualCodigo.findMany({
      where: { empresaId, manualId: { in: ids }, codigo: { in: codigos } },
      select: { manualId: true, exibicao: true, descricao: true, causa: true, solucao: true, pagina: true },
    })).sort((a, b) => ordem(a.manualId) - ordem(b.manualId) || (a.pagina ?? 0) - (b.pagina ?? 0)).slice(0, MAX_CODIGOS);
    if (linhas.length) {
      return {
        ...base, tipo: "codigo", mensagem: null, manuais: lista,
        codigos: linhas.map((l) => ({ codigo: l.exibicao, descricao: l.descricao, causa: l.causa, solucao: l.solucao, fonte: fonte(porId.get(l.manualId)!, l.pagina) })),
      };
    }
    const paginas = await prisma.manualPagina.findMany({
      where: { empresaId, manualId: { in: ids } }, select: { manualId: true, pagina: true, texto: true },
    });
    const achadas = paginas
      .map((p) => ({ p, pos: Math.min(...codigos.map((c) => { const i = posicaoDoCodigo(c, p.texto); return i < 0 ? Infinity : i; })) }))
      .filter((x) => Number.isFinite(x.pos))
      .sort((a, b) => ordem(a.p.manualId) - ordem(b.p.manualId) || a.p.pagina - b.p.pagina)
      .slice(0, MAX_TRECHOS);
    if (achadas.length) {
      return {
        ...base, tipo: "trecho", mensagem: null, manuais: lista,
        trechos: achadas.map(({ p, pos }) => ({ texto: cortarTrecho(p.texto, pos), fonte: fonte(porId.get(p.manualId)!, p.pagina) })),
      };
    }
    return { ...base, tipo: "nao_achou", mensagem: `${MSG.naoAchou.replace("isto", `o código ${codigos.join(", ")}`)}`, manuais: lista };
  }

  // 2. O assunto ("limpeza do filtro"): as páginas com mais palavras da pergunta, e as linhas da tabela que falam disso
  const termos = termosDaPergunta(pergunta);
  if (!termos.length) return { ...base, tipo: "nao_achou", mensagem: MSG.perguntaVazia, manuais: lista };
  const [paginas, linhasTabela] = await Promise.all([
    prisma.manualPagina.findMany({ where: { empresaId, manualId: { in: ids } }, select: { manualId: true, pagina: true, texto: true } }),
    prisma.manualCodigo.findMany({
      where: { empresaId, manualId: { in: ids } },
      select: { manualId: true, exibicao: true, descricao: true, causa: true, solucao: true, pagina: true },
    }),
  ]);
  const trechos = paginas
    .map((p) => ({ p, pontos: pontosDaPagina(p.texto, termos) }))
    .filter((x) => x.pontos > 0)
    .sort((a, b) => b.pontos - a.pontos || ordem(a.p.manualId) - ordem(b.p.manualId) || a.p.pagina - b.p.pagina)
    .slice(0, MAX_TRECHOS)
    .map(({ p }) => ({ texto: trechoDaPagina(p.texto, termos), fonte: fonte(porId.get(p.manualId)!, p.pagina) }));
  const doTexto = linhasTabela
    .filter((l) => porId.get(l.manualId)?.tipo === "TABELA")
    .map((l) => ({ l, pontos: pontosDaPagina(`${l.descricao} ${l.causa ?? ""} ${l.solucao ?? ""}`, termos) }))
    .filter((x) => x.pontos > 0)
    .sort((a, b) => b.pontos - a.pontos || ordem(a.l.manualId) - ordem(b.l.manualId))
    .slice(0, MAX_CODIGOS)
    .map(({ l }) => ({ codigo: l.exibicao, descricao: l.descricao, causa: l.causa, solucao: l.solucao, fonte: fonte(porId.get(l.manualId)!, l.pagina) }));
  if (!trechos.length && !doTexto.length) return { ...base, tipo: "nao_achou", mensagem: MSG.naoAchou, manuais: lista };
  return { ...base, tipo: doTexto.length && !trechos.length ? "codigo" : "trecho", mensagem: null, manuais: lista, codigos: doTexto, trechos };
}
