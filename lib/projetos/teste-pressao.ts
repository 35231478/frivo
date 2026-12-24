/**
 * PROJETOS / OBRAS (D-62) — o teste de pressão e vácuo: as medidas que as respostas dos formulários trazem, para o termo
 * de entrega. Regra PURA: a medida é reconhecida pelo texto da pergunta, no formulário da biblioteca ou no da empresa.
 */
import { z } from "zod";

export const MEDIDAS_DO_TESTE = ["PRESSAO", "DURACAO", "VACUO", "VACUO_DESLIGADA"] as const;
export type MedidaDoTeste = (typeof MEDIDAS_DO_TESTE)[number];
export const LABEL_MEDIDA_TESTE: Record<MedidaDoTeste, string> = { PRESSAO: "Pressão", DURACAO: "Duração", VACUO: "Vácuo", VACUO_DESLIGADA: "Vácuo, bomba desligada" };

const normal = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** A medida que a pergunta guarda (null = não é do teste): a pressão de sucção, por exemplo, é do funcionamento */
export function medidaDaPergunta(pergunta: string): MedidaDoTeste | null {
  const p = normal(pergunta);
  if (/tempo/.test(p)) return null;
  if (/vacuo/.test(p)) return /desligad/.test(p) ? "VACUO_DESLIGADA" : "VACUO";
  const doTeste = /estanqueidade|hidrostatic|teste/.test(p);
  if (doTeste && /pressao/.test(p)) return "PRESSAO";
  return doTeste && /duracao/.test(p) ? "DURACAO" : null;
}

export interface RespostaDoTeste { equipamentoId: string; pergunta: string; unidade: string; resposta: string | null; dia: string }
export interface TesteDoEquipamento { dia: string; medidas: Partial<Record<MedidaDoTeste, string>> }

/** O último valor de cada medida por equipamento, e o dia da mais recente */
export function testesPorEquipamento(respostas: readonly RespostaDoTeste[]): Map<string, TesteDoEquipamento> {
  const r = new Map<string, TesteDoEquipamento>();
  for (const x of [...respostas].sort((a, b) => a.dia.localeCompare(b.dia))) {
    const medida = medidaDaPergunta(x.pergunta), valor = (x.resposta ?? "").trim();
    if (!medida || !valor) continue;
    const n = Number(valor.replace(",", "."));
    const texto = Number.isFinite(n) ? n.toLocaleString("pt-BR", { maximumFractionDigits: 3 }) : valor;
    r.set(x.equipamentoId, { dia: x.dia, medidas: { ...r.get(x.equipamentoId)?.medidas, [medida]: [texto, x.unidade].filter(Boolean).join(" ") } });
  }
  return r;
}
/** As medidas que ao menos um equipamento tem, na ordem da tabela */
export const medidasPresentes = (testes: readonly { medidas: TesteDoEquipamento["medidas"] }[]) => MEDIDAS_DO_TESTE.filter((m) => testes.some((t) => t.medidas[m]));

export const MSG_EQUIPAMENTOS_TESTE = "Escolha os equipamentos do teste.";
export const testeSchema = z.object({
  equipamentoIds: z.array(z.string().min(1)).min(1, MSG_EQUIPAMENTOS_TESTE).max(200, "Até 200 equipamentos por OS."),
  formularios: z.record(z.string().min(1).max(60), z.string().min(3).max(120)).default({}),
});
export type TesteEntrada = z.infer<typeof testeSchema>;
