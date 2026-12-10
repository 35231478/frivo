/**
 * O PDF DO RELATÓRIO DA ATIVIDADE guardado e entregue (teste de campo 05/12, PR R1). Servidor.
 *
 * Com o armazenamento de arquivos LIGADO, o PDF é gerado uma vez, GRAVADO no armazenamento (chave "relatorio-pdf",
 * privada) e registrado em relatorio_pdfs com a VERSÃO do conteúdo (o sha256 do que entra no PDF: dados, fotos,
 * respostas, aceite, e a versão do gerador). O próximo pedido com a mesma versão recebe o arquivo guardado, sem gerar
 * de novo; mudou o conteúdo, gera outro, troca a chave na linha e apaga o anterior (que deixou de ser referenciado).
 * Dois pedidos ao mesmo tempo: a troca é condicional (só quem viu a chave atual troca); quem perdeu apaga o que
 * gravou. Nenhum arquivo fica órfão.
 *   - até o limite de resposta (LIMITE_REPASSAR_BYTES), os bytes vão na própria resposta, com o nome do relatório;
 *   - acima, vão em FLUXO pelo NOSSO domínio, com o tamanho (Content-Length): o celular mostra o progresso e o cliente
 *     nunca vê o endereço do armazenamento. O endereço assinado de poucos minutos (302) fica só de reserva, quando a
 *     leitura do arquivo guardado falha.
 * DESLIGADO (local, CI) ou com FALHA: o PDF vai direto na resposta, como antes, e aí o teto é o tamanho da resposta
 * (fotos reduzidas até MAX_BYTES_FOTOS, divisão justa e o aviso no topo do PDF).
 */
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { armazenamento } from "@/lib/arquivos/armazenamento";
import { chaveDaEmpresa } from "@/lib/arquivos/chave";
import { apagarNuncaReferenciado, enderecoAssinado, guardar, LIMITE_REPASSAR_BYTES, type Guardado } from "@/lib/arquivos/servidor";
import { gerarRelatorioAtividadePdf, MAX_BYTES_FOTOS, MAX_FOTOS_PDF, nomeArquivoRelatorio, type DadosRelatorioAtividadePdf } from "@/lib/relatorio-atividade-pdf";
import type { FotoRelatorio } from "@/lib/relatorio-os/dados";
import { linkRelatorioAtividade } from "@/lib/relatorio-atividade-link";
import type { carregarAtividade } from "@/lib/relatorio-server";

/**
 * Muda quando o desenho do PDF muda: os PDFs guardados com a versão anterior são gerados de novo.
 * r1-2: fotos de 600 px e qualidade ~60 (o PDF de 215 fotos tinha 7,2 MB).
 * r4-2: o conteúdo do R4 (resumo organizado, cabeçalho do equipamento com miniatura) sobre as fotos leves do r1-2.
 * rel-cliente-1: a revisão do relatório ao cliente (REL-4453), erros e excesso. rel-cliente-2: o que faltava (produto
 * aplicado, conclusão automática, contrato, QR na tabela e o "Responsável técnico" no lugar da rubrica). rel-cliente-3:
 * "Quem atendeu" com a foto de perfil, o nome e a função de cada presente (anotação 07/12).
 */
export const VERSAO_GERADOR = "rel-cliente-3";

type DadosAtividade = NonNullable<Awaited<ReturnType<typeof carregarAtividade>>>;

/**
 * Só o que o PDF usa (a atividade carregada traz muito mais: token, datas de alteração, as fotos de novo). É também o
 * que entra na versão: mudar outra coisa da atividade não gera o PDF de novo.
 */
export function entradaDoPdf(d: DadosAtividade, geradoEm: Date = new Date(), /** R4: a base pública ("https://app...") do link que vira o QR */ urlBase: string | null = null): DadosRelatorioAtividadePdf {
  const { empresa: e, os, atividade: a } = d;
  return {
    empresa: { nome: e.nome, nomeFantasia: e.nomeFantasia, cnpj: e.cnpj, telefone: e.telefone, email: e.email },
    os: {
      numero: os.numero, criadoEm: os.criadoEm, dataConclusao: os.dataConclusao, cliente: { nome: os.cliente.nome, nomeFantasia: os.cliente.nomeFantasia }, unidade: os.unidade ? { nome: os.unidade.nome } : null,
      // R15: o contrato e o plano PMOC (com a ART e o RT), como na página
      contrato: os.contrato, pmoc: os.pmoc,
    },
    atividade: {
      titulo: a.titulo, tipoOs: a.tipoOs ? { nome: a.tipoOs.nome } : null, tecnico: a.tecnico ? { nome: a.tecnico.nome } : null,
      tecnicosEquipe: a.tecnicosEquipe.map((t) => ({ tecnico: { nome: t.tecnico.nome } })),
      dataAgendada: a.dataAgendada, duracaoMin: a.duracaoMin, concluidaEm: a.concluidaEm, observacao: a.observacao, relatorioTexto: a.relatorioTexto, resumo: a.resumo,
    },
    equipamentos: d.equipamentos, adicionais: d.adicionais, fotosServico: d.fotosServico, materiais: d.materiais, aceite: d.aceite, numero: d.numero, geradoEm,
    // R4: o mesmo conteúdo da página (título, localização, horas reais, resumo, seções do modelo, conclusão) e a verificação
    conteudo: d.conteudo,
    verificacao: { codigo: d.verificacao.codigo, url: urlBase ? `${urlBase.replace(/\/$/, "")}${linkRelatorioAtividade(a)}` : null },
  };
}

