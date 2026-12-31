/**
 * Localização do aparelho (GPS) para o app do colaborador: usada pela trava "exigir localização
 * ativa" e pela marca d'água com coordenadas. Só navegador. Nunca lança: sem suporte/permissão
 * devolve null (o chamador decide o que fazer).
 */

export interface Coordenadas { lat: number; lng: number; precisao: number | null }

/** A última leitura de quem está acompanhando a posição agora (some quando ninguém mais acompanha) */
let acompanhada: { c: Coordenadas; em: number } | null = null;
let acompanhando = 0;
/** Quanto a leitura acompanhada vale para a chegada: parado no local, o aparelho não manda outra */
export const LEITURA_ACOMPANHADA_MS = 2 * 60_000;

/**
 * A posição para o "Cheguei": a que o app já está acompanhando no Meu dia, na hora; sem ela, uma leitura curta. Dentro
 * do prédio o GPS não responde, e o toque ficava os 4 s inteiros esperando uma leitura que o app já tinha.
 */
export function posicaoDaChegada(timeoutMs: number, agora = Date.now()): Promise<Coordenadas | null> {
  if (acompanhando && acompanhada && agora - acompanhada.em < LEITURA_ACOMPANHADA_MS) return Promise.resolve(acompanhada.c);
  return posicaoAtual(timeoutMs);
}

/** Posição atual, uma vez. `timeoutMs` curto para não travar a foto; null quando não dá. */
export function posicaoAtual(timeoutMs = 8000): Promise<Coordenadas | null> {
  if (typeof navigator === "undefined" || !navigator.geolocation) return Promise.resolve(null);
  return new Promise((resolve) => {
    let respondido = false;
    const pronto = (v: Coordenadas | null) => { if (!respondido) { respondido = true; resolve(v); } };
    try {
      navigator.geolocation.getCurrentPosition(
        (p) => pronto({ lat: p.coords.latitude, lng: p.coords.longitude, precisao: p.coords.accuracy ?? null }),
        () => pronto(null),
        { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 15000 },
      );
    } catch { pronto(null); }
    // Rede de segurança: alguns navegadores não chamam o erro no prazo
    setTimeout(() => pronto(null), timeoutMs + 500);
  });
}

/**
 * Acompanha a posição enquanto alguém precisa (a chegada pelo GPS: só enquanto há OS de hoje esperando o "Cheguei").
 * Cada leitura vai para `aoLer`; só a última fica na memória, enquanto alguém acompanha (posicaoDaChegada). Devolve a
 * função que para. Sem suporte: não faz nada.
 */
export function observarPosicao(aoLer: (c: Coordenadas) => void): () => void {
  if (typeof navigator === "undefined" || !navigator.geolocation?.watchPosition) return () => {};
  try {
    const id = navigator.geolocation.watchPosition(
      (p) => {
        const c = { lat: p.coords.latitude, lng: p.coords.longitude, precisao: p.coords.accuracy ?? null };
        acompanhada = { c, em: Date.now() };
        aoLer(c);
      },
      () => { /* sem posição agora: a próxima leitura tenta de novo */ },
      { enableHighAccuracy: true, maximumAge: 30_000, timeout: 30_000 },
    );
    acompanhando++;
    let parou = false;
    return () => {
      if (parou) return;
      parou = true;
      if (--acompanhando === 0) acompanhada = null;
      try { navigator.geolocation.clearWatch(id); } catch { /* já parou */ }
    };
  } catch {
    return () => {};
  }
}

export interface Bateria { /** 0–100 */ nivel: number; carregando: boolean }

/**
 * Bateria do aparelho, quando o navegador informa (Chrome/Android). No iPhone a web não dá acesso
 * (o Safari não tem a API): devolve null — quem mostra escreve "—", nunca um número inventado.
 */
export async function nivelBateria(): Promise<Bateria | null> {
  const nav = typeof navigator === "undefined" ? null : (navigator as Navigator & { getBattery?: () => Promise<{ level: number; charging: boolean }> });
  if (!nav || typeof nav.getBattery !== "function") return null;
  try {
    const b = await nav.getBattery();
    if (typeof b?.level !== "number" || !Number.isFinite(b.level)) return null;
    return { nivel: Math.max(0, Math.min(100, Math.round(b.level * 100))), carregando: !!b.charging };
  } catch {
    return null;
  }
}

/** "-23,550520, -46,633308" (6 casas) — como as coordenadas aparecem na marca d'água. */
export function formatarCoord(c: Coordenadas): string {
  const n = (v: number) => v.toFixed(6);
  return `${n(c.lat)}, ${n(c.lng)}`;
}

/** Estado da permissão de localização, quando o navegador expõe a Permissions API. */
export async function permissaoLocalizacao(): Promise<PermissionState | "indisponivel"> {
  if (typeof navigator === "undefined" || !("permissions" in navigator) || !navigator.permissions?.query) return "indisponivel";
  try {
    const r = await navigator.permissions.query({ name: "geolocation" as PermissionName });
    return r.state;
  } catch {
    return "indisponivel";
  }
}
