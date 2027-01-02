import { lerNumeroEUnidade } from "@/lib/equipamento/capacidade";
import { LABELS_TIPO_EQUIPAMENTO } from "@/lib/utils";

/**
 * Como um equipamento é apresentado (lista, relatório da OS, PMOC…), separando
 * sempre O QUE é (tipo + potência) de ONDE está (ambiente/setor):
 *   Equipamento: "Split Piso Teto — 48.000 BTU/h"    Ambiente: "Recepção" (2º andar)
 * Arquivo puro: pode ser usado no servidor e no cliente.
 */

/** "48000 BTU/h" → "48.000 BTU/h"; "48000" → "48.000 BTU/h"; "5 TR", "10 HP" e "28 kW" ficam iguais. */
export function formatarCapacidade(cap: string | null | undefined): string | null {
  const txt = (cap ?? "").trim();
  if (!txt) return null;
  const m = lerNumeroEUnidade(txt);
  if (!m) return txt;
  const { unidade } = m;
  // Em TR, HP e kW o ponto pode ser a casa decimal ("7.5"); em BTU/h é sempre o milhar
  const num = Number(unidade !== "BTU/h" && /^\d+\.\d{1,2}$/.test(m.numero) ? m.numero : m.numero.replace(/\./g, "").replace(",", "."));
  if (!Number.isFinite(num)) return txt;
  const valor = unidade !== "BTU/h" ? num.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) : Math.round(num).toLocaleString("pt-BR");
  return `${valor} ${unidade}`;
}

export function rotuloTipoEquipamento(e: { tipo: string; tipoEquipamento?: { nome: string } | null; tipoLabel?: string | null }): string {
  return e.tipoLabel ?? e.tipoEquipamento?.nome ?? LABELS_TIPO_EQUIPAMENTO[e.tipo] ?? e.tipo;
}

/** "Split Piso Teto — 48.000 BTU/h" (sem capacidade: só o tipo). */
export function descricaoEquipamento(e: { tipo: string; capacidade?: string | null; tipoEquipamento?: { nome: string } | null; tipoLabel?: string | null }): string {
  const cap = formatarCapacidade(e.capacidade);
  const tipo = rotuloTipoEquipamento(e);
  return cap ? `${tipo} — ${cap}` : tipo;
}

/**
 * A MARCA escrita de um jeito só no documento ("AGRATTO" e "agratto" viram "Agratto"): palavra toda em maiúsculas
 * ou toda em minúsculas com 4 letras ou mais ganha só a inicial maiúscula; sigla curta (LG, TCL) e grafia mista
 * (McQuay) ficam como foram digitadas.
 */
export function marcaPadronizada(marca: string | null | undefined): string {
  return (marca ?? "").replace(/\s+/g, " ").trim().split(" ").map((p) => {
    const letras = p.replace(/[^\p{L}]/gu, "");
    if (letras.length < 4 || (letras !== letras.toLocaleUpperCase("pt-BR") && letras !== letras.toLocaleLowerCase("pt-BR"))) return p;
    return p.charAt(0).toLocaleUpperCase("pt-BR") + p.slice(1).toLocaleLowerCase("pt-BR");
  }).join(" ");
}

/** "LG S4-W12JA3AA" — identificação de fabricante. */
export function fabricanteModelo(e: { marca?: string | null; modelo?: string | null }): string {
  return [e.marca, e.modelo].filter(Boolean).join(" ");
}

/**
 * Ambiente principal (sala) e o complemento (setor/andar). Sem ambiente, o setor
 * sobe para o principal; sem nenhum dos dois, usa o endereço/unidade como reserva.
 */
export function ambienteEquipamento(e: { localizacao?: string | null; ambiente?: string | null; setor?: string | null }, reserva?: string | null): { principal: string | null; complemento: string | null; informado: boolean } {
  const amb = (e.localizacao ?? e.ambiente ?? "").trim() || null;
  const setor = (e.setor ?? "").trim() || null;
  // Sala e setor com o mesmo nome ("Portaria" nos dois): o nome sai uma vez só
  if (amb) return { principal: amb, complemento: setor && chaveTexto(setor) !== chaveTexto(amb) ? setor : null, informado: true };
  if (setor) return { principal: setor, complemento: null, informado: true };
  // Sem ambiente cadastrado: mostra a unidade, deixando claro que a sala não foi informada
  return { principal: reserva?.trim() || null, complemento: reserva?.trim() ? "ambiente não informado" : null, informado: false };
}

/* ───────── O NOME do equipamento (um jeito só, em todo o sistema) ───────── */

type EquipamentoNomeavel = {
  nome?: string | null; marca?: string | null; modelo?: string | null; capacidade?: string | null;
  tipo?: string | null; tipoEquipamento?: { nome: string } | null; tipoLabel?: string | null;
};
const limpo = (v: string | null | undefined) => (v ?? "").replace(/\s+/g, " ").trim();
/** Comparação sem acento, caixa, espaço e pontuação ("Split  Recepção" = "split-recepcao") */
const chaveTexto = (v: string | null | undefined) => limpo(v).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * O MODELO só quando é um código de fabricante de verdade: some quando está vazio ou repete o nome ou a marca (a
 * importação que copiou o nome para o modelo mostrava "Marca Nome do equipamento").
 */
