# Anotações de 01/12 — A. Orçamento (novo, editar, ver)

Nove anotações do dono na tela do orçamento, num PR (o primeiro da leva A–F das anotações de 01/12).

🟢 **Sem SQL de deploy.** Nenhuma tabela, coluna ou índice muda; `prisma/schema.prisma` não mudou.

📄 **SQL opcional, separado** (mexe em dado, quem decide rodar é o dono): `docs/sql-opcional/orcamento-mostrar-materiais-ligado.sql`
— aprovado pelo dono (03/12) **só para a empresa `cmpod9ukd0000txjc8guqpuuf`**: todo comando tem o filtro
`empresa_id`, e a **PRÉVIA 1** diz quantas linhas o UPDATE atinge (teste: `tests/unit/sql-opcional-orcamento-materiais.test.ts`).
liga o padrão "Mostrar materiais ao cliente" das empresas que já existiam (ver Decisões, item 7). Tem prévia só de
leitura no topo e é idempotente.

---

## Levantamento (antes de mexer)

| Anotação | Onde estava | O que o código fazia |
|---|---|---|
| 1. Painel de materiais organizado, estilo planilha, recolher/expandir | `components/orcamento/materiais-linha.tsx` | Cada material num "cartão" com borda, rótulos em cima de cada campo, sempre aberto (`useState(true)`). A mesma peça na OS (`components/os/os-orcamento.tsx`). |
| 2. Botão Material/Peça | o mesmo painel (`data-trocar-uso`) + `trocarUso` em `lib/orcamentos/materiais.ts` | Trocava o Uso do item só no orçamento. O avulso oferecia qualquer produto, Peça inclusive. |
| 3. "3 m · 0,585 kg" | coluna "Padrão" do painel | O padrão da composição em texto, em toda linha. |
| 4. "R$ 0,00" | coluna "No serviço" | Diferença zero aparecia como "R$ 0,00". |
| 5. Descrição junto do nome | `components/orcamento/itens-tabela.tsx` | O item do catálogo grava `"Nome — descrição"` (um texto só; o documento já separa com `partesItemDocumento`). Na edição, os dois ficavam no mesmo campo. |
| 6. Selo "alterado à mão" | o painel | Selo amarelo nos itens que acompanham os metros e foram mudados; o "voltar ao padrão" só existia para esses. |
| 7. "Quero por padrão esse botão ativo" | `/orcamentos/[id]`, um `button role=switch` sem rótulo na anotação | Ver Decisões, item 7. |
| 8. "Faltam X · a solicitar" | `components/orcamento/compra-faltantes.tsx` (seção Compras da tela do orçamento) e `Disponivel` na edição | Aparecia em qualquer status (menos cancelado/reprovado), e o botão de solicitar compra também. Na edição, "faltam N" em atenção. |
| 9. PDF de orçamento cancelado | `app/(publico)/orcamento/[token]` e `/imprimir` (o "Gerar PDF" é a impressão do navegador) | O link mostrava um aviso "Orçamento cancelado" acima do documento; a impressão/PDF saía igual a um orçamento válido. O botão de aprovar já não aparecia (só para enviado), e a rota de aprovar já recusava. |

## O que mudou

### 1–4 e 6. Painel de materiais em formato planilha

- **Recolhido por padrão**: mostra só o resumo — `▸ Materiais (N) ⓘ · Ajuste no serviço · Peças à parte` (e os metros de
  linha, quando o kit tem). Clicar em "Materiais (N)" expande/recolhe (`aria-expanded`, foco visível, teclado).
- **Aberto**: uma tabela com cabeçalho e colunas alinhadas — **Material · Disp. · Qtd · Venda (un.) · No serviço (ou À
  parte) · Custo · ações** —, linhas estreitas (uma linha de texto), zebra por borda fina, número à direita
  (`tabular-nums`). Sem permissão de custo, a coluna Custo some. No celular, cada linha quebra com o rótulo pequeno de
  cada campo.
