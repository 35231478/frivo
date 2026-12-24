/**
 * Importar NFS-e emitida fora do Frivo, como no Conta Azul: confere cada XML e grava a nota autorizada, com o arquivo
 * dentro dela. Nada vai ao emissor nem à prefeitura, e nenhuma conta a receber nasce daqui. Com a fatura escolhida, a nota
 * passa a ser a da fatura, com os mesmos efeitos da autorização (número na fatura e cobrança liberada).
 */
import { prisma } from "@/lib/prisma";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { digitos } from "@/lib/documento";
import { variantesDocumento } from "@/lib/listagem";
import { rotuloMedicao } from "@/lib/faturamento/fatura";
import { aplicarEfeitosAutorizacao, ErroEmissao } from "@/lib/nfse/emissao-server";
import { ORIGEM_IMPORTADA } from "@/lib/nfse/central";
import { whereMedicaoSemNota } from "@/lib/nfse/nota";
import { ErroXmlNota, guardarXml, lerNotasEmitidas, MAX_ARQUIVOS_IMPORTAR, MAX_SOMA_IMPORTAR, MAX_XML_IMPORTAR, type NfseEmitida } from "@/lib/nfse/importar-xml";

export interface ArquivoXml { nome: string; xml: string }
export interface FaturaPossivel { id: string; rotulo: string }
export interface LinhaImportar {
  /** Arquivo e posição da nota nele: a chave da linha entre a conferência e a gravação */
  chave: string; arquivo: string;
  /** Por que não entra; null = pronta */
  erro: string | null;
  numero: string | null; emitidaEm: string | null; valor: number | null; tomador: string | null; tomadorDocumento: string | null;
  cliente: { id: string; nome: string } | null;
  /** Faturas em aberto do cliente, com o mesmo valor da nota */
  faturas: FaturaPossivel[];
}
export interface EscolhaImportar { chave: string; clienteId: string; medicaoId?: string | null }
type Lida = LinhaImportar & { nota: NfseEmitida | null };

const cent = (n: unknown) => Math.round(Number(n) * 100);

/**
 * A fatura que ainda espera a nota. A que falhou no Frivo entra também: é a que mais sai pelo portal da prefeitura, e a
 * nota importada resolve a falha (lib/nfse/central: whereFalhaResolvida)
 */
const whereFaturaParaImportada = (empresaId: string) => ({ empresaId, status: "PC_RECEBIDO" as const, ...whereMedicaoSemNota() });

/** Faturas do cliente que esta nota cobre inteira: sem nenhum serviço em outra nota e com o mesmo total */
async function faturasPossiveis(empresaId: string, clienteId: string, valor: number) {
  const faturas = await prisma.medicao.findMany({
    where: { ...whereFaturaParaImportada(empresaId), clienteId }, orderBy: { criadoEm: "desc" }, take: 100,
    select: { id: true, numero: true, avulsa: true, itens: { where: { tipo: "SERVICO", valorTotal: { gt: 0 } }, select: { valorTotal: true } } },
  });
  return faturas.filter((f) => f.itens.length && f.itens.reduce((s, i) => s + cent(i.valorTotal), 0) === cent(valor)).map((f) => ({ id: f.id, rotulo: rotuloMedicao(f) }));
}

async function ler(empresaId: string, arquivos: ArquivoXml[]): Promise<Lida[]> {
  if (!arquivos.length) throw new ErroEmissao("Escolha ao menos um arquivo XML.", 400);
  if (arquivos.length > MAX_ARQUIVOS_IMPORTAR) throw new ErroEmissao(`Envie até ${MAX_ARQUIVOS_IMPORTAR} arquivos por vez.`, 413);
  if (arquivos.reduce((s, a) => s + a.xml.length, 0) > MAX_SOMA_IMPORTAR) throw new ErroEmissao("Os arquivos somam mais de 3 MB: importe em partes.", 413);
  const [empresa, fiscal] = await Promise.all([
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { cnpj: true } }),
    prisma.empresaFiscal.findUnique({ where: { empresaId }, select: { emitenteCnpj: true } }),
  ]);
  const nossos = [empresa?.cnpj, fiscal?.emitenteCnpj].map((c) => digitos(c ?? "")).filter(Boolean);
  const linhas: Lida[] = [];
  const vistas = new Set<string>();
  for (const [i, a] of arquivos.entries()) {
    const vazia = { arquivo: a.nome, numero: null, emitidaEm: null, valor: null, tomador: null, tomadorDocumento: null, cliente: null, faturas: [], nota: null };
    let notas: NfseEmitida[];
    try {
      if (a.xml.length > MAX_XML_IMPORTAR) throw new ErroXmlNota("O arquivo passa de 500 KB.");
      notas = lerNotasEmitidas(a.xml);
    } catch (e) {
      if (!(e instanceof ErroXmlNota)) throw e;
      linhas.push({ ...vazia, chave: `${i}`, erro: e.message });
      continue;
    }
    for (const [k, n] of notas.entries()) {
      const cliente = n.tomadorDocumento
        ? await prisma.cliente.findFirst({ where: { empresaId, cpfCnpj: { in: [n.tomadorDocumento, ...variantesDocumento(n.tomadorDocumento)] } }, orderBy: { ativo: "desc" }, select: { id: true, nome: true, nomeFantasia: true } }) : null;
      const existente = await prisma.notaFiscal.count({ where: { empresaId, ambiente: "PRODUCAO", numero: n.numero, status: { in: ["CONCLUIDO", "CANCELADO"] } } });
      const erro = !nossos.includes(n.prestadorDocumento) ? "A nota foi emitida por outro CNPJ, e não por esta empresa."
        : n.homologacao ? "A nota é de homologação: não tem valor fiscal."
          : n.cancelada ? "A nota está cancelada na prefeitura."
            : existente ? `A NFS-e ${n.numero} já está no Frivo.`
              : vistas.has(n.numero) ? `A NFS-e ${n.numero} está repetida nos arquivos.` : null;
      if (!erro) vistas.add(n.numero);
      linhas.push({
        chave: `${i}.${k}`, arquivo: a.nome, erro, numero: n.numero, emitidaEm: n.emitidaEm.toISOString(), valor: n.valorServicos,
        tomador: n.tomadorNome, tomadorDocumento: n.tomadorDocumento, cliente: cliente ? { id: cliente.id, nome: nomeExibido(cliente) } : null,
        faturas: !erro && cliente ? await faturasPossiveis(empresaId, cliente.id, n.valorServicos) : [], nota: n,
      });
    }
  }
  return linhas;
}

