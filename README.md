<p align="center"><img src="assets/zkaraver.svg" width="120" alt="Z Karaver"></p>

<h1 align="center">Z Karaver</h1>

自架的多房間卡拉 OK 點歌系統。手機掃 QR code 點歌，電視或電腦上開播放頁。

<p align="center"><img src="docs/screenshots/01-tv-player.png" width="720" alt="電視播放畫面"></p>
<p align="center"><img src="docs/screenshots/02-phone-request.png" width="720" alt="手機點歌"></p>

- **點歌頁** `/r/<房間名稱>`：匿名加入（只需暱稱）；依歌曲、歌手或資料夾瀏覽曲庫並搜尋點歌，可依歌手、歌名、最新、熱門排序；我的最愛、看佇列、刪自己的歌、切歌；輪到自己時可暫停、重唱、調音量、切換原唱／伴唱、升降 key、隱藏 QR code
- **播放頁** `/r/<房間名稱>/player`：不需登入，打開就自動運作；先到先播，後開的排隊遞補。全螢幕播放、螢幕常亮、換歌前 5 秒預告、左上角顯示 QR code 與下一首（大小可在管理頁調整）、待機時顯示大 QR code
- **管理頁** `/admin`：新版本提示、建立／刪除房間、設定是否允許一般使用者建立房間、查看與中斷播放端、播放控制（暫停、重唱、切歌、速度、前後 3 秒、升降 key、原唱）、佇列模式（依點歌順序／輪流制）、調整順序、踢人、每人點歌上限、閒置自動清空、電視 QR code 大小、演唱紀錄、重新掃描曲庫

## 部署

不需要原始碼。建立一個資料夾，放入下面這份 `docker-compose.yml`，把標示「改成你的」的三行改掉：

```yaml
services:
  zkaraver:
    image: ghcr.io/zoosewu/zkaraver:latest
    restart: unless-stopped
    ports:
      - "8080:8080"
    environment:
      # 改成你的：對外網址，QR code 會指向這裡（例如區網 IP 或反向代理後的網域）
      PUBLIC_URL: http://192.168.1.10:8080
      # 改成你的：管理頁密碼
      ADMIN_PASSWORD: change-me
      # 以下為選填，數值為預設值
      FILENAME_FORMAT: artist-title   # artist-title / title-artist / title
      FILENAME_SEPARATOR: " - "
      ORIGINAL_SUFFIX: ""            # 例如 _original，啟用原唱切換（見「曲庫」）
      MEDIA_EXTENSIONS: .mp4,.m4v,.webm
      GOMEMLIMIT: 64MiB
      # 變調音軌的存放位置（對應下面的 ./keys），不放在歌曲資料夾和容器裡
      KEYS_DIR: /keys
    volumes:
      # 資料庫（房間、佇列、紀錄），會自動建立在 compose 檔旁邊
      - ./data:/data
      # 變調音軌，每首歌約 80 MB，曲庫大時請放在空間足夠的硬碟
      - ./keys:/keys
      # 改成你的：主機上的歌曲資料夾（唯讀掛載）
      - /path/to/karaoke:/media:ro
```

映像檔有兩種：

| Tag | 大小 | 升降 key |
|---|---|---|
| `latest`（預設） | 下載約 210 MB，解壓後約 780 MB（Debian + ffmpeg） | 有 |
| `slim` | 下載約 10 MB，解壓後約 30 MB（Alpine） | 沒有，手機和管理頁不顯示升降 key |

容器預設用 root 執行，所以 Docker 自動建立的 `./data` 可以直接寫入。如果想改用一般使用者執行，先建好資料夾並設定擁有者，再加上 `user:`：

```sh
mkdir -p data && sudo chown 1000:1000 data
```

```yaml
    user: "1000:1000"
```

```sh
docker compose up -d
```

如果比較想把設定放在 `.env`，也可以直接使用 repo 裡的 [`docker-compose.yml`](docker-compose.yml) 搭配 [`.env.example`](.env.example)：

```sh
curl -fsSLO https://raw.githubusercontent.com/zoosewu/zkaraver/main/docker-compose.yml
curl -fsSL https://raw.githubusercontent.com/zoosewu/zkaraver/main/.env.example -o .env
# 編輯 .env 後
docker compose up -d
```

接著開 `http://<主機>:8080/admin` 建立房間，再把電視接上（見「電視（播放端）設定」）。

