/**
 * 17/12, item 4: o ISS do orçamento pela mesma regra de incidência da nota (lib/fiscal/iss-municipio.ts).
 *
 * Antes: o orçamento nascia com a alíquota de ISS da empresa (Configurações) e pronto. Agora a alíquota é a da
 * regra do município onde o ISS é devido:
 *  - padrão: o município do prestador (LC 116, art. 3º). Na Termofrio, Senador Canedo, 5%, mesmo com o local em
 *    Goiânia;
 *  - exceção: a cidade do local marcada em Dados fiscais › ISS por município com "ISS devido no local". Aí vale a
 *    alíquota dessa cidade.
 * Sem alíquota na regra (ou sem a cidade na tabela), fica a da empresa, como antes.
 *
 * O local do orçamento: a unidade escolhida no "Para:"; sem ela, a cidade do cadastro do cliente.
 * O orçamento tem UMA alíquota para todos os serviços: a exceção marcada no SERVIÇO (que a nota respeita por item)
 * não muda o orçamento.
 */
import {
  chaveMunicipio, fraseIncidencia, incidenciaDoIss, localDePrestacao, regraDoLocal,
  type Incidencia, type RegraIssMunicipio,
} from "@/lib/fiscal/iss-municipio";

export interface RegraIssOrcamento {
  /** Alíquota de ISS da empresa (Configurações): vale quando a regra da cidade não tem alíquota */
  aliquotaEmpresa: number;
  /** Município do prestador (Dados fiscais; sem ele, o cadastro da empresa) */
  prestador: { cidade: string; uf: string; chave: string } | null;
  /** As cidades de Dados fiscais › ISS por município */
  cidades: RegraIssMunicipio[];
}

export interface IssDoOrcamento {
  aliquota: number;
  /** `motivo` null = o padrão (município do prestador) */
  incidencia: (Pick<Incidencia, "tipo" | "cidade" | "uf"> & { motivo: Incidencia["motivo"] | null }) | null;
  /** "ISS devido em Senador Canedo/GO (município do prestador)"; null = sem município do prestador */
  frase: string | null;
}

type Endereco = { cidade?: string | null; estado?: string | null } | null | undefined;

/** A alíquota de ISS do orçamento; `locais` em ordem: a unidade do "Para:", depois a cidade do cliente */
export function issDoOrcamento(regra: RegraIssOrcamento, locais: readonly Endereco[]): IssDoOrcamento {
  const regras = new Map<string, RegraIssMunicipio>();
  for (const c of regra.cidades) {
    const chave = chaveMunicipio(c.cidade, c.uf);
    if (chave) regras.set(chave, c);
  }
  const lugar = localDePrestacao(locais);
  const m = { local: lugar, prestador: regra.prestador, regraLocal: regraDoLocal(regras, lugar), regraPrestador: regraDoLocal(regras, regra.prestador) };
  const incidencia = incidenciaDoIss({ issDevidoNoLocal: false }, m);
  const daRegra = incidencia ? (incidencia.tipo === "LOCAL" ? m.regraLocal : m.regraPrestador) : null;
  const aliquota = daRegra?.aliquotaISS ?? regra.aliquotaEmpresa;
  return {
    aliquota: Number(aliquota) || 0,
    incidencia: incidencia ? { tipo: incidencia.tipo, cidade: incidencia.cidade, uf: incidencia.uf, motivo: incidencia.motivo ?? null } : null,
    frase: incidencia ? fraseIncidencia(incidencia) : null,
  };
}
