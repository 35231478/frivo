import { PrismaClient } from "@prisma/client";
import { enderecoComLimite } from "@/lib/prisma-conexoes";
import { comValoresExatos } from "@/lib/valores-exatos";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

/** Na Vercel, o endereço com o limite de conexões (lib/prisma-conexoes); sem ele, o Prisma lê DATABASE_URL como sempre */
const datasourceUrl = enderecoComLimite();

/** O cliente com os valores em reais exatos nas consultas (lib/valores-exatos). O tipo continua o do PrismaClient */
const criar = () => new PrismaClient({
  log: process.env.NODE_ENV === "development" ? ["query", "error", "warn"] : ["error"],
  ...(datasourceUrl && { datasourceUrl }),
}).$extends({
  name: "valores-exatos",
  query: { $allModels: { $allOperations: ({ model, args, query }) => query(comValoresExatos(model, args)) } },
}) as unknown as PrismaClient;

export const prisma = globalForPrisma.prisma ?? criar();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