- **Sem o botão Material/Peça.** O avulso só oferece produtos com Uso = Material; a rota recusa Peça
  (`400 "Peça não entra nos materiais do serviço: adicione na lista de Produtos."`). A peça que JÁ vem na composição do
  serviço (ou de um orçamento antigo que tinha trocado) continua indo como linha de produto e aparece marcada
  "Peça · em Produtos" (ver Decisões, item 2). `trocarUso` saiu do código.
- **Padrão no ⓘ**: o "3 m · 0,585 kg" saiu da linha e foi para o ⓘ ao lado da quantidade ("Padrão do serviço: 3 m ·
  0,585 kg. Origem: Kit Instalação. Acompanha os metros de linha."). O mesmo para o padrão dos metros de linha.
- **Diferença zero** mostra "—" em vez de "R$ 0,00" (e o "à parte" com valor zero também).
- **Sem o selo "alterado à mão".** Fica só o ↺ "voltar ao padrão", e agora em **qualquer** item da composição que foi
  mudado (quantidade diferente do padrão, "não usado", ou alterado nos metros) — antes ele só existia nos itens de
  metros, e o "não usado" tinha um botão próprio. Avulso não tem padrão: só a lixeira.
- O título passou de "Materiais e peças" para "Materiais" (e "+ Materiais", "Materiais deste item" na OS).
- Na OS, o mesmo painel: o item que veio do orçamento (só leitura) também nasce recolhido; o editor do item, aberto
  pelo "Materiais deste item", abre já expandido (a pessoa pediu para ver).

### 5. Descrição do serviço em linha própria

O campo da linha mostra só o **nome**; a descrição cadastrada vai para uma linha própria logo abaixo (texto menor, cinza,
várias linhas), acima da Observação. Editar qualquer um dos dois recompõe o texto que o orçamento grava
(`"Nome — descrição"`): **um jeito só** de gravar, o mesmo que o documento já lê (`partesItemDocumento`). Apagar a
descrição tira a linha dela. Item digitado à mão (sem catálogo) continua um campo só. Vale para Serviços e Produtos.
Regras puras em `lib/orcamentos/proposta.ts` (`partesEditaveisDoItem`, `juntarPartesDoItem`: não aparam o que está
sendo digitado).

### 8. Faltantes só depois da aprovação do cliente

- `orcamentoAceitaSolicitacao` passou a valer só para **APROVADO** e **CONVERTIDA**.
- `GET /api/orcamentos/[id]/compra-faltantes` antes da aprovação responde `{ disponivel: true, aguardandoAprovacao: true,
  podeSolicitar: false, faltantes: [] }` (a seção "Itens sem estoque" some). O `POST` responde 400 ("A compra dos
  faltantes só é solicitada depois que o cliente aprova o orçamento.").
- Na edição (que só existe no rascunho), produtos e materiais mostram **só o disponível**, discreto, sem "faltam" e sem o
  tom de atenção (`mostrarFalta={false}`).

### 9. Orçamento cancelado: "CANCELADO - NÃO VÁLIDO"

`components/orcamento/marca-cancelado.tsx`, dentro dos dois documentos (`OrcamentoDocumento` e `PropostaDocumento`), então
vale no link do cliente, na impressão/PDF e na versão interna:
- na tela, uma faixa vermelha no topo do documento;
- na impressão/PDF, a faixa e uma marca d'água atravessada **em todas as páginas** (`position: fixed` repete em cada
  folha), com `print-color-adjust: exact` (o navegador tira o fundo na impressão por padrão).
- Sem botão de aprovar/recusar (como já era; agora coberto por teste também).

---

## Decisões de produto

1. **Recolhido por padrão, inclusive na OS.** O resumo (quantos, ajuste, à parte) responde o que se olha no dia a dia;
   quem quer mexer abre. Exceção: o editor do item da OS, que a pessoa abriu justamente para mexer nos materiais.
2. **A peça que vem na composição do serviço continua.** "Aqui não entra peça" foi tratado assim: não se troca nada para
   Peça no painel e não se adiciona Peça avulsa (a Peça entra como produto, na lista de Produtos). Mas a composição de um
   serviço pode ter uma Peça cadastrada (ex.: capacitor), e ela já vai como linha de produto, com valor — tirá-la da
   composição mudaria o preço de orçamentos e kits existentes. Ela aparece na planilha marcada "Peça · em Produtos" para
   ninguém estranhar. Se a ideia for que a composição de serviço não tenha peça nunca, é uma regra no cadastro do
   serviço/kit (outro PR).
3. **Orçamentos antigos com o Uso trocado continuam valendo** como foram gravados (o servidor aceita o snapshot); só não
   há mais o botão para trocar.
4. **"Voltar ao padrão" em todo item mudado**, não só nos de metros: substitui o selo e o botão separado de "voltar a
   usar" (um jeito só).
5. **Descrição**: continua gravada no mesmo texto do item (`"Nome — descrição"`), sem coluna nova — a mudança é de tela.
   Assim o documento, a OS gerada, a fatura e a nota continuam lendo o mesmo campo.
6. **Faltantes**: antes da aprovação, nem o aviso nem a seção aparecem para ninguém (não só para quem orça). Depois da
   aprovação, o aviso e o botão aparecem na tela do orçamento como antes. Convertido em contrato conta como aprovado.
7. **O alternador da anotação "quero por padrão esse botão ativo" é "Mostrar materiais ao cliente"** (Documento do
   cliente, ao lado de Enviar/Gerar PDF). Como foi identificado: é o **único** `role="switch"` da tela `/orcamentos/[id]`
   (os outros controles são botões e links), está na mesma altura da anotação (topo, ao lado das ações de envio) e o
   orçamento anotado tinha sido criado minutos antes, com o padrão da empresa **desligado**.
   - **O padrão do código já é ligado** desde o "Orçamento E" (a coluna nasce `true`). As empresas que já existiam
     ficaram com `false` porque o UPDATE daquele SQL ficou comentado, à espera de decisão.
   - **O que foi feito**: nada no código (já é o padrão); o UPDATE vai **separado**, em
     `docs/sql-opcional/orcamento-mostrar-materiais-ligado.sql`, porque muda dado. Liga o padrão da empresa para os
     orçamentos **novos**; não mexe em orçamento existente. Alternativa: ligar em Configurações › Orçamentos.
8. **Cancelado**: a marca vai também na versão interna do documento (a pessoa da empresa não confunde o que imprime da
   tela interna). O aviso "Orçamento cancelado" do link público continua acima do documento.

## Testes

- `tests/unit/anotacoes-01-12-orcamento.test.ts` (novo): "voltar ao padrão" (`materialMudado`); descrição em linha
  própria na tabela de itens (nome no campo, descrição embaixo, editar recompõe, o espaço digitado não some, apagar tira
  a linha; item digitado à mão continua um campo); marca de cancelado só no CANCELADO, nas duas versões do documento;
  disponível sem "faltam" antes da aprovação.
- `orcamento-ciclo-pg` (Postgres real): link público e impressão de orçamento cancelado com a faixa (tela e impressão,
  fixa em todas as páginas), sem aprovar/recusar; enviado sem marca.
- `compra-faltantes-pg` (Postgres real): antes da aprovação, GET vazio com `aguardandoAprovacao` e POST 400 sem criar
  pedido; depois de aprovado, o fluxo de sempre (multiempresa, permissões e módulos continuam cobertos).
- `orcamento-e-pg`: Peça avulsa nos materiais = 400; o snapshot antigo com Peça continua aceito.
- Telas que mudaram de propósito e tiveram o teste ajustado: `orcamento-materiais-ui`, `orcamento-e-ui`,
  `orcamento-e2-ui`, `orcamento-estoque-margem-ui`, `metros-linha-ui`, `produto-unidade-uso-ui`, `os-custo-ui`,
  `os-materiais-ui`, `padronizacao-leva2-ui` (recolhido por padrão, padrão no ⓘ, sem troca, sem selo, sem "faltam").

Prints: não foram gerados neste PR.
