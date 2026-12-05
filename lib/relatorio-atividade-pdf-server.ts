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
 *   - acima, a rota manda ao endereço assinado de poucos minutos.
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

/** Muda quando o desenho do PDF muda: os PDFs guardados com a versão anterior são gerados de novo */
export const VERSAO_GERADOR = "r4-1";

type DadosAtividade = NonNullable<Awaited<ReturnType<typeof carregarAtividade>>>;

/**
 * Só o que o PDF usa (a atividade carregada traz muito mais: token, datas de alteração, as fotos de novo). É também o
 * que entra na versão: mudar outra coisa da atividade não gera o PDF de novo.
 */
export function entradaDoPdf(d: DadosAtividade, geradoEm: Date = new Date(), /** R4: a base pública ("https://app...") do link que vira o QR */ urlBase: string | null = null): DadosRelatorioAtividadePdf {
  const { empresa: e, os, atividade: a } = d;
  return {
    empresa: { nome: e.nome, nomeFantasia: e.nomeFantasia, cnpj: e.cnpj, telefone: e.telefone, email: e.email },
    os: { numero: os.numero, criadoEm: os.criadoEm, dataConclusao: os.dataConclusao, cliente: { nome: os.cliente.nome, nomeFantasia: os.cliente.nomeFantasia }, unidade: os.unidade ? { nome: os.unidade.nome } : null },
    atividade: {
      titulo: a.titulo, tipoOs: a.tipoOs ? { nome: a.tipoOs.nome } : null, tecnico: a.tecnico ? { nome: a.tecnico.nome } : null,
      tecnicosEquipe: a.tecnicosEquipe.map((t) => ({ tecnico: { nome: t.tecnico.nome } })),
      dataAgendada: a.dataAgendada, duracaoMin: a.duracaoMin, observacao: a.observacao, relatorioTexto: a.relatorioTexto, resumo: a.resumo,
    },
    equipamentos: d.equipamentos, adicionais: d.adicionais, fotosServico: d.fotosServico, materiais: d.materiais, aceite: d.aceite, numero: d.numero, geradoEm,
    // R4: o mesmo conteúdo da página (título, localização, horas reais, resumo, seções do modelo, conclusão) e a verificação
    conteudo: d.conteudo,
    verificacao: { codigo: d.verificacao.codigo, url: urlBase ? `${urlBase.replace(/\/$/, "")}${linkRelatorioAtividade(a)}` : null },
  };
}

/** A versão do conteúdo: o sha256 de tudo que entra no PDF (menos a hora da emissão) e da versão do gerador */
export function versaoDoPdf(x: DadosRelatorioAtividadePdf): string {
  const { geradoEm: _emissao, ...conteudo } = x;
  return createHash("sha256").update(VERSAO_GERADOR).update(JSON.stringify(conteudo)).digest("hex");
}

/** O que a rota entrega: os bytes (com o nome do relatório) ou o endereço assinado do arquivo guardado */
export type EntregaPdf = { tipo: "bytes"; bytes: Uint8Array; nomeArquivo: string } | { tipo: "endereco"; url: string };

type LinhaPdf = { id: string; chaveArquivo: string; versao: string; tamanho: number };

/** O PDF já guardado: os bytes (até o limite de resposta) ou o endereço assinado. null = indisponível agora */
async function entregarGuardado(empresaId: string, l: LinhaPdf, nomeArquivo: string): Promise<EntregaPdf | null> {
  if (!chaveDaEmpresa(l.chaveArquivo, empresaId)) return null;
  if (l.tamanho > LIMITE_REPASSAR_BYTES) {
    const url = await enderecoAssinado(empresaId, l.chaveArquivo);
    return url ? { tipo: "endereco", url } : null;
  }
  const a = await armazenamento();
  const bytes = a ? await a.ler(l.chaveArquivo).catch(() => null) : null;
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
export async function pdfDaAtividade(empresaId: string, atividadeId: string, x: DadosRelatorioAtividadePdf): Promise<EntregaPdf> {
  const nomeArquivo = nomeArquivoRelatorio(x.numero, x.os.numero);
  const reduzidas = new Map<FotoRelatorio, Uint8Array | null>();
  const direto = async (): Promise<EntregaPdf> =>
    ({ tipo: "bytes", bytes: (await gerarRelatorioAtividadePdf(x, { maxBytesFotos: MAX_BYTES_FOTOS, reduzidas })).bytes, nomeArquivo });
  if (!(await armazenamento())) return direto();

  const versao = versaoDoPdf(x);
  const atual = await linhaDa(empresaId, atividadeId);
  if (atual?.versao === versao) {
    const pronto = await entregarGuardado(empresaId, atual, nomeArquivo);
    if (pronto) return pronto;
  }

  const gerado = await gerarRelatorioAtividadePdf(x, { maxFotos: MAX_FOTOS_PDF, reduzidas });
  const cabe: EntregaPdf | null = gerado.bytes.length <= LIMITE_REPASSAR_BYTES ? { tipo: "bytes", bytes: gerado.bytes, nomeArquivo } : null;
  const g = await guardar(empresaId, "relatorio-pdf", gerado.bytes, "application/pdf");
  if (!g.ok) return cabe ?? direto();

  if (!(await registrar(empresaId, atividadeId, atual, g, versao))) {
    // Outro pedido trocou antes: o que gravamos nunca foi referenciado (apaga) e vale o dele
    await apagarNuncaReferenciado(g.chave);
    const outro = await linhaDa(empresaId, atividadeId);
    return (outro && (await entregarGuardado(empresaId, outro, nomeArquivo))) ?? cabe ?? direto();
  }
  if (atual && atual.chaveArquivo !== g.chave) await apagarNuncaReferenciado(atual.chaveArquivo);
  if (cabe) return cabe;
  const url = await enderecoAssinado(empresaId, g.chave);
  return url ? { tipo: "endereco", url } : direto();
}
