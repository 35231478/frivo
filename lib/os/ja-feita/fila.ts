/** O envio de tudo o que foi confirmado neste aparelho, uma vez por vez: a tela, o painel e outra aba não enviam juntos */
import { apagar, guardadasDe, guardar, type JaFeitaGuardada } from "@/lib/os/ja-feita/guardadas";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { enviar } from "@/lib/os/ja-feita/envio";
import { ROTULO_FALTA_COMPLETAR } from "@/lib/tecnico/linha-os";

let emCurso: Promise<JaFeitaGuardada[]> | null = null;

/** Os registros que terminaram agora: enviados ou recusados (os que esperam o sinal ficam fora) */
export function enviarPendentes(usuarioId: string): Promise<JaFeitaGuardada[]> {
  const rodar = async () => {
    const prontas: JaFeitaGuardada[] = [];
    for (const g of (await guardadasDe(usuarioId)).filter((x) => x.confirmadaEm && !x.enviada)) {
      const r = await enviar(g, { guardar });
      if (r.enviada || r.erro) prontas.push(r);
      if (r.enviada && r.concluida && !r.avisos?.length) await apagar(r.chave);
    }
    return prontas;
  };
  emCurso ??= (typeof navigator !== "undefined" && navigator.locks
    ? navigator.locks.request("frivo-ja-feitas", { ifAvailable: true }, (livre) => (livre ? rodar() : [])) as Promise<JaFeitaGuardada[]>
    : rodar()).finally(() => { emCurso = null; });
  return emCurso;
}

/** "OS-123 registrada." e, quando não concluiu, como ela ficou (no app, com o nome que ela tem no Meu dia) */
export const resumoDoEnvio = (g: JaFeitaGuardada) => `${rotuloDaOs(g.os?.numero ?? "")} registrada${g.concluida ? "" : g.app ? `. ${ROTULO_FALTA_COMPLETAR}` : ", em andamento"}.`;

/** A OS registrada, na tela de quem registrou */
export const enderecoDaOs = (g: JaFeitaGuardada) => (g.app ? `/tecnico?ver=os&a=${g.os!.atividadeId}` : `/ordens/${g.os!.id}`);