/**
 * A versão do conteúdo: o sha256 de tudo que entra no PDF (menos a hora da emissão) e da versão do gerador.
 * FOTOS FORA DO BANCO (b): a rota calcula a versão com as fotos POR REFERÊNCIA (o id de cada foto, a legenda, o
 * momento; o arquivo de um id nunca muda), sem ler nenhuma foto; `extra` leva o que pode mudar sob o mesmo id (a capa
 * do cadastro do equipamento: assinaturaDasCapas).
 */
export function versaoDoPdf(x: DadosRelatorioAtividadePdf, extra = ""): string {
  const { geradoEm: _emissao, ...conteudo } = x;
  return createHash("sha256").update(VERSAO_GERADOR).update(JSON.stringify(conteudo)).update(extra).digest("hex");
}

/**
 * A capa do cadastro de cada equipamento (equipamentos.fotos[1]) pode ser trocada sem mudar o id do equipamento: a
 * versão leva o md5 dela, calculado NO BANCO (a foto não sai do banco).
 */
export async function assinaturaDasCapas(empresaId: string, blocos: { id: string }[]): Promise<string> {
  const ids = blocos.map((b) => b.id);
  if (!ids.length) return "";
  const linhas = await prisma.$queryRaw<{ id: string; h: string | null }[]>`
    SELECT id, md5(fotos[1]) AS h FROM equipamentos WHERE empresa_id = ${empresaId} AND id = ANY(${ids}) AND cardinality(fotos) > 0 ORDER BY id`;
  return linhas.map((l) => `${l.id}:${l.h ?? ""}`).join(",");
}

/**
 * O pedido do PDF: a versão (calculada sem as fotos) e como montar a entrada COMPLETA (com as fotos), que só é lida
 * quando o PDF precisa ser gerado. O PDF guardado da mesma versão sai sem ler nenhuma foto.
 */
export type PedidoPdf = { versao: string; entrada: () => Promise<DadosRelatorioAtividadePdf> };

/**
 * O que a rota entrega: os bytes (até o limite de resposta), o FLUXO com o tamanho (acima dele, pelo nosso domínio)
 * ou, só de reserva, o endereço assinado do arquivo guardado
 */
export type EntregaPdf =
  | { tipo: "bytes"; bytes: Uint8Array; nomeArquivo: string }
  | { tipo: "fluxo"; fluxo: ReadableStream<Uint8Array>; tamanho: number; nomeArquivo: string }
  | { tipo: "endereco"; url: string };

/** Pedaços do fluxo feito de bytes já na memória */
const PEDACO_FLUXO = 256 * 1024;

/** Os bytes em fluxo, em pedaços (a resposta em fluxo não tem o teto de tamanho da resposta comum) */
export function fluxoDeBytes(bytes: Uint8Array): ReadableStream<Uint8Array> {
  let i = 0;
  return new ReadableStream<Uint8Array>({
    pull(c) {
      if (i >= bytes.length) return c.close();
      c.enqueue(bytes.subarray(i, i + PEDACO_FLUXO));
      i += PEDACO_FLUXO;
    },
  });
}

/** Os bytes recém-gerados: na resposta até o limite; acima, em fluxo */
const entregaDeBytes = (bytes: Uint8Array, nomeArquivo: string): EntregaPdf =>
  bytes.length <= LIMITE_REPASSAR_BYTES ? { tipo: "bytes", bytes, nomeArquivo } : { tipo: "fluxo", fluxo: fluxoDeBytes(bytes), tamanho: bytes.length, nomeArquivo };

type LinhaPdf = { id: string; chaveArquivo: string; versao: string; tamanho: number };

/**
 * O PDF já guardado: os bytes (até o limite de resposta) ou o fluxo lido do armazenamento (acima dele); a leitura
 * falhou: o endereço assinado, de reserva. null = indisponível agora
 */
