/**
 * Orçamentos sorteados para a prova do documento: de 1 a 80 itens, com e sem logo, equipamento, pavimento, desconto,
 * parcelas, fotos e textos longos. O sorteio tem semente fixa: o caso 17 é sempre o mesmo. Uso:
 *
 *   node tests/pdfs/gerar.mjs --so orcamento-sorteado --sorteio 1-60 --saida <pasta>
 */
import { D, EMISSAO, clienteDo, empresaDo, itensDo, png, somaDe, type Caso } from "./casos";

const faixa = /^(\d+)-(\d+)$/.exec(process.env.PDFS_SORTEIO ?? "");
export const SORTEADOS = faixa ? Array.from({ length: Number(faixa[2]) - Number(faixa[1]) + 1 }, (_, i) => Number(faixa[1]) + i) : [];

const sorteador = (semente: number) => {
  let s = (semente * 2654435761) >>> 0;
  const um = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { ate: (n: number) => Math.floor(um() * n), chance: (p: number) => um() < p, de: <T,>(l: readonly T[]) => l[Math.floor(um() * l.length)] };
};
const CONDICAO = "Aparelhos instalados com nível, dreno por gravidade e vácuo de 500 mícrons, com registro das pressões e das correntes de partida no relatório de entrega. ";

export function orcamentoSorteado(n: number) {
  const r = sorteador(n), itens = n % 5 === 0 ? 1 + r.ate(6) : 1 + r.ate(80), logo = r.de(["normal", "sem", "larga", "alta"] as const);
  const c: Caso = { id: `s${n}`, itens, longo: r.chance(0.2), logo, texto: "" };
  const comEquipamento = r.chance(0.6), comPavimento = r.chance(0.35), proposta = r.chance(0.15), venda = !proposta && r.chance(0.15), aprovado = r.chance(0.3);
  const tipos = 1 + r.ate(comEquipamento && r.chance(0.3) ? 12 : 4);
  const equipamento = !comEquipamento && !proposta ? [] : Array.from({ length: 1 + r.ate(40) }, (_, i) => ({
    id: `q${i}`, nome: `Equipamento ${i + 1}`, tipo: "OUTRO", capacidade: String(9000 + (i % tipos) * 3000), fluido: i % tipos ? "R-410A" : "R-32", tensao: "220",
    localizacao: r.chance(0.1) ? null : i % tipos ? `Sala ${i + 1}` : `Consultório ${i + 1}`, setor: null, tipoEquipamento: { nome: ["Split hi-wall", "Cassete", "Piso-teto"][(i % tipos) % 3] }, unidade: { nome: r.chance(0.5) ? "Matriz" : "Filial" },
  }));
  const pavimentos = ["Térreo", "1º pavimento", "2º pavimento", "Cobertura"].slice(0, 2 + r.ate(3));
  const linhas = itensDo(c).map((i, k) => ({
    ...i, unidade: null,
    equipamentoIds: comEquipamento && r.chance(0.8) ? equipamento.filter((_, e) => e % Math.max(1, itens) === k % equipamento.length || r.chance(0.05)).map((e) => e.id) : [],
    pavimento: comPavimento ? pavimentos[Math.floor((k / itens) * pavimentos.length)] : null, ambiente: comPavimento && r.chance(0.5) ? `Ala ${k % 2 ? "norte" : "sul"}` : null,
    descricaoDetalhada: null, observacao: r.chance(0.15) ? CONDICAO : null, metrosLinha: r.chance(0.1) ? 7.5 : null,
  }));
  const corte = comPavimento || r.chance(0.3) ? itens : Math.ceil(itens * 0.6);
  const servicos = linhas.slice(0, corte).map((i) => ({ ...i, materiais: r.chance(0.15) ? [{ descricao: "Tubo de cobre 1/4", quantidade: 5, unidade: "m" }, { descricao: "Filtro secador", quantidade: 1, unidade: "un" }] : [], servico: { nome: i.descricao, unidade: r.de(["un", "h", "m²", null]) } }));
  const produtos = linhas.slice(corte).map((i) => ({ ...i, produto: { nome: i.descricao, unidade: r.de(["un", "m", "kg"]) } }));
  const totalServicos = somaDe(servicos), totalProdutos = somaDe(produtos), desconto = r.chance(0.5) ? 1 + r.ate(15) : 0, iss = r.chance(0.3) ? 5 : 0;
  const base = Math.round((totalServicos * (1 - desconto / 100) + totalProdutos) * 100) / 100, valorIss = Math.round(totalServicos * (1 - desconto / 100) * iss) / 100;
  const foto = (k: number) => ({ id: `f${k}`, tipo: "FOTO", nome: `Foto ${k + 1}`, mime: "image/png", tamanho: 1, legenda: r.chance(0.7) ? "Condensadora com a serpentina suja" : null, origem: r.chance(0.5) ? "OS-0031" : null, equipamentoId: r.chance(0.6) ? "q0" : null, ordem: k, criadoEm: EMISSAO });
  const parcelas = r.chance(0.5) ? 1 + r.ate(8) : 0, totalGeral = Math.round((base + valorIss) * 100) / 100;
  const orcamento = {
    id: "o1", empresaId: "e1", codigo: `ORC-2026-${String(n).padStart(4, "0")}`, nome: "Troca dos aparelhos da clínica", status: aprovado ? "APROVADO" : "ENVIADO",
    tipo: proposta ? "PROPOSTA_CONTRATO" : "SERVICO", dataVenda: venda ? EMISSAO : null, descricao: r.chance(0.6) ? CONDICAO.trim() : null, observacao: r.chance(0.4) ? CONDICAO.repeat(1 + r.ate(8)).trim() : null,
    validadeEm: D("2027-01-22T12:00:00Z"), prazoExecucao: r.chance(0.7) ? "15 dias úteis" : null, formaPagamento: r.chance(0.7) ? "Entrada e saldo em boleto" : null,
    garantiaServico: r.chance(0.7) ? "90 dias" : null, garantiaPecas: r.chance(0.5) ? "1 ano, do fabricante" : null, naoIncluso: r.chance(0.5) ? "Obra civil\nAndaimes\nEnergia elétrica no local" : null, normas: r.chance(0.5) ? ["PMOC", "NBR 16401"] : [],
    parcelasPlano: !parcelas || proposta ? null : Array.from({ length: parcelas }, (_, k) => ({ valor: Math.round((totalGeral / parcelas) * 100) / 100, vencimento: `2027-${String(2 + k).padStart(2, "0")}-10`, forma: "BOLETO" })),
    artNumero: null, responsavelTecnico: r.chance(0.5) ? { nome: "Pessoa Técnica", formacao: "Engenharia mecânica", crea: "12345", registroUf: "MT", rnp: null } : null, responsavelTecnicoId: null,
    unidade: r.chance(0.5) ? { nome: "Matriz", endereco: "Rua das Flores", numero: "10", bairro: "Centro", cidade: "Cuiabá", estado: "MT", cep: "78000000" } : null, contatoCliente: null, criadoEm: EMISSAO, enviadoEm: EMISSAO,
    totalServicos, totalProdutos, totalDespesas: 0, descontoServicos: desconto, tipoDescontoServicos: "PERCENTUAL", descontoProdutos: 0, tipoDescontoProdutos: "PERCENTUAL", descontoValor: 0, descontoPercent: 0,
    issAliquota: iss, valorIss, totalGeral, assinadoEm: aprovado ? D("2026-12-28T10:12:00-03:00") : null, assinadoPor: aprovado ? "Marina Teste" : null, assinadoCpf: aprovado ? "52998224725" : null, assinaturaUrl: aprovado && r.chance(0.6) ? png(320, 110, undefined, true) : null,
    servicos, produtos, despesas: [], ordensServico: [], mostrarMateriais: true, cobrancaMateriais: "INCLUSO", anexos: r.chance(0.35) ? Array.from({ length: 1 + r.ate(9) }, (_, k) => foto(k)) : [], envios: [],
    equipamentosCobertos: proposta ? equipamento.map((e) => e.id) : [], empresa: { ...empresaDo(c), registroCrea: r.chance(0.5) ? "12345/D-MT" : null, configuracao: { portalCorPrimaria: r.de([null, "#0e7490", "#f97316", "#facc15", "#7c3aed", "#111827"]) } },
    cliente: clienteDo(c), vendedor: r.chance(0.7) ? { id: "v1", nome: "Pessoa Vendedora" } : null, criadoPor: null,
    ...(proposta && { valorMensal: 1845.9, frequenciaContrato: "MENSAL", diaExecucao: 5, dataInicioContrato: D("2027-01-01T12:00:00Z"), vigenciaMeses: 12, dataFimContrato: D("2027-12-31T12:00:00Z"), diaFaturamento: 1, visitasPorPeriodo: 1, prazoEmergencial: 4, prazoNormal: 24, horarioAtendimento: "segunda a sexta, 8h às 18h", termoReferencia: r.chance(0.3) ? CONDICAO.repeat(20) : null }),
  };
  return { orcamento, equipamento };
}
