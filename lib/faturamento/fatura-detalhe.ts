/**
 * Faturar o mês (PR2): o detalhe da fatura. Regras puras, sem Prisma, usadas pela página e pelos testes:
 *  - o PRÓXIMO PASSO (um botão só, o que a fatura pede agora);
 *  - a LINHA DO TEMPO (gerada, enviada, aprovada, nota, boleto, paga);
 *  - O QUE ESTÁ DENTRO (contratos, OS e orçamentos, cada um com o link para a ficha).
 * Desenho em docs/faturar-o-mes.md, parte 3.
 */
import { numeroFatura } from "@/lib/faturamento/fatura";
import { rotuloDaOs } from "@/lib/os/rotulo";

/** "Fatura 21": o nome da fatura para quem lê, venha ela do Faturar o mês, do contrato ou do Faturar da OS */
export const rotuloFatura = (numero: string) => `Fatura ${numeroFatura(numero)}`;

/** O "Emitir nota" do próximo passo abre a emissão no quadro da NFS-e (components/fiscal/nfse-notas) */
export const EVENTO_EMITIR_NOTA = "frivo:emitir-nfse";

export type ChavePasso = "ENVIAR" | "AGUARDA_CLIENTE" | "PEDIDO" | "NOTA" | "BOLETO" | "RECEBIMENTO";

export interface ProximoPasso {
  chave: ChavePasso;
  rotulo: string;
}

/**
 * O que a fatura pede agora. Sem o módulo fiscal (ou sem permissão), a nota é a registrada à mão; sem o banco
 * ligado, o boleto é o gerado fora. Nota a caminho da prefeitura: nada a fazer até a resposta (null).
 */
export function proximoPasso(f: {
  status: string;
  /** Emite NFS-e aqui: módulo fiscal ligado e permissão Financeiro › fiscal */
  emiteNota: boolean;
  /** Banco ligado e permissão de emitir boleto */
  emiteBoleto: boolean;
  /** Alguma nota desta fatura está ENVIANDO/PROCESSANDO */
  notaEmAndamento?: boolean;
}): ProximoPasso | null {
  switch (f.status) {
    case "RASCUNHO": return { chave: "ENVIAR", rotulo: "Enviar para aprovação" };
    case "AGUARDANDO_APROVACAO": return { chave: "AGUARDA_CLIENTE", rotulo: "Reenviar o link" };
    case "AGUARDANDO_PC": return { chave: "PEDIDO", rotulo: "Informar pedido do cliente" };
    case "PC_RECEBIDO":
      if (f.notaEmAndamento) return null;
      return { chave: "NOTA", rotulo: f.emiteNota ? "Emitir nota" : "Registrar nota emitida" };
    case "NF_EMITIDA": return { chave: "BOLETO", rotulo: f.emiteBoleto ? "Gerar boleto" : "Registrar boleto gerado" };
    case "APROVADA":
    case "BOLETO_GERADO": return { chave: "RECEBIMENTO", rotulo: "Informar recebimento" };
    default: return null;
  }
}

export interface PassoDoTempo {
  chave: "GERADA" | "ENVIADA" | "APROVADA" | "NOTA" | "BOLETO" | "PAGA" | "CANCELADA";
  rotulo: string;
  /** Quando aconteceu (ISO); null = ainda não, ou aconteceu sem data guardada (veja `feito`) */
  data: string | null;
  feito: boolean;
}

type Data = Date | string | null | undefined;
const iso = (d: Data) => (d ? new Date(d).toISOString() : null);
const menor = (ds: Data[]) => ds.map(iso).filter(Boolean).sort()[0] ?? null;
const maior = (ds: Data[]) => ds.map(iso).filter(Boolean).sort().at(-1) ?? null;

/**
 * A linha do tempo da fatura, na ordem do ciclo. A nota vale autorizada (a do PlugNotas) ou registrada à mão; o boleto,
 * emitido no banco ou registrado à mão; paga, a data do pagamento da fatura ou do último recebimento das contas.
 * Cancelada: os passos feitos ficam e a cancelada fecha a linha.
 */
