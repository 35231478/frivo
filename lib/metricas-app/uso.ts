/**
 * ITEM 9 (2ª rodada): MÉTRICAS DO APP — o que o app do técnico mede do próprio uso e envia ao servidor. Puro: serve ao
 * aparelho (monta o envio), ao servidor (valida) e aos testes.
 *
 * O app junta as medições no aparelho e manda em lote para `ROTA_MEDICOES` (POST { medicoes: [...] }), quando houver
 * sinal. Cada medição leva um id gerado no aparelho: reenviar o mesmo lote não duplica. A medição nunca trava o trabalho:
 * o que o servidor recusar (lote inválido, módulo desligado, medição desligada) o app descarta, sem tentar de novo.
 *
 *  - TOQUES:    toques na tela enquanto um equipamento está aberto na OS (`equipamentoId`), somados no aparelho. Sem
 *               equipamento (null), os toques da OS fora de um equipamento.
 *  - TELA:      segundos com a OS aberta e o app na frente (a tela apagada ou outro app em cima não contam).
 *  - FOTOS:     fotos da câmera rápida que saíram com o equipamento sugerido pelo QR (`fotos`) e quantas delas o técnico
 *               trocou de equipamento antes de salvar (`corrigidas`). Foto sem sugestão não entra.
 *  - CONCLUSAO: o último registro do serviço no aparelho (`fimServicoEm`: o último equipamento concluído, a última foto,
 *               resposta ou material) e o toque em Concluir (`concluidoEm`), as duas na hora do aparelho.
 *
 * HOJE NENHUMA TELA DO APP MEDE NEM ENVIA (24/12): a chave "Medir o uso do app" e o painel saíram da tela até a medição
 * existir. A rota, a coluna (`ConfigApp.medirUso`; desligada, o servidor descarta o que chegar) e as contas ficam.
 */
import { z } from "zod";

export const ROTA_MEDICOES = "/api/tecnico/metricas";
/** Quantas medições cabem num envio */
export const MEDICOES_POR_ENVIO = 200;
/** Os limites de cada medição (acima disso é engano do aparelho: o lote é recusado inteiro) */
export const TOQUES_MAX = 5000;
/** 12 horas */
export const SEGUNDOS_MAX = 12 * 3600;
export const FOTOS_MAX = 500;

export const TIPOS_MEDICAO = ["TOQUES", "TELA", "FOTOS", "CONCLUSAO"] as const;
export type TipoMedicao = (typeof TIPOS_MEDICAO)[number];

const id = z.string().trim().min(8).max(64).regex(/^[A-Za-z0-9_-]+$/, "Equipamento não reconhecido. Atualize a tela e tente de novo.");
const ref = z.string().trim().min(1).max(64);
const instante = z.string().datetime({ offset: true });
const base = { id, atividadeId: ref, em: instante };

export const medicaoSchema = z.discriminatedUnion("tipo", [
  z.object({ ...base, tipo: z.literal("TOQUES"), equipamentoId: ref.nullable(), toques: z.number().int().min(1).max(TOQUES_MAX) }).strict(),
  z.object({ ...base, tipo: z.literal("TELA"), segundos: z.number().int().min(1).max(SEGUNDOS_MAX) }).strict(),
  z.object({ ...base, tipo: z.literal("FOTOS"), fotos: z.number().int().min(1).max(FOTOS_MAX), corrigidas: z.number().int().min(0).max(FOTOS_MAX) }).strict(),
  z.object({ ...base, tipo: z.literal("CONCLUSAO"), fimServicoEm: instante, concluidoEm: instante }).strict(),
]).superRefine((m, ctx) => {
  if (m.tipo === "FOTOS" && m.corrigidas > m.fotos) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Mais fotos corrigidas que fotos." });
  if (m.tipo === "CONCLUSAO" && Date.parse(m.concluidoEm) < Date.parse(m.fimServicoEm)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Concluído antes do fim do serviço." });
});
export type Medicao = z.infer<typeof medicaoSchema>;

export const envioMedicoesSchema = z.object({ medicoes: z.array(medicaoSchema).min(1).max(MEDICOES_POR_ENVIO) }).strict();
export type EnvioMedicoes = z.infer<typeof envioMedicoesSchema>;

/** A resposta do servidor: `medindo` falso = a empresa desligou (o app para de medir até a configuração voltar) */
export interface RespostaMedicoes { medindo: boolean; gravadas: number }

/** A linha a gravar (app_metricas), já com a OS da atividade e o usuário da sessão */
export function linhaDaMedicao(m: Medicao, dono: { empresaId: string; usuarioId: string; ordemServicoId: string }) {
  return {
    empresaId: dono.empresaId, usuarioId: dono.usuarioId, ordemServicoId: dono.ordemServicoId,
    atividadeId: m.atividadeId, clientId: m.id, tipo: m.tipo, registradoEm: new Date(m.em),
    equipamentoId: m.tipo === "TOQUES" ? m.equipamentoId : null,
    toques: m.tipo === "TOQUES" ? m.toques : null,
    segundos: m.tipo === "TELA" ? m.segundos : null,
    fotos: m.tipo === "FOTOS" ? m.fotos : null,
    fotosCorrigidas: m.tipo === "FOTOS" ? m.corrigidas : null,
    fimServicoEm: m.tipo === "CONCLUSAO" ? new Date(m.fimServicoEm) : null,
    concluidoEm: m.tipo === "CONCLUSAO" ? new Date(m.concluidoEm) : null,
  };
}
