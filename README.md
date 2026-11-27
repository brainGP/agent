# Workspace structure

```text
agent/
  frontend/   Next.js app, components, styles, browser voice, frontend config
  backend/    API, auth, repositories, planning, vocabulary, inference workers
  shared/     Browser-safe contracts used by both workspaces
  scripts/    Root development, migration, deployment and verification commands
  tests/      Integration and regression tests across both workspaces
  docs/       Maintained feature and architecture guides
  deploy/     Cloud/container templates and hosting instructions
```

Run from `agent`: `npm install`, then `npm run dev`. Production: `npm start` (builds first). Local secrets remain in root `.env`. Existing local `server/data` is preserved as legacy runtime storage; it contains no application source. See [frontend](frontend/README.md) and [backend](backend/README.md) workspace notes.

# Engineering navigation

Start with [documentation index](docs/INDEX.md), [code map](docs/CODE_MAP.md), and [multi-host deployment guide](deploy/HOSTING.md). Working protocol: [AGENTS.md](AGENTS.md).

# API — хуваарь төлөвлөх туслах

Монгол хэлээр бичиж эсвэл ярьж ажлаа оруулах, өдрийн хуваарь үүсгэх, засах, дууссанаар тэмдэглэх жижиг full-stack апп.

**Vercel дээр нийтлэх:** [API, MongoDB, хамгаалалттай voice/Ollama worker тохируулах заавар](deploy/VERCEL.md). `npm run deploy:prepare` нь Git-д орохгүй private тохиргооны файлуудыг үүсгэнэ; `deploy:check`, `deploy:bundle`, `deploy:smoke` нь шат бүрийг шалгана.

## Ажиллуулах

Node.js **22.13+** шаардлагатай. Frontend нь React, Vite, Tailwind CSS болон shadcn/ui source components (Radix) ашигладаг. Төлбөртэй AI API түлхүүр шаардлагагүй; Google нэвтрэхэд Web Client ID тохируулна. Дуу танихад Python 3.9+ болон доорх нэг удаагийн тохиргоо шаардлагатай.

```sh
npm install
npm start
```

Хөтөч дээр **http://localhost:3000** нээнэ. `npm start` frontend-ийг build хийгээд серверийг асаана. `npm run dev` Next.js development серверийг асаана: frontend нь Fast Refresh, backend нь өөрчлөлтөөр restart хийнэ. Шалгалт: `npm test` (Next.js build + backend/voice/frontend interaction + App Router HTTP tests).

## MongoDB ба хадгалалт

MongoDB native adapter, lossless compression болон SQLite → MongoDB шилжүүлэлт нэмсэн. Аппыг зогсоогоод терминал дээр `npm run setup:mongodb -- --migrate`, дараа нь `npm run dev` ажиллуулна. Хуучин SQLite файл устахгүй; хоосон бус MongoDB destination дээр дарж бичихгүй. Амжилттай import хийсний дараа л `.env` MongoDB-г сонгоно. [Тохируулах заавар, хадгалалтын бүтэц ба хязгаар](docs/mongodb.md).

History нь сар бүрийн хуанли: өдөр сонгох, төлөвлөгөө дээр hover хийж ажлуудыг харах, сонгосон өдөр шинэ төлөвлөгөө үүсгэх боломжтой. Тохиргоонд цагийн бүс, өдрийн эхлэх цаг болон завсрын бэлэн сонголтууд бий.

## Google нэвтрэх / бүртгүүлэх

Апп ашиглахын өмнө Google-ээр заавал нэвтэрнэ. «Нэвтрэх» болон «Бүртгүүлэх» хоёулаа Google Identity Services ашиглана; анхны нэвтрэлтээр бүртгэл автоматаар үүснэ. Account нь email-аар бус Google `sub`-аар ялгагдана.

Өөрийн **Web application** OAuth Client ID-г `.env` файлд оруулна:

```dotenv
GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
```

