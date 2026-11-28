### 安裝與更新

映像：`ghcr.io/zoosewu/zkaraver`（amd64、arm64）

| 標籤 | 內容 |
|---|---|
| `latest`、`主.次.修補`、`主.次` | 含 ffmpeg 與 Rubber Band，可以升降 key |
| `slim`、`主.次.修補-slim`、`主.次-slim` | Alpine，沒有升降 key |

在 `docker-compose.yml` 所在的資料夾更新：

```sh
docker compose pull && docker compose up -d
```

第一次安裝請看 [README 的「部署」](https://github.com/zoosewu/zkaraver#部署)。
