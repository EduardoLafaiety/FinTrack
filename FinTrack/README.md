# FinTrack

**[Abrir a aplicação completa](https://fintrack-8t71.onrender.com/)** · [Demonstração estática](https://eduardolafaiety.github.io/FinTrack/) · [Ir direto ao painel](https://eduardolafaiety.github.io/FinTrack/#/app) · [Ver movimentações](https://eduardolafaiety.github.io/FinTrack/#/app/movimentacoes)

**Seu dinheiro, sob controle.** Registre receitas, despesas e transferências entre contas próprias. Confira em reais quanto você tem, o que mudou no mês e o que ainda vai vencer. A moeda de 1 real, a cédula de US$ 100 e o cartão são elementos visuais. O FinTrack funciona sem conexão bancária e não movimenta dinheiro.

[Executar localmente](#iniciar-a-demonstração) · [Explorar em cinco minutos](#roteiro-de-exploração) · [Telas](#telas-e-navegação) · [Regras financeiras](#regras-financeiras) · [API](docs/api.md) · [Testes](#testes) · [Produção](#produção)

![Visão geral de Ana Lima em dezembro de 2026, com R$ 8.420,00 de saldo, gráfico diário e alerta de Alimentação](docs/screenshots/desktop/painel.png)

## Experimentar com a API e o PostgreSQL

Na [aplicação publicada no Render](https://fintrack-8t71.onrender.com/), clique em **Entrar** abaixo do título para explorar o perfil fictício. Registre uma despesa, saia pelo menu **Meu Perfil** e volte à demonstração no mesmo navegador para conferir a alteração. Para experimentar o fluxo de autenticação, use o [cadastro](https://fintrack-8t71.onrender.com/cadastro) e o [login](https://fintrack-8t71.onrender.com/entrar) com dados de teste. A primeira abertura após um período de inatividade pode levar cerca de um minuto.

## Experimentar no GitHub Pages

Clique em **Entrar** para abrir o perfil fictício de Ana Lima ou em **Como Usar** para ver as instruções. Passe o ponteiro sobre o cartão, selecione uma despesa no gráfico e observe como o extrato se ajusta à data escolhida. Em **Meu perfil**, use **Restaurar demonstração** para retornar aos dados iniciais.

Use apenas informações fictícias. Nesta edição, o site abre sem senha e os lançamentos ficam na sessão da aba do navegador. As duas versões são independentes.

O [workflow de publicação](../.github/workflows/pages.yml) gera a demonstração a cada envio à branch `main`. Para validar a versão estática localmente, execute `npm ci`, `npm run build:pages` e `npx vite preview --mode pages` dentro de `FinTrack/`. Apenas `FinTrack/dist/pages` é publicado. Os links usam `#/app` para funcionar também quando alguém recarrega uma página interna.

## Iniciar a demonstração

Use **Node.js 24 com npm**, **uv** para gerenciar o Python 3.12 e **Docker com Compose v2**. Na raiz do repositório, execute `cd FinTrack` para entrar na pasta que contém `package.json`. Execute os comandos deste guia nessa pasta. A primeira linha abaixo cria o arquivo local sem sobrescrever um existente. Pule essa linha se já tiver um `.env`.

```sh
node -e "require('node:fs').copyFileSync('.env.example','.env',1)"
npm ci
uv sync --locked
docker compose up -d --wait
npm run db:migrate
npm run dev
```

Abra [localhost:5173](http://localhost:5173) e clique em **Entrar** abaixo do slogan. Na tela de login ou cadastro, o botão **Explorar demo** abre a mesma demonstração. A API cria uma cópia da [base de Ana Lima](prisma/fintrack-demo.json) na primeira visita. As próximas visitas no mesmo navegador reabrem esse espaço. Para recomeçar, use **Meu perfil → Restaurar demonstração → Restaurar**. Use apenas dados fictícios na demonstração.

**Para testar a partir do zero**, abra [Criar Conta](http://localhost:5173/cadastro) com um e-mail de teste e uma senha de pelo menos oito caracteres. O primeiro acesso oferece categorias em português e um convite para cadastrar a primeira conta. [Entrar](http://localhost:5173/entrar) recupera esse perfil. Para voltar a uma sessão aberta pela apresentação, use **Menu → Meu Painel**.

**Para explorar seis meses de histórico**, execute `npm run db:seed` após a migração, em desenvolvimento. A carga complementar cria um perfil separado para testar paginação e comparar meses. Entre com `demo@fintrack.test` e `FinTrack123!`. Repetir o comando preserva os dados existentes. Essa carga é opcional para a demo de Ana.

- O comando `npm run dev` inicia o Uvicorn com recarga automática e o Vite. O Vite atende em `localhost:5173` e encaminha a API para `127.0.0.1:3001`. Use a origem exata de `APP_ORIGIN`. Se mudar a porta da API, ajuste o [proxy](vite.config.ts).
- O Compose publica o PostgreSQL 17 em `127.0.0.1:5445`. Para usar outro PostgreSQL, configure `DATABASE_URL` e pule o Compose.
- Para parar, pressione Ctrl+C e execute `docker compose down`. O volume do banco permanece. Para retomar, execute `docker compose up -d --wait` e `npm run dev`.

### Atualizar uma instalação existente

Mantenha o banco e o arquivo `.env` da instalação anterior. Na pasta `FinTrack/`, execute `npm ci`, `uv sync --locked` e `npm run db:migrate`. A [migração em Python](server/migrate.py) reconhece o SQL aplicado pelo Prisma e confere sua assinatura antes de seguir. Ela mantém tabelas, identificadores, senhas, sessões e os espaços da demo. A URL com `?schema=public` continua válida. Pare o servidor antigo antes de iniciar a nova API na mesma porta.

Para executar só a API, use `uv run --locked python -m server`. O frontend React e a demonstração estática continuam usando Vite. A demonstração do Pages mantém os módulos locais de [calendário](server/calendar.ts) e [cálculo](server/ledger/math.ts) para funcionar sem servidor.

## Roteiro de exploração

### Movimento e interações

- Mova o cursor pela janela para inclinar a cena. Passe sobre o cartão para revelar o metal claro. Na capa, no painel e em **Movimentações**, clique ou toque no cartão para girar a moeda de R$ 1 e movimentar a cédula de US$ 100.
- Pelo teclado, use Tab até o botão “Girar a moeda e iluminar o cartão” na capa ou “Girar a moeda, movimentar a nota e iluminar o cartão” no painel e em **Movimentações**. Pressione Enter para ativar o efeito.
- Abra a demo, passe por uma movimentação recente e observe o dia destacado no gráfico. Use as setas nos pontos da curva. Clique em **Ver todas** e volte pelo navegador para rever a transição em sentido inverso.
- Em Contas, Categorias, Orçamentos e Recorrências, as peças e os mostradores também acompanham o cursor em toda a janela.
- A [demonstração no GitHub Pages](https://eduardolafaiety.github.io/FinTrack/) e a aplicação completa acompanham a preferência de movimento reduzido do sistema desde a abertura. Com a pausa ativa, a arte e o ícone da aba mantêm as cores estáticas. Para pausar ou retomar as animações, use o menu da capa ou **Meu Perfil → Reduzir Movimento**. O FinTrack lembra sua escolha neste navegador.

### Dados de exemplo

Na [apresentação](docs/screenshots/desktop/apresentacao.png), role até **Registre uma despesa** e experimente R$ 50 em Alimentação. O gasto passa de R$ 480 para R$ 530 e o disponível cai de R$ 120 para R$ 70. Desfaça a despesa ou abra a demo. Essa prévia só existe na página pública.

Na demonstração, o relógio financeiro fica em **15 de dezembro de 2026**. Restaure a base entre os exercícios que alteram dados.

| Exercício | O que conferir |
| --- | --- |
| Abrir **Visão geral** | R$ 4.420 na Conta principal e R$ 4.000 na Reserva. O saldo é R$ 8.420. Receitas de R$ 6.400 e despesas de R$ 1.980 dão resultado de +R$ 4.420. |
| Ir a **Ver todas**, buscar Mercado e abrir a linha | O lançamento de R$ 480 mostra a Conta principal. Recarregue a página e use Voltar para recuperar a busca e o foco. |
| Editar **Para a Reserva** para R$ 500 | As contas passam a R$ 4.920 e R$ 3.500. O saldo consolidado e o resultado do mês permanecem iguais. |
| Registrar uma despesa de R$ 150 em Alimentação | O alerta muda de 80% para 105%, com excesso de R$ 30. O saldo cai para R$ 8.270. Clique no alerta, abra a despesa e exclua para voltar à base. |
| Confirmar **Internet** em Recorrências | O saldo cai para R$ 8.300. Recarregue e filtre as despesas de dezembro. O CSV deve ter quatro registros e total de R$ 2.100. |

## Telas e navegação

O seletor de mês, a ação **Nova movimentação** e a navegação acompanham as oito áreas. A [navegação](src/navigation.ts) usa o histórico do navegador e mantém mês, filtros e página na URL. Cada detalhe em `/app/movimentacoes/:id` abre em painel lateral no desktop e ocupa a tela no celular. Feche com Esc, com o botão de fechar ou com Voltar.

| Página | URL | Captura de 1440 × 900 | Captura de 390 × 844 |
| --- | --- | --- | --- |
| Apresentação | `/` | [Desktop](docs/screenshots/desktop/apresentacao.png) | [Celular](docs/screenshots/celular/apresentacao.png) |
| Entrar | `/entrar` | [Desktop](docs/screenshots/desktop/acesso.png) | [Celular](docs/screenshots/celular/acesso.png) |
| Criar conta | `/cadastro` | [Desktop](docs/screenshots/desktop/cadastro.png) | [Celular](docs/screenshots/celular/cadastro.png) |
| Visão geral | `/app` | [Desktop](docs/screenshots/desktop/painel.png) | [Celular](docs/screenshots/celular/painel.png) |
| Movimentações | `/app/movimentacoes` | [Desktop](docs/screenshots/desktop/movimentacoes.png) | [Celular](docs/screenshots/celular/movimentacoes.png) |
| Lançamento | `/app/movimentacoes/:id` | [Desktop](docs/screenshots/desktop/detalhe.png) | [Celular](docs/screenshots/celular/detalhe.png) |
| Contas | `/app/contas` | [Desktop](docs/screenshots/desktop/contas.png) | [Celular](docs/screenshots/celular/contas.png) |
| Categorias | `/app/categorias` | [Desktop](docs/screenshots/desktop/categorias.png) | [Celular](docs/screenshots/celular/categorias.png) |
| Orçamentos | `/app/orcamentos` | [Desktop](docs/screenshots/desktop/orcamentos.png) | [Celular](docs/screenshots/celular/orcamentos.png) |
| Recorrências | `/app/recorrencias` | [Desktop](docs/screenshots/desktop/recorrencias.png) | [Celular](docs/screenshots/celular/recorrencias.png) |
| Relatórios | `/app/relatorios` | [Desktop](docs/screenshots/desktop/relatorios.png) | [Celular](docs/screenshots/celular/relatorios.png) |
| Meu perfil | `/app/perfil` | [Desktop](docs/screenshots/desktop/perfil.png) | [Celular](docs/screenshots/celular/perfil.png) |

### Como a identidade acompanha os dados

A abertura combina branco e preto. O painel tem fundo preto, com texto branco e contornos claros nos botões principais e nas opções selecionadas. Os textos da interface usam iniciais maiúsculas e preservam a grafia das frases decorativas e dos dados cadastrados. O [traço RGB](src/scene/RgbStroke.tsx) contorna a moeda na capa, conecta o saldo ao cartão no painel e sublinha os destaques das páginas financeiras. As pontas se apagam gradualmente. A linha do gráfico, a gravação e o ícone da moeda de Categorias acompanham o mesmo ciclo de oito segundos em vermelho, laranja, amarelo, verde, ciano, azul, violeta e rosa. O modo de movimento reduzido mantém as cores estáticas. Anton, Mona Sans, Bodoni Moda e os algarismos tabulares de Inter são servidos localmente.

- O símbolo e o nome FinTrack compartilham a faixa RGB nos cabeçalhos, no menu, no rodapé e nos cartões. Na capa clara, as cores são mais profundas para preservar o contraste. O [ícone da aba](src/scene/brand.ts) acompanha o ciclo de oito segundos e se adapta ao tema do navegador. Ao pausar os efeitos, o ícone volta ao degradê fixo.
- A [cena compartilhada](src/scene/Studio.tsx) mede âncoras no HTML e interpola a última pose exibida até o próximo destino. Three.js projeta o ponteiro sobre a superfície do cartão. A [máscara de revelação](src/scene/finish.ts) acompanha as coordenadas da gravura e se dissipa em cerca de 800 ms.
- A [foto das duas faces da moeda de 1 real de 2013](src/scene/assets/real.jpg) é de [Awmcphee, via Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Brazil_R%2401_2013.jpg), sob CC0 1.0. A [imagem da cédula de US$ 100](src/scene/assets/usd-100.jpg) vem do [U.S. Currency Education Program](https://www.uscurrency.gov/denominations/100) e mantém a marca **SPECIMEN**.
- A renderização pausa fora de quadro. Sem WebGL 2, a [projeção em CSS e Canvas](src/scene/fallback.ts) preserva a composição. No toque, só **Explorar 3D** captura o gesto. Use **Sair do 3D** para voltar à rolagem normal. O modo de movimento reduzido desativa a inclinação e as viagens da câmera.
- Os números são texto e aparecem com o valor final. Em Relatórios, use Tab e Enter para abrir os lançamentos de uma data ou consulte **Ver saldos em tabela**. Iniciais e visibilidade ficam salvas por perfil neste navegador. Ocultar valores protege a leitura casual da tela. Editores e arquivos exportados continuam oferecendo acesso aos dados.
- O [leque de Contas e os mostradores de Orçamentos e Recorrências](src/manage/Metal.tsx) usam a mesma paleta RGB do cartão da capa. A cor percorre a gravura e os segmentos preenchidos em oito segundos. O marcador indica o valor atual e o arco fica vermelho quando o gasto excede o limite total. As transições de página usam a API View Transitions quando disponível.

## Regras financeiras

### O que altera o saldo

O saldo de cada conta parte do saldo inicial, soma receitas e transferências recebidas e desconta despesas e transferências enviadas **até o fim do mês selecionado**. O consolidado inclui contas arquivadas e pode ser negativo. O resultado do mês é a diferença entre receitas e despesas efetivadas no intervalo.

O [gráfico diário](server/ledger_math.py) mostra o fechamento do dia 01 e dos dias com movimentação. No perfil de Ana, a transferência de 08/12 reduz o saldo da Conta principal e aumenta o da Reserva em R$ 1.000,00. O saldo consolidado se mantém em R$ 7.820,00 nesse dia.

Uma transferência ocupa **uma linha** com duas contas distintas do titular. A [função de saldos](server/ledger_math.py) aplica os dois efeitos opostos. Editar ou apagar essa linha afeta os dois extratos de forma atômica. O histórico geral exibe uma transferência, e o extrato individual identifica entrada ou saída.

O banco guarda centavos em `BIGINT`. A API aceita e devolve inteiros seguros, com um limite de R$ 999.999.999,99 por campo monetário. [A conversão do formulário](src/manage/money.ts) separa reais e centavos e rejeita frações de centavo. A apresentação usa o padrão brasileiro. Dias civis viajam em `AAAA-MM-DD` e são armazenados em `DATE`. O fuso `America/Sao_Paulo` determina o dia de hoje nos perfis cadastrados. Na [demonstração de Ana](prisma/fintrack-demo.json), o dia de referência é 15/12/2026 para que a confirmação de Internet seja reproduzível em qualquer data. Os campos nativos de data e mês seguem a configuração regional do dispositivo.

### Como o planejamento se torna histórico

- Há um limite positivo por titular, categoria de despesa e mês. O consumo é calculado a partir das despesas existentes. Mudar a data ou a categoria de uma despesa atualiza os dois agrupamentos na próxima consulta.
- Previsões não afetam o saldo. O servidor aceita a confirmação a partir do vencimento e avança uma ocorrência por vez. As opções são semanal, mensal e anual. A [aritmética de calendário](server/dates.py) preserva a referência original. Uma série iniciada em 31 de janeiro vence em 28 ou 29 de fevereiro e volta a 31 de março.
- A [confirmação](server/planning.py) cria o lançamento e avança o calendário na mesma transação. Reenviar o mesmo vencimento devolve o ID já criado. Há uma chave única por titular, recorrência e vencimento original. Mesmo após excluir o lançamento, a última confirmação impede recriar aquele vencimento.
- Arquivar uma conta ou categoria pausa suas recorrências e remove o item dos novos lançamentos. A restauração permite retomar as séries explicitamente. Alterar a série preserva os lançamentos anteriores.
- Excluir uma categoria em uso exige outra ativa do mesmo tipo. O servidor realoca os lançamentos, os orçamentos e as recorrências na mesma transação. Se houver dois limites para o mesmo mês, a operação é recusada até que o usuário resolva o conflito.

### Conferência manual dos valores

Faça este exercício no mês atual com um **cadastro novo**. Use a categoria Alimentação para a despesa e seu orçamento. Os mesmos passos estão no [teste de aceitação do navegador](tests/acceptance.spec.ts).

| Ação | Conta A | Conta B | Consolidado | Orçamento |
| --- | ---: | ---: | ---: | --- |
| Definir saldos iniciais | R$ 1.000,00 | R$ 200,00 | R$ 1.200,00 | — |
| Receber R$ 500,00 e gastar R$ 150,00 em A | R$ 1.350,00 | R$ 200,00 | R$ 1.550,00 | — |
| Limitar Alimentação a R$ 200,00 | R$ 1.350,00 | R$ 200,00 | R$ 1.550,00 | R$ 50,00 disponíveis |
| Transferir R$ 100,00 de A para B | R$ 1.250,00 | R$ 300,00 | R$ 1.550,00 | R$ 50,00 disponíveis |
| Alterar a despesa para R$ 220,00 | R$ 1.180,00 | R$ 300,00 | R$ 1.480,00 | R$ 20,00 em excesso |
| Excluir a transferência | R$ 1.280,00 | R$ 200,00 | R$ 1.480,00 | R$ 20,00 em excesso |

### Exportação

O histórico e o CSV usam [o mesmo predicado de busca](server/ledger.py). A exportação inclui **todas as páginas** filtradas. O arquivo tem cabeçalhos em português, UTF-8 com BOM, separador ponto e vírgula, linhas CRLF, datas ISO e reais com vírgula decimal. O tipo determina o sentido do valor positivo. O [guia da API](docs/api.md) contém os campos, exemplos de requisição, retornos, tratamento de erros e uma amostra do CSV.

## Arquitetura e modelo de dados

O [diagrama do PostgreSQL](docs/banco-de-dados.md) mostra as sete tabelas da aplicação, as chaves e as relações que vinculam lançamentos, contas e recorrências.

O frontend React usa a [API REST](docs/api.md) em Python. No desenvolvimento, o Vite encaminha `/api` para o Uvicorn. Em produção, o FastAPI serve também os arquivos compilados. A origem única permite usar cookies de sessão sem expor o identificador ao JavaScript.

| Camada | Organização |
| --- | --- |
| Interface | [React 19, TypeScript e Vite](src/main.tsx). [Gráficos em SVG](src/Charts.tsx), ícones Lucide e fontes locais. A arte financeira acompanha a navegação e respeita a pausa salva no FinTrack. |
| Formulários | [Componentes de gestão](src/manage) com diálogos nativos, validação por campo e preservação dos valores ao corrigir falhas. |
| API | [FastAPI e Uvicorn](server/app.py) com validação por [Pydantic](server/validation.py). As rotas de [autenticação](server/auth.py), [cadastros](server/catalog.py), [movimentações](server/ledger.py) e [planejamento](server/planning.py) seguem os [contratos do cliente](shared/types.ts). |
| Persistência | [SQLAlchemy 2](server/models.py) e Psycopg 3 com PostgreSQL. A [migração SQL](server/migrations/20261214000000_initial.sql) inclui índices de histórico, chaves compostas por titular, unicidade e restrições de integridade. |

```mermaid
erDiagram
    User ||--o{ Session : autentica
    User ||--o{ Account : possui
    User ||--o{ Category : personaliza
    User ||--o{ Entry : registra
    User ||--o{ Budget : planeja
    User ||--o{ Recurrence : agenda
    Account ||--o{ Entry : origem
    Account o|--o{ Entry : destino
    Category o|--o{ Entry : classifica
    Category ||--o{ Budget : limita
    Account ||--o{ Recurrence : movimenta
    Category ||--o{ Recurrence : agrupa
    Recurrence o|--o{ Entry : efetiva
```

As [transações de banco](server/db.py) serializam gravações financeiras do mesmo usuário com um bloqueio na linha do titular. Outros usuários podem gravar em paralelo. Consultas que combinam totais e registros usam uma visão consistente com `REPEATABLE READ`. Saldos e gastos são derivados dos lançamentos, o que evita manter cópias desses totais em sincronia.

### Sessões e isolamento

Senhas usam scrypt com salt aleatório. O cookie de sessão é `HttpOnly`, com `SameSite=Lax`, prazo de sete dias e `Secure` em produção. Apenas o resumo SHA-256 do token é persistido. A troca de senha revoga as sessões anteriores. O servidor valida a origem das escritas no navegador e limita cadastro, login, troca de senha, abertura e restauração da demonstração a 12 tentativas por minuto por IP e rota.

No primeiro acesso à demo, a [API de demonstração](server/demo.py) importa os dados fictícios para um espaço próprio do navegador. O cookie `ft_demo` dá acesso a esse espaço por 30 dias e permanece após sair. O cookie de sessão e a chave da demonstração expiram pelo relógio real. A restauração exige sessão ativa de demonstração e substitui apenas os dados desse espaço. Use dados fictícios, especialmente em um navegador compartilhado.

As rotas privadas obtêm o titular da sessão. Referências de outro usuário retornam 404. A API valida titularidade, situação e compatibilidade dos vínculos, e as chaves estrangeiras compostas reforçam o isolamento no PostgreSQL. Falhas operacionais são registradas sem corpo da requisição, cookies ou parâmetros financeiros.

## Testes

Com o banco de desenvolvimento ou um banco de testes migrado, execute os comandos abaixo. Cada teste de integração cria cadastros temporários e remove apenas os registros que criou. A suíte funciona sem a carga de demonstração.

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

- `npm test` executa os testes TypeScript do cliente e o Pytest. Use `uv run --locked pytest -q` para testar só o backend. Os testes de [domínio em Python](tests/test_domain.py), [demonstração estática](tests/domain.test.ts) e [valores monetários](tests/money.test.ts) cobrem centavos, saldo negativo, transferências, meses curtos e ano bissexto.
- [Integração com PostgreSQL](tests/test_api.py) exercita sessões, isolamento, alterações de orçamento, concorrência, arquivamento e exportação de múltiplas páginas.
- Os [cenários de Ana](tests/ana.spec.ts) verificam transferência, orçamento, recorrência e exportação em espaços independentes. O Playwright também cobre [a apresentação](tests/landing.spec.ts), [URLs, foco, navegação rápida e falha de WebGL](tests/dashboard.spec.ts), [páginas financeiras](tests/pages.spec.ts), [cadastro e persistência](tests/acceptance.spec.ts), [relatórios, perfil e CSV](tests/exploration.spec.ts) e [edição por toque](tests/management.spec.ts). O Playwright inicia a aplicação ou reutiliza o servidor local. Para usar um Chrome instalado, defina `PLAYWRIGHT_CHANNEL=chrome` em vez de instalar o Chromium.
- O [GitHub Actions](../.github/workflows/ci.yml) cria um PostgreSQL 17 em cada push e pull request, instala pelo lockfile, aplica a migração, carrega a demonstração e executa as verificações. A suíte roda com o processo em `Pacific/Auckland` para detectar dependências acidentais do fuso local.

## Produção

Para publicar a aplicação completa com o [Dockerfile](Dockerfile) e o [Blueprint do Render](../render.yaml), siga o [guia de hospedagem e domínio próprio](docs/publicacao.md). O GitHub Actions testa a imagem com um PostgreSQL vazio. Para instalar diretamente em um servidor, siga os passos abaixo.

1. Configure `DATABASE_URL` para um PostgreSQL dedicado e defina as variáveis abaixo no ambiente do serviço. Mantenha as credenciais no gerenciador de segredos da hospedagem.
2. Para compilar o frontend, execute `npm ci --include=dev` e `npm run build`. Publique `dist/client/`, `server/` (incluindo `migrations/`), `prisma/fintrack-demo.json`, `.python-version`, `pyproject.toml` e `uv.lock` com os mesmos caminhos.
3. Instale as dependências de produção com `uv sync --locked --no-dev` e aplique as migrações com `uv run --locked --no-dev python -m server.migrate`. A carga complementar de seis meses é exclusiva para desenvolvimento.
4. Execute `uv run --locked --no-dev python -m server`. Se o npm estiver instalado, `npm start` executa o mesmo comando. Publique por HTTPS na origem configurada. O FastAPI atende a interface e a API na mesma porta.

| Variável | Definição |
| --- | --- |
| `DATABASE_URL` | URL privada do PostgreSQL com o esquema e a configuração de TLS exigida pelo provedor. |
| `NODE_ENV` | `production` no processo do servidor. Ativa o cookie seguro e o serviço de arquivos compilados. |
| `APP_ORIGIN` | Origem pública exata, por exemplo `https://fintrack.example.com`, sem barra final. No Render a origem padrão vem de `RENDER_EXTERNAL_URL`. Use `APP_ORIGIN` para incluir seu domínio próprio. |
| `HOST` | `127.0.0.1` por padrão. Use `0.0.0.0` se o contêiner precisar aceitar conexões da rede interna. |
| `PORT` | Porta HTTP interna, por padrão `3001`. |

O limite de tentativas fica na memória de cada processo. Para múltiplas réplicas, use um contador compartilhado e configure o proxy de confiança de acordo com a infraestrutura. A exportação atual monta o CSV em memória e foi pensada para históricos pessoais. A expiração das chaves encerra o acesso à demonstração, mas os dados persistem no banco. Para uso público continuado, defina uma política de retenção e limpeza para espaços fictícios sem sessões nem chaves válidas.
