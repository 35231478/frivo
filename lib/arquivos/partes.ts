/**
 * ARQUIVOS FORA DO BANCO — arquivo grande enviado em PARTES. Cada parte fica guardada com uma chave fixa (a mesma parte
 * reenviada não duplica) e some quando o arquivo inteiro é montado. O banco nunca aponta para uma parte.
 */
import { armazenamento } from "@/lib/arquivos/armazenamento";
import { sha256Hex } from "@/lib/arquivos/chave";

const chaveDaParte = (empresaId: string, envio: string, n: number) =>
  `${empresaId}/os-anexo/partes/${sha256Hex(Buffer.from(envio)).slice(0, 32)}-${n}.bin`;

/** Guarda a parte. Reenvio da mesma parte: ok. Falhou ou desligado: false */
export async function guardarParte(empresaId: string, envio: string, n: number, bytes: Uint8Array): Promise<boolean> {
  const a = await armazenamento();
  if (!a) return false;
  const chave = chaveDaParte(empresaId, envio, n);
  const igual = async () => {
    const tem = await a.ler(chave).catch(() => null);
    return !!tem && tem.length === bytes.length && sha256Hex(tem) === sha256Hex(bytes);
  };
  try {
    await a.gravar(chave, bytes, "application/octet-stream");
    return true;
  } catch {
    if (await igual()) return true;
    // Uma gravação cortada no meio: troca pela parte inteira
    await a.apagar(chave).catch(() => {});
    try { await a.gravar(chave, bytes, "application/octet-stream"); return true; } catch { return false; }
  }
}

/** O arquivo inteiro, na ordem; null se falta alguma parte */
export async function juntarPartes(empresaId: string, envio: string, total: number): Promise<Uint8Array | null> {
  const a = await armazenamento();
  if (!a) return null;
  const partes: Uint8Array[] = [];
  for (let n = 0; n < total; n++) {
    const p = await a.ler(chaveDaParte(empresaId, envio, n)).catch(() => null);
    if (!p) return null;
    partes.push(p);
  }
  return new Uint8Array(Buffer.concat(partes));
}

export async function apagarPartes(empresaId: string, envio: string, total: number): Promise<void> {
  const a = await armazenamento();
  if (!a) return;
  await Promise.all(Array.from({ length: total }, (_, n) => a.apagar(chaveDaParte(empresaId, envio, n)).catch(() => {})));
}
