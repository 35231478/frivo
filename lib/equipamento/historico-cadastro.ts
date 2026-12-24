/**
 * O Histórico do cadastro do equipamento, como no Field: quem mudou o quê, de e para. Cada gravação do cadastro pelo
 * escritório (criar, editar, editar de dentro da OS, inativar, reativar) vira um registro em `equipamento_alteracoes`.
 * As correções feitas em campo pelo técnico já têm a sua tabela (`equipamento_alteracoes_campo`) e entram na mesma
 * linha do tempo. Só leitura na tela: vem do que foi gravado.
 */
export type AcaoEquipamento = "CRIADO" | "ATUALIZADO" | "INATIVADO" | "REATIVADO" | "TROCADO" | "CAMPO";

export interface AlteracaoCampo {
  campo: string;
  rotulo: string;
  de: string | null;
  para: string | null;
}

/** Os campos do cadastro que entram no histórico, com o rótulo da tela (na ordem da aba Geral) */
export const CAMPOS_DO_HISTORICO_EQUIPAMENTO: Record<string, string> = {
  fotos: "Imagem",
  local: "Local",
  setor: "Setor",
  localizacao: "Ambiente",
  numeroSerie: "Nº de série",
  tipoNome: "Tipo",
  nome: "Nome",
  marca: "Marca",
  modelo: "Modelo",
  patrimonio: "TAG",
  capacidade: "Capacidade",
  anoFabricacao: "Ano de fabricação",
  fluido: "Fluido refrigerante",
  tensao: "Tensão",
  potencia: "Potência",
  fase: "Fase",
  correnteNominal: "Corrente nominal",
  temperaturaMin: "Temperatura mínima (°C)",
  temperaturaMax: "Temperatura máxima (°C)",
  dataInstalacao: "Instalação",
  dataFabricacao: "Fabricação",
  garantiaInicio: "Início da garantia",
  garantiaAte: "Fim da garantia",
  observacoesTecnicas: "Observações técnicas",
  observacoes: "Observações",
  ligadaA: "Ligada a",
  externaMarca: "Unidade externa: marca",
  externaModelo: "Unidade externa: modelo",
  externaNumeroSerie: "Unidade externa: nº de série",
  externaLocal: "Unidade externa: local",
  ativo: "Situação",
};

const DOIS = (n: number) => String(n).padStart(2, "0");

/** O valor como texto da tela: vazio vira null; datas em dd/mm/aaaa; a imagem conta as fotos; a situação, Ativo ou Inativo */
export function textoDoValorEquipamento(campo: string, v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (campo === "ativo") return v ? "Ativo" : "Inativo";
  if (campo === "fotos") {
    const n = Array.isArray(v) ? v.filter(Boolean).length : 0;
    return n ? (n === 1 ? "1 foto" : `${n} fotos`) : null;
  }
  if (v instanceof Date) return `${DOIS(v.getUTCDate())}/${DOIS(v.getUTCMonth() + 1)}/${v.getUTCFullYear()}`;
  if (typeof v === "string" && /^(data|garantia)/.test(campo) && /^\d{4}-\d{2}-\d{2}/.test(v)) {
    const [a, m, d] = v.slice(0, 10).split("-");
    return `${d}/${m}/${a}`;
  }
  if (typeof v === "number") return v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
  if (typeof v === "boolean") return v ? "Sim" : "Não";
  const s = String(v).trim();
  return s ? s : null;
}

/** As fotos mudaram? Trocar uma foto por outra também conta, mesmo com a mesma quantidade */
function fotosMudaram(antes: unknown, depois: unknown): boolean {
  const a = Array.isArray(antes) ? antes : [];
  const d = Array.isArray(depois) ? depois : [];
  return a.length !== d.length || a.some((x, i) => x !== d[i]);
}

/** O que mudou entre o antes e o depois, só nos campos do histórico, na ordem da tela */
export function diferencasDoEquipamento(antes: Record<string, unknown> | null, depois: Record<string, unknown>): AlteracaoCampo[] {
  const lista: AlteracaoCampo[] = [];
  for (const [campo, rotulo] of Object.entries(CAMPOS_DO_HISTORICO_EQUIPAMENTO)) {
    if (!(campo in depois)) continue;
    const de = antes ? textoDoValorEquipamento(campo, antes[campo]) : null;
    const para = textoDoValorEquipamento(campo, depois[campo]);
    const mudou = campo === "fotos" ? fotosMudaram(antes?.[campo], depois[campo]) : de !== para;
    if (mudou) lista.push({ campo, rotulo, de, para });
  }
  return lista;
}

/** A frase do cartão, como no Field: "Elano Lau atualizou o equipamento" */
export function fraseDaAlteracaoEquipamento(acao: AcaoEquipamento, quem: string | null): string {
  const q = quem?.trim() || null;
  switch (acao) {
    case "CRIADO": return q ? `Equipamento cadastrado por ${q}` : "Equipamento cadastrado";
    case "INATIVADO": return q ? `${q} inativou o equipamento` : "Equipamento inativado";
    case "REATIVADO": return q ? `${q} reativou o equipamento` : "Equipamento reativado";
    case "TROCADO": return q ? `${q} trocou por outro equipamento` : "Trocado por outro equipamento";
    case "CAMPO": return q ? `${q} corrigiu o cadastro em campo` : "Cadastro corrigido em campo";
    default: return q ? `${q} atualizou o equipamento` : "Equipamento atualizado";
  }
}
