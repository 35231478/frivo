/**
 * MODELOS DE RELATÓRIO DA EMPRESA (visão de 26/12: "Relatório do jeito do cliente"). Puro: servidor, telas e testes.
 *
 * A empresa cria os modelos em Configurações › Impressão da OS: um nome livre e o que aparece (fotos, checklist, leituras
 * do equipamento, materiais e assinatura). A ordem da escolha: o modelo do CLIENTE; sem ele, o do TIPO DE OS; sem
 * nenhum, o padrão da empresa (as seções de Impressão da OS, como sempre).
 *
 * O modelo decide só esses cinco itens; as outras seções seguem a configuração da empresa. É um relatório só por OS:
 * o mesmo na tela da empresa, no link, no portal e no PDF.
 *
 * Não confundir com o FORMATO por tipo de OS (lib/relatorio-os/modelos: vistoria, higienização, desinstalação), que dá o
 * título e as seções próprias do serviço. Os dois valem juntos.
 */
import { z } from "zod";
import type { ConfigRelatorioOs } from "@/lib/relatorio-os/config";
import type { BlocoEquipamento } from "@/lib/relatorio-os/dados";
import { situacaoDoBloco } from "@/lib/relatorio-os/resumo-equipamentos";
import { comDefeito } from "@/lib/relatorio-os/situacao";

export const ITENS_MODELO = [
  { id: "fotos", rotulo: "Fotos" },
  { id: "checklist", rotulo: "Checklist" },
  { id: "leituras", rotulo: "Leituras do equipamento" },
  { id: "materiais", rotulo: "Materiais" },
  { id: "assinatura", rotulo: "Assinatura" },
] as const;
export type ItemModelo = (typeof ITENS_MODELO)[number]["id"];
export type ItensDoModelo = Record<ItemModelo, boolean>;

/** `exigeRt`: o relatório só sai revisado e assinado pelo responsável técnico (lib/relatorio-os/revisao-rt) */
export interface ModeloDaEmpresa extends ItensDoModelo { id: string; nome: string; exigeRt?: boolean }
export const SELECT_MODELO_EMPRESA = { id: true, nome: true, fotos: true, checklist: true, leituras: true, materiais: true, assinatura: true, exigeRt: true } as const;

export const PADRAO_DA_EMPRESA = "Padrão da empresa";
export const NOME_MODELO_MAX = 60;
export const MODELO_NOVO: ItensDoModelo = { fotos: true, checklist: true, leituras: true, materiais: true, assinatura: true };

export const modeloEmpresaSchema = z.object({
  nome: z.string().trim().min(1, "Informe o nome do modelo.").max(NOME_MODELO_MAX, `O nome tem até ${NOME_MODELO_MAX} letras.`),
  fotos: z.boolean(), checklist: z.boolean(), leituras: z.boolean(), materiais: z.boolean(), assinatura: z.boolean(),
  exigeRt: z.boolean().default(false),
}).strict().refine((m) => ITENS_MODELO.some((i) => m[i.id]), { message: "Escolha pelo menos um item.", path: ["itens"] });
export const EXIGE_RT = "Exige responsável técnico";
export type ModeloEmpresaInput = z.infer<typeof modeloEmpresaSchema>;

/** "Fotos, Checklist, Assinatura" */
export const textoDosItens = (m: ItensDoModelo) => ITENS_MODELO.filter((i) => m[i.id]).map((i) => i.rotulo).join(", ");

const n = (q: number, um: string, varios: string) => `${q} ${q === 1 ? um : varios}`;
/** "3 clientes e 1 tipo de OS"; sem uso, null */
export const textoDoUso = (u: { clientes: number; tiposOs: number }) =>
  [u.clientes && n(u.clientes, "cliente", "clientes"), u.tiposOs && n(u.tiposOs, "tipo de OS", "tipos de OS")].filter(Boolean).join(" e ") || null;

