/**
 * QA-30 (QA 07/12): as partes do local de um equipamento (unidade, setor, localização) muitas vezes repetem o mesmo
 * nome ("Matriz · Recepção · Recepção", "Laboratório · Laboratório"). Aqui sai cada nome uma vez, na ordem, sem as
 * vazias. Iguais sem olhar caixa, acento nem espaço. Puro (serve à página do QR e ao portal).
 */
const chave = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

export function partesSemRepetir(partes: readonly (string | null | undefined)[]): string[] {
  const vistas = new Set<string>();
  const saida: string[] = [];
  for (const p of partes) {
    const t = (p ?? "").trim();
    if (!t || vistas.has(chave(t))) continue;
    vistas.add(chave(t));
    saida.push(t);
  }
  return saida;
}

/** As partes que sobram depois das que já apareceram em `antes` (o setor que repete o nome da unidade, por exemplo) */
export function partesNovas(antes: readonly (string | null | undefined)[], partes: readonly (string | null | undefined)[]): string[] {
  const ja = new Set(partesSemRepetir(antes).map(chave));
  return partesSemRepetir(partes).filter((p) => !ja.has(chave(p)));
}