**房間名稱就是網址**：例如建立 `living-room`，點歌頁就是 `/r/living-room`。名稱只能用英文、數字、底線 `_` 和橫線 `-`（最多 32 個字），不分大小寫（`KTV` 和 `ktv` 是同一個房間，網址打哪種都能連到），建立後不能改名。

預設只有管理員能建立房間。在管理頁的「房間」勾選「允許一般使用者建立房間」後，任何打開首頁的人都能建立。建立的人就是**房主**，可以管理自己的房間：點歌頁的「⋯」能控制任何人的歌（包含歌曲速度），「⚙ → 管理房間」能調整設定、成員、播放端，以及刪除房間。房主看不到其他房間，也不能管理曲庫。房主身分記在建立時用的瀏覽器裡，清除瀏覽資料或換裝置後就會失去；管理員仍可管理所有房間，把房主踢出就會收回權限。如果網站對外公開，建議維持關閉。

更新到最新版：

```sh
docker compose pull && docker compose up -d
```

管理頁每天會向 GitHub 檢查一次有沒有新版本（只讀取 Release 的 `latest.json`，不送出任何資料），有新的次版或主版時在頁面上方提示；左側的「關於」可以手動檢查、關閉自動檢查。容器不會自己更新，請用上面的指令。

### 從 Karaver 升級

專案改名為 Z Karaver，image 搬到 `ghcr.io/zoosewu/zkaraver`，compose 的服務名稱也改成 `zkaraver`。升級時換成新的 `docker-compose.yml`（或把 image 和服務名稱改掉），然後執行：

```sh
docker compose pull && docker compose up -d --remove-orphans
```

`--remove-orphans` 會移除舊名稱的容器。資料會自動搬過來：`./data/karaver.db` 在第一次啟動時改名為 `zkaraver.db`，手機上的暱稱、身分和主題設定會自動沿用，管理員也不用重新登入。

Image 放在 `ghcr.io/zoosewu/zkaraver`，支援 `linux/amd64` 和 `linux/arm64`（例如樹莓派、ARM 架構的 NAS）。可用的標籤：

| 標籤 | 內容 |
|---|---|
| `latest` | 最新的正式版 |
| `1.2.3`、`1.2` | 指定的正式版；`1.2` 會跟著收到 `1.2.x` 的修正 |
| `edge` | `main` 分支的最新版（開發中，可能不穩定） |
| `sha-abc1234` | `main` 上的特定 commit |

`slim` 版的標籤都加上 `-slim`：`slim`、`1.2.3-slim`、`1.2-slim`、`edge-slim`、`sha-abc1234-slim`。

要固定版本時，把 `image` 改成 `ghcr.io/zoosewu/zkaraver:1.2.3`；使用 `.env` 的話，則設定 `ZKARAVER_TAG=1.2.3`。

如果想從原始碼自己建置：

```sh
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
```

### 環境變數

| 變數 | 說明 |
|---|---|
| `PUBLIC_URL` | 對外網址，QR code 會指向 `${PUBLIC_URL}/r/<房間名稱>`（必填） |
| `ADMIN_PASSWORD` | 管理頁的密碼（必填） |
| `MEDIA_PATH` | 僅限 `.env` 版本：主機上的歌曲資料夾（必填） |
| `PORT` | 僅限 `.env` 版本：對外 port，預設 8080 |
| `FILENAME_FORMAT` | `artist-title`（預設）、`title-artist`、`title` |
| `FILENAME_SEPARATOR` | 歌手和歌名之間的分隔字串，預設 `" - "`。找不到分隔字串時，整個檔名會當成歌名 |
| `ORIGINAL_SUFFIX` | 原唱版檔名的後綴，留空表示不啟用，見「曲庫」 |
| `MEDIA_EXTENSIONS` | 要掃描的副檔名，預設 `.mp4,.m4v,.webm`（瀏覽器普遍能播的格式），見「曲庫」 |
| `KEYS_DIR` | 容器內存放變調音軌的位置；沒設定時放在 `/data/keycache`。repo 的 compose 檔固定設為 `/keys` |
| `KEYS_PATH` | 僅限 `.env` 版本：主機上存放變調音軌的資料夾，預設 `./keys` |

用反向代理（Caddy、Nginx、Traefik）提供 HTTPS 時，`PUBLIC_URL` 要填代理後的網址。代理需要支援 WebSocket（路徑 `/api/rooms/*/ws`）。

Image 內建健康檢查（`/healthz`，同時檢查資料庫連線），`docker ps` 會顯示 `healthy` 或 `unhealthy`。

需要進容器查看狀況時（`latest` 以 Debian 為基底，`slim` 以 Alpine 為基底）：

