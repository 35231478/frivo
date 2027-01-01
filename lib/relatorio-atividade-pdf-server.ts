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
import { fluxoDeBytes } from "@/lib/pdf/fluxo";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { armazenamento } from "@/lib/arquivos/armazenamento";
import { chaveDaEmpresa } from "@/lib/arquivos/chave";
import { apagarNuncaReferenciado, enderecoAssinado, guardar, LIMITE_REPASSAR_BYTES, type Guardado } from "@/lib/arquivos/servidor";
import { gerarRelatorioAtividadePdf, MAX_BYTES_FOTOS, MAX_FOTOS_PDF, nomeArquivoRelatorio, type DadosRelatorioAtividadePdf, type OpcoesPdfAtividade } from "@/lib/relatorio-atividade-pdf";
import { veiculoDaAtividade, type FotoRelatorio } from "@/lib/relatorio-os/dados";
import { linkRelatorioAtividade } from "@/lib/relatorio-atividade-link";
import type { carregarAtividade } from "@/lib/relatorio-server";
import { executadoPorDaAtividade } from "@/lib/relatorio-os/executado-por-server";
import { mostraSecao } from "@/lib/relatorio-os/config";
import { quemAtendeu } from "@/lib/relatorio-os/quem-atendeu";
import { fotoDaEquipeParaPdf, fotosDePerfilParaPdf } from "@/lib/relatorio-os/quem-atendeu-server";
import { rotuloEquipe } from "@/lib/atividade-equipe";

/**
 * Muda quando o desenho do PDF muda: os PDFs guardados com a versão anterior são gerados de novo.
 * r1-2: fotos de 600 px e qualidade ~60 (o PDF de 215 fotos tinha 7,2 MB).
 * r4-2: o conteúdo do R4 (resumo organizado, cabeçalho do equipamento com miniatura) sobre as fotos leves do r1-2.
 * rel-cliente-1: a revisão do relatório ao cliente (REL-4453), erros e excesso. rel-cliente-2: o que faltava (produto
 * aplicado, conclusão automática, contrato, QR na tabela e o "Responsável técnico" no lugar da rubrica). rel-cliente-3:
 * "Quem atendeu" com a foto de perfil, o nome e a função de cada presente (anotação 07/12). rel-cliente-4: símbolos
 * ("CO₂", "Δt"), acento separado da letra e texto maior que a folha. rel-cliente-5: 3 fotos por linha, como no Field.
 * rel-cliente-6: três fileiras de fotos por folha e o toque na sala, na tabela do resumo, que leva ao equipamento.
 * rel-cliente-7: as faixas de uma ou duas fotos dividem a linha.
 * rel-cliente-8: as seções de Configurações › Impressão da OS valem no PDF (antes só na tela, no link e no portal). Entram
 * o formulário da atividade, as assinaturas dele e o veículo; no PDF da OS, os valores, os não atendidos, os previstos e
 * as observações. As seções ligadas vão na entrada: mudar uma opção muda a versão, e o PDF guardado é gerado de novo.
 */
export const VERSAO_GERADOR = "rel-cliente-8";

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
      veiculo: d.telaSalva ? veiculoDaAtividade(a.veiculo) : null, dataAgendada: a.dataAgendada, duracaoMin: a.duracaoMin, concluidaEm: a.concluidaEm, observacao: a.observacao, relatorioTexto: a.relatorioTexto, resumo: a.resumo,
    },
    equipamentos: d.equipamentos, adicionais: d.adicionais, fotosServico: d.fotosServico, materiais: d.materiais, aceite: d.aceite, numero: d.numero, geradoEm,
    // R4: o mesmo conteúdo da página (título, localização, horas reais, resumo, seções do modelo, conclusão) e a verificação
    conteudo: d.conteudo,
    secoes: d.secoes, geral: d.telaSalva ? d.geral : null, assinaturasColetadas: d.telaSalva ? d.assinaturasColetadas : [],
    verificacao: { codigo: d.verificacao.codigo, url: urlBase ? `${urlBase.replace(/\/$/, "")}${linkRelatorioAtividade(a)}` : null },
  };
}

/**
 * A entrada do PDF de uma atividade já carregada (pelo token dela): o "Executado por" (versão do cliente; vazio quando a
 * empresa desligou) e o "Quem atendeu" (com a foto de perfil e a da equipe), que entram também na versão. `montar`
 * refaz a entrada com a carga completa (com as fotos), lida só quando o PDF precisa ser gerado. Relatório único (e): a
 * rota da atividade e o PDF da OS usam a mesma montagem.
 */
