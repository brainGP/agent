Workspace layout: set Vercel Root Directory to **frontend** and enable **Include source files outside of the Root Directory in the Build Step**. Run local verification commands from the repository root. See [workspace build context](HOSTING.md#workspace-build-context).

For split frontend/API deployment or other hosts, see [HOSTING.md](HOSTING.md). A Vercel frontend can proxy to a separate backend with BACKEND_URL and API_PROXY_TOKEN.

# Vercel дээр нийтлэх

Next.js UI болон `/api/*` нь Vercel дээр, MongoDB нь Atlas дээр, Whisper/Ollama нь таны тусдаа Docker сервер дээр ажиллана. Laptop асаалттай байх шаардлагагүй. Worker сервер/domain/DNS болон Vercel/Google account тохиргоог тусад нь ажиллуулна; энэ workspace-аас cloud нөөц үүсгээгүй.

## Нууц тохиргоо

```sh
npm ci
npm run deploy:prepare -- --domain=workers.YOUR_REAL_DOMAIN
```

Команд нь хоёр өөр random secret үүсгэж, local Google Client ID/MongoDB тохиргоог `.env.vercel.local` руу хуулна. `.env.vercel.local`, `deploy/.env.workers` нь Git-ээс хасагдсан, зөвхөн эзэмшигч унших эрхтэй. Байгаа файлыг дарж бичихгүй. Файлууд үүссэн бол:

- `deploy/.env.workers`: `WORKER_DOMAIN`, `ACME_EMAIL`-ээ бөглө.
- `.env.vercel.local`: `VOICE_SERVICE_URL=https://workers.YOUR_REAL_DOMAIN/voice`, `OLLAMA_URL=https://workers.YOUR_REAL_DOMAIN/llm`-ээ тааруул.
- Хоёр файл дахь `VOICE_SERVICE_TOKEN`, `OLLAMA_API_KEY` тус тус ижил байна. Secret-д `NEXT_PUBLIC_` prefix ашиглахгүй.
- Одоогийн database нэрээ хэвээр ашигла; хоосон өөр database сонговол хуучин төлөвлөгөө харагдахгүй.

Өмнөх `.env.example`-д database credential байсан; public template-ээс арилгасан. Бодит credential бол Atlas password-оо солиод local/Vercel variable-аа шинэчил. Өмнө GitHub руу орсон бол history-оос устгасан ч password солих шаардлагатай.

## Worker сервер

Docker Compose v2, public hostname, model ажиллуулах RAM/disk/CPU бүхий Linux сервер хэрэгтэй. Compute/domain/storage нь тусдаа зардалтай; бодит хүсэлтээр latency болон capacity-г хэмжинэ.

1. Repo-г серверт clone хийнэ.
2. `deploy/.env.workers`-ийг аюулгүй хуулна. Secret-тэй файлыг commit хийхгүй.
3. Worker hostname-ийн DNS A/AAAA-г сервер рүү зааж, 80/443 порт нээнэ.
4. Repo root-оос:

```sh
docker compose --env-file deploy/.env.workers -f deploy/public-workers.compose.yaml up -d --build
docker compose --env-file deploy/.env.workers -f deploy/public-workers.compose.yaml ps
```

Caddy HTTPS certificate авна. Voice image pinned Mongolian Whisper загварыг build үед татаж хөрвүүлнэ. `model-init` Ollama model-ийг татсаны дараа gateway асна. Эхний удаа image/model татахад хугацаа, disk хэрэгтэй. Release хийхдээ шалгасан image digest-ээ `OLLAMA_IMAGE`-д тогтоож болно.

Host дээр зөвхөн 80/443 нээгдэнэ. 8080/8081/11434 нь Docker network дотор. `/voice/transcribe`, `/llm/api/*` bearer secret шаарддаг; public health зөвхөн readiness өгнө. Gateway model pull/delete хийх API гаргахгүй, model/context/request/queue-г хязгаарлана. Voice нэг бичлэгийг зэрэг боловсруулж, завгүй үед 429 өгнө.

## MongoDB ба Google

- MongoDB replica set/Atlas ашиглана; Vercel дээр SQLite fallback байхгүй.
- Atlas Network Access нь Vercel-ийн сонгосон outbound network-ийг зөвшөөрсөн байна. Database user нь app database дээр шаардлагатай эрхтэй байна. Localhost URL ашиглахгүй.
- Google OAuth Web application → **Authorized JavaScript origins** хэсэгт production origin (`https://YOUR_APP.vercel.app` эсвэл custom domain) нэмнэ.
- GIS credential-token flow тул Client Secret, redirect callback URI шаардлагагүй.
- Preview дээр login шалгах бол тухайн preview origin-ийг мөн зөвшөөрнө.

## Шалгах ба GitHub

```sh
npm run deploy:check -- --env=.env.vercel.local
npm run deploy:check -- --env=.env.vercel.local --online
npm test
npm run deploy:bundle
```

Эхний команд дутуу config-ийг, `--online` нь MongoDB/voice/model readiness ба worker auth-ийг шалгана. Credential утга хэвлэхгүй. Bundle check нь function trace дотор `.env`, DB, model weights, virtualenv ороогүйг шалгана.

Commit хийхээс өмнө `git status`-аар private env/DB/model/cache ороогүйг нягтал. `.env.example`, `.env.vercel.example`, `deploy/.env.workers.example` нь placeholder template-ууд. GitHub Actions workflow build/tests/bundle check ажиллуулна.

## Vercel

1. GitHub repo → **Import Project**. Framework Next.js, Node 22.x, Root Directory `frontend`; enable files outside Root Directory.
2. `.env.vercel.local`-ийн variable-уудыг **Settings → Environment Variables** руу import хийнэ. Production болон хэрэгтэй Preview environment-д тохируул.
3. `frontend/vercel.json` бэлэн; build command `npm run build`. Custom `npm start` server биш, Next Route Handlers ажиллана.
4. Deploy хийгээд domain-оо Google Authorized JavaScript origins-той тааруул.

```sh
npm run deploy:smoke -- --origin=https://YOUR_APP.vercel.app
```

Browser дээр жинхэнэ Google login, onboarding Save/Skip, plan хадгалах/refresh, voice болон model хариуг шалгана. HTTP smoke нь Google consent эсвэл microphone accuracy-г нотлохгүй.

## Хязгаар ба баталгаажуулалт

Audio 4 MiB хүртэл; transcription route 180 секундийн duration-тай. Deployment plan-ийн лимит болон worker latency-г шалга. API queue нь function instance тус бүрийнх; global LLM concurrency-г gateway хязгаарлана. Хязгааргүй autoscaling capacity гэсэн баталгаа байхгүй.

Local production Next server + MongoDB replica set дээр API/session/CSRF/persistence integration checks ажиллана. Public domain, Vercel deployment, Google consent, Docker image build болон public workers-ийг өөрийн account/server дээр ажиллуулсны дараа online/browser checks-ээр баталгаажуулна.

Sources: [Vercel Node runtime](https://vercel.com/docs/functions/runtimes/node-js), [Function limits](https://vercel.com/docs/functions/limitations), [Ollama structured outputs](https://docs.ollama.com/capabilities/structured-outputs).