export function modeloDistinto(e: Pick<EquipamentoNomeavel, "nome" | "marca" | "modelo">): string | null {
  const modelo = limpo(e.modelo);
  if (!modelo) return null;
  const k = chaveTexto(modelo);
  if (k === chaveTexto(e.nome) || k === chaveTexto(e.marca)) return null;
  return modelo;
}

/**
 * Como o equipamento se chama em toda tela (portal, chamados, orçamento, termo de obra): o NOME cadastrado; sem nome,
 * tipo + marca + capacidade ("Split Hi-Wall Frescor — 18.000 BTU/h"). Nunca "marca + modelo" como nome.
 */
export function nomeDoEquipamento(e: EquipamentoNomeavel): string {
  const nome = limpo(e.nome);
  if (nome) return nome;
  const temTipo = !!(e.tipoLabel || e.tipoEquipamento?.nome || e.tipo);
  const tipo = temTipo ? rotuloTipoEquipamento({ tipo: e.tipo ?? "", tipoEquipamento: e.tipoEquipamento, tipoLabel: e.tipoLabel }) : null;
  const base = [tipo, limpo(e.marca)].filter(Boolean).join(" ");
  const cap = formatarCapacidade(e.capacidade);
  const texto = [base, cap].filter(Boolean).join(" — ");
  // Sem tipo, sem marca e sem capacidade, o modelo é o que resta para identificar
  return texto || limpo(e.modelo) || "Equipamento";
}

/**
 * Decisão 9 (jornada 20/12): no PORTAL, o equipamento sem nome cadastrado se chama pela sala ("Sala 03"), como no
 * relatório; sem sala, o nome de sempre (tipo, marca e capacidade). Com nome cadastrado, ele.
 */
export function nomeNoPortal(e: EquipamentoNomeavel & { localizacao?: string | null }): string {
  return limpo(e.nome) || limpo(e.localizacao) || nomeDoEquipamento(e);
}

/** Quando o nome no portal é a sala, o aparelho vai embaixo ("Split Hi-Wall Gree — 9.000 BTU/h"); senão, null */
export function aparelhoNoPortal(e: EquipamentoNomeavel & { localizacao?: string | null }): string | null {
  return !limpo(e.nome) && limpo(e.localizacao) ? nomeDoEquipamento(e) : null;
}

/** Marca + o modelo só quando ele é um código diferente do nome ("Frescor FS-12i"; modelo repetido: só "Frescor") */
export function fabricanteDistinto(e: Pick<EquipamentoNomeavel, "nome" | "marca" | "modelo">): string {
  return [limpo(e.marca), modeloDistinto(e)].filter(Boolean).join(" ");
}

/**
 * O nome com o fabricante ao lado, para os seletores do escritório: "Split recepção — Frescor FS-12i". O que o nome
 * já diz não se repete (sem nome, o nome já traz a marca: só o modelo distinto entra).
 */
export function nomeComFabricante(e: EquipamentoNomeavel): string {
  // Sem nome e sem o tipo (o seletor não carregou): a marca e o modelo identificam, como sempre identificaram
  if (!limpo(e.nome) && !(e.tipoLabel || e.tipoEquipamento?.nome || e.tipo)) {
    return [fabricanteDistinto(e), formatarCapacidade(e.capacidade)].filter(Boolean).join(" — ") || limpo(e.modelo) || "Equipamento";
  }
  const nome = nomeDoEquipamento(e);
  const extra = limpo(e.nome) ? fabricanteDistinto(e) : (modeloDistinto(e) ?? "");
  if (!extra || chaveTexto(nome).includes(chaveTexto(extra))) return nome;
  return `${nome} — ${extra}`;
}

/** Na proposta de contrato (equipamentos cobertos): "Split recepção (série SN-123) — Matriz" */
export function rotuloEquipamentoCoberto(e: EquipamentoNomeavel & { numeroSerie?: string | null; unidade?: { nome: string } | null }): string {
  const serie = limpo(e.numeroSerie);
  return [nomeDoEquipamento(e), serie ? `(série ${serie})` : "", e.unidade?.nome ? `— ${e.unidade.nome}` : ""].filter(Boolean).join(" ");
}

/**
 * O rótulo curto das telas do escritório: o nome cadastrado ou a marca com o modelo. Sem nenhum dos três (o cadastro que
 * começou só pelo tipo), o tipo, para a linha nunca ficar em branco.
 */
export const nomeOuFabricante = (e: EquipamentoNomeavel): string =>
  limpo(e.nome) || [limpo(e.marca), limpo(e.modelo)].filter(Boolean).join(" ") || nomeDoEquipamento(e);
