# LiveKit Meet 教學截圖

本檔列出收進 `docs/screenshots/` 的教學用截圖，給「進房改名 + 延遲 badge」操作說明引用。

所有截圖都是用 dev-only 路由 `/dev/meet-ui-showcase` 跑出來的 **mock 畫面**：

- RTT 固定 38 ms、連線品質固定「極佳」（mock `RTCStatsReport` 的 `currentRoundTripTime: 0.038`）。
- 房內顯示名稱固定為 `王小明`（窄螢幕區塊）／`王小明（業務 - 台北）`（寬螢幕區塊）。
- 與 LiveKit server / Cloud 都沒有連線，純 React 元件渲染。

> 真實會議資料（RTT、連線品質、顯示名稱）必須以 `/rooms/[roomName]` 實際進房後的畫面為準；本資料夾的圖只當教學素材。

## 檔案清單

### `docs/screenshots/meet-display-name-and-latency.png`

- 用途：教學「會議中即時改名」與「左上角延遲 + 連線品質 badge」的寬螢幕版本。
- 對應元件：
  - `components/meet/MeetLatencyBadge.tsx`（左上 badge，任務 [#84](../../../mcp-servers/openclaw-memory/plans/tasks/0084-會議延遲與顯示名稱.md)）。
  - `components/meet/MeetDisplayNameEditor.tsx` 的 `variant="inline"`（任務 [#84](../../../mcp-servers/openclaw-memory/plans/tasks/0084-會議延遲與顯示名稱.md)）。
- 教學重點：badge 顯示「連線 極佳 · 延遲 38 ms」，旁邊的「我的顯示名」輸入框是改名 UI，按「儲存」會呼叫 `LocalParticipant.setName()` 同步給其他成員，並把名稱寫進 `localStorage` (`lk-meet-display-name`)。
- 出版任務：[#86 - 會議延遲與改名教學截圖](../../../mcp-servers/openclaw-memory/plans/tasks/0086-會議延遲與改名教學截圖.md)。

### `docs/screenshots/meet-display-name-narrow.png`

- 用途：教學「窄螢幕（手機 / 直式視窗）」時的改名 popover 版本。
- 對應元件：
  - `components/meet/MeetLatencyBadge.tsx`（同上）。
  - `components/meet/MeetDisplayNamePopover.tsx` + `MeetDisplayNameEditor.tsx` 的 `variant="popover"`（任務 [#85](../../../mcp-servers/openclaw-memory/plans/tasks/0085-會議延遲與改名後續精修.md)）。
- 教學重點：cluster 空間不夠時，會議改名收成「目前名稱：王小明」觸發按鈕，點開後跳 popover；popover 內部就是 `MeetDisplayNameEditor` 的 popover variant，行為與寬螢幕 inline 版完全一致。
- 出版任務：[#86 - 會議延遲與改名教學截圖](../../../mcp-servers/openclaw-memory/plans/tasks/0086-會議延遲與改名教學截圖.md)。

### `docs/screenshots/interpreter-panel-speaking-summary.png`

- 用途：教學 AI 控制面板上方的「正在講話」綠條與「目前無人交談」灰待命列，呈現雙態對照。
- 對應元件：
  - `components/interpreter/InterpreterPanel.tsx`（`lk-panel-speaking-summary` / `--idle` 兩種樣式）。
- 教學重點：上方狀態列固定 sticky 在面板內容區頂端；有人在說話時亮綠並列出講者名稱、最多 4 位 + 「等 N 人」；無人時切中性灰待命「目前無人交談 · 等待開麥或 AI 口譯員連線」，避免使用者疑惑「面板是不是壞了」。
- 出版任務：[#88 - AI面板待命列與字幕健康度截圖](../../../mcp-servers/openclaw-memory/plans/tasks/0088-AI面板待命列與字幕健康度截圖.md)。

### `docs/screenshots/interpreter-subtitle-health.png`

- 用途：教學底部字幕條在「沒有最新字幕」時，會變成依 Translator Agent 連線狀態染色的 mini 健康度膠囊（4 種 tone 一次看完）。
- 對應元件：
  - `components/interpreter/SubtitleBar.tsx`（idle path、`lk-interpreter-subtitle-bar--tone-{ok|info|warn|error}`）。
  - `components/interpreter/AgentStatusBadge.tsx`（`getAgentTone()` 與短標籤對應）。
- 教學重點：膠囊右靠避免遮住舞台中央；圓點與邊框依 agent tone 染色（綠 / 藍 / 黃 / 紅）；`connecting / listening / translating / speaking` 圓點呼吸燈、`disabled / offline / error` 靜止；右側自動更新「最後訊號 X 秒前 / 分鐘前 / 剛剛」。
- 出版任務：[#88 - AI面板待命列與字幕健康度截圖](../../../mcp-servers/openclaw-memory/plans/tasks/0088-AI面板待命列與字幕健康度截圖.md)。

## 如何重拍（dev-only）

> 兩條 showcase 路由都加了 `if (process.env.NODE_ENV !== 'development') notFound()`，正式環境 build 出來看不到，永遠只在本機 `next dev` 開得起來。

1. `cd c:\dev\livekit-openai-interpreter-lab\workspace\livekit-meet-main`
2. 確保 `.env.local` 有 `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` / `LIVEKIT_URL`（demo 頁不會連 LiveKit，但 `next dev` 啟動會檢查）。
3. 跑 `npm run dev`（等同 `next dev -p 5173`）。
4. 打開瀏覽器，依需要的截圖選對應 URL：
   - 寬螢幕改名 + 延遲 badge（#84）：`http://localhost:5173/dev/meet-ui-showcase?focus=wide`，截 `[data-testid="showcase-frame-wide"]` → `meet-display-name-and-latency.png`。
   - 窄螢幕改名 popover（#85）：`http://localhost:5173/dev/meet-ui-showcase?focus=narrow`，截 `[data-testid="showcase-frame-narrow"]` → `meet-display-name-narrow.png`。
   - AI 面板「正在講話」狀態列雙態（#88）：`http://localhost:5173/dev/interpreter-status-showcase?focus=panel`，截 `[data-testid="showcase-frame-panel-summary"]` → `interpreter-panel-speaking-summary.png`。
   - 字幕健康度膠囊 4 tone（#88）：`http://localhost:5173/dev/interpreter-status-showcase?focus=subtitle`，截 `[data-testid="showcase-frame-subtitle-health"]` → `interpreter-subtitle-health.png`。
   - 不帶 `focus` 時兩塊一起顯示，方便人類瀏覽教學。
5. 把 PNG 移進 `docs/screenshots/`。**內容必須清楚**（綠／灰兩態都看得到、4 個 tone 都能辨色）；尺寸僅當參考：現有 4 張落在 ~39 KB（純色少元素）到 ~103 KB（複雜 popover）之間，不限定下限，但若 < 10 KB 通常代表只截到空白 frame，需要重拍。
6. 截完關掉 `npm run dev`（`Stop-Process` 對應 PID 並確認 port 5173 釋放），並把對應 plan 的 `## 完成紀錄` 補一句說明你重拍了什麼版本。

## 局限與已知問題

- Mock 資料：本資料夾的數字／名稱都是固定的 mock，與正式環境會議狀態無關。
- 連線品質：實際 `room.engine.pcManager?.publisher.getStats()` 行為依瀏覽器與 LiveKit server 版本而異；本截圖只示意「badge 長相」。
- 改名 popover 觸發：實際生產畫面是依容器寬度（`isNarrow`）切換 inline ↔ popover；demo 頁強制把兩種 variant 同時顯示給教學使用，所以兩張圖可以同頁存在。
- React Hydration warning：dev 模式下 cursor-ide-browser 會注入 `data-cursor-ref` attribute 造成 hydration mismatch 警告，這只影響 dev 截圖頁、不會出現在實際會議室。

## 相關任務

- [#84 - 會議延遲與顯示名稱](../../../mcp-servers/openclaw-memory/plans/tasks/0084-會議延遲與顯示名稱.md)：badge 與改名元件的本體實作、`connection-details` API 接 `displayName` query。
- [#85 - 會議延遲與改名後續精修](../../../mcp-servers/openclaw-memory/plans/tasks/0085-會議延遲與改名後續精修.md)：窄螢幕 popover、`ConnectionQualityChanged` 訂閱、telemetry。
- [#86 - 會議延遲與改名教學截圖](../../../mcp-servers/openclaw-memory/plans/tasks/0086-會議延遲與改名教學截圖.md)：本文件第一版 + `meet-ui-showcase` dev 頁。
- [#88 - AI面板待命列與字幕健康度截圖](../../../mcp-servers/openclaw-memory/plans/tasks/0088-AI面板待命列與字幕健康度截圖.md)：AI 面板「正在講話 / 目前無人交談」雙態、字幕條改 mini agent 健康度膠囊；`interpreter-status-showcase` dev 頁與兩張新截圖。