export function linhaDoTempo(f: {
  status: string;
  criadoEm: Data; dataEnvio?: Data; dataAprovacao?: Data; dataPagamento?: Data; atualizadoEm?: Data;
  nfNumero?: string | null; boletoUrl?: string | null; boletoCodigoBarras?: string | null;
  notas?: { status: string; autorizadaEm?: Data }[];
  contas?: { status: string; boletoStatus?: string | null; boletoEmitidoEm?: Data; dataRecebimento?: Data }[];
}): PassoDoTempo[] {
  const notas = (f.notas ?? []).filter((n) => n.status === "CONCLUIDO");
  const contas = (f.contas ?? []).filter((c) => c.status !== "CANCELADO");
  const boletos = contas.filter((c) => c.boletoStatus === "EMITIDO" || c.boletoStatus === "PAGO" || c.boletoEmitidoEm);
  const pagas = contas.length > 0 && contas.every((c) => c.status === "RECEBIDO");

  const nota = menor(notas.map((n) => n.autorizadaEm));
  const boleto = menor(boletos.map((c) => c.boletoEmitidoEm));
  const paga = iso(f.dataPagamento) ?? (pagas ? maior(contas.map((c) => c.dataRecebimento)) : null);

  const passos: PassoDoTempo[] = [
    { chave: "GERADA", rotulo: "Gerada", data: iso(f.criadoEm), feito: true },
    { chave: "ENVIADA", rotulo: "Enviada", data: iso(f.dataEnvio), feito: !!f.dataEnvio },
    { chave: "APROVADA", rotulo: "Aprovada", data: iso(f.dataAprovacao), feito: !!f.dataAprovacao },
    { chave: "NOTA", rotulo: "Nota", data: nota, feito: notas.length > 0 || !!f.nfNumero },
    { chave: "BOLETO", rotulo: "Boleto", data: boleto, feito: boletos.length > 0 || !!f.boletoUrl || !!f.boletoCodigoBarras },
    { chave: "PAGA", rotulo: "Paga", data: paga, feito: f.status === "PAGO" || pagas },
  ];
  if (f.status === "CANCELADA") {
    return [...passos.filter((p) => p.feito), { chave: "CANCELADA", rotulo: "Cancelada", data: iso(f.atualizadoEm), feito: true }];
  }
  return passos;
}

export interface ItemDentro {
  tipo: "CONTRATO" | "OS" | "ORCAMENTO";
  id: string;
  rotulo: string;
  href: string;
}

/**
 * O que a fatura cobra, sem repetir: os contratos (o da fatura e os das contas a receber), as OS (dos itens e dos
 * relatórios de medição completa) e os orçamentos dos itens. Em ordem: contratos, OS, orçamentos; dentro, pelo número.
 */
export function conteudoDaFatura(f: {
  contrato?: { id: string; numero: string } | null;
  contas?: { contrato?: { id: string; numero: string } | null }[];
  itens?: { ordemServico?: { id: string; numero: string } | null; orcamento?: { id: string; codigo: string } | null }[];
  relatorios?: { ordemServico?: { id: string; numero: string } | null }[];
}): ItemDentro[] {
  const vistos = new Map<string, ItemDentro>();
  const por = (i: ItemDentro) => { if (!vistos.has(`${i.tipo}:${i.id}`)) vistos.set(`${i.tipo}:${i.id}`, i); };
  const contrato = (c?: { id: string; numero: string } | null) => c && por({ tipo: "CONTRATO", id: c.id, rotulo: `Contrato ${c.numero}`, href: `/contratos/${c.id}` });
  const os = (o?: { id: string; numero: string } | null) => o && por({ tipo: "OS", id: o.id, rotulo: rotuloDaOs(o.numero), href: `/ordens/${o.id}` });
  contrato(f.contrato);
  for (const c of f.contas ?? []) contrato(c.contrato);
  for (const i of f.itens ?? []) os(i.ordemServico);
  for (const r of f.relatorios ?? []) os(r.ordemServico);
  for (const i of f.itens ?? []) if (i.orcamento) por({ tipo: "ORCAMENTO", id: i.orcamento.id, rotulo: `Orçamento ${i.orcamento.codigo}`, href: `/orcamentos/${i.orcamento.id}` });
  const ordem = { CONTRATO: 0, OS: 1, ORCAMENTO: 2 } as const;
  return [...vistos.values()].sort((a, b) => ordem[a.tipo] - ordem[b.tipo] || a.rotulo.localeCompare(b.rotulo, "pt-BR", { numeric: true }));
}

/** Destino do endereço antigo /financeiro/medicoes: sem filtro, a aba Faturas de Contas a receber; com filtro, a lista de faturas com o mesmo filtro. */
export function destinoMedicoesAntigo(sp: Record<string, string | string[] | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) for (const x of Array.isArray(v) ? v : [v]) if (x) q.append(k, x);
  const s = q.toString();
  return s ? `/financeiro/faturas?${s}` : "/financeiro/contas-receber?fatura=1";
}