Энэ GIS credential flow-д **Client Secret хэрэглэхгүй**. Secret-ээ чат, frontend эсвэл `NEXT_PUBLIC_` хувьсагчид бүү оруулаарай. `.env` нь Git-д орохгүй. Existing secret-ийг өөрчлөх шаардлагагүй.

Google Cloud Console → OAuth client → **Authorized JavaScript origins** хэсэгт `http://localhost`, `http://localhost:3000`, `http://127.0.0.1:3000` нэмнэ. Хуучин түүхээ шилжүүлэх анхны нэвтрэлтэд өмнө ашиглаж байсан host-оо хэвээр нээнэ (`localhost` ба `127.0.0.1` нь өөр cookie-той). [Loopback origin rules](https://developers.google.com/identity/protocols/oauth2/javascript-implicit-flow#origin-validation). Callback нь JavaScript-аар credential-ээ backend рүү илгээнэ; redirect URI шаардахгүй. [Google setup](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid).

`npm start` дахин асаагаад хуудсаа шинэчилнэ. Client ID байхгүй бол нэвтрэх хэсэг тохиргооны тайлбар үзүүлнэ; guest горимд нэвтрүүлэхгүй.

Backend нь Google-ийн signature, audience, issuer, expiry, verified email болон нэг удаагийн nonce шалгана. Session нь SQLite-д hash-аар, browser-т HttpOnly cookie-гоор 7 хоног хадгалагдана; гарахад сервер дээр хүчингүй болно. Production-д `NODE_ENV=production` болон HTTPS ашиглаж Secure cookie-г идэвхжүүлнэ. CSP, popup COOP тохиргоо багтсан. [Token verification](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token).

Хуучин guest cookie хэвээр байвал тухайн хөтчийн хуучин төлөвлөгөөг Google account-д анхны нэвтрэлтээр шилжүүлнэ. Cookie нь аль хэдийн устсан бол хуучин anonymous түүхийг автоматаар эзэмшигчтэй холбохгүй. Ижил Google account-аар өөр төхөөрөмжөөс нэвтрэхэд **нэг серверийн database** дахь түүх харагдана.

Auth тестүүд нь түр database, ephemeral RSA key болон Google library-ийн signature verification ашигладаг. Live Google popup/consent болон таны Console settings-ийг Client ID тохируулах хүртэл баталсан гэж үзэхгүй.

## Workflow, settings ба масштаб

`/plan/:id` — чат ба хуваарь, `/history` — хайлт/нэр солих, `/settings` — цагийн бүс, эхлэх цаг, завсар болон хувийн засварын жишээ. Ноорог database-д автоматаар хадгалагдана. Хугацаа мэдэхгүй бол хоосон хэвээр байна. Үндсэн DB нь SQLite; PostgreSQL тохируулбал account/session/хуваарь олон API instance-д хуваалцагдана.

Одоо сонгосон локал загвар: **Qwen3.5 2B**, 8 GB RAM-тай төхөөрөмжид зориулсан практик сонголт. Ollama суулгаж асаагаад `npm run setup:llm` ажиллуулна. Бодит Монгол хэлний чанарыг хэмжээгүй тул "хамгийн сайн" гэж батлаагүй.

[Workflow ба өгөгдлийн бүтэц](WORKFLOW.md) · [PostgreSQL, migration, autoscaling](deploy/README.md). Kubernetes manifest-ууд API 2–6, voice 1–3 replica бэлдсэн; бодитоор deploy хийгээгүй. SQLite-г олон replica-д тус тусад нь ашиглахгүй.

## Интерфейс

Үндсэн өнгө нь zinc. Нэр нь icon-гүй **API**. Sidebar-ийг толгой хэсгийн товч эсвэл `⌘/Ctrl + B`-ээр эвхэж/нээнэ; `⌘/Ctrl + K`-ээр үйлдэл болон түүхээс хайх command цонх нээнэ. Гар утсанд sidebar, хуваарь нь тус тусдаа drawer болно. «Хуваарь» товч desktop дээр баруун самбарыг нээж/хаана. Тогтмол status badge, сурталчилгааны уриа байхгүй; микрофон бичлэгийн төлөв товчин дээр, алдаа зөвхөн шаардлагатай үед харагдана.

Frontend-ийн бүтэц, дизайн болон шалгалтын тайлбар: [docs/frontend.md](docs/frontend.md).

[shadcn/ui](https://ui.shadcn.com/docs/installation/next) source components нь `frontend/src/components/ui/`-д байна. `frontend/components.json` нь zinc тохиргоо болон alias-уудыг хадгална.

## Хэрэглэх

1. Google-ээр нэвтэрч, «Хуваарь» нээж огноогоо сонгоно.
2. `9:00 цагаас математик давтах 1 цаг, дасгал хийх 30 минут` гэж бичих эсвэл микрофон дарж Монгол хэлээр хэлнэ.
3. Ярианаас гарсан бичвэрээ шалгаж, засварлаад **Илгээх** дарна.
4. Ажил бүрийн хугацааг минутаар өөрчилж, дууссаныг тэмдэглэж, шаардлагагүйг устгаж болно. Давхцсан хугацааг сервер зөвшөөрөхгүй.
5. Нэмэлт ажил бичвэл одоогийн хуваарьт нэмнэ. Өөр өдөрт төлөвлөхдөө **Шинэ төлөвлөгөө** дарна.
6. **Өгөгдлөө татах** холбоосоор таны account-ын бүх яриа, хуваарь, засвар, үнэлгээг JSON файл болгоно. Гар утсанд цэсээ нээж холбоосыг ашиглана.

## Яриа таних

Өмнөх Web Speech API нь хөтчийн гаднын яриа таних үйлчилгээнд найдаж байсан. Түүний `network` алдаа нь заавал таны интернет тасарсан гэсэн үг биш. Энэ хувилбар тэр үйлчилгээг ашиглахгүй.

**Нэг удаа тохируулах** (интернет, Python 3.9+, ойролцоогоор 1 GB сул зай шаардлагатай):

```sh
npm run setup:voice
```

Энэ команд `.venv` орчин үүсгэж, `faster-whisper` болон олон хэлний `small` загварыг `backend/data/whisper-model/` хавтаст татна. Загварыг CPU дээр ачаалж, Монгол хэлний дэмжлэгийг шалгасны дараа `.ready` тэмдэг үүсгэнэ. API түлхүүр, төлбөртэй үйлчилгээ хэрэггүй. Тохиргоо амжилттай дууссаны дараа `npm start` ажиллуулж хуудсаа шинэчилнэ. Сервер аль хэдийн ажиллаж байвал хуудсаа шинэчлэхэд хангалттай.

1. Хөтөч дээр **http://localhost:3000** нээнэ. Микрофонд localhost эсвэл HTTPS шаардлагатай.
2. Микрофон дарж зөвшөөрөл өгөөд Монгол хэлээр хэлнэ.
3. Микрофоныг дахин дарж бичлэгээ дуусгана. 60 секунд хүрэхэд автоматаар зогсоно.
4. Бичлэг локал сервер рүү очиж, Whisper нь `language='mn', task='transcribe'` тохиргоогоор Монгол бичвэр гаргана. Танилт дуусах хүртэл хүлээнэ; шууд урсаж харагдахгүй.
5. Бичвэрээ шалгаж, засварлаад **Илгээх** дарна. Дуу таних нь автоматаар ажлын хуваарь илгээхгүй.

Микрофоны бичлэг танилт дуусмагц (эсвэл алдаа гарвал) түр хавтсаас устна. Зөвхөн илгээсэн бичвэр нь `input_mode: voice` тэмдэглэгээтэй dataset-д үлдэнэ. Нэг удаа загвараа татсаны дараа танилт нь локал бөгөөд интернет шаардлагагүй. 5 MB, 60 секундийн хязгаартай, сервер нэг бичлэгийг нэг удаа боловсруулна. CPU дээр эхний танилтад загвар ачаалах хугацаа нэмэгдэнэ.

Тохиргоо байхгүй бол апп микрофон нээхээсээ өмнө `npm run setup:voice` гэсэн заавар харуулна. Setup-д PyPI эсвэл Hugging Face руу холбогдох алдаа гарвал сүлжээ, VPN, proxy тохиргоогоо шалгаад уг командыг дахин ажиллуулна. `small` загварын Монгол хэлний нарийвчлал нь дууны чанар, аялгаас хамаарна; эцсийн бичвэрээ заавал шалгана. Бодит төхөөрөмжийн ярианы нарийвчлалыг энэ орчинд шалгаагүй.

Хөдөлгүүрийн эх сурвалж: [faster-whisper](https://github.com/SYSTRAN/faster-whisper), [Whisper хэлний жагсаалт](https://github.com/openai/whisper/blob/main/whisper/tokenizer.py).

## Монгол хэл ойлгох боловсруулалт

Анхдагч хөдөлгүүр `mongolian-rules-v3`: интернет, LLM шаардахгүй. Латин чат галиг, холимог бичлэг, түгээмэл товчлолыг цэгцлээд intent → цаг/хугацаа → ажил → хуваарь гэсэн дарааллаар боловсруулна. Энэ нь жин сурсан Монгол хэлний загвар биш.

| Оролт | Үр дүн |
|---|---|
| `bi 9 tsagaas biy tamirtai` | `09:00 · Биеийн тамир`; дуусах цаг, хугацаа хоосон |
| `Би өглөө есөн цагаас биеийн тамиртай` | 09:00 эхлэх цагийг танина |
| `oroi 7 tsagt gym` | 19:00; өглөө 07:00 гэж андуурахгүй |
| `өглөө есөөс арван цаг хүртэл хичээл` | 09:00–10:00 |
| `тэр ажлын хугацааг 30 минут болго` | Өмнөх сүүлийн ажлын хугацааг өөрчилнө |
| `ter ajliig 11 tsagt bolgo` | Өмнөх сүүлийн ажлын эхлэх цагийг өөрчилнө |
| `математикийн хичээлийг хас` | Тохирох нэртэй нэг ажлыг хасна |
| `huvaariig haruul` | Одоогийн хуваарийг хариулна, ажил нэмэхгүй |

Нэг өгүүлбэрт өөр өөр эхлэх цагтай олон ажлыг болон таслал/шинэ мөр/«тэгээд», «дараа нь» холбоосыг танина. **Хугацаа эсвэл дуусах цаг өгөөгүй бол `minutes: null` хадгална; 30/45/60 минут таахгүй.** Жишээ нь `10 tsagt gym yvah` → `10:00 · Фитнес явах`. Интерфейсийн хугацааны нүд хоосон байна; дараа нь тоо оруулах эсвэл хуучин тоог арилгаж болно. Эхлэх цаг өгөөгүй эхний ажлыг 09:00 цагаас байрлуулна. Өмнөх ажлын дуусах цаг тодорхой байвал 10 минутын зайтай байрлуулна; дуусах цаг тодорхойгүй бол дараагийн ажлын эхлэх цагийг асууна. **Хэлсэн цаг давхцвал автоматаар шилжүүлэхгүй, тодруулна.** Хэлсэн цагийг хадгалж, шөнө дундаас хэтэрсэн болон буруу хугацаатай ажлыг нэмэхгүй.

Хязгаар: бүх латин галиг/аялга/үгийг бүрэн танихгүй. Танихгүй галигийг үсгээр хөрвүүлэх нь нэр, гадаад үгийг буруу бичиж болно. «2 цагийн дараа», олон давталт, нэг дор нэмэх/засах/хасах холимог хүсэлтэд тодруулна. «Маргааш» гэж хэлсэн боловч сонгосон огноо зөрвөл зөв огноотой шинэ төлөвлөгөө үүсгэхийг хүснэ. Ойлгоогүй чатыг дурын шинэ ажил болгож хадгалахгүй.

### Нэмэлт локал LLM (сонголттой)

Илүү чөлөөтэй өгүүлбэрт ашиглах model adapter нэмсэн. [Ollama](https://ollama.com) суулгаж асаагаад, жишээ нь Apache 2.0 лицензтэй [Qwen3.5 2B](https://ollama.com/library/qwen3.5:2b) загварыг татаж болно (ойролцоогоор 3.1 GB; RAM бас шаардлагатай):

```sh
npm run setup:llm
```

Төслийн `.env` файлд дараах мөрийг нэмнэ:

```dotenv
OLLAMA_MODEL=qwen3.5:2b
```

`npm start` дахин асаана. Тохируулсан үед текст болон одоогийн ажлууд **зөвхөн локал `127.0.0.1:11434`** руу очно. Загвараар бичвэрийг бүтэцтэй JSON болгож, дараа нь дүрмийн хөдөлгүүрээр хуваарийн үйлдлийг шалгана. Загвар хэрэглэгчийн ил тод хэлсэн цаг/хугацааг өөрчилсөн, эсвэл буруу intent өгсөн бол суурь дүрэмд шилжиж тайлбарлана. Ажиллаж байгаа хуваарийг модель хүлээх зуур өөрчилсөн бол хуучин мэдээллээр дарж бичихгүй.

Ollama/model энэ орчинд суулгагдаагүй тул бодит Монгол хэлний чанарыг хэмжээгүй. Adapter-ийн шалгалтууд mock хариу ашигладаг. Загварын олон хэлний дэмжлэг нь Монгол төлөвлөлтөд өндөр нарийвчлал батлахгүй; өөрийн өгүүлбэрүүдээр харьцуулж сонгоно. `OLLAMA_MODEL` өгөөгүй бол сонгосон Qwen3.5 2B-г оролдоно; локал хөдөлгүүр бэлэн биш бол дүрэмд шилжинэ. `OLLAMA_MODEL=` хоосон утга нь LLM-ийг унтраана.

### Интернетээс судалсан өгөгдөл

Бүх интернетийг хуулсан эсвэл model сургасан гэж үзэхгүй. 2026-11-20-нд дараах эх сурвалжуудыг хуваарь төлөвлөхөд тохирох эсэхээр судалсан:

| Эх сурвалж | Тохирц, лиценз ба хэрэглээ |
|---|---|
| [Amazon MASSIVE 1.1](https://huggingface.co/datasets/AmazonScience/massive) | `mn-MN` хэл, intent болон slot тэмдэглэгээтэй. CC BY 4.0. Calendar/date/time хэсгийг импортлох скрипт нэмсэн. |
| [Unicode CLDR Mongolian MNS mapping](https://github.com/unicode-org/cldr/blob/main/common/transforms/mn-mn_Latn-MNS.xml) | Албан галигийн лавлагаа. Чатын өөр өөр галигийг шууд бүрэн хөрвүүлэх загвар биш; манай чат alias-уудыг төсөлд шинээр бичсэн. CLDR өгөгдлийг хуулж багцлаагүй. |
| [Mongolian NLP resources](https://github.com/tugstugi/mongolian-nlp) | Corpus, POS, NER болон бусад эх сурвалжийн каталог. Нэгтгэсэн лиценз гэж үзээгүй; бүх corpus-ийг татаагүй. |
| [Eduge](https://huggingface.co/datasets/tugstugi/eduge) | Мэдээ ангилах өгөгдөл; картын лицензийн мэдээлэл дутуу, өдөр тутмын хуваарийн гол dataset биш. Импортлоогүй. |
| [CMLI Mongolian pretrain dataset](https://huggingface.co/datasets/CMLI-NLP/Mongolian-pretrain-dataset) | CC BY 4.0; уламжлалт Монгол бичиг, ерөнхий pretraining. Энэ кирилл/чат галигийн засварт шууд нэмээгүй. |
| [Mongolian LLM Benchmark](https://huggingface.co/datasets/Bokhbat/Mongolian-LLM-Benchmark) | CC BY 4.0; загвар үнэлэх материал. Сургалт/retrieval-д холихгүй. Импортлоогүй. |

Тохирох MASSIVE өгөгдөл татах:

```sh
npm run setup:language
```

Python стандарт сан ашиглаж албан archive-ийг stream-ээр уншина. Зөвхөн Монгол хэлний `calendar_set`, `calendar_query`, `calendar_remove`, `datetime_query`, `alarm_set` intent-үүдийг хадгална. Archive замуудыг filesystem рүү задлахгүй. `train`, `dev`, `test` тус тусдаа JSON; source, attribution, лиценз, өөрчлөлт, мөрийн тоо, SHA-256 нь `backend/data/language/manifest.json`-д орно. Хэрэглэгчийн хувийн мэдээлэл энэ таталтаар хаашаа ч илгээгдэхгүй.

Серверээ дахин асаахад **train** жишээнээс ойр өгүүлбэрүүдийг сонгож, зөвхөн LLM тохируулсан тохиолдолд хэлний контекст болгон ашиглана. Dev/test жишээг runtime prompt-д оруулахгүй. **Энэ команд жин сургахгүй**, дан дүрмийн хөдөлгүүрт бүх dataset автоматаар ойлголт нэмэхгүй. Одоогийн сайжруулалт нь төсөлд бичсэн галиг/intent/цагийн боловсруулалтаас ирсэн. Цааш model fine-tuning хийхэд тусдаа тэмдэглэгээ, сургалтын ажил, хөндлөнгийн үнэлгээ хэрэгтэй.

Энэ орчинд албан S3 host-ын DNS хандалт (`ENOTFOUND`) хаалттай байсан учраас MASSIVE татаж дуусаагүй. Импортлогчийн locale/intent шүүлт, train/test тусгаарлалтыг хиймэл жижиг fixture-ээр шалгасан; жинхэнэ corpus-ын мөрийн тоо/чанарыг батлаагүй.

## Хадгалалт ба ирээдүйн өгөгдөл

SQLite өгөгдөл **`backend/data/planner.sqlite`** файлд үлдэнэ. Сервер унтрааж асаахад арилахгүй. PostgreSQL тохируулсан үед энэ мэдээлэл хуваалцсан database-д орно. Export v3-д хэрэглэгчийн эх бичвэр, туслахын хариу, normalized текст, intent, жишиг утгын таамаг, хөдөлгүүрийн хувилбар, одоогийн ажлууд, засварын түүх, санал үнэлгээ орно. Өгөгдлийг ирээдүйд цэвэрлэж, тэмдэглэгээ хийж сургалт/үнэлгээнд ашиглаж болно. **Одоогоор апп өөрөө суралцаж, загвар сургахгүй.**

Хугацааны хуучин JSON өгөгдлийг startup дээр шинэчилнэ. History-д жишиг/таасан гэж тэмдэглэгдсэн хугацааг хоосолж, дараа нь гараар зассан хугацааг хадгална. Provenance байхгүй хуучин numeric хугацааг хүчээр арилгахгүй; нүдийг хоосолж засаж болно. Database, Google account, session-ууд нэг сервер дээр хадгалагдана.

## Бүтэц

```text
frontend/src/app/                                  Next.js App Router pages, root layout, loading/error boundaries
frontend/src/                                      React client workspace, zinc theme, chat and schedule
frontend/src/components/ui/                        shadcn/ui components (Radix primitives)
frontend/src/lib/voice.js                           Browser audio recorder
.next/                                    Generated production build (ignored)
.next-dev/                                Per-port development caches (ignored)
backend/start.js                           Next.js + API shared HTTP server, HMR and shutdown
backend/index.js                           API routes, validation, session cookie and frontend delegation
backend/repository.js                      Database adapter selection
backend/repositories/                     Native MongoDB and legacy SQL persistence
backend/storage/                          Mongo transactions and lossless compression
backend/services/planner.js                Scheduling intents, edits and conflict rules
backend/services/task-time.js Nullable duration semantics and old-data migration
backend/services/auth.js                   Google verification, nonce and session lifecycle
backend/services/mongolian.js Latin normalization and time/duration parsing
backend/services/language-model.js         Optional local Ollama + example retrieval
backend/services/voice.js                  Bounded audio uploads and local transcription
backend/voice/                             Python Whisper runner and requirements
scripts/setup-voice.js                    One-time dependency and model setup
backend/data/mongolian-lexicon.js          Project-authored chat vocabulary and activities
backend/data/planning-examples.json        Authored prompt examples
scripts/setup-language.py                 Licensed MASSIVE subset importer
tests/fixtures/mongolian-planning.json    App-specific regression cases
tests/                                    Planner and HTTP/persistence integration tests
```

`PORT`, `HOST`, `DB_PATH` environment variables дэмжинэ. Анхдагч сервер зөвхөн `127.0.0.1` дээр сонсоно. Тест нь түр database ашигладаг тул хэрэглэгчийн өгөгдөлд хүрэхгүй.

## API

Workflow нэмэлт: `GET/PUT /api/settings`, `GET /api/system`, `PUT /api/conversations/:id/draft`, `PATCH /api/conversations/:id` (нэр/огноо). Mutation-д харагдаж буй `revision`-ийг илгээнэ; зөрвөл 409. Chat request-д `requestKey` илгээвэл давтан хүсэлт давхар ажил үүсгэхгүй. `GET /health/live` ба `/health/ready` нь liveness/readiness endpoint.

| Method | Endpoint | Үүрэг |
|---|---|---|
| GET | `/api/auth/config` | Public Client ID болон нэг удаагийн nonce |
| GET | `/api/auth/session` | Одоогийн account эсвэл null |
| POST | `/api/auth/google` | Google credential шалгах; нэвтрэх/бүртгүүлэх |
| POST | `/api/auth/logout` | Session хүчингүй болгох |
| GET / POST | `/api/conversations` | Түүх унших / шинэ өдөр үүсгэх |
| GET | `/api/conversations/:id` | Яриа, ажлууд унших |
| POST | `/api/conversations/:id/messages` | `{text, inputMode}` илгээх |
| PATCH | `/api/conversations/:id/tasks` | `{id, done?, minutes?, remove?}` |
| POST | `/api/conversations/:id/feedback` | `{rating: "helpful" | "unhelpful"}` |
| GET | `/api/voice/status` | Локал дуу таних хөдөлгүүрийн бэлэн байдал |
| POST | `/api/voice/transcribe` | Аудио binary → `{text, language: "mn"}` |
| GET | `/api/export` | Энэ account-ын JSON dataset |

`/api/auth/config`, `/api/auth/session`, `/api/auth/google`-ээс бусад API нь нэвтрээгүй үед **401** буцаана. Task `minutes` нь `null` байж болно; PATCH-д `minutes: null` илгээвэл хугацааг арилгана.

Development дээр 3000 порт завгүй бол автоматаар 3001, 3002 гэх мэт дараагийн чөлөөтэй портыг сонгоно. Terminal дээр хэвлэсэн URL-ийг нээнэ. Dev instance бүр тусдаа Next cache/lock ашиглана; production нь тохируулсан портоо хэвээр хэрэглэнэ. Google нэвтрэлт ашиглах нэмэлт портын origin-ийг Google Console-д зөвшөөрнө.

Монгол команд, маргааш/нөгөөдөр/тэр өдөр, хувийн жишээгээр тохируулах зан төлөв: [docs/language-behavior.md](docs/language-behavior.md).

Монгол voice шинэ загвар, setup болон шалгах заавар: [docs/voice.md](docs/voice.md). Хуучин multilingual small загварыг `npm run setup:voice` командаар шинэчилнэ.
# agent
