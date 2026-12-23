/**
 * A importação por planilha é tudo ou nada: com uma linha em erro, a rota recusa (400) e nada entra. Os testes que
 * conferem, na mesma planilha, a mensagem de cada linha errada E o que as linhas boas gravam usam este envio: ele exige
 * a recusa, tira as linhas com erro (o que a pessoa faria) e envia de novo. O resultado traz o da segunda ida e, em
 * `erros`/`comErro`, os erros da primeira.
 */
import { expect } from "vitest";
import { gerarXlsx, lerPlanilha } from "@/lib/folha/planilha";

type Resposta = { status: number; json: any };

export function corrigindoErros<A extends unknown[]>(enviar: (...a: A) => Promise<Resposta>) {
  return async (...args: A): Promise<Resposta> => {
    const r = await enviar(...args);
    const comErro = r.json?.analise?.linhas?.filter((l: any) => l.status === "erro") ?? [];
    if (r.status !== 400 || !comErro.length) return r;
    expect(r.json.erro).toMatch(/com erro\. Nada foi gravado\. Corrija a planilha e envie de novo\./);
    const i = args.findIndex((a) => a instanceof File);
    const arquivo = args[i] as File;
    const fora = new Set(comErro.map((l: any) => l.linha - 1));
    const linhas = lerPlanilha(Buffer.from(await arquivo.arrayBuffer()), arquivo.name, 10 * 1024 * 1024)
      .filter((_, n) => !fora.has(n)).map((l) => Array.from(l, (c) => c ?? ""));
    const novo = new File([new Uint8Array(gerarXlsx([{ nome: "Dados", linhas }]))], arquivo.name.replace(/\.\w+$/, ".xlsx"));
    const r2 = await enviar(...(args.map((a, n) => (n === i ? novo : a)) as unknown as A));
    if (r2.status >= 400) return { status: r.status, json: { ...r.json, criados: 0, atualizados: 0, comErro: comErro.length, erros: comErro } };
    return { status: r2.status, json: { ...r2.json, comErro: comErro.length, erros: comErro } };
  };
}
