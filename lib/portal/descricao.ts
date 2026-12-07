/**
 * O cliente já sabe quem ele é: no portal, a descrição da conta não repete o nome dele no fim
 * ("Serviço avulso — Academia Movimento" vira "Serviço avulso"). Só o final exato, depois de " — ", " – " ou " - ".
 */
export function semNomeDoCliente(descricao: string, nomes: (string | null | undefined)[]): string {
  const texto = descricao.trim();
  for (const nome of nomes) {
    const n = (nome ?? "").trim();
    if (!n) continue;
    for (const sep of [" — ", " – ", " - "]) {
      const fim = `${sep}${n}`;
      if (texto.length > fim.length && texto.toLocaleLowerCase("pt-BR").endsWith(fim.toLocaleLowerCase("pt-BR"))) {
        return texto.slice(0, texto.length - fim.length).trim();
      }
    }
  }
  return texto;
}
