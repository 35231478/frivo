/**
 * Roda um comando sem travar o processo do teste, com a mesma saída do execFileSync (o texto; erro com o stderr).
 *
 * Por quê: o vitest derruba a rodada inteira com "Timeout calling onTaskUpdate", mesmo com tudo verde, quando o processo
 * de um teste fica mais de 60 s sem responder. Um comando síncrono faz isso numa máquina lenta do CI: em 02/01/2027, o
 * `prisma migrate diff`, que leva 2 s, levou de 61 a 79 s em três arquivos ao mesmo tempo.
 */
import { execFile } from "node:child_process";

export function semTravar(comando: string, args: readonly string[], opcoes: { cwd?: string; env?: NodeJS.ProcessEnv } = {}): Promise<string> {
  return new Promise((ok, falha) => {
    execFile(comando, args, { cwd: opcoes.cwd, env: opcoes.env, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }, (erro, saida, saidaErro) =>
      (erro ? falha(new Error(`${erro.message}\n${saidaErro}`)) : ok(saida)));
  });
}
