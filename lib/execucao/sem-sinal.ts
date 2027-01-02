/**
 * O toque foi dado sem sinal? A fila do aparelho sobe na hora quando há rede; passado um minuto entre o toque e o
 * envio, o técnico estava sem sinal e já fez o que o toque diz. As regras que avisam antes (uma OS por vez, OS de outro
 * dia) já foram conferidas no aparelho, com o que ele sabia: recusar agora só perderia o que foi feito.
 */
import { horarioDoToque } from "@/lib/tecnico/aviso-cliente";

export const TOQUE_SEM_SINAL_MS = 60_000;

export const toqueSemSinal = (relogio: { em?: string | null; agoraAparelho?: string | null }, agora: number = Date.now()): boolean =>
  horarioDoToque(relogio.em, agora, relogio.agoraAparelho).atrasoMs > TOQUE_SEM_SINAL_MS;