```sh
docker compose exec zkaraver sh
# 例如：ls /media、ls -la /data、ls /keys
```

變調音軌的製作進度會寫在容器的 log（`docker compose logs -f`），例如目前在做哪首歌、曲庫還剩多少、預估多久做完。

### 曲庫

- 容器啟動時會自動掃描一次，之後新增檔案請到管理頁按「重新掃描」。
- 會掃描所有子資料夾。歌手和歌名只從檔名解析，資料夾結構則用在點歌頁的「依資料夾瀏覽」，可以照你整理好的資料夾一層層點進去選歌。名稱以 `.` 開頭的檔案和資料夾會被略過。
- **符號連結**：會跟隨指向檔案和資料夾的符號連結。循環連結不會造成無限掃描；兩個連結指向同一個資料夾時，只會列出一次。注意容器只看得到有掛載進去的路徑，連結的目標必須也在容器內：建議在歌曲資料夾裡使用**相對路徑**的連結，或者把連結目標用相同的絕對路徑一起掛載進容器（例如 `- /mnt/nas:/mnt/nas:ro`）。
- **副檔名**：系統不轉檔，影片直接交給瀏覽器播放，所以只列出瀏覽器普遍能播的 `.mp4`、`.m4v`、`.webm`。如果你的播放端瀏覽器能播 `.mkv`，可以用 `MEDIA_EXTENSIONS=.mp4,.m4v,.webm,.mkv` 加進來。副檔名只是初步篩選，例如 H.265 編碼的 `.mp4` 在部分瀏覽器上還是播不了，播不了的歌會自動跳過。
- 影片會以 HTTP Range 直接串流原始檔，不轉檔。請使用瀏覽器能播放的 H.264/AAC 格式；H.265 在部分瀏覽器上無法播放。
- **原唱／伴唱切換**：設定 `ORIGINAL_SUFFIX=_original` 後，`周杰倫 - 晴天_original.m4a` 不會出現在歌單裡，而是成為 `周杰倫 - 晴天.mp4` 的原唱版。原唱檔只會用到聲音，所以除了影片格式，也可以是 `.m4a`、`.mp3`、`.aac`、`.ogg`、`.opus` 音訊檔（建議 `.m4a`：檔案小、跳轉準確）；同一首歌同時有音訊檔和影片時，優先使用音訊檔。播放這首歌時，點歌者或管理員可以在手機上切換成「原唱」：畫面維持伴唱影片，聲音改用原唱檔，兩者會持續對時（誤差小時微調播放速度追上，超過 1 秒直接跳到正確位置）。切換時新的音軌先靜音載入，開始播放後才換過去，不會中斷。**兩個檔案的時間軸必須一致**，否則歌詞和歌聲會對不上。每首歌開始時都會回到伴唱。
- **升 key／降 key**：點歌者（手機的「⋯」）或管理員可以一次調一個半音，範圍 ±6，每首歌開始時回到原調。伺服器用 Rubber Band 預先把歌曲做成各個 key 的音軌（快速模式用 ffmpeg 內建的 R2 引擎，最高品質用 R3 引擎，約慢 4 倍但聲音乾淨許多），電視播放時影片靜音、同步播放音軌，所以電視不需要運算，切換也是即時的。背景只有一個執行緒依序製作：佇列中的歌（越靠近越先，先 ±1～±3 再 ±4～±6）用快速模式 → 同樣的歌換成最高品質 → 曲庫其他歌（新的先）用最高品質。正在唱的歌切到還沒做好的 key 時，電視中間會短暫提示並先播原調，那個 key 會插隊優先製作，做好後自動切換。原唱不變調。製作好的音軌放在 `KEYS_DIR`（上面的 compose 範例是 `./keys`；沒設定時放在 `data/keycache`），每首歌約 80 MB。歌曲影片更換或刪除後，下次掃描曲庫（啟動時或管理頁的「重新掃描」）會刪掉舊的音軌，更換過的歌會排在曲庫製作的最前面重新製作。需要 `latest` 映像檔。
- **速度與前後 3 秒**（管理頁）：速度 0.50～1.50 倍、每次 0.05，音高不變，每首歌開始時回到 1.00×；⏪／⏩ 一次跳 3 秒，原唱音軌會跟著跳。

## 電視（播放端）設定

### 用配對碼連線（推薦）

