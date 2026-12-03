# Portal do cliente profissional

A leva deixa o portal do cliente com acabamento de portal B2B:

- o mesmo cabeçalho, a mesma navegação e as mesmas peças em todas as telas;
- a lista de equipamentos virou tabela, com detalhe por equipamento;
- o QR gerado na tela saiu;
- o equipamento passa a se chamar pelo **nome** em todo o sistema.

O CLAUDE.md citado no pedido não existe no repositório. A leva seguiu as regras listadas no pedido: SQL só aditivo e
separado, multiempresa, RBAC por contato, testes, dados fictícios, um jeito só e PR sem merge.

## Levantamento (antes)

- **Equipamentos:** cartões com "marca + modelo" como título. O modelo da Termofrio é cópia do nome, então o nome
  aparecia duas vezes.
  - Cada cartão tinha um QR gerado na hora (`gerarQrDataUrl`), apontando para a própria página do portal.
  - Não havia detalhe, situação nem próxima manutenção.
- **Telas:** cada uma com o seu título (ícone colorido, `font-bold`), as suas seções e os seus vazios. A navegação
  era uma barra de abas no topo e mostrava no celular todos os itens, espremidos.
- **Rótulo do equipamento:** cada tela montava o seu.
  - Orçamento público e do escritório: `marca modelo (série)`.
  - Termo de obra: tipo no lugar do nome.
  - Lista de solicitações: `marca modelo`.
  - Seletores do escritório: `nome — marca modelo` (com o modelo repetido).
- **Cor do portal:** o padrão era um azul (`#0EA5E9`), fora da identidade do Frivo.

## Decisões de produto

1. **Equipamentos em tabela, na tabela compartilhada (`TabelaPro`).** As colunas são:
   - foto, nome (com o modelo só quando é código, a TAG e a etiqueta na linha de apoio);
   - local/setor, tipo, marca, capacidade e nº de série;
   - última manutenção, próxima prevista e situação.

   A tela tem busca sem acento, filtros por local e por tipo, um resumo por situação que também filtra, e
   "Agrupar por local". No celular vira lista compacta (foto, nome, local, situação e próxima).
2. **Em 1366 px a tabela cabe inteira, sem rolar.** O nº de série começa escondido: o contato liga no menu
   "Colunas", a busca encontra por ele e o detalhe mostra. A situação fica presa à direita se a tabela rolar.
   A preferência de colunas do portal fica no navegador: o portal não tem o usuário interno. Isso é uma prop
   aditiva da `TabelaPro` (`preferencia="navegador"`).
3. **Situação, uma por equipamento (a mais urgente vence):**
   - **Atrasada:** manutenção prevista de um dia que já passou e não feita.
   - **Com ocorrência aberta:** ocorrência do PMOC aberta ou em andamento.
   - **Em dia:** tem manutenção feita ou prevista, e nada atrasado.
   - **Sem programação:** nunca atendido e nada previsto. "Em dia" para quem nunca foi atendido enganaria.
4. **"Próxima prevista" é o dia pendente mais antigo.** O atrasado aparece no lugar da próxima, em vermelho:
   é o que falta fazer. A previsão vem de três fontes:
   - a execução do PMOC publicado;
   - a atividade agendada que tem o equipamento;
   - a OS aberta para o equipamento.

   A execução cuja OS já atendeu o equipamento não conta. "Última manutenção" é a mesma regra da lista do
   escritório, mas só com OS **deste cliente**.
5. **Detalhe do equipamento:**
   - dados, situação e etiqueta;
   - histórico de atendimentos: cada OS com o link do relatório do cliente (`/relatorio/os/<token>`, escopo
     geral), sem as canceladas, até 50;
   - ocorrências do PMOC publicado;
   - **"Abrir chamado"**, que leva ao formulário com o local e o equipamento já escolhidos.
6. **O QR gerado na tela saiu.** No lugar fica no máximo o código da etiqueta emitida pelo escritório (`Qrcode.codigo`,
   ativa). `gerarQrDataUrl` continua existindo: a impressão de etiquetas do escritório usa.
7. **Foto pelo leitor do #365.** A tela mostra a foto num componente só (`components/portal/foto-equipamento`). O endereço
   vem do leitor de `lib/arquivos/foto-equipamento-ref` e da rota do portal do #365 (`ROTA_FOTO.portal`, que confere
   a permissão e lê os dois formatos):
   - referência de arquivo: `srcDaFoto` (`?f=<id da foto>`);
   - data URL antiga: a mesma rota pela posição (`?i=0&v=<alteração>`). A data URL não vai inteira para a página:
     numa lista de dezenas de equipamentos, seriam megabytes no HTML. A lista lê do banco só o começo do texto da
     1ª foto, o bastante para o leitor saber o formato.
8. **Esqueleto único do portal (`PortalShell`):**
   - cabeçalho branco com o logo e o nome da **empresa prestadora**, "Portal do cliente · <cliente>", quem está
     logado e "Sair";
   - navegação lateral no computador;
   - barra inferior no celular com até 5 itens. Com mais, 4 ficam à vista e "Mais" abre o resto numa folha
     inferior.
