import type { Session } from "next-auth";
import { lerBytes, type LinhaArquivo } from "@/lib/arquivos/servidor";
import { arquivoDaArt, configArt, ondeArtDoCliente, SELECT_ARQUIVO_DA_ART } from "@/lib/arts/art-server";
import { arquivoNoPlano, situacaoDoTermino, textoDias } from "@/lib/arts/art";
import { numeroArt } from "@/lib/arts/rotulo";
import { contratoPublico } from "@/lib/contratos/publico-server";
import { gerarRelatorioMensalContrato, mesesDoRelatorioDoContrato } from "@/lib/contratos/relatorio-mensal-server";
import { arquivoDoDocumento, configDocumentos } from "@/lib/documentos-empresa/servidor";
import { certidoesDaFatura, type DocumentoDaFatura } from "@/lib/faturamento/documentos-fatura";
import { numeroFatura } from "@/lib/faturamento/fatura";
import { temModulo } from "@/lib/modulos/servidor";
import type { ArquivoGerado } from "@/lib/pdf/resposta";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { montarZip, type ArquivoZip } from "@/lib/zip";

type Item = DocumentoDaFatura & { ler: (() => Promise<{ bytes: Uint8Array; ext: string } | null>) | null };

const EXTENSAO: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };
const doArquivo = async (l: LinhaArquivo | null) => {
  const bytes = l ? await lerBytes(l) : null;
  return bytes ? { bytes, ext: EXTENSAO[l!.tipo ?? ""] ?? "pdf" } : null;
};

/**
 * Os documentos da fatura, com a situação de cada um. null = não é fatura de um contrato público (nada aparece). Cada
 * parte pede a permissão da tela dela: certidões, Documentos da empresa (com o módulo); ART, Clientes.
 */
async function itensDaFatura(u: Session["user"], medicaoId: string, agora: Date): Promise<{ numero: string; itens: Item[] } | null> {
  const empresaId = u.empresaId;
  const m = await prisma.medicao.findFirst({
    where: { id: medicaoId, empresaId },
    select: { numero: true, ano: true, mes: true, contrato: { select: { id: true, dataInicio: true, dataFim: true, cliente: { select: { id: true, orgaoPublico: true } } } } },
  });
  const c = m?.contrato;
  if (!m || !c || !(await contratoPublico(empresaId, c.id, c.cliente))) return null;
  const itens: Item[] = [];
  const mes = m.ano && m.mes ? `${m.ano}-${String(m.mes).padStart(2, "0")}` : null;
  if (mes && mesesDoRelatorioDoContrato(c, agora).includes(mes)) {
    itens.push({
      chave: "RELATORIO", nome: `Relatório mensal ${mes.slice(5)}/${mes.slice(0, 4)}`, situacao: "PRONTO", detalhe: "gerado ao baixar", href: null,
      ler: async () => { const r = await gerarRelatorioMensalContrato({ empresaId, contratoId: c.id }, mes, agora); return r.ok ? { bytes: r.arquivo.bytes, ext: "pdf" } : null; },
    });
  }
  if (pode(u.permissoes, "clientes", "visualizar", u.role)) {
    const item = await prisma.artItem.findFirst({
      where: { empresaId, contratoId: c.id, encerradoEm: null, art: { empresaId, ...ondeArtDoCliente(c.cliente.id), encerradaEm: null } }, orderBy: { criadoEm: "desc" },
      select: { id: true, termino: true, art: { select: { id: true, numero: true, termino: true, ...SELECT_ARQUIVO_DA_ART } } },
    });
    const href = `/arts?cliente=${c.cliente.id}`;
    if (!item) itens.push({ chave: "ART", nome: "ART", situacao: "FALTA", detalhe: "nenhuma no contrato", href, ler: null });
    else {
      const { art } = item, nome = `ART ${numeroArt(art.numero)}`;
      const s = situacaoDoTermino(art.tipo === "MULTIPLA" ? item.termino ?? art.termino : art.termino, false, (await configArt(empresaId)).avisoDias, agora);
      const arquivo = arquivoNoPlano(art, { clienteId: c.cliente.id, contratoId: c.id }), tem = !!arquivo, vencida = s.situacao === "VENCIDA";
      itens.push({
        chave: "ART", nome, href, situacao: vencida || !tem ? "FALTA" : s.situacao === "VENCENDO" ? "VENCENDO" : "PRONTO",
        detalhe: vencida || tem ? textoDias(s.dias) || "sem término" : "sem arquivo",
        ler: vencida || !tem ? null : async () => doArquivo(await arquivoDaArt(empresaId, art.id, arquivo!.itemId)),
      });
    }
  }
  if (pode(u.permissoes, "documentosEmpresa", "visualizar", u.role) && (await temModulo(empresaId, "documentosEmpresa"))) {
    const [cfg, docs] = await Promise.all([
      configDocumentos(empresaId),
      prisma.documentoEmpresa.findMany({ where: { empresaId, substituidoPorId: null }, select: { id: true, tipo: true, validoAte: true, arquivoNome: true } }),
    ]);
    for (const { id, ...d } of certidoesDaFatura(docs.map((x) => ({ ...x, temArquivo: !!x.arquivoNome })), cfg.avisoDias, agora)) {
      itens.push({ ...d, ler: id ? async () => doArquivo(await arquivoDoDocumento(empresaId, id)) : null });
    }
  }
  return { numero: numeroFatura(m.numero), itens };
}

export async function documentosDaFatura(u: Session["user"], medicaoId: string, agora = new Date()): Promise<DocumentoDaFatura[] | null> {
  const r = await itensDaFatura(u, medicaoId, agora);
  return r && r.itens.length ? r.itens.map(({ ler: _ler, ...d }) => d) : null;
}

/** O zip com o que está em dia. A vencida e a que falta não entram: o órgão devolve a fatura por causa delas */
export async function zipDosDocumentosDaFatura(u: Session["user"], medicaoId: string, agora = new Date()): Promise<ArquivoGerado | null> {
  const r = await itensDaFatura(u, medicaoId, agora);
  if (!r) return null;
  const arquivos: ArquivoZip[] = [];
  for (const i of r.itens) {
    const a = await i.ler?.();
    if (a) arquivos.push({ nome: `${String(arquivos.length + 1).padStart(2, "0")} ${i.nome.replace(/\//g, "-")}.${a.ext}`, bytes: a.bytes, data: agora });
  }
  return arquivos.length ? { bytes: montarZip(arquivos, agora), nomeArquivo: `fatura-${r.numero}-documentos.zip` } : null;
}
