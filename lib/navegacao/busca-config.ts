/**
 * A BUSCA de Configurações (22/12): quem nunca viu a página escreve do seu jeito. Vale cada palavra, em qualquer ordem, sem
 * acento, no singular ou no plural, e com as palavras do dia a dia ("logotipo", "senha", "mandar e-mail"). O resultado diz
 * QUAL opção casou, e o clique leva até ela.
 */
import { OPCOES_CONFIG } from "@/lib/navegacao/opcoes-config";
import type { ItemConfig } from "@/lib/navegacao/configuracoes";

const normalizar = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f'’]/g, "").toLowerCase();

/** Palavras que não dizem o que se procura */
const VAZIAS = new Set("a o e as os um uma de da do das dos em na no nas nos para pra por com que como ao aos quando onde qual quero mudar alterar configurar trocar colocar".split(" "));

/** O que a pessoa escreve → o que está na tela (uma palavra, já sem acento) */
const SINONIMOS: Record<string, string[]> = {
  mandar: ["enviar", "envio"], logotipo: ["logo"], marca: ["logo"], email: ["e-mail"], mail: ["e-mail"], zap: ["whatsapp"], whats: ["whatsapp"], gps: ["localizacao"], rastrear: ["localizacao"], rastreio: ["localizacao"],
  funcionario: ["colaborador", "usuario"], tecnico: ["colaborador"], empregado: ["colaborador"], login: ["usuario"], permissao: ["perfil"], permissoes: ["perfil"],
  proposta: ["orcamento"], imposto: ["iss"], aliquota: ["iss"], nota: ["nfs-e", "nf-e"], nfse: ["nfs-e"], nfe: ["nf-e"], etiqueta: ["marcador"], tag: ["marcador"],
  backup: ["exportar"], copia: ["exportar"], numero: ["numeracao"], carro: ["veiculo"], frota: ["veiculo"], foto: ["fotos"], checklist: ["formulario"], questionario: ["formulario"],
  avaliacao: ["avaliacao", "estrelas"], obrigatorio: ["exigir"], exigir: ["obrigatorio"], cobrar: ["cobranca"], vencimento: ["vencido"], atrasado: ["atraso"], expediente: ["horario"],
  garantia: ["garantias"], relatorio: ["impressao"], imprimir: ["impressao"], pdf: ["impressao"], ligar: ["modulo"], desligar: ["modulo"], reembolsar: ["reembolso"], notificacao: ["aviso"], avisar: ["aviso", "lembrete"],
};

const palavras = (t: string) => normalizar(t).split(/[^a-z0-9%-]+/).filter(Boolean);
/** Singular e plural contam como a mesma palavra ("garantias" acha "garantia"; "avaliações", "avaliação") */
const raiz = (p: string) => (p.length > 4 ? p.replace(/(oes|ao)$/, "a").replace(/es$/, "e").replace(/s$/, "") : p);

function tem(palavra: string, texto: string[]) {
  const r = raiz(palavra);
  // Sigla e palavra curta ("OS", "ISS") só pela palavra inteira ou pelo começo dela: "os" não acha "fotos"
  return texto.some((t) => t === palavra || raiz(t).startsWith(r) || (r.length > 3 && raiz(t).includes(r)));
}

export interface Achado {
  /** Quanto menor, mais perto do que se procurou: 0 nome da tela, 1 opção de dentro, 2 linha de ajuda e outras palavras */
  ordem: number;
  /** A opção de dentro da tela que casou (o nome como aparece nela) */
  opcao: string | null;
}

/** O item casa com a busca? null = não. Todas as palavras precisam aparecer (as que não dizem nada ficam de fora) */
export function buscarNoItem(i: ItemConfig, busca: string, grupo = ""): Achado | null {
  const todas = palavras(busca);
  if (!todas.length) return null;
  const uteis = todas.filter((p) => !VAZIAS.has(p) || todas.length === 1);
  const q = uteis.length ? uteis : todas;
  const casa = (textos: string[], alem: string[] = []) => {
    const t = textos.flatMap(palavras), a = alem.flatMap(palavras);
    // Pelo menos uma palavra vem do próprio texto; as outras podem vir do nome da tela ("cor do portal")
    const em = (p: string, onde: string[]) => tem(p, onde) || (SINONIMOS[p] ?? []).some((s) => tem(s, onde));
    return q.some((p) => em(p, t)) && q.every((p) => em(p, t) || em(p, a));
  };
  const nome = [i.label, i.cartao?.label ?? ""];
  if (casa(nome)) return { ordem: 0, opcao: null };
  const opcao = (OPCOES_CONFIG[i.id] ?? []).find((o) => casa([o], nome));
  if (opcao) return { ordem: 1, opcao };
  const resto = [...nome, i.dica, grupo, ...(i.termos ?? [])];
  return casa(resto) ? { ordem: 2, opcao: null } : null;
}
