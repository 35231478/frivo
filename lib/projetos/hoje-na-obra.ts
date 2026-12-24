/**
 * HOJE NA OBRA (o quadro do Resumo) — a regra pura: o andamento por andar e o que a tela recebe. Só junta o que já está
 * registrado (etapas, visitas, planilha de custo e estoque, pausas); não grava nada. O servidor está em
 * hoje-na-obra-server.ts e a tela em components/projetos/hoje-na-obra.tsx.
 */
import { andarDoNome } from "@/lib/projetos/andar";
import type { Situacao as SituacaoDaVisita } from "@/lib/operacao/situacao";

export interface LinhaAndamento { chave: string; nome: string; /** Quantas etapas a linha junta */ etapas: number; concluidas: number; avanco: number }
export interface AndamentoDaObra { porAndar: boolean; linhas: LinhaAndamento[] }

export interface VisitaDeHoje {
  id: string; osId: string; numero: string; etapa: string | null;
  /** A equipe e as pessoas ("Equipe Norte", "Lia Souza"); vazio = sem colaborador */
  equipe: string | null; pessoas: string[];
  /** "08:00"; null = sem hora marcada */ hora: string | null;
  situacao: SituacaoDaVisita;
}
export interface MaterialQueFalta { produtoId: string; descricao: string; quantidade: number; unidade: string; etapa: string | null }
export interface ImpedimentoAberto { id: string; osId: string; numero: string; etapa: string | null; motivo: string; observacao: string | null; /** ISO */ desde: string }

export interface HojeNaObra {
  visitas: VisitaDeHoje[];
  /** null = a obra não tem material previsto na planilha de custo */
  materiais: MaterialQueFalta[] | null;
  impedimentos: ImpedimentoAberto[];
}

type EtapaDoAndamento = { id: string; nome: string; peso: number; avanco: number };

const media = (l: EtapaDoAndamento[]): number => {
  const pesos = l.reduce((s, e) => s + e.peso, 0);
  // Sem peso, todas valem igual
  const v = pesos > 0 ? l.reduce((s, e) => s + e.avanco * e.peso, 0) / pesos : l.reduce((s, e) => s + e.avanco, 0) / l.length;
  // Só chega a 100 com tudo concluído (99,99 não vira 100)
  return l.every((e) => e.avanco >= 100) ? 100 : Math.min(99.9, Math.round(v * 10) / 10);
};

/**
 * O andamento por andar: as etapas do mesmo andar juntas, na ordem dos andares, com a média pelo peso; as que não têm andar
 * no nome ficam cada uma na sua linha, depois. Sem nenhum andar, uma linha por etapa.
 */
export function andamentoPorAndar(etapas: readonly EtapaDoAndamento[]): AndamentoDaObra {
  const andares = new Map<string, { nome: string; torre: string; andar: number; etapas: EtapaDoAndamento[] }>();
  const soltas: LinhaAndamento[] = [];
  for (const e of etapas) {
    const andar = /andar|pavimento|piso|[ºª°]/i.test(e.nome) ? andarDoNome(e.nome) : null;
    if (andar === null) { soltas.push({ chave: e.id, nome: e.nome, etapas: 1, concluidas: e.avanco >= 100 ? 1 : 0, avanco: e.avanco }); continue; }
    // Na obra com mais de uma torre, o 3º andar de cada uma é uma linha
    const torre = /\b(torre|bloco)\s+([a-z0-9]+)\b/i.exec(e.nome)?.[0].replace(/\s+/g, " ") ?? "";
    const chave = `${torre.toLowerCase()}|${andar}`;
    const linha = andares.get(chave) ?? { nome: `${torre && `${torre} · `}${andar}º andar`, torre, andar, etapas: [] };
    linha.etapas.push(e);
    andares.set(chave, linha);
  }
  const linhas = [...andares.entries()]
    .sort(([, a], [, b]) => a.torre.localeCompare(b.torre, "pt-BR", { numeric: true, sensitivity: "base" }) || a.andar - b.andar)
    .map(([chave, l]) => ({ chave, nome: l.nome, etapas: l.etapas.length, concluidas: l.etapas.filter((e) => e.avanco >= 100).length, avanco: media(l.etapas) }));
  return { porAndar: linhas.length > 0, linhas: [...linhas, ...soltas] };
}
