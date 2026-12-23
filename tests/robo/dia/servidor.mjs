// ROBÔ — UM DIA INTEIRO: o servidor local com o relógio do dia (libfaketime: apt-get install faketime).
//   DATABASE_URL=… node tests/robo/dia/servidor.mjs AAAA-MM-DD [hora]
import path from "node:path";
import { fileURLToPath } from "node:url";
import { subirServidor } from "../servidor.mjs";
import { acertar, ambienteFaketime, hora } from "./relogio.mjs";

const [dia, h = "6.75"] = process.argv.slice(2);
acertar(hora(dia, Math.floor(Number(h)), Math.round((Number(h) % 1) * 60)));
Object.assign(process.env, ambienteFaketime()); // só os filhos (o servidor) sobem com ele
const s = await subirServidor({ porta: 3399, pastaSaida: path.join(path.dirname(fileURLToPath(import.meta.url)), "../saida") });
console.log(`[robô] servidor do dia ${dia} no ar em ${s.base}`);
process.on("SIGTERM", () => { s.parar().then(() => process.exit(0)); });
setInterval(() => {}, 1 << 30);
