/**
 * Envio que trata o lançamento repetido (lib/ao-mesmo-tempo/repetida): na recusa `repetida`, mostra quem já registrou e
 * a hora e pergunta se é para registrar outro igual. Cancelar devolve a própria recusa, e a tela mostra a frase.
 */
import { confirmar } from "@/components/ui/avisos";

export async function enviarConferindoRepetida(url: string, corpo: Record<string, unknown>, method = "POST", aoPerguntar?: () => void): Promise<Response> {
  const mandar = (c: Record<string, unknown>) => fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(c) });
  const res = await mandar(corpo);
  if (res.status !== 409) return res;
  const d = await res.clone().json().catch(() => null);
  if (!d?.repetida) return res;
  aoPerguntar?.();
  const outro = await confirmar({ titulo: "Lançamento repetido", mensagem: `${d.erro} Registrar outro igual?`, confirmarTexto: "Registrar outro" });
  return outro ? mandar({ ...corpo, confirmarRepetida: true }) : res;
}
