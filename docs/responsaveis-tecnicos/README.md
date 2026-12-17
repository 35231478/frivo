# Responsáveis técnicos: e-mail, RNP e UF do registro

Anotação do Edione (16/12), item 1: "Empresa: mais campos para vários responsáveis técnicos". Campos escolhidos: e-mail,
número do registro profissional (RNP) e estado do registro; sem assinatura.

Onde: Configurações › Empresa › Dados da empresa › Responsáveis técnicos.

| Campo | Onde grava | Regra |
| --- | --- | --- |
| E-mail | `tecnicos.email` (já existia) | Opcional. Mesma regra da ficha do colaborador: o login do app acompanha a troca, e-mail de outro login é recusado, quem tem login do app não fica sem e-mail. |
| UF do registro | `tecnicos.registro_uf` (nova) | Opcional; uma das 27 UFs. |
| RNP | `tecnicos.rnp` (nova) | Opcional; os 10 dígitos do Registro Nacional Profissional (o que vier com ponto ou traço é limpo). |

A linha de cada responsável mostra o que estiver preenchido: `CREA GO-0000123/D · UF GO · RNP 1012345678 · paula@...`.

SQL de produção: `prisma/sql/2027-06-09_rt_rnp_uf.sql` (duas colunas novas, vazias; aditivo e idempotente).

## Prints

- `prints/rt-editar-1366.png`, `prints/rt-editar-1920.png`: o formulário com os campos novos.
- `prints/rt-lista-1366.png`, `prints/rt-lista-1920.png`: a lista depois de salvar.
