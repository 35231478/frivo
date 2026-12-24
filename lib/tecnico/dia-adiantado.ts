/**
 * O MEU DIA PEDIDO JUNTO COM A PÁGINA (velocidade, 23/12). Antes o app só pedia a lista do dia depois de baixar e ligar
 * todo o JavaScript: na primeira abertura, no 4G ruim, eram mais de 3 s com o servidor parado à espera do celular.
 *
 * A página NÃO leva a lista dentro dela: leva só um script curto que faz o pedido assim que o HTML chega. A cópia da
 * página que o service worker guarda para abrir sem sinal continua sem OS nenhuma — nunca traz o dia de ontem nem o de
 * outra pessoa, e não há o que apagar dela.
 *
 *  - Já tem a lista de HOJE deste login no aparelho (a segunda abertura do dia): o script não pede nada. A tela mostra a
 *    guardada na hora, e o pedido de sempre (com o "antes" e a notícia da fila: lib/tecnico/saiu-do-dia) a atualiza.
 *  - Não tem: a resposta do script é a primeira lista que aparece; o pedido de sempre vai logo depois.
 *  - Sem internet: o script não pede nada, e vale o que está guardado no aparelho.
 *
 * Só entra na tela a resposta do MESMO login da página e do dia de hoje (`usuarioId` e `dia` vêm do servidor).
 */
import { CHAVE_DESVIO } from "@/lib/tecnico/relogio";
import type { MotorSync } from "@/lib/tecnico/offline/motor";
import { URL_MEU_DIA } from "@/lib/tecnico/saiu-do-dia";

/** localStorage: de quem e de que dia é a lista guardada (só "<id do login>:<dia>", sem dado nenhum da lista) */
export const CHAVE_DIA_NO_APARELHO = "frivo:tecnico:dia-guardado";
/** Quanto o pedido de sempre espera por ela (depois disso, os dois seguem juntos) */
export const ESPERA_DA_PRIMEIRA_MS = 1_500;

interface Adiantado { u: string; em: number; p: Promise<unknown> }
declare global { interface Window { __frivoDia?: Adiantado } }

/** O script da página. Brasília não tem horário de verão: o dia é o de UTC-3 (o mesmo de chaveDiaBR). */
export function scriptDoDia(usuarioId: string): string {
  const u = JSON.stringify(usuarioId).replace(/</g, "\\u003c");
  return `(function(){try{var u=${u},v=new URLSearchParams(location.search).get("ver");`
    + `if(navigator.onLine===false||(v&&v!=="dia"))return;`
    + `var x=0;try{x=Number(localStorage.getItem(${JSON.stringify(CHAVE_DESVIO)}))||0}catch(e){}`
    + `var d=new Date(Date.now()+x-108e5).toISOString().slice(0,10),g=null;`
    + `try{g=localStorage.getItem(${JSON.stringify(CHAVE_DIA_NO_APARELHO)})}catch(e){}`
    + `if(g===u+":"+d)return;`
    + `window.__frivoDia={u:u,em:Date.now(),p:fetch(${JSON.stringify(URL_MEU_DIA)},{cache:"no-store"}).then(function(r){return r.ok&&!r.redirected?r.json():null}).catch(function(){return null})}`
    + `}catch(e){}})()`;
}

interface ListaDoDia { usuarioId?: string; dia?: string | null }
export interface PrimeiraLista<T> { dados: T; baixadoEm: number; doAparelho: boolean }

/** A lista nova ficou guardada: a próxima abertura do dia não precisa do script */
export function anotarDiaGuardado(usuarioId: string, dia: string | null | undefined): void {
  if (!dia) return;
  try { localStorage.setItem(CHAVE_DIA_NO_APARELHO, `${usuarioId}:${dia}`); } catch { /* sem localStorage: o script pede sempre */ }
}

/**
 * O que a tela mostra enquanto o pedido de sempre não volta: a lista de HOJE guardada no aparelho (o banco é um por
 * login) ou, sem ela, a que o script da página pediu. A guardada de outro dia não entra: com internet, espera a nova;
 * sem internet, quem a mostra é o pedido de sempre, com o dia e a hora dela no aviso.
 */
export async function primeiraListaDoDia<T extends ListaDoDia>(motor: Pick<MotorSync, "banco">, usuarioId: string, hoje: string): Promise<PrimeiraLista<T> | null> {
  const guardada = await motor.banco.ler<{ dados: T | null; baixadoEm: number }>("meuDia").catch(() => null);
  if (guardada?.dados?.dia === hoje) return { dados: guardada.dados, baixadoEm: guardada.baixadoEm, doAparelho: true };
  const a = typeof window === "undefined" ? undefined : window.__frivoDia;
  if (!a) return null;
  // Vale uma vez: quem volta ao Meu dia mais tarde não recebe a resposta da abertura
  delete window.__frivoDia;
  if (a.u !== usuarioId) return null;
  const dados = (await a.p) as T | null;
  if (!dados || dados.usuarioId !== usuarioId || dados.dia !== hoje) return null;
  // Enquanto ela vinha, outra tela (o checklist do veículo, o guia) pode ter guardado uma mais nova: vale a mais nova
  const agora = await motor.banco.ler<{ dados: T | null; baixadoEm: number }>("meuDia").catch(() => null);
  if (agora?.dados?.dia === hoje && agora.baixadoEm >= a.em) return { dados: agora.dados, baixadoEm: agora.baixadoEm, doAparelho: true };
  // Fica no aparelho já agora: se o sinal cair antes do pedido de sempre, a lista não se perde
  await motor.banco.gravar("meuDia", { dados, baixadoEm: a.em }).catch(() => { /* banco fechado: vale só agora */ });
  return { dados, baixadoEm: a.em, doAparelho: false };
}
