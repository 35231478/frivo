/**
 * Leva H — o ENDEREÇO PRINCIPAL do cliente (o de cobrança, o que vai na nota fiscal como tomador): campos do
 * próprio cadastro (Cliente.endereco/numero/complemento/bairro/cidade/estado/cep). Os outros endereços são os
 * LOCAIS DE ATENDIMENTO (unidades), na aba Endereços. Regra pura: sem banco.
 */

export const CAMPOS_ENDERECO = ["cep", "endereco", "numero", "complemento", "bairro", "cidade", "estado"] as const;
export type CampoEndereco = (typeof CAMPOS_ENDERECO)[number];
export type EnderecoPrincipal = Partial<Record<CampoEndereco, string | null>>;

const limpo = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/**
 * O que a consulta do CNPJ preenche no endereço principal: tudo ou nada. Com rua ou CEP já preenchidos, nada (não
 * mistura a rua digitada com o CEP, o bairro e a cidade da Receita); sem os dois, só os campos VAZIOS (o que a
 * pessoa já digitou fica). Devolve só os campos a mudar ({} = nada a preencher).
 */
export function enderecoDaConsulta(consulta: EnderecoPrincipal, atual: EnderecoPrincipal): Partial<Record<CampoEndereco, string>> {
  const patch: Partial<Record<CampoEndereco, string>> = {};
  if (limpo(atual.endereco) || limpo(atual.cep)) return patch;
  for (const c of CAMPOS_ENDERECO) {
    const novo = limpo(consulta[c]);
    if (novo && !limpo(atual[c])) patch[c] = c === "estado" ? novo.toUpperCase().slice(0, 2) : novo;
  }
  return patch;
}

/** Tem endereço? (rua ou CEP ou cidade: o suficiente para virar um local de atendimento) */
export function temEndereco(e: EnderecoPrincipal): boolean {
  return !!(limpo(e.endereco) || limpo(e.cep) || limpo(e.cidade));
}

/** "Av. Paulista, 1000 — sala 3 · Bela Vista · São Paulo/SP · CEP 01310-100" (só o que existe) */
export function enderecoPrincipalEmUmaLinha(e: EnderecoPrincipal): string {
  const rua = [limpo(e.endereco), limpo(e.numero)].filter(Boolean).join(", ");
  const comp = limpo(e.complemento);
  const cidade = [limpo(e.cidade), limpo(e.estado)].filter(Boolean).join("/");
  const cep = limpo(e.cep);
  return [rua + (comp ? ` — ${comp}` : ""), limpo(e.bairro), cidade, cep ? `CEP ${cep}` : ""].filter(Boolean).join(" · ");
}

const chave = (v: unknown) => limpo(v).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");

/** O mesmo lugar? (rua + número, ou CEP + número; sem rua nem CEP, não dá para dizer: não é) */
export function mesmoEndereco(a: { logradouro?: string | null; numero?: string | null; cep?: string | null }, b: EnderecoPrincipal): boolean {
  const num = chave(a.numero) === chave(b.numero);
  if (!num) return false;
  if (chave(a.logradouro) && chave(a.logradouro) === chave(b.endereco)) return true;
  return !!chave(a.cep) && chave(a.cep) === chave(b.cep);
}

type LocalInformado = { logradouro?: string | null; numero?: string | null; cep?: string | null; principal?: boolean };

/** O endereço principal com o nome do cliente (razão social; pessoa física: o nome da pessoa) */
export type EnderecoPrincipalComNome = EnderecoPrincipal & { nome?: string | null };

/**
 * Cliente NOVO com endereço principal: o servidor cria o local principal com esse endereço (as OS, os
 * equipamentos e o PMOC precisam de um local), e os outros locais informados entram como secundários.
 * O nome do local é o nome do cliente (razão social: quem responde pelo contrato); sem nome, "Principal".
 * Sem endereço principal, ou se um dos locais informados já é esse endereço, nada é criado.
 */
export function localDoEnderecoPrincipal(e: EnderecoPrincipalComNome, locaisInformados: readonly LocalInformado[] = []) {
  if (!temEndereco(e) || locaisInformados.some((l) => mesmoEndereco(l, e))) return null;
  return {
    nome: limpo(e.nome) || "Principal", principal: true,
    logradouro: limpo(e.endereco) || undefined, numero: limpo(e.numero) || undefined, complemento: limpo(e.complemento) || undefined,
    bairro: limpo(e.bairro) || undefined, cidade: limpo(e.cidade) || undefined, estado: limpo(e.estado).toUpperCase().slice(0, 2) || undefined, cep: limpo(e.cep) || undefined,
  };
}

/** Os locais a criar com o cliente novo: o principal (do endereço principal) primeiro; os informados depois, secundários. */
export function locaisDoClienteNovo<T extends LocalInformado>(e: EnderecoPrincipalComNome, informados: readonly T[]) {
  const principal = localDoEnderecoPrincipal(e, informados);
  if (!principal) {
    // Um local informado já é o endereço principal: ele vira o Principal (o cliente não fica sem principal)
    const igual = temEndereco(e) ? informados.findIndex((l) => mesmoEndereco(l, e)) : -1;
    if (igual < 0) return { principal: null, locais: [...informados] };
    return { principal: null, locais: informados.map((l, i) => ({ ...l, principal: i === igual })) };
  }
  return { principal, locais: informados.map((l) => ({ ...l, principal: false })) };
}