export async function montagemDaAtividade(dados: DadosAtividade, agora: Date, urlBase: string | null) {
  const { empresaId: emp, id: ativId, tecnicoId, equipe } = dados.atividade;
  const executores = await executadoPorDaAtividade(ativId, emp);
  const executadoPor = mostraSecao(dados.config, "executadoPor") ? executores : [];
  const comFoto = dados.conteudo.fotoQuemAtendeu;
  const quem = {
    pessoas: quemAtendeu(executores, tecnicoId),
    fotos: comFoto ? await fotosDePerfilParaPdf(emp, executores.filter((e) => e.foto).map((e) => e.tecnicoId)) : {},
    equipe: equipe?.nome ? rotuloEquipe(equipe.nome) : null,
    // 17/12: a foto da equipe ao lado do nome dela (entra na versão: trocar a foto gera um PDF novo)
    fotoEquipe: comFoto && equipe ? await fotoDaEquipeParaPdf(emp, equipe.id) : null,
  };
  const montar = (d: DadosAtividade): DadosRelatorioAtividadePdf => ({ ...entradaDoPdf(d, agora, urlBase), executadoPor, quemAtendeu: quem });
  return { semFotos: montar(dados), montar, capas: await assinaturaDasCapas(emp, dados.equipamentos) };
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

/**
 * Relatório único (e): de quem é o PDF guardado. "atividade": o de antes (relatorio_pdfs, uma linha por atividade);
 * "os": o do relatório da OS (relatorio_os_pdfs, uma linha por relatório), o PDF único
 */
export type AlvoPdf = { tipo: "atividade"; id: string } | { tipo: "os"; id: string };

/** O que gera o PDF desta versão (só chamado quando o guardado não serve): os bytes, com o teto de fotos pedido */
export type GeracaoPdf = { versao: string; gerar: (op: OpcoesPdfAtividade) => Promise<Uint8Array> };

/** Aponta a linha do alvo para o arquivo novo. false = outro pedido trocou antes (ou o banco falhou) */
async function registrar(empresaId: string, alvo: AlvoPdf, atual: LinhaPdf | null, g: Guardado, versao: string): Promise<boolean> {
  try {
    if (atual) {
      const where = { id: atual.id, empresaId, chaveArquivo: atual.chaveArquivo };
      const data = { chaveArquivo: g.chave, versao, tamanho: g.tamanho };
      const r = alvo.tipo === "os" ? await prisma.relatorioOsPdf.updateMany({ where, data }) : await prisma.relatorioPdf.updateMany({ where, data });
      return r.count === 1;
    }
    if (alvo.tipo === "os") await prisma.relatorioOsPdf.create({ data: { empresaId, relatorioId: alvo.id, chaveArquivo: g.chave, versao, tamanho: g.tamanho } });
    else await prisma.relatorioPdf.create({ data: { empresaId, atividadeId: alvo.id, chaveArquivo: g.chave, versao, tamanho: g.tamanho } });
    return true;
  } catch {
    return false;
  }
}

const SELECT_LINHA = { id: true, chaveArquivo: true, versao: true, tamanho: true } as const;

/**
 * A linha guardada do alvo. null = ainda não tem. undefined = a tabela não responde (relatorio_os_pdfs antes do SQL
 * rodar): o PDF da OS sai gerado na hora, sem guardar nada
 */
async function linhaDa(empresaId: string, alvo: AlvoPdf): Promise<LinhaPdf | null | undefined> {
  if (alvo.tipo === "os") return prisma.relatorioOsPdf.findFirst({ where: { relatorioId: alvo.id, empresaId }, select: SELECT_LINHA }).catch(() => undefined);
  return prisma.relatorioPdf.findFirst({ where: { atividadeId: alvo.id, empresaId }, select: SELECT_LINHA }).catch(() => null);
}

/**
 * O PDF do alvo, pronto para entregar. `empresaId`: a da atividade ou da OS que o token abriu (a rota já conferiu o
 * token). Nunca lança por causa do armazenamento: qualquer falha cai na entrega direta.
 */
export async function pdfGuardado(empresaId: string, alvo: AlvoPdf, p: GeracaoPdf, nomeArquivo: string): Promise<EntregaPdf> {
  const reduzidas = new Map<FotoRelatorio, Uint8Array | null>();
  const direto = async (): Promise<EntregaPdf> => ({ tipo: "bytes", bytes: await p.gerar({ maxBytesFotos: MAX_BYTES_FOTOS, reduzidas }), nomeArquivo });
  if (!(await armazenamento())) return direto();

  const { versao } = p;
  const atual = await linhaDa(empresaId, alvo);
  if (atual === undefined) return direto();
  if (atual?.versao === versao) {
    const pronto = await entregarGuardado(empresaId, atual, nomeArquivo);
    if (pronto) return pronto;
  }

  // Só aqui as fotos são lidas (o PDF desta versão ainda não existe)
  const bytes = await p.gerar({ maxFotos: MAX_FOTOS_PDF, reduzidas });
  // O que acabou de ser gerado já está na memória: vai dela (bytes ou fluxo), sem ler de volta do armazenamento
  const daMemoria = entregaDeBytes(bytes, nomeArquivo);
  const g = await guardar(empresaId, "relatorio-pdf", bytes, "application/pdf");
  if (!g.ok) return daMemoria;

  if (!(await registrar(empresaId, alvo, atual, g, versao))) {
    // Outro pedido trocou antes: o que gravamos nunca foi referenciado (apaga); o conteúdo é o mesmo, vai o da memória
    await apagarNuncaReferenciado(g.chave);
    return daMemoria;
  }
  if (atual && atual.chaveArquivo !== g.chave) await apagarNuncaReferenciado(atual.chaveArquivo);
  return daMemoria;
}

/** O PDF do alvo já está guardado na versão atual? Armazenamento desligado ou tabela sem resposta: false */
export async function pdfDoAlvoJaGuardado(empresaId: string, alvo: AlvoPdf, versao: string): Promise<boolean> {
  if (!(await armazenamento())) return false;
  const atual = await linhaDa(empresaId, alvo);
  return atual?.versao === versao;
}

/** PREPARA o PDF do alvo (gera e guarda quando falta), sem entregar. Armazenamento desligado: nada a preparar */
export async function prepararPdfDoAlvo(empresaId: string, alvo: AlvoPdf, p: GeracaoPdf, nomeArquivo: string): Promise<void> {
  if (await pdfDoAlvoJaGuardado(empresaId, alvo, p.versao)) return;
  if (!(await armazenamento())) return;
  if ((await linhaDa(empresaId, alvo)) === undefined) return; // sem a tabela, cada pedido gera o seu
  const e = await pdfGuardado(empresaId, alvo, p, nomeArquivo);
  if (e.tipo === "fluxo") await e.fluxo.cancel().catch(() => {});
}

/** O pedido da atividade (a entrada completa só lida quando gera) no formato do gerador */
const daAtividade = (p: PedidoPdf): GeracaoPdf => ({ versao: p.versao, gerar: async (op) => (await gerarRelatorioAtividadePdf(await p.entrada(), op)).bytes });

/**
 * O PDF do relatório da atividade, pronto para entregar. `empresaId`: a da atividade que o token abriu (a rota já
 * conferiu o token). Nunca lança por causa do armazenamento: qualquer falha cai na entrega direta.
 */
export function pdfDaAtividade(empresaId: string, atividadeId: string, p: PedidoPdf, nomeArquivo: string): Promise<EntregaPdf> {
  return pdfGuardado(empresaId, { tipo: "atividade", id: atividadeId }, daAtividade(p), nomeArquivo);
}

/**
 * O PDF já está guardado na versão atual? (o botão avisa que a primeira geração leva alguns segundos). Armazenamento
 * desligado: false (cada pedido gera o seu).
 */
export function pdfJaGuardado(empresaId: string, atividadeId: string, versao: string): Promise<boolean> {
  return pdfDoAlvoJaGuardado(empresaId, { tipo: "atividade", id: atividadeId }, versao);
}

/**
 * PREPARA o PDF (gera e guarda quando falta), sem entregar: o botão "Baixar PDF"/"Imprimir" espera esta etapa com
 * "Preparando o PDF..." e só então abre o arquivo, que já sai pronto. Armazenamento desligado: nada a preparar.
 */
export function prepararPdf(empresaId: string, atividadeId: string, p: PedidoPdf, nomeArquivo: string): Promise<void> {
  return prepararPdfDoAlvo(empresaId, { tipo: "atividade", id: atividadeId }, daAtividade(p), nomeArquivo);
}
