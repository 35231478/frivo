// ROBÔ DE VARREDURA — reaplica a lista de exceções (excecoes.mjs) ao relatório JÁ GRAVADO, sem rodar a varredura de novo.
// Uso: depois de aceitar um achado em excecoes.mjs, `npm run robo:reaplicar-excecoes` refaz docs/varredura/robo/relatorio.md
// e relatorio.json a partir do relatorio.json da última rodada: o achado aceito sai da lista principal e vai para "Aceitos".
// Não abre navegador nem servidor e não toca no banco.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { montarRelatorio } from "./relatorio.mjs";
import { EXCECOES } from "./excecoes.mjs";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const PASTA = path.resolve(AQUI, "../../docs/varredura/robo");

/**
 * Desfaz o agrupamento do relatorio.json (um achado com `onde: ["admin 1440", "financeiro 1440"]` e os prints na mesma
 * ordem) de volta às ocorrências, uma por perfil e tela, como a varredura as entrega a `montarRelatorio`.
 */
export function ocorrenciasDoJson(json) {
  const saida = [];
  for (const g of [...(json.achados ?? []), ...(json.aceitos ?? [])]) {
    const { onde, prints, motivoAceito, aceitoPor, titulo, gravidade, ...base } = g;
    const lista = onde?.length ? onde : [`${g.perfil} ${g.tela}`];
    lista.forEach((o, i) => {
      const [perfil, tela] = o.split(" ");
      saida.push({ ...base, perfil, tela, ...(prints?.[i] ?? g.print ? { print: prints?.[i] ?? g.print } : {}) });
    });
  }
  return saida;
}

/** O `resultado` que `montarRelatorio` espera, refeito do relatorio.json (e do .md antigo, para o que o json não guardava). */
export function resultadoDoJson(json, mdAntigo = "") {
  const r = json.resumo ?? {};
  const escritas = r.escritasBloqueadas ?? Number(/escritas bloqueadas na exploração: (\d+)/.exec(mdAntigo)?.[1] ?? 0);
  const prazo = r.prazoEsgotado ?? /O prazo da rodada esgotou/.test(mdAntigo);
  return {
    modo: json.modo, geradoEm: json.geradoEm, commit: json.commit, duracaoMin: json.duracaoMin,
    rotas: { ...r.rotas, naoCobertas: json.naoCobertas ?? [] },
    telasAbertas: r.telasAbertas, cliques: r.cliques, escritasBloqueadas: escritas, foraPorRegra: r.foraPorRegra, prazoEsgotado: prazo,
    perfis: json.perfis, achados: ocorrenciasDoJson(json), cadastros: json.cadastros ?? [], rede: json.rede,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arqJson = path.join(PASTA, "relatorio.json"), arqMd = path.join(PASTA, "relatorio.md");
  const json = JSON.parse(fs.readFileSync(arqJson, "utf8"));
  const mdAntigo = fs.existsSync(arqMd) ? fs.readFileSync(arqMd, "utf8") : "";
  const { md, json: novo, grupos } = montarRelatorio(resultadoDoJson(json, mdAntigo), { excecoes: EXCECOES });
  fs.writeFileSync(arqMd, md + "\n");
  fs.writeFileSync(arqJson, JSON.stringify(novo, null, 2) + "\n");
  console.log(`[robô] exceções reaplicadas: ${grupos.length} achados (antes ${json.achados.length}); ${novo.aceitos.length} ocorrência(s) aceita(s).`);
}
