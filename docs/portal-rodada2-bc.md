# Portal, rodada 2: B+C (tipo do problema e urgência com critério)

Pedido do dono depois do teste do #367 com o contato da SSP:

- **B:** o tipo do problema passa a ser uma lista configurável por empresa, com o padrão de climatização.
- **C:** a urgência passa a ter critério visível, com motivo e prazo do contrato, sem travar o envio.

O aceite dentro da gaveta (D) vem num PR separado.

## O que muda para o cliente (Abrir chamado)

### Tipo do problema
É a lista da empresa, na ordem dela (Configurações › Portal). Cada tipo pode sugerir uma urgência:

- ao escolher o tipo, a urgência sugerida vem marcada;
- se o cliente mudar a urgência à mão, a escolha dele vale e o tipo não muda mais nada.

### Urgência
São três cartões, cada um com a definição à vista:

| Urgência | Definição | Prioridade da OS |
| --- | --- | --- |
| Normal | Desconforto, o ambiente segue funcionando. | Normal |
| Urgente | Ambiente sem condição de uso ou equipamento parado. | Alta |
| Crítico | Risco a pessoas, a equipamentos sensíveis ou a produtos (CPD, laboratório, saúde, câmara fria). | Crítica |

O mapa para a prioridade é o mesmo de antes (Urgente = Alta).

### Motivo
Com Urgente ou Crítico, aparece a lista curta de motivos daquele nível:

- o cliente marca com um toque (e desmarca com outro);
- é **opcional**: sem motivo, o chamado vai do mesmo jeito.

### Prazo do contrato
Também com Urgente ou Crítico, o cliente vê o prazo que vale, por exemplo: "Prazo do contrato CT-38 para urgente: comparecer em 4 h · resolver em 24 h".

- O prazo só aparece quando o local tem **um único** contrato vigente.
- Com mais de um contrato, quem decide é o escritório no aceite, e o portal não promete um prazo que pode não valer.

Nada disso bloqueia o envio.

## O que muda no escritório

### Solicitações
A gaveta do Calendário e a Nova OS em modo aceite mostram "Urgência informada pelo cliente: Urgente — Equipamento parado".

### Reclassificação
Quem aceita pode trocar a prioridade, como sempre. Se a prioridade final for diferente da que a urgência do cliente pedia, o histórico da OS registra:

- a ação "Urgência reclassificada";
- o texto "Cliente informou Urgente — Equipamento parado; escritório classificou como Normal.";
- **o usuário que mudou**.

O que o cliente informou fica gravado na OS (`urgencia_cliente` e `motivo_urgencia_cliente`) e não muda.

### Configurações › Portal
- **Tipos de problema:** nome, urgência sugerida, tipo de OS sugerido e ordem.
- **Completar com a lista padrão:** cria só os tipos padrão que faltam (pelo nome, sem acento e sem maiúsculas; um inativo conta como "tem"), depois dos existentes. Os existentes não mudam. Precisa de Configurações › gerenciar.
- **Motivos de urgência:** nome, nível (Urgente ou Crítico) e ordem.

## A lista padrão

| Tipo | Urgência sugerida | Tipo de OS sugerido (pelo nome) |
| --- | --- | --- |
| Não gela / gela pouco | Normal | corretiva |
| Não liga | Urgente | corretiva |
| Desliga sozinho | Normal | corretiva |
| Vazando água / pingando | Urgente | corretiva |
| Barulho ou vibração | Normal | corretiva |
| Mau cheiro | Normal | limpeza / higienização |
| Código de erro no display | Normal | corretiva |
| Controle remoto não funciona | Normal | corretiva |
| Congelando / formando gelo | Normal | corretiva |
| Disjuntor desarmando | Urgente | corretiva |
| Solicitar limpeza / higienização | Normal | limpeza / higienização |
| Solicitar orçamento ou instalação | Normal | visita / orçamento |
| Outro (descreva) | sem sugestão | sem sugestão |

O tipo de OS é procurado pelo nome entre os tipos ativos da empresa. Se não achar nenhum, fica sem sugestão e dá para escolher no cadastro.

Motivos padrão:

- **Urgente:** Equipamento parado; Sala sem condição de uso; Vazamento sobre móveis ou equipamentos; Atendimento ao público no local.
- **Crítico:** CPD / sala de servidores; Laboratório ou área de saúde; Câmara fria / produtos perecíveis; Risco elétrico ou a pessoas.

### Quando a lista nasce (nenhum dado existente é alterado)
- **Empresa sem nenhum tipo** (nem inativo): a lista padrão nasce na primeira leitura, pelo sistema, uma vez.
- **Empresa que já tem tipos** (a Termofrio tem 3): nada nasce sozinho. Os 3 ficam como estão, sem sugestão e com ordem 0, e a empresa usa "Completar com a lista padrão" quando quiser.
- **Motivos:** nascem na primeira leitura de cada empresa (a tabela é nova, não há nada para preservar).

## A regra do contrato (também usada pelo PR D)

Fica em `lib/contratos/contrato-do-chamado.ts`. Um contrato é vigente quando está Ativo ou Em renovação, já começou e não terminou. Ele cobre o local quando lista o local ou quando não lista nenhum (vale para o cliente todo).

| Situação | Resultado |
| --- | --- |
| Um só vigente cobre o local | preenchido e **travado** |
| Mais de um cobre | **escolher**, sugerindo o único que cita o local; sem um único assim, sem sugestão |
| Nenhum cobre, mas o cliente tem vigentes | **escolher** entre os vigentes, sem sugestão |
| Nenhum vigente | **Sem contrato** |

## Banco

O SQL é `prisma/sql/2027-04-06_portal_chamado_urgencia.sql`: **aditivo e idempotente**, sem UPDATE nem DELETE. Ele cria:

- 3 colunas em `tipos_problema` (`tipo_os_id`, `urgencia_sugerida`, `ordem`);
- a tabela `motivos_urgencia`, vazia;
- 3 colunas em `ordens_servico` (`tipo_problema_id`, `urgencia_cliente`, `motivo_urgencia_cliente`);
- as FKs, com `ON DELETE SET NULL` para tipo de OS e tipo de problema.

Rodar **antes do merge**:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-06_portal_chamado_urgencia.sql
```

O teste `tests/unit/sql-portal-chamado-urgencia.test.ts` faz o seguinte:

1. roda o arquivo duas vezes num banco igual ao de hoje, com linhas dentro;
2. confere que nada existente muda;
3. confere que o `migrate diff` contra o `schema.prisma` fica vazio.

## Testes

- `portal-rodada2-bc.test.ts`: as regras puras (urgências, lista padrão, completar, pista do tipo de OS, texto e reclassificação, regra do contrato).
- `portal-rodada2-bc-ui.test.ts`: o formulário num DOM (definições, sugestão do tipo, motivos por nível, prazo do local, envio com e sem motivo).
- `portal-rodada2-bc-pg.test.ts`: as rotas reais no PostgreSQL. Cobre:
  - o padrão nasce uma vez;
  - completar não mexe no existente e exige Configurações;
  - tipo de OS de outra empresa é recusado;
  - o chamado grava tipo, urgência e motivo;
  - tipo ou motivo de outra empresa ou de outro nível é ignorado sem travar;
  - o prazo aparece só com contrato único;
  - a reclassificação fica registrada com o usuário.
- `sql-portal-chamado-urgencia.test.ts`: o SQL de produção.