1. 電視的瀏覽器打開 `http://<主機>:8080/tv`。這個網址很短，用遙控器輸入一次後可以設成書籤。
2. 電視上會顯示一組 4 位數配對碼。
3. 在手機上輸入配對碼，電視就會自動開啟該房間的播放畫面：
   - **房間還沒有任何播放端時**：點歌頁上方會直接出現配對欄，任何已加入的人都可以配對。
   - **房間已經有播放端時**：只有管理頁的「投放到電視」可以配對，新的電視會排在後面等候，避免客人把電視切走。

每次打開 `/tv` 都要重新配對；配對碼只在那個畫面開著的時候有效，用過一次就失效。

也可以直接打開 `http://<主機>:8080/r/<房間名稱>/player` 跳過配對，kiosk 模式（見下方）就是用這個網址。

### 自動播放與全螢幕

播放頁打開後會直接運作，不需要按任何按鈕。不過瀏覽器的安全規則規定，**有聲音的自動播放**和**全螢幕**都必須由使用者觸發，所以：

- **一般瀏覽器**：進入播放畫面後，**按一下遙控器的任一鍵**（或用滑鼠點一下畫面）。這一下會同時進入全螢幕並解鎖聲音，之後換歌都會自動播放。還沒全螢幕時，畫面上方會顯示提示。
- **完全不用碰（推薦給專用電視或電腦）**：用 kiosk 模式啟動 Chrome 或 Edge，開機後直接全螢幕自動播放：

  ```sh
  # Linux / 樹莓派
  chromium --kiosk --autoplay-policy=no-user-gesture-required http://<主機>:8080/r/<房間名稱>/player
  # Windows
  "C:\Program Files\Google\Chrome\Application\chrome.exe" --kiosk --autoplay-policy=no-user-gesture-required http://<主機>:8080/r/<房間名稱>/player
  ```

  Android 電視可以用支援自動播放設定的 kiosk 瀏覽器（例如 Fully Kiosk Browser）。

**螢幕常亮**：播放頁會優先使用 Wake Lock API。但這個 API 只能在 HTTPS 或 `localhost` 下使用，用區網 `http://` 開啟時，會改成在背景循環播放一段極小的靜音影片，避免螢幕休眠。如果電視本身有自己的省電或螢幕保護設定，還是建議關掉。

## 我的最愛

點歌頁的歌曲旁邊有 ☆，按下去就會加入「最愛」分頁。最愛清單**以暱稱為識別**（不分大小寫），換手機或換房間時，只要用同一個暱稱就會看到同一份清單。相對地，用了別人的暱稱也會看到別人的最愛。

## 佇列規則

- **依點歌順序**：先點先唱，管理員可以手動調整順序。
- **輪流制**：每輪每人唱一首；同一輪中，最久沒唱的人先唱。從輪流制切回依點歌順序時，會保留當下的順序。
- 同一首歌已經在佇列中（或正在播放）時，不能重複點。
- 搜尋會忽略大小寫、空白、標點符號和全形半形的差異：打「五月天倔強」、「倔強 五月天」或「ｑｕｅｅｎ」都找得到。空白分開的每個關鍵字都要符合。
- 音量和「顯示 QR code」平常只存在記憶體，正常關機（`docker compose down`、`restart`）時才寫入資料庫；如果容器被強制終止，會回到上次儲存的值。
- 任何人都能切歌。暫停、重唱、音量、原唱切換和電視上的 QR code 顯示，只有點歌者本人、房主和管理員能控制。暫停、重唱、切歌按下後都會先確認。
- 佇列每首歌的「⋯」選單：**依點歌順序**模式下任何人都能把任何一首歌「向上一首」或「移到最上面」；**輪流制**下只能調整自己幾首歌之間的先後，不會插隊到別人前面。刪除只能刪自己點的歌，而且要確認兩次。
- 佇列分頁打開時，正在播放的歌會在最上方，往上滑可以看到演唱紀錄。演唱紀錄可以加入最愛，也可以「重唱」（以自己的名義再點一次）。
- 房間設定（⚙）的「全部重唱」：佇列清空、而且有演唱紀錄時可以使用，會把所有紀錄依原本的順序放回佇列，點歌者維持原本的人（重複的歌只加一次，已被踢出的人點的歌會略過），需要確認兩次。
- 同樣在房間設定裡，佇列清空時也可以「刪除演唱紀錄」（管理頁的「紀錄」分頁也有），要確認兩次；正在播放的歌、成員和最愛都不受影響，所有人的畫面會同時清空。
- 播放端先到先贏：第一個連上的負責播放，之後開的會排隊並顯示順位。播放中的播放端斷線時，排第一位的會自動接手，從目前這首歌的開頭播起。管理員可以在管理頁中斷任何一個播放端；被中斷的播放端按「重新連線」後，會排到隊伍最後面。
- 「播完換下一首」只接受目前播放中的播放端回報，並用伺服器發給它的密鑰驗證。

