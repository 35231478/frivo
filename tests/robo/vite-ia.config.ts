import base from "../../vitest.config";

/** A Frivo IA importa a sessão (next-auth), que só abre fora do Next com o pacote transformado junto */
export default { ...base, ssr: { ...(base as { ssr?: object }).ssr, noExternal: [/next-auth/, /@auth\/core/] } };