/** O modelo na lista de Configurações, com quem o usa */
export type ModeloNaLista = ModeloDaEmpresa & { uso: { clientes: number; tiposOs: number } };

/** A ordem: cliente, tipo de OS, padrão da empresa (null) */
export const modeloDaOs = <M>(doCliente: M | null | undefined, doTipo: M | null | undefined): M | null => doCliente ?? doTipo ?? null;

const ligada = (v: boolean) => ({ ativo: v, cliente: v });
/**
 * As seções com o modelo: os itens dele valem no lugar da configuração. O bloco do equipamento sai quando o modelo tem
 * checklist ou leituras. Sem modelo, a configuração como está.
 */
export function configComModelo(config: ConfigRelatorioOs, modelo: ItensDoModelo | null): ConfigRelatorioOs {
  if (!modelo) return config;
  return {
    ...config,
    fotos: ligada(modelo.fotos), assinaturas: ligada(modelo.assinatura),
    ...((modelo.checklist || modelo.leituras) && { equipamentos: ligada(true) }),
    checklistGeral: ligada(modelo.checklist),
  };
}

type Bloco = Pick<BlocoEquipamento, "situacao" | "checklistTipo" | "checklist" | "resumoChecklist">;
/**
 * O bloco do equipamento conforme o modelo: sem o checklist, saem as respostas e o formulário; sem as leituras, saem as
 * medições. A situação é a do checklist inteiro: esconder o item em atenção não deixa o equipamento "Normal"
 * (`verSituacao` falso: a seção da situação está desligada e nada muda nela).
 */
export function blocoConformeModelo<B extends Bloco>(b: B, modelo: ItensDoModelo | null, verSituacao = true): B {
  if (!modelo || (modelo.checklist && modelo.leituras)) return b;
  const { checklist, leituras } = modelo, r = b.resumoChecklist, efetiva = situacaoDoBloco(b);
  return {
    ...b,
    situacao: b.situacao ?? (verSituacao && comDefeito(efetiva) ? efetiva : null),
    checklistTipo: b.checklistTipo.map((g) => ({ ...g, itens: g.itens.filter((it) => (it.medicao ? leituras : checklist)) })).filter((g) => g.itens.length),
    checklist: checklist ? b.checklist : [],
    resumoChecklist: {
      ...(checklist ? { ok: r.ok, atencao: r.atencao, naoSeAplica: r.naoSeAplica } : { ok: 0, atencao: 0, naoSeAplica: 0 }),
      medicoes: leituras ? r.medicoes : 0, ...(leituras && r.foraDaFaixa ? { foraDaFaixa: r.foraDaFaixa } : {}),
    },
  };
}

type TipoAoConcluir = { materiaisAoConcluir?: string | null; abaMateriais?: boolean | null; fotosAntesMinimo?: number; fotosDepoisMinimo?: number };
/**
 * O que o app pede ao concluir, com o modelo de relatório da OS. O modelo só acrescenta ao tipo de OS, nunca dispensa:
 *  - materiais: o passo passa a obrigatório ("Não usei material" continua valendo); o tipo que não usa material fica como está;
 *  - fotos: com os dois mínimos em 0, passa a pedir uma foto de depois por equipamento.
 * O checklist e as leituras já são obrigatórios; a assinatura é pedida depois da conclusão (lib/os/aceite).
 */
export function tipoConformeModelo<T extends TipoAoConcluir>(tipo: T, modelo: ItensDoModelo | null): T {
  if (!modelo) return tipo;
  const usaMaterial = tipo.materiaisAoConcluir !== "NAO_USA" && tipo.abaMateriais !== false;
  return {
    ...tipo,
    ...(modelo.materiais && usaMaterial && { materiaisAoConcluir: "OBRIGATORIO" }),
    ...(modelo.fotos && tipo.fotosAntesMinimo === 0 && tipo.fotosDepoisMinimo === 0 && { fotosDepoisMinimo: 1 }),
  };
}
