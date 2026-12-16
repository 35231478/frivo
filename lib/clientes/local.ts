/**
 * Locais do cliente (anotação do Edione, 07/12): copiar o endereço, compartilhar, abrir no mapa e o que a consulta do
 * CNPJ preenche. Puro (tela e testes).
 */
import { enderecoEmUmaLinha } from "@/lib/clientes/ficha";

export type LocalEndereco = {
  nome: string;
  logradouro?: string | null; numero?: string | null; complemento?: string | null; bairro?: string | null;
  cidade?: string | null; estado?: string | null; cep?: string | null;
  latitude?: number | null; longitude?: number | null;
};

/** O endereço numa linha, a mesma regra da lista de locais e da ficha */
const umaLinha = (u: LocalEndereco) => enderecoEmUmaLinha({ ...u, id: "" });

/** O link do mapa: pela posição gravada; sem ela, pelo endereço escrito; sem nenhum dos dois, nada. */
export function linkMapaDoLocal(u: LocalEndereco): string | null {
  if (typeof u.latitude === "number" && typeof u.longitude === "number" && (u.latitude || u.longitude))
    return `https://www.google.com/maps/search/?api=1&query=${u.latitude},${u.longitude}`;
  const linha = umaLinha(u);
  return linha ?`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(linha)}` : null;
}

/** O texto que vai ao copiar ou compartilhar: nome do local, endereço numa linha e o link do mapa. */
export function textoDoLocal(u: LocalEndereco): string {
  const linha = umaLinha(u);
  const mapa = linkMapaDoLocal(u);
  return [u.nome, linha, mapa].filter(Boolean).join("\n");
}

type FormLocal = {
  nome: string; logradouro: string; numero: string; complemento: string; bairro: string; cidade: string; estado: string; cep: string;
  razaoSocial: string; nomeFantasia: string;
};
type Consulta = {
  nome?: string; nomeFantasia?: string; endereco?: string; numero?: string; complemento?: string; bairro?: string;
  cidade?: string; estado?: string; cep?: string;
};

/**
 * A consulta do CNPJ no local: razão social e fantasia sempre da consulta; o endereço só nos campos vazios; o nome
 * dado ao local não muda (só um local sem nome recebe a fantasia ou a razão social).
 */
export function aplicarConsultaNoLocal<F extends FormLocal>(f: F, c: Consulta): F {
  const vazio = (v: string) => !v.trim();
  const ou = (atual: string, novo?: string) => (vazio(atual) && novo ? novo : atual);
  return {
    ...f,
    razaoSocial: c.nome || f.razaoSocial,
    nomeFantasia: c.nomeFantasia || f.nomeFantasia,
    nome: vazio(f.nome) ? (c.nomeFantasia || c.nome || "") : f.nome,
    logradouro: ou(f.logradouro, c.endereco), numero: ou(f.numero, c.numero), complemento: ou(f.complemento, c.complemento),
    bairro: ou(f.bairro, c.bairro), cidade: ou(f.cidade, c.cidade), estado: ou(f.estado, c.estado), cep: ou(f.cep, c.cep),
  };
}