## 開發

```sh
# 後端（需要 Go 1.26）
cd server && PUBLIC_URL=http://localhost:5173 ADMIN_PASSWORD=dev MEDIA_DIR=/path/to/songs DATA_DIR=./data go run .
# 前端（Vite 會把 /api、/media 轉給 :8080）
cd web && npm install && npm run dev
# 測試
cd server && go test ./...
cd web && npm run check
```

### 端對端測試

`e2e/` 用 Playwright 開 Google Chrome，對真正的 image 測試手機點歌頁（搜尋、資料夾瀏覽、佇列）、電視配對、播放（原唱同步、升降 key、自動播放）、管理頁和 QR code（實際掃描）。CI 每次推送都會跑，沒過就不會發佈 image。

```sh
e2e/make-media.sh   # 用 Docker 裡的 ffmpeg 產生測試歌庫到 e2e/media
cat > .env <<'EOF'
PUBLIC_URL=http://localhost:8088
ADMIN_PASSWORD=test-pass
MEDIA_PATH=./e2e/media
KEYS_PATH=./e2e/keys
PORT=8088
ORIGINAL_SUFFIX=_original
EOF
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build --wait
cd e2e && npm ci && npx playwright install chrome && npx playwright test
```

### 截圖

`docs/screenshots/` 是作品集用的截圖（1280 × 800），畫面用的是虛構的歌曲和歌詞。介面改了之後重新產生：

```sh
e2e/make-demo-media.sh   # 產生示範歌庫到 e2e/demo-media
# 用全新的資料庫啟動伺服器：PUBLIC_URL=http://localhost:8088、ADMIN_PASSWORD=test-pass、MEDIA_PATH=./e2e/demo-media
cd e2e && npx playwright test -c playwright.screenshots.config.ts
```

架構：Go（`net/http`、`coder/websocket`、純 Go 的 SQLite）+ Svelte 5，前端打包後嵌入 Go 執行檔。`latest` 是 Debian 加上 ffmpeg 和 Rubber Band（升降 key 用），`slim` 是只有執行檔的 Alpine。房間狀態放在記憶體中，同時寫入 SQLite；有變動時透過 WebSocket 推送完整快照給所有連線。升降 key 的音軌由 `server/internal/keys` 的單一背景執行緒依優先順序製作。

介面文字放在 `web/src/lib/locales/`。要新增語言，複製 `zh-TW.ts` 後在 `web/src/lib/i18n.ts` 註冊即可。

## CI/CD

`.github/workflows/ci.yml` 的流程：

1. **測試**：每次 push 和 PR 都會執行 `gofmt`、`go vet`、`go test`、`svelte-check` 和前端建置。
2. **端對端測試**：建置 image 並用 Playwright 跑 `e2e/`（見「端對端測試」）。
3. **建置 image**：前兩項都通過後，建置含升降 key 與 `slim` 兩種 image（amd64 和 arm64）。推送到 `main` 時上傳成 `edge`／`edge-slim`，PR 只建置不上傳。

發布流程依 [zoo-release](https://github.com/zoosewu/zoo-release) 的規範：commit 使用慣例式提交（`feat: …`、`fix: …`），在 CI 通過的 `main` 上推 `vX.Y.Z` tag 發布：

```sh
git switch main && git pull
git tag v0.1.0 && git push origin v0.1.0
```

`.github/workflows/release.yml` 會建置並推送 `latest`、`0.1.0`、`0.1`（以及 `-slim` 版）映像，再建立 GitHub Release：說明依 commit 自動產生，後面接 `.github/release-notes.md`，並附上管理頁檢查更新用的 `latest.json`。只有修正的版本升修補版（`0.1.1`），有新功能升次版（`0.2.0`），管理頁只會提示次版以上的更新。

## 授權

本專案以 [AGPL-3.0](LICENSE) 授權。如需以 AGPL-3.0 以外的條款使用（例如閉源的商業產品），可另外取得商業授權，請透過 [GitHub Issues](https://github.com/zoosewu/zkaraver/issues) 聯絡。

映像內的 ffmpeg、Rubber Band 與各 Go／npm 套件依其各自的授權。歌曲、影片與歌詞的著作權屬於原作者，本專案不包含也不散布這些內容。

發 PR 前請先閱讀 [CONTRIBUTING.md](CONTRIBUTING.md) 的貢獻授權。