async function entregarGuardado(empresaId: string, l: LinhaPdf, nomeArquivo: string): Promise<EntregaPdf | null> {
  if (!chaveDaEmpresa(l.chaveArquivo, empresaId)) return null;
  const a = await armazenamento();
  if (!a) return null;
  if (l.tamanho > LIMITE_REPASSAR_BYTES) {
    const fluxo = a.lerFluxo
      ? await a.lerFluxo(l.chaveArquivo).catch(() => null)
      : await a.ler(l.chaveArquivo).then((b) => (b ? fluxoDeBytes(b) : null), () => null);
    if (fluxo) return { tipo: "fluxo", fluxo, tamanho: l.tamanho, nomeArquivo };
    const url = await enderecoAssinado(empresaId, l.chaveArquivo);
    return url ? { tipo: "endereco", url } : null;
  }
  const bytes = await a.ler(l.chaveArquivo).catch(() => null);
  return bytes ? { tipo: "bytes", bytes, nomeArquivo } : null;
}

/** Aponta a linha da atividade para o arquivo novo. false = outro pedido trocou antes (ou o banco falhou) */
async function registrar(empresaId: string, atividadeId: string, atual: LinhaPdf | null, g: Guardado, versao: string): Promise<boolean> {
  try {
    if (atual) {
      const r = await prisma.relatorioPdf.updateMany({
        where: { id: atual.id, empresaId, chaveArquivo: atual.chaveArquivo },
        data: { chaveArquivo: g.chave, versao, tamanho: g.tamanho },
      });
      return r.count === 1;
    }
    await prisma.relatorioPdf.create({ data: { empresaId, atividadeId, chaveArquivo: g.chave, versao, tamanho: g.tamanho } });
    return true;
  } catch {
    return false;
  }
}

const linhaDa = (empresaId: string, atividadeId: string): Promise<LinhaPdf | null> =>
  prisma.relatorioPdf.findFirst({ where: { atividadeId, empresaId }, select: { id: true, chaveArquivo: true, versao: true, tamanho: true } }).catch(() => null);

/**
 * O PDF do relatório da atividade, pronto para entregar. `empresaId`: a da atividade que o token abriu (a rota já
 * conferiu o token). Nunca lança por causa do armazenamento: qualquer falha cai na entrega direta.
 */
export async function pdfDaAtividade(empresaId: string, atividadeId: string, p: PedidoPdf, nomeArquivo: string): Promise<EntregaPdf> {
  const reduzidas = new Map<FotoRelatorio, Uint8Array | null>();
  const direto = async (): Promise<EntregaPdf> =>
    ({ tipo: "bytes", bytes: (await gerarRelatorioAtividadePdf(await p.entrada(), { maxBytesFotos: MAX_BYTES_FOTOS, reduzidas })).bytes, nomeArquivo });
  if (!(await armazenamento())) return direto();

  const { versao } = p;
  const atual = await linhaDa(empresaId, atividadeId);
  if (atual?.versao === versao) {
    const pronto = await entregarGuardado(empresaId, atual, nomeArquivo);
    if (pronto) return pronto;
  }

  // Só aqui as fotos são lidas (o PDF desta versão ainda não existe)
  const x = await p.entrada();
  const gerado = await gerarRelatorioAtividadePdf(x, { maxFotos: MAX_FOTOS_PDF, reduzidas });
  // O que acabou de ser gerado já está na memória: vai dela (bytes ou fluxo), sem ler de volta do armazenamento
  const daMemoria = entregaDeBytes(gerado.bytes, nomeArquivo);
  const g = await guardar(empresaId, "relatorio-pdf", gerado.bytes, "application/pdf");
  if (!g.ok) return daMemoria;

  if (!(await registrar(empresaId, atividadeId, atual, g, versao))) {
    // Outro pedido trocou antes: o que gravamos nunca foi referenciado (apaga); o conteúdo é o mesmo, vai o da memória
    await apagarNuncaReferenciado(g.chave);
    return daMemoria;
  }
  if (atual && atual.chaveArquivo !== g.chave) await apagarNuncaReferenciado(atual.chaveArquivo);
  return daMemoria;
}

/**
 * O PDF já está guardado na versão atual? (o botão avisa que a primeira geração leva alguns segundos). Armazenamento
 * desligado: false (cada pedido gera o seu).
 */
export async function pdfJaGuardado(empresaId: string, atividadeId: string, versao: string): Promise<boolean> {
  if (!(await armazenamento())) return false;
  const atual = await linhaDa(empresaId, atividadeId);
  return atual?.versao === versao;
}

/**
 * PREPARA o PDF (gera e guarda quando falta), sem entregar: o botão "Baixar PDF"/"Imprimir" espera esta etapa com
 * "Preparando o PDF..." e só então abre o arquivo, que já sai pronto. Armazenamento desligado: nada a preparar.
 */
export async function prepararPdf(empresaId: string, atividadeId: string, p: PedidoPdf, nomeArquivo: string): Promise<void> {
  if (await pdfJaGuardado(empresaId, atividadeId, p.versao)) return;
  if (!(await armazenamento())) return;
  const e = await pdfDaAtividade(empresaId, atividadeId, p, nomeArquivo);
  if (e.tipo === "fluxo") await e.fluxo.cancel().catch(() => {});
}
