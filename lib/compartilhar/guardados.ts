/** Os arquivos compartilhados, guardados no aparelho (Cache Storage): o service worker grava e a tela lê e apaga */
import { CACHE_COMPARTILHADO, CAMPO_ARQUIVOS, MAX_ARQUIVOS, ROTA_RECEBIDO, VALIDADE_MS, enderecoGuardado } from "./regras";

/** Guarda estes no lugar dos que havia (nenhum = apaga) */
export async function guardarCompartilhados(arquivos: File[], armazem: CacheStorage = caches, agora = Date.now()) {
  await armazem.delete(CACHE_COMPARTILHADO);
  if (!arquivos.length) return;
  const c = await armazem.open(CACHE_COMPARTILHADO);
  for (const [i, f] of arquivos.entries()) {
    await c.put(enderecoGuardado(i), new Response(f, {
      headers: { "Content-Type": f.type || "application/octet-stream", "X-Nome": encodeURIComponent(f.name || "documento"), "X-Quando": String(agora) },
    }));
  }
}

/** O service worker recebeu o Compartilhar: guarda e responde com a ida para a tela */
export async function receberCompartilhados(req: Request, armazem: CacheStorage = caches, agora = Date.now()): Promise<Response> {
  const ir = (extra = "") => new Response(null, { status: 303, headers: { Location: `${ROTA_RECEBIDO}${extra}` } });
  try {
    const form = await req.formData();
    const arquivos = form.getAll(CAMPO_ARQUIVOS).filter((f): f is File => typeof f !== "string").slice(0, MAX_ARQUIVOS);
    await guardarCompartilhados(arquivos, armazem, agora);
    return ir();
  } catch {
    return ir("?falhou=1");
  }
}

export async function lerCompartilhados(armazem: CacheStorage = caches, agora = Date.now()): Promise<File[]> {
  const c = await armazem.open(CACHE_COMPARTILHADO);
  const lidos: File[] = [];
  for (let i = 0; i < MAX_ARQUIVOS; i++) {
    const r = await c.match(enderecoGuardado(i));
    if (!r) break;
    if (agora - Number(r.headers.get("X-Quando") ?? 0) > VALIDADE_MS) { await armazem.delete(CACHE_COMPARTILHADO); return []; }
    const b = await r.blob();
    lidos.push(new File([b], decodeURIComponent(r.headers.get("X-Nome") ?? "documento"), { type: r.headers.get("Content-Type") ?? "" }));
  }
  return lidos;
}
