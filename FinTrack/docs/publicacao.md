# Publicar o FinTrack com PostgreSQL

O [FinTrack no Render](https://fintrack-8t71.onrender.com/) usa PostgreSQL 17 no Neon. A [verificação de prontidão](https://fintrack-8t71.onrender.com/api/ready) consulta o banco sem expor os dados. O [GitHub Pages](https://eduardolafaiety.github.io/FinTrack/) continua disponível como demonstração com dados fictícios por aba.

O procedimento abaixo cria uma instalação independente. O [contêiner](../Dockerfile) compila a interface e serve o React e a API FastAPI no mesmo endereço HTTPS. O endereço fornecido pelo Render permite publicar sem comprar um domínio.

## 1. Criar o banco

Crie um projeto dedicado no [Neon](https://console.neon.tech/) e escolha uma região próxima ao serviço web. Em **Connect**, selecione o banco e desative **Connection pooling** para obter a [conexão direta](https://neon.com/docs/connect/connect-from-any-app). O FinTrack gerencia conexões com SQLAlchemy e executa migrações ao iniciar.

Guarde a URL completa, incluindo os parâmetros de TLS, no campo secreto `DATABASE_URL` do Render. Não a inclua no repositório, em capturas de tela nem em mensagens.

## 2. Implantar o serviço web

[Implantar uma cópia no Render](https://render.com/deploy?repo=https://github.com/EduardoLafaiety/FinTrack)

1. Entre no Render e confira o [Blueprint](../../render.yaml). Ele cria um serviço web no plano `free`. Confira também os [limites desse plano](https://render.com/docs/free). O primeiro acesso após um período inativo pode demorar.
2. Informe `DATABASE_URL` no campo solicitado, confirme a criação e acompanhe o primeiro build. O Render fornece a [origem HTTPS](https://render.com/docs/environment-variables) e a porta. A imagem inicia com usuário sem privilégios e aplica apenas as [migrações pendentes](../server/migrate.py). A carga de desenvolvimento fica fora da inicialização.
3. Quando o serviço estiver ativo, abra `/api/ready` no endereço fornecido. Espere HTTP 200 e `{"status":"ok"}`. A verificação automática em `/api/health` confirma que o servidor responde sem consultar o banco a cada sondagem.
4. Abra a página inicial, entre na demonstração e cadastre uma movimentação fictícia. Recarregue a página e confirme o saldo. Para testar a persistência depois de sair e entrar, use uma conta de teste própria.

O [botão de implantação](https://render.com/docs/deploy-to-render) cria uma cópia com atualizações manuais. Para publicar uma revisão, confira o [resultado dos testes](https://github.com/EduardoLafaiety/FinTrack/actions/workflows/ci.yml) e use **Manual Deploy** no serviço. O envio à branch `main` continua atualizando a demonstração estática.

## 3. Associar um domínio próprio (opcional)

Prefira um subdomínio livre, como `fintrack.exemplo.com`. Antes de alterar o DNS, confira os registros existentes e o limite de domínios do plano.

1. No serviço do Render, abra **Settings → Custom Domains → Add Custom Domain** e informe o nome completo, sem protocolo.
2. No provedor de DNS, crie um registro `CNAME` para o subdomínio apontando para o nome real terminado em `.onrender.com`, sem protocolo nem caminho. Para o domínio raiz, use as [instruções específicas de DNS](https://render.com/docs/configure-other-dns). Preserve os registros do site existente e do e-mail.
3. No Render, selecione **Verify** e aguarde a [emissão do certificado HTTPS](https://render.com/docs/custom-domains).
4. Em **Environment**, defina `APP_ORIGIN` com a URL HTTPS exata do domínio, sem caminho, e aplique a alteração. A origem original do Render continua aceita. Cada domínio mantém os próprios cookies.
5. Abra `/api/ready` e teste o login pelo domínio novo. Confirme que uma rota como `/app/movimentacoes` abre após recarregar. Só então divulgue o endereço.

Para reverter a troca de domínio, mantenha o serviço ativo, retire primeiro o apontamento DNS criado para ele e depois remova a associação no Render e a variável `APP_ORIGIN`. A instalação continuará acessível no endereço fornecido pelo Render.

Antes de aceitar dados reais, defina uma rotina de backup e teste a restauração. Confira também os [cuidados de operação](../README.md#produção), incluindo retenção de dados de demonstração e limites de requisições.
