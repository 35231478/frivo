/** Os campos do cadastro do veículo conferidos quando duas pessoas editam juntas (lib/ao-mesmo-tempo/cadastro) */
import type { CampoDoCadastro } from "@/lib/ao-mesmo-tempo/cadastro";
import { paraLocalBR } from "@/lib/fuso";
import { lerValorDespesa } from "@/lib/veiculos/despesas";
import { LABELS_STATUS_VEICULO } from "@/lib/veiculos/status";

export interface DocumentoDoVeiculo { tipo: string; nome: string; arquivoUrl?: string | null; dataVencimento?: Date | string | null; dataInicioValidade?: Date | string | null; valor?: unknown; contaPagarId?: string | null; infracaoEm?: Date | string | null; condutorId?: string | null }
const dia = (v: Date | string | null | undefined) => (v ? (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10) : "");
const quandoLocal = (v: Date | string) => (v instanceof Date ? paraLocalBR(v) : v.length === 10 ? `${v}T12:00` : v.slice(0, 16));
const doArquivo = (v: string | null | undefined) => (v ? `${v.length}:${v.slice(-24)}` : "");

/** A lista de documentos em poucas letras (o arquivo entra pelo tamanho e pelo fim): o que a tela manda e o que a rota compara */
export const resumoDosDocumentos = (docs: readonly DocumentoDoVeiculo[]) =>
  docs.map((d) => [d.tipo, d.nome.trim(), dia(d.dataVencimento), dia(d.dataInicioValidade), (lerValorDespesa(d.valor == null ? "" : String(d.valor)) ?? 0).toFixed(2), doArquivo(d.arquivoUrl),
    // A multa só entra quando há: a lista de quem abriu a tela antes desta versão continua igual
    ...(d.infracaoEm ? [quandoLocal(d.infracaoEm), d.condutorId ?? ""] : [])])
    .sort((a, b) => (a.join() < b.join() ? -1 : 1));
export const resumoDasFotos = (fotos: readonly string[], rotulos: readonly string[]) => fotos.map((f, i) => [rotulos[i] ?? "", doArquivo(f)]);

/** O mesmo documento (tipo, nome e vencimento) sem a conta que ele já gerou, porque a tela abriu antes: a conta volta para
 *  ele. Sem isto, salvar de novo criava a segunda conta a pagar do mesmo IPVA */
export function comAContaJaGerada<T extends DocumentoDoVeiculo>(enviados: readonly T[], gravados: readonly DocumentoDoVeiculo[]): T[] {
  const chave = (d: DocumentoDoVeiculo) => [d.tipo, d.nome.trim().toLowerCase(), dia(d.dataVencimento)].join("|");
  const usadas = new Set(enviados.map((d) => d.contaPagarId).filter(Boolean));
  return enviados.map((d) => {
    if (d.contaPagarId) return d;
    const g = gravados.find((x) => x.contaPagarId && !usadas.has(x.contaPagarId) && chave(x) === chave(d));
    if (!g) return d;
    usadas.add(g.contaPagarId!);
    return { ...d, contaPagarId: g.contaPagarId };
  });
}

const nomes = (v: unknown) => (Array.isArray(v) ? v.map((d) => (d as string[])[1]).join(", ") : null);
export const CAMPOS_DO_VEICULO: Record<string, CampoDoCadastro> = {
  placa: { rotulo: "Placa" }, marca: { rotulo: "Marca" }, modelo: { rotulo: "Modelo" }, ano: { rotulo: "Ano" }, anoModelo: { rotulo: "Ano do modelo" },
  combustivel: { rotulo: "Combustível" }, cor: { rotulo: "Cor" }, tipo: { rotulo: "Tipo" }, chassi: { rotulo: "Chassi" }, renavam: { rotulo: "Renavam" },
  quilometragemAtual: { rotulo: "Quilometragem", tipo: "numero" },
  proximaRevisaoKm: { rotulo: "Próxima revisão (km)", tipo: "numero" },
  proximaRevisaoData: { rotulo: "Próxima revisão", tipo: "dia" },
  seguroVencimento: { rotulo: "Vencimento do seguro", tipo: "dia" },
  status: { rotulo: "Situação", texto: (v) => LABELS_STATUS_VEICULO[String(v)] ?? null },
  // O nome do responsável a rota completa (o gravado é o id)
  responsavelId: { rotulo: "Responsável" },
  observacoes: { rotulo: "Observações" },
  documentos: { rotulo: "Documentos", tipo: "lista", texto: nomes },
  fotos: { rotulo: "Fotos", tipo: "lista", texto: (v) => { const n = Array.isArray(v) ? v.length : 0; return n === 1 ? "1 foto" : `${n} fotos`; } },
};