9. **Identidade:** o petróleo do Frivo é o acento das telas. A cor configurada pela empresa vira só um filete de
   3 px no topo, e sem cor configurada o filete é petróleo. O padrão da configuração saiu do azul `#0EA5E9`.
   Nenhum dado existente foi alterado: quem já salvou uma cor continua com ela.
10. **Peças únicas das telas (`components/portal/portal-ui`):**
    - `PortalTitulo`: título, descrição, ações e "voltar";
    - `PortalSecao`: cartão com cabeçalho;
    - `PortalVazio`: estado vazio com o que fazer;
    - `PortalDados` e `PortalLinha`.

    As telas que usam essas peças:
    - Início, Chamados (tabela compartilhada com abas Em aberto/Concluídos/Todos e busca), detalhe do chamado;
    - Agenda, Documentos (e o cartão do PMOC), Faturas;
    - Obras, Pedido de compra;
    - "Sem permissão".
11. **Início com resumo útil:**
    - cartões de chamados abertos, próxima manutenção (ou a visita a reagendar), pendências financeiras (com "Ver
      valores") e equipamentos com atenção;
    - seções de próximas visitas, chamados abertos, financeiro, documentos e PMOC, e equipamentos com atenção.

    Cada bloco segue a permissão do contato.
12. **Telas de entrada:** entrar, criar senha, esqueci a senha e nova senha usam uma moldura só (`PortalEntrada`).
    O logo é o do Frivo, porque antes de entrar não se sabe a empresa prestadora.
13. **Rótulo do equipamento em todo o sistema (`lib/equipamento-descricao`):**
    - `nomeDoEquipamento`: o nome; sem nome, tipo + marca + capacidade.
    - `modeloDistinto`: o modelo só quando é diferente do nome e da marca (sem acento, caixa e pontuação).
    - `fabricanteDistinto`: marca + modelo distinto.
    - `nomeComFabricante`: para os seletores do escritório.
    - `rotuloEquipamentoCoberto`: para a proposta.

    Telas atendidas:
    - portal;
    - orçamento público, impressão e escritório;
    - termo de obra, tela e PDF: colunas "Equipamento" e "Marca e modelo";
    - aba Entrega da obra;
    - chamados e solicitações;
    - página pública do QR: o modelo só quando distinto;
    - seletores de equipamento da OS;
    - rótulo da etiqueta.

    Ficaram como estavam:
    - o nome automático do orçamento (`lib/orcamentos/nome.ts`), que já usa o nome quando existe;
    - os textos do PMOC (`nome || marca modelo`), que já preferem o nome.

    Ficam para uma próxima leva, se quiserem.

## Quem vê o quê (permissões do contato)

| Bloco | Permissão |
| --- | --- |
| Lista de equipamentos, situação, datas, detalhe e foto | Ver equipamentos |
| Histórico de atendimentos e link do relatório (equipamento e chamado) | Ver histórico de OS ou Abrir chamados |
| Ocorrências do PMOC no equipamento | Ver documentos (só plano publicado e ativo, o mesmo de Documentos) |
| Botão "Abrir chamado" do equipamento | Abrir chamados |
| Pendências financeiras no Início | Ver boletos + Ver valores |

As regras de isolamento:

- Toda consulta filtra pela **empresa** e pelo **cliente** da sessão.
- Equipamento inativo, de local inativo ou de outro cliente não aparece; abrir pelo endereço dá 404.
- A OS de outro cliente no mesmo equipamento não entra na última manutenção nem no histórico.
- O "Abrir chamado" com um equipamento que não é do cliente (ou de local inativo) é ignorado.
- A rota da foto exige a sessão do portal, sem troca de senha pendente, com "Ver equipamentos", e filtra
  empresa, cliente e ativos.

## Banco

Sem mudança de schema e sem SQL. Nenhum script altera dado existente.

## Testes

- `tests/unit/portal-cliente-pro.test.ts`, regras puras:
  - rótulo do equipamento (nome, modelo distinto, fallback);
  - situação, próxima, busca, filtros, agrupamento e contagem;
  - telas do item 4 usando o rótulo único;
  - sem QR no portal;
  - foto num ponto só.
- `tests/unit/portal-cliente-pro-ui.test.ts`, DOM:
  - tabela, busca, filtros, resumo, agrupar, lista do celular e estado vazio;
  - foto com marcador;
  - navegação com "Mais";
  - formulário de chamado com o equipamento escolhido.
- `tests/unit/portal-cliente-pro-pg.test.ts`, PostgreSQL real:
  - isolamento por empresa/cliente/ativos;
  - última e próxima;
  - atrasada e ocorrência;
  - histórico com relatório;
  - ocorrências só do plano publicado;
  - blocos por permissão;
  - guardas da rota da foto;
  - páginas sem QR;
  - "Abrir chamado" preenchido.

```bash
PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/portal-cliente-pro
```

## Prints

Os prints estão em `docs/prints/portal-cliente-pro/`, com `antes-*` e `depois-*` em 1366 px (`-desktop`) e 390 px
(`-iphone`). Os dados são fictícios, do banco local de demonstração.

- `04-equipamento-detalhe` só tem o "depois": a tela é nova.
- Obras e Pedido de compra não têm print: o contato de demonstração não tem essas permissões.
