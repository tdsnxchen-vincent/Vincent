# Verilog 模擬 GUI 雛形（免安裝）

這是一個**純網頁** Verilog 模擬工具原型：
- 在瀏覽器中用 `iverilog-wasm` 編譯/模擬 `dut.sv` + `tb.sv`
- 顯示編譯/模擬輸出
- 讀取 `wave.vcd` 並繪製波形（簡易 viewer）
- 支援時間軸單步執行（上一個/下一個、拖拉步進條）
- 顯示每一步訊號變化，並可點擊跳到 DUT/TB 對應程式碼行
- 內建多個範例
- 可匯出/匯入專案 JSON 與下載 VCD

## 1) 直接使用（建議）
把整個資料夾部署到靜態網站（例如 GitHub Pages、Vercel、Netlify）即可使用，不需在本機安裝任何 EDA 工具。

## 2) 本地預覽（僅開發者）
若你要在本機測試頁面，可用任何靜態伺服器：

```bash
cd verilog-gui-prototype
python3 -m http.server 8080
```

打開 `http://localhost:8080`。

## 3) 使用方式
1. 選範例或貼上你的 DUT/Testbench
2. 確保 testbench 有：
   - `$dumpfile("wave.vcd");`
   - `$dumpvars(...);`
3. 按「執行模擬」
4. 在下方查看 log 與波形
5. 用步進列單步追蹤：
   - 按「上一步 / 下一步」或拖拉滑桿
   - 看「本步訊號變化」
   - 點「程式碼對應」可跳到 DUT/TB 對應行

## 限制（雛形版）
- 波形 viewer 目前偏向快速檢視，非完整 GTKWave 等級
- 目前只讀取固定檔名 `wave.vcd`
- 若要大型設計/多檔案專案，建議下一版加入檔案樹與多檔管理