/** Só confere: nada é gravado */
export async function conferirImportacao(empresaId: string, arquivos: ArquivoXml[]): Promise<LinhaImportar[]> {
  return (await ler(empresaId, arquivos)).map(({ nota: _n, ...l }) => l);
}

/** Grava as escolhidas; a que não puder entrar volta com o motivo, e as outras seguem */
export async function importarNotas(ator: { id: string; empresaId: string }, arquivos: ArquivoXml[], escolhas: EscolhaImportar[]) {
  const { empresaId } = ator;
  const linhas = new Map((await ler(empresaId, arquivos)).map((l) => [l.chave, l]));
  const recusadas: { chave: string; motivo: string }[] = [];
  let importadas = 0;
  for (const e of escolhas) {
    const l = linhas.get(e.chave), n = l?.nota;
    if (!l || !n || l.erro) { recusadas.push({ chave: e.chave, motivo: l?.erro ?? "Nota não encontrada nos arquivos." }); continue; }
    const cliente = await prisma.cliente.findFirst({ where: { id: e.clienteId, empresaId }, select: { id: true, nome: true, cpfCnpj: true } });
    if (!cliente) { recusadas.push({ chave: e.chave, motivo: "Escolha o cliente." }); continue; }
    const fatura = e.medicaoId ? (await faturasPossiveis(empresaId, cliente.id, n.valorServicos)).find((f) => f.id === e.medicaoId) : null;
    if (e.medicaoId && !fatura) { recusadas.push({ chave: e.chave, motivo: "A fatura escolhida já tem nota ou mudou de valor." }); continue; }
    const criada = await prisma.$transaction(async (tx) => {
      // Dois cliques ao mesmo tempo: a empresa fica na fila, e a segunda vê a nota já gravada
      await tx.$queryRaw`SELECT id FROM empresas WHERE id = ${empresaId} FOR UPDATE`;
      if (await tx.notaFiscal.count({ where: { empresaId, ambiente: "PRODUCAO", numero: n.numero, status: { in: ["CONCLUIDO", "CANCELADO"] } } })) return null;
      const itens = fatura
        ? await tx.medicaoItem.findMany({ where: { medicaoId: fatura.id, tipo: "SERVICO", valorTotal: { gt: 0 } }, select: { id: true, servicoId: true, descricao: true, quantidade: true, valorTotal: true } }) : [];
      if (fatura && !(await tx.medicao.count({ where: { ...whereFaturaParaImportada(empresaId), id: fatura.id } }))) return null;
      const conta = fatura ? await tx.contaReceber.findFirst({ where: { empresaId, medicaoId: fatura.id, excluidaEm: null, status: { not: "CANCELADO" } }, orderBy: { criadoEm: "asc" }, select: { id: true } }) : null;
      return tx.notaFiscal.create({
        data: {
          empresaId, clienteId: cliente.id, medicaoId: fatura?.id ?? null, contaReceberId: conta?.id ?? null, origem: ORIGEM_IMPORTADA,
          ambiente: "PRODUCAO", status: "CONCLUIDO", efeitosPendentes: !!fatura, grupo: "importada", emitidaPorId: ator.id,
          numero: n.numero, codigoVerificacao: n.codigoVerificacao, rpsNumero: n.rpsNumero, rpsSerie: n.rpsSerie, autorizadaEm: n.emitidaEm, avisoVistoEm: new Date(),
          codigoLc116: n.codigoLc116, codigoTributacao: n.codigoTributacao, aliquotaIss: n.aliquotaIss, issRetido: n.issRetido,
          valorServicos: n.valorServicos, valorDesconto: n.valorDesconto, discriminacao: n.discriminacao,
          tomadorCpfCnpj: n.tomadorDocumento ?? digitos(cliente.cpfCnpj ?? ""), tomadorNome: n.tomadorNome ?? cliente.nome, xmlUrl: guardarXml(n.xml),
          itens: { create: itens.length
            ? itens.map((i) => ({ medicaoItemId: i.id, servicoId: i.servicoId, descricao: i.descricao, quantidade: i.quantidade, valorTotal: i.valorTotal, valorDesconto: 0 }))
            : [{ descricao: n.discriminacao.slice(0, 500) || "Serviço", quantidade: 1, valorTotal: n.valorServicos, valorDesconto: n.valorDesconto }] },
          eventos: { create: { tipo: "STATUS", status: "CONCLUIDO", usuarioId: ator.id, mensagem: `Importada do XML (${l.arquivo.slice(0, 120)}).${fatura ? ` Vinculada: ${fatura.rotulo}.` : ""}` } },
        },
      });
    }, { timeout: 20_000, maxWait: 10_000 });
    if (!criada) { recusadas.push({ chave: e.chave, motivo: "A nota ou a fatura mudou agora há pouco. Confira de novo." }); continue; }
    if (criada.medicaoId) await aplicarEfeitosAutorizacao(criada.id, ator.id);
    importadas++;
  }
  return { importadas, recusadas };
}