// ── PJ4.2 (decisão 12): o endereço principal e o local "Principal" andam juntos só com o "sim" de quem edita ──

/** Um local de atendimento (unidade), com os campos de endereço */
export type EnderecoDoLocal = { logradouro?: string | null; numero?: string | null; complemento?: string | null; bairro?: string | null; cidade?: string | null; estado?: string | null; cep?: string | null };

/** O endereço principal do cliente e o de um local são IGUAIS? (todos os campos, sem diferença de maiúsculas, acento nem pontuação) */
export function enderecosIguais(local: EnderecoDoLocal, cliente: EnderecoPrincipal): boolean {
  if (!temEndereco(cliente) && !temEndereco({ endereco: local.logradouro, cep: local.cep, cidade: local.cidade })) return false;
  return chave(local.logradouro) === chave(cliente.endereco) && chave(local.numero) === chave(cliente.numero)
    && chave(local.complemento) === chave(cliente.complemento) && chave(local.bairro) === chave(cliente.bairro)
    && chave(local.cidade) === chave(cliente.cidade) && chave(local.estado) === chave(cliente.estado) && chave(local.cep) === chave(cliente.cep);
}

/** O endereço principal mudou? (o mesmo critério: só a grafia não conta) */
export function enderecoPrincipalMudou(antes: EnderecoPrincipal, depois: EnderecoPrincipal): boolean {
  return CAMPOS_ENDERECO.some((c) => chave(antes[c]) !== chave(depois[c]));
}

/** O local mudou de endereço? */
export function enderecoDoLocalMudou(antes: EnderecoDoLocal, depois: EnderecoDoLocal): boolean {
  return (["logradouro", "numero", "complemento", "bairro", "cidade", "estado", "cep"] as const).some((c) => chave(antes[c]) !== chave(depois[c]));
}

/** Os campos do local a partir do endereço principal (o mesmo endereço, nos nomes do local) */
export const localDoEndereco = (e: EnderecoPrincipal): Required<EnderecoDoLocal> => ({
  logradouro: limpo(e.endereco) || null, numero: limpo(e.numero) || null, complemento: limpo(e.complemento) || null, bairro: limpo(e.bairro) || null,
  cidade: limpo(e.cidade) || null, estado: limpo(e.estado).toUpperCase().slice(0, 2) || null, cep: limpo(e.cep) || null,
});

/** Os campos do endereço principal a partir de um local */
export const enderecoDoLocal = (l: EnderecoDoLocal): Required<EnderecoPrincipal> => ({
  endereco: limpo(l.logradouro) || null, numero: limpo(l.numero) || null, complemento: limpo(l.complemento) || null, bairro: limpo(l.bairro) || null,
  cidade: limpo(l.cidade) || null, estado: limpo(l.estado).toUpperCase().slice(0, 2) || null, cep: limpo(l.cep) || null,
});

/**
 * Perguntar "Atualizar também o local Principal?" ao salvar o endereço principal: só quando o endereço mudou E o local
 * Principal tinha EXATAMENTE o endereço de antes. Nunca sincroniza sozinho (a resposta decide); as OS já criadas não mudam.
 */
export function perguntarAtualizarLocal(antes: EnderecoPrincipal, depois: EnderecoPrincipal, localPrincipal: EnderecoDoLocal | null | undefined): boolean {
  return !!localPrincipal && enderecoPrincipalMudou(antes, depois) && enderecosIguais(localPrincipal, antes);
}

/** E o contrário: ao salvar o local Principal que tinha o endereço principal do cliente, "Atualizar também o endereço principal?" */
export function perguntarAtualizarEnderecoPrincipal(localAntes: EnderecoDoLocal & { principal?: boolean }, localDepois: EnderecoDoLocal, cliente: EnderecoPrincipal): boolean {
  return !!localAntes.principal && enderecoDoLocalMudou(localAntes, localDepois) && enderecosIguais(localAntes, cliente);
}

export const PERGUNTA_LOCAL_PRINCIPAL = {
  titulo: "Atualizar também o local Principal?",
  mensagem: "O local Principal (para onde vão as OS) tinha o mesmo endereço de antes. As OS já criadas não mudam.",
  confirmarTexto: "Atualizar o local também",
  cancelarTexto: "Só o endereço principal",
} as const;

export const PERGUNTA_ENDERECO_PRINCIPAL = {
  titulo: "Atualizar também o endereço principal?",
  mensagem: "O endereço principal do cliente (o da nota fiscal) era igual ao deste local. As OS já criadas não mudam.",
  confirmarTexto: "Atualizar o endereço principal também",
  cancelarTexto: "Só este local",
} as const;
