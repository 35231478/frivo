/**
 * Gravar uma edição conferindo se outra pessoa mudou o mesmo registro (lib/ao-mesmo-tempo/edicao): na recusa `mudou`,
 * mostra quem, a hora e o que mudou, e só grava por cima com a confirmação. "Voltar" devolve a própria recusa: a tela
 * fica aberta com o que foi digitado e mostra a frase.
 */
import { confirmar } from "@/components/ui/avisos";

export async function gravarConferindoMudanca(url: string, corpo: Record<string, unknown>, method = "PUT"): Promise<Response> {
  const mandar = (c: Record<string, unknown>) => fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(c) });
  const res = await mandar(corpo);
  if (res.status !== 409) return res;
  const d = await res.clone().json().catch(() => null);
  if (!d?.mudou) return res;
  const porCima = await confirmar({
    titulo: "Alterado por outra pessoa", mensagem: `${d.erro} Salvar agora substitui essa alteração.`,
    confirmarTexto: "Salvar mesmo assim", cancelarTexto: "Voltar", perigo: true,
  });
  return porCima ? mandar({ ...corpo, gravarPorCima: true }) : res;
}
